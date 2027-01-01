const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

// READ: kaun kis process se juda hai (optional: ?employee_id=5 ya ?process_id=9)
router.get("/", async (req, res) => {
  try {
    const params = [];
    const conditions = [];
    if (req.query.employee_id) {
      conditions.push("a.employee_id = ?");
      params.push(req.query.employee_id);
    }
    if (req.query.process_id) {
      conditions.push("a.process_id = ?");
      params.push(req.query.process_id);
    }
    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const [rows] = await pool.query(
      `SELECT a.id, a.employee_id, e.name AS employee, a.process_id,
              p.name AS process, b.name AS brand, a.is_backup
       FROM assignments a
       JOIN employees e ON e.id = a.employee_id
       JOIN processes p ON p.id = a.process_id
       JOIN brands b ON b.id = p.brand_id
       ${where}
       ORDER BY b.id, p.id, a.is_backup, e.id`,
      params
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load assignments");
  }
});

// CREATE: employee ko process se jodna
router.post("/", async (req, res) => {
  const { employee_id, process_id, is_backup } = req.body;
  if (!employee_id || !process_id)
    return res.status(400).json({ error: "Employee and process are required" });
  try {
    const [result] = await pool.query(
      "INSERT INTO assignments (employee_id, process_id, is_backup) VALUES (?, ?, ?)",
      [employee_id, process_id, is_backup ? 1 : 0]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    handleError(res, err, "create assignment");
  }
});

// UPDATE: sirf backup tick badalna
router.put("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("UPDATE assignments SET is_backup = ? WHERE id = ?", [
      req.body.is_backup ? 1 : 0,
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Assignment not found" });
    res.json({ id: Number(req.params.id) });
  } catch (err) {
    handleError(res, err, "update assignment");
  }
});

// DELETE: jodna hatana
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM assignments WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Assignment not found" });
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete assignment");
  }
});

module.exports = router;
