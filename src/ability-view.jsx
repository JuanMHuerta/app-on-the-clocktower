import { Check, Eye, MinusCircle, SkipForward, BatteryCharging, ArrowDown } from 'lucide-react';
import { plannedCue, plannedLink } from './prep.js';
import { ROLES, roleName, rolesFor } from './content.js';
import { nameOf } from './model.js';
import { resolveNight } from './rules.js';
import { usePending } from './pending.js';
import { effectLabels, findSeat } from './state.js';
import { nightTask } from './night-tasks.js';
import { clueWarnings, nightAnswer } from './night-answers.js';
import { answerText, nightCards } from './night-cards.js';
import { replacementOptions, taskProblem } from './powers.js';
import { suggestedBluffs } from './setup.js';
import { Bluffs, MayorRedirectPicker, RecordedNightTable, RolePresence, RolePicker, TableCircle } from './table.jsx';
import { nightLinks } from './night-arrows.jsx';
import { Badge, Button, Field, RoleIcon, SeatSelect, Warnings } from './ui.jsx';

function TaskField({ game, field, value, change }) {
  const { key, label, type, options, optional } = field;
  if (key === 'redirect') return <MayorRedirectPicker seats={options.map(id => findSeat(game, id))} value={value} onChange={change} />;
  if (type === 'role') return <RolePicker label={label} roles={options} value={value} onChange={change} />;
  if (type === 'person') return <Field label={label}>
    <SeatSelect value={value} seats={options.map(id => findSeat(game, id))} onChange={change} blank={optional ? 'Nadie' : undefined} />
  </Field>;
  if (type === 'text') return <Field label={label}><input maxLength={350} value={value ?? ''} onChange={e => change(e.target.value)} /></Field>;
  return <Field label={label}><select value={value || ''} onChange={e => change(e.target.value)}>
    <option value="">Elige una opción</option>
    {options.map((id, i) => <option key={id} value={id}>{field.labels[i]}</option>)}
  </select></Field>;
}

function Replacements({ task, game, draft, update }) {
  const { rows, eligible } = replacementOptions(game, task, draft);
  function map(key, values) {
    const mapping = draft.mapping ?? {};
    update({ mapping: { ...mapping, [key]: { ...mapping[key], ...values } } });
  }
  return <>
    {task.group === 'replace' && <Field label="Grupo que cambia">
      <select value={draft.groupType ?? 'minion'} onChange={e => update({ groupType: e.target.value, mapping: {} })}>
        <option value="minion">Esbirros</option><option value="demon">Demonio</option>
      </select>
    </Field>}
    {rows.map(({ key, seat, type }, i) => <div key={key} className="night-plan">
      {!seat && <Field label={'Esbirro ' + (i + 1)}>
        <SeatSelect seats={eligible} value={draft.mapping?.[key]?.target} onChange={target => map(key, { target })} />
      </Field>}
      <Field label={seat?.name || 'Personaje'}>
        <select value={draft.mapping?.[key]?.role ?? seat?.role ?? ''} onChange={e => map(key, { role: e.target.value })}>
          <option value="">Elige un personaje</option>
          {rolesFor(game).filter(id => ROLES[id].type === type).map(id => <option key={id} value={id}>{roleName(id)}</option>)}
        </select>
      </Field>
    </div>)}
  </>;
}

export function ShowCards({ cards, show }) {
  return cards.map(({ label, payload, recipientId }, i) => recipientId || (payload.roles && label === 'Coartadas')
    ? <Button key={recipientId ?? i} icon={Eye} onClick={() => show(payload, recipientId)}>
      {recipientId ? label : 'Mostrar coartadas'}</Button>
    : <button key={i} type="button" className="show-card" onClick={() => show(payload)}>
    <span><small>{label}</small><strong>{[label !== payload.title && payload.title, ...payload.lines ?? []].filter(Boolean).join(' · ') || label}</strong></span>
    <span><Eye size={18} />Mostrar</span>
  </button>);
}

export function individualBluffs(game, input) {
  return Object.entries(input.bluffsBySeat ?? {}).map(([id, roles]) =>
    `${nameOf(game, id)} · ${roles.map(roleName).join(' · ')}`);
}

