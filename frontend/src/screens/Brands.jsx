import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";

export default function Brands() {
  const { rows, loading, error, setError, reload } = useList("/brands");
  const [editing, setEditing] = useState(null); // null = band, {} = naya, {id,..} = edit

  async function remove(brand) {
    const ok = window.confirm(`Delete "${brand.name}"? Its processes will be deleted too.`);
    if (!ok) return;
    try {
      await api(`/brands/${brand.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Brands" subtitle={`${rows.length} brands`}>
        <button className="btn primary" onClick={() => setEditing({})}>
          + Add brand
        </button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error}</Notice>

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Brand</th>
            <th>Processes</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow cols={4} loading={loading} />}
          {rows.map((b) => (
            <tr key={b.id}>
              <td className="muted">{b.id}</td>
              <td>{b.name}</td>
              <td>{b.process_count}</td>
              <td className="actions">
                <button className="btn" onClick={() => setEditing(b)}>Edit</button>
                <button className="btn danger" onClick={() => remove(b)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <BrandForm
          brand={editing}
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

function BrandForm({ brand, onClose, onSaved }) {
  const [name, setName] = useState(brand.name || "");
  const [error, setError] = useState("");
  const isEdit = Boolean(brand.id);

  async function submit(e) {
    e.preventDefault();
    try {
      await api(isEdit ? `/brands/${brand.id}` : "/brands", {
        method: isEdit ? "PUT" : "POST",
        body: { name },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={isEdit ? "Edit brand" : "Add brand"} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Brand name">
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
