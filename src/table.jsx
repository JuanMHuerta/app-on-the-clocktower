import { createContext, useContext, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Swords, Check, Plus, ChevronDown, RotateCcw, RotateCw, Skull } from 'lucide-react';
import { roleName, roleType, ROLES } from './content.js';
import { Modal, RoleIcon } from './ui.jsx';
import { NightArrows, nightLinks } from './night-arrows.jsx';

import { statuses, StatusToken } from './seat-status.jsx';

export const PrivateGame = createContext(null);

// Six o'clock belongs to the storyteller. Fractional slots place the insert
// controls between seats on a slightly smaller concentric ring.
function position(angle, radius) {
  return {
    left: (50 - radius * Math.sin(angle)) + '%',
    top: (50 + radius * Math.cos(angle)) + '%',
  };
}

export function RotateTable({ change }) {
  function turn(delta) {
    change('Cambió el primer asiento', ({ seats }) => {
      if (seats.length < 2) return;
      if (delta > 0) seats.unshift(seats.pop());
      else seats.push(seats.shift());
    });
  }
  return <div className="turn-table">
    <button type="button" className="icon-button" aria-label="Girar a la izquierda" onClick={() => turn(-1)}><RotateCcw size={19} /></button>
    <strong>Girar jugadores</strong>
    <button type="button" className="icon-button" aria-label="Girar a la derecha" onClick={() => turn(1)}><RotateCw size={19} /></button>
  </div>;
}

// Pointer capture keeps a touch or mouse drag on the original button.
function seatBelow(event) {
  return document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-seat], [data-gap]');
}

