import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { Notice, PageHead, EmptyRow } from "../components";

export default function Assignments() {
  const { rows, loading, error, setError, reload } = useList("/assignments");
  const employees = useList("/employees");
  const processes = useList("/processes");

  const [filterEmp, setFilterEmp] = useState("");
  const [filterBrand, setFilterBrand] = useState("");
  const [newEmp, setNewEmp] = useState("");
  const [newProc, setNewProc] = useState("");
  const [newBackup, setNewBackup] = useState(false);

  const brandNames = [...new Set(processes.rows.map((p) => p.brand))];
  const shown = rows.filter(
    (a) =>
      (!filterEmp || String(a.employee_id) === filterEmp) &&
      (!filterBrand || a.brand === filterBrand)
  );

  async function add(e) {
    e.preventDefault();
    if (!newEmp || !newProc) return setError("Choose an employee and a process");
    try {
      await api("/assignments", {
        method: "POST",
        body: { employee_id: Number(newEmp), process_id: Number(newProc), is_backup: newBackup },
      });
      setNewBackup(false);
      reload();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleBackup(a) {
    try {
      await api(`/assignments/${a.id}`, { method: "PUT", body: { is_backup: !a.is_backup } });
      reload();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(a) {
    if (!window.confirm(`Remove ${a.employee} from ${a.brand} - ${a.process}?`)) return;
    try {
      await api(`/assignments/${a.id}`, { method: "DELETE" });
      reload();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <PageHead
        title="Assignments"
        subtitle={`${shown.length} of ${rows.length} links between people and processes`}
      >
        <select value={filterEmp} onChange={(e) => setFilterEmp(e.target.value)}>
          <option value="">All employees</option>
          {employees.rows.map((emp) => (
            <option key={emp.id} value={emp.id}>{emp.name}</option>
          ))}
        </select>
        <select value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)}>
          <option value="">All brands</option>
          {brandNames.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>

      <form className="inline-form" onSubmit={add}>
        <strong>Link a person to a process</strong>
        <select value={newEmp} onChange={(e) => setNewEmp(e.target.value)}>
          <option value="">Employee</option>
          {employees.rows.map((emp) => (
            <option key={emp.id} value={emp.id}>{emp.name}</option>
          ))}
        </select>
        <select value={newProc} onChange={(e) => setNewProc(e.target.value)}>
          <option value="">Brand - Process</option>
          {processes.rows.map((p) => (
            <option key={p.id} value={p.id}>{p.brand} - {p.name}</option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={newBackup} onChange={(e) => setNewBackup(e.target.checked)} />
          Backup
        </label>
        <button className="btn primary" type="submit">Add</button>
      </form>

      <table>
        <thead>
          <tr>
            <th>Employee</th>
            <th>Brand</th>
            <th>Process</th>
            <th>Type</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {shown.length === 0 && <EmptyRow cols={5} loading={loading} />}
          {shown.map((a) => (
            <tr key={a.id}>
              <td>{a.employee}</td>
              <td>{a.brand}</td>
              <td>{a.process}</td>
              <td>
                <span className={"badge " + (a.is_backup ? "warn" : "ok")}>
                  {a.is_backup ? "Backup" : "Main"}
                </span>
              </td>
              <td className="actions">
                <button className="btn" onClick={() => toggleBackup(a)}>
                  {a.is_backup ? "Make main" : "Make backup"}
                </button>
                <button className="btn danger" onClick={() => remove(a)}>Remove</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
