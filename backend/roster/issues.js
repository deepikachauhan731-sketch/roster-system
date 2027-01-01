const pool = require("../db");
const { loadInputs } = require("./data");
const { checkRoster } = require("./checker");

const fmt = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;
// Ek problem ki pehchaan: type + process + insaan + date
const keyOf = (i) => [i.issue_type, i.process_id || "", i.employee_id || "", i.issue_date || ""].join("|");

// Roster ko check karta hai aur problems ko save karta hai.
// Pehle se maujood problem ki state (open / ignored) yaad rakhta hai,
// naye problems ko "new" mark karta hai, aur jo theek ho gayi use "resolved" karta hai.
async function runCheck(rosterId) {
  const [rosters] = await pool.query(
    "SELECT id, roster_year AS year, roster_month AS month FROM rosters WHERE id = ?",
    [rosterId]
  );
  if (rosters.length === 0) return null;
  const roster = rosters[0];

  const input = await loadInputs(roster.year, roster.month);
  const [entries] = await pool.query(
    `SELECT employee_id, ${fmt("entry_date")} AS date, status FROM roster_entries WHERE roster_id = ?`,
    [rosterId]
  );
  const [allocations] = await pool.query(
    `SELECT employee_id, ${fmt("entry_date")} AS date, process_id FROM roster_assignments WHERE roster_id = ?`,
    [rosterId]
  );

  const found = checkRoster({ ...input, entries, allocations });

  const [existing] = await pool.query(
    `SELECT id, issue_type, process_id, employee_id, ${fmt("issue_date")} AS issue_date, state
     FROM issues WHERE roster_id = ?`,
    [rosterId]
  );
  const byKey = new Map(existing.map((e) => [keyOf(e), e]));

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("UPDATE issues SET is_new = 0 WHERE roster_id = ?", [rosterId]);

    const seen = new Set();
    for (const i of found) {
      const k = keyOf(i);
      seen.add(k);
      const old = byKey.get(k);
      if (!old) {
        await conn.query(
          `INSERT INTO issues (roster_id, process_id, employee_id, issue_date, severity, issue_type, message, suggestion, state, is_new)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', 1)`,
          [rosterId, i.process_id, i.employee_id, i.issue_date, i.severity, i.issue_type, i.message, i.suggestion]
        );
      } else if (old.state === "resolved") {
        // Problem wapas aa gayi
        await conn.query(
          `UPDATE issues SET state = 'open', is_new = 1, first_seen_at = NOW(),
             severity = ?, message = ?, suggestion = ? WHERE id = ?`,
          [i.severity, i.message, i.suggestion, old.id]
        );
      } else {
        await conn.query("UPDATE issues SET severity = ?, message = ?, suggestion = ? WHERE id = ?", [
          i.severity,
          i.message,
          i.suggestion,
          old.id,
        ]);
      }
    }
    for (const old of existing) {
      if (!seen.has(keyOf(old)) && old.state !== "resolved") {
        await conn.query("UPDATE issues SET state = 'resolved', is_new = 0 WHERE id = ?", [old.id]);
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return summary(rosterId);
}

async function summary(rosterId) {
  const [rows] = await pool.query(
    `SELECT severity, COUNT(*) AS n, SUM(is_new) AS new_n
     FROM issues WHERE roster_id = ? AND state = 'open' GROUP BY severity`,
    [rosterId]
  );
  const out = { must_fix: 0, warning: 0, preference: 0, new: 0 };
  for (const r of rows) {
    out[r.severity] = r.n;
    out.new += Number(r.new_n);
  }
  return out;
}

module.exports = { runCheck, summary };
