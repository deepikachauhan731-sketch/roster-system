import { useState } from "react";
import Roster from "./screens/Roster.jsx";
import Brands from "./screens/Brands.jsx";
import Processes from "./screens/Processes.jsx";
import Employees from "./screens/Employees.jsx";
import Pods from "./screens/Pods.jsx";
import Assignments from "./screens/Assignments.jsx";
import Holidays from "./screens/Holidays.jsx";

// Sidebar ke menu: naam + screen
const SCREENS = [
  { id: "roster", label: "Roster", Component: Roster },
  { id: "brands", label: "Brands", Component: Brands },
  { id: "processes", label: "Processes", Component: Processes },
  { id: "employees", label: "Employees", Component: Employees },
  { id: "pods", label: "Pods", Component: Pods },
  { id: "assignments", label: "Assignments", Component: Assignments },
  { id: "holidays", label: "Holidays", Component: Holidays },
];

export default function App() {
  const [current, setCurrent] = useState("roster");
  const { Component } = SCREENS.find((s) => s.id === current);

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1>Smart Roster</h1>
        <p className="muted">Planner</p>
        <nav>
          {SCREENS.map((s) => (
            <div key={s.id}>
              {s.id === "brands" && <p className="nav-heading">Setup</p>}
              <button
                className={"nav-item" + (s.id === current ? " active" : "")}
                onClick={() => setCurrent(s.id)}
              >
                {s.label}
              </button>
            </div>
          ))}
        </nav>
      </aside>
      <main className="content">
        <Component key={current} />
      </main>
    </div>
  );
}