export function actionSummary(game, input) {
  return [
    input.pass && 'Sin usar la habilidad', input.charge && 'Cargó sin atacar',
    input.targets?.length && input.targets.map(id => nameOf(game, id)).join(' · '),
    input.role && [input.role, input.secondRole].filter(Boolean).map(roleName).join(' · '),
    input.secondary && nameOf(game, input.secondary),
    input.answer != null && 'Respuesta · ' + answerText(game, input.answer),
    input.override, input.message,
    input.bluffs?.length && 'Coartadas · ' + input.bluffs.map(roleName).join(' · '),
    ...individualBluffs(game, input),
    input.abnormal && 'Funcionamiento anómalo', input.note,
  ].filter(Boolean);
}

const specialHints = {
  setup_link: 'Elige el vínculo que quedó pendiente en la preparación.',
  arbitrary: 'La Bruja del pozo creó un demonio. Elige cualquier número de víctimas, incluso ninguna.',
  pukka_delay: 'No despiertes al Pukka. Resuelve solo el veneno anterior.',
  shabaloth_return: 'No despiertes al Shabaloth. Puedes devolver a la vida a alguien que eligió anoche.',
  lunatic_attack: 'Simula la elección del Pukka y comunícala al demonio antes de su turno.',
  notify: 'Muestra el mensaje en privado y vuelve al asistente.',
};

