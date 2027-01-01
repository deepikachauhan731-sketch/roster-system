const express = require("express");
const pool = require("../db");
const { handleError } = require("../helpers");
const { loadInputs } = require("../roster/data");
const { generateRoster } = require("../roster/generator");
const { findGaps, neededStaff } = require("../roster/coverage");
const { monthDates } = require("../roster/dates");
const { runCheck } = require("../roster/issues");
const edit = require("../roster/edit");
const { requireRole } = require("../auth");
const { visibleStatuses, scopeRosterPayload } = require("../roster/scope");
const manager = requireRole("manager");

// edit.js ke errors (jaise 409) ko sahi status ke saath bhejna
const fail = (res, err, action) =>
  err.status ? res.status(err.status).json({ error: err.message }) : handleError(res, err, action);
const router = express.Router();

// Har process ko har din kitne log chahiye (sirf jahan 0 se zyada)
function demand(dates, input) {
  const out = [];
  for (const d of dates) {
    for (const p of input.processes) {
      const n = neededStaff(p, d, input.holidays, input.overrides);
      if (n > 0) out.push([p.id, d, n]);
    }
  }
  return out;
}

const fmt = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;

// READ: saare rosters (har mahine ke saare versions)
router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, roster_year AS year, roster_month AS month, version, status, created_at, approved_at
       FROM rosters WHERE status IN (?) ORDER BY roster_year DESC, roster_month DESC, version DESC`,
      [visibleStatuses(req.user.role)]
    );
    res.json(rows);
  } catch (err) {
    handleError(res, err, "load rosters");
  }
});

// CREATE: mahine ka naya roster banana (har baar naya version)
router.post("/generate", manager, async (req, res) => {
  const year = Number(req.body.year);
  const month = Number(req.body.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100)
    return res.status(400).json({ error: "Year must be between 2000 and 2100" });
  if (!Number.isInteger(month) || month < 1 || month > 12)
    return res.status(400).json({ error: "Month must be 1 to 12" });

  const conn = await pool.getConnection();
  try {
    const input = await loadInputs(year, month);

    // Pichle version ke manual badlav (agar manager ne rakhne ko kaha)
    input.manual = new Map();
    if (req.body.keep_manual) {
      const [latest] = await pool.query(
        "SELECT id FROM rosters WHERE roster_year = ? AND roster_month = ? ORDER BY version DESC LIMIT 1",
        [year, month]
      );
      if (latest.length) {
        const [rows] = await pool.query(
          `SELECT employee_id, ${fmt("entry_date")} AS d, status FROM roster_entries
           WHERE roster_id = ? AND is_manual = 1`,
          [latest[0].id]
        );
        for (const r of rows) input.manual.set(r.employee_id + "|" + r.d, r.status);
      }
    }
    const result = generateRoster(input);

    await conn.beginTransaction();
    const [[{ next }]] = await conn.query(
      "SELECT COALESCE(MAX(version), 0) + 1 AS next FROM rosters WHERE roster_year = ? AND roster_month = ?",
      [year, month]
    );
    const [created] = await conn.query(
      "INSERT INTO rosters (roster_year, roster_month, version, status) VALUES (?, ?, ?, 'draft')",
      [year, month, next]
    );
    const rosterId = created.insertId;

    await conn.query(
      "INSERT INTO roster_entries (roster_id, employee_id, entry_date, status, is_manual) VALUES ?",
      [result.entries.map((e) => [rosterId, e.employee_id, e.date, e.status, input.manual.has(e.employee_id + "|" + e.date) ? 1 : 0])]
    );
    if (result.allocations.length) {
      await conn.query(
        "INSERT INTO roster_assignments (roster_id, employee_id, entry_date, process_id) VALUES ?",
        [result.allocations.map((a) => [rosterId, a.employee_id, a.date, a.process_id])]
      );
    }
    await conn.commit();

    const issues = await runCheck(rosterId);
    res.status(201).json({ id: rosterId, version: next, gaps: result.gaps.length, kept_manual: result.lockedCount, issues });
  } catch (err) {
    await conn.rollback();
    handleError(res, err, "generate roster");
  } finally {
    conn.release();
  }
});

// EDIT: grid mein ek insaan ka ek din badalna
router.put("/:id/entries", manager, async (req, res) => {
  try {
    res.json(await edit.editEntry(Number(req.params.id), req.body));
  } catch (err) {
    fail(res, err, "edit this day");
  }
});

// EMERGENCY: ek insaan ek din ke liye available nahi
router.post("/:id/emergency", manager, async (req, res) => {
  try {
    res.status(201).json(await edit.emergency(Number(req.params.id), req.body));
  } catch (err) {
    fail(res, err, "record the emergency");
  }
});

// OPTIONS: ek gap ko bharne ke tareeke (?issue_id=12)
router.get("/:id/options", manager, async (req, res) => {
  try {
    const { options } = await edit.getOptions(Number(req.params.id), Number(req.query.issue_id));
    res.json(options.map(edit.publicOption));
  } catch (err) {
    fail(res, err, "load options");
  }
});

// APPLY: chuna hua tareeka lagana
router.post("/:id/apply", manager, async (req, res) => {
  try {
    res.json(await edit.applyOption(Number(req.params.id), req.body));
  } catch (err) {
    fail(res, err, "apply this option");
  }
});

// CHECK: roster ko dobara check karna
router.post("/:id/check", manager, async (req, res) => {
  try {
    const issues = await runCheck(Number(req.params.id));
    if (!issues) return res.status(404).json({ error: "Roster not found" });
    res.json(issues);
  } catch (err) {
    handleError(res, err, "check roster");
  }
});

// READ: ek roster ki saari problems (must fix pehle, phir date ke hisaab se)
router.get("/:id/issues", manager, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT i.id, i.severity, i.issue_type, ${fmt("i.issue_date")} AS issue_date,
              i.message, i.suggestion, i.state, i.is_new, i.process_id, i.employee_id,
              e.name AS employee
       FROM issues i
       LEFT JOIN employees e ON e.id = i.employee_id
       WHERE i.roster_id = ?
       ORDER BY FIELD(i.severity, 'must_fix', 'warning', 'preference'), i.issue_date, i.id`,
      [req.params.id]
    );
    res.json(rows.map((r) => ({ ...r, is_new: Boolean(r.is_new) })));
  } catch (err) {
    handleError(res, err, "load issues");
  }
});

