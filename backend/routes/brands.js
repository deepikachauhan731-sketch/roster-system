const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

// READ: saare brands, har brand ke kitne processes hain
router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT b.id, b.name, COUNT(p.id) AS process_count
       FROM brands b
       LEFT JOIN processes p ON p.brand_id = b.id
       GROUP BY b.id, b.name
       ORDER BY b.id`
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load brands");
  }
});

// CREATE: naya brand
router.post("/", async (req, res) => {
  const name = (req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Brand name is required" });
  try {
    const [result] = await pool.query("INSERT INTO brands (name) VALUES (?)", [name]);
    res.status(201).json({ id: result.insertId, name });
  } catch (err) {
    handleError(res, err, "create brand");
  }
});

// UPDATE: brand ka naam badalna
router.put("/:id", async (req, res) => {
  const name = (req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Brand name is required" });
  try {
    const [result] = await pool.query("UPDATE brands SET name = ? WHERE id = ?", [name, req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Brand not found" });
    res.json({ id: Number(req.params.id), name });
  } catch (err) {
    handleError(res, err, "update brand");
  }
});

// DELETE: brand hatana (uske processes bhi hat jayenge)
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM brands WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Brand not found" });
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete brand");
  }
});

module.exports = router;
