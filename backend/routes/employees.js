const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

const ROLES = ["member", "pod_lead", "manager"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function validate(body) {
  if (!(body.name || "").trim()) return "Name is required";
  if (!(body.email || "").trim()) return "Email is required";
  if (body.role && !ROLES.includes(body.role)) return "Role must be one of: " + ROLES.join(", ");
  if (body.preferred_off_day && !DAYS.includes(body.preferred_off_day))
    return "Preferred off day must be one of: " + DAYS.join(", ");
  return null;
}

// READ: saare employees (optional: ?pod_id=2)
router.get("/", async (req, res) => {
  try {
    const params = [];
    let where = "";
    if (req.query.pod_id) {
      where = "WHERE e.pod_id = ?";
      params.push(req.query.pod_id);
    }
    const [rows] = await pool.query(
      `SELECT e.id, e.name, e.email, e.pod_id, p.name AS pod, e.role,
              e.preferred_off_day, e.max_consecutive_days, e.is_active
       FROM employees e
       LEFT JOIN pods p ON p.id = e.pod_id
       ${where}
       ORDER BY e.id`,
      params
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load employees");
  }
});

// READ ONE: ek employee
router.get("/:id", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT e.id, e.name, e.email, e.pod_id, p.name AS pod, e.role,
              e.preferred_off_day, e.max_consecutive_days, e.is_active
       FROM employees e LEFT JOIN pods p ON p.id = e.pod_id
       WHERE e.id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Employee not found" });
    res.json(rows[0]);
  } catch (err) {
    handleError(res, err, "load employee");
  }
});

// CREATE
router.post("/", async (req, res) => {
  const problem = validate(req.body);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const [result] = await pool.query(
      `INSERT INTO employees (name, email, pod_id, role, preferred_off_day)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.body.name.trim(),
        req.body.email.trim().toLowerCase(),
        req.body.pod_id || null,
        req.body.role || "member",
        req.body.preferred_off_day || null,
      ]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    handleError(res, err, "create employee");
  }
});

// UPDATE
router.put("/:id", async (req, res) => {
  const problem = validate(req.body);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const [result] = await pool.query(
      `UPDATE employees
       SET name = ?, email = ?, pod_id = ?, role = ?, preferred_off_day = ?, is_active = ?
       WHERE id = ?`,
      [
        req.body.name.trim(),
        req.body.email.trim().toLowerCase(),
        req.body.pod_id || null,
        req.body.role || "member",
        req.body.preferred_off_day || null,
        req.body.is_active === false ? 0 : 1,
        req.params.id,
      ]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: "Employee not found" });
    res.json({ id: Number(req.params.id) });
  } catch (err) {
    handleError(res, err, "update employee");
  }
});

// DELETE (agar employee pod lead hai ya kisi leave ko approve kiya hai to nahi hatega)
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM employees WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Employee not found" });
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete employee");
  }
});

module.exports = router;
