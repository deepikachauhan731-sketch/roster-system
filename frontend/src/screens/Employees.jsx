import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { ROLE_LABELS, DAYS } from "../labels";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";

export default function Employees() {
  const [podId, setPodId] = useState("");
  const pods = useList("/pods");
  const { rows, loading, error, setError, reload } = useList(
    "/employees" + (podId ? `?pod_id=${podId}` : "")
  );
  const [editing, setEditing] = useState(null);

  async function remove(emp) {
    if (!window.confirm(`Delete ${emp.name}?`)) return;
    try {
      await api(`/employees/${emp.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Employees" subtitle={`${rows.length} people`}>
        <select value={podId} onChange={(e) => setPodId(e.target.value)}>
          <option value="">All pods</option>
          {pods.rows.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button className="btn primary" onClick={() => setEditing({ pod_id: podId })}>
          + Add employee
        </button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>

      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Pod</th>
            <th>Role</th>
            <th>Preferred off</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow cols={7} loading={loading} />}
          {rows.map((e) => (
            <tr key={e.id}>
              <td>{e.name}</td>
              <td className="muted">{e.email}</td>
              <td>{e.pod || "-"}</td>
              <td>{ROLE_LABELS[e.role]}</td>
              <td>{e.preferred_off_day || "-"}</td>
              <td>
                <span className={"badge " + (e.is_active ? "ok" : "off")}>
                  {e.is_active ? "Active" : "Inactive"}
                </span>
              </td>
              <td className="actions">
                <button className="btn" onClick={() => setEditing(e)}>Edit</button>
                <button className="btn danger" onClick={() => remove(e)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <EmployeeForm
          employee={editing}
          pods={pods.rows}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function EmployeeForm({ employee, pods, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: employee.name || "",
    email: employee.email || "",
    pod_id: employee.pod_id || "",
    role: employee.role || "member",
    preferred_off_day: employee.preferred_off_day || "",
    is_active: employee.id ? Boolean(employee.is_active) : true,
  });
  const [error, setError] = useState("");
  const isEdit = Boolean(employee.id);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    try {
      await api(isEdit ? `/employees/${employee.id}` : "/employees", {
        method: isEdit ? "PUT" : "POST",
        body: {
          ...form,
          pod_id: form.pod_id ? Number(form.pod_id) : null,
          preferred_off_day: form.preferred_off_day || null,
        },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={isEdit ? "Edit employee" : "Add employee"} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Full name">
          <input value={form.name} onChange={set("name")} />
        </Field>
        <Field label="Email">
          <input type="email" value={form.email} onChange={set("email")} />
        </Field>
        <div className="row">
          <Field label="Pod">
            <select value={form.pod_id} onChange={set("pod_id")}>
              <option value="">No pod</option>
              {pods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Role">
            <select value={form.role} onChange={set("role")}>
              {Object.entries(ROLE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Preferred weekly off">
          <select value={form.preferred_off_day} onChange={set("preferred_off_day")}>
            <option value="">No preference</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </Field>
        {isEdit && (
          <label className="check">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            Active employee
          </label>
        )}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
