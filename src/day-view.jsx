import { useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ArrowDownLeft, Check, CircleDot, Crosshair, Ghost, Minus, Moon, NotebookPen, Plus, Skull, Swords, Vote, LockKeyhole, Undo2 } from 'lucide-react';
import { TravellerPanel } from './traveller-view.jsx';
import { DayPowers } from './day-powers.jsx';
import { ballotOptions, bishopNeedsNomination, countBallot, narrator, presiding, voteWeight } from './ballots.js';
import { allowsDeadNominees, isTraveller } from './scripts.js';
import { roleName, rolesFor } from './content.js';
import { amendEvent, phaseLabel, nameOf } from './model.js';
import { activeRole, ballotLimit, canSurviveExecution, protection, effectLabels, event, execute, executions, findSeat, impaired, kill, nominate, nominationOptions, nominationWarnings, pendingVoteProblems, recordVote, voteStats, playersAlive, scenes, skipVote, slay, voteStanding } from './rules.js';
import { Badge, Button, Field, Modal, RoleIcon, SeatSelect, Warnings } from './ui.jsx';
import { usePending } from './pending.js';

import { TableCircle } from './table.jsx';
import { DayTimer } from './timer.jsx';

const modeLabels = { nomination: 'Nominación', execution: 'Ejecución', death: 'Muerte', note: 'Evento' };
const modeIcons = { nomination: Vote, execution: Swords, death: Skull, note: NotebookPen };
export const ghostLabel = { available: 'Disponible', used: 'Usado', unknown: 'Sin confirmar' };
const initial = { from: '', to: '', register: false, note: '' };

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

export function DayView({ game, change, advance, onPrivate, reveal, onUndoNomination }) {
  const voting = game.dayStage === 'voting' || scenes(game).some(e => ['nomination', 'execution'].includes(e.type));
  const [shotOpen, setShotOpen] = useState(false);
  const [pending, saveDraft, , pendingError] = usePending(`vigilia/day/${game.id}/${game.round}`, {});
  const stats = voteStats(game);
  const standing = voteStanding(game);
  const executed = executions(game).length;
  const done = executed > 0 && !(executed === 1 && scenes(game).some(e => e.butcher && e.type === 'nomination'));
  const dead = game.seats.filter(p => !p.alive);
  const privateTable = !onPrivate;
  const statusBySeat = privateTable ? new Map(game.seats.map(seat => [seat.id, effectLabels(game, seat)])) : null;
  const manualExecution = !done && <Button icon={onPrivate ? LockKeyhole : Swords} onClick={() => {
    saveDraft({ mode: 'execution', execution: { manual: true, to: '' } });
    if (onPrivate) onPrivate();
  }}>Ejecución manual</Button>;
  async function openVoting() {
    if (await change('Abrió las nominaciones', state => {
      state.dayStage = 'voting';
      event(state, 'nominationsOpened', {});
    })) window.scrollTo(0, 0);
  }
  return <section className="page-block day-play" aria-label={onPrivate ? 'Vista pública' : 'Acciones del día'}>
    <div className="page-title">
      <div><small className="section-label">{voting ? 'Votación y ejecución' : 'Conversación'}</small><h1>{phaseLabel(game)}</h1></div>
      <div className="actions day-commands">
        {onUndoNomination && <Button icon={Undo2} onClick={onUndoNomination}>Deshacer nominación</Button>}
        {(game.hasSlayer ?? rolesFor(game).includes('slayer')) && <Button icon={Crosshair} onClick={() => setShotOpen(true)} disabled={!stats.living}>Disparo</Button>}
        {onPrivate && <Button icon={LockKeyhole} onClick={() => {
          if (voting && pending.publicNomination?.from) {
            saveDraft({ mode: 'nomination', nomination: pending.publicNomination, publicNomination: initial });
          }
          onPrivate();
        }}>Vista privada</Button>}
      </div>
    </div>
    <div className="day-counts">
      <div><strong>{stats.living}</strong>Vivos</div>
      <div><strong>{done ? '—' : stats.required}</strong>{!done && standing.high != null ? 'Para superar' : 'Para ejecutar'}</div>
      <div><strong>{stats.available}</strong>Votos disponibles</div>
    </div>
    {stats.voudon && <p className="inline-note">Votan el Vudú y los muertos. No se gastan fichas fantasma.</p>}
    {voting && !done && <div className="split-heading ballot-controls">
      <label className="check-line"><input type="checkbox" checked={!!pending.external}
        onChange={e => saveDraft({ external: e.target.checked })} /> Solo registrar nominaciones</label>
      {manualExecution}
    </div>}
    {voting || (privateTable && pending.mode === 'execution') ? <Voting game={game} stats={stats} standing={standing} change={change} onPrivate={onPrivate}
      pending={pending} saveDraft={saveDraft} pendingError={pendingError} statusBySeat={statusBySeat} /> :
      <DayTimer game={game} roles={privateTable} marker={statusBySeat ? p => statusBySeat.get(p.id).length ? '!' : '' : undefined}>
        <Button variant="primary" icon={Vote} onClick={openVoting}>Abrir nominaciones</Button>
        {manualExecution}
      </DayTimer>}
    <TravellerPanel game={game} change={change} day />
    {privateTable && <DayPowers game={game} change={change} reveal={reveal} />}
    {privateTable && <details className="panel content-panel day-roster">
      <summary>Roles y estados</summary>
      <ul>{game.seats.map(seat => <li key={seat.id}>
        <RoleIcon role={seat.role} size={18} />
        <div>
          <strong>{seat.name}</strong>
          <span>{roleName(seat.role)} · {seat.alive ? 'Vivo' : 'Muerto'}</span>
          {seat.believed && seat.believed !== seat.role && <small>Cree ser {roleName(seat.believed)}</small>}
          {!!statusBySeat.get(seat.id).length && <small>{statusBySeat.get(seat.id).join(' · ')}</small>}
        </div>
      </li>)}</ul>
    </details>}
    <Button icon={Moon} variant={done ? 'primary' : 'secondary'} onClick={advance}>Cerrar el día</Button>
    {!!dead.length && <section className="panel content-panel ghost-panel">
      <h3><Ghost size={18} /> Votos fantasma</h3>
      <div className="ghost-grid">{dead.map(seat =>
        <button key={seat.id} type="button" className="chip" aria-pressed={seat.ghost === 'available'}
          onClick={() => change('Actualizó un voto fantasma', state => {
            const player = findSeat(state, seat.id);
            if (!player.alive) {
              player.ghost = player.ghost === 'used' ? 'available' : 'used';
              event(state, 'ghostVote', { player: player.id, ghost: player.ghost });
            }
          })}>
          <span>{seat.name}</span><small>{ghostLabel[seat.ghost ?? 'unknown']}</small>
        </button>)}</div>
      <p>Toca un nombre para corregir el estado de su voto.</p>
    </section>}
    {shotOpen && <ShotDialog game={game} change={change} privateTable={privateTable} onClose={() => setShotOpen(false)} />}
  </section>;
}

