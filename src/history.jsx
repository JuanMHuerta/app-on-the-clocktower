import { useState } from 'react';
import { Check, Download, History, Moon, Pencil, Plus, Sun } from 'lucide-react';
import { gameCharacters } from './scripts.js';
import { catalogIds, ROLES, roleName, TEAMS } from './content.js';
import { ballotLimit, effectLabels, nominationOptions } from './rules.js';
import { answerLabel } from './night-view.jsx';
import { individualBluffs } from './ability-view.jsx';
import { amendEvent, gameLabel, replayGame, phaseLabel, nameOf, statusLabel } from './model.js';
import { Badge, Button, Field, Modal, SeatSelect } from './ui.jsx';
import { RolePicker } from './table.jsx';
import { TableCircle } from './table.jsx';
import { clockText } from './timer.jsx';
import { StatisticsView, duration } from './statistics-view.jsx';

const when = date => new Intl.DateTimeFormat('es', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(date));
const causes = { exile: 'exilio', host: 'muerte del huésped', manual: 'manual', attack: 'ataque del demonio', selfAttack: 'ataque a sí mismo', execution: 'ejecución', slayer: 'disparo' };
const editable = ['nomination', 'execution', 'death', 'nightAction', 'note', 'slayer', 'reveal', 'roleChange', 'revival'];

export function summary(game, entry) {
  const player = nameOf(game, entry.player);
  const from = nameOf(game, entry.from);
  const to = nameOf(game, entry.to);
  switch (entry.type) {
    case 'start': return 'Inicio y fichas asignadas';
    case 'phase': return entry.phase === 'day' ? 'Amanecer' : 'Anochecer';
    case 'ghostVote': return `Voto fantasma de ${player} · ${entry.ghost === 'used' ? 'usado' : 'disponible'}`;
    case 'nominationsOpened': return 'Se abrieron las nominaciones';
    case 'nomination': return `${from} nominó a ${to} · ${entry.votes ?? (entry.triggered ? 'interrumpida' : entry.votesSkipped ? 'recuento externo' : 'total pendiente')}`;
    case 'death': return `${entry.simulated ? 'Aparentó morir' : 'Murió'} ${player} · ${causes[entry.cause] ?? ROLES[entry.cause]?.name ?? 'causa pendiente'}`;
    case 'survival': return player + ' sobrevivió · ' + (ROLES[entry.savedBy]?.name ?? entry.savedBy);
    case 'ability': return roleName(entry.kind) + (entry.player ? ' · ' + player : '');
    case 'arrival': return player + ' se incorporó como ' + roleName(entry.role);
    case 'departure': return player + ' se retiró de la mesa';
    case 'alignment': return player + ' ahora pertenece al ' + TEAMS[entry.team];
    case 'exile': return 'Exilio de ' + player + ' · ' + entry.support + ' apoyos';
    case 'noExecution': return 'Sin ejecución';
    case 'execution': return `Ejecución de ${player}${entry.reason === 'manual' ? ' · manual' : ''}${entry.survived === true ? ' · sobrevivió' : ''}`;
    case 'slayer': return `Disparo de ${from} a ${to}`;
    case 'revival': return `Volvió a la vida ${player}`;
    case 'roleChange': return `${player} recibió ${roleName(entry.role)}`;
    case 'nightAction': return `${entry.status === 'skipped' ? 'Omitió' : 'Registró'} ${entry.step.title || (catalogIds.includes(entry.step.kind) ? roleName(entry.step.kind) : 'información nocturna')}`;
    case 'customStep': return `Añadió ${entry.step.title}`;
    case 'note': return entry.text || 'Evento manual';
    case 'reveal': return `Mostró ${entry.payload.title ?? 'información'}${entry.recipientId ? ' a ' + nameOf(game, entry.recipientId) : ''}`;
    case 'outcome': return `${statusLabel[entry.status]}${entry.team ? ` · ${TEAMS[entry.team]}` : ''}`;
    default: return entry.type;
  }
}

