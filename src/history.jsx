import { useState } from 'react';
import { Check, Download, History, Moon, Pencil, Plus, Sun } from 'lucide-react';
import { gameCharacters } from './scripts.js';
import { catalogIds, ROLES, roleName, TEAMS } from './content.js';
import { ballotLimit, nominationOptions } from './rules.js';
import { answerLabel } from './night-view.jsx';
import { amendEvent, gameLabel, nameOf, statusLabel } from './model.js';
import { Badge, Button, Field, Modal, SeatSelect } from './ui.jsx';
import { RolePicker } from './table.jsx';
import { StatisticsView } from './statistics-view.jsx';

const when = date => new Intl.DateTimeFormat('es', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(date));
const causes = { exile: 'exilio', host: 'muerte del huésped', manual: 'manual', attack: 'ataque del demonio', selfAttack: 'ataque a sí mismo', execution: 'ejecución', slayer: 'disparo' };
const editable = ['nomination', 'execution', 'death', 'nightAction', 'note', 'slayer', 'reveal', 'roleChange', 'revival'];

function summary(game, entry) {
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
    case 'execution': return `Ejecución de ${player}${entry.reason === 'manual' ? ' · manual' : ''}${entry.survived === true ? ' · sobrevivió' : ''}`;
    case 'slayer': return `Disparo de ${from} a ${to}`;
    case 'revival': return `Volvió a la vida ${player}`;
    case 'roleChange': return `${player} recibió ${roleName(entry.role)}`;
    case 'nightAction': return `${entry.status === 'skipped' ? 'Omitió' : 'Registró'} ${entry.step.title || (catalogIds.includes(entry.step.kind) ? roleName(entry.step.kind) : 'información nocturna')}`;
    case 'customStep': return `Añadió ${entry.step.title}`;
    case 'note': return entry.text || 'Evento manual';
    case 'reveal': return `Mostró ${entry.payload.title ?? 'información'}`;
    case 'outcome': return `${statusLabel[entry.status]}${entry.team ? ` · ${TEAMS[entry.team]}` : ''}`;
    default: return entry.type;
  }
}

function eventDetails(game, entry) {
  if (entry.type === 'outcome') return entry.reason;
  if (entry.type === 'ability') return [
    entry.targets?.map(id => nameOf(game, id)).join(', '),
    entry.guesses?.map(g => nameOf(game, g.target) + ' · ' + roleName(g.role)).join(', '),
    entry.note, entry.other, entry.answer, entry.correct != null && (entry.correct ? 'Sí' : 'No'),
    entry.count != null && String(entry.count), entry.abnormal && 'Funcionamiento anómalo',
  ].filter(Boolean).join(' · ');
  if (entry.type === 'nightAction') {
    return [
      entry.input.targets?.length && entry.input.targets.map(id => nameOf(game, id)).join(', '),
      entry.input.answer != null && (game.seats.some(p => p.id === entry.input.answer) ? nameOf(game, entry.input.answer) : answerLabel(entry.input.answer)),
      entry.input.pass && 'Sin usar la habilidad', entry.input.charge && 'Cargó sin atacar',
      entry.input.role && roleName(entry.input.role), entry.input.secondRole && roleName(entry.input.secondRole),
      entry.input.secondary && nameOf(game, entry.input.secondary), entry.input.message, entry.input.abnormal && 'Funcionamiento anómalo',
      entry.input.override,
      entry.input.bluffs?.length && entry.input.bluffs.map(roleName).join(', '),
      ...entry.changes,
      entry.input.note,
    ].filter(Boolean).join(' · ');
  }
  if (entry.type === 'nomination' && entry.ghostVoters?.length) {
    return ['Votos fantasma · ' + entry.ghostVoters.map(id => nameOf(game, id)).join(', '), entry.note].filter(Boolean).join(' · ');
  }
  if (entry.type === 'reveal') return entry.payload.lines?.join(' · ');
  if (entry.type === 'start') return entry.roles.map(seat => `${nameOf(game, seat.id)} · ${roleName(seat.role)}${seat.believed && seat.believed !== seat.role ? ` (${roleName(seat.believed)})` : ''}`).join(' · ');
  return entry.note;
}

export function HistoryView({ game, change, onExport, onNext }) {
  const closed = ['completed', 'abandoned'].includes(game.status);
  const [tab, setTab] = useState(closed ? 'statistics' : 'events');
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState(game.notes);
  const entry = game.events.find(record => record.id === selected);
  return <section className="page-block">
    <div className="page-title"><div><h1>Historial</h1><p>{gameLabel(game)} · {statusLabel[game.status]} · {game.snapshot}</p></div>
      <div className="actions">
        {closed && <Badge tone={game.outcome ?? ''}>{game.outcome ? `Victoria del ${TEAMS[game.outcome].toLowerCase()}` : 'Resultado sin registrar'}</Badge>}
        <Button icon={Download} onClick={onExport}>Exportar partida</Button>
        {closed && onNext && <Button variant="primary" icon={Plus} onClick={onNext}>Otra partida en esta sesión</Button>}
      </div>
    </div>
    <div className="step-tabs">
      {closed && <button type="button" aria-current={tab === 'statistics' ? 'page' : undefined} onClick={() => setTab('statistics')}>Resumen</button>}
      <button type="button" aria-current={tab === 'events' ? 'page' : undefined} onClick={() => setTab('events')}>Eventos</button>
      <button type="button" aria-current={tab === 'audit' ? 'page' : undefined} onClick={() => setTab('audit')}>Auditoría</button>
    </div>
    {tab === 'statistics' && <>
      <StatisticsView game={game} describe={entry => summary(game, entry)} />
      <section className="panel content-panel">
        <h2>Ficha de la partida</h2>
        <Field label="Resultado"><select value={game.outcome ?? ''} onChange={e => {
          const value = e.target.value;
          change('Corrigió el resultado', draft => { draft.outcome = value || null; });
        }}><option value="">Sin registrar</option><option value="good">Bien</option><option value="evil">Mal</option></select></Field>
        <Field label="Notas de la partida"><textarea value={notes} maxLength={1500} onChange={e => setNotes(e.target.value)} /></Field>
        <div className="actions"><Button icon={Check} disabled={notes === game.notes}
          onClick={() => change('Editó las notas de la partida', draft => { draft.notes = notes; })}>Guardar notas</Button></div>
      </section>
    </>}
    {tab !== 'statistics' && <div className="records panel">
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
            undo: 'Deshacer', correction: 'Edición histórica', action: 'Acción', setup: 'Preparación',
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
