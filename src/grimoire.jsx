import { useState } from 'react';
import { usePending } from './pending.js';
import { Eye, Moon } from 'lucide-react';
import { gameCharacters, isTraveller } from './scripts.js';
import { rolesFor, ROLES, roleName, TEAMS } from './content.js';
import { Badge, Button, Field, Modal, RoleIcon, SeatSelect, Warnings } from './ui.jsx';
import { editSeat, nameOf } from './model.js';
import { executions, scenes, voteStanding } from './rules.js';

import { summary, eventDetails } from './history.jsx';
import { statuses, StatusList, StatusToken } from './seat-status.jsx';
import { ghostLabel, MarkedTable, RolePicker, TableCircle } from './table.jsx';

export function PublicTable({ table, setup }) {
  const [person, focus] = useState(null);
  return <section className="page-block public-table" aria-label="Vista pública">
    <h1>{setup ? 'Preparación' : table.phase}</h1>
    <div className="panel public-circle">
      <TableCircle seats={table.seats} selected={person ? [person.id] : []}
        onPick={seat => focus(person?.id === seat.id ? null : seat)}>
        <Moon size={22} /><strong>{person?.name ?? table.seats.filter(p => p.alive).length}</strong>
        <small>{person?.role ? roleName(person.role) : person ? person.alive ? 'Vivo' : 'Muerto' : 'En pie'}</small>
      </TableCircle>
    </div>
  </section>;
}

export function Grimoire({ game, change }) {
  const [editing, setEditing] = useState(null);
  const selected = game.seats.find(seat => seat.id === editing);
  const reminders = seat => statuses(game, seat);
  const voted = scenes(game).filter(entry => entry.type === 'nomination');
  const block = !executions(game).length && voteStanding(game).nominee;
  const marked = game.seats.filter(seat => reminders(seat).length);
  return <section className="page-block">
    <div className="page-title"><h1>Grimorio</h1></div>
    <div className="panel flow-table grimoire">
      <MarkedTable voted={voted} block={block} seats={game.seats} roles onPick={p => setEditing(p.id)}>
        <strong>{game.seats.filter(p => p.alive).length}/{game.seats.length}</strong><small>Vivos</small>
      </MarkedTable>
      <div className="flow-info">
        <h2>Recordatorios</h2>
        {!marked.length && <p>Toca un asiento para editarlo o agregar una nota.</p>}
        {marked.map(seat => <button className="reminder-line" key={seat.id} onClick={() => setEditing(seat.id)}>
          <strong>{seat.name}</strong><StatusList items={reminders(seat)} />
        </button>)}
      </div>
    </div>
    {selected && <SeatEditor key={selected.id} seat={selected} game={game} onClose={() => setEditing(null)} change={change} />}
  </section>;
}

const effectTitle = id => ({
  retained: 'Habilidad retenida', double: 'Doble acción', sober: 'Sobriedad', madness: 'Locura',
})[id] ?? roleName(id);

function SeatSummary({ game, seat }) {
  const items = statuses(game, seat);
  const events = game.events.filter(entry =>
    [entry.step?.actor, entry.player, entry.from, entry.to, entry.input?.secondary, entry.subject?.id].includes(seat.id) ||
    [entry.targets, entry.input?.targets, entry.input?.recipients].some(ids => ids?.includes(seat.id))
  ).reverse();
  return <section className="seat-summary">
    <div className="step-title">
      <RoleIcon role={seat.role} />
      <div><h3>{roleName(seat.role)}</h3>
        <small>{seat.alive ? 'Vivo' : 'Muerto'} · {TEAMS[seat.team] ?? 'Alineación desconocida'}</small></div>
    </div>
    <p>{ROLES[seat.role]?.prompt}</p>
    {seat.redHerring && <p>Señuelo · {nameOf(game, seat.redHerring)}</p>}
    {items.length > 0 && <StatusList items={items} />}
    {events.length > 0 && <div className="seat-results">
      <h3>Actividad reciente</h3>
      {events.map(entry => <article key={entry.id}>
        <strong>{entry.phase === 'night' ? 'Noche' : 'Día'} {entry.round} · {summary(game, entry)}</strong>
        <div>{eventDetails(game, entry)}</div>
      </article>)}
    </div>}
  </section>;
}

