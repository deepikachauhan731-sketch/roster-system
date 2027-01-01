const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

// READ: pods, unke lead ka naam aur kitne members hain
router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.id, p.name, p.lead_id, l.name AS \`lead\`,
              (SELECT COUNT(*) FROM employees e WHERE e.pod_id = p.id) AS member_count
       FROM pods p
       LEFT JOIN employees l ON l.id = p.lead_id
       ORDER BY p.id`
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load pods");
  }
});

// CREATE
router.post("/", async (req, res) => {
  const name = (req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Pod name is required" });
  try {
    const [result] = await pool.query("INSERT INTO pods (name, lead_id) VALUES (?, ?)", [
      name,
      req.body.lead_id || null,
    ]);
    res.status(201).json({ id: result.insertId, name });
  } catch (err) {
    handleError(res, err, "create pod");
  }
});

// UPDATE: naam aur pod lead badalna
router.put("/:id", async (req, res) => {
  const name = (req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Pod name is required" });
  try {
    const [result] = await pool.query("UPDATE pods SET name = ?, lead_id = ? WHERE id = ?", [
      name,
      req.body.lead_id || null,
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Pod not found" });
    res.json({ id: Number(req.params.id), name });
  } catch (err) {
    handleError(res, err, "update pod");
  }
});

// DELETE (agar pod mein employees hain to nahi hatega)
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await pool.query("DELETE FROM pods WHERE id = ?", [req.params.id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Pod not found" });
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete pod");
  }
});

module.exports = router;
