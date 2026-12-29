import { useState } from 'react';
import { Eye, LockKeyhole, Shield, Moon, ChevronRight } from 'lucide-react';
import { TravellerPanel } from './traveller-view.jsx';
import { gameCharacters, isTraveller } from './scripts.js';
import { rolesFor, ROLES, roleName, TEAMS } from './content.js';
import { ghostLabel, MarkedTable } from './day-view.jsx';
import { Badge, Button, Field, Modal, RoleIcon, SeatSelect, Warnings } from './ui.jsx';
import { editSeat, nameOf } from './model.js';
import { effectLabels, executions, scenes, voteStanding } from './rules.js';

import { RolePicker, RotateTable, TableCircle } from './table.jsx';

export function PublicTable({ table, onPrivate, setup }) {
  const [person, focus] = useState(null);
  return <section className="page-block public-table" aria-label="Vista pública">
    <div className="page-title"><div><Badge tone="green"><Shield size={13} /> VISTA PÚBLICA</Badge>
      <h1>{setup ? 'Preparación' : table.phase}</h1></div>
      <Button icon={LockKeyhole} onClick={onPrivate}>Vista privada</Button></div>
    <div className="panel public-circle">
      <TableCircle seats={table.seats} selected={person ? [person.id] : []}
        onPick={seat => focus(person?.id === seat.id ? null : seat)}>
        <Moon size={22} /><strong>{person?.name ?? table.seats.filter(p => p.alive).length}</strong>
        <small>{person?.role ? roleName(person.role) : person ? person.alive ? 'Vivo' : 'Muerto' : 'En pie'}</small>
      </TableCircle>
    </div>
  </section>;
}

export function Grimoire({ game, change, onReveal, reveal }) {
  const [editing, setEditing] = useState(null);
  const selected = game.seats.find(seat => seat.id === editing);
  const reminders = seat => [
    seat.believed && seat.believed !== seat.role && `Cree ser ${roleName(seat.believed)}`,
    seat.role && ROLES[seat.role].team !== seat.team && `Alineación · ${TEAMS[seat.team] ?? 'desconocida'}`,
    !seat.alive && `Voto fantasma · ${ghostLabel[seat.ghost] ?? 'Sin confirmar'}`,
    ...effectLabels(game, seat), ...seat.reminders, seat.notes,
  ].filter(Boolean);
  const voted = scenes(game).filter(entry => entry.type === 'nomination');
  const block = !executions(game).length && voteStanding(game).nominee;
  const marked = game.seats.filter(seat => reminders(seat).length);
  return <section className="page-block">
    <div className="page-title"><h1>Grimorio</h1>
      {game.status === 'active' && <Button icon={Eye} onClick={onReveal}>Mostrar información</Button>}</div>
    <div className="panel flow-table grimoire">
      <MarkedTable voted={voted} block={block} seats={game.seats} roles onPick={p => setEditing(p.id)} marker={p => reminders(p).length ? '!' : ''}>
        <strong>{game.seats.filter(p => p.alive).length}/{game.seats.length}</strong><small>Vivos</small>
      </MarkedTable>
      <div className="flow-info">
        {game.status === 'active' && <RotateTable change={change} />}
        <h2>Recordatorios</h2>
        {!marked.length && <p>Toca un asiento para editarlo o agregar una nota.</p>}
        {marked.map(seat => <button className="reminder-line" key={seat.id} onClick={() => setEditing(seat.id)}>
          <strong>{seat.name}</strong><span>{reminders(seat).join(' · ')}</span>
        </button>)}
      </div>
    </div>
    <details className="panel content-panel day-roster">
      <summary>Lista de asientos · {game.seats.length}</summary>
      <div className="seat-directory">{game.seats.map((seat, index) => <button type="button"
        key={seat.id} onClick={() => setEditing(seat.id)} aria-label={'Editar asiento de ' + seat.name}>
        <RoleIcon role={seat.role} size={21} />
        <span><strong>{index + 1} · {seat.name}</strong>
          <span>{roleName(seat.role)} · {TEAMS[seat.team] ?? '—'}</span>
          <small>{seat.feignsDeath ? 'Aparenta estar muerto' : seat.alive ? 'Vivo' : 'Muerto'}</small>
        </span>
        <ChevronRight size={16}/>
      </button>)}</div>
    </details>
    {game.status === 'active' && <TravellerPanel game={game} change={change} reveal={reveal} />}
    {selected && <SeatEditor key={selected.id} seat={selected} game={game} onClose={() => setEditing(null)} change={change} />}
  </section>;
}

const effectTitle = id => ({
  retained: 'Habilidad retenida', double: 'Doble acción', sober: 'Sobriedad', madness: 'Locura',
})[id] ?? roleName(id);

