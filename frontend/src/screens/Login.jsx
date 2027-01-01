import { useState } from "react";
import { useAuth } from "../auth.jsx";
import { Field, Notice } from "../components";
import { LogoMark } from "../icons.jsx";

// Login page ke board ke liye tiles. Har row mein 2 weekly off, jo roz ek jagah khisakte hain, jaise asli roster mein.
const COLS = 16;
const ROWS = 7;
function boardTile(r, c) {
  if (c === 10 && r !== 2 && r !== 5) return "holiday";
  const start = (r * 2 + 1) % 7;
  const k = (((c - start) % 7) + 7) % 7;
  if (k === 0 || k === 1) return "weekly_off";
  if ((r === 1 && c === 3) || (r === 4 && (c === 12 || c === 13))) return "leave";
  if (r === 3 && c === 6) return "comp_off";
  return "working";
}

const LEGEND = [
  ["working", "Working"],
  ["weekly_off", "Weekly off"],
  ["holiday", "Holiday"],
  ["leave", "Leave"],
  ["comp_off", "Comp-off"],
];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero" aria-hidden="true">
        <div className="hero-brand">
          <LogoMark size={38} />
          <span>Smart Roster</span>
        </div>
        <div className="hero-board" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
          {Array.from({ length: ROWS * COLS }).map((_, i) => (
            <span key={i} className={"hero-tile " + boardTile(Math.floor(i / COLS), i % COLS)} />
          ))}
        </div>
        <h2>Everyone covered, every day.</h2>
        <p>Plan the month, see the gaps before they happen, and publish a roster your whole team can trust.</p>
        <ul className="hero-legend">
          {LEGEND.map(([key, label]) => (
            <li key={key}>
              <span className={"hero-tile " + key} /> {label}
            </li>
          ))}
        </ul>
      </section>

      <section className="login-side">
        <form className="login-card" onSubmit={submit}>
          <h1>Welcome back</h1>
          <p className="muted">Log in to see your roster.</p>
          <Notice>{error}</Notice>
          <Field label="Email">
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          <Field label="Password">
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <button className="btn primary wide" type="submit" disabled={busy}>
            {busy ? "Logging in..." : "Log in"}
          </button>
          <p className="muted small">No login yet? Ask your manager to create one for you.</p>
        </form>
      </section>
    </div>
  );
}
