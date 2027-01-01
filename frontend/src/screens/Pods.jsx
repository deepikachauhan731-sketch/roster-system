import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";

export default function Pods() {
  const { rows, loading, error, setError, reload } = useList("/pods");
  const employees = useList("/employees");
  const [editing, setEditing] = useState(null);

  async function remove(pod) {
    if (!window.confirm(`Delete pod "${pod.name}"?`)) return;
    try {
      await api(`/pods/${pod.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Pods" subtitle={`${rows.length} pods`}>
        <button className="btn primary" onClick={() => setEditing({})}>
          + Add pod
        </button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>

      <table>
        <thead>
          <tr>
            <th>Pod</th>
            <th>Pod lead</th>
            <th>Members</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow cols={4} loading={loading} />}
          {rows.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.lead || "-"}</td>
              <td>{p.member_count}</td>
              <td className="actions">
                <button className="btn" onClick={() => setEditing(p)}>Edit</button>
                <button className="btn danger" onClick={() => remove(p)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <PodForm
          pod={editing}
          employees={employees.rows}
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

function PodForm({ pod, employees, onClose, onSaved }) {
  const [name, setName] = useState(pod.name || "");
  const [leadId, setLeadId] = useState(pod.lead_id || "");
  const [error, setError] = useState("");
  const isEdit = Boolean(pod.id);

  async function submit(e) {
    e.preventDefault();
    try {
      await api(isEdit ? `/pods/${pod.id}` : "/pods", {
        method: isEdit ? "PUT" : "POST",
        body: { name, lead_id: leadId ? Number(leadId) : null },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={isEdit ? "Edit pod" : "Add pod"} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Pod name">
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Pod lead">
          <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
            <option value="">No lead yet</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.name}</option>
            ))}
          </select>
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