export function eventDetails(game, entry) {
  if (entry.type === 'outcome') return entry.reason;
  if (entry.type === 'ability') return [
    entry.targets?.map(id => nameOf(game, id)).join(', '),
    entry.guesses?.map(g => nameOf(game, g.target) + ' · ' + roleName(g.role)).join(', '),
    entry.note, entry.other, entry.answer, entry.correct != null && (entry.correct ? 'Sí' : 'No'),
    entry.count != null && String(entry.count), entry.abnormal && 'Funcionamiento anómalo',
  ].filter(Boolean).join(' · ');
  if (entry.type === 'nightAction') {
    return [
      entry.step.actor && nameOf(game, entry.step.actor),
      ...entry.conditions ?? [],
      entry.input.targets?.length && entry.input.targets.map(id => nameOf(game, id)).join(', '),
      entry.input.answer != null && (game.seats.some(p => p.id === entry.input.answer) ? nameOf(game, entry.input.answer) : answerLabel(entry.input.answer)),
      entry.input.pass && 'Sin usar la habilidad', entry.input.charge && 'Cargó sin atacar',
      entry.input.role && roleName(entry.input.role), entry.input.secondRole && roleName(entry.input.secondRole),
      entry.input.secondary && nameOf(game, entry.input.secondary), entry.input.message, entry.input.abnormal && 'Funcionamiento anómalo',
      entry.input.override,
      entry.input.bluffs?.length && entry.input.bluffs.map(roleName).join(', '),
      ...individualBluffs(game, entry.input),
      ...entry.changes ?? [],
      entry.input.note,
    ].filter(Boolean).join(' · ');
  }
  if (entry.type === 'nomination' && entry.register) return entry.triggered
    ? 'El Espía registró como aldeano y activó a la Virgen.' : 'Se eligió registrar al Espía como aldeano.';
  if (entry.type === 'nomination' && entry.ghostVoters?.length) {
    return ['Votos fantasma · ' + entry.ghostVoters.map(id => nameOf(game, id)).join(', '), entry.note].filter(Boolean).join(' · ');
  }
  if (entry.type === 'reveal') return entry.payload.lines?.join(' · ');
  if (entry.type === 'start') return entry.roles.map(seat => `${nameOf(game, seat.id)} · ${roleName(seat.role)}${seat.believed && seat.believed !== seat.role ? ` (${roleName(seat.believed)})` : ''}`).join(' · ');
  return entry.note;
}

function Story({ game }) {
  const scenes = new Map();
  const start = game.events.find(e => e.type === 'start');
  const outcome = game.events.findLast(e => e.type === 'outcome');
  for (const entry of game.events) {
    if (['start', 'outcome', 'phase', 'nominationsOpened', 'ghostVote', 'customStep'].includes(entry.type) ||
        entry.status === 'skipped' || (entry.type === 'reveal' && entry.payload.options)) continue;
    const phase = phaseLabel(entry);
    if (!scenes.has(phase)) scenes.set(phase, []);
    scenes.get(phase).push(entry);
  }
  if (!scenes.size && !start) return null;
  return <section className="panel content-panel story">
    <h2>Relato para el narrador</h2>
    {outcome?.reason && <p>{outcome.reason}</p>}
    {start && <p>{eventDetails(game, start)}</p>}
    {[...scenes].map(([phase, events]) => <div key={phase}>
      <h3>{phase}</h3>
      {events.map(entry => {
        if (entry.type !== 'nightAction') return <p key={entry.id}>
          <strong>{summary(game, entry)}</strong> {eventDetails(game, entry)}</p>;
        const { step, input, conditions, changes, subject } = entry;
        const actors = input.recipients?.length ? input.recipients : step.actor ? [step.actor] : [];
        const targets = input.targets?.map(id => nameOf(game, id)).join(' y ');
        const answer = input.override || (input.answer != null && (game.seats.find(p => p.id === input.answer)?.name || answerLabel(input.answer)));
        const action = entry.applied && { poisoner: 'envenenó a', monk: 'protegió a', butler: 'eligió como amo a' }[step.kind];
        return <p key={entry.id}>
          <strong>{actors.map(id => nameOf(game, id)).join(', ')} · {step.title || ROLES[step.kind]?.name || summary(game, entry)}</strong>
          {conditions?.length > 0 && <em> ({conditions.join(', ')})</em>}
          {subject && answer ? <> vio a {nameOf(game, subject.id)} como <strong>{answer}</strong>
            {subject.role && subject.role !== input.answer && <> (personaje real · {roleName(subject.role)})</>}</> : <>
            {targets && (action ? ' ' + action + ' ' : ' → ') + targets}
            {answer && ' · Respuesta · ' + answer}
          </>}
          {input.shownPlayers?.length > 0 && ' · Vio a ' + input.shownPlayers.map(id => nameOf(game, id)).join(', ')}
          {input.pass && ' · Pasó'}
          {input.bluffs?.length > 0 && ' · Coartadas · ' + input.bluffs.map(roleName).join(', ')}
          {individualBluffs(game, input).map((line, index) => <span key={index}> · {line}</span>)}
          {!action && changes?.length > 0 && ' · ' + changes.join(' ')}
          {input.note && ' · ' + input.note}
        </p>;
      })}
    </div>)}
  </section>;
}