function SeatEditor({ seat, game, onClose, change }) {
  const [value, setValue] = useState({
    role: seat.role, believed: seat.believed, alive: seat.alive, ghost: seat.ghost ?? 'unknown', team: seat.team,
    drunk: seat.drunk, poisoned: seat.poisoned, protected: seat.protected, used: seat.used,
    notes: seat.notes, redHerring: seat.redHerring, reminders: seat.reminders.join('\n'),
    link: seat.link || '', gained: seat.gained || '', gainedUsed: !!seat.gainedUsed,
    feignsDeath: !!seat.feignsDeath, charged: !!seat.charged,
  });
  const [remove, setRemove] = useState([]);
  const applied = game.effects.map((effect, index) => ({ ...effect, index })).filter(e => e.target === seat.id);
  const linked = { grandmother: 'Nieto', evil_twin: 'Gemelo', lleech: 'Huésped',
    bounty_hunter: 'Aldeano malvado', lycanthrope: 'Falso positivo', puzzlemaster: 'Persona ebria' };
  const field = (key, value) => setValue(current => ({ ...current, [key]: value }));
  const warnings = [
    value.role && game.seats.some(other => other.id !== seat.id && other.alive && other.role === value.role) && 'Hay otro asiento vivo con ese personaje.',
    ROLES[value.role]?.team && value.team && value.team !== ROLES[value.role].team && 'La alineación difiere de la inicial del personaje.',
    value.role === 'drunk' && ROLES[value.believed]?.type !== 'townsfolk' && 'El Borrachín suele creer que es un Aldeano.',
    value.role === 'fortune_teller' && (!value.redHerring || game.seats.find(p => p.id === value.redHerring)?.team !== 'good') && 'El señuelo debe tener alineación buena.',
    value.alive !== seat.alive && 'Cambiar la vida modifica el estado actual del asiento.',
  ].filter(Boolean);
  return <Modal title={seat.name} onClose={onClose}>
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      const fields = { ...value, role: value.role || null, believed: value.believed || null, ghost: value.alive ? null : value.ghost, redHerring: value.redHerring || null,
        reminders: value.reminders.split('\n').map(line => line.trim()).filter(Boolean) };
      if (await change(`Editó el asiento de ${seat.name}`, game => {
        game.effects = game.effects.filter((_, index) => !remove.includes(index));
        editSeat(game, seat.id, fields);
      })) onClose();
    }}>
      <p>{seat.alive ? 'Vivo' : 'Muerto'} · {TEAMS[seat.team] ?? 'Alineación desconocida'}</p>
      <div className="form-grid">
        <RolePicker label="Personaje real" value={value.role} roles={isTraveller(seat) ? gameCharacters(game).filter(id => ROLES[id].type === 'traveller') : rolesFor(game)} onChange={role => setValue(current => ({
          ...current, role, believed: role, team: ROLES[role]?.team ?? (isTraveller(seat) ? seat.team : null), used: false, redHerring: null,
          link: '', gained: '', gainedUsed: false, feignsDeath: false, charged: false,
        }))} />
        <RolePicker label="Personaje percibido" value={value.believed} roles={gameCharacters(game).filter(id => ROLES[id].team || ROLES[id].type === 'traveller')} onChange={next => field('believed', next)} />
        <Field label="Alineación"><select value={value.team ?? ''} onChange={e => field('team', e.target.value || null)}>
          <option value="">Desconocida</option><option value="good">Bien</option><option value="evil">Mal</option></select></Field>
        <Field label="Vida"><select value={value.alive ? 'alive' : value.feignsDeath ? 'simulated' : 'dead'} onChange={e => setValue(current => ({
          ...current, alive: e.target.value === 'alive', feignsDeath: e.target.value === 'simulated',
          ghost: e.target.value !== 'alive' && seat.alive ? 'available' : current.ghost,
          ...(e.target.value === 'alive' && !seat.alive ? { used: false, gained: '', gainedUsed: false, charged: false } : {}),
        }))}>
          <option value="alive">Vivo</option>
          {value.role === 'zombuul' && <option value="simulated">Muerto en apariencia</option>}
          <option value="dead">Muerto</option></select></Field>
        {linked[value.role] && <Field label={linked[value.role]}><SeatSelect seats={game.seats} value={value.link}
          blank="Sin vínculo" onChange={id => field('link', id)} /></Field>}
        {value.role === 'fortune_teller' && <Field label="Señuelo"><SeatSelect seats={game.seats} value={value.redHerring} onChange={id => field('redHerring', id)} /></Field>}
      </div>
      {!value.alive && <div className="form-stack">
        <h3>Voto fantasma</h3>
        <div className="chips" role="group" aria-label="Voto fantasma">{Object.entries(ghostLabel).map(([key, label]) =>
          <button key={key} type="button" className="chip" aria-pressed={value.ghost === key}
            onClick={() => field('ghost', key)}>{label}</button>)}</div>
      </div>}
      <div className="checks">{Object.entries({ drunk: 'Ebriedad manual', poisoned: 'Veneno manual', protected: 'Protección manual', used: 'Habilidad gastada' }).map(([key, label]) =>
        <label className="check-line" key={key}><input type="checkbox" checked={value[key]} onChange={e => field(key, e.target.checked)} /> {label}</label>)}</div>
      <details className="drawer">
        <summary>Habilidades y efectos</summary>
        <RolePicker label="Habilidad adquirida" roles={rolesFor(game).filter(id => id !== value.role)} value={value.gained}
          onChange={gained => setValue(current => ({ ...current, gained, gainedUsed: false }))} />
        {value.gained && <label className="check-line"><input type="checkbox" checked={value.gainedUsed}
          onChange={e => field('gainedUsed', e.target.checked)} /> Habilidad adquirida gastada</label>}
        {(value.role === 'po' || value.role === 'lunatic' && value.believed === 'po') &&
          <label className="check-line"><input type="checkbox" checked={value.charged} onChange={e => field('charged', e.target.checked)} /> Po cargado</label>}
        {!!applied.length && <p>Marca los efectos que quieras retirar al guardar.</p>}
        {applied.map(({ source, kind, ability, index }) =>
          <label className="check-line" key={index}>
            <input type="checkbox" checked={remove.includes(index)} onChange={e =>
              setRemove(e.target.checked ? [...remove, index] : remove.filter(id => id !== index))} />
            Quitar · {effectTitle(ability || kind)} · {nameOf(game, source)}
          </label>)}
      </details>
      <Field label="Recordatorios" hint="Uno por línea"><textarea maxLength={500} value={value.reminders} onChange={e => field('reminders', e.target.value)} /></Field>
      <Field label="Notas privadas"><textarea maxLength={1000} value={value.notes} onChange={e => field('notes', e.target.value)} /></Field>
      <Warnings items={warnings} />
      <div className="actions"><Button onClick={onClose}>Cancelar</Button><Button variant="primary" type="submit">
        {warnings.length ? 'Guardar con avisos' : 'Guardar asiento'}</Button></div>
    </form>
  </Modal>;
}

