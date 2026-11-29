import { useState } from 'react';

/** Two-step destructive button (no window.confirm, which some embeds block). */
export function ConfirmButton({ label, question, onConfirm, className = 'link danger', disabled }: {
  label: string; question: string; onConfirm: () => void; className?: string; disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm" role="group" aria-label={question}>
      <span className="small">{question}</span>
      <button type="button" className={className} onClick={() => { setAsking(false); onConfirm(); }}>Yes, delete</button>
      <button type="button" className="link" onClick={() => setAsking(false)}>Cancel</button>
    </span>
  );
}
