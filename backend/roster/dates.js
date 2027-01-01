// Date ke chhote helpers. Dates hamesha "2027-01-26" jaise text mein rakhi jati hain,
// taaki time zone ki wajah se din aage-peeche na ho.
const pad = (n) => String(n).padStart(2, "0");
const parse = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const toIso = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

const addDays = (iso, n) => toIso(parse(iso) + n * 86400000);
const weekdayIndex = (iso) => new Date(parse(iso)).getUTCDay(); // 0 = Sunday
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (iso) => DAY_NAMES[weekdayIndex(iso)];

// Us hafte ka Monday (hafta Monday se Sunday tak)
const mondayOf = (iso) => addDays(iso, -((weekdayIndex(iso) + 6) % 7));

function monthDates(year, month) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const out = [];
  for (let d = 1; d <= days; d++) out.push(`${year}-${pad(month)}-${pad(d)}`);
  return out;
}

module.exports = { addDays, weekdayIndex, dayName, mondayOf, monthDates };
