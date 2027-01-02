import { useState } from 'react';
import { EyeOff, LockKeyhole } from 'lucide-react';
import { ROLES, roleName, roleType } from './content.js';
import { TableCircle } from './table.jsx';
import { Button, Ornament, RoleIcon } from './ui.jsx';

export function Reveal({ payload, onClose, onReturn }) {
  const [selected, select] = useState(null);
  const [choices, setChoices] = useState([]);
  const options = payload.options?.map(({ name, eligible }, i) => ({ name, eligible, id: String(i) }));
  const spy = payload.spy?.map((seat, i) => ({ ...seat, id: String(i) }));
  const plain = Boolean(options || payload.plain);
  const roles = payload.roles?.filter(id => ROLES[id]) ?? [];
  const single = roles.length === 1 && payload.title === roleName(roles[0]);
  function pick(seat) {
    setChoices(current => current.includes(seat.id) ? current.filter(id => id !== seat.id) :
      [...current.slice(0, payload.targetCount - 1), seat.id]);
  }
  const complete = options && choices.length === payload.targetCount;
  return <main className={`reveal ${spy || options ? 'spy-reveal' : ''}`} aria-label="Pantalla para mostrar">
    <div className="reveal-card">
      {options ? <TableCircle seats={options} selected={choices} numberSelection onPick={pick} allowed={options.filter(p => p.eligible).map(p => p.id)}>
        <strong>{payload.title}</strong>
        <small>{choices.length}/{payload.targetCount}</small>
      </TableCircle> : spy ? <>
        <TableCircle seats={spy} roles selected={selected ? [selected.id] : []} onPick={seat =>
          select(selected?.id === seat.id ? null : seat)}>
          <strong>{selected?.name ?? 'Grimorio'}</strong>
          <small>{selected ? roleName(selected.role) : 'Espía'}</small>
        </TableCircle>
        <p>{selected ? `${selected.name} · ${roleName(selected.role)} · ${selected.effects}` : 'Toca un asiento para ver sus efectos.'}</p>
      </> : roles.length > 0 ? <section className="role-reveal">
        {single ? <div className={ROLES[roles[0]].type}>
          <RoleIcon role={roles[0]} />
          <h1>{payload.title}</h1>
          <ul>{payload.lines?.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </div> : <>
          <h1>{payload.title}</h1>
          <ul className="reveal-roles">{roles.map((id, i) =>
            <li className={ROLES[id].type} key={i}>
              <RoleIcon role={id} />
              <strong>{roleName(id)}</strong><small>{roleType(id)}</small>
            </li>)}</ul>
        </>}
      </section> : <>
        {!plain && <Ornament />}
        {payload.title && <h1>{payload.title}</h1>}
        {!!payload.lines?.length && <ul>{payload.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}
      </>}
    </div>
    <div className="actions reveal-controls">
      <Button icon={plain ? undefined : EyeOff} onClick={onClose}>Ocultar</Button>
      <Button icon={plain ? undefined : LockKeyhole} variant="primary"
        onClick={() => onReturn(complete ? choices.map(Number) : null)}>Volver al narrador</Button>
    </div>
  </main>;
}