export function RevealComposer({ game, onClose, show }) {
  const [mode, setMode] = useState('prompt');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState([]);
  const [number, setNumber] = useState('');
  const [binary, setBinary] = useState('Sí');
  const payload = {
    prompt: { title: text.trim() },
    players: { title: text.trim() || 'Personas', lines: selected.map(id => game.seats.find(seat => seat.id === id).name) },
    roles: { title: text.trim() || 'Personajes', lines: selected.map(roleName) },
    number: { title: number },
    binary: { title: binary },
  }[mode];
  return <Modal title="Mostrar a un jugador" onClose={onClose}>
    <Field label="Información"><select value={mode} onChange={e => { setMode(e.target.value); setSelected([]); setText(''); }}>
      <option value="prompt">Mensaje</option><option value="players">Personas</option><option value="roles">Personajes</option>
      <option value="number">Número</option><option value="binary">Sí o no</option></select></Field>
    {['prompt', 'players', 'roles'].includes(mode) && <Field label={mode === 'prompt' ? 'Mensaje' : 'Encabezado opcional'}>
      <input value={text} maxLength={140} onChange={e => setText(e.target.value)} /></Field>}
    {mode === 'number' && <Field label="Número"><input type="number" value={number} onChange={e => setNumber(e.target.value)} /></Field>}
    {mode === 'binary' && <Field label="Respuesta"><select value={binary} onChange={e => setBinary(e.target.value)}><option>Sí</option><option>No</option></select></Field>}
    {['players', 'roles'].includes(mode) && <div className="chips picker">
      {(mode === 'roles' ? gameCharacters(game).map(id => ({ id, name: roleName(id) })) : game.seats).map(value =>
        <button className="chip" type="button" key={value.id} aria-pressed={selected.includes(value.id)} onClick={() => {
          setSelected(current => current.includes(value.id) ? current.filter(id => id !== value.id) : [...current, value.id]);
        }}>{value.name}</button>)}</div>}
    <div className="actions"><Button onClick={onClose}>Cancelar</Button>
      <Button variant="primary" icon={Eye} disabled={!payload.title || (payload.lines && !payload.lines.length)} onClick={() => show(payload)}>Mostrar</Button></div>
  </Modal>;
}
