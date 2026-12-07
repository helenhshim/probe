"use client";
// The demo's consent sheet (PRD: 5 lines, nothing starts without agreement). A native dialog gives
// the focus trap, Esc to close and the inert background. With `onAgree` it asks; without, it just reads.
import { useEffect, useRef } from "react";
import { CONSENT_LINES } from "../../core/consent";

/** privacyUrl comes from the server (DEMO_PRIVACY_URL), so no address is hard-coded here. */
export function ConsentSheet({ onAgree, onClose, privacyUrl }: { onAgree?: () => void; onClose: () => void; privacyUrl: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className="consent" aria-labelledby="consent-title" onCancel={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <h2 id="consent-title">Before you start</h2>
      <ol>
        {CONSENT_LINES.map((l) => (
          <li key={l}>{l}</li>
        ))}
        <li>
          {privacyUrl ? (
            <>
              Vendors, retention and deletion are in the{" "}
              <a href={privacyUrl} target="_blank" rel="noopener noreferrer">privacy note</a>.
            </>
          ) : (
            "Vendors, retention and deletion are described in the project's README."
          )}
        </li>
      </ol>
      <div className="consent-actions">
        {onAgree ? (
          <>
            <button className="btn-quiet" type="button" onClick={onClose}>Not now</button>
            <button className="voice" type="button" onClick={onAgree} autoFocus>I agree, continue</button>
          </>
        ) : (
          <button className="btn" type="button" onClick={onClose} autoFocus>Close</button>
        )}
      </div>
    </dialog>
  );
}
