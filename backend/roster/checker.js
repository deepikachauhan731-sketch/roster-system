// Checker: roster ko dekhta hai aur har problem simple English mein likhta hai.
// Ye bhi database se alag hai: data andar aata hai, problems ki list bahar jati hai.
const { addDays, mondayOf, monthDates, dayName, weekdayIndex } = require("./dates");
const { neededStaff, findGaps } = require("./coverage");

const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const nice = (iso) => `${dayName(iso)} ${Number(iso.slice(8))} ${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]}`;

// Koi kaam par kyun nahi hai
const WHY = {
  weekly_off: "is on weekly off",
  leave: "is on leave",
  comp_off: "is on comp-off",
  holiday: "is on a public holiday",
  not_required: "is not scheduled that day",
};

function checkRoster(input) {
  const { year, month, employees, processes, assignments, holidays, overrides, entries, allocations, history, pods } = input;
  const dates = monthDates(year, month);
  const need = (pid, d) => neededStaff(procById.get(pid), d, holidays, overrides);

  const procById = new Map(processes.map((p) => [p.id, p]));
  const inRoster = new Set(entries.map((e) => e.employee_id));
  const people = employees.filter((e) => inRoster.has(e.id));
  const empById = new Map(people.map((e) => [e.id, e]));
  const podName = (id) => pods.get(id) || "no";

  const status = new Map(entries.map((e) => [e.employee_id + "|" + e.date, e.status]));
  for (const [k, v] of history) if (!status.has(k)) status.set(k, v);

  const mainOf = new Set(assignments.filter((a) => !a.is_backup).map((a) => a.employee_id + "|" + a.process_id));
  const present = new Map(); // "pid|date" -> kitne log cover kar rahe
  const mainPresent = new Map();
  const allocByDay = new Map(); // date -> (emp -> [pid])
  for (const a of allocations) {
    const k = a.process_id + "|" + a.date;
    present.set(k, (present.get(k) || 0) + 1);
    if (mainOf.has(a.employee_id + "|" + a.process_id)) mainPresent.set(k, (mainPresent.get(k) || 0) + 1);
    if (!allocByDay.has(a.date)) allocByDay.set(a.date, new Map());
    const day = allocByDay.get(a.date);
    day.set(a.employee_id, (day.get(a.employee_id) || []).concat(a.process_id));
  }
  const procLabel = (pid) => `${procById.get(pid).brand} - ${procById.get(pid).name}`;

  const issues = [];

  // ---------- 1. Process mein log kam hain (must fix) ----------
  const gaps = findGaps({ dates, processes, holidays, overrides, allocations });
  const groups = new Map();
  for (const g of gaps) {
    const key = procById.get(g.process_id).brand_id + "|" + g.date;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(g);
  }

  for (const list of groups.values()) {
    list.sort((a, b) => a.process_id - b.process_id);
    const date = list[0].date;
    const brand = list[0].brand;
    const pids = list.map((g) => g.process_id);

    const mainIds = new Set();
    const backupIds = new Set();
    for (const a of assignments) {
      if (!pids.includes(a.process_id) || !empById.has(a.employee_id)) continue;
      (a.is_backup ? backupIds : mainIds).add(a.employee_id);
    }

    const describe = (id) => {
      const e = empById.get(id);
      const s = status.get(id + "|" + date);
      if (s === "working") {
        const covering = (allocByDay.get(date)?.get(id) || []).map(procLabel);
        return `${e.name} is already covering ${covering.join(", ") || "another process"}`;
      }
      return `${e.name} ${WHY[s] || "is not available"}`;
    };

    const parts = list.map((g) => `${g.process} has ${g.present} of ${g.needed} people`);
    let message = `${brand} on ${nice(date)}: ${parts.join("; ")}.`;
    const why = [...mainIds].map(describe);
    if (mainIds.size === 0) why.push("nobody is assigned to this process");
    message += ` Why: ${why.join("; ")}.`;
    if (backupIds.size === 0) message += " No backup is assigned.";
    else message += ` Backups: ${[...backupIds].map(describe).join("; ")}.`;

    // Kaun cover kar sakta hai (jisse apne kaam mein naya gap na bane)
    const slots = list.reduce((n, g) => n + (g.needed - g.present), 0);
    const podId = [...mainIds].map((id) => empById.get(id).pod_id).find(Boolean);
    const candidates = [];
    for (const e of people) {
      if (status.get(e.id + "|" + date) !== "working") continue;
      if (mainIds.has(e.id) || backupIds.has(e.id)) continue;
      const mine = allocByDay.get(date)?.get(e.id) || [];
      const idle = mine.length === 0;
      const spare = !idle && mine.every((pid) => (present.get(pid + "|" + date) || 0) - 1 >= need(pid, date));
      if (!idle && !spare) continue;
      candidates.push({
        e,
        idle,
        label: `${e.name} (${podName(e.pod_id)} pod, ${idle ? "free that day" : "can leave " + procLabel(mine[0]) + " which has extra people"})`,
        rank: [e.pod_id === podId ? 0 : 1, idle ? 0 : 1],
      });
    }
    candidates.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.e.name.localeCompare(b.e.name));

    let suggestion;
    if (candidates.length === 0) {
      suggestion = "Nobody can cover without causing another gap, so a manager has to decide.";
    } else {
      suggestion = `Suggested cover: ${candidates.slice(0, 3).map((c) => c.label).join("; ")}.`;
      suggestion += " They are not linked to this process yet, so add them as a backup if this happens often.";
      if (candidates.length < slots) suggestion += " There are not enough free people for every gap, so a manager has to decide the rest.";
    }
    const weeklyOffOnly =
      mainIds.size === 1 && [...mainIds].every((id) => status.get(id + "|" + date) === "weekly_off");
    if (weeklyOffOnly) suggestion += " Moving the weekly off would only move the gap to another day.";

    issues.push({
      severity: "must_fix",
      issue_type: "process_short",
      process_id: Math.min(...pids),
      employee_id: null,
      issue_date: date,
      message,
      suggestion,
    });
  }

  // ---------- 2. Kisi ko hafte mein off nahi mila (must fix) ----------
  const weeks = [...new Set(dates.map(mondayOf))];
  for (const e of people) {
    for (const monday of weeks) {
      const days = [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(monday, k));
      const known = days.map((d) => status.get(e.id + "|" + d)).filter(Boolean);
      const hasWorkInMonth = days.some((d) => dates.includes(d) && status.get(e.id + "|" + d) === "working");
      if (hasWorkInMonth && known.length && known.every((s) => s === "working")) {
        issues.push({
          severity: "must_fix",
          issue_type: "no_weekly_off",
          process_id: null,
          employee_id: e.id,
          issue_date: monday,
          message: `${e.name} has no day off in the week starting ${nice(monday)}.`,
          suggestion: `Give ${e.name} one day off that week, on a day when their process still has enough people.`,
        });
      }
    }
  }

  // ---------- 3. 6 din se zyada lagataar kaam (must fix) ----------
  const timeline = [];
  for (let i = 6; i >= 1; i--) timeline.push(addDays(dates[0], -i));
  timeline.push(...dates);
  for (const e of people) {
    const maxC = e.max_consecutive_days || 6;
    let run = [];
    const flush = () => {
      if (run.length > maxC) {
        const firstInMonth = run.find((d) => dates.includes(d));
        issues.push({
          severity: "must_fix",
          issue_type: "six_day_rule",
          process_id: null,
          employee_id: e.id,
          issue_date: firstInMonth,
          message: `${e.name} works ${run.length} days in a row (${nice(run[0])} to ${nice(run[run.length - 1])}). The limit is ${maxC}.`,
          suggestion: `Give ${e.name} a day off inside this stretch.`,
        });
      }
      run = [];
    };
    for (const d of timeline) {
      if (status.get(e.id + "|" + d) === "working") run.push(d);
      else flush();
    }
    flush();
  }

  // ---------- 4. Ek backup akela kai process ka sahara (warning) ----------
  for (const d of dates) {
    const sole = new Map(); // backup -> [pid]
    for (const p of processes) {
      const n = need(p.id, d);
      if (n === 0) continue;
      if ((mainPresent.get(p.id + "|" + d) || 0) >= n) continue; // main log kaafi hain
      const options = assignments
        .filter((a) => a.is_backup && a.process_id === p.id && empById.has(a.employee_id))
        .map((a) => a.employee_id)
        .filter((id) => status.get(id + "|" + d) === "working");
      if (options.length === 1) sole.set(options[0], (sole.get(options[0]) || []).concat(p.id));
    }
    for (const [id, pids] of sole) {
      if (pids.length < 2) continue;
      issues.push({
        severity: "warning",
        issue_type: "single_cover",
        process_id: null,
        employee_id: id,
        issue_date: d,
        message: `${empById.get(id).name} is the only available cover for ${pids.map(procLabel).join(" and ")} on ${nice(d)}, but one person can cover only one process at a time.`,
        suggestion: "Add another backup for one of these processes, or move a weekly off so the main person is present.",
      });
    }
  }

  // ---------- 5. Pasandida off din nahi mila (preference) ----------
  for (const e of people) {
    if (!e.preferred_off_day) continue;
    const missed = [];
    for (const d of dates) {
      if (dayName(d) !== e.preferred_off_day) continue;
      if (status.get(e.id + "|" + d) === "working") missed.push(d);
    }
    if (missed.length) {
      issues.push({
        severity: "preference",
        issue_type: "preferred_off_missed",
        process_id: null,
        employee_id: e.id,
        issue_date: null,
        message: `${e.name} prefers ${e.preferred_off_day} as the weekly off, but works on ${missed.length} of those days (${missed.map(nice).join(", ")}).`,
        suggestion: "This is only a preference. Coverage and the 6-day rule come first.",
      });
    }
  }

  return issues;
}

module.exports = { checkRoster };
