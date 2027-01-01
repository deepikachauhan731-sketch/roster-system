// Roster banne ke baad badlav: emergency, ek din ka edit, aur "options" (kaun cover kar sakta hai).
// Rule: sirf utne hi din badalte hain jitne zaroori hain. Poora mahina dobara nahi banta.
const pool = require("../db");
const { loadInputs } = require("./data");
const { runCheck } = require("./issues");
const { addDays, mondayOf, monthDates, dayName } = require("./dates");
const { neededStaff } = require("./coverage");

const fmt = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;
const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const nice = (iso) => `${dayName(iso)} ${Number(iso.slice(8))} ${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]}`;
const EDITABLE_STATUS = ["working", "weekly_off", "leave", "comp_off"];

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// ---------- Roster ki poori state memory mein laana ----------
async function loadState(rosterId) {
  const [rosters] = await pool.query(
    "SELECT id, roster_year AS year, roster_month AS month, version, status FROM rosters WHERE id = ?",
    [rosterId]
  );
  if (rosters.length === 0) throw httpError(404, "Roster not found");
  const roster = rosters[0];
  const input = await loadInputs(roster.year, roster.month);
  const [entries] = await pool.query(
    `SELECT employee_id, ${fmt("entry_date")} AS date, status, is_manual FROM roster_entries WHERE roster_id = ?`,
    [rosterId]
  );
  const [allocations] = await pool.query(
    `SELECT employee_id, ${fmt("entry_date")} AS date, process_id FROM roster_assignments WHERE roster_id = ?`,
    [rosterId]
  );

  const dates = monthDates(roster.year, roster.month);
  const inRoster = new Set(entries.map((e) => e.employee_id));
  const people = input.employees.filter((e) => inRoster.has(e.id));
  const procById = new Map(input.processes.map((p) => [p.id, p]));
  const status = new Map(entries.map((e) => [e.employee_id + "|" + e.date, e.status]));
  const allocByDate = new Map(dates.map((d) => [d, []]));
  for (const a of allocations) allocByDate.get(a.date)?.push(a);

  const mainProcs = new Map(people.map((e) => [e.id, []]));
  const mainSet = new Set();
  for (const a of input.assignments) {
    if (a.is_backup || !mainProcs.has(a.employee_id)) continue;
    mainProcs.get(a.employee_id).push(a.process_id);
    mainSet.add(a.employee_id + "|" + a.process_id);
  }
  const backupEmps = new Map(input.processes.map((p) => [p.id, []]));
  for (const a of input.assignments) {
    if (a.is_backup && inRoster.has(a.employee_id)) backupEmps.get(a.process_id)?.push(a.employee_id);
  }

  return {
    roster,
    input,
    dates,
    people,
    empById: new Map(people.map((e) => [e.id, e])),
    processes: input.processes,
    procById,
    assignments: input.assignments.filter((a) => inRoster.has(a.employee_id)),
    status,
    hist: input.history,
    allocByDate,
    mainProcs,
    mainSet,
    backupEmps,
    need: (pid, d) => neededStaff(procById.get(pid), d, input.holidays, input.overrides),
  };
}

const st = (state, status, id, d) => status.get(id + "|" + d) ?? state.hist.get(id + "|" + d);

function ensureEditable(state) {
  if (!["draft", "in_review"].includes(state.roster.status))
    throw httpError(409, "This roster is approved or published and cannot be edited");
}

