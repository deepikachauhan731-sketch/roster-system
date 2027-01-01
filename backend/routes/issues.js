const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const router = express.Router();

// UPDATE: problem ko ignore karna ya wapas open karna
router.put("/:id", async (req, res) => {
  const state = req.body.state;
  if (!["open", "ignored"].includes(state))
    return res.status(400).json({ error: "State must be open or ignored" });
  try {
    const [result] = await pool.query("UPDATE issues SET state = ?, is_new = 0 WHERE id = ?", [
      state,
      req.params.id,
    ]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Issue not found" });
    res.json({ id: Number(req.params.id), state });
  } catch (err) {
    handleError(res, err, "update issue");
  }
});

module.exports = router;
