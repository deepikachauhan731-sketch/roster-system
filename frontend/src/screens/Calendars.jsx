import { useEffect, useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { prettyDate } from "../labels";
import { Notice, PageHead } from "../components";
import { useAuth } from "../auth.jsx";

const STATUS = {
  working: "Working",
  weekly_off: "Weekly off",
  holiday: "Public holiday",
  leave: "Leave (approved)",
  comp_off: "Comp-off (approved)",
  not_required: "Not required",
};
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];

function nextMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

export default function Calendars() {
  const [month, setMonth] = useState(nextMonth());
  const [year, mon] = month.split("-").map(Number);
  const { user } = useAuth();
  const isManager = user.role === "manager";
  // Kaun si calendar kisko: employee sirf apni, brand sirf coverage, baaki dono
  const tabs = user.role === "employee" ? ["employee"] : user.role === "brand_viewer" ? ["operating"] : ["operating", "employee"];
  const [tab, setTab] = useState(tabs[0]);
  const list = useList("/rosters");
  const versions = list.rows.filter((r) => r.year === year && r.month === mon);
  // Pehle published version, nahi to sabse naya
  const preferred = versions.find((v) => v.status === "published") || versions[0];
  const [picked, setPicked] = useState(null);
  const selected = versions.find((v) => v.id === picked) || preferred;

  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!selected) {
      setData(null);
      return;
    }
    let cancelled = false;
    api(`/rosters/${selected.id}`)
      .then((d) => !cancelled && (setData(d), setError("")))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [selected?.id]);

  return (
    <>
      <PageHead title="Calendars" subtitle={`${MONTH_NAMES[mon - 1]} ${year}`}>
        <input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && (setMonth(e.target.value), setPicked(null))} />
        {versions.length > 1 && (
          <select aria-label="Version" value={selected.id} onChange={(e) => setPicked(Number(e.target.value))}>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>Version {v.version} ({v.status.replace("_", " ")})</option>
            ))}
          </select>
        )}
      </PageHead>

      <Notice onClose={() => setError("")}>{error || list.error}</Notice>

      {tabs.length > 1 && (
        <div className="tabs">
          <button className={tab === "operating" ? "tab active" : "tab"} onClick={() => setTab("operating")}>
            Operating calendar
          </button>
          <button className={tab === "employee" ? "tab active" : "tab"} onClick={() => setTab("employee")}>
            {user.role === "pod_lead" ? "My calendar" : "Employee calendar"}
          </button>
        </div>
      )}

      {!selected && !list.loading && (
        <div className="empty-card">
          <p>No roster for {MONTH_NAMES[mon - 1]} {year} yet.</p>
          <p className="muted">Make one on the Roster screen first.</p>
        </div>
      )}

      {data && selected && (
        <>
          <p className="muted">
            {selected.status === "published"
              ? `Showing version ${selected.version}, which is published.`
              : `Showing version ${selected.version}, which is ${selected.status.replace("_", " ")}.${isManager ? " Employees and brands will only see a published roster." : ""}`}
          </p>
          {tab === "operating" ? <OperatingCalendar data={data} /> : <EmployeeCalendar data={data} />}
        </>
      )}
    </>
  );
}

