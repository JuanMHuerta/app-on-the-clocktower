import { useRef, useState } from 'react';
import { ArrowRight, Check, CircleDot, Crosshair, Edit3, Ghost, Minus, Moon, Sparkles, NotebookPen, Plus, Skull, Swords, Vote, LockKeyhole, Undo2 } from 'lucide-react';
import { TravellerPanel } from './traveller-view.jsx';
import { dayActions } from './day-actions.js';
import { DayPowers } from './day-powers.jsx';
import { ballotOptions, bishopNeedsNomination, countBallot, narrator, presiding, voteWeight } from './ballots.js';
import { allowsDeadNominees, isTraveller } from './scripts.js';
import { roleName, rolesFor } from './content.js';
import { amendEvent, nameOf } from './model.js';
import { activeRole, ballotLimit, canSurviveExecution, protection, event, execute, executions, findSeat, impaired, kill, nominate, nominationOptions, nominationWarnings, pendingVoteProblems, recordVote, voteStats, playersAlive, scenes, skipVote, slay, voteStanding } from './rules.js';
import { Badge, Button, Field, Modal, SeatSelect, Warnings } from './ui.jsx';
import { usePending } from './pending.js';

import { MarkedTable, TableCircle, ghostLabel } from './table.jsx';
import { SeatEditor } from './grimoire.jsx';
import { DayClock, stopClock } from './timer.jsx';

const modeLabels = { nomination: 'Nominación', execution: 'Ejecución', death: 'Muerte', note: 'Evento', inspect: 'Asientos' };
const modeIcons = { nomination: Vote, death: Skull, note: NotebookPen, inspect: Edit3 };
const initial = { from: '', to: '', register: false, note: '' };

export function DayView({ game, change, advance, onPrivate, reveal, onUndoNomination, recordNominationVotes, onRecordingChange, busy }) {
  const dayEvents = scenes(game);
  const voting = game.dayStage === 'voting' || dayEvents.some(e => e.type === 'nomination');
  const [powersOpen, setPowersOpen] = useState(false);
  const [shotOpen, setShotOpen] = useState(false);
  const [savingRecording, setSavingRecording] = useState(null);
  const [pending, saveDraft, , pendingError] = usePending(`vigilia/day/${game.id}/${game.round}`, {});
  const stats = voteStats(game);
  const standing = voteStanding(game);
  const executed = executions(game).length;
  const closed = executed > 0 && !(executed === 1 && dayEvents.some(e => e.butcher && e.type === 'nomination'));
  const dead = game.seats.filter(p => !p.alive);
  const privateTable = !onPrivate;
  const [editing, setEditing] = useState(null);
  const selected = findSeat(game, editing);

  async function openVoting() {
    if (await change('Abrió las nominaciones', state => {
      stopClock(state);
      state.dayStage = 'voting';
      event(state, 'nominationsOpened', {});
    })) saveDraft({ mode: 'nomination' });
  }

  async function changeRecording(e) {
    const enabled = !e.target.checked;
    setSavingRecording(enabled);
    try {
      await onRecordingChange(enabled);
    } finally {
      setSavingRecording(null);
    }
  }

  const extras = <>
    <TravellerPanel game={game} change={change} day />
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
    </section>}
  </>;
  return <section className="page-block day-play" aria-label={onPrivate ? 'Vista pública' : 'Acciones del día'}>
    <DayWorkspace game={game} stats={stats} standing={standing} change={change} onPrivate={onPrivate} voting={voting}
      pending={pending} saveDraft={saveDraft} pendingError={pendingError} recordNominationVotes={recordNominationVotes}
      savingRecording={savingRecording !== null}
      onSeat={privateTable ? seat => setEditing(seat.id) : undefined} extras={extras}
      actions={<>
        {advance && closed && <div className="day-next"><Button icon={Moon} variant="primary" onClick={advance}>Empezar la noche</Button></div>}
        {!closed && !voting && <Button icon={Vote} onClick={openVoting}>Abrir nominaciones</Button>}
        {(game.hasSlayer ?? rolesFor(game).includes('slayer')) && <Button icon={Crosshair}
          onClick={() => setShotOpen(true)} disabled={!stats.living}>Disparo</Button>}
        {privateTable && dayActions(game).length > 0 && <Button icon={Sparkles}
          onClick={() => setPowersOpen(true)}>Poderes del día</Button>}
        {onUndoNomination && <Button icon={Undo2} onClick={onUndoNomination}>Deshacer nominación</Button>}
        {advance && !closed && <Button icon={Moon} onClick={advance}>Cerrar el día</Button>}
      </>}
      recording={<label className="check-line day-recording">
        <input type="checkbox" checked={!(savingRecording ?? recordNominationVotes)} disabled={busy || savingRecording !== null} onChange={changeRecording} />
        <span>Solo registrar nominaciones <small>Toda la sesión</small></span>
      </label>}
    />
    {privateTable && <DayPowers open={powersOpen} game={game} change={change} reveal={reveal} onClose={() => setPowersOpen(false)} />}
    {selected && privateTable && <SeatEditor seat={selected} game={game} onClose={() => setEditing(null)} change={change} />}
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

