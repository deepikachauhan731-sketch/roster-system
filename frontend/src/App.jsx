import { useState } from "react";
import { api } from "./api";
import { AuthProvider, ROLE_LABELS, useAuth } from "./auth.jsx";
import { Modal, Field, Notice } from "./components";
import { Icon, LogoMark } from "./icons.jsx";
import Login from "./screens/Login.jsx";
import Dashboard from "./screens/Dashboard.jsx";
import Roster from "./screens/Roster.jsx";
import Leaves from "./screens/Leaves.jsx";
import Calendars from "./screens/Calendars.jsx";
import Users from "./screens/Users.jsx";
import Brands from "./screens/Brands.jsx";
import Processes from "./screens/Processes.jsx";
import Employees from "./screens/Employees.jsx";
import Pods from "./screens/Pods.jsx";
import Assignments from "./screens/Assignments.jsx";
import Holidays from "./screens/Holidays.jsx";

const ALL = ["manager", "pod_lead", "employee", "brand_viewer"];

// Har screen: kaun dekh sakta hai. (Asli roka-toki backend karta hai, ye sirf menu chhota rakhta hai.)
const SCREENS = [
  { id: "home", label: "Home", Component: Dashboard, roles: ALL, icon: "home" },
  { id: "roster", label: "Roster", Component: Roster, roles: ["manager", "pod_lead"], icon: "roster" },
  { id: "leaves", label: "Leaves", Component: Leaves, roles: ["manager", "pod_lead", "employee"], icon: "leaves" },
  { id: "calendars", label: "Calendars", Component: Calendars, roles: ALL, icon: "calendar", labels: { employee: "My calendar", brand_viewer: "Coverage" } },
  { id: "users", label: "Logins", Component: Users, roles: ["manager"], setup: true, icon: "key" },
  { id: "brands", label: "Brands", Component: Brands, roles: ["manager"], setup: true, icon: "tag" },
  { id: "processes", label: "Processes", Component: Processes, roles: ["manager"], setup: true, icon: "layers" },
  { id: "employees", label: "Employees", Component: Employees, roles: ["manager"], setup: true, icon: "people" },
  { id: "pods", label: "Pods", Component: Pods, roles: ["manager"], setup: true, icon: "pods" },
  { id: "assignments", label: "Assignments", Component: Assignments, roles: ["manager"], setup: true, icon: "link" },
  { id: "holidays", label: "Holidays", Component: Holidays, roles: ["manager"], setup: true, icon: "flag" },
];

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}

function Shell() {
  const { user, loading, logout } = useAuth();
  const [current, setCurrent] = useState(null);
  const [passwordOpen, setPasswordOpen] = useState(false);

  if (loading) return <div className="login-wrap muted">Loading...</div>;
  if (!user) return <Login />;

  const screens = SCREENS.filter((s) => s.roles.includes(user.role));
  const active = screens.find((s) => s.id === current) || screens[0];
  const { Component } = active;
  const firstSetup = screens.findIndex((s) => s.setup);

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <LogoMark size={34} />
          <div>
            <h1>Smart Roster</h1>
            <p>{ROLE_LABELS[user.role]}</p>
          </div>
        </div>
        <nav>
          {screens.map((s, i) => (
            <div key={s.id}>
              {i === firstSetup && <p className="nav-heading">Setup</p>}
              <button
                className={"nav-item" + (s.id === active.id ? " active" : "")}
                onClick={() => setCurrent(s.id)}
              >
                <Icon name={user.role === "brand_viewer" && s.id === "calendars" ? "eye" : s.icon} />
                <span>{(s.labels && s.labels[user.role]) || s.label}</span>
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-user">
          <div className="user-chip">
            <span className="avatar">{(user.name || user.email).trim().charAt(0).toUpperCase()}</span>
            <span className="user-text">
              <strong>{user.name || user.email}</strong>
              <span>{user.email}</span>
            </span>
          </div>
          <div className="user-links">
            <button className="link-btn" onClick={() => setPasswordOpen(true)}>Change password</button>
            <button
              className="link-btn"
              onClick={() => {
                setCurrent(null);
                logout();
              }}
            >
              <Icon name="logout" size={14} /> Log out
            </button>
          </div>
        </div>
      </aside>
      <main className="content">
        <Component key={active.id + user.id} onNavigate={setCurrent} />
      </main>
      {passwordOpen && <ChangePassword onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}

function ChangePassword({ onClose }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    try {
      await api("/auth/change-password", { method: "POST", body: { current_password: current, new_password: next } });
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Change password" onClose={onClose}>
      {done ? (
        <>
          <Notice kind="ok">Password changed. Use the new one next time you log in.</Notice>
          <div className="form-actions">
            <button className="btn primary" onClick={onClose}>Close</button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <Notice>{error}</Notice>
          <Field label="Current password">
            <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />
          </Field>
          <Field label="New password (at least 8 characters)">
            <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <div className="form-actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary">Change</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
