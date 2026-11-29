import { useId, useMemo, useState } from 'react';

export interface ComboOption { value: string; sub?: string; key: string }

interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onPick?: (o: ComboOption) => void;
  options: ComboOption[];
  placeholder?: string;
}

/** Text input with a dropdown of past entries, filtered as you type. Works the same on iOS, Android and desktop. */
export function Combo({ id, label, value, onChange, onPick, options, placeholder }: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    const hits = q
      ? options.filter((o) => `${o.value} ${o.sub ?? ''}`.toLowerCase().includes(q) && !(o.value.toLowerCase() === q && !o.sub))
      : options;
    return hits.slice(0, 6);
  }, [options, value]);
  const show = open && matches.length > 0;

  const pick = (o: ComboOption) => {
    onChange(o.value);
    onPick?.(o);
    setOpen(false);
  };

  return (
    <div className="field combo">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
      <input
        id={id}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onFocus={(e) => {
          setOpen(true);
          setActive(0);
          const el = e.currentTarget;
          // Keep the dropdown clear of the on-screen keyboard and the bottom nav.
          setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % matches.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(matches[active]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      </div>
      {show && (
        <ul className="combo-list" id={listId} role="listbox">
          {matches.map((o, i) => (
            <li
              key={o.key}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'on' : ''}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
              onMouseEnter={() => setActive(i)}
            >
              <span>{o.value}</span>
              {o.sub && <span className="muted small">{o.sub}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