// Har process, har din: kitne log hain / kitne chahiye
function OperatingCalendar({ data }) {
  const { dates, processes, demand, allocations, employees, holidays } = data;
  const [brandId, setBrandId] = useState("");

  const need = new Map(demand.map(([pid, d, n]) => [pid + "|" + d, n]));
  const names = new Map(Object.entries(data.names || {}).map(([id, name]) => [Number(id), name]));
  for (const e of employees) names.set(e.id, e.name);
  const who = new Map();
  for (const a of allocations) {
    const key = a.process_id + "|" + a.date;
    if (!who.has(key)) who.set(key, []);
    who.get(key).push(names.get(a.employee_id));
  }
  const brands = [...new Map(processes.map((p) => [p.brand_id, p.brand])).entries()];
  const rows = processes.filter((p) => !brandId || String(p.brand_id) === brandId);
  const holidaySet = new Set(holidays);

  let short = 0;
  for (const p of rows) {
    for (const d of dates) {
      const n = need.get(p.id + "|" + d) || 0;
      if (n > 0 && (who.get(p.id + "|" + d) || []).length < n) short++;
    }
  }

  return (
    <>
      <div className="toolbar">
        {brands.length > 1 && (
          <select aria-label="Brand" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
            <option value="">All brands</option>
            {brands.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        )}
        <span className={short ? "bad" : "good-text"}>
          {short ? `${short} day${short > 1 ? "s" : ""} where cover is short` : "Cover is enough on every day"}
        </span>
        <div className="legend">
          <span className="legend-item"><span className="cell oc ok">2/2</span> Enough people</span>
          <span className="legend-item"><span className="cell oc short">0/1</span> Short</span>
          <span className="legend-item"><span className="cell oc none">.</span> Not running</span>
        </div>
      </div>
      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th className="name">Brand - Process</th>
              {dates.map((d) => (
                <th key={d} className={"day" + (holidaySet.has(d) ? " holiday-col" : "")} title={prettyDate(d)}>
                  {Number(d.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="name">{p.brand} - {p.name}</td>
                {dates.map((d) => {
                  const n = need.get(p.id + "|" + d) || 0;
                  const people = who.get(p.id + "|" + d) || [];
                  if (!n && !people.length) return <td key={d} className="cell oc none">.</td>;
                  const tip = `${p.brand} - ${p.name}, ${prettyDate(d)}: ${people.join(", ") || "nobody"} (needs ${n})`;
                  return (
                    <td key={d} className={"cell oc " + (people.length < n ? "short" : "ok")} title={tip}>
                      {people.length}/{n}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Ek insaan ka poora mahina
function EmployeeCalendar({ data }) {
  const { dates, employees, entries, allocations, processes, holidays } = data;
  const { user } = useAuth();
  const [empId, setEmpId] = useState("");
  const mine = employees.find((e) => e.id === user.employee_id);
  const id = Number(empId || mine?.id || employees[0]?.id);
  const [pending, setPending] = useState([]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api(`/leaves?employee_id=${id}&status=pending`)
      .then((r) => !cancelled && setPending(r))
      .catch(() => !cancelled && setPending([]));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const status = new Map(entries.filter((e) => e.employee_id === id).map((e) => [e.date, e.status]));
  const procName = new Map(processes.map((p) => [p.id, `${p.brand} - ${p.name}`]));
  const covers = new Map();
  for (const a of allocations.filter((x) => x.employee_id === id)) {
    if (!covers.has(a.date)) covers.set(a.date, []);
    covers.get(a.date).push(procName.get(a.process_id));
  }
  const holidaySet = new Set(holidays);
  const pendingOn = (d) => pending.find((l) => d >= l.start_date && d <= l.end_date);
  const lead = (new Date(dates[0] + "T00:00:00Z").getUTCDay() + 6) % 7;

  return (
    <>
      <div className="toolbar">
        {employees.length > 1 ? (
          <select aria-label="Employee" value={id} onChange={(e) => setEmpId(e.target.value)}>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name} ({e.pod})</option>
            ))}
          </select>
        ) : (
          <strong>{employees[0]?.name}</strong>
        )}
      </div>
      <div className="cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="cal-head">{d}</div>
        ))}
        {Array.from({ length: lead }).map((_, i) => (
          <div key={"b" + i} />
        ))}
        {dates.map((d) => {
          const s = status.get(d);
          const req = pendingOn(d);
          return (
            <div key={d} className={"tile " + s}>
              <div className="tile-day">{Number(d.slice(8))}</div>
              <div className="tile-status">{holidaySet.has(d) && s !== "leave" ? "Public holiday" : STATUS[s]}</div>
              {s === "working" && covers.get(d) && <div className="tile-cover">{covers.get(d).join(", ")}</div>}
              {req && <div className="tile-pending">Leave requested, waiting for approval</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}
