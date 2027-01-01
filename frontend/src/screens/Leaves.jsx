import { useEffect, useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { prettyDate } from "../labels";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";
import { useAuth } from "../auth.jsx";

const TYPE_LABELS = { leave: "Planned leave", comp_off: "Comp-off", emergency: "Emergency" };
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const dateRange = (l) =>
  l.start_date === l.end_date ? prettyDate(l.start_date) : `${prettyDate(l.start_date)} to ${prettyDate(l.end_date)}`;

export default function Leaves() {
  const { user } = useAuth();
  const isManager = user.role === "manager";
  const win = useList("/leaves/window");
  const employees = useList(isManager ? "/employees" : null);
  const [statusFilter, setStatusFilter] = useState("pending");
  const list = useList("/leaves" + (statusFilter ? `?status=${statusFilter}` : ""));
  const credits = useList("/compoffs");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(null);
  const [windowOpen, setWindowOpen] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);

  const people = employees.rows.filter((e) => e.role !== "manager" && e.is_active);
  const w = win.rows && !Array.isArray(win.rows) ? win.rows : null;

  async function cancel(l) {
    if (!window.confirm(`Cancel the request from ${l.employee}?`)) return;
    try {
      await api(`/leaves/${l.id}`, { method: "DELETE" });
      setMessage("Request cancelled.");
      list.reload();
    } catch (e) {
      setError(e.message);
    }
  }

  function afterDecision(text) {
    setReviewing(null);
    setMessage(text);
    setError("");
    list.reload();
    credits.reload();
  }

  return (
    <>
      <PageHead title="Leaves" subtitle={isManager ? "Requests, approval and comp-offs" : "Your leave requests and comp-offs"} />

      <Notice onClose={() => setError("")}>{error}</Notice>
      <Notice onClose={() => list.setError("")}>{list.error || win.error || credits.error}</Notice>
      <Notice kind="ok" onClose={() => setMessage("")}>{message}</Notice>

      {w && (
        <div className={"panel window " + (w.open ? "open" : "closed")}>
          <div>
            <strong>Request window is {w.open ? "open" : "closed"}</strong>
            <div className="muted">
              {w.open
                ? `Open until day ${w.endDay} of this month. Planned leave and comp-offs are for ${prettyDate(w.plannedFrom)} onwards.`
                : `It opens again on ${prettyDate(w.opensOn)}. Until then only emergency leave is accepted.`}{" "}
              The window runs from day {w.startDay} to day {w.endDay} of each month.
            </div>
          </div>
          {isManager && <button className="btn" onClick={() => setWindowOpen(true)}>Change window</button>}
        </div>
      )}

      {!isManager && (
      <RequestForm
        win={w}
        onSent={() => {
          setMessage("Request sent. It stays pending until the manager decides, and it does not change the roster yet.");
          setError("");
          setStatusFilter("pending");
          list.reload();
        }}
      />
      )}

      <div className="problems-head">
        <h3 className="section-title">Requests</h3>
        <div className="problems-tools">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status">
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="">All</option>
          </select>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Employee</th>
            <th>Type</th>
            <th>Dates</th>
            <th>Reason</th>
            <th>Status</th>
            <th>Decision</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {list.rows.length === 0 && <EmptyRow cols={7} loading={list.loading} />}
          {list.rows.map((l) => (
            <tr key={l.id}>
              <td>{l.employee} <span className="muted">{l.pod}</span></td>
              <td><span className={"badge " + (l.leave_type === "emergency" ? "must_fix" : "off")}>{TYPE_LABELS[l.leave_type]}</span></td>
              <td>{dateRange(l)} <span className="muted">({l.days} {l.days === 1 ? "day" : "days"})</span></td>
              <td className="muted">{l.reason || "-"}</td>
              <td><span className={"badge " + l.status}>{l.status}</span></td>
              <td className="muted">{l.decided_by ? `${l.decided_by}${l.decision_note ? ": " + l.decision_note : ""}` : "-"}</td>
              <td className="actions">
                {l.status === "pending" && (
                  <>
                    {isManager && <button className="btn primary" onClick={() => setReviewing(l)}>Review</button>}
                    <button className="btn danger" onClick={() => cancel(l)}>Cancel</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="problems-head">
        <h3 className="section-title">{isManager ? "Comp-off credits" : "Your comp-offs"}</h3>
        {isManager && <button className="btn" onClick={() => setGrantOpen(true)}>+ Grant a comp-off</button>}
      </div>
      <p className="muted">A comp-off is earned by working on a public holiday or a weekly off. It is taken later as one day off.</p>
      <table>
        <thead>
          <tr>
            <th>Employee</th>
            <th>Earned</th>
            <th>Used</th>
            <th>Available</th>
          </tr>
        </thead>
        <tbody>
          {(credits.rows.summary || []).length === 0 && <EmptyRow cols={4} loading={credits.loading} />}
          {(credits.rows.summary || []).map((s) => (
            <tr key={s.employee_id}>
              <td>{s.employee}</td>
              <td>{s.earned}</td>
              <td>{s.used}</td>
              <td><strong>{s.available}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>

      {reviewing && (
        <DecisionModal leave={reviewing} onClose={() => setReviewing(null)} onDone={afterDecision} />
      )}
      {windowOpen && w && (
        <WindowModal
          win={w}
          onClose={() => setWindowOpen(false)}
          onSaved={() => {
            setWindowOpen(false);
            win.reload();
            setMessage("Request window saved.");
          }}
        />
      )}
      {grantOpen && (
        <GrantModal
          people={people}
          onClose={() => setGrantOpen(false)}
          onSaved={() => {
            setGrantOpen(false);
            credits.reload();
            setMessage("Comp-off credit added.");
          }}
        />
      )}
    </>
  );
}

// Employee ki request. (Login aane par "kaun bhej raha hai" apne aap pata chalega.)
function RequestForm({ win, onSent }) {
  const [type, setType] = useState("leave");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const closed = win && !win.open;
  const effectiveType = closed ? "emergency" : type;
  const minDate = effectiveType === "emergency" ? win?.today : win?.plannedFrom;

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      await api("/leaves", {
        method: "POST",
        body: {
          leave_type: effectiveType,
          start_date: start,
          end_date: effectiveType === "comp_off" ? start : end || start,
          reason,
        },
      });
      setStart("");
      setEnd("");
      setReason("");
      onSent();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <strong>Send a request</strong>
      <p className="muted">You only ask. The manager decides. A request does not change the roster until it is approved.</p>
      <Notice>{error}</Notice>
      <div className="form-grid">
        <Field label="Type">
          <select value={effectiveType} onChange={(e) => setType(e.target.value)} disabled={closed}>
            <option value="leave">Planned leave</option>
            <option value="comp_off">Comp-off (one day)</option>
            <option value="emergency">Emergency leave</option>
          </select>
        </Field>
        <Field label={effectiveType === "comp_off" ? "Day" : "From"}>
          <input type="date" min={minDate} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        {effectiveType !== "comp_off" && (
          <Field label="To">
            <input type="date" min={start || minDate} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        )}
        <Field label="Reason (optional)">
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
      {closed && <p className="muted">The window is closed, so only emergency leave can be sent now.</p>}
      <button className="btn primary" type="submit">Send request</button>
    </form>
  );
}

// Manager ka faisla: pehle asar dekho, phir approve ya reject
function DecisionModal({ leave, onClose, onDone }) {
  const [impact, setImpact] = useState(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api(`/leaves/${leave.id}/impact`)
      .then((i) => !cancelled && setImpact(i))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [leave.id]);

  async function decide(decision) {
    setBusy(true);
    try {
      const r = await api(`/leaves/${leave.id}/decision`, { method: "PUT", body: { decision, note } });
      if (decision === "rejected") return onDone(`Rejected. ${leave.employee}'s roster is unchanged.`);
      const parts = r.rosters.map((x) => {
        const name = `${MONTH_NAMES[x.month - 1]} ${x.year}`;
        if (x.locked) return `The ${name} roster is locked, so the leave will apply in the next version.`;
        if (!x.changed) return `The ${name} roster needed no change.`;
        const n = x.summary.new;
        return `The ${name} roster is updated${n ? `, ${n} new problem${n > 1 ? "s" : ""} found (see the Roster screen)` : ", with no new problems"}.`;
      });
      onDone(`Approved. ${parts.join(" ") || "No roster exists for those days yet, so the leave will be used when it is made."}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`${leave.employee}: ${TYPE_LABELS[leave.leave_type]}`} onClose={onClose}>
      <p>
        {dateRange(leave)} ({leave.days} {leave.days === 1 ? "day" : "days"})
        {leave.reason ? ` - ${leave.reason}` : ""}
      </p>
      <Notice>{error}</Notice>

      <strong>What happens if you approve</strong>
      {!impact && !error && <p className="muted">Checking...</p>}
      {impact && (
        <ul className="impact">
          {impact.effects.map((x) => (
            <li key={x.year + "-" + x.month} className={x.gapDays.length ? "bad" : ""}>
              {!x.roster
                ? `No roster for ${MONTH_NAMES[x.month - 1]} ${x.year} yet. The leave will be placed when it is made.`
                : x.gapDays.length
                  ? `Creates a new staffing gap in the ${MONTH_NAMES[x.month - 1]} roster on ${x.gapDays.map(prettyDate).join(", ")}.`
                  : `No new gaps in the ${MONTH_NAMES[x.month - 1]} roster.`}
            </li>
          ))}
          {impact.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}

      <Field label="Note (saved with your decision)">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: team is thin that week" />
      </Field>
      <div className="form-actions">
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn danger" disabled={busy} onClick={() => decide("rejected")}>Reject</button>
        <button className="btn primary" disabled={busy} onClick={() => decide("approved")}>Approve</button>
      </div>
    </Modal>
  );
}

function WindowModal({ win, onClose, onSaved }) {
  const [start, setStart] = useState(win.startDay);
  const [end, setEnd] = useState(win.endDay);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    try {
      await api("/leaves/window", { method: "PUT", body: { start_day: Number(start), end_day: Number(end) } });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Request window" onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <p className="muted">Employees can send planned leave only between these days of each month.</p>
        <div className="row">
          <Field label="From day (1 to 28)">
            <input type="number" min="1" max="28" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="To day (1 to 28)">
            <input type="number" min="1" max="28" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

function GrantModal({ people, onClose, onSaved }) {
  const today = new Date().toLocaleDateString("en-CA");
  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (!employeeId) return setError("Choose an employee");
    try {
      await api("/compoffs", {
        method: "POST",
        body: { employee_id: Number(employeeId), earned_on: date, reason },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Grant a comp-off" onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Employee">
          <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Choose an employee</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Day they worked (holiday or weekly off)">
          <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Note (optional)">
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Grant</button>
        </div>
      </form>
    </Modal>
  );
}
