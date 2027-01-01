const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const { localToday, isRealDate } = require("../roster/leaveRules");
const { requireRole } = require("../auth");
const router = express.Router();

const fmt = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;

// READ: har insaan ke earned / used / available comp-offs, aur poori list
router.get("/", async (req, res) => {
  try {
    const own = req.user.role === "manager" ? "" : "WHERE c.employee_id = " + Number(req.user.employee_id || 0);
    const [credits] = await pool.query(
      `SELECT c.id, c.employee_id, e.name AS employee, ${fmt("c.earned_on")} AS earned_on, c.reason,
              ${fmt("c.used_on")} AS used_on
       FROM comp_off_credits c JOIN employees e ON e.id = c.employee_id
       ${own}
       ORDER BY c.earned_on DESC, c.id DESC`
    );
    const [summary] = await pool.query(
      `SELECT e.id AS employee_id, e.name AS employee, COUNT(*) AS earned,
              SUM(c.used_on IS NOT NULL) AS used, SUM(c.used_on IS NULL) AS available
       FROM comp_off_credits c JOIN employees e ON e.id = c.employee_id
       ${own}
       GROUP BY e.id, e.name ORDER BY e.name`
    );
    res.json({
      credits,
      summary: summary.map((s) => ({ ...s, used: Number(s.used), available: Number(s.available) })),
    });
  } catch (err) {
    handleError(res, err, "load comp-offs");
  }
});

// CREATE: manager ek comp-off credit deta hai (holiday ya weekly off par kaam karne ke baad)
router.post("/", requireRole("manager"), async (req, res) => {
  const employeeId = Number(req.body.employee_id);
  const earned = req.body.earned_on;
  if (!employeeId) return res.status(400).json({ error: "Choose an employee" });
  if (!isRealDate(earned)) return res.status(400).json({ error: "Date must look like 2027-01-26" });
  if (earned > localToday()) return res.status(400).json({ error: "A comp-off is earned by work already done, so the date cannot be in the future" });
  try {
    const [mgr] = await pool.query("SELECT id FROM employees WHERE role = 'manager' ORDER BY id LIMIT 1");
    const [result] = await pool.query(
      "INSERT INTO comp_off_credits (employee_id, earned_on, reason, approved_by) VALUES (?, ?, ?, ?)",
      [employeeId, earned, (req.body.reason || "").trim().slice(0, 200) || "Worked on a holiday or weekly off", mgr.length ? mgr[0].id : null]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    handleError(res, err, "save the comp-off");
  }
});

module.exports = router;
