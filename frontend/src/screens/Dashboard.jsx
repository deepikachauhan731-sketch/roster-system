import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth.jsx";
import { Notice } from "../components";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const STEPS = [
  ["draft", "Draft"],
  ["in_review", "In review"],
  ["approved", "Approved"],
  ["published", "Published"],
];

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

function nextMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

// Roster ke data se mahine ke har din ka ek chhota status
function buildStrip(data, user) {
  const coverView = user.role === "manager" || user.role === "brand_viewer";
  if (coverView) {
    const need = new Map(data.demand.map(([pid, d, n]) => [pid + "|" + d, n]));
    const have = new Map();
    for (const a of data.allocations) have.set(a.process_id + "|" + a.date, (have.get(a.process_id + "|" + a.date) || 0) + 1);
    const days = {};
    for (const d of data.dates) days[d] = { short: 0, running: 0 };
    for (const [key, n] of need) {
      const d = key.split("|")[1];
      days[d].running++;
      if ((have.get(key) || 0) < n) days[d].short++;
    }
    return { kind: "cover", dates: data.dates, days, year: data.roster.year, month: data.roster.month };
  }
  const mine = new Map(data.entries.filter((e) => e.employee_id === user.employee_id).map((e) => [e.date, e.status]));
  return { kind: "mine", dates: data.dates, days: Object.fromEntries(mine), year: data.roster.year, month: data.roster.month };
}

const STATUS_LABEL = { working: "Working", weekly_off: "Weekly off", holiday: "Public holiday", leave: "Leave", comp_off: "Comp-off", not_required: "Not required" };