// ---------- Ek din ki allocation theek karna ----------
function fixDay(state, status, allocs, date) {
  const { need, people, mainProcs, mainSet, processes, backupEmps } = state;
  const working = (id) => status.get(id + "|" + date) === "working";

  // 1. jo allocation ab bhi sahi hain unhe rakho
  let list = [];
  const have = new Set();
  for (const a of allocs) {
    const k = a.employee_id + "|" + a.process_id;
    if (have.has(k) || !working(a.employee_id) || need(a.process_id, date) === 0) continue;
    have.add(k);
    list.push({ employee_id: a.employee_id, date, process_id: a.process_id });
  }
  // 2. working owner apne chalte processes ko khud cover karta hai
  for (const e of people) {
    if (!working(e.id)) continue;
    for (const pid of mainProcs.get(e.id)) {
      const k = e.id + "|" + pid;
      if (need(pid, date) > 0 && !have.has(k)) {
        have.add(k);
        list.push({ employee_id: e.id, date, process_id: pid });
      }
    }
  }
  // 3. jahan zyada log ho gaye wahan extra backup ko free karo
  for (const p of processes) {
    const n = need(p.id, date);
    let extra = list.filter((a) => a.process_id === p.id).length - n;
    for (let i = list.length - 1; i >= 0 && extra > 0; i--) {
      if (list[i].process_id === p.id && !mainSet.has(list[i].employee_id + "|" + p.id)) {
        list.splice(i, 1);
        extra--;
      }
    }
  }
  // 4. jahan log kam hain wahan khali backup do (ek backup = ek process)
  const busy = new Set(list.map((a) => a.employee_id));
  const slots = [];
  for (const p of processes) {
    const n = need(p.id, date);
    for (let k = list.filter((a) => a.process_id === p.id).length; k < n; k++) slots.push(p.id);
  }
  if (slots.length) {
    const cands = slots.map((pid) =>
      backupEmps.get(pid).filter((id) => working(id) && !busy.has(id)).sort((a, b) => a - b)
    );
    const order = slots.map((_, i) => i).sort((a, b) => cands[a].length - cands[b].length);
    const matchOf = new Map();
    const tryAssign = (slot, seen) => {
      for (const id of cands[slot]) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (!matchOf.has(id) || tryAssign(matchOf.get(id), seen)) {
          matchOf.set(id, slot);
          return true;
        }
      }
      return false;
    };
    for (const slot of order) tryAssign(slot, new Set());
    for (const [id, slot] of matchOf) list.push({ employee_id: id, date, process_id: slots[slot] });
  }
  return list;
}

function shortage(state, list, date) {
  let total = 0;
  for (const p of state.processes) {
    const n = state.need(p.id, date);
    if (n === 0) continue;
    total += Math.max(0, n - list.filter((a) => a.process_id === p.id).length);
  }
  return total;
}

// 6 din ka niyam badlav ke baad bhi bacha hai ya nahi
function stretchOk(state, status, emp) {
  const maxC = emp.max_consecutive_days || 6;
  const timeline = [];
  for (let i = 6; i >= 1; i--) timeline.push(addDays(state.dates[0], -i));
  timeline.push(...state.dates);
  let run = 0;
  for (const d of timeline) {
    if (st(state, status, emp.id, d) === "working") {
      run++;
      if (run > maxC) return false;
    } else run = 0;
  }
  return true;
}

// Badlav ko memory mein try karna: pehle/baad mein kitne gap hain
function simulate(state, changes, covers) {
  const status = new Map(state.status);
  for (const c of changes) status.set(c.employee_id + "|" + c.date, c.status);
  const dates = [...new Set([...changes.map((c) => c.date), ...covers.map((c) => c.date)])];
  const newAllocs = new Map();
  let before = 0;
  let after = 0;
  for (const d of dates) {
    const cur = state.allocByDate.get(d) || [];
    before += shortage(state, cur, d);
    const start = cur.concat(covers.filter((c) => c.date === d).map((c) => ({ ...c })));
    const fixed = fixDay(state, status, start, d);
    newAllocs.set(d, fixed);
    after += shortage(state, fixed, d);
  }
  const stretchFine = [...new Set(changes.map((c) => c.employee_id))].every((id) =>
    stretchOk(state, status, state.empById.get(id))
  );
  return { status, newAllocs, before, after, stretchFine };
}

// ---------- Database mein likhna ----------
async function persist(state, sim, changes, extra) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const c of changes) {
      await conn.query(
        "UPDATE roster_entries SET status = ?, is_manual = 1 WHERE roster_id = ? AND employee_id = ? AND entry_date = ?",
        [c.status, state.roster.id, c.employee_id, c.date]
      );
    }
    for (const [date, list] of sim.newAllocs) {
      await conn.query("DELETE FROM roster_assignments WHERE roster_id = ? AND entry_date = ?", [state.roster.id, date]);
      if (list.length) {
        await conn.query(
          "INSERT INTO roster_assignments (roster_id, employee_id, entry_date, process_id) VALUES ?",
          [list.map((a) => [state.roster.id, a.employee_id, date, a.process_id])]
        );
      }
    }
    if (extra) await extra(conn);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return runCheck(state.roster.id);
}

function checkEmployeeDate(state, employeeId, date) {
  if (!state.empById.has(employeeId)) throw httpError(400, "This employee is not part of the roster");
  if (!state.dates.includes(date)) throw httpError(400, "The date is outside this roster's month");
}

