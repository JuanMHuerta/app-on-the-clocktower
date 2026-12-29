import { createContext, useContext, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw, RotateCw, Skull } from 'lucide-react';
import { roleName, roleType, ROLES } from './content.js';
import { RoleIcon } from './ui.jsx';
import { NightArrows, nightLinks } from './night-arrows.jsx';

// Keep enough room between adjacent touch targets even on a 320px phone.
// Walk clockwise from the top, widening the ends of the oval for larger groups.
function positions(count) {
  if (count < 5) return Array.from({ length: count }, (_, i) => {
    const angle = Math.PI * 2 * i / count;
    return [50 + 36 * Math.sin(angle), 50 - 40 * Math.cos(angle)];
  });
  const top = count > 10 ? 3 : 1;
  const bottom = count % 2 ? 2 : top;
  const side = (count - top - bottom) / 2;
  const end = n => n === 1 ? [[50, 10]] : n === 2 ? [[66, 91.5], [34, 91.5]] :
    [[24, 8.5], [50, 7.5], [76, 8.5]];
  const flank = Array.from({ length: side }, (_, i) => {
    const span = top === 1 ? 76 : 70;
    const dy = ((i + .5) / side - .5) * span;
    return [50 + 37 * Math.sqrt(1 - (dy / (top === 1 ? 40 : 63)) ** 2), 50 + dy];
  });
  const lower = bottom === 2 ? end(2) : end(bottom).reverse().map(([x, y]) => [x, 100 - y]);
  return [...end(top), ...flank, ...lower, ...flank.slice().reverse().map(([x, y]) => [100 - x, y])];
}

export const Rotation = createContext(0);

export function RotateTable({ change }) {
  function turn(delta) {
    change('Giró la vista de la mesa', game => {
      const count = game.seats.length;
      if (count) game.rotation = ((game.rotation ?? 0) + delta + count) % count;
    });
  }
  return <div className="turn-table">
    <button type="button" className="icon-button" aria-label="Girar a la izquierda" onClick={() => turn(-1)}><RotateCcw size={19} /></button>
    <strong>Girar mesa</strong>
    <button type="button" className="icon-button" aria-label="Girar a la derecha" onClick={() => turn(1)}><RotateCw size={19} /></button>
  </div>;
}

// Pointer capture keeps a touch or mouse drag on the original button.
function seatBelow(event) {
  const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-seat]');
  return el?.parentElement === event.currentTarget.parentElement ? el?.dataset.seat : null;
}

