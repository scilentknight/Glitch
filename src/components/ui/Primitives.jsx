"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export function Button({ className = "", tone = "accent", type = "button", ...props }) {
  return <button type={type} className={`g-button ${tone} ${className}`} {...props} />;
}

export function Input({ label, error, id, ...props }) {
  const generated = useId();
  const identity = id || generated;
  return (
    <label className="g-field" htmlFor={identity}>
      {label}
      <input
        id={identity}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${identity}-error` : undefined}
        {...props}
      />
      {error && (
        <span id={`${identity}-error`} className="g-error">
          {error}
        </span>
      )}
    </label>
  );
}

export function Select({ label, children, ...props }) {
  return (
    <label className="g-field">
      {label}
      <select {...props}>{children}</select>
    </label>
  );
}

/** Native modal dialogs implement Escape, inert siblings, focus trapping and restoration. */
export function Modal({ open, onClose, title, children, kind = "modal", className = "" }) {
  const ref = useRef(null);
  const label = useId();
  useEffect(() => {
    const node = ref.current;
    if (!open) {
      if (node.open) node.close();
      return;
    }
    const previous = document.activeElement;
    if (!node.open) node.showModal();
    const saved = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = saved;
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={label}
      className={`g-dialog ${kind} ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom
        )
          onClose();
      }}
    >
      <div className="dialog-top">
        <h2 id={label}>{title}</h2>
        <button className="icon-btn" type="button" aria-label="Close dialog" onClick={onClose}>
          <X size={21} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

export function Drawer(props) {
  return <Modal {...props} kind="drawer" />;
}
export function Sheet(props) {
  return <Modal {...props} kind="sheet" />;
}
export function Table({ children, label }) {
  return (
    <div className="table-scroll">
      <table aria-label={label}>{children}</table>
    </div>
  );
}
export function Toast({ children }) {
  return (
    <div role="status" aria-live="polite" className={children ? "g-toast" : "sr-only"}>
      {children}
    </div>
  );
}
export function Skeleton({ className = "" }) {
  return <div aria-hidden="true" className={`g-skeleton ${className}`} />;
}