// The same drop targets work for touch, pen and mouse.
export function useTableDrop(onDrop) {
  const drag = useRef(null);
  function finish(e) {
    const current = drag.current;
    if (!current || e.pointerId !== current.pointer) return;
    current.target?.classList.remove('drop-target');
    drag.current = null;
    if (e.type === 'pointerup' && current.moved) {
      const target = seatBelow(e);
      if (target) onDrop(current.item, target.dataset.seat ?? target.dataset.gap);
    }
  }
  return (item, click) => ({
    className: 'draggable',
    onPointerDown(e) {
      if (!e.isPrimary || e.button !== 0) return;
      drag.current = { item, pointer: e.pointerId, x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.moved = '';
    },
    onPointerMove(e) {
      const current = drag.current;
      if (!current || current.pointer !== e.pointerId || Math.hypot(current.x - e.clientX, current.y - e.clientY) < 8) return;
      current.moved = true;
      e.currentTarget.dataset.moved = 'yes';
      current.target?.classList.remove('drop-target');
      current.target = seatBelow(e);
      current.target?.classList.add('drop-target');
    },
    onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish,
    onClick(e) { if (!e.detail || !e.currentTarget.dataset.moved) click(item); },
  });
}

export function TableCircle({ seats, onPick, onMove, onInsert, dropZone, selected = [], actor, allowed, label, roles = false, numberSelection = false, children, marker, badges, links, arrowClass }) {
  const game = useContext(PrivateGame);
  const step = 2 * Math.PI / (seats.length + 1);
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
    const target = seatBelow(e);
    const seat = target?.dataset.seat === action.from ? undefined : target?.dataset.seat;
    const gap = target?.dataset.gap;
    if (!drag || drag.seat !== seat || drag.gap !== gap) setDrag({ from: action.from, seat, gap });
  };
  const endDrag = e => {
    const action = gesture.current;
    if (action?.id !== e.pointerId) return;
    setDrag(null);
    // Keep the flag until the synthetic click following pointerup has passed.
    gesture.current = { moved: action.moved };
    if (action.moved && e.type === 'pointerup') {
      const target = seatBelow(e);
      if (target?.dataset.gap) onInsert(action.from, target.dataset.gap);
      else if (target && action.from !== target.dataset.seat) onMove(action.from, target.dataset.seat);
    }
  };
  return <div className={`circle-wrap ${roles ? 'with-roles' : ''}`} role="group" aria-label={label || 'Mesa en sentido horario'}>
    <div className={`circle ${seats.length >= 11 ? "dense" : ""}`} style={{ '--places': seats.length + 1 }}>
      <div className="dial" aria-hidden="true" />
      {!!links?.length && <NightArrows seats={seats} links={links} className={arrowClass} />}
      <div className="dial-center">{children}</div>
      {onInsert && seats.length > 1 && (drag || selected[0]) && seats.map((seat, i) => {
        const angle = (i + .5) * step;
        return <button key={'gap-' + seat.id} type="button" data-gap={seat.id}
          className={'seat-gap' + (seats.length <= 8 ? ' spacious' : '') + (drag?.gap === seat.id ? ' drop-target' : '')}
          aria-label={'Insertar antes de ' + seat.name}
          style={{ '--gap-x': -Math.sin(angle), '--gap-y': Math.cos(angle) }}
          onClick={() => onInsert(selected[0], seat.id)}><Plus size={15} /></button>;
      })}
      {seats.map((seat, i) => {
        const angle = (i + 1) * step;
        const chosen = drag ? -1 : selected.indexOf(seat.id);
        const role = roles && seat.role;
        const dead = seat.alive === false;
        const pin = marker?.(seat);
        const effects = roles && game?.seats === seats ? statuses(game, seat) : [];
        const team = role && (seat.team || ROLES[role]?.team);
        const marks = badges?.(seat) ?? [];
        const awake = Array.isArray(actor) ? actor.includes(seat.id) : actor === seat.id;
        const description = [...(awake ? ['Despierta ahora'] : []), ...[...marks, ...effects].map(mark => mark.label)].join(', ');
        const Button = onPick ? 'button' : 'div';
        return <Button key={seat.id} aria-description={description || undefined}
          data-seat={onMove || dropZone ? seat.id : undefined}
          {...(onMove && { onPointerDown: startDrag, onPointerMove: duringDrag,
            onPointerUp: endDrag, onPointerCancel: endDrag, onLostPointerCapture: endDrag })}
          {...(onPick ? { type: 'button', onClick: e => {
            if (!e.detail || !gesture.current?.moved) onPick(seat);
          }, 'aria-pressed': chosen >= 0,
            'aria-label': seat.name, disabled: allowed && !allowed.includes(seat.id) } : {})}
          className={['place', drag?.from === seat.id && 'drag-source', drag?.seat === seat.id && 'drop-target',
            role && ROLES[role]?.type, team, dead && 'dead', chosen >= 0 && 'chosen',
            awake && 'awake', !onPick && allowed && !allowed.includes(seat.id) && 'unavailable'].filter(Boolean).join(' ')}
          style={position(angle, 39)}
          title={role ? seat.name + ' · ' + roleName(role) : seat.name}>
          <span className="token">
            {role && <RoleIcon role={role} />}
            <span className="seat-label">
              <strong className={seat.name.length > 8 ? 'long-name' : ''}>{seat.name}</strong>
              {role && <small>{roleName(role)}</small>}
            </span>
            {!role && !dead && <span className="seat-number" aria-hidden="true">{i + 1}</span>}
            {dead && <i className="death-mark"><Skull size={15}/></i>}
            {!!effects.length && <span className="status-orbit">
              {effects.slice(0, 3).map(item => <StatusToken key={item.kind + item.label} item={item} />)}
              {effects.length > 3 && <i className="status-token" title={effects.slice(3).map(item => item.label).join(' · ')}>+{effects.length - 3}</i>}
            </span>}
            {chosen >= 0 ? <b>{numberSelection || selected.length > 1 ? chosen + 1 : <Check size={11} />}</b> : pin && <b>{pin}</b>}
            {marks.map(({ kind, label, Icon }) => <i key={kind} className={'seat-mark ' + kind} title={label} aria-hidden="true"><Icon size={13} /></i>)}
          </span>
        </Button>;
      })}
    </div>
  </div>;
}

export { ghostLabel } from './seat-status.jsx';
const marks = [
  { kind: 'outgoing', label: 'Nominó', Icon: ArrowUpRight },
  { kind: 'incoming', label: 'Nominado', Icon: ArrowDownLeft },
  { kind: 'block', label: 'En el bloque', Icon: Swords },
];

export function MarkedTable({ voted, block, ...props }) {
  function badges(seat) {
    return [voted.some(e => e.from === seat.id) && marks[0], voted.some(e => e.to === seat.id) && marks[1],
      seat.id === block && marks[2]].filter(Boolean);
  }
  return <div className="day-map">
    <TableCircle {...props} badges={badges} />
    {!!voted.length && <div className="map-key">{marks.filter(m => m.kind !== 'block' || block).map(({ kind, label, Icon }) =>
      <span key={kind}><i className={'seat-mark ' + kind}><Icon size={13} /></i>{label}</span>)}</div>}
  </div>;
}