export function TableCircle({ seats, onPick, onMove, selected = [], actor, allowed, label, roles = false, numberSelection = false, children, marker, badges, links, arrowClass }) {
  const offset = useContext(Rotation);
  const gesture = useRef(null);
  const [drag, setDrag] = useState(null);
  const startDrag = e => {
    if (!e.isPrimary || e.button !== 0) return;
    gesture.current = { id: e.pointerId, from: e.currentTarget.dataset.seat, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const duringDrag = e => {
    const action = gesture.current;
    if (action?.id !== e.pointerId) return;
    if (!action.moved && Math.hypot(e.clientX - action.x, e.clientY - action.y) < 8) return;
    action.moved = true;
    const to = seatBelow(e);
    if (!drag || to !== drag.to) setDrag({ from: action.from, to });
  };
  const endDrag = e => {
    const action = gesture.current;
    if (action?.id !== e.pointerId) return;
    setDrag(null);
    // Keep the flag until the synthetic click following pointerup has passed.
    gesture.current = { moved: action.moved };
    if (action.moved && e.type === 'pointerup') {
      const to = seatBelow(e);
      if (to && action.from !== to) onMove(action.from, to);
    }
  };
  const coords = positions(seats.length);
  const rows = seats.length < 5 ? 3 : seats.length > 10 ?
    Math.ceil((seats.length - 6) / 2) + 2 : Math.ceil((seats.length - 2) / 2) + 2;
  const tileHeight = roles ? 72 : 55;
  return <div className={`circle-wrap ${roles ? 'with-roles' : ''}`} role="group" aria-label={label || 'Mesa en sentido horario'}>
    <div className={`circle ${seats.length >= 11 ? "dense" : ""}`} style={{ '--min-size': `${Math.max(282, rows * tileHeight + (roles ? 22 : 10))}px` }}>
      <div className="dial" aria-hidden="true" />
      {!!links?.length && <NightArrows seats={seats} links={links} offset={offset} className={arrowClass} />}
      <div className="dial-center">{children}</div>
      {seats.map((seat, i) => {
        const [x, y] = coords[(i + offset) % seats.length];
        const chosen = selected.indexOf(seat.id);
        const role = roles && seat.role;
        const dead = seat.alive === false;
        const pin = marker?.(seat);
        const marks = badges?.(seat) ?? [];
        const awake = actor === seat.id;
        const description = [...(awake ? ['Despierta ahora'] : []), ...marks.map(mark => mark.label)].join(', ');
        const Button = onPick ? 'button' : 'div';
        return <Button key={seat.id} aria-description={description || undefined}
          {...(onMove && { 'data-seat': seat.id, onPointerDown: startDrag, onPointerMove: duringDrag,
            onPointerUp: endDrag, onPointerCancel: endDrag, onLostPointerCapture: endDrag })}
          {...(onPick ? { type: 'button', onClick: e => {
            if (!e.detail || !gesture.current?.moved) onPick(seat);
          }, 'aria-pressed': chosen >= 0,
            'aria-label': seat.name, disabled: allowed && !allowed.includes(seat.id) } : {})}
          className={['place', drag?.from === seat.id && 'drag-source', drag?.to === seat.id && 'drop-target',
            role && ROLES[role]?.type, dead && 'dead', chosen >= 0 && 'chosen',
            awake && 'awake', !onPick && allowed && !allowed.includes(seat.id) && 'unavailable'].filter(Boolean).join(' ')}
          style={{ left: x + '%', top: y + '%' }}>
          <span className="token">
            {dead ? <Skull size={17} /> : role ? <RoleIcon role={role} size={18} /> : i + 1}
            {chosen >= 0 ? <b>{numberSelection || selected.length > 1 ? chosen + 1 : <Check size={11} />}</b> : pin && <b>{pin}</b>}
            {marks.map(({ kind, label, Icon }) => <i key={kind} className={'seat-mark ' + kind} title={label} aria-hidden="true"><Icon size={13} /></i>)}
          </span>
          <strong>{seat.name}</strong>
          {roles && <small>{role ? roleName(role) : '—'}</small>}
        </Button>;
      })}
    </div>
  </div>;
}

export function RecordedNightTable({ seats, actor, source = actor, input }) {
  if (!input.targets?.length) return null;
  return <TableCircle seats={seats} actor={actor} selected={input.targets}
    links={nightLinks(source, input.targets, input.redirect)} label="Objetivos registrados">
    <small>Elección registrada</small>
  </TableCircle>;
}

export function RoleCard({ role, selected, showType = true, children, className = '', label, ...props }) {
  return <button type="button" className={`chip role-card ${ROLES[role]?.type ?? ''} ${className}`}
    aria-pressed={selected} {...props}>
    <RoleIcon role={role} size={18} />
    <span className="role-card-text">
      <strong>{label ?? roleName(role)}</strong>
      {showType && role && <small className="role-type">{roleType(role)}</small>}
      {children}
    </span>
    {selected && <Check size={15} className="role-check" aria-hidden="true" />}
  </button>;
}

export function RoleButtons({ roles, selected = [], disabled, onPick, showType = false }) {
  return <div className="role-buttons">{roles.map((id, i) =>
    <RoleCard role={id} key={id + i} selected={selected.includes(id)} showType={showType}
      disabled={disabled?.(id)} onClick={() => onPick(id)} />)}</div>;
}

export function RoleSlots({ options, value, onChange, count = 1, label, allowClear = false,
  describe, name = roleName, placeholder = 'Elegir personaje', choicesForSlot, slotLabels, slotDisabled, compact = false, placeholderForSlot }) {
  const [slot, setSlot] = useState(null);
  const choices = slot === null ? [] : choicesForSlot ? choicesForSlot(slot) : options.filter(id => !value.includes(id));
  const hasValue = id => id !== undefined && id !== null && id !== '';
  return <div className="bluffs" role="group" aria-label={label}>
    <div className={`bluff-slots ${count === 1 ? 'single-slot' : ''} ${compact ? 'compact-slot' : ''}`}>{Array.from({ length: count }, (_, i) =>
      <button type="button" className={ROLES[value[i]]?.type} key={i} aria-expanded={slot === i}
        aria-label={slotLabels?.[i]} disabled={slotDisabled?.(i) || (!choicesForSlot && !options.some(id => !value.includes(id)) && !allowClear)} onClick={() => setSlot(slot === i ? null : i)}>
        {slotLabels?.[i] && <small className="slot-label">{slotLabels[i]}</small>}
        <RoleIcon role={value[i]} size={18} /><span>{hasValue(value[i]) ? name(value[i]) : allowClear ? 'Sin asignar' : placeholderForSlot?.(i) ?? placeholder}</span>
        {hasValue(value[i]) && ROLES[value[i]] && <small className="role-type">{roleType(value[i])}</small>}
        <ChevronDown size={15} />
      </button>)}</div>
    {slot !== null && <>
      <div className="role-buttons">{choices.map((id, i) => {
        const choose = () => {
          const next = [...value];
          next[slot] = id;
          onChange(next);
          setSlot(null);
        };
        return ROLES[id] ? <RoleCard role={id} label={name(id)} key={String(id) + i} showType onClick={choose}>
          {describe?.(id, slot) && <small className="choice-explanation">{describe(id, slot)}</small>}
        </RoleCard> : <button type="button" className="chip role-card" key={String(id) + i} onClick={choose}>
          <span className="role-card-text"><strong>{name(id)}</strong>
            {describe?.(id, slot) && <small className="choice-explanation">{describe(id, slot)}</small>}</span>
        </button>;
      })}</div>
      {allowClear && value[slot] && <button type="button" className="chip clear-role" onClick={() => {
        onChange([]);
        setSlot(null);
      }}>Quitar personaje</button>}
    </>}
  </div>;
}

export function RolePicker({ label, roles, value, onChange }) {
  return <div className="field">
    <span className="field-label">{label}</span>
    <RoleSlots label={label} options={roles} value={[value]} onChange={([role]) => onChange(role ?? '')} allowClear />
  </div>;
}

export function Bluffs(props) {
  return <>
    <RoleSlots label="Coartadas del demonio" {...props} count={Math.min(3, props.options.length)} />
    {props.options.length < 3 && <p className="inline-note">Quedan {props.options.length} de 3 coartadas posibles en el guion. Acuerda el resto en la mesa.</p>}
  </>;
}
