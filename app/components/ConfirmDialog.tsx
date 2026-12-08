"use client";
// A small confirm for destructive actions, in the app's own style instead of window.confirm.
// A native dialog gives the focus trap, Esc to close and the inert background (same as ConsentSheet).
import { useEffect, useRef } from "react";

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="consent confirm"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onCancel={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <h2 id="confirm-title">{title}</h2>
      <p id="confirm-body">{body}</p>
      <div className="consent-actions">
        {/* Cancel takes focus first, so Enter never deletes by accident. */}
        <button className="btn-quiet" type="button" onClick={onClose} autoFocus>Cancel</button>
        <button className="btn-danger" type="button" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