export function RecordedNightTable({ seats, actor, source = actor, input }) {
  if (!input.targets?.length) return null;
  return <TableCircle seats={seats} roles actor={actor} selected={input.targets}
    links={nightLinks(source, input.targets, input.redirect)} label="Objetivos registrados">
    <small>Elección registrada</small>
  </TableCircle>;
}

// Only the storyteller sees whether a character is in play. A false clue
// about a real character still carries its separate answer-status label.
export function RolePresence({ role, bagOption = false, bluff = false }) {
  const game = useContext(PrivateGame);
  if (!game || !ROLES[role] || (game.status !== 'setup' && game.phase !== 'night')) return null;
  const { setup } = game;
  const preparing = game.status === 'setup';
  const real = preparing ? setup.bag.includes(role) || (role === 'lil_monsta' && setup.littleMonster)
    : game.seats.some(seat => seat.role === role);
  const alibi = bluff || ['bluffs', 'snitchBluffs', 'summonerBluffs', 'lunaticBluffs'].some(key => setup[key]?.includes(role));
  if (bagOption && !real && !alibi) return null;
  return <small aria-hidden="true" className={'presence ' + (real ? 'real' : 'absent')}>
    {real ? 'En juego' : alibi ? 'Coartada' : 'Fuera de juego'}
  </small>;
}

export function RoleCard({ role, selected, bagOption, bluff, showType = true, showPresence = true, children, className = '', label, ...props }) {
  return <button type="button" className={`chip role-card ${ROLES[role]?.type ?? ''} ${className}`}
    aria-pressed={selected} {...props}>
    <RoleIcon role={role} size={18} />
    <span className="role-card-text">
      <strong>{label ?? roleName(role)}</strong>
      {showType && role && <small className="role-type">{roleType(role)}</small>}
      {showPresence && <RolePresence role={role} bagOption={bagOption} bluff={bluff} />}
      {children}
    </span>
    {selected && <Check size={15} className="role-check" aria-hidden="true" />}
  </button>;
}

export function MayorRedirectPicker({ seats, value, onChange }) {
  const [open, setOpen] = useState(false);
  const destination = seats.find(seat => seat.id === value);
  const title = 'Redirigir el ataque al Alcalde';
  const keepAttack = 'Mantener el ataque al Alcalde';
  const close = () => setOpen(false);

  function choose(id) {
    onChange(id);
    close();
  }

  function option(seat, props) {
    const dead = seat?.alive === false;
    return <RoleCard key={seat?.id} role={seat?.role} label={seat?.name ?? keepAttack}
      className={`redirect-seat${dead ? ' dead' : ''}`} showType={false} showPresence={false} {...props}>
      {seat && <small className="role-type">{roleName(seat.role)}{dead && ' · Muerto'}</small>}
    </RoleCard>;
  }

  return <div className="field mayor-redirect" role="group" aria-label={title}>
    <span className="field-label">{title}</span>
    <div className="redirect-trigger">
      {option(destination, { 'aria-haspopup': 'dialog', onClick: () => setOpen(true) })}
      <ChevronDown size={18} aria-hidden="true" />
    </div>
    {open && <Modal title={title} onClose={close}>
      <div className="redirect-options">
        {option(null, { selected: !destination, onClick: () => choose('') })}
        {seats.map(seat => option(seat, { selected: destination === seat, onClick: () => choose(seat.id) }))}
      </div>
    </Modal>}
  </div>;
}

export function RoleButtons({ roles, selected = [], disabled, onPick, showType = false, onDrop }) {
  const drag = useTableDrop(onDrop);
  const copies = new Map();
  return <div className="role-buttons">{roles.map(id => {
    const copy = copies.get(id) ?? 0;
    copies.set(id, copy + 1);
    return <RoleCard role={id} bagOption key={id + ':' + copy} selected={selected.includes(id)} showType={showType}
      disabled={disabled?.(id)} onClick={() => onPick(id)} {...(onDrop && drag(id, onPick))} />;
  })}</div>;
}

export function RoleSlots({ options, bluff = false, value, onChange, count = 1, label, allowClear = false,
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
        <RolePresence role={value[i]} bluff={bluff} />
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
        return ROLES[id] ? <RoleCard role={id} bluff={bluff} label={name(id)} key={String(id) + i} showType onClick={choose}>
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
    <RoleSlots bluff label="Coartadas del demonio" {...props} count={Math.min(3, props.options.length)} />
    {props.options.length < 3 && <p className="inline-note">Quedan {props.options.length} de 3 coartadas posibles en el guion. Acuerda el resto en la mesa.</p>}
  </>;
}
