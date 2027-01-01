import { useEffect } from "react";

// Popup window (add / edit form isme khulta hai)
export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Label + input ka jodi
export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

// Laal error ya hara message
export function Notice({ kind = "error", children, onClose }) {
  if (!children) return null;
  return (
    <div className={"notice " + kind}>
      <span>{children}</span>
      {onClose && (
        <button className="icon-btn" onClick={onClose} aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  );
}

// Page ka upar wala hissa: title + button
export function PageHead({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div>
        <h2>{title}</h2>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}

// Jab list khaali ho
export function EmptyRow({ cols, loading }) {
  return (
    <tr>
      <td colSpan={cols} className="muted center">
        {loading ? "Loading..." : "Nothing here yet."}
      </td>
    </tr>
  );
}
