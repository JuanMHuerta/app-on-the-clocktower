import { cloneElement, createContext, useContext, useEffect, useId, useRef } from 'react';
import { LockKeyhole, TriangleAlert, X, EyeOff, Moon } from 'lucide-react';
import { ROLES } from './content.js';
import { icons } from './character-icons.js';

export function RoleIcon({ role, size = 20 }) {
  const Icon = icons[role] ?? Moon;
  return <span className={`role-icon ${ROLES[role]?.type ?? ''}`} aria-hidden="true"><Icon size={size} /></span>;
}

export function Brand() {
  return <div className="brand">
    <svg className="brand-mark" viewBox="0 0 52 52" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="26" cy="26" r="20" strokeWidth="1.4" />
      <circle cx="26" cy="26" r="17" strokeWidth=".7" />
      {Array.from({length: 12}, (_, n) => <g key={n} transform={`rotate(${n * 30} 26 26)`}>
        <path d="M26 10v4" strokeWidth="1.5" />
        {n % 3 === 0 && <path d="M26 1l2.4 5L26 9l-2.4-3z" fill="currentColor" />}
      </g>)}
      <path d="M18 18l8 8 10-13" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="26" cy="26" r="2.2" fill="currentColor" />
      <path d="M26 30v8m-4-4h8" strokeWidth=".8" />
    </svg>
    <strong>App on the Clocktower</strong>
  </div>;
}

export function Ornament() {
  return <svg className="ornament" viewBox="0 0 248 42" fill="currentColor" aria-hidden="true">
    <path d="M132 4a17 17 0 1 0 8 26A15.5 15.5 0 0 1 132 4Z" />
    <path d="M136 7q1 8 7 8-6 1-7 8-1-7-7-8 6 0 7-8M145 3l.9 3 3 1-3 1-.9 3-1-3-3-1 3-1z" />
    {[false,true].map(flip => <g key={String(flip)} transform={flip ? 'translate(248 0) scale(-1 1)' : ''}>
      <path d="M0 22l77-1v2zM77 22l4-2 4 2-4 2zM94 15q.7 6.5 6 7-5.3.5-6 7-.7-6.5-6-7 5.3-.5 6-7" />
    </g>)}
  </svg>;
}

export function Button({ children, icon: Icon, variant = 'secondary', ...props }) {
  return <button className={`button ${variant}`} type="button" {...props}>
    {Icon && <Icon size={17} aria-hidden="true" />}{children}
  </button>;
}

export function Badge({ children, tone = '' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Field({ label, children, hint }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>
    {cloneElement(children, { id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
    {hint && <small id={`${id}-hint`}>{hint}</small>}
  </div>;
}

export function SeatSelect({ value, onChange, seats, blank = 'Elige una persona', ...props }) {
  return <select value={value ?? ''} onChange={e => onChange(e.target.value)} {...props}>
    <option value="">{blank}</option>
    {seats.map(seat => <option key={seat.id} value={seat.id}>{seat.name}{seat.alive === false ? ' †' : ''}</option>)}
  </select>;
}

export function Warnings({ items }) {
  if (!items.length) return null;
  return <div className="notice warning" role="status"><TriangleAlert size={18} aria-hidden="true" />
    <div>{items.map(item => <div key={item}>{item}</div>)}</div></div>;
}

export const HidePrivate = createContext(null);
export const SaveError = createContext('');

export function Modal({ title, children, onClose }) {
  const ref = useRef(null);
  const titleId = useId();
  const error = useContext(SaveError);
  const hide = useContext(HidePrivate);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={e => { e.preventDefault(); onClose?.(); }} className="modal">
    <div className="modal-top">
      <h2 id={titleId}>{title}</h2>
      {onClose && <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>}
      {hide && <button className="icon-button mask" onClick={hide} aria-label="Ocultar grimorio"><EyeOff size={19} /></button>}
    </div>
    {error && <div className="notice warning" role="alert">{error}</div>}
    {children}
  </dialog>;
}

export function Gate({ onClose, onOpen }) {
  return <Modal title="Abrir vista privada" onClose={onClose}>
    <p>Comprueba que solo tú puedas ver la pantalla.</p>
    <div className="actions"><Button onClick={onClose}>Cancelar</Button>
      <Button onClick={onOpen} variant="primary" icon={LockKeyhole}>Abrir grimorio</Button></div>
  </Modal>;
}
