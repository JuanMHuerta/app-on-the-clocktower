import { useState } from 'react';
import { EyeOff, LockKeyhole } from 'lucide-react';
import { roleName } from './content.js';
import { TableCircle } from './table.jsx';
import { Button, Ornament } from './ui.jsx';

export function Reveal({ payload, onClose, onReturn }) {
  const [selected, select] = useState(null);
  const [choices, setChoices] = useState([]);
  const options = payload.options?.map(({ name, eligible }, i) => ({ name, eligible, id: String(i) }));
  const spy = payload.spy?.map((seat, i) => ({ ...seat, id: String(i) }));
  const plain = Boolean(options || payload.plain);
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
      </> : <>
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
