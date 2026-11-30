import type { ReactNode } from 'react';

/** Labelled input with optional unit adornments and a helper line underneath. */
export function Field({ id, label, info, prefix, suffix, hint, className = '', children }: {
  id: string; label: ReactNode; info?: ReactNode; prefix?: string; suffix?: string; hint?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <div className={`field ${className}`}>
      {info ? <div className="field-label"><label htmlFor={id}>{label}</label>{info}</div> : <label htmlFor={id}>{label}</label>}
      <div className="input-wrap">
        {prefix && <span className="affix" aria-hidden="true">{prefix}</span>}
        {children}
        {suffix && <span className="affix" aria-hidden="true">{suffix}</span>}
      </div>
      {hint && <div className="hint-line">{hint}</div>}
    </div>
  );
}
