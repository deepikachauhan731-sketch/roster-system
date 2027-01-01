const pool = require("../db");
const { addDays, monthDates } = require("./dates");

const fmt = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;

// Roster banane ke liye jo bhi data chahiye wo database se ek jagah laata hai
async function loadInputs(year, month) {
  const dates = monthDates(year, month);
  const first = dates[0];
  const last = dates[dates.length - 1];

  const [employees] = await pool.query(
    `SELECT id, name, pod_id, preferred_off_day, max_consecutive_days
     FROM employees WHERE is_active = 1 AND role <> 'manager' ORDER BY id`
  );
  const [podRows] = await pool.query("SELECT id, name FROM pods");
  const [processes] = await pool.query(
    `SELECT p.id, p.brand_id, b.name AS brand, p.name, p.working_rule, p.min_staff
     FROM processes p JOIN brands b ON b.id = p.brand_id ORDER BY p.id`
  );
  const [assignments] = await pool.query(
    "SELECT employee_id, process_id, is_backup FROM assignments"
  );
  const [holidayRows] = await pool.query(`SELECT ${fmt("holiday_date")} AS d FROM holidays`);
  const [overrideRows] = await pool.query(
    `SELECT process_id, ${fmt("override_date")} AS d, min_staff FROM day_overrides`
  );
  const [leaveRows] = await pool.query(
    `SELECT employee_id, leave_type, ${fmt("start_date")} AS start, ${fmt("end_date")} AS end
     FROM leaves WHERE status = 'approved' AND start_date <= ? AND end_date >= ?`,
    [last, first]
  );

  // Pichle mahine ka roster (agar hai) taaki mahine ki seema par hafte sahi ginein
  const history = new Map();
  const prevStart = addDays(first, -6);
  const prevEnd = addDays(first, -1);
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const [prev] = await pool.query(
    `SELECT id FROM rosters WHERE roster_year = ? AND roster_month = ?
     ORDER BY version DESC LIMIT 1`,
    [prevYear, prevMonth]
  );
  if (prev.length) {
    const [rows] = await pool.query(
      `SELECT employee_id, ${fmt("entry_date")} AS d, status
       FROM roster_entries WHERE roster_id = ? AND entry_date BETWEEN ? AND ?`,
      [prev[0].id, prevStart, prevEnd]
    );
    for (const r of rows) history.set(r.employee_id + "|" + r.d, r.status);
  }

  return {
    year,
    month,
    employees,
    pods: new Map(podRows.map((p) => [p.id, p.name])),
    processes,
    assignments: assignments.map((a) => ({ ...a, is_backup: Boolean(a.is_backup) })),
    holidays: new Set(holidayRows.map((r) => r.d)),
    overrides: new Map(overrideRows.map((r) => [r.process_id + "|" + r.d, r.min_staff])),
    leaves: leaveRows,
    history,
  };
}

module.exports = { loadInputs };