// ---------- 1. Grid mein ek din badalna ----------
async function editEntry(rosterId, body) {
  const state = await loadState(rosterId);
  ensureEditable(state);
  const employeeId = Number(body.employee_id);
  const { date, status } = body;
  checkEmployeeDate(state, employeeId, date);
  if (!EDITABLE_STATUS.includes(status))
    throw httpError(400, "Status must be one of: " + EDITABLE_STATUS.join(", "));
  if (state.status.get(employeeId + "|" + date) === status) return { summary: await runCheck(rosterId), changed: false };

  const changes = [{ employee_id: employeeId, date, status }];
  const sim = simulate(state, changes, []);
  const summary = await persist(state, sim, changes);
  return { summary, changed: true };
}

// ---------- 2. Emergency: ek insaan ek din ke liye available nahi ----------
async function emergency(rosterId, body) {
  const state = await loadState(rosterId);
  ensureEditable(state);
  const employeeId = Number(body.employee_id);
  const { date } = body;
  checkEmployeeDate(state, employeeId, date);
  const current = state.status.get(employeeId + "|" + date);
  if (current !== "working")
    throw httpError(409, `${state.empById.get(employeeId).name} is already not working that day (${current.replace("_", " ")})`);

  const reason = (body.reason || "").trim().slice(0, 200) || "Emergency";
  const changes = [{ employee_id: employeeId, date, status: "leave" }];
  const sim = simulate(state, changes, []);
  const summary = await persist(state, sim, changes, async (conn) => {
    await conn.query(
      `INSERT INTO leaves (employee_id, leave_type, start_date, end_date, status, reason, decided_at)
       VALUES (?, 'emergency', ?, ?, 'approved', ?, NOW())`,
      [employeeId, date, date, reason]
    );
  });
  return { summary };
}

// ---------- 3. Options: gap kaise bharein (order: backup, off khiskana, comp-off, free colleague) ----------
function buildOptions(state, issue) {
  const proc = state.procById.get(issue.process_id);
  if (!proc || !issue.issue_date) return [];
  const date = issue.issue_date;
  const cur = state.allocByDate.get(date) || [];
  const presentOf = (pid) => cur.filter((a) => a.process_id === pid).length;
  const short = state.processes.filter(
    (p) => p.brand_id === proc.brand_id && state.need(p.id, date) > 0 && presentOf(p.id) < state.need(p.id, date)
  );
  if (short.length === 0) return [];
  const target = short[0];
  const label = `${target.brand} - ${target.name}`;
  const name = (id) => state.empById.get(id).name;
  const options = [];

  const assigned = state.assignments.filter((a) => a.process_id === target.id);
  const assignedIds = new Set(assigned.map((a) => a.employee_id));
  const cover = (id) => [{ employee_id: id, process_id: target.id, date }];
  const good = (sim) => sim.after < sim.before && sim.stretchFine;

  // (a) backup jo us din khali hai
  for (const a of assigned.filter((x) => x.is_backup)) {
    const id = a.employee_id;
    if (state.status.get(id + "|" + date) !== "working") continue;
    if (cur.some((x) => x.employee_id === id)) continue;
    if (good(simulate(state, [], cover(id)))) {
      options.push({
        kind: "assign_backup", employee_id: id, process_id: target.id, date,
        label: `Use backup ${name(id)}`,
        detail: `${name(id)} is a backup for ${label} and is free on ${nice(date)}.`,
        changes: [], covers: cover(id),
      });
    }
  }

  // (b) ek colleague ka weekly off usi hafte mein khiskana, (c) nahi to comp-off swap
  const monday = mondayOf(date);
  for (const id of assignedIds) {
    if (state.status.get(id + "|" + date) !== "weekly_off") continue;
    let found = false;
    for (let k = 0; k < 7 && !found; k++) {
      const to = addDays(monday, k);
      if (to === date || !state.dates.includes(to) || state.status.get(id + "|" + to) !== "working") continue;
      const changes = [{ employee_id: id, date, status: "working" }, { employee_id: id, date: to, status: "weekly_off" }];
      if (good(simulate(state, changes, []))) {
        options.push({
          kind: "move_off", employee_id: id, process_id: target.id, date, to_date: to,
          label: `Move ${name(id)}'s weekly off`,
          detail: `${name(id)} works on ${nice(date)} and takes the weekly off on ${nice(to)} instead. No new gap appears.`,
          changes, covers: [],
        });
        found = true;
      }
    }
    for (let k = 1; k <= 14 && !found; k++) {
      const comp = addDays(date, k);
      if (!state.dates.includes(comp) || state.status.get(id + "|" + comp) !== "working") continue;
      const changes = [{ employee_id: id, date, status: "working" }, { employee_id: id, date: comp, status: "comp_off" }];
      if (good(simulate(state, changes, []))) {
        options.push({
          kind: "comp_off_swap", employee_id: id, process_id: target.id, date, comp_date: comp,
          label: `Comp-off swap with ${name(id)}`,
          detail: `${name(id)} works on the off day ${nice(date)} and gets a comp-off on ${nice(comp)}. No new gap appears.`,
          changes, covers: [], earnComp: true,
        });
        found = true;
      }
    }
  }

  // (d) koi free colleague (same pod pehle)
  const mainPod = [...assignedIds].map((id) => state.empById.get(id)?.pod_id).find(Boolean);
  const free = state.people
    .filter((e) => !assignedIds.has(e.id) && state.status.get(e.id + "|" + date) === "working" && !cur.some((x) => x.employee_id === e.id))
    .sort((a, b) => (a.pod_id === mainPod ? 0 : 1) - (b.pod_id === mainPod ? 0 : 1) || a.name.localeCompare(b.name));
  let freeCount = 0;
  for (const e of free) {
    if (freeCount >= 3) break;
    if (good(simulate(state, [], cover(e.id)))) {
      options.push({
        kind: "assign_free", employee_id: e.id, process_id: target.id, date,
        label: `Ask ${e.name} to cover`,
        detail: `${e.name} is free on ${nice(date)} but is not linked to ${label}. They would cover for this day only.`,
        changes: [], covers: cover(e.id),
      });
      freeCount++;
    }
  }

  return options.map((o) => ({ ...o, id: [o.kind, o.employee_id, o.to_date || o.comp_date || ""].join("|") }));
}

