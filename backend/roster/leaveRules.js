// Leave request ke niyam: sirf hisaab-kitaab, database ka koi kaam nahi.
const pad = (n) => String(n).padStart(2, "0");

// Aaj ki date "2027-01-26" jaise text mein. TODAY_OVERRIDE sirf testing ke liye hai.
function localToday() {
  if (process.env.TODAY_OVERRIDE) return process.env.TODAY_OVERRIDE;
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const isRealDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000) + 1;

// Request window abhi khuli hai ya nahi
function windowState(today, startDay, endDay) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const d = Number(today.slice(8));
  const open = d >= startDay && d <= endDay;

  let ny = y;
  let nm = m;
  if (d > endDay) {
    nm += 1;
    if (nm > 12) {
      nm = 1;
      ny += 1;
    }
  }
  const opensOn = open ? null : `${ny}-${pad(nm)}-${pad(startDay)}`;
  const plannedFrom = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { open, startDay, endDay, opensOn, plannedFrom };
}

// Request sahi hai ya nahi. Galat ho to saaf message, theek ho to null.
function validateRequest(body, ctx) {
  const { today, window: win } = ctx;
  const type = body.leave_type;
  if (!["leave", "comp_off", "emergency"].includes(type)) return "Type must be leave, comp_off or emergency";
  if (!isRealDate(body.start_date) || !isRealDate(body.end_date)) return "Dates must look like 2027-01-26";
  if (body.start_date > body.end_date) return "The end date cannot be before the start date";
  if (daysBetween(body.start_date, body.end_date) > 31) return "A request can cover at most 31 days";
  if (type === "comp_off" && body.start_date !== body.end_date) return "A comp-off is one day only";

  if (type === "emergency") {
    if (body.start_date < today) return "Emergency leave cannot start in the past";
    return null;
  }
  // Planned leave aur comp-off: sirf window ke andar
  if (!win.open) {
    return `The request window is closed. It is open from day ${win.startDay} to day ${win.endDay} of each month (next opening: ${win.opensOn}). Until then only emergency leave is accepted.`;
  }
  if (body.start_date < win.plannedFrom) {
    return `Planned leave is for next month onwards (from ${win.plannedFrom}). For earlier dates send an emergency leave.`;
  }
  return null;
}

module.exports = { localToday, isRealDate, daysBetween, windowState, validateRequest };
