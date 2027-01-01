const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

function validate(body) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.holiday_date || "")) return "Date must look like 2027-01-26";
  if (!(body.name || "").trim()) return "Holiday name is required";
  return null;
}

// READ (optional: ?year=2027)
router.get("/", async (req, res) => {
  try {
    const params = [];
    let where = "";
    if (req.query.year) {
      where = "WHERE YEAR(holiday_date) = ?";
      params.push(req.query.year);
    }
    const [rows] = await pool.query(
      `SELECT id, DATE_FORMAT(holiday_date, '%Y-%m-%d') AS holiday_date, name
       FROM holidays ${where} ORDER BY holiday_date`,
      params
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load holidays");
  }
});

// CREATE
router.post("/", async (req, res) => {
  const problem = validate(req.body);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const [result] = await pool.query("INSERT INTO holidays (holiday_date, name) VALUES (?, ?)", [
      req.body.holiday_date,
      req.body.name.trim(),
    ]);
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    handleError(res, err, "create holiday");
  }
});

// UPDATE
router.put("/:id", async (req, res) => {
  const problem = validate(req.body);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const [result] = await pool.query("UPDATE holidays SET holiday_date = ?, name = ? WHERE id = ?", [
      req.body.holiday_date,
      req.body.name.trim(),
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Holiday not found" });
    res.json({ id: Number(req.params.id) });
  } catch (err) {
    handleError(res, err, "update holiday");
  }
});

// DELETE
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM holidays WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Holiday not found" });
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete holiday");
  }
});

module.exports = router;