export function SeatEditor({ seat, game, onClose, change }) {
  const latestEdit = game.log.findLast(entry => entry.delta?.seats || entry.kind === 'undo');
  const [value, saveDraft, clearDraft, draftError] = usePending(`vigilia/seat/${game.id}/${seat.id}/${latestEdit?.id ?? 'initial'}`, {
    role: seat.role, believed: seat.believed, alive: seat.alive, ghost: seat.ghost ?? 'unknown', team: seat.team,
    drunk: seat.drunk, poisoned: seat.poisoned, protected: seat.protected, used: seat.used,
    notes: seat.notes, redHerring: seat.redHerring, reminders: seat.reminders.join('\n'),
    link: seat.link || '', gained: seat.gained || '', gainedUsed: !!seat.gainedUsed,
    feignsDeath: !!seat.feignsDeath, charged: !!seat.charged,
  });
  const setValue = edit => saveDraft(edit(value));
  function close() {
    clearDraft();
    onClose();
  }
  const [remove, setRemove] = useState([]);
  const applied = game.effects.map((effect, index) => ({ ...effect, index })).filter(e => e.target === seat.id);
  const linked = { grandmother: 'Nieto', evil_twin: 'Gemelo', lleech: 'Huésped',
    bounty_hunter: 'Aldeano malvado', lycanthrope: 'Falso positivo', puzzlemaster: 'Persona ebria' };
  const field = (key, value) => setValue(current => ({ ...current, [key]: value }));
  const warnings = [
    value.role && game.seats.some(other => other.id !== seat.id && other.alive && other.role === value.role) && 'Hay otro asiento vivo con ese personaje.',
    ROLES[value.role]?.team && value.team && value.team !== ROLES[value.role].team && 'La alineación difiere de la inicial del personaje.',
    value.role === 'drunk' && ROLES[value.believed]?.type !== 'townsfolk' && 'El Borracho suele creer que es un Aldeano.',
    value.role === 'fortune_teller' && (!value.redHerring || game.seats.find(p => p.id === value.redHerring)?.team !== 'good') && 'El señuelo debe tener alineación buena.',
    value.alive !== seat.alive && 'Cambiar la vida modifica el estado actual del asiento.',
  ].filter(Boolean);
  return <Modal title={seat.name} onClose={close}>
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      const fields = { ...value, role: value.role || null, believed: value.believed || null, ghost: value.alive ? null : value.ghost, redHerring: value.redHerring || null,
        reminders: value.reminders.split('\n').map(line => line.trim()).filter(Boolean) };
      if (await change(`Editó el asiento de ${seat.name}`, game => {
        game.effects = game.effects.filter((_, index) => !remove.includes(index));
        editSeat(game, seat.id, fields);
      })) close();
    }}>
      <SeatSummary game={game} seat={seat} />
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
      <div className="status-switches" role="group" aria-label="Estados manuales">
        {[
          ['drunk', 'drunk', 'Ebriedad manual'], ['poisoned', 'poison', 'Veneno manual'],
          ['protected', 'guard', 'Protección manual'], ['used', 'used', 'Habilidad gastada'],
        ].map(([key, kind, label]) => <button type="button" className="chip" key={key}
          aria-label={label} aria-pressed={!!value[key]} onClick={() => field(key, !value[key])}>
          <StatusToken item={{ kind, label }} />{label}
        </button>)}
      </div>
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
      {draftError && <p role="alert">{draftError}</p>}
      <div className="actions"><Button onClick={close}>Cancelar</Button><Button variant="primary" type="submit">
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
    roles: { title: text.trim() || 'Personajes', roles: selected, lines: selected.map(roleName) },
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