function Replay({ game }) {
  const [index, setIndex] = useState(game.log.length);
  const state = replayGame(game, index);
  const action = game.log[index - 1];
  const setup = state.status === 'setup';
  const seats = setup ? state.seats.map(s => ({ ...s, role: state.setup.drawn[s.id] })) : state.seats;
  return <section className="panel flow-table">
    <TableCircle seats={seats} roles><strong>{setup ? 'Preparación' : phaseLabel(state)}</strong></TableCircle>
    <div className="flow-info">
      <h2>{action?.label ?? 'Mesa inicial'}</h2>
      <small>{when(action?.at ?? game.createdAt)} · {index} / {game.log.length}</small>
      <input type="range" min="0" max={game.log.length} aria-label="Acción" value={index} onChange={e => setIndex(+e.target.value)} />
      <div className="actions">
        <Button disabled={!index} onClick={() => setIndex(index - 1)}>Anterior</Button>
        <Button disabled={index === game.log.length} onClick={() => setIndex(index + 1)}>Siguiente</Button>
      </div>
      {action?.kind === 'clock' && <p>Temporizador · {clockText(state.clocks[state.round].remaining)}</p>}
      {setup && <p>Bolsa · {state.setup.bag.map(roleName).join(', ')}</p>}
      {action?.delta?.events?.after?.map(e => <p key={e.id}>{summary(state, e)} · {eventDetails(state, e)}</p>)}
      {!setup && seats.map(seat => {
        const effects = [...effectLabels(state, seat), ...seat.reminders, seat.notes].filter(Boolean);
        return effects.length > 0 && <p key={seat.id}>{seat.name} · {effects.join(', ')}</p>;
      })}
    </div>
  </section>;
}

