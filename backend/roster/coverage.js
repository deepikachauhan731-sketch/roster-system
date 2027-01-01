const { weekdayIndex } = require("./dates");

// Kya ye process is din chalna chahiye? (working-day rule + holidays)
function isRunning(process, date, holidays) {
  if (process.working_rule === "ALL_365") return true;
  if (holidays.has(date)) return false;
  if (process.working_rule === "MON_SAT_EXCEPT_HOLIDAYS") return weekdayIndex(date) !== 0;
  return true; // EXCEPT_HOLIDAYS
}

// Is din is process ko kitne log chahiye (0 = process band hai)
function neededStaff(process, date, holidays, overrides) {
  if (!isRunning(process, date, holidays)) return 0;
  const special = overrides.get(process.id + "|" + date);
  return special !== undefined ? special : process.min_staff;
}

// Jahan log kam hain wahan gap. Coverage kahin save nahi hoti, har baar hisaab se nikalti hai.
function findGaps({ dates, processes, holidays, overrides, allocations }) {
  const present = new Map();
  for (const a of allocations) {
    const key = a.process_id + "|" + a.date;
    present.set(key, (present.get(key) || 0) + 1);
  }
  const gaps = [];
  for (const date of dates) {
    for (const p of processes) {
      const needed = neededStaff(p, date, holidays, overrides);
      if (needed === 0) continue;
      const have = present.get(p.id + "|" + date) || 0;
      if (have < needed) {
        gaps.push({
          process_id: p.id,
          brand: p.brand,
          process: p.name,
          date,
          needed,
          present: have,
        });
      }
    }
  }
  return gaps;
}

module.exports = { isRunning, neededStaff, findGaps };