function ShotDialog({ game, change, privateTable, onClose }) {
  const [fromId, setFrom] = useState('');
  const [toId, setTo] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const from = findSeat(game, fromId);
  const to = findSeat(game, toId);
  const canRegister = privateTable && to?.role === 'recluse' && !impaired(game, to);
  const ineffective = privateTable && from && (from.role !== 'slayer' || from.used || impaired(game, from));
  function pick(seat) {
    if (!from) setFrom(seat.id);
    else {
      setTo(seat.id);
      setRegister(false);
    }
  }
  async function shoot(e) {
    e.preventDefault();
    if (busy || result || !from?.alive || !to) return;
    setBusy(true);
    let killed = false;
    const ok = await change('Registró disparo', state => {
      const target = findSeat(state, toId);
      const wasAlive = target.alive;
      slay(state, fromId, toId, canRegister && register);
      killed = wasAlive && !target.alive;
      return [killed ? `${target.name} murió.` : 'El disparo no causó una muerte.'];
    });
    setBusy(false);
    if (ok) setResult(killed ? `${to.name} murió.` : 'El disparo no causó una muerte.');
  }
  return <Modal title="Disparo" onClose={onClose}>
    {result ? <>
      <p role="status">{result}</p>
      <Button variant="primary" onClick={onClose}>Volver al día</Button>
    </> : <form onSubmit={shoot} className="form-stack">
      <TableCircle seats={game.seats} roles={privateTable} onPick={pick}
        allowed={from ? undefined : playersAlive(game).map(seat => seat.id)} selected={[fromId, toId].filter(Boolean)}>
        <strong>{!from ? '¿Quién dispara?' : !to ? '¿A quién?' : to.name}</strong>
      </TableCircle>
      {from && <div className="pair-line">
        <strong>{to ? `${from.name} → ${to.name}` : from.name}</strong>
        <button type="button" className="icon-button" aria-label="Corregir selección" onClick={() => {
          if (!to) setFrom('');
          setTo('');
          setRegister(false);
        }}><Undo2 size={17} /></button>
      </div>}
      {canRegister && <label className="check-line"><input type="checkbox" checked={register}
        onChange={e => setRegister(e.target.checked)} /> El Recluso registra como demonio</label>}
      {ineffective && <Warnings items={['La declaración quedará registrada. La habilidad no causará una muerte según el estado actual.']} />}
      <Button variant="primary" icon={Crosshair} type="submit" disabled={busy || !from?.alive || !to}>Registrar disparo</Button>
    </form>}
  </Modal>;
}

