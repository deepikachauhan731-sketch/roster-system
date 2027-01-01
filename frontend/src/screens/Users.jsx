import { useState } from "react";
import { api } from "../api";
import { useList } from "../hooks";
import { ROLE_LABELS, useAuth } from "../auth.jsx";
import { Modal, Field, Notice, PageHead, EmptyRow } from "../components";

export default function Users() {
  const { user: me } = useAuth();
  const users = useList("/users");
  const employees = useList("/employees");
  const brands = useList("/brands");
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function remove(u) {
    if (!window.confirm(`Remove the login ${u.email}? They will no longer be able to log in.`)) return;
    try {
      await api(`/users/${u.id}`, { method: "DELETE" });
      setMessage("Login removed.");
      users.reload();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <PageHead title="Logins" subtitle="Who can log in, and as what">
        <button className="btn primary" onClick={() => setAdding(true)}>+ Add login</button>
      </PageHead>

      <Notice onClose={() => setError("")}>{error || users.error}</Notice>
      <Notice kind="ok" onClose={() => setMessage("")}>{message}</Notice>

      <p className="muted">
        Manager: everything. Pod lead: their own pod. Employee: only themselves. Brand viewer: only their brand's cover.
        Passwords are stored only as hashes, so nobody (including you) can read them. Reset one if it is forgotten.
      </p>

      <table>
        <thead>
          <tr>
            <th>Email</th>
            <th>Role</th>
            <th>Linked to</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {users.rows.length === 0 && <EmptyRow cols={4} loading={users.loading} />}
          {users.rows.map((u) => (
            <tr key={u.id}>
              <td>{u.email}{u.id === me.id && <span className="muted"> (you)</span>}</td>
              <td><span className="badge off">{ROLE_LABELS[u.role]}</span></td>
              <td>{u.employee || u.brand || "-"}</td>
              <td className="actions">
                <button className="btn" onClick={() => setResetting(u)}>Reset password</button>
                <button className="btn danger" onClick={() => remove(u)} disabled={u.id === me.id}>Remove</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {adding && (
        <AddLogin
          employees={employees.rows.filter((e) => e.is_active && !users.rows.some((u) => u.employee_id === e.id))}
          brands={brands.rows}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            setMessage("Login created. Tell the person their password in person or by phone, not in a public chat.");
            users.reload();
          }}
        />
      )}
      {resetting && (
        <ResetPassword
          user={resetting}
          onClose={() => setResetting(null)}
          onSaved={() => {
            setResetting(null);
            setMessage("Password reset.");
          }}
        />
      )}
    </>
  );
}

function AddLogin({ employees, brands, onClose, onSaved }) {
  const [kind, setKind] = useState("employee");
  const [employeeId, setEmployeeId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const picked = employees.find((e) => String(e.id) === employeeId);
  const roleText = picked ? ROLE_LABELS[picked.role === "manager" ? "manager" : picked.role === "pod_lead" ? "pod_lead" : "employee"] : "";

  async function submit(e) {
    e.preventDefault();
    try {
      await api("/users", {
        method: "POST",
        body:
          kind === "employee"
            ? { employee_id: Number(employeeId), email: email || undefined, password }
            : { brand_id: Number(brandId), email, password },
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Add a login" onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="Login for">
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="employee">An employee</option>
            <option value="brand">A brand (sees only its own cover)</option>
          </select>
        </Field>
        {kind === "employee" ? (
          <Field label="Employee (only people without a login are listed)">
            <select
              value={employeeId}
              onChange={(e) => {
                setEmployeeId(e.target.value);
                const p = employees.find((x) => String(x.id) === e.target.value);
                setEmail(p ? p.email : "");
              }}
            >
              <option value="">Choose an employee</option>
              {employees.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Brand">
            <select value={brandId} onChange={(e) => setBrandId(e.target.value)}>
              <option value="">Choose a brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </Field>
        )}
        {roleText && <p className="muted">This login will be a {roleText}, taken from their employee record.</p>}
        <Field label="Email (used to log in)">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="First password (at least 8 characters)">
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Create login</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPassword({ user, onClose, onSaved }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    try {
      await api(`/users/${user.id}/password`, { method: "PUT", body: { password } });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title={`Reset password: ${user.email}`} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice>{error}</Notice>
        <Field label="New password (at least 8 characters)">
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </Field>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Reset</button>
        </div>
      </form>
    </Modal>
  );
}