function MiniMonth({ strip }) {
  const lead = (new Date(strip.dates[0] + "T00:00:00Z").getUTCDay() + 6) % 7;
  return (
    <div className="mini">
      {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
        <span key={i} className="mini-head">{d}</span>
      ))}
      {Array.from({ length: lead }).map((_, i) => (
        <span key={"b" + i} />
      ))}
      {strip.dates.map((d) => {
        const day = Number(d.slice(8));
        if (strip.kind === "cover") {
          const v = strip.days[d];
          const cls = v.running === 0 ? "none" : v.short ? "short" : "ok";
          const tip = v.running === 0 ? `${d}: nothing running` : v.short ? `${d}: ${v.short} of ${v.running} processes short of people` : `${d}: every process is covered`;
          return (
            <span key={d} className={"mini-day " + cls} title={tip}>
              {day}
              {v.short > 0 && <small>{v.short} short</small>}
            </span>
          );
        }
        const s = strip.days[d] || "not_required";
        return (
          <span key={d} className={"mini-day " + s} title={`${d}: ${STATUS_LABEL[s]}`}>
            {day}
          </span>
        );
      })}
    </div>
  );
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Pehla page: abhi kya karna hai, ek nazar mein
export default function Dashboard({ onNavigate }) {
  const { user } = useAuth();
  const isManager = user.role === "manager";
  const canPlan = isManager || user.role === "pod_lead";
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { year, month } = nextMonth();
        const rosters = await api("/rosters");
        const target = rosters.find((r) => r.year === year && r.month === month) || null;
        const latest = target || rosters[0] || null;
        const pending = user.role === "brand_viewer" ? [] : await api("/leaves?status=pending");
        let counts = null;
        let mustFix = 0;
        if (isManager) {
          const [emps, brands, procs, pods] = await Promise.all([api("/employees"), api("/brands"), api("/processes"), api("/pods")]);
          counts = { people: emps.filter((e) => e.role !== "manager").length, brands: brands.length, processes: procs.length, pods: pods.length };
          if (latest) {
            const issues = await api(`/rosters/${latest.id}/issues`);
            mustFix = issues.filter((i) => i.state === "open" && i.severity === "must_fix").length;
          }
        }
        // Mahine ka chhota calendar: manager aur brand ko cover, employee aur pod lead ko apne din
        let strip = null;
        if (latest) {
          const data = await api(`/rosters/${latest.id}`);
          strip = buildStrip(data, user);
        }
        if (!cancelled) setInfo({ year, month, target, latest, pending: pending.length, counts, mustFix, strip });
      } catch (e) {
        if (!cancelled) setError(e.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user.role, isManager]);

  const first = (user.name || "").split(" ")[0] || "there";
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const nextName = info ? `${MONTHS[info.month - 1]} ${info.year}` : "";
  const latestName = info?.latest ? `${MONTHS[info.latest.month - 1]} ${info.latest.year}` : "";

  // "Aapka dhyan chahiye" list
  const attention = [];
  if (info) {
    if (isManager && !info.target) {
      attention.push({ tone: "todo", text: `There is no roster for ${nextName} yet.`, action: "Make the roster", go: "roster" });
    }
    if (isManager && info.latest && info.mustFix > 0) {
      attention.push({
        tone: "bad",
        text: `${plural(info.mustFix, "problem", "problems")} in the ${latestName} roster must be fixed, or ignored on purpose, before it can be published.`,
        action: "Open the roster",
        go: "roster",
      });
    }
    if (info.pending > 0) {
      attention.push(
        isManager
          ? { tone: "todo", text: `${plural(info.pending, "leave request is", "leave requests are")} waiting for your decision.`, action: "Review requests", go: "leaves" }
          : { tone: "info", text: `${plural(info.pending, "leave request is", "leave requests are")} waiting for the manager's decision.`, action: "See my requests", go: "leaves" }
      );
    }
    if (!isManager && info.target?.status === "published") {
      attention.push({ tone: "ok", text: `The ${nextName} roster is published.`, action: user.role === "brand_viewer" ? "See the coverage" : "Open my calendar", go: "calendars" });
    }
  }

  return (
    <>
      <header className="hello">
        <div>
          <h2>{greeting()}, {first}.</h2>
          <p className="muted">{today}</p>
        </div>
      </header>

      <Notice>{error}</Notice>
      {!info && !error && <p className="muted">Loading...</p>}

      {info && (
        <>
          {info.latest && canPlan && (
            <section className="band">
              <div className="band-text">
                <span className="band-title">{latestName} roster</span>
                <ol className="steps">
                  {STEPS.map(([key, label], i) => {
                    const at = STEPS.findIndex(([k]) => k === info.latest.status);
                    return (
                      <li key={key} className={i < at ? "done" : i === at ? "now" : ""}>{label}</li>
                    );
                  })}
                </ol>
              </div>
              <button className="btn primary" onClick={() => onNavigate("roster")}>Open the roster</button>
            </section>
          )}

          <div className="home-grid">
            <section className="attention">
              <h3 className="section-title">What needs you</h3>
              {attention.length === 0 && (
                <p className="all-clear">
                  Nothing needs your attention right now.
                  {info.latest && canPlan ? ` The ${latestName} roster is ${info.latest.status.replace("_", " ")}.` : ""}
                </p>
              )}
              <ul className="todo-list">
                {attention.map((a, i) => (
                  <li key={i} className={"todo " + a.tone}>
                    <span className="todo-mark" />
                    <span className="todo-text">{a.text}</span>
                    <button className="btn" onClick={() => onNavigate(a.go)}>{a.action}</button>
                  </li>
                ))}
              </ul>
            </section>

            <div className="side-stack">
            {info.counts && (
              <section className="glance">
                <h3 className="section-title">Your company</h3>
                <div className="glance-tiles">
                  <button className="gl-tile t-brand" onClick={() => onNavigate("employees")}>
                    <strong>{info.counts.people}</strong>
                    <span>People</span>
                  </button>
                  <button className="gl-tile t-off" onClick={() => onNavigate("brands")}>
                    <strong>{info.counts.brands}</strong>
                    <span>Brands</span>
                  </button>
                  <button className="gl-tile t-comp" onClick={() => onNavigate("processes")}>
                    <strong>{info.counts.processes}</strong>
                    <span>Processes</span>
                  </button>
                  <button className="gl-tile t-hol" onClick={() => onNavigate("pods")}>
                    <strong>{info.counts.pods}</strong>
                    <span>Pods</span>
                  </button>
                </div>
              </section>
            )}
            {info.strip && (
              <section className="month-strip">
                <h3 className="section-title">
                  {info.strip.kind === "cover" ? "Cover in" : "Your"} {MONTHS[info.strip.month - 1]} {info.strip.year}
                </h3>
                <MiniMonth strip={info.strip} />
                <p className="muted small strip-note">
                  {info.strip.kind === "cover"
                    ? "Green: every process has enough people. Red: some process is short that day."
                    : "Blue: weekly off. Pink: holiday. Orange: leave. Purple: comp-off."}
                </p>
              </section>
            )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
