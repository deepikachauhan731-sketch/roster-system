import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { prettyDate } from "../labels";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";

export default function Holidays() {
  const { rows, loading, error, setError, reload } = useList("/holidays");
  const [editing, setEditing] = useState(null);

  async function remove(h) {
    if (!window.confirm(`Delete "${h.name}"?`)) return;
    try {
      await api(`/holidays/${h.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Holidays" subtitle={`${rows.length} holidays`}>
        <button className="btn primary" onClick={() => setEditing({})}>
          + Add holiday
        </button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>

      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Holiday</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow cols={3} loading={loading} />}
          {rows.map((h) => (
            <tr key={h.id}>
              <td>{prettyDate(h.holiday_date)}</td>
              <td>{h.name}</td>
              <td className="actions">
                <button className="btn" onClick={() => setEditing(h)}>Edit</button>
                <button className="btn danger" onClick={() => remove(h)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <HolidayForm
          holiday={editing}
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

function HolidayForm({ holiday, onClose, onSaved }) {
  const [date, setDate] = useState(holiday.holiday_date || "");
  const [name, setName] = useState(holiday.name || "");
  const [error, setError] = useState("");
  const isEdit = Boolean(holiday.id);

  async function submit(e) {
    e.preventDefault();
    try {
      await api(isEdit ? `/holidays/${holiday.id}` : "/holidays", {
        method: isEdit ? "PUT" : "POST",
        body: { holiday_date: date, name },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={isEdit ? "Edit holiday" : "Add holiday"} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Holiday name">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
