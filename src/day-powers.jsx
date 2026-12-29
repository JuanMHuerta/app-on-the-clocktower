import { useState } from 'react';
import { Check, ChevronRight, Eye, Minus, Plus } from 'lucide-react';
import { roleName, rolesFor, TEAMS } from './content.js';
import { isMinion, truthMode } from './abilities.js';
import { dayActions, dayProblem, performDay } from './day-actions.js';
import { findSeat, impaired } from './state.js';
import { Badge, Button, Field, Modal, RoleIcon, SeatSelect, Warnings } from './ui.jsx';
import { usePending } from './pending.js';

export function DayPowers({ game, change, reveal }) {
  const actions = dayActions(game);
  const [window, setWindow, clear] = usePending(`vigilia/day-ability/${game.id}/${game.round}`, {});
  const selected = actions.find(a => a.id === window.id);
  function close() { setWindow({ id: '' }); clear(); }
  if (!actions.length) return null;
  return <section className="panel content-panel day-powers">
    <div className="split-heading"><h2>Habilidades del día</h2><Badge>Privado</Badge></div>
    <div className="ability-list">{actions.map(action =>
      <button className="ability-choice" key={action.id} onClick={() => setWindow({ id: action.id })}>
        <RoleIcon role={action.kind} />
        <span><strong>{action.title}</strong><small>{action.label}</small></span>
        {action.urgent && <Badge tone="warning">Pendiente</Badge>}
        <ChevronRight size={16} aria-hidden="true" />
      </button>)}</div>
    {selected && <DayPower key={selected.id} game={game} action={selected} change={change} onClose={close} reveal={reveal} />}
  </section>;
}

function DayPower({ game, action, change, onClose, reveal }) {
  const { kind, actor, label, title, options, message, flag, previous } = action;
  const [draft, update, clear, error] = usePending(`vigilia/day-input/${game.id}/${game.round}/${action.id}`, {
    note: '', other: '', answer: '', correct: previous?.correct ?? false, count: 0, guesses: [], target: '',
  });
  const [busy, setBusy] = useState(false);
  const mode = truthMode(game, actor, kind);
  const problem = dayProblem(game, action, draft);
  const target = findSeat(game, draft.target);
  const warnings = [error, actor && impaired(game, actor) && 'Comprueba la ebriedad o el veneno antes de resolver.',
    mode === 'false' && ['artist', 'savant', 'fisherman', 'amnesiac', 'puzzlemaster'].includes(kind) &&
      (kind === 'savant' ? 'Vortox activo. Las dos afirmaciones deben ser falsas.' : 'Vortox activo. La información debe ser falsa.'),
    ['mutant', 'cerenovus', 'vizier', 'butcher'].includes(kind) && 'La ejecución quedará registrada para este día.',
    kind === 'puzzlemaster' && target && (actor.link === target.id ? 'Acertó. Indica el demonio.' : 'Falló. Señala a otra persona.'),
  ].filter(Boolean);
  const payload = {
    beggar: { title: TEAMS[target?.team], lines: [target?.name] },
    savant: { title: 'Tus dos pistas', lines: [draft.note, draft.other] },
    artist: { title: draft.answer }, fisherman: { title: draft.note }, amnesiac: { title: draft.other },
    puzzlemaster: { title: findSeat(game, draft.response)?.name },
  }[kind];
  function guess(index, fields) {
    update({ guesses: draft.guesses.map((g, i) => i === index ? { ...g, ...fields } : g) });
  }
  return <Modal title={label} onClose={onClose}>
    <div className="section-label"><RoleIcon role={kind} /> {title} · {roleName(kind)}</div>
    <p>{action.prompt}</p>
    <Warnings items={warnings} />
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      if (problem || busy) return;
      setBusy(true);
      const ok = await change('Registró ' + roleName(kind), state => performDay(state, action.id, draft));
      if (ok) { clear(); onClose(); } else setBusy(false);
    }}>
      {kind === 'damsel' && <Field label="Esbirro que apuesta"><SeatSelect value={draft.minion} seats={game.seats.filter(isMinion)} onChange={minion => update({ minion })} /></Field>}
      {options && <Field label="Persona elegida"><SeatSelect value={draft.target} seats={options} onChange={target => update({ target })} /></Field>}
      {kind === 'matron' && <Field label="Segundo asiento"><SeatSelect value={draft.second} seats={options.filter(p => p !== target)} onChange={second => update({ second })} /></Field>}
      {kind === 'puzzlemaster' && <Field label="Señalar a"><SeatSelect value={draft.response} seats={game.seats} onChange={response => update({ response })} /></Field>}
      {kind === 'juggler' && <>
        {draft.guesses.map((g, i) => <div key={i} className="night-plan">
          <Field label={'Persona ' + (i + 1)}><SeatSelect seats={game.seats} value={g.target} onChange={target => guess(i, { target })} /></Field>
          <Field label={'Personaje ' + (i + 1)}><select value={g.role} onChange={e => guess(i, { role: e.target.value })}>
            <option value="">Elige un personaje</option>
            {rolesFor(game).map(id => <option key={id} value={id}>{roleName(id)}</option>)}
          </select></Field>
        </div>)}
        <div className="actions">
          <Button icon={Plus} disabled={draft.guesses.length >= 5} onClick={() => update({ guesses: [...draft.guesses, { role: '', target: '' }] })}>Añadir apuesta</Button>
          {!!draft.guesses.length && <Button icon={Minus} onClick={() => update({ guesses: draft.guesses.slice(0,-1) })}>Quitar última</Button>}
        </div>
      </>}
      {kind === 'yaggababble' && <Field label="Repeticiones en público" hint={actor.secret}><input type="number" min="0" step="1" value={draft.count} onChange={e => update({ count: Number(e.target.value) })} /></Field>}
      <Field label={message ?? 'Nota privada (opcional)'}>
        <textarea maxLength={500} value={draft.note} onChange={e => update({ note: e.target.value })} />
      </Field>
      {['savant', 'amnesiac'].includes(kind) && <Field label={kind === 'savant' ? 'Segunda afirmación' : 'Pista para mostrar'}>
        <textarea maxLength={500} value={draft.other} onChange={e => update({ other: e.target.value })} />
      </Field>}
      {kind === 'artist' && <Field label="Respuesta"><select value={draft.answer} onChange={e => update({ answer: e.target.value })}>
        <option value="">Elige una respuesta</option>{['Sí', 'No', 'No lo sé'].map(s => <option key={s}>{s}</option>)}
      </select></Field>}
      {flag && <label className="check-line"><input type="checkbox" checked={draft.correct} onChange={e => update({ correct: e.target.checked })} />{flag}</label>}
      {rolesFor(game).includes('mathematician') && actor && <label className="check-line">
        <input type="checkbox" checked={!!draft.abnormal} onChange={e => update({ abnormal: e.target.checked })} />Falló por otra habilidad
      </label>}
      {payload && <Button icon={Eye} disabled={!!problem || !payload.title?.trim()} onClick={() => reveal(payload, action.id)}>Mostrar respuesta</Button>}
      <div className="actions">
        <Button onClick={onClose}>Volver</Button>
        <Button icon={Check} type="submit" variant="primary" disabled={!!problem || busy}>Registrar habilidad</Button>
      </div>
    </form>
  </Modal>;
}