function Voting({ game, stats, standing, change, onPrivate, pending, saveDraft, pendingError, statusBySeat }) {
  const [submitting, setSubmitting] = useState(false);
  const voted = scenes(game).filter(entry => entry.type === 'nomination');
  const executed = executions(game);
  const interruption = executed.find(entry => entry.reason === 'virgin') ??
    (voted.some(e => e.triggered && !e.riot) && executed[0]);
  const extra = voted.find(entry => entry.butcher && executed.length === 1);
  const closed = !!executed.length && !extra;
  const block = !closed && standing.nominee;
  const bishop = presiding(game);
  const ballot = useRef(null);
  const staleExecution = pending.mode === 'execution' &&
    (closed || (!pending.execution?.manual && (!block || pending.execution?.to !== block)));
  const mode = onPrivate || pending.mode === 'slayer' || staleExecution
    ? 'nomination' : pending.mode ?? 'nomination';
  const draftKey = onPrivate ? 'publicNomination' : mode;
  // Recover drafts saved before actions had independent fields.
  const legacy = !onPrivate && !pending.mode && 'from' in pending;
  const saved = pending[draftKey] ?? (legacy ? pending : {});
  const nominators = nominationOptions(game, 'from');
  const nominees = nominationOptions(game, 'to');
  const invalid = mode === 'nomination' && (closed || (saved.from && !nominators.some(p => p.id === saved.from)) ||
    (saved.to && !nominees.some(p => p.id === saved.to)));
  const draft = { ...initial, ...(!invalid && saved), ...(bishop && mode === 'nomination' ? { from: narrator.id } : {}) };
  const ballotId = extra && extra.votes == null && !extra.votesSkipped ? extra.id : pending.ballot?.id;
  const openBallot = !closed && mode === 'nomination' &&
    voted.find(entry => entry.id === ballotId && !entry.triggered && !entry.pardoned && entry.votes == null);
  function update(fields) {
    saveDraft({ [draftKey]: { ...draft, ...fields } });
  }
  function switchMode(next, fields) {
    saveDraft({ mode: next, [draftKey]: draft, ...(fields && { [next]: { ...initial, ...fields } }) });
  }
  function openVotes(id, nominationDraft) {
    saveDraft({
      mode: 'nomination',
      ...(nominationDraft && { [draftKey]: initial }),
      ballot: { id, votes: nominationDraft?.votes ?? '', ghostVoters: nominationDraft?.ghostVoters ?? [] },
    });
  }
  const activeButlers = onPrivate ? [] : game.effects.filter(effect => effect.kind === 'butler' &&
    findSeat(game, effect.source)?.alive && !impaired(game, findSeat(game, effect.source)));
  const from = draft.from === narrator.id ? narrator : findSeat(game, draft.from);
  const target = findSeat(game, draft.to);
  const nominationProblems = mode === 'nomination' && from && target ? nominationWarnings(game, draft.from, draft.to, null) : [];
  const warnings = [
    ...nominationProblems,
    mode === 'death' && target && !target.alive && 'La persona ya está muerta.',
    pendingError,
  ].filter(Boolean);
  const valid = mode === 'note' ? draft.note.trim() : target &&
    (mode !== 'nomination' || (from && !nominationProblems.length)) &&
    (mode !== 'execution' || !closed) &&
    (mode !== 'death' || target.alive);

  async function submit(e) {
    e.preventDefault();
    if (submitting || !valid) return;
    setSubmitting(true);
    const saved = await change(`Registró ${modeLabels[mode].toLowerCase()}`, state => {
      const before = state.events.length;
      if (mode === 'execution') {
        if (!draft.manual && voteStanding(state).nominee !== target.id) throw new Error('Revisa el resultado de la votación.');
        const replacement = draft.scapegoat && activeRole(state, 'scapegoat');
        const ballot = scenes(state).findLast(e => e.type === 'nomination' && e.to === target.id);
        if (!draft.manual && ballot?.evilOnly) {
          ballot.pardoned = true;
          return ['Solo votaron malvados. La ejecución falla por Legión.'];
        }
        execute(state, replacement?.id || target.id, !!draft.survives,
          extra ? 'butcher' : replacement ? 'scapegoat' : draft.manual ? 'manual' : 'vote');
      }
      if (mode === 'death') kill(state, draft.to, 'manual');
      if (mode === 'note') event(state, 'note', { text: draft.note.trim() });
      return state.events.slice(before).flatMap(entry => {
        const player = nameOf(state, entry.player);
        if (entry.type === 'death') return [`${player} murió.`];
        if (entry.type === 'roleChange') return [`${player} recibió ${roleName(entry.role)}.`];
        return [];
      });
    });
    setSubmitting(false);
    if (saved) {
      saveDraft({ mode: 'nomination', [mode]: initial, ...(mode === 'execution' && { ballot: null }) });
      window.scrollTo(0, 0);
    }
  }

  if (mode === 'execution') {
    const cancel = () => switchMode('nomination');
    const scapegoat = activeRole(game, 'scapegoat');
    const candidates = game.seats.filter(p => !isTraveller(p) && (p.alive || allowsDeadNominees(game)) && (!extra || extra.to === p.id));
    return <Modal title={draft.manual ? 'Ejecución manual' : 'Ejecutar a ' + target.name} onClose={cancel}>
      {draft.manual && <>
        <Field label="Persona ejecutada" hint="Puedes registrar la ejecución sin anotar nominaciones ni votos.">
          <SeatSelect seats={candidates} value={draft.to} onChange={to => update({ to, survives: false, scapegoat: false })} />
        </Field>
        {block && <p>En el bloque · {nameOf(game, block)} ({standing.high} votos)</p>}
      </>}
      {target && <p>{!draft.manual && standing.high + ' votos · '}{!target.alive ? 'Ya figura como muerto.' :
        protection(game, target, 'execution') || draft.survives ? 'Sobrevivirá a la ejecución.' : 'Se registrará su muerte.'}</p>}
      {target && scapegoat && scapegoat.team === target.team && !extra && <label className="check-line">
        <input type="checkbox" checked={!!draft.scapegoat} onChange={e => update({ scapegoat: e.target.checked, survives: false })} />
        Ejecutar al Chivo expiatorio · {scapegoat.name}
      </label>}
      {target?.alive && !draft.scapegoat && canSurviveExecution(game) && !protection(game, target, 'execution') && <label className="check-line">
        <input type="checkbox" checked={!!draft.survives} onChange={e => update({ survives: e.target.checked })} />
        Sobrevive por una habilidad
      </label>}
      <form className="actions" onSubmit={submit}>
        <Button onClick={cancel}>Cancelar</Button>
        <Button icon={Swords} variant="primary" type="submit" disabled={submitting || !valid}>Registrar ejecución</Button>
      </form>
    </Modal>;
  }

  const paired = mode === 'nomination';
  const prompt = paired ? from ? '¿A quién nomina?' : '¿Quién nomina?' : 'Elige el objetivo';
  const picking = mode !== 'note' && !(mode === 'nomination' && executed.length);
  const eligible = mode === 'nomination' ? (from ? nominees : nominators) :
    mode === 'death' ? playersAlive(game) : game.seats;
  async function pick(seat) {
    if (submitting) return;
    if (paired && !from) update({ ...initial, from: seat.id });
    else if (paired) {
      setSubmitting(true);
      let nomination;
      const saved = await change('Registró nominación', state => {
        const before = state.events.length;
        nomination = nominate(state, from.id, seat.id, null, draft.register);
        if (pending.external && !nomination.triggered) skipVote(state, nomination.id);
        return state.events.slice(before).filter(entry => entry.type === 'death')
          .map(entry => `${nameOf(state, entry.player)} murió.`);
      });
      setSubmitting(false);
      if (saved && nomination) {
        if (!nomination.triggered && !nomination.votesSkipped) openVotes(nomination.id, draft);
        else saveDraft({ [draftKey]: initial, ballot: null });
        if (!pending.external) requestAnimationFrame(() => ballot.current?.scrollIntoView({ block: 'nearest' }));
      }
    }
    else {
      update({ to: seat.id, register: false });
      requestAnimationFrame(() => ballot.current?.scrollIntoView({ block: 'nearest' }));
    }
  }
  return <>
    {bishop && <p className="inline-note">Obispo en juego. Nomina el narrador.</p>}
    {!onPrivate && bishopNeedsNomination(game) &&
      <p className="inline-note">Falta nominar a alguien de la alineación opuesta al Obispo.</p>}
    {extra && <p className="inline-note">Nominación adicional del Carnicero. Basta con alcanzar el mínimo actual.</p>}
    {interruption && !extra && <div className="notice warning" role="status"><Swords size={18} aria-hidden="true" />
      <div><strong>{nameOf(game, interruption.player)} {interruption.survived ? 'sobrevivió a la ejecución.' : 'murió en la ejecución.'}</strong><div>La nominación se interrumpió.</div></div>
    </div>}
    {!onPrivate && <div className="chips action-picker">{Object.entries(modeLabels).filter(([key]) => key !== 'execution').map(([key, label]) => {
      const Icon = modeIcons[key];
      return <button type="button" className="chip" key={key} aria-pressed={mode === key} onClick={() => switchMode(key)}>
        <Icon size={19} />{label}</button>;
    })}</div>}
    <section className="panel flow-table day-editor">
      <MarkedTable seats={game.seats} voted={voted} block={block} roles={!!statusBySeat}
        arrowClass="nomination-arrows"
        links={voted.filter((entry, index) => entry.from !== entry.to &&
          voted.findIndex(other => other.from === entry.from && other.to === entry.to) === index)
          .map(({ from, to }) => ({ from, to }))}
        marker={statusBySeat ? p => statusBySeat.get(p.id).length ? '!' : '' : undefined}
        selected={openBallot ? [openBallot.from, openBallot.to] : [from?.id, target?.id].filter(Boolean)}
        onPick={picking && !openBallot && !submitting ? pick : undefined} allowed={picking && !openBallot ? eligible.map(p => p.id) : undefined}>
        <small>{modeLabels[mode]}</small>
        <strong>{openBallot ? 'Cuenta los votos' : !picking ? mode === 'note' ? 'Nota privada' : 'Cerrada' :
          !eligible.length ? 'Sin candidatos' : target ? 'Confirma' : prompt}</strong>
      </MarkedTable>
      <div className="flow-info">
        {openBallot ? <VoteForm formRef={ballot} game={game} entry={openBallot} draft={pending.ballot?.id === openBallot.id ? pending.ballot : { votes: '', ghostVoters: [] }} stats={stats}
          change={change} update={fields => saveDraft({ ballot: { ...(pending.ballot?.id === openBallot.id ? pending.ballot : { votes: '', ghostVoters: [], id: openBallot.id }), ...fields } })}
          close={() => saveDraft({ ballot: null })} /> : <>
          {picking && !from && !target && <div className="desk-guide">
            <h2>{modeLabels[mode]}</h2>
            <p>{paired ? 'Toca dos asientos en orden para elegir el origen y el objetivo.' : 'Toca un asiento para seleccionar el objetivo.'}</p>
          </div>}
          {picking && (from || target) && <div className="pair-line">
            <strong>{[from?.name, target?.name].filter(Boolean).join(' → ')}</strong>
            <button className="icon-button" aria-label="Corregir selección" onClick={() => update({
              ...initial, from: paired && target ? draft.from : '',
            })}><Undo2 size={17} /></button>
          </div>}
          <form ref={ballot} onSubmit={submit} className="form-stack">
            {!onPrivate && mode === 'nomination' && from?.role === 'spy' && game.seats.some(p => p.role === 'virgin' && !p.used) &&
              <label className="check-line"><input type="checkbox" checked={draft.register} onChange={e => update({ register: e.target.checked })} /> El Espía registra como aldeano</label>}
            {mode === 'note' && <Field label="Descripción privada"><textarea value={draft.note} maxLength={500}
              onChange={e => update({ note: e.target.value })} /></Field>}
            <Warnings items={warnings} />
            {mode !== 'nomination' && (target || mode === 'note') && <div className="actions"><Button icon={Check} variant="primary" type="submit" disabled={submitting || !valid}>
              {warnings.length && !nominationProblems.length ? 'Registrar con avisos' : `Registrar ${modeLabels[mode].toLowerCase()}`}
            </Button></div>}
          </form>
        </>}
        {!openBallot && (!interruption || extra) && (executed.length > 0 || voted.length > 0) && <div className="standing">
          <strong>{closed ? 'Ejecución' : 'En el bloque'}</strong>
          <span>{closed ? nameOf(game, executed.at(-1).player) : standing.nominee ? nameOf(game, standing.nominee) + ' · ' + standing.high + ' votos' :
            standing.incomplete ? 'Votos pendientes' : standing.external ? 'Recuento externo' : standing.tie ? 'Empate' : 'Sin candidato'}</span>
        </div>}
        {block && (!from || bishop) && !target && mode === 'nomination' &&
          <Button icon={onPrivate ? LockKeyhole : ArrowRight} onClick={() => {
            switchMode('execution', { to: standing.nominee });
            if (onPrivate) onPrivate();
          }}>Preparar ejecución</Button>}
      </div>
    </section>
    {(voted.length > 0 || activeButlers.length > 0) && <section className="panel content-panel ballot-log">
        <h2>Nominaciones</h2>
        {voted.length === 0 ? <p>Aún no hay nominaciones este día.</p> : <div className="records">{voted.map(entry =>
          <NominationRow key={entry.id} game={game} entry={entry} change={change} current={entry.id === openBallot?.id}
            onOpen={!closed && entry.votes == null && !entry.pardoned ? () => {
              openVotes(entry.id);
              requestAnimationFrame(() => ballot.current?.scrollIntoView({ block: 'nearest' }));
            } : undefined} />)}</div>}
        {!!activeButlers.length && <div className="inline-note">{activeButlers.map(effect => <div key={effect.source}>
          {nameOf(game, effect.source)} depende del voto de {nameOf(game, effect.target)}.
        </div>)}</div>}
      </section>}
  </>;
}