function DayWorkspace({ actions, recording, extras, game, stats, standing, change, onPrivate, onSeat, voting,
  pending, saveDraft, pendingError, recordNominationVotes, savingRecording }) {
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
  const canNominate = voting && !closed;
  const privateAction = !onPrivate && ['inspect', 'death', 'note'].includes(pending.mode);
  const mode = pending.mode === 'execution' && !staleExecution ? 'execution' :
    privateAction ? pending.mode : canNominate ? 'nomination' : 'inspect';
  const draftKey = mode;
  // Recover drafts saved before actions had independent fields.
  const legacy = !onPrivate && !pending.mode && 'from' in pending;
  const saved = pending[draftKey] ?? (mode === 'nomination' && pending.publicNomination || (legacy ? pending : {}));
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
  const candidates = game.seats.filter(p => !isTraveller(p) && (p.alive || allowsDeadNominees(game)) && (!extra || extra.to === p.id));
  const nominationProblems = mode === 'nomination' && from && target ? nominationWarnings(game, draft.from, draft.to, null) : [];
  const warnings = [
    ...nominationProblems,
    mode === 'death' && target && !target.alive && 'La persona ya está muerta.',
    pendingError,
  ].filter(Boolean);
  const valid = mode === 'note' ? draft.note.trim() : target &&
    (mode !== 'nomination' || (from && !nominationProblems.length)) &&
    (mode !== 'execution' || !closed && (!draft.manual || candidates.includes(target))) &&
    (mode !== 'death' || target.alive);

  async function submit(e) {
    e.preventDefault();
    if (submitting || !valid) return;
    setSubmitting(true);
    const saved = await change(`Registró ${modeLabels[mode].toLowerCase()}`, state => {
      const before = state.events.length;
      if (mode === 'execution') {
        if (!draft.manual && voteStanding(state).nominee !== target.id) throw new Error('Revisa el resultado de la votación.');
        stopClock(state);
        const replacement = !onPrivate && draft.scapegoat && activeRole(state, 'scapegoat');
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

  const scapegoat = mode === 'execution' && !onPrivate && activeRole(game, 'scapegoat');
  const executionForm = mode === 'execution' && <>
      <h2>{draft.manual ? 'Ejecución manual' : 'Ejecutar a ' + target.name}</h2>
      {draft.manual && <>
        <Field label="Persona ejecutada" hint="Puedes registrar la ejecución sin anotar nominaciones ni votos.">
          <SeatSelect seats={candidates} value={draft.to} onChange={to => update({ to, survives: false, scapegoat: false })} />
        </Field>
        {onPrivate && <small>Abre el grimorio para resolver habilidades antes de confirmar.</small>}
        {block && <p>En el bloque · {nameOf(game, block)} ({standing.high} votos)</p>}
      </>}
      {!onPrivate && target && <p>{!draft.manual && standing.high + ' votos · '}{!target.alive ? 'Ya figura como muerto.' :
        protection(game, target, 'execution') || draft.survives ? 'Sobrevivirá a la ejecución.' : 'Se registrará su muerte.'}</p>}
      {target && scapegoat && scapegoat.team === target.team && !extra && <label className="check-line">
        <input type="checkbox" checked={!!draft.scapegoat} onChange={e => update({ scapegoat: e.target.checked, survives: false })} />
        Ejecutar al Chivo expiatorio · {scapegoat.name}
      </label>}
      {!onPrivate && target?.alive && !draft.scapegoat && canSurviveExecution(game) && !protection(game, target, 'execution') && <label className="check-line">
        <input type="checkbox" checked={!!draft.survives} onChange={e => update({ survives: e.target.checked })} />
        Sobrevive por una habilidad
      </label>}
      <form className="actions" onSubmit={submit}>
        <Button onClick={() => switchMode(canNominate ? 'nomination' : 'inspect')}>Cancelar</Button>
        <Button icon={Swords} variant="primary" type="submit" disabled={submitting || !valid}>Registrar ejecución</Button>
      </form>
  </>;

  const paired = mode === 'nomination';
  const prompt = paired ? from ? '¿A quién nomina?' : '¿Quién nomina?' : 'Elige el objetivo';
  const picking = paired || mode === 'death';
  const eligible = mode === 'nomination' ? (from ? nominees : nominators) :
    mode === 'death' ? playersAlive(game) : game.seats;
  async function pick(seat) {
    if (submitting || (paired && savingRecording)) return;
    if (paired && !from) update({ ...initial, from: seat.id });
    else if (paired) {
      setSubmitting(true);
      let nomination;
      const saved = await change('Registró nominación', state => {
        const before = state.events.length;
        nomination = nominate(state, from.id, seat.id, null, draft.register && !onPrivate);
        if (!recordNominationVotes && !nomination.triggered) skipVote(state, nomination.id);
        return state.events.slice(before).filter(entry => entry.type === 'death')
          .map(entry => `${nameOf(state, entry.player)} murió.`);
      });
      setSubmitting(false);
      if (saved && nomination) {
        if (!nomination.triggered && !nomination.votesSkipped) openVotes(nomination.id, draft);
        else saveDraft({ [draftKey]: initial, ballot: null });
        if (!nomination.votesSkipped) requestAnimationFrame(() => ballot.current?.scrollIntoView({ block: 'nearest' }));
      }
    }
    else {
      update({ to: seat.id, register: false });
      requestAnimationFrame(() => ballot.current?.scrollIntoView({ block: 'nearest' }));
    }
  }
  const selection = openBallot ? [openBallot.from, openBallot.to] : [from?.id, target?.id].filter(Boolean);
  let onPick, allowed;
  if (mode === 'inspect') onPick = onSeat;
  if (picking && !openBallot) {
    onPick = pick;
    allowed = eligible.map(p => p.id);
  }
  if (mode === 'execution' && draft.manual) {
    onPick = seat => update({ to: seat.id, survives: false, scapegoat: false });
    allowed = candidates.map(p => p.id);
  }

  return <section className="panel flow-table day-editor day-workspace">
      <MarkedTable seats={game.seats} voted={voted} block={block} roles={!onPrivate}
        arrowClass="nomination-arrows"
        links={voted.filter((entry, index) => entry.from !== entry.to &&
          voted.findIndex(other => other.from === entry.from && other.to === entry.to) === index)
          .map(({ from, to }) => ({ from, to }))}
        selected={selection} onPick={onPick} allowed={onPick && (submitting || paired && savingRecording) ? [] : allowed}>
        <DayClock game={game} change={change} voting={voting} />
      </MarkedTable>
      <div className="flow-info">
        <div className="day-counts">
          <div><strong>{stats.living}/{game.seats.length}</strong>Vivos</div>
          <div><strong>{closed ? '—' : stats.required}</strong>{!closed && standing.high != null ? 'Para superar' : 'Para ejecutar'}</div>
          <div><strong>{stats.available}</strong>Votos disponibles</div>
        </div>
        <div className="day-commands">
          {!closed && <Button icon={Swords} variant="primary" aria-label="Ejecución manual" aria-pressed={mode === 'execution'}
            onClick={() => {
              if (mode !== 'execution') switchMode('execution', { manual: true, to: standing.nominee || '' });
            }}>Ejecutar</Button>}
          {actions}
        </div>
        {recording}
        {!onPrivate && <div className="chips action-picker">{Object.entries(modeIcons).map(([key, Icon]) => key !== 'nomination' || canNominate ?
          <button type="button" className="chip" key={key} aria-pressed={mode === key} onClick={() => switchMode(key)}>
            <Icon size={17} />{modeLabels[key]}</button> : null)}</div>}
        <div className="day-work">
        {stats.voudon && <p className="inline-note">Votan el Vudú y los muertos. No se gastan fichas fantasma.</p>}
        {bishop && <p className="inline-note">Obispo en juego. Nomina el narrador.</p>}
        {!onPrivate && bishopNeedsNomination(game) &&
          <p className="inline-note">Falta nominar a alguien de la alineación opuesta al Obispo.</p>}
        {extra && <p className="inline-note">Nominación adicional del Carnicero. Basta con alcanzar el mínimo actual.</p>}
        {interruption && !extra && <div className="notice warning" role="status"><Swords size={18} aria-hidden="true" />
          <div><strong>{nameOf(game, interruption.player)} {interruption.survived ? 'sobrevivió a la ejecución.' : 'murió en la ejecución.'}</strong><div>La nominación se interrumpió.</div></div>
        </div>}
        {executionForm || (openBallot ? <VoteForm formRef={ballot} game={game} entry={openBallot} draft={pending.ballot?.id === openBallot.id ? pending.ballot : { votes: '', ghostVoters: [] }} stats={stats}
          change={change} update={fields => saveDraft({ ballot: { ...(pending.ballot?.id === openBallot.id ? pending.ballot : { votes: '', ghostVoters: [], id: openBallot.id }), ...fields } })}
          close={() => saveDraft({ ballot: null })} /> : <>
          {picking && <p className="day-selection-prompt">{!eligible.length ? 'Sin candidatos' : target ? 'Confirma la selección' : prompt}</p>}
          {picking && (from || target) && <div className="pair-line">
            <strong>{[from?.name, target?.name].filter(Boolean).join(' → ')}</strong>
            <button className="icon-button" aria-label="Corregir selección" onClick={() => update({
              ...initial, from: paired && target ? draft.from : '',
            })}><Undo2 size={17} /></button>
          </div>}
          <form ref={ballot} onSubmit={submit} className="form-stack">
            {onPrivate && paired && from && <small>Para resolver registros especiales, abre el grimorio antes de elegir el segundo asiento.</small>}
            {!onPrivate && mode === 'nomination' && from?.role === 'spy' && game.seats.some(p => p.role === 'virgin' && !p.used) &&
              <label className="check-line"><input type="checkbox" checked={draft.register} onChange={e => update({ register: e.target.checked })} /> El Espía registra como aldeano</label>}
            {mode === 'note' && <Field label="Descripción privada"><textarea value={draft.note} maxLength={500}
              onChange={e => update({ note: e.target.value })} /></Field>}
            <Warnings items={warnings} />
            {mode !== 'nomination' && (target || mode === 'note') && <div className="actions"><Button icon={Check} variant="primary" type="submit" disabled={submitting || !valid}>
              {warnings.length && !nominationProblems.length ? 'Registrar con avisos' : `Registrar ${modeLabels[mode].toLowerCase()}`}
            </Button></div>}
          </form>
        </>)}
        {!openBallot && (!interruption || extra) && (executed.length > 0 || voted.length > 0) && <div className="standing">
          <strong>{closed ? 'Ejecución' : 'En el bloque'}</strong>
          <span>{closed ? nameOf(game, executed.at(-1).player) : standing.nominee ? nameOf(game, standing.nominee) + ' · ' + standing.high + ' votos' :
            standing.incomplete ? 'Votos pendientes' : standing.external ? 'Recuento externo' : standing.tie ? 'Empate' : 'Sin candidato'}</span>
        </div>}
        {block && (!from || bishop) && !target && ['inspect', 'nomination'].includes(mode) &&
          <Button icon={onPrivate ? LockKeyhole : ArrowRight} onClick={() => {
            switchMode('execution', { to: standing.nominee });
          }}>Preparar ejecución</Button>}
        {extras}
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
      </div>
    </div>
  </section>;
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
