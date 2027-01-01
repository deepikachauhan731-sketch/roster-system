const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const { localToday, windowState, validateRequest, daysBetween } = require("../roster/leaveRules");
const edit = require("../roster/edit");
const { requireRole } = require("../auth");
const manager = requireRole("manager");
const router = express.Router();

const fmt = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;
const fail = (res, err, action) =>
  err.status ? res.status(err.status).json({ error: err.message }) : handleError(res, err, action);

async function getSetting(key, fallback) {
  const [rows] = await pool.query("SELECT setting_value FROM settings WHERE setting_key = ?", [key]);
  return rows.length ? Number(rows[0].setting_value) : fallback;
}

async function currentWindow() {
  const start = await getSetting("leave_window_start_day", 20);
  const end = await getSetting("leave_window_end_day", 27);
  return { today: localToday(), ...windowState(localToday(), start, end) };
}

// Abhi koi manager login nahi hai, isliye decisions manager ke naam se likhe jate hain
async function managerId() {
  const [rows] = await pool.query("SELECT id FROM employees WHERE role = 'manager' ORDER BY id LIMIT 1");
  return rows.length ? rows[0].id : null;
}

// READ: request window ki halat
router.get("/window", async (req, res) => {
  try {
    res.json(await currentWindow());
  } catch (err) {
    handleError(res, err, "load the request window");
  }
});

// UPDATE: window ke din badalna (setting hai, code mein fixed nahi)
router.put("/window", manager, async (req, res) => {
  const start = Number(req.body.start_day);
  const end = Number(req.body.end_day);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > 28 || start > end)
    return res.status(400).json({ error: "Choose days between 1 and 28, and the start must not be after the end" });
  try {
    for (const [key, value] of [["leave_window_start_day", start], ["leave_window_end_day", end]]) {
      await pool.query(
        "INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)",
        [key, String(value)]
      );
    }
    res.json(await currentWindow());
  } catch (err) {
    handleError(res, err, "save the request window");
  }
});

// READ: saari requests (optional: ?status=pending  ?employee_id=5)
router.get("/", async (req, res) => {
  try {
    const where = [];
    const params = [];
    // Employee aur pod lead sirf apni requests dekhte hain
    const employeeFilter = req.user.role === "manager" ? req.query.employee_id : req.user.employee_id || 0;
    if (req.query.status) {
      where.push("l.status = ?");
      params.push(req.query.status);
    }
    if (employeeFilter) {
      where.push("l.employee_id = ?");
      params.push(employeeFilter);
    }
    const [rows] = await pool.query(
      `SELECT l.id, l.employee_id, e.name AS employee, p.name AS pod, l.leave_type,
              ${fmt("l.start_date")} AS start_date, ${fmt("l.end_date")} AS end_date,
              DATEDIFF(l.end_date, l.start_date) + 1 AS days,
              l.status, l.reason, l.decision_note, d.name AS decided_by, l.decided_at, l.created_at
       FROM leaves l
       JOIN employees e ON e.id = l.employee_id
       LEFT JOIN pods p ON p.id = e.pod_id
       LEFT JOIN employees d ON d.id = l.decided_by
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY FIELD(l.status, 'pending', 'approved', 'rejected'), l.start_date, l.id`,
      params
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load leave requests");
  }
});

// CREATE: employee ki request
router.post("/", requireRole("employee", "pod_lead"), async (req, res) => {
  try {
    const employeeId = req.user.employee_id; // hamesha khud ke liye, body mein kuch bhi likha ho
    const [emp] = await pool.query("SELECT id, role FROM employees WHERE id = ? AND is_active = 1", [employeeId]);
    if (emp.length === 0) return res.status(400).json({ error: "Choose an employee" });
    if (emp[0].role === "manager") return res.status(400).json({ error: "The manager does not send leave requests" });

    const win = await currentWindow();
    const problem = validateRequest(req.body, { today: win.today, window: win });
    if (problem) return res.status(problem.startsWith("The request window is closed") ? 403 : 400).json({ error: problem });

    const [overlap] = await pool.query(
      `SELECT id FROM leaves WHERE employee_id = ? AND status IN ('pending', 'approved')
       AND start_date <= ? AND end_date >= ?`,
      [employeeId, req.body.end_date, req.body.start_date]
    );
    if (overlap.length) return res.status(409).json({ error: "This employee already has a request or leave on some of these days" });

    if (req.body.leave_type === "comp_off") {
      const [[{ free }]] = await pool.query(
        `SELECT (SELECT COUNT(*) FROM comp_off_credits WHERE employee_id = ? AND used_on IS NULL)
              - (SELECT COUNT(*) FROM leaves WHERE employee_id = ? AND leave_type = 'comp_off' AND status = 'pending') AS free`,
        [employeeId, employeeId]
      );
      if (free < 1) return res.status(409).json({ error: "No unused comp-off credit. A comp-off must be earned first." });
    }

    const [result] = await pool.query(
      "INSERT INTO leaves (employee_id, leave_type, start_date, end_date, status, reason) VALUES (?, ?, ?, ?, 'pending', ?)",
      [employeeId, req.body.leave_type, req.body.start_date, req.body.end_date, (req.body.reason || "").trim().slice(0, 255) || null]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    handleError(res, err, "send the request");
  }
});

// READ ONE: approve karne se pehle asar
router.get("/:id/impact", manager, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, employee_id, leave_type, ${fmt("start_date")} AS start_date, ${fmt("end_date")} AS end_date, status
       FROM leaves WHERE id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Request not found" });
    res.json(await edit.leaveImpact(rows[0]));
  } catch (err) {
    fail(res, err, "work out the impact");
  }
});