function VoteForm({ formRef, game, entry, draft, stats, change, update, close }) {
  const [busy, setBusy] = useState(false);
  const privateView = !!game.setup;
  const eligible = privateView ? ballotOptions(game) : [];
  const voters = (draft.voters ?? []).filter(id => eligible.some(seat => seat.id === id));
  const byName = privateView && !!draft.byName;
  const tally = byName ? countBallot(game, voters) : null;
  const votes = tally ? tally.votes : draft.votes === '' ? null : Number(draft.votes);
  const ghostVoters = tally?.ghostVoters ?? draft.ghostVoters.filter(id => stats.ghosts.some(seat => seat.id === id));
  const minimum = game.seats.some(p => p.alive && p.role === 'thief') ? -1 : ghostVoters.length;
  function toggleVoter(seat) {
    const n = voters.filter(id => id === seat.id).length;
    const next = n && !(seat.banshee && !seat.alive && n === 1) ? voters.filter(id => id !== seat.id) : [...voters, seat.id];
    update({ voters: next });
  }
  const maximum = Math.min(ballotLimit(game, entry), stats.available);
  const problems = pendingVoteProblems(game, entry, votes, ghostVoters, tally?.evilOnly);
  async function submit(e) {
    e.preventDefault();
    if (busy || votes == null || problems.length) return;
    setBusy(true);
    const saved = await change('Registró votos', state => recordVote(state, entry.id, votes, ghostVoters, byName ? voters : null));
    setBusy(false);
    if (saved) {
      close();
      window.scrollTo(0, 0);
    }
  }
  return <form ref={formRef} onSubmit={submit} className="form-stack">
    <div className="pair-line"><strong>{nameOf(game, entry.from)} → {nameOf(game, entry.to)}</strong></div>
    {privateView && <label className="check-line"><input type="checkbox" checked={byName} onChange={e => update({ byName: e.target.checked })} />
      Contar por persona</label>}
    {byName ? <>
      <div className="chips">{eligible.map(p => {
        const n = voters.filter(id => id === p.id).length;
        const weight = voteWeight(game, p);
        return <button key={p.id} className="chip" type="button" aria-pressed={n > 0} onClick={() => toggleVoter(p)}>
          {!!n && <Check size={15} />}{!p.alive && <Ghost size={15} />}{p.name}
          {p.banshee && !p.alive ? ' · ' + n + '/2' : weight === 1 ? '' : ' · ' + weight}
        </button>;
      })}</div>
      <strong>Total · {votes} votos</strong>
      {tally.evilOnly && <p className="inline-note">Legión activa. Solo votaron malvados y el total cuenta como cero.</p>}
    </> : <><div className="vote-counter">
      <button type="button" className="icon-button" aria-label="Restar voto" disabled={(votes ?? 0) <= minimum}
        onClick={() => update({ votes: String(votes - 1) })}><Minus size={18} /></button>
      <Field label="Total de votos">
        <input type="number" min={minimum} max={maximum} step="1" inputMode="numeric"
          placeholder="Pendiente" value={draft.votes} onChange={e => update({ votes: e.target.value })} />
      </Field>
      <button type="button" className="icon-button" aria-label="Sumar voto" disabled={votes >= maximum}
        onClick={() => update({ votes: String((votes ?? 0) + 1) })}><Plus size={18} /></button>
    </div>
    {!!stats.ghosts.length && <div className="ballot-ghosts">
      <small>Opcional · Marca los votos fantasma que quieras descontar</small>
      <div className="chips">{stats.ghosts.map(p => {
        const marked = ghostVoters.includes(p.id);
        return <button type="button" key={p.id} className="chip" aria-pressed={marked} onClick={() =>
          update({ ghostVoters: marked ? ghostVoters.filter(id => id !== p.id) : [...ghostVoters, p.id] })}>
          {marked ? <Check size={16} /> : <Ghost size={16} />}{p.name}</button>;
      })}</div>
    </div>}
    </>}
    <Warnings items={problems} />
    <div className="actions">
      <Button icon={Check} variant="primary" type="submit" disabled={busy || votes == null || !!problems.length}>Registrar votos</Button>
      <Button disabled={busy} onClick={async () => {
        setBusy(true);
        if (entry.votesSkipped || await change('Omitió el recuento', state => skipVote(state, entry.id))) {
          close();
          window.scrollTo(0, 0);
        }
        setBusy(false);
      }}>{entry.votesSkipped ? 'Cancelar' : 'Omitir recuento'}</Button>
      {!entry.butcher && !entry.votesSkipped && <Button onClick={close} disabled={busy}>Dejar pendiente</Button>}
    </div>
  </form>;
}