async function getOptions(rosterId, issueId) {
  const [rows] = await pool.query(
    `SELECT id, process_id, ${fmt("issue_date")} AS issue_date, issue_type FROM issues WHERE id = ? AND roster_id = ?`,
    [issueId, rosterId]
  );
  if (rows.length === 0) throw httpError(404, "Issue not found");
  if (rows[0].issue_type !== "process_short") return { state: null, options: [] };
  const state = await loadState(rosterId);
  return { state, issue: rows[0], options: buildOptions(state, rows[0]) };
}

function publicOption(o) {
  const { changes, covers, earnComp, ...rest } = o;
  return rest;
}

// ---------- 4. Chuna hua option lagana ----------
async function applyOption(rosterId, body) {
  const { state, issue, options } = await getOptions(rosterId, Number(body.issue_id));
  if (!state) throw httpError(400, "Options are only available for staffing problems");
  ensureEditable(state);
  const option = options.find((o) => o.id === body.option_id);
  if (!option) throw httpError(409, "This option is no longer available. Please look at the options again.");

  const sim = simulate(state, option.changes, option.covers);
  const summary = await persist(state, sim, option.changes, async (conn) => {
    if (option.kind === "comp_off_swap") {
      await conn.query(
        `INSERT INTO leaves (employee_id, leave_type, start_date, end_date, status, reason, decided_at)
         VALUES (?, 'comp_off', ?, ?, 'approved', 'Comp-off swap from roster', NOW())`,
        [option.employee_id, option.comp_date, option.comp_date]
      );
      await conn.query(
        "INSERT INTO comp_off_credits (employee_id, earned_on, reason, used_on) VALUES (?, ?, 'Worked on a weekly off to cover a gap', ?)",
        [option.employee_id, option.date, option.comp_date]
      );
    }
  });
  return { summary, applied: option.label };
}


