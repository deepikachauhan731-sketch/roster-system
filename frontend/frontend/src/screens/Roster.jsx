import { useEffect, useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { prettyDate } from "../labels";
import { Notice, PageHead } from "../components";

const STATUS = {
  working: { label: "Working", short: "W" },
  weekly_off: { label: "Weekly off", short: "O" },
  holiday: { label: "Holiday", short: "H" },
  leave: { label: "Leave", short: "L" },
  comp_off: { label: "Comp-off", short: "C" },
  not_required: { label: "Not required", short: "-" },
};

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

// Agla mahina "2027-01" jaise format mein
function nextMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

export default function Roster() {
  const [month, setMonth] = useState(nextMonth());
  const [year, mon] = month.split("-").map(Number);

  const list = useList("/rosters");
  const versions = list.rows.filter((r) => r.year === year && r.month === mon);
  const [pickedId, setPickedId] = useState(null);
  const selectedId = versions.find((v) => v.id === pickedId)?.id ?? versions[0]?.id ?? null;

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [podFilter, setPodFilter] = useState("");
  const [search, setSearch] = useState("");

  // Chuna hua roster backend se laana
  useEffect(() => {
    if (!selectedId) {
      setData(null);
      return;
    }
    let cancelled = false;
    api(`/rosters/${selectedId}`)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const created = await api("/rosters/generate", { method: "POST", body: { year, month: mon } });
      await list.reload();
      setPickedId(created.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeVersion() {
    if (!window.confirm(`Delete version ${data.roster.version} of this roster?`)) return;
    try {
      await api(`/rosters/${selectedId}`, { method: "DELETE" });
      setPickedId(null);
      setData(null);
      await list.reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Roster" subtitle={`${MONTH_NAMES[mon - 1]} ${year}`}>
        <input
          type="month"
          aria-label="Month"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        {versions.length > 1 && (
          <select value={selectedId} onChange={(e) => setPickedId(Number(e.target.value))}>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>Version {v.version}</option>
            ))}
          </select>
        )}
        <button className="btn primary" onClick={generate} disabled={busy}>
          {busy ? "Generating..." : versions.length ? "Generate new version" : "Generate roster"}
        </button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>
      <Notice onClose={() => list.setError("")}>{list.error}</Notice>

      {!data && !list.loading && (
        <div className="empty-card">
          <p>No roster for {MONTH_NAMES[mon - 1]} {year} yet.</p>
          <p className="muted">Click "Generate roster" and the system will plan the whole month.</p>
        </div>
      )}

      {data && (
        <RosterView
          data={data}
          podFilter={podFilter}
          setPodFilter={setPodFilter}
          search={search}
          setSearch={setSearch}
          onDelete={data.roster.status === "draft" ? removeVersion : null}
        />
      )}
    </>
  );
}

function RosterView({ data, podFilter, setPodFilter, search, setSearch, onDelete }) {
  const { roster, dates, holidays, employees, entries, allocations, processes, gaps } = data;

  const status = new Map(entries.map((e) => [e.employee_id + "|" + e.date, e.status]));
  const procName = new Map(processes.map((p) => [p.id, `${p.brand} - ${p.name}`]));
  const covers = new Map();
  for (const a of allocations) {
    const key = a.employee_id + "|" + a.date;
    covers.set(key, (covers.get(key) || []).concat(procName.get(a.process_id)));
  }

  const pods = [...new Map(employees.map((e) => [e.pod_id, e.pod])).entries()];
  const shown = employees.filter(
    (e) =>
      (!podFilter || String(e.pod_id) === podFilter) &&
      e.name.toLowerCase().includes(search.trim().toLowerCase())
  );
  const holidaySet = new Set(holidays);
  const count = (s) => entries.filter((e) => e.status === s).length;

  return (
    <>
      <div className="summary">
        <div className="stat">
          <span className="muted">Version</span>
          <strong>{roster.version}</strong>
          <span className="badge off">{roster.status}</span>
        </div>
        <div className="stat">
          <span className="muted">Staffing gaps</span>
          <strong className={gaps.length ? "bad" : "good"}>{gaps.length}</strong>
        </div>
        <div className="stat">
          <span className="muted">People</span>
          <strong>{employees.length}</strong>
        </div>
        <div className="stat">
          <span className="muted">Weekly offs</span>
          <strong>{count("weekly_off")}</strong>
        </div>
        <div className="stat">
          <span className="muted">Leave days</span>
          <strong>{count("leave") + count("comp_off")}</strong>
        </div>
        {onDelete && (
          <button className="btn danger push-right" onClick={onDelete}>
            Delete this version
          </button>
        )}
      </div>

      <div className="toolbar">
        <select value={podFilter} onChange={(e) => setPodFilter(e.target.value)}>
          <option value="">All pods</option>
          {pods.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <input
          placeholder="Search a person"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="legend">
          {Object.entries(STATUS).map(([key, s]) => (
            <span key={key} className="legend-item">
              <span className={"cell " + key}>{s.short}</span> {s.label}
            </span>
          ))}
        </div>
      </div>

      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th className="name">Employee</th>
              {dates.map((d) => {
                const wd = new Date(d + "T00:00:00Z").getUTCDay();
                const cls = (wd === 0 || wd === 6 ? " weekend" : "") + (holidaySet.has(d) ? " holiday-col" : "");
                return (
                  <th key={d} className={"day" + cls} title={prettyDate(d)}>
                    <div>{Number(d.slice(8))}</div>
                    <div className="muted">{LETTERS[wd]}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.id}>
                <td className="name">
                  {e.name} <span className="muted">{e.pod}</span>
                </td>
                {dates.map((d) => {
                  const s = status.get(e.id + "|" + d);
                  const covering = covers.get(e.id + "|" + d);
                  const tip = `${e.name}, ${prettyDate(d)}: ${STATUS[s].label}` + (covering ? ` (${covering.join(", ")})` : "");
                  return (
                    <td key={d} className={"cell " + s} title={tip}>
                      {STATUS[s].short}
                    </td>
                  );
                })}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td className="muted center" colSpan={dates.length + 1}>No one matches the filter.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h3 className="section-title">Staffing gaps</h3>
      {gaps.length === 0 ? (
        <p className="good-text">Every process has enough people on every day it must run.</p>
      ) : (
        <>
          <p className="muted">
            These are days where a process has fewer people than it needs. The full explanation with
            suggested cover comes in the next stage.
          </p>
          <table>
            <thead>
              <tr>
                <th>Brand - Process</th>
                <th>Date</th>
                <th>Needed</th>
                <th>Present</th>
              </tr>
            </thead>
            <tbody>
              {gaps.map((g) => (
                <tr key={g.process_id + g.date}>
                  <td>{g.brand} - {g.process}</td>
                  <td>{prettyDate(g.date)}</td>
                  <td>{g.needed}</td>
                  <td className="bad">{g.present}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