function NominationRow({ game, entry, change, onOpen, current }) {
  const [editing, setEditing] = useState(false);
  const [votes, setVotes] = useState('');
  return <div className="nomination-row">
    <div className="split-heading"><strong>{nameOf(game, entry.from)} <ArrowRight size={13} /> {nameOf(game, entry.to)}</strong>
      <Badge tone={entry.votes == null && !entry.votesSkipped ? 'warning' : ''}>{entry.pardoned ? 'Sin efecto' : entry.triggered ? 'Interrumpida' : entry.votesSkipped ? 'Recuento externo' : entry.votes == null ? 'Sin total' : `${entry.votes} votos`}</Badge></div>
    {!!entry.ghostVoters?.length && <small>Votos fantasma · {entry.ghostVoters.map(id => nameOf(game, id)).join(', ')}</small>}
    {!!entry.publicDeaths?.length && <small>Murió · {entry.publicDeaths.map(id => nameOf(game, id)).join(', ')}</small>}
    {entry.evilOnly && <small>Legión · Solo votaron malvados</small>}
    {!!entry.voterIds?.length && <small>Votaron · {entry.voterIds.map(id => nameOf(game, id)).join(', ')}</small>}
    {editing ? <form className="inline-form" onSubmit={async e => {
      e.preventDefault();
      if (await change('Corrigió el total de votos', state => {
        amendEvent(state, entry.id, { votes: votes === '' ? null : Number(votes) });
      })) setEditing(false);
    }}><Field label="Total de votos"><input min={game.seats.some(p => p.role === 'thief') ? -1 : entry.ghostVoters?.length ?? 0}
        max={ballotLimit(game, entry)} step="1" type="number" inputMode="numeric" value={votes} onChange={e => setVotes(e.target.value)} /></Field>
      <Button icon={Check} type="submit">Aplicar</Button></form> : !entry.triggered && !entry.pardoned && !current && <Button icon={entry.votes == null ? Plus : CircleDot}
      onClick={onOpen ?? (() => { setVotes(entry.votes ?? ''); setEditing(true); })}>
      {entry.votes == null ? 'Añadir total' : 'Cambiar total'}</Button>}
  </div>;
}