export function HistoryView({ game, change, onExport, onNext, onSession }) {
  const closed = ['completed', 'abandoned'].includes(game.status);
  const [tab, setTab] = useState(closed ? 'statistics' : 'events');
  const [selected, setSelected] = useState(null);
  const [storyteller, setStoryteller] = useState(game.storyteller ?? '');
  const [notes, setNotes] = useState(game.notes);
  const entry = game.events.find(record => record.id === selected);
  return <section className="page-block">
    <div className="page-title"><div><h1>Historial</h1><p>{gameLabel(game)} · {statusLabel[game.status]} · {game.snapshot}</p></div>
      <div className="actions">
        {closed && <Badge tone={game.outcome ?? ''}>{game.outcome ? `Victoria del ${TEAMS[game.outcome].toLowerCase()}` : 'Resultado sin registrar'}</Badge>}
        <Button icon={Download} onClick={onExport}>Exportar partida</Button>
        {closed && onSession && <Button onClick={onSession}>Resumen de la sesión</Button>}
        {closed && onNext && <Button variant="primary" icon={Plus} onClick={onNext}>Otra partida en esta sesión</Button>}
      </div>
    </div>
    <div className="step-tabs history-tabs">
      {closed && <button type="button" aria-current={tab === 'replay' ? 'page' : undefined} onClick={() => setTab('replay')}>Reconstruir</button>}
      {closed && <button type="button" aria-current={tab === 'statistics' ? 'page' : undefined} onClick={() => setTab('statistics')}>Resumen</button>}
      <button type="button" aria-current={tab === 'events' ? 'page' : undefined} onClick={() => setTab('events')}>Eventos</button>
      <button type="button" aria-current={tab === 'audit' ? 'page' : undefined} onClick={() => setTab('audit')}>Auditoría</button>
    </div>
    {tab === 'replay' && <Replay game={game} />}
    {tab === 'statistics' && <>
      <Story game={game} />
      {game.attempts?.map((attempt, index) => <details className="panel content-panel" key={index}>
        <summary>Intento {index + 1} · {attempt.events.at(-1)?.reason} · {duration(Date.parse(attempt.endedAt) - Date.parse(attempt.createdAt))}</summary>
        <Replay game={attempt} />
        <Story game={attempt} />
      </details>)}
      <StatisticsView game={game} describe={entry => summary(game, entry)} />
      <section className="panel content-panel">
        <h2>Ficha de la partida</h2>
        <Field label="Resultado"><select value={game.outcome ?? ''} onChange={e => {
          const value = e.target.value;
          change('Corrigió el resultado', draft => { draft.outcome = value || null; });
        }}><option value="">Sin registrar</option><option value="good">Bien</option><option value="evil">Mal</option></select></Field>
        <Field label="Narrador de la partida"><input maxLength={60} value={storyteller} onChange={e => setStoryteller(e.target.value)} /></Field>
        <Field label="Notas de la partida"><textarea value={notes} maxLength={1500} onChange={e => setNotes(e.target.value)} /></Field>
        <div className="actions"><Button icon={Check} disabled={notes === game.notes && storyteller === (game.storyteller ?? '')}
          onClick={() => change('Editó la ficha de la partida', draft => { draft.notes = notes; draft.storyteller = storyteller.trim(); })}>Guardar ficha</Button></div>
      </section>
    </>}
    {['events', 'audit'].includes(tab) && <div className="records panel">
      {tab === 'events' ? (
        game.events.length ? [...game.events].reverse().map(record => <div className="history-row" key={record.id}>
          <span className="history-icon">{record.phase === 'night' ? <Moon size={17} /> : <Sun size={17} />}</span>
          <div className="grow"><strong>{summary(game, record)}</strong>
            <small>{record.phase === 'night' ? 'Noche' : 'Día'} {record.round} · {when(record.at)}</small>
            {eventDetails(game, record) && <p>{eventDetails(game, record)}</p>}</div>
          {editable.includes(record.type) && (closed || ['nomination', 'note', 'execution', 'death'].includes(record.type)) &&
            <Button icon={Pencil} onClick={() => setSelected(record.id)}>Editar</Button>}
        </div>) : <div className="empty"><h3>Aún no hay eventos</h3></div>
      ) : (
        game.log.length ? [...game.log].reverse().map(log => <div key={log.id} className="history-row">
          <span className="history-icon"><History size={17} /></span><div className="grow">
            <strong>{log.label}</strong><small>{when(log.at)}</small>
            {log.details && <p>{log.details}</p>}
            {log.delta && (log.kind === 'correction' || log.kind === 'action') && <details className="drawer">
              <summary>Ver cambios guardados</summary>
              <div className="audit-values">{Object.entries(log.delta).map(([key, delta]) =>
                <AuditField key={key} name={key} delta={delta} game={game} />)}</div>
            </details>}
          </div><Badge tone={log.kind === 'undo' ? 'warning' : ''}>{{
            clock: 'Temporizador', undo: 'Deshacer', correction: 'Edición histórica', action: 'Acción', setup: 'Preparación',
          }[log.kind]}</Badge>
        </div>) : <div className="empty"><h3>Aún no hay cambios</h3></div>
      )}
    </div>}
    {entry && <EventEditor key={entry.id} entry={entry} game={game} change={change} close={() => setSelected(null)} />}
  </section>;
}

const terms = {
  departed: 'Salidas', script: 'Guion', scriptId: 'Identificador del guion', verdict: 'Condición de victoria',
  finalDay: 'Último día', arbitraryRound: 'Muertes a elección', fangJumped: 'Salto de Fang Gu', blockKills: 'Ataques impedidos',
  seats: 'Asientos', events: 'Eventos', status: 'Estado', outcome: 'Resultado', notes: 'Notas',
  phase: 'Fase', dayStage: 'Etapa del día', rotation: 'Giro de la mesa', round: 'Ronda', effects: 'Efectos', nightActions: 'Pasos nocturnos', setup: 'Preparación',
  extraSteps: 'Pasos añadidos', endedAt: 'Fecha de cierre', dismissedWin: 'Propuesta de cierre',
  name: 'Nombre', role: 'Personaje real', believed: 'Personaje percibido', alive: 'Vida',
  ghost: 'Voto fantasma', reminders: 'Recordatorios', team: 'Alineación', used: 'Habilidad gastada',
  drunk: 'Ebriedad', poisoned: 'Veneno', protected: 'Protección',
};

function plain(value) {
  if (value == null || value === '') return 'Sin registrar';
  if (Array.isArray(value)) return value.map(plain).join(', ') || 'Vacío';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (value === 'voting') return 'Votación y ejecución';
  if (value === 'discussion') return 'Conversación';
  return TEAMS[value] ?? ROLES_SAFE(value) ?? String(value);
}
const ROLES_SAFE = id => catalogIds.includes(id) ? roleName(id) : undefined;

