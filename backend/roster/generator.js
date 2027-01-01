// Roster banane ka dimaag. Ye sirf rules hain (AI nahi), taaki har faisla samjhaya ja sake.
// Isme database ka koi kaam nahi: data andar aata hai, roster bahar jata hai.
const { addDays, mondayOf, monthDates, dayName, weekdayIndex } = require("./dates");
const { neededStaff, findGaps } = require("./coverage");

const LOOKBACK = 6;        // pichle mahine ke aakhri 6 din bhi dekhte hain
const SHORT_COST = 100;    // ek process ko kam padne ki badi saza
const STRETCH_COST = 1000; // 6 din se zyada lagataar kaam ki sabse badi saza

function generateRoster(input) {
  const { year, month, employees, processes, assignments, holidays, overrides, leaves, history } = input;
  const manual = input.manual || new Map(); // pehle ke version ke manual badlav: "emp|date" -> status

  const dates = monthDates(year, month);
  const inMonth = new Set(dates);
  const lookback = [];
  for (let i = LOOKBACK; i >= 1; i--) lookback.push(addDays(dates[0], -i));
  const timeline = [...lookback, ...dates];

  const procById = new Map(processes.map((p) => [p.id, p]));
  const need = (pid, d) => neededStaff(procById.get(pid), d, holidays, overrides);

  // ---- Kaun kis process se juda hai (main ya backup) ----
  const info = new Map();
  const mainEmps = new Map();
  const backupEmps = new Map();
  for (const p of processes) {
    mainEmps.set(p.id, []);
    backupEmps.set(p.id, []);
  }
  for (const e of employees) info.set(e.id, { e, main: [], backup: [] });
  for (const a of assignments) {
    const i = info.get(a.employee_id);
    if (!i || !procById.has(a.process_id)) continue;
    if (a.is_backup) {
      i.backup.push(a.process_id);
      backupEmps.get(a.process_id).push(a.employee_id);
    } else {
      i.main.push(a.process_id);
      mainEmps.get(a.process_id).push(a.employee_id);
    }
  }

  // ---- STEP 2: jo cheez hil nahi sakti use pehle rakho ----
  const leaveFor = new Map();
  for (const l of leaves) {
    for (const d of dates) {
      if (d >= l.start && d <= l.end) {
        leaveFor.set(l.employee_id + "|" + d, l.leave_type === "comp_off" ? "comp_off" : "leave");
      }
    }
  }

  const status = new Map(); // employee id -> (date -> status)
  for (const e of employees) {
    const m = new Map();
    for (const d of lookback) {
      const old = history.get(e.id + "|" + d);
      if (old) m.set(d, old);
    }
    const i = info.get(e.id);
    // "Apne" processes: main wale. Jiske main nahi hain (relief) unke backup wale.
    const own = i.main.length ? i.main : i.backup;
    for (const d of dates) {
      const leave = leaveFor.get(e.id + "|" + d);
      if (leave) m.set(d, leave);
      else if (!own.some((pid) => need(pid, d) > 0)) m.set(d, holidays.has(d) ? "holiday" : "not_required");
      else m.set(d, "working");
    }
    status.set(e.id, m);
  }

  // working = kaam, break = koi bhi chhutti jaisa din, unknown = pata nahi (history nahi)
  const kindOf = (id, d) => {
    const s = status.get(id).get(d);
    if (s === undefined) return "unknown";
    return s === "working" ? "working" : "break";
  };

  const offOn = new Map();
  const podOffOn = new Map();
  function markOff(e, d) {
    status.get(e.id).set(d, "weekly_off");
    offOn.set(d, (offOn.get(d) || 0) + 1);
    const key = e.pod_id + "|" + d;
    podOffOn.set(key, (podOffOn.get(key) || 0) + 1);
  }

  // Manager ke manual badlav wapas lagao aur lock karo (inhe generator nahi badlega)
  const locked = new Set();
  for (const [key, st] of manual) {
    const [id, d] = key.split("|");
    if (!status.has(Number(id)) || !inMonth.has(d)) continue;
    locked.add(key);
    if (st === "weekly_off") markOff(info.get(Number(id)).e, d);
    else status.get(Number(id)).set(d, st);
  }

  const mainWorking = (pid, d) => mainEmps.get(pid).filter((id) => status.get(id).get(d) === "working").length;
  const backupWorking = (pid, d) => backupEmps.get(pid).filter((id) => status.get(id).get(d) === "working").length;

  // ---- Is din off dene ki "keemat" (kam = behtar din) ----
  function offCost(e, d, useStretch) {
    const i = info.get(e.id);
    const maxC = e.max_consecutive_days || 6;
    let cost = 0;
    let anyRunning = false;
    let spare = true;

    // Main processes: kya inme koi kam padega?
    for (const pid of i.main) {
      const n = need(pid, d);
      if (n === 0) continue;
      anyRunning = true;
      const w = mainWorking(pid, d);
      cost += SHORT_COST * (Math.max(0, n - (w - 1)) - Math.max(0, n - w));
      if (w - 1 < n + 1) spare = false;
    }
    // Backup wale process: agar main log nahi hain to ye banda zaroori hai
    for (const pid of i.backup) {
      const n = need(pid, d);
      if (n === 0) continue;
      const gap = Math.max(0, n - mainWorking(pid, d));
      if (gap === 0) continue;
      const bw = backupWorking(pid, d);
      cost += SHORT_COST * (Math.max(0, gap - (bw - 1)) - Math.max(0, gap - bw));
    }
    // Offs ko failana: us din kitne log pehle se off hain (aur apne pod mein kitne)
    cost += offOn.get(d) || 0;
    cost += podOffOn.get(e.pod_id + "|" + d) || 0;
    // Pasandida off din ka chhota bonus
    if (e.preferred_off_day && e.preferred_off_day === dayName(d)) cost -= 5;
    // Agar process mein phir bhi extra log bachenge to chhota bonus
    if (anyRunning && spare) cost -= 1;
    // Hafte ke aakhir ko halka tarjeeh (off agle hafte mein pichhe khisakne se bachta hai)
    cost += 0.2 * (6 - ((weekdayIndex(d) + 6) % 7));
    // 6 din se zyada lagataar kaam ki bhaari saza
    if (useStretch) {
      let before = 0;
      for (let k = 1; kindOf(e.id, addDays(d, -k)) === "working"; k++) before++;
      cost += STRETCH_COST * Math.max(0, before - maxC);
    }
    return cost;
  }

  // ---- STEP 3: weekly off ----
  // Sabse kam azaadi wale log pehle (jaise kisi brand ka akela owner)
  const freedom = (e) => {
    const i = info.get(e.id);
    if (!i.main.length) return 999;
    return Math.min(...i.main.map((pid) => mainEmps.get(pid).length - procById.get(pid).min_staff));
  };
  const order = [...employees].sort((a, b) => freedom(a) - freedom(b) || a.id - b.id);

  const weeks = [];
  const weekDays = new Map();
  for (const d of dates) {
    const mon = mondayOf(d);
    if (!weekDays.has(mon)) {
      weekDays.set(mon, []);
      weeks.push(mon);
    }
    weekDays.get(mon).push(d);
  }

  for (const e of order) {
    for (const monday of weeks) {
      let hasBreak = false;
      for (let k = 0; k < 7; k++) {
        if (kindOf(e.id, addDays(monday, k)) === "break") {
          hasBreak = true; // holiday / not required / leave / pehle se off
          break;
        }
      }
      if (hasBreak) continue;
      const candidates = weekDays.get(monday).filter(
        (d) => status.get(e.id).get(d) === "working" && !locked.has(e.id + "|" + d)
      );
      if (!candidates.length) continue;
      let best = null;
      let bestCost = Infinity;
      for (const d of candidates) {
        const c = offCost(e, d, true);
        if (c < bestCost) {
          bestCost = c;
          best = d;
        }
      }
      markOff(e, best);
    }
  }

  // ---- 6-din ka niyam: koi bhi 6 se zyada din lagataar kaam na kare ----
  function findLongRun(e) {
    const maxC = e.max_consecutive_days || 6;
    let run = [];
    for (const d of timeline) {
      if (kindOf(e.id, d) === "working") run.push(d);
      else {
        if (run.length > maxC) return run;
        run = [];
      }
    }
    return run.length > maxC ? run : null;
  }

  for (const e of order) {
    const maxC = e.max_consecutive_days || 6;
    let run;
    let guard = 0;
    while ((run = findLongRun(e)) && guard++ < 50) {
      const L = run.length;
      const options = [];
      run.forEach((d, idx) => {
        if (!inMonth.has(d) || locked.has(e.id + "|" + d)) return;
        const left = idx;
        const right = L - 1 - idx;
        options.push({ d, ok: left <= maxC && right <= maxC, worst: Math.max(left, right) });
      });
      if (!options.length) break; // sab din lock hain, ye generator nahi badal sakta
      if (!options.length) break; // sab din lock hain, kuch nahi kar sakte
      let pool = options.filter((o) => o.ok);
      if (!pool.length) {
        const minWorst = Math.min(...options.map((o) => o.worst));
        pool = options.filter((o) => o.worst === minWorst);
      }
      let best = null;
      let bestCost = Infinity;
      for (const o of pool) {
        const c = offCost(e, o.d, false);
        if (c < bestCost) {
          bestCost = c;
          best = o.d;
        }
      }
      markOff(e, best);
    }
  }

  // ---- STEP 4: kaun kis process ko cover kar raha hai ----
  const allocations = [];
  const backupLoad = new Map();

  for (const d of dates) {
    const present = new Map();
    const busy = new Set();

    // Owner apne saare chalte processes ko khud cover karta hai
    for (const e of employees) {
      if (status.get(e.id).get(d) !== "working") continue;
      for (const pid of info.get(e.id).main) {
        if (need(pid, d) > 0) {
          allocations.push({ employee_id: e.id, date: d, process_id: pid });
          present.set(pid, (present.get(pid) || 0) + 1);
          busy.add(e.id);
        }
      }
    }

    // Jahan log kam hain wahan backup do. Ek backup ek din mein sirf ek process.
    const slots = [];
    for (const p of processes) {
      const n = need(p.id, d);
      for (let k = present.get(p.id) || 0; k < n; k++) slots.push(p.id);
    }
    if (!slots.length) continue;

    const candidates = slots.map((pid) =>
      backupEmps
        .get(pid)
        .filter((id) => status.get(id).get(d) === "working" && !busy.has(id))
        .sort((a, b) => (backupLoad.get(a) || 0) - (backupLoad.get(b) || 0) || a - b)
    );
    const slotOrder = slots.map((_, i) => i).sort((a, b) => candidates[a].length - candidates[b].length);

    const matchOf = new Map(); // backup person -> slot
    const tryAssign = (slot, seen) => {
      for (const id of candidates[slot]) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (!matchOf.has(id) || tryAssign(matchOf.get(id), seen)) {
          matchOf.set(id, slot);
          return true;
        }
      }
      return false;
    };
    for (const slot of slotOrder) tryAssign(slot, new Set());

    for (const [id, slot] of matchOf) {
      allocations.push({ employee_id: id, date: d, process_id: slots[slot] });
      backupLoad.set(id, (backupLoad.get(id) || 0) + 1);
    }
  }

  const gaps = findGaps({ dates, processes, holidays, overrides, allocations });

  const entries = [];
  for (const e of employees) {
    for (const d of dates) entries.push({ employee_id: e.id, date: d, status: status.get(e.id).get(d) });
  }

  return { dates, entries, allocations, gaps, lockedCount: locked.size };
}

module.exports = { generateRoster };