export function PowerStep({ game, alerts, step, change, reveal, next, previous, onRecorded }) {
  const { kind } = step;
  const entry = game.nightActions[step.id];
  const saved = entry?.status === 'recorded';
  const initial = nightTask(game, step);
  const plan = plannedCue(game, step) ?? plannedLink(game, step) ?? (initial.preset?.length ? { targets: initial.preset } : null);
  const [draft, update, clear, pendingError] = usePending(`vigilia/night/${game.id}/${game.round}/${step.id}`, {
    targets: initial.preset ?? [], answer: null, note: '', override: '',
    bluffs: initial.bluffs && !initial.snitchRecipients ? suggestedBluffs(initial.bluffs, game.setup[kind + 'Bluffs']) : [],
    ...(initial.snitchRecipients && { bluffsBySeat: Object.fromEntries(initial.snitchRecipients.map(seat => [
      seat.id, suggestedBluffs(initial.bluffs, game.setup.snitchBluffsByRole?.[seat.role] ?? game.setup.snitchBluffs),
    ])) }),
    ...plan,
  });
  const task = nightTask(game, step, draft);
  const { actor, chosen, count } = task;
  const title = step.title ?? roleName(kind);
  const icon = ROLES[kind] ? kind : actor?.role;
  const answer = nightAnswer(game, task);
  const keyAnswer = answer?.options.includes(draft.answer) ? draft.answer :
    answer?.options.length === 1 ? answer.options[0] : null;
  const input = {
    ...draft, answer: draft.override.trim() ? null : keyAnswer,
    note: draft.note.trim(), override: draft.override.trim(), targets: chosen.map(p => p.id),
  };
  const allowedBluffs = value => [...new Set((value ?? []).filter(id => task.bluffs.includes(id)))];
  if (task.snitchRecipients) {
    delete input.bluffs;
    input.bluffsBySeat = Object.fromEntries(task.snitchRecipients.map(seat =>
      [seat.id, allowedBluffs(draft.bluffsBySeat?.[seat.id])]));
  } else if (task.bluffs) input.bluffs = allowedBluffs(input.bluffs);
  for (const field of task.fields) {
    if (field.type === 'person' && !field.optional && field.options.length === 1) input[field.key] = field.options[0];
  }
  const warnings = [...clueWarnings(game, step, task, input), pendingError].filter(Boolean);
  const problem = taskProblem(game, task, input);
  const cards = nightCards(game, task, input);
  const answerRequired = answer && input.answer == null && !input.override;
  const targets = input.targets;
  const canPass = task.player && !task.variable;
  function choose(targets) {
    return update({ targets, answer: null, secondary: '', redirect: '', override: '', life: {} });
  }
  function pick(p) {
    const id = p.id;
    choose(targets.includes(id) ? targets.filter(t => t !== id) :
      [...targets.slice(0, Math.max(0, count - 1)), id]);
  }
  function ask() {
    const options = game.seats.map(p => ({ name: p.name, eligible: task.seats.includes(p) }));
    reveal({ title: task.label, options, targetCount: count }, step.id,
      indices => choose(indices.map(i => game.seats[i].id)));
  }
  async function record(method) {
    const status = method === 'skip' ? 'skipped' : 'recorded';
    const value = method === 'skip' ? {} : method === 'save' ? input :
      { [method]: true, targets: [], note: input.note, abnormal: input.abnormal };
    if (await change((method === 'skip' ? 'Omitió ' : 'Registró ') + title,
      state => resolveNight(state, step, value, status))) {
      clear();
      onRecorded();
    }
  }
  const results = game.events.findLast(e => e.type === 'nightAction' && e.round === game.round && e.step.id === step.id);
  return <>
    {saved && entry.input.targets?.length ?
      <RecordedNightTable seats={game.seats} actor={step.actor}
        source={nightTask(game, step, entry.input).picker?.id} input={entry.input} />
      : !saved && count > 0 ?
        <TableCircle seats={game.seats} roles actor={step.actor}
          links={nightLinks(task.picker?.id ?? step.actor, targets, input.redirect)}
          selected={targets} numberSelection={count > 1} onPick={pick} allowed={task.seats.map(p => p.id)} label="Elegir objetivos">
          <small>{targets.length}/{count}</small>
          <strong>{chosen.map(p => p.name).join(' · ') || 'Elige'}</strong>
        </TableCircle>
      : <TableCircle seats={game.seats} roles actor={step.actor}>
        <strong>{title}</strong>
      </TableCircle>}
    <section key={step.id} className="panel content-panel step-panel">
    <div className="step-title">
      <RoleIcon role={icon} size={24} />
      <div><div className="section-label">{actor ? 'Despierta · ' + title : 'Narrador'}</div>
        <h2>{kind === 'snitch' ? 'Despierta a los esbirros' : actor ? actor.name : title}</h2></div>
      {entry && <Badge tone={saved ? 'green' : 'warning'}>{saved ? 'Registrado' : 'Omitido'}</Badge>}
    </div>
    {saved ? <div className="recorded">
      {[...actionSummary(game, entry.input), ...results?.changes ?? []].map((text, i) => <p key={i}>{text}</p>)}
      <div className="step-controls"><Button onClick={previous}>Anterior</Button><Button variant="primary" icon={ArrowDown} onClick={next}>Siguiente</Button></div>
    </div> : <>
      <p className="ability-hint">{specialHints[kind] ?? ROLES[kind]?.prompt}</p>
      {task.picker && task.picker !== actor && <strong>Decide · {task.picker.name}</strong>}
      {task.day && <p>{[task.day.note, task.day.targets?.map(id => nameOf(game, id)).join(' · '),
        task.day.correct != null && (task.day.correct ? 'Se cumple' : 'No se cumple')].filter(Boolean).join(' · ')}</p>}
      {kind === 'pukka' && actor.previous && <p>Veneno anterior · {nameOf(game, actor.previous)}</p>}
      {kind === 'snitch' && <p>Uno por uno · {game.seats.filter(p => ROLES[p.role]?.type === 'minion' &&
        p.role !== 'marionette').map(p => p.name).join(' · ') || 'Nadie'}</p>}
      {kind === 'lunatic' && <p>Cree ser {roleName(actor.believed)}.</p>}
      <Warnings items={[...alerts, ...warnings]} />
      {plan && <div className="split-heading">
        <p>Bolsa · {plan.role ? roleName(plan.role) : plan.targets.map(id => nameOf(game, id)).join(' · ')}</p>
        {(plan.role ? draft.role !== plan.role : plan.targets.join('/') !== targets.join('/')) &&
          <Button onClick={() => update({ ...plan, answer: null, override: '' })}>Restaurar plan</Button>}
      </div>}
      {count > 0 && <>
        <div className="split-heading night-target-heading">
          <h3>{task.label}</h3>{canPass && <Button icon={Eye} onClick={ask}>Pasar al jugador</Button>}
        </div>
        {!task.player && chosen.length > 0 && <details className="drawer"><summary>Detalles privados de las personas señaladas</summary>
          <ul className="night-targets" aria-label="Personas seleccionadas">{chosen.map(p =>
          <li key={p.id}><RoleIcon role={p.role} /><div><strong>{p.name} · {roleName(p.role)}</strong>
            <small>{[!p.alive && 'Muerto', ...effectLabels(game, p)].filter(Boolean).join(' · ')}</small></div></li>)}</ul></details>}
      </>}
      {task.fields.map(field => <TaskField key={field.key} game={game} field={field} value={input[field.key]} change={value => update({ [field.key]: value })} />)}
      {task.group && <Replacements task={task} game={game} draft={draft} update={update} />}
      {task.lifeChoices && chosen.map(p => <Field key={p.id} label={p.name}>
        <select value={draft.life?.[p.id] ?? ''} onChange={e => update({ life: { ...draft.life, [p.id]: e.target.value } })}>
          <option value="">Decisión privada</option><option value="live">Vivir</option><option value="die">Morir</option>
        </select>
      </Field>)}
      {task.snitchRecipients ? task.snitchRecipients.map(seat => <div className="night-plan" key={seat.id}>
        <h3>Coartadas · {seat.name}</h3>
        <Bluffs label={'Coartadas · ' + seat.name} value={input.bluffsBySeat[seat.id]} options={task.bluffs}
          onChange={bluffs => update({ bluffsBySeat: { ...input.bluffsBySeat, [seat.id]: bluffs } })} />
      </div>) : task.bluffs && <><h3>Coartadas</h3><Bluffs label={'Coartadas · ' + title} value={input.bluffs} options={task.bluffs} onChange={bluffs => update({ bluffs })} /></>}
      {answer && <div className="answer-box">
        <h3>{answer.label}</h3>
        {answer.help && <p>{answer.help}</p>}
        {answer.options.length > 0 ? <div className="clue-choices">{answer.options.map(value =>
          <button className="chip" key={value} aria-pressed={input.answer === value} onClick={() => update({ answer: value, override: '' })}>
            {ROLES[value] && <RoleIcon role={value} />}{answerText(game, value)}<RolePresence role={value} />
          </button>)}</div> : <p>Escribe una respuesta manual para esta combinación.</p>}
      </div>}
      <ShowCards cards={cards} show={(payload, recipientId) => reveal(payload, step.id, null, recipientId)} />
      {rolesFor(game).includes('mathematician') && actor && kind !== 'notify' && <label className="check-line">
        <input type="checkbox" checked={!!draft.abnormal} onChange={e => update({ abnormal: e.target.checked })} />Falló por otra habilidad
      </label>}
      <details className="drawer" open={!!draft.override || undefined}><summary>Nota o respuesta manual</summary>
        <Field label="Texto para mostrar"><input value={draft.override} onChange={e => update({ override: e.target.value })} maxLength={200} /></Field>
        <Field label="Nota privada"><input value={draft.note} onChange={e => update({ note: e.target.value })} maxLength={350} /></Field>
      </details>
      {task.optional && <Button icon={MinusCircle} onClick={() => record('pass')}>{task.passLabel ?? 'No usar esta noche'}</Button>}
      {task.charge && <Button icon={BatteryCharging} onClick={() => record('charge')}>Cargar sin atacar</Button>}
      {problem && !['Completa la elección de personas.'].includes(problem) && <small>{problem}</small>}
      <div className="step-controls">
        <Button icon={SkipForward} onClick={() => record('skip')}>Omitir</Button>
        <Button variant="primary" icon={Check} disabled={!!(problem || answerRequired)} onClick={() => record('save')}>
          {task.useLabel ?? (warnings.length ? 'Registrar con avisos' : 'Siguiente')}
        </Button>
      </div>
    </>}
  </section></>;
}
