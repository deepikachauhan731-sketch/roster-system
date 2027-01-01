const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

const RULES = ["ALL_365", "EXCEPT_HOLIDAYS", "MON_SAT_EXCEPT_HOLIDAYS"];

// Check karta hai ki bheja gaya data sahi hai ya nahi
function validate(body) {
  const name = (body.name || "").trim();
  const brandId = Number(body.brand_id);
  const minStaff = Number(body.min_staff);
  if (!name) return "Process name is required";
  if (!brandId) return "Brand is required";
  if (!RULES.includes(body.working_rule)) return "Working rule must be one of: " + RULES.join(", ");
  if (!Number.isInteger(minStaff) || minStaff < 1) return "Minimum staff must be 1 or more";
  return null;
}

// READ: saare processes (optional: ?brand_id=3 se sirf ek brand ke)
router.get("/", async (req, res) => {
  try {
    const params = [];
    let where = "";
    if (req.query.brand_id) {
      where = "WHERE p.brand_id = ?";
      params.push(req.query.brand_id);
    }
    const [rows] = await pool.query(
      `SELECT p.id, p.brand_id, b.name AS brand, p.name, p.working_rule, p.min_staff
       FROM processes p
       JOIN brands b ON b.id = p.brand_id
       ${where}
       ORDER BY p.brand_id, p.id`,
      params
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load processes");
  }
});

// CREATE
router.post("/", async (req, res) => {
  const problem = validate(req.body);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const [result] = await pool.query(
      "INSERT INTO processes (brand_id, name, working_rule, min_staff) VALUES (?, ?, ?, ?)",
      [req.body.brand_id, req.body.name.trim(), req.body.working_rule, req.body.min_staff]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    handleError(res, err, "create process");
  }
});

// UPDATE
router.put("/:id", async (req, res) => {
  const problem = validate(req.body);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const [result] = await pool.query(
      "UPDATE processes SET brand_id = ?, name = ?, working_rule = ?, min_staff = ? WHERE id = ?",
      [req.body.brand_id, req.body.name.trim(), req.body.working_rule, req.body.min_staff, req.params.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: "Process not found" });
    res.json({ id: Number(req.params.id) });
  } catch (err) {
    handleError(res, err, "update process");
  }
});

// DELETE
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM processes WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Process not found" });
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete process");
  }
});

module.exports = router;
