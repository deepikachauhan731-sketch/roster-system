const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const { hashPassword } = require("../auth");
const router = express.Router();

// READ: saare logins (password kabhi nahi bhejte)
router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.email, u.role, u.employee_id, u.brand_id,
              e.name AS employee, b.name AS brand
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN brands b ON b.id = u.brand_id
       ORDER BY FIELD(u.role, 'manager', 'pod_lead', 'employee', 'brand_viewer'), u.email`
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load logins");
  }
});

// CREATE: kisi employee ya brand ke liye login
router.post("/", async (req, res) => {
  const password = String(req.body.password || "");
  if (password.length < 8) return res.status(400).json({ error: "The password must be at least 8 characters" });
  try {
    let role;
    let employeeId = null;
    let brandId = null;
    let email = String(req.body.email || "").trim().toLowerCase();

    if (req.body.brand_id) {
      const [b] = await pool.query("SELECT id FROM brands WHERE id = ?", [req.body.brand_id]);
      if (b.length === 0) return res.status(400).json({ error: "Choose a brand" });
      role = "brand_viewer";
      brandId = b[0].id;
      if (!email) return res.status(400).json({ error: "Email is required" });
    } else {
      const [e] = await pool.query("SELECT id, email, role FROM employees WHERE id = ? AND is_active = 1", [req.body.employee_id]);
      if (e.length === 0) return res.status(400).json({ error: "Choose an employee or a brand" });
      const [taken] = await pool.query("SELECT id FROM users WHERE employee_id = ?", [e[0].id]);
      if (taken.length) return res.status(409).json({ error: "This employee already has a login" });
      role = e[0].role === "manager" ? "manager" : e[0].role === "pod_lead" ? "pod_lead" : "employee";
      employeeId = e[0].id;
      if (!email) email = e[0].email;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email" });

    const [result] = await pool.query(
      "INSERT INTO users (email, password_hash, role, employee_id, brand_id) VALUES (?, ?, ?, ?, ?)",
      [email, await hashPassword(password), role, employeeId, brandId]
    );
    res.status(201).json({ id: result.insertId, role });
  } catch (err) {
    handleError(res, err, "create the login");
  }
});

// UPDATE: password reset (manager naya password deta hai)
router.put("/:id/password", async (req, res) => {
  const password = String(req.body.password || "");
  if (password.length < 8) return res.status(400).json({ error: "The password must be at least 8 characters" });
  try {
    const [result] = await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(password), req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Login not found" });
    res.json({ reset: true });
  } catch (err) {
    handleError(res, err, "reset the password");
  }
});

// DELETE: login hatana (apna ya aakhri manager nahi)
router.delete("/:id", async (req, res) => {
  try {
    if (Number(req.params.id) === req.user.id) return res.status(409).json({ error: "You cannot remove your own login" });
    const [rows] = await pool.query("SELECT role FROM users WHERE id = ?", [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: "Login not found" });
    if (rows[0].role === "manager") {
      const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE role = 'manager'");
      if (n <= 1) return res.status(409).json({ error: "You cannot remove the last manager login" });
    }
    await pool.query("DELETE FROM users WHERE id = ?", [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "remove the login");
  }
});

module.exports = router;