// READ: kisi mahine ka latest published roster (employees aur brands sirf yahi dekhenge)
router.get("/published", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, roster_year AS year, roster_month AS month, version, status, approved_at
       FROM rosters WHERE roster_year = ? AND roster_month = ? AND status = 'published'
       ORDER BY version DESC LIMIT 1`,
      [Number(req.query.year), Number(req.query.month)]
    );
    if (rows.length === 0) return res.status(404).json({ error: "No published roster for this month yet" });
    res.json(rows[0]);
  } catch (err) {
    handleError(res, err, "load the published roster");
  }
});

// STATUS: draft -> in review -> approved -> published
const STEPS = {
  submit_review: { from: ["draft"], to: "in_review", label: "send for review" },
  approve: { from: ["in_review"], to: "approved", label: "approve" },
  publish: { from: ["approved"], to: "published", label: "publish" },
  back_to_draft: { from: ["in_review", "approved"], to: "draft", label: "move back to draft" },
};

router.put("/:id/status", manager, async (req, res) => {
  const step = STEPS[req.body.action];
  if (!step) return res.status(400).json({ error: "Action must be one of: " + Object.keys(STEPS).join(", ") });
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query("SELECT id, status FROM rosters WHERE id = ?", [id]);
    if (rows.length === 0) return res.status(404).json({ error: "Roster not found" });
    const current = rows[0].status;
    if (!step.from.includes(current))
      return res.status(409).json({ error: `You cannot ${step.label} while the roster is ${current.replace("_", " ")}` });

    if (req.body.action === "publish") {
      // Publish se pehle taaza check, phir khule must-fix gino
      await runCheck(id);
      const [[{ n }]] = await pool.query(
        "SELECT COUNT(*) AS n FROM issues WHERE roster_id = ? AND state = 'open' AND severity = 'must_fix'",
        [id]
      );
      if (n > 0)
        return res.status(409).json({
          error: `${n} must-fix problem${n > 1 ? "s are" : " is"} still open. Fix ${n > 1 ? "them" : "it"} or ignore ${n > 1 ? "them" : "it"} on purpose before publishing.`,
        });
    }

    if (req.body.action === "approve") {
      const [mgr] = await pool.query("SELECT id FROM employees WHERE role = 'manager' ORDER BY id LIMIT 1");
      await pool.query("UPDATE rosters SET status = ?, approved_by = ?, approved_at = NOW() WHERE id = ?", [
        step.to,
        mgr.length ? mgr[0].id : null,
        id,
      ]);
    } else if (req.body.action === "back_to_draft") {
      await pool.query("UPDATE rosters SET status = ?, approved_by = NULL, approved_at = NULL WHERE id = ?", [step.to, id]);
    } else {
      await pool.query("UPDATE rosters SET status = ? WHERE id = ?", [step.to, id]);
    }
    const [[row]] = await pool.query(
      `SELECT r.id, r.status, r.approved_at, m.name AS approved_by
       FROM rosters r LEFT JOIN employees m ON m.id = r.approved_by WHERE r.id = ?`,
      [id]
    );
    res.json(row);
  } catch (err) {
    handleError(res, err, "change the roster status");
  }
});

// READ ONE: ek roster poora (grid banane ke liye)
router.get("/:id", async (req, res) => {
  try {
    const [rosters] = await pool.query(
      `SELECT r.id, r.roster_year AS year, r.roster_month AS month, r.version, r.status, r.created_at,
              r.approved_at, m.name AS approved_by
       FROM rosters r LEFT JOIN employees m ON m.id = r.approved_by WHERE r.id = ?`,
      [req.params.id]
    );
    if (rosters.length === 0 || !visibleStatuses(req.user.role).includes(rosters[0].status))
      return res.status(404).json({ error: "Roster not found" });
    const roster = rosters[0];

    const [entries] = await pool.query(
      `SELECT employee_id, ${fmt("entry_date")} AS date, status, is_manual
       FROM roster_entries WHERE roster_id = ?`,
      [roster.id]
    );
    const [allocations] = await pool.query(
      `SELECT employee_id, ${fmt("entry_date")} AS date, process_id
       FROM roster_assignments WHERE roster_id = ?`,
      [roster.id]
    );
    const [employees] = await pool.query(
      `SELECT e.id, e.name, e.pod_id, p.name AS pod
       FROM employees e LEFT JOIN pods p ON p.id = e.pod_id
       WHERE e.id IN (SELECT DISTINCT employee_id FROM roster_entries WHERE roster_id = ?)
       ORDER BY e.pod_id, e.name`,
      [roster.id]
    );

    const input = await loadInputs(roster.year, roster.month);
    const dates = monthDates(roster.year, roster.month);
    const gaps = findGaps({
      dates,
      processes: input.processes,
      holidays: input.holidays,
      overrides: input.overrides,
      allocations,
    });

    res.json(scopeRosterPayload(req.user, {
      roster,
      dates,
      holidays: dates.filter((d) => input.holidays.has(d)),
      employees,
      entries,
      allocations,
      processes: input.processes.map((p) => ({ id: p.id, brand_id: p.brand_id, brand: p.brand, name: p.name })),
      assignments: input.assignments
        .filter((a) => employees.some((e) => e.id === a.employee_id))
        .map((a) => ({ employee_id: a.employee_id, process_id: a.process_id, is_backup: a.is_backup })),
      demand: demand(dates, input),
      gaps,
    }));
  } catch (err) {
    handleError(res, err, "load roster");
  }
});

// DELETE: sirf draft roster hatana
router.delete("/:id", manager, async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT status FROM rosters WHERE id = ?", [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: "Roster not found" });
    if (rows[0].status !== "draft")
      return res.status(409).json({ error: "Only a draft roster can be deleted" });
    await pool.query("DELETE FROM rosters WHERE id = ?", [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    handleError(res, err, "delete roster");
  }
});

module.exports = router;
