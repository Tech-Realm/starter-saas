// Small shared pieces: session context, data loading hook, form fields, states.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { lenToCm, lenUnit, lenValue } from './units.js';

export const Session = createContext(null);
export const useSession = () => useContext(Session);

// Load data for a page: { data, error, loading, reload, setData }.
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const alive = useRef(true);
  const run = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    loader().then(
      (data) => alive.current && setState({ data, error: null, loading: false }),
      (error) => alive.current && setState({ data: null, error, loading: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { alive.current = true; run(); return () => { alive.current = false; }; }, [run]);
  const setData = (data) => setState({ data, error: null, loading: false });
  return { ...state, reload: run, setData };
}

export function Loading({ label = 'Loading' }) {
  return <div className="loading" role="status"><span className="spinner" aria-hidden="true" />{label}…</div>;
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="note error" role="alert">
      <div className="spread">
        <span>{error.message || String(error)}</span>
        {onRetry && <button type="button" className="btn small quiet" onClick={onRetry}>Try again</button>}
      </div>
    </div>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <TapeMark />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function TapeMark() {
  return (
    <svg width="64" height="28" viewBox="0 0 64 28" aria-hidden="true">
      <rect x="1" y="6" width="62" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="1.2" />
      {Array.from({ length: 11 }, (_, i) => (
        <path key={i} d={`M${7 + i * 5} 22v${i % 5 === 0 ? -9 : -5}`} stroke="currentColor" strokeWidth="1.2" />
      ))}
    </svg>
  );
}

export function PageHead({ eyebrow, title, children, action }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {action}
    </header>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children(id, hint || error ? `${id}-hint` : undefined)}
      {(error || hint) && <span id={`${id}-hint`} className="hint">{error || hint}</span>}
    </div>
  );
}

export function TextField({ label, hint, className, ...props }) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(id, describedBy) => <input id={id} aria-describedby={describedBy} className="input" {...props} />}
    </Field>
  );
}

export function SelectField({ label, hint, className, options, ...props }) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(id, describedBy) => (
        <select id={id} aria-describedby={describedBy} className="input" {...props}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      )}
    </Field>
  );
}

// A number input that shows cm or inches but reports centimetres (or null when empty).
export function LengthField({ label, hint, cm, units, onChange, tag, required, className }) {
  const [text, setText] = useState(lenValue(cm, units));
  const last = useRef(cm);
  useEffect(() => {
    if (cm !== last.current) { setText(lenValue(cm, units)); last.current = cm; }
  }, [cm, units]);
  useEffect(() => { setText(lenValue(last.current, units)); }, [units]);
  const update = (value) => {
    setText(value);
    const number = parseFloat(value.replace(',', '.'));
    const next = value.trim() === '' || Number.isNaN(number) ? null : Math.round(lenToCm(number, units) * 10) / 10;
    last.current = next;
    onChange(next);
  };
  return (
    <Field label={<>{label} {tag}</>} hint={hint} className={className}>
      {(id, describedBy) => (
        <div className="with-unit">
          <input id={id} aria-describedby={describedBy} className="input" inputMode="decimal" autoComplete="off"
            required={required} value={text} onChange={(e) => update(e.target.value)} />
          <span className="unit">{lenUnit(units)}</span>
        </div>
      )}
    </Field>
  );
}

export function Segmented({ legend, name, value, onChange, options }) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="seg">
        {options.map(([key, text]) => (
          <label key={key}>
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ProGate({ title, children }) {
  return (
    <div className="card stitched empty">
      <span className="tag pro">Pro</span>
      <h2>{title}</h2>
      <p>{children}</p>
      <a className="btn primary" href="#/app/billing">See plans</a>
    </div>
  );
}

export function Brand({ to = '/' }) {
  return (
    <a className="brand" href={`#${to}`}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="6" fill="currentColor" />
        <path d="M6 21h20M9 21v-6M13 21v-3M17 21v-6M21 21v-3M25 21v-6" stroke="#f4efe4" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M17 6l3.4 4.6h-6.8z" fill="#9db0ff" />
      </svg>
      Tapewise
    </a>
  );
}

export const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const RANGE_LABEL = { mens: "Men's sizing", womens: "Women's sizing", unisex: 'Unisex', custom: 'Your chart' };
export const FIT_OPTIONS = [['slim', 'Slim'], ['regular', 'Regular'], ['relaxed', 'Relaxed']];