function AuditField({ name, delta, game }) {
  const label = terms[name] ?? name;
  if (name === 'seats') return <div><strong>{label}</strong>{delta.after.map(seat => {
    const previous = delta.before.find(p => p.id === seat.id);
    if (!previous) return <p key={seat.id}>Agregó a {seat.name}</p>;
    const keys = Object.keys(terms).filter(key => JSON.stringify(previous[key]) !== JSON.stringify(seat[key]));
    return keys.length > 0 && <div key={seat.id}><strong>{seat.name}</strong>{keys.map(key =>
      <p key={key}>{terms[key]} · {plain(previous[key])} → {plain(seat[key])}</p>)}</div>;
  })}</div>;
  if (name === 'events' && Array.isArray(delta.after)) {
    const edits = typeof delta.before === 'number' ? delta.after : delta.after.filter(record =>
      JSON.stringify(record) !== JSON.stringify(delta.before.find(previous => previous.id === record.id)));
    return <div><strong>{label}</strong>{edits.map(record => {
      const previous = Array.isArray(delta.before) ? delta.before.find(value => value.id === record.id) : null;
      return <p key={record.id}>{previous && <>{summary(game, previous)} → </>}{summary(game, record)}
        {eventDetails(game, record) ? ` · ${eventDetails(game, record)}` : ''}</p>;
    })}</div>;
  }
  if ([delta.before, delta.after].some(value => typeof value === 'object' && value !== null)) return <div><strong>{label}</strong><p>Estado actualizado.</p></div>;
  return <div><strong>{label}</strong><p>{plain(delta.before)} → {plain(delta.after)}</p></div>;
}

function EventEditor({ entry, game, close, change }) {
  const [draft, setDraft] = useState(entry);
  const choices = field => entry.type === 'nomination' ? nominationOptions(game, field, entry) : game.seats;
  const set = (name, value) => setDraft(current => ({ ...current, [name]: value }));
  return <Modal title="Corregir evento" onClose={close}>
    <p className="inline-note">El cambio queda en la auditoría. Revisa por separado los asientos y las consecuencias relacionadas.</p>
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      if (await change('Corrigió un evento', state => amendEvent(state, entry.id, draft))) close();
    }}>
      {['nomination', 'slayer'].includes(entry.type) && <div className="form-grid">
        <Field label="Origen"><SeatSelect seats={choices('from')} value={draft.from} required onChange={id => set('from', id)} /></Field>
        <Field label="Objetivo"><SeatSelect seats={choices('to')} value={draft.to} required onChange={id => set('to', id)} /></Field>
      </div>}
      {entry.player && <Field label="Persona"><SeatSelect seats={game.seats} value={draft.player} required onChange={id => set('player', id)} /></Field>}
      {entry.type === 'nomination' && !entry.triggered && <Field label="Total de votos">
        <input type="number" inputMode="numeric" min={entry.ghostVoters?.length ?? 0}
          max={ballotLimit(game, entry)}
          value={draft.votes ?? ''} onChange={e => set('votes', e.target.value === '' ? null : Number(e.target.value))} /></Field>}
      {entry.type === 'death' && <Field label="Causa"><select value={draft.cause ?? ''} onChange={e => set('cause', e.target.value || null)}>
        <option value="">Sin registrar</option>{Object.entries(causes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>}
      {['roleChange', 'death'].includes(entry.type) && <RolePicker label="Personaje" roles={gameCharacters(game)} value={draft.role} onChange={id => set('role', id || null)} />}
      {entry.type === 'nightAction' && <Field label="Información corregida"><input maxLength={200}
        value={draft.input.override ?? ''} onChange={e => set('input', { ...draft.input, override: e.target.value || null })} /></Field>}
      {entry.type === 'reveal' && <Field label="Encabezado corregido"><input maxLength={140}
        value={draft.payload.title ?? ''} onChange={e => set('payload', { ...draft.payload, title: e.target.value })} /></Field>}
      <Field label={entry.type === 'note' ? 'Descripción' : 'Nota opcional'}>
        <textarea maxLength={500} value={(entry.type === 'note' ? draft.text : draft.note) ?? ''}
          onChange={e => set(entry.type === 'note' ? 'text' : 'note', e.target.value)} /></Field>
      <div className="actions"><Button onClick={close}>Cancelar</Button><Button type="submit" variant="primary">Guardar corrección</Button></div>
    </form>
  </Modal>;
}