// ---------- 5. Approved leave ko roster mein lagana (sirf us insaan ke wo din) ----------
async function applyApprovedLeave(leave) {
  const status = leave.leave_type === "comp_off" ? "comp_off" : "leave";
  const months = new Map();
  for (let d = leave.start_date; d <= leave.end_date; d = addDays(d, 1)) {
    months.set(d.slice(0, 7), [Number(d.slice(0, 4)), Number(d.slice(5, 7))]);
  }
  const results = [];
  for (const [year, month] of months.values()) {
    const [rows] = await pool.query(
      "SELECT id, version, status FROM rosters WHERE roster_year = ? AND roster_month = ? ORDER BY version DESC LIMIT 1",
      [year, month]
    );
    if (rows.length === 0) continue; // is mahine ka roster abhi bana hi nahi
    const r = rows[0];
    if (!["draft", "in_review"].includes(r.status)) {
      results.push({ roster_id: r.id, version: r.version, year, month, locked: true, changed: 0 });
      continue;
    }
    const state = await loadState(r.id);
    if (!state.empById.has(leave.employee_id)) continue;
    const changes = state.dates
      .filter((d) => d >= leave.start_date && d <= leave.end_date)
      .filter((d) => state.status.get(leave.employee_id + "|" + d) === "working")
      .map((d) => ({ employee_id: leave.employee_id, date: d, status }));
    if (changes.length === 0) {
      results.push({ roster_id: r.id, version: r.version, year, month, changed: 0 });
      continue;
    }
    const sim = simulate(state, changes, []);
    const summary = await persist(state, sim, changes);
    results.push({ roster_id: r.id, version: r.version, year, month, changed: changes.length, summary });
  }
  return results;
}

// ---------- 6. Approve karne se pehle asar dikhana ----------
async function leaveImpact(leave) {
  const notes = [];

  // (a) kya ye insaan kisi process ka akela hai, aur backup hai ya nahi
  const [assigned] = await pool.query(
    `SELECT a.process_id, a.employee_id, a.is_backup, p.name AS process, b.name AS brand
     FROM assignments a JOIN processes p ON p.id = a.process_id JOIN brands b ON b.id = p.brand_id
     WHERE a.process_id IN (SELECT process_id FROM assignments WHERE employee_id = ?)`,
    [leave.employee_id]
  );
  const mine = [...new Set(assigned.filter((a) => a.employee_id === leave.employee_id && !a.is_backup).map((a) => a.process_id))];
  for (const pid of mine) {
    const rows = assigned.filter((a) => a.process_id === pid);
    const mains = rows.filter((a) => !a.is_backup);
    const backups = rows.filter((a) => a.is_backup);
    const label = `${rows[0].brand} - ${rows[0].process}`;
    if (mains.length === 1 && backups.length === 0) notes.push(`This person is the only one assigned to ${label}, and it has no backup.`);
    else if (mains.length === 1) notes.push(`This person is the only main person on ${label}. A backup will have to cover.`);
  }

  // (b) usi process ke colleagues jinki leave pehle se approved hai
  const colleagueIds = [...new Set(assigned.filter((a) => a.employee_id !== leave.employee_id && mine.includes(a.process_id)).map((a) => a.employee_id))];
  if (colleagueIds.length) {
    const [clash] = await pool.query(
      `SELECT e.name, ${fmt("l.start_date")} AS s, ${fmt("l.end_date")} AS e
       FROM leaves l JOIN employees e ON e.id = l.employee_id
       WHERE l.status = 'approved' AND l.employee_id IN (?) AND l.start_date <= ? AND l.end_date >= ?`,
      [colleagueIds, leave.end_date, leave.start_date]
    );
    for (const c of clash) notes.push(`${c.name} (same process) is already on approved leave from ${c.s} to ${c.e}.`);
  }

  // (c) agar us mahine ka roster bana hai to asli asar: kitne din naya gap banega
  const effects = [];
  const months = new Map();
  for (let d = leave.start_date; d <= leave.end_date; d = addDays(d, 1)) months.set(d.slice(0, 7), [Number(d.slice(0, 4)), Number(d.slice(5, 7))]);
  for (const [year, month] of months.values()) {
    const [rows] = await pool.query(
      "SELECT id, version FROM rosters WHERE roster_year = ? AND roster_month = ? ORDER BY version DESC LIMIT 1",
      [year, month]
    );
    if (rows.length === 0) {
      effects.push({ year, month, roster: false, gapDays: [] });
      continue;
    }
    const state = await loadState(rows[0].id);
    if (!state.empById.has(leave.employee_id)) continue;
    const gapDays = [];
    for (const d of state.dates.filter((x) => x >= leave.start_date && x <= leave.end_date)) {
      if (state.status.get(leave.employee_id + "|" + d) !== "working") continue;
      const sim = simulate(state, [{ employee_id: leave.employee_id, date: d, status: "leave" }], []);
      if (sim.after > sim.before) gapDays.push(d);
    }
    effects.push({ year, month, roster: true, version: rows[0].version, gapDays });
  }
  return { notes, effects };
}

module.exports = { applyApprovedLeave, leaveImpact, editEntry, emergency, getOptions, applyOption, publicOption, httpError };