// DECISION: manager approve ya reject karta hai
router.put("/:id/decision", manager, async (req, res) => {
  const decision = req.body.decision;
  if (!["approved", "rejected"].includes(decision))
    return res.status(400).json({ error: "Decision must be approved or rejected" });
  try {
    const [rows] = await pool.query(
      `SELECT id, employee_id, leave_type, ${fmt("start_date")} AS start_date, ${fmt("end_date")} AS end_date, status
       FROM leaves WHERE id = ?`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Request not found" });
    const leave = rows[0];
    if (leave.status !== "pending") return res.status(409).json({ error: `This request is already ${leave.status}` });

    if (decision === "approved" && leave.leave_type === "comp_off") {
      const [credits] = await pool.query(
        "SELECT id FROM comp_off_credits WHERE employee_id = ? AND used_on IS NULL ORDER BY earned_on, id LIMIT 1",
        [leave.employee_id]
      );
      if (credits.length === 0) return res.status(409).json({ error: "No unused comp-off credit to use" });
      await pool.query("UPDATE comp_off_credits SET used_on = ? WHERE id = ?", [leave.start_date, credits[0].id]);
    }

    await pool.query(
      "UPDATE leaves SET status = ?, decided_by = ?, decided_at = NOW(), decision_note = ? WHERE id = ?",
      [decision, await managerId(), (req.body.note || "").trim().slice(0, 255) || null, leave.id]
    );

    // Sirf approved leave roster badalti hai
    let rosters = [];
    if (decision === "approved") rosters = await edit.applyApprovedLeave(leave);
    res.json({ id: leave.id, status: decision, rosters });
  } catch (err) {
    fail(res, err, "save the decision");
  }
});

// DELETE: employee apni pending request wapas le sakta hai
router.delete("/:id", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT status, employee_id FROM leaves WHERE id = ?", [req.params.id]);
    if (rows.length === 0 || (req.user.role !== "manager" && rows[0].employee_id !== req.user.employee_id))
      return res.status(404).json({ error: "Request not found" });
    if (rows[0].status !== "pending") return res.status(409).json({ error: "Only a pending request can be cancelled" });
    await pool.query("DELETE FROM leaves WHERE id = ?", [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "cancel the request");
  }
});

module.exports = router;
