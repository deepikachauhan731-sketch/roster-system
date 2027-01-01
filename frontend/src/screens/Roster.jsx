import { useEffect, useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { prettyDate } from "../labels";
import { Modal, Field, Notice, PageHead } from "../components";
import { useAuth } from "../auth.jsx";

const STATUS = {
  working: { label: "Working", short: "W" },
  weekly_off: { label: "Weekly off", short: "O" },
  holiday: { label: "Holiday", short: "H" },
  leave: { label: "Leave", short: "L" },
  comp_off: { label: "Comp-off", short: "C" },
  not_required: { label: "Not required", short: "-" },
};

const LEVELS = { must_fix: "Must fix", warning: "Warning", preference: "Preference" };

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
  const { user } = useAuth();
  const isManager = user.role === "manager";
  const [month, setMonth] = useState(nextMonth());
  const [year, mon] = month.split("-").map(Number);

  const list = useList("/rosters");
  const versions = list.rows.filter((r) => r.year === year && r.month === mon);
  const [pickedId, setPickedId] = useState(null);
  const selectedId = versions.find((v) => v.id === pickedId)?.id ?? versions[0]?.id ?? null;

  const [data, setData] = useState(null);
  const [issues, setIssues] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");

  // Chuna hua roster backend se laana
  useEffect(() => {
    if (!selectedId) {
      setData(null);
      setIssues([]);
      return;
    }
    let cancelled = false;
    Promise.all([api(`/rosters/${selectedId}`), isManager ? api(`/rosters/${selectedId}/issues`) : Promise.resolve([])])
      .then(([d, i]) => {
        if (!cancelled) {
          setData(d);
          setIssues(i);
          setError("");
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, tick]);

  // Kisi badlav ke baad roster aur problems dobara laana
  function changed(message) {
    setNotice(message || "");
    setError("");
    setTick((t) => t + 1);
    list.reload();
  }

  async function generate() {
    // Agar is version mein manual badlav hain to poochho: rakhein ya naye sire se?
    const manualCount = data ? data.entries.filter((e) => e.is_manual).length : 0;
    let keep = false;
    if (manualCount > 0) {
      keep = window.confirm(
        `This version has ${manualCount} manual changes.\n\nOK = keep them in the new version.\nCancel = start fresh without them.`
      );
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api("/rosters/generate", {
        method: "POST",
        body: { year, month: mon, keep_manual: keep },
      });
      await list.reload();
      setPickedId(created.id);
      if (keep) setNotice(`New version created. ${created.kept_manual} manual changes were kept.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function reloadIssues() {
    setIssues(await api(`/rosters/${selectedId}/issues`));
  }

  async function recheck() {
    try {
      await api(`/rosters/${selectedId}/check`, { method: "POST" });
      await reloadIssues();
    } catch (e) {
      setError(e.message);
    }
  }

  async function setIssueState(issue, state) {
    try {
      await api(`/issues/${issue.id}`, { method: "PUT", body: { state } });
      await reloadIssues();
    } catch (e) {
      setError(e.message);
    }
  }

  async function removeVersion() {
    if (!window.confirm(`Delete version ${data.roster.version} of this roster?`)) return;
    try {
      await api(`/rosters/${selectedId}`, { method: "DELETE" });
      setPickedId(null);
      setData(null);
      setIssues([]);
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
              <option key={v.id} value={v.id}>Version {v.version} ({v.status.replace("_", " ")})</option>
            ))}
          </select>
        )}
        {isManager && (
          <button className="btn primary" onClick={generate} disabled={busy}>
            {busy ? "Generating..." : versions.length ? "Generate new version" : "Generate roster"}
          </button>
        )}
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>
      <Notice onClose={() => list.setError("")}>{list.error}</Notice>
      <Notice kind="ok" onClose={() => setNotice("")}>{notice}</Notice>

      {!data && !list.loading && (
        <div className="empty-card">
          <p>No roster for {MONTH_NAMES[mon - 1]} {year} yet.</p>
          <p className="muted">
            {isManager
              ? 'Click "Generate roster" and the system will plan the whole month.'
              : "A roster appears here once the manager sends it for review or publishes it."}
          </p>
        </div>
      )}

      {data && (
        <RosterView
          data={data}
          issues={issues}
          rosterId={selectedId}
          isManager={isManager}
          editable={isManager && ["draft", "in_review"].includes(data.roster.status)}
          onChanged={changed}
          onError={setError}
          onRecheck={recheck}
          onIssueState={setIssueState}
          search={search}
          setSearch={setSearch}
          onDelete={isManager && data.roster.status === "draft" ? removeVersion : null}
        />
      )}
    </>
  );
}

function RosterView({ data, issues, rosterId, isManager, editable, onChanged, onError, onRecheck, onIssueState, search, setSearch, onDelete }) {
  const { roster, dates, holidays, employees, entries, allocations, processes, assignments } = data;
  const [view, setView] = useState({ type: "company", id: "" });
  const [focusDate, setFocusDate] = useState(null);
  const [levelFilter, setLevelFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("open");
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [editing, setEditing] = useState(null); // { employee, date }
  const [openOptions, setOpenOptions] = useState(null); // issue id

  const open = (level) => issues.filter((i) => i.state === "open" && i.severity === level).length;
  const shownIssues = issues.filter(
    (i) => (!levelFilter || i.severity === levelFilter) && (stateFilter === "all" || i.state === stateFilter)
  );

  function setStateFilterOpen() {
    setStateFilter("open");
    setLevelFilter("");
  }

  function focus(date) {
    setFocusDate(date);
    const el = document.getElementById("col-" + date);
    if (el && el.scrollIntoView) el.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }

  const status = new Map(entries.map((e) => [e.employee_id + "|" + e.date, e.status]));
  const manual = new Set(entries.filter((e) => e.is_manual).map((e) => e.employee_id + "|" + e.date));
  const procName = new Map(processes.map((p) => [p.id, `${p.brand} - ${p.name}`]));
  const covers = new Map();
  for (const a of allocations) {
    const key = a.employee_id + "|" + a.date;
    covers.set(key, (covers.get(key) || []).concat(procName.get(a.process_id)));
  }

  // Paanch views: company, pod, brand, process, employee (wahi data, alag filter)
  const pods = [...new Map(employees.map((e) => [e.pod_id, e.pod])).entries()];
  const brands = [...new Map(processes.map((p) => [p.brand_id, p.brand])).entries()];
  const itemOptions = {
    pod: pods.map(([id, name]) => [id, name]),
    brand: brands,
    process: processes.map((p) => [p.id, `${p.brand} - ${p.name}`]),
    employee: employees.map((e) => [e.id, e.name]),
  }[view.type] || [];

  const inView = (() => {
    if (view.type === "company" || !view.id) return () => true;
    const id = Number(view.id);
    if (view.type === "pod") return (e) => e.pod_id === id;
    if (view.type === "employee") return (e) => e.id === id;
    const procIds = new Set(view.type === "process" ? [id] : processes.filter((p) => p.brand_id === id).map((p) => p.id));
    const people = new Set();
    for (const a of assignments) if (procIds.has(a.process_id)) people.add(a.employee_id);
    for (const a of allocations) if (procIds.has(a.process_id)) people.add(a.employee_id);
    return (e) => people.has(e.id);
  })();
  const shown = employees.filter(
    (e) => inView(e) && e.name.toLowerCase().includes(search.trim().toLowerCase())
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
        {isManager && (
          <>
            <div className="stat">
              <span className="muted">Must fix</span>
              <strong className={open("must_fix") ? "bad" : "good"}>{open("must_fix")}</strong>
            </div>
            <div className="stat">
              <span className="muted">Warnings</span>
              <strong>{open("warning")}</strong>
            </div>
            <div className="stat">
              <span className="muted">Preferences</span>
              <strong>{open("preference")}</strong>
            </div>
          </>
        )}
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
        <div className="push-right summary-actions">
          {editable && (
            <button className="btn" onClick={() => setEmergencyOpen(true)}>
              Emergency
            </button>
          )}
          {onDelete && (
            <button className="btn danger" onClick={onDelete}>
              Delete this version
            </button>
          )}
        </div>
      </div>

      <WorkflowBar
        rosterId={rosterId}
        roster={roster}
        openMustFix={open("must_fix")}
        readOnly={!isManager}
        onChanged={onChanged}
        onError={onError}
      />

      <div className="toolbar">
        <select
          aria-label="View"
          value={view.type}
          onChange={(e) => setView({ type: e.target.value, id: "" })}
        >
          <option value="company">Company view</option>
          <option value="pod">Pod view</option>
          <option value="brand">Brand view</option>
          <option value="process">Process view</option>
          <option value="employee">Employee view</option>
        </select>
        {view.type !== "company" && (
          <select aria-label="View item" value={view.id} onChange={(e) => setView({ ...view, id: e.target.value })}>
            <option value="">All</option>
            {itemOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        )}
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
          <span className="legend-item">
            <span className="cell working manual">W</span> Manual change
          </span>
        </div>
      </div>

      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th className="name">Employee</th>
              {dates.map((d) => {
                const wd = new Date(d + "T00:00:00Z").getUTCDay();
                const cls =
                  (wd === 0 || wd === 6 ? " weekend" : "") +
                  (holidaySet.has(d) ? " holiday-col" : "") +
                  (d === focusDate ? " focus" : "");
                return (
                  <th key={d} id={"col-" + d} className={"day" + cls} title={prettyDate(d)}>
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
                    <td
                      key={d}
                      className={
                        "cell " + s +
                        (d === focusDate ? " focus" : "") +
                        (manual.has(e.id + "|" + d) ? " manual" : "") +
                        (editable ? " editable" : "")
                      }
                      title={tip}
                      onClick={editable ? () => setEditing({ employee: e, date: d, status: s, covering }) : undefined}
                    >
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

      {emergencyOpen && (
        <EmergencyModal
          rosterId={rosterId}
          employees={employees}
          dates={dates}
          onClose={() => setEmergencyOpen(false)}
          onDone={(msg) => {
            setEmergencyOpen(false);
            setStateFilterOpen();
            onChanged(msg);
          }}
        />
      )}
      {editing && (
        <EditDayModal
          rosterId={rosterId}
          target={editing}
          onClose={() => setEditing(null)}
          onDone={(msg) => {
            setEditing(null);
            onChanged(msg);
          }}
        />
      )}

      {isManager && (
        <>
      <div className="problems-head">
        <h3 className="section-title">Problems</h3>
        <div className="problems-tools">
          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} aria-label="Level">
            <option value="">All levels</option>
            <option value="must_fix">Must fix</option>
            <option value="warning">Warning</option>
            <option value="preference">Preference</option>
          </select>
          <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} aria-label="State">
            <option value="open">Open</option>
            <option value="ignored">Ignored</option>
            <option value="resolved">Resolved</option>
            <option value="all">All</option>
          </select>
          <button className="btn" onClick={onRecheck}>Check again</button>
        </div>
      </div>

      {open("must_fix") === 0 && (
        <p className="good-text">No must-fix problems. Every process has enough people and every rule is met.</p>
      )}
      {shownIssues.length === 0 && <p className="muted">Nothing to show for this filter.</p>}

      <div className="issues">
        {shownIssues.map((i) => (
          <div key={i.id} className={"issue " + i.severity + (i.state !== "open" ? " dim" : "")}>
            <div className="issue-top">
              <span className={"badge " + i.severity}>{LEVELS[i.severity]}</span>
              {i.is_new && <span className="badge new">New</span>}
              {i.state !== "open" && <span className="badge off">{i.state}</span>}
              {i.issue_date && (
                <button className="chip" onClick={() => focus(i.issue_date)} title="Show this day in the grid">
                  {prettyDate(i.issue_date)}
                </button>
              )}
              <span className="issue-actions">
                {i.state === "open" && i.issue_type === "process_short" && editable && (
                  <button className="btn" onClick={() => setOpenOptions(openOptions === i.id ? null : i.id)}>
                    {openOptions === i.id ? "Hide options" : "Options"}
                  </button>
                )}
                {i.state === "open" ? (
                  <button className="btn" onClick={() => onIssueState(i, "ignored")}>Ignore</button>
                ) : i.state === "ignored" ? (
                  <button className="btn" onClick={() => onIssueState(i, "open")}>Reopen</button>
                ) : null}
              </span>
            </div>
            <p className="issue-message">{i.message}</p>
            {i.suggestion && <p className="issue-suggestion">{i.suggestion}</p>}
            {openOptions === i.id && (
              <Options
                rosterId={rosterId}
                issue={i}
                onApplied={(msg) => {
                  setOpenOptions(null);
                  onChanged(msg);
                }}
                onError={onError}
              />
            )}
          </div>
        ))}
      </div>
        </>
      )}
    </>
  );
}

// Ek gap ko bharne ke tareeke (backup, off khiskana, comp-off, free colleague)
function Options({ rosterId, issue, onApplied, onError }) {
  const [options, setOptions] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api(`/rosters/${rosterId}/options?issue_id=${issue.id}`)
      .then((o) => !cancelled && setOptions(o))
      .catch((e) => !cancelled && onError(e.message));
    return () => {
      cancelled = true;
    };
  }, [rosterId, issue.id, onError]);

  async function apply(option) {
    setBusy(true);
    try {
      const r = await api(`/rosters/${rosterId}/apply`, {
        method: "POST",
        body: { issue_id: issue.id, option_id: option.id },
      });
      onApplied(`Done: ${r.applied}. The checker has run again.`);
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!options) return <p className="muted">Looking for options...</p>;
  if (options.length === 0)
    return (
      <p className="muted">
        No option fixes this without creating another gap, so a manager has to decide. For example, accept the
        gap or change the leave.
      </p>
    );
  return (
    <div className="options">
      {options.map((o) => (
        <div key={o.id} className="option">
          <div>
            <strong>{o.label}</strong>
            <div className="muted">{o.detail}</div>
          </div>
          <button className="btn primary" disabled={busy} onClick={() => apply(o)}>
            Apply
          </button>
        </div>
      ))}
    </div>
  );
}

// Emergency: ek insaan ek din ke liye available nahi
function EmergencyModal({ rosterId, employees, dates, onClose, onDone }) {
  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState(dates[0]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (!employeeId) return setError("Choose an employee");
    try {
      const r = await api(`/rosters/${rosterId}/emergency`, {
        method: "POST",
        body: { employee_id: Number(employeeId), date, reason },
      });
      const name = employees.find((x) => x.id === Number(employeeId)).name;
      const n = r.summary.new;
      onDone(
        `${name} is marked unavailable on ${prettyDate(date)}. ` +
          (n ? `${n} new problem${n > 1 ? "s" : ""} found, shown below with the New tag.` : "No new problems.")
      );
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Emergency: someone cannot work" onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Employee">
          <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Choose an employee</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <input type="date" min={dates[0]} max={dates[dates.length - 1]} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Reason (optional)">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: sudden illness" />
        </Field>
        <p className="muted">Only this person's day changes. The rest of the month stays as it is.</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Mark unavailable</button>
        </div>
      </form>
    </Modal>
  );
}

// Grid ke ek box par click: us din ka status badalna
function EditDayModal({ rosterId, target, onClose, onDone }) {
  const { employee, date, status, covering } = target;
  const editable = ["working", "weekly_off", "leave", "comp_off"];
  const [value, setValue] = useState(editable.includes(status) ? status : "working");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    try {
      const r = await api(`/rosters/${rosterId}/entries`, {
        method: "PUT",
        body: { employee_id: employee.id, date, status: value },
      });
      onDone(
        r.changed
          ? `${employee.name}, ${prettyDate(date)}: changed to ${STATUS[value].label}. The checker has run again.`
          : "Nothing changed."
      );
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={`${employee.name}, ${prettyDate(date)}`} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <p className="muted">
          Now: {STATUS[status].label}
          {covering ? `. Covering ${covering.join(", ")}.` : "."}
        </p>
        <Field label="Change this day to">
          <select value={value} onChange={(e) => setValue(e.target.value)}>
            {editable.map((k) => (
              <option key={k} value={k}>{STATUS[k].label}</option>
            ))}
          </select>
        </Field>
        <p className="muted">Changes you make by hand are marked with a small dot.</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

// Draft -> in review -> approved -> published
const STEPS = [
  ["draft", "Draft"],
  ["in_review", "In review"],
  ["approved", "Approved"],
  ["published", "Published"],
];

function WorkflowBar({ rosterId, roster, openMustFix, readOnly, onChanged, onError }) {
  const [busy, setBusy] = useState(false);
  const current = STEPS.findIndex(([key]) => key === roster.status);

  async function step(action, message) {
    setBusy(true);
    try {
      await api(`/rosters/${rosterId}/status`, { method: "PUT", body: { action } });
      onChanged(message);
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel workflow">
      <ol className="steps">
        {STEPS.map(([key, label], i) => (
          <li key={key} className={i < current ? "done" : i === current ? "now" : ""}>
            {label}
          </li>
        ))}
      </ol>
      <div className="workflow-actions">
        {!readOnly && roster.status === "draft" && (
          <button className="btn primary" disabled={busy} onClick={() => step("submit_review", "Sent for review. Pod leads can look at it now.")}>
            Send for review
          </button>
        )}
        {!readOnly && roster.status === "in_review" && (
          <>
            <button className="btn" disabled={busy} onClick={() => step("back_to_draft", "Moved back to draft.")}>Back to draft</button>
            <button className="btn primary" disabled={busy} onClick={() => step("approve", "Approved. The roster is now locked for editing.")}>Approve</button>
          </>
        )}
        {!readOnly && roster.status === "approved" && (
          <>
            <button className="btn" disabled={busy} onClick={() => step("back_to_draft", "Moved back to draft. Approval was removed.")}>Back to draft</button>
            <button className="btn primary" disabled={busy} onClick={() => step("publish", "Published. Employees and brands will see this version.")}>Publish</button>
          </>
        )}
      </div>
      <p className="muted workflow-note">
        {roster.status === "draft" && "You can still edit this roster. Send it for review when it looks right."}
        {roster.status === "in_review" && "The pod leads review it. Editing is still allowed. The manager approves when it is ready."}
        {roster.status === "approved" &&
          `Approved${roster.approved_by ? " by " + roster.approved_by : ""}${roster.approved_at ? " on " + new Date(roster.approved_at).toLocaleString("en-IN") : ""}. ` +
          (openMustFix
            ? `${openMustFix} must-fix problem${openMustFix > 1 ? "s are" : " is"} still open. Fix or ignore ${openMustFix > 1 ? "them" : "it"} before publishing.`
            : readOnly
              ? "It is locked and waiting to be published."
              : "No must-fix problems are open, so it can be published.")}
        {roster.status === "published" &&
          `Published. Approved${roster.approved_by ? " by " + roster.approved_by : ""}${roster.approved_at ? " on " + new Date(roster.approved_at).toLocaleString("en-IN") : ""}. Employees and brands see this version. A new version starts as a draft.`}
      </p>
    </div>
  );
}
