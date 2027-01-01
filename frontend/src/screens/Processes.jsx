import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { RULE_LABELS } from "../labels";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";

export default function Processes() {
  const [brandId, setBrandId] = useState("");
  const brands = useList("/brands");
  const { rows, loading, error, setError, reload } = useList(
    "/processes" + (brandId ? `?brand_id=${brandId}` : "")
  );
  const [editing, setEditing] = useState(null);

  async function remove(p) {
    if (!window.confirm(`Delete ${p.brand} - ${p.name}?`)) return;
    try {
      await api(`/processes/${p.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Processes" subtitle={`${rows.length} processes`}>
        <select value={brandId} onChange={(e) => setBrandId(e.target.value)}>
          <option value="">All brands</option>
          {brands.rows.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <button className="btn primary" onClick={() => setEditing({ brand_id: brandId })}>
          + Add process
        </button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>

      <table>
        <thead>
          <tr>
            <th>Brand</th>
            <th>Process</th>
            <th>Works on</th>
            <th>Min staff</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow cols={5} loading={loading} />}
          {rows.map((p) => (
            <tr key={p.id}>
              <td>{p.brand}</td>
              <td>{p.name}</td>
              <td>{RULE_LABELS[p.working_rule]}</td>
              <td>{p.min_staff}</td>
              <td className="actions">
                <button className="btn" onClick={() => setEditing(p)}>Edit</button>
                <button className="btn danger" onClick={() => remove(p)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <ProcessForm
          process={editing}
          brands={brands.rows}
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

function ProcessForm({ process, brands, onClose, onSaved }) {
  const [form, setForm] = useState({
    brand_id: process.brand_id || "",
    name: process.name || "",
    working_rule: process.working_rule || "EXCEPT_HOLIDAYS",
    min_staff: process.min_staff || 1,
  });
  const [error, setError] = useState("");
  const isEdit = Boolean(process.id);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    try {
      await api(isEdit ? `/processes/${process.id}` : "/processes", {
        method: isEdit ? "PUT" : "POST",
        body: {
          ...form,
          brand_id: Number(form.brand_id),
          min_staff: Number(form.min_staff),
        },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={isEdit ? "Edit process" : "Add process"} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Brand">
          <select value={form.brand_id} onChange={set("brand_id")}>
            <option value="">Choose a brand</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Process name (for example CS, ACC, NDR)">
          <input value={form.name} onChange={set("name")} />
        </Field>
        <Field label="Works on">
          <select value={form.working_rule} onChange={set("working_rule")}>
            {Object.entries(RULE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="Minimum people needed each day">
          <input type="number" min="1" value={form.min_staff} onChange={set("min_staff")} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
