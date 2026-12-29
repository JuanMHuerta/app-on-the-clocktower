import { newId } from './id.js';
import { evilInfo, hiddenTeam, pickedGoon, truthMode } from './abilities.js';
import { useEffect, useState } from 'react';
import { ArrowDown, Check, ChevronDown, CircleHelp, Dices, Eye, ListOrdered, Moon, Plus, Repeat2, SkipForward, Sunrise, X } from 'lucide-react';
import { rolesFor, roleName, roleType, ROLES, SPECIAL, TEAMS } from './content.js';
import { nameOf, phaseLabel } from './model.js';
import { basicSteps, bluffsFor, deathFor, event, effectLabels, findSeat, guarded, impairmentCauses, impToymaker, infoKinds, information, nightSteps, pairTypes, previousExecutionDeath, registersAs, resolveNight, successorOptions, targetsFor, works } from './rules.js';
import { neighbors } from './state.js';
import { Badge, Button, Field, Modal, RoleIcon, SeatSelect, Warnings } from './ui.jsx';
import { TableCircle, Bluffs, RecordedNightTable, RoleCard } from './table.jsx';
import { nightLinks } from './night-arrows.jsx';
import { plannedInformation, suggestedBluffs } from './setup.js';

import { usePending } from './pending.js';
import { PowerStep } from './ability-view.jsx';
import { lunaticChoice, spyCard } from './night-cards.js';
import { clueLabel } from './night-answers.js';
import { preparedAlerts } from './prepared-alerts.js';

const answerStatuses = {
  truthful: { label: 'Veraz', Icon: Check },
  registration: { label: 'Falsa por registro', Icon: Repeat2 },
  herring: { label: 'Falsa por señuelo', Icon: Repeat2 },
  false: { label: 'Falsa', Icon: X },
  possible: { label: 'Por confirmar', Icon: CircleHelp },
};
const pairKinds = Object.keys(pairTypes);
const needsTarget = ['poisoner', 'monk', 'butler', 'imp', 'fortune_teller', 'ravenkeeper'];
const name = step => step.title || ({ minions: 'Esbirros', demon_info: 'Demonio' })[step.kind] || SPECIAL[step.kind]?.[0] || roleName(step.kind);
const instructions = {
  washerwoman: 'Señala a dos personas y muestra un aldeano.',
  librarian: 'Señala a dos personas y muestra un forastero, o muestra cero.',
  investigator: 'Señala a dos personas y muestra un esbirro.',
  poisoner: '¿A quién envenena?', imp: '¿A quién ataca?', monk: '¿A quién protege?',
  fortune_teller: '¿A quiénes consulta?', butler: '¿A quién elige como amo?',
  ravenkeeper: '¿De quién quiere saber el personaje?', chef: 'Parejas malvadas contiguas',
  empath: 'Vecinos vivos malvados', undertaker: 'Personaje del ejecutado',
};
export function answerLabel(value) {
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return clueLabel(value);
}


function randomChoice(game, step, targets) {
  if (!pairKinds.includes(step.kind)) return information(game, step, targets).choices.map(choice => ({ targets, ...choice }));
  const candidates = [];
  const seats = game.seats;
  for (let i = 0; i < seats.length; i++) {
    for (let j = i + 1; j < seats.length; j++) {
      const pair = [seats[i].id, seats[j].id];
      candidates.push(...information(game, step, pair).choices.filter(choice => choice.value !== 0).map(choice => ({ targets: pair, ...choice })));
    }
  }
  if (step.kind === 'librarian') candidates.push(...information(game, step, []).choices.map(choice => ({ targets: [], ...choice })));
  return candidates;
}

function impairmentWarning(game, step, actor, isInfo) {
  if (!actor || !(isInfo || needsTarget.includes(step.kind) || step.kind === 'spy')) return null;
  const death = step.kind === 'ravenkeeper' && deathFor(game, actor.id);
  const causes = death ? death.impairmentAtDeath ?? (death.impairedAtDeath ? ['unknown'] : []) : impairmentCauses(game, actor);
  if (!causes.length) return null;
  const details = {
    drunk: `Es el Borrachín y cree ser ${roleName(actor.believed)}.`,
    abilityDrunk: 'Tiene ebriedad por otra habilidad.',
    marionette: 'Es la Marioneta y cree ser ' + roleName(actor.believed) + '.',
    silenced: 'Tiene la habilidad anulada.',
    manualDrunk: death ? 'Tenía ebriedad al morir.' : 'Tiene ebriedad marcada.',
    poison: death ? 'Estaba bajo veneno al morir.' : 'Está bajo veneno.',
    unknown: 'Su habilidad ya estaba afectada al morir. El registro de esa muerte no incluye la causa.',
  };
  const guidance = step.kind === 'spy' ? 'Omite el grimorio.' : isInfo ? 'Puedes darle una respuesta falsa.' :
    'Registra su elección sin aplicar el efecto.';
  return [...causes.map(cause => details[cause]), guidance].join(' ');
}

function AnswerCard({ option, selected, onPick }) {
  const { Icon, label } = answerStatuses[option.status];
  const status = <small className={`answer-status ${option.status}`}><Icon size={13} aria-hidden="true" />{label}</small>;
  if (ROLES[option.value]) {
    return <RoleCard role={option.value} className="answer-option" selected={selected} onClick={onPick}>{status}</RoleCard>;
  }
  return <button type="button" className="answer-option" aria-pressed={selected} onClick={onPick}>
    <strong>{answerLabel(option.value)}</strong>{status}
  </button>;
}

function TargetDetails({ game, targets, pairType, choice }) {
  if (!targets.length) return null;
  return <ul className="night-targets" aria-label="Personas seleccionadas">{targets.map(id => {
    const seat = findSeat(game, id);
    const registration = pairType ? registersAs(game, seat).filter(role => ROLES[role].type === pairType) : [];
    const alternative = registration.some(role => role !== seat.role);
    const actualMatch = registration.includes(choice?.value) && choice.value === seat.role;
    const registeredMatch = registration.includes(choice?.value) && choice.status === 'registration';
    const registrationLabel = registeredMatch ? roleName(choice.value) : roleType(registration[0])?.toLowerCase();
    const details = [
      !seat.alive && 'Muerto',
      seat.believed && seat.believed !== seat.role && `Cree ser ${roleName(seat.believed)}`,
      ...effectLabels(game, seat),
      actualMatch && 'Coincide con el personaje real',
      alternative && `Puede registrar como ${registrationLabel}`,
    ].filter(Boolean);
    return <li key={id}>
      <RoleIcon role={seat.role} size={20} />
      <div><strong>{seat.name}</strong><span>{roleName(seat.role)}{seat.team && ` · ${TEAMS[seat.team]}`}</span>
        {!!details.length && <small>{details.join(' · ')}</small>}</div>
    </li>;
  })}</ul>;
}

function StepForm({ game, step, change, reveal, next, previous, onRecorded }) {
  const entry = game.nightActions[step.id];
  const [randomWarning, setRandomWarning] = useState('');
  const plan = plannedInformation(game, step);
  const planKey = plan ? `/${plan.answer}/${plan.targets.join('/')}` : '';
  const [draft, update, clear, pendingError] = usePending(`vigilia/night/${game.id}/${game.round}/${step.id}${planKey}`, {
    targets: [], bluffs: step.kind === 'demon_info' ? suggestedBluffs(bluffsFor(game), game.setup.bluffs) : [], answer: null, successor: '', redirect: '', notes: '', override: '',
    ...plan,
  });
  const actor = findSeat(game, step.actor);
  const toymaker = step.kind === 'imp' ? impToymaker(game) : null;
  const isInfo = infoKinds.includes(step.kind);
  const pair = pairKinds.includes(step.kind);
  const playerChooses = needsTarget.includes(step.kind);
  const demonInfo = step.kind === 'demon_info';
  const minionInfo = step.kind === 'minions';
  const { demons, minions, shownDemons, shownMinions } = evilInfo(game);
  const targetCount = pair || step.kind === 'fortune_teller' ? 2 : playerChooses ? 1 : 0;
  const seats = targetsFor(game, step);
  const tableSeats = playerChooses ? game.seats.map(({ id, name }) => ({ id, name })) : game.seats;
  const targets = [...new Set(draft.targets.filter(id => seats.some(seat => seat.id === id)))];
  const pool = isInfo ? information(game, step, targets) : null;
  const answerOptions = pool ? Object.keys(answerStatuses).flatMap(status => pool.choices.filter(option => option.status === status)) : [];
  const onlyChoice = pool?.choices.length === 1 && ['truthful', 'herring'].includes(pool.choices[0].status) ? pool.choices[0] : null;
  const usingPlan = plan && !draft.override.trim() && draft.answer === plan.answer &&
    targets.length === plan.targets.length && targets.every((id, i) => id === plan.targets[i]);
  const choice = draft.override.trim() ? null :
    pool?.choices.find(option => Object.is(option.value, draft.answer)) ?? (usingPlan ? null : onlyChoice);
  const target = findSeat(game, targets[0]);
  const canRedirect = step.kind === 'imp' && works(game, actor, 'imp') && works(game, target, 'mayor') && !guarded(game, target);
  const referenceTargets = step.kind === 'empath' ? neighbors(game, step.actor).map(seat => seat.id) :
    step.kind === 'undertaker' ? [previousExecutionDeath(game)?.player].filter(Boolean) : [];
  const referenceLabel = step.kind === 'empath' ? 'Vecinos vivos' : 'Muerte por ejecución';
  const attackVictim = canRedirect && draft.redirect ? draft.redirect : target?.id;
  const successors = step.kind === 'imp' && attackVictim === actor?.id && works(game, actor, 'imp') && !guarded(game, actor) ?
    successorOptions(game, actor.id) : [];
  const bluffs = bluffsFor(game);
  const validBluffs = demonInfo ? [...new Set(draft.bluffs.filter(id => bluffs.includes(id)))] : [];
  const wake = minionInfo ? minions : demonInfo ? demons : actor ? [actor] : [];
  const valid = (!targetCount || targets.length === targetCount || (step.kind === 'librarian' && choice?.value === 0)) &&
    (!isInfo || !!choice || !!draft.override.trim()) &&
    (!demonInfo || validBluffs.length === Math.min(bluffs.length, 3)) &&
    (successors.length < 2 || successors.includes(draft.successor));
  const saved = entry?.status === 'recorded';
  const ordered = nightSteps(game);
  const stepIndex = ordered.findIndex(value => value.id === step.id);
  const caution = ordered.slice(0, stepIndex).some(value =>
    value.kind === 'poisoner' && game.nightActions[value.id]?.status !== 'recorded');
  const lunatic = step.kind === 'imp' && lunaticChoice(game);
  const warnings = [
    step.kind === 'spy' && hiddenTeam(game) && 'La Cultivadora impide mostrar el grimorio.',
    usingPlan && !choice &&
      'La respuesta preparada ya no es válida. Revisa los efectos y elige otra respuesta.',
    isInfo && truthMode(game, actor, step.kind) === 'false' ?
      'Vortox activo. La información aldeana debe ser falsa.' : impairmentWarning(game, step, actor, isInfo),
    playerChooses && pickedGoon(game, actor, targets) && 'El Matón embriagará a quien lo eligió.',
    demonInfo && !shownMinions.length && 'No reveles esbirros si el grupo aún no debe conocerse.',
    pool?.uncertain && 'Revisa los efectos y personajes pendientes antes de mostrar una respuesta.',
    caution && 'El paso de veneno está pendiente u omitido. Confirma el estado antes de resolver.',
    (demonInfo || minionInfo) && game.seats.some(seat => !seat.role) && 'Hay personajes sin asignar. Revisa quién debe ver esta información.',
    step.kind === 'imp' && target && !target.role && 'El personaje del objetivo está sin registrar. Revisa si tiene una protección.',
    randomWarning,
    pendingError,
  ].filter(Boolean);

  function display() {
    if (draft.override.trim() && (isInfo || step.kind === 'custom')) {
      return { title: draft.override.trim(), plain: playerChooses };
    }
    if (pair && choice?.value === 0) return { title: '0' };
    if (choice) return {
      title: answerLabel(choice.value),
      lines: pair ? targets.map(id => nameOf(game, id)) : [],
      plain: playerChooses,
    };
    if (minionInfo) return { title: 'Demonio', lines: shownDemons.map(seat => seat.name) };
    if (step.kind === 'spy') return spyCard(game);
    if (['new_imp', 'scarlet_woman'].includes(step.kind)) return { title: 'Tu nuevo personaje', lines: [roleName(actor?.role)] };
    return null;
  }

  function record(status, pass = false) {
    const input = pass ? { targets: [], pass: true } : status === 'recorded' ? {
      targets: choice?.value === 0 ? [] : targets, bluffs: validBluffs, note: draft.notes.trim(), abnormal: !!draft.abnormal, override: draft.override.trim() || null,
      answer: choice?.value ?? null, answerStatus: choice?.status ?? null,
      successor: draft.successor, redirect: canRedirect ? draft.redirect : '',
      recipients: minionInfo ? minions.map(seat => seat.id) : demonInfo ? demons.map(seat => seat.id) : step.actor ? [step.actor] : [],
      shownPlayers: minionInfo ? shownDemons.map(seat => seat.id) : demonInfo ? shownMinions.map(seat => seat.id) : [],
    } : {};
    return change(`${status === 'skipped' ? 'Omitió' : 'Registró'} el paso ${name(step)}`,
      state => resolveNight(state, step, input, status)).then(ok => {
      if (ok) { clear(); onRecorded(); }
    });
  }

  function random() {
    const candidates = randomChoice(game, step, targets);
    if (!candidates.length) {
      setRandomWarning('No hay respuestas compatibles con los datos registrados.');
      return;
    }
    setRandomWarning('');
    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    update({ answer: selected.value, targets: selected.targets, override: '' });
  }

  const payload = display();
  const spy = step.kind === 'spy';
  const canShow = payload && (!spy || works(game, actor, 'spy'));
  function setTargets(next) {
    return update({ targets: next, answer: null, redirect: '', successor: '', override: '' });
  }
  function pick(seat) {
    setTargets(targets.includes(seat.id) ? targets.filter(id => id !== seat.id) :
      [...targets.slice(0, targetCount - 1), seat.id]);
  }
  function showPlayerChoices() {
    const options = game.seats.map(seat => ({ name: seat.name, eligible: seats.includes(seat) }));
    reveal({ title: targetCount === 2 ? 'Elige dos personas' : 'Elige una persona', options, targetCount }, step.id,
      selected => setTargets(selected.map(index => game.seats[index].id)));
  }
  function showCard(title, lines) {
    return <button className="show-card" type="button" aria-label={`Mostrar ${title.toLowerCase()}`}
      disabled={!lines.length} onClick={() => reveal({ title, lines }, step.id)}>
      <span><small>{title}</small><strong>{lines.join(' · ') || 'Sin registrar'}</strong></span>
      <span><Eye size={18} />Mostrar</span>
    </button>;
  }
  return <section className="panel content-panel step-panel">
    <div className="step-title">
      {!playerChooses && <RoleIcon role={minionInfo ? 'spy' : demonInfo ? 'imp' : step.kind} size={24} />}
      <div><div className="section-label">{toymaker === 'required' && !entry ? 'Juguetero' :
        playerChooses ? 'Despierta' : wake.length ? `Despierta · ${name(step)}` : 'Paso nocturno'}</div>
        <h2>{wake.length ? wake.map(seat => seat.name).join(' · ') : name(step)}</h2></div>
      {entry && <Badge tone={saved ? 'green' : 'warning'}>{saved ? 'Registrado' : 'Omitido'}</Badge>}
    </div>
    {saved ? <div className="recorded">
      <RecordedNightTable seats={tableSeats} actor={step.actor} input={entry.input} />
      {!!entry.input.targets?.length && <p>Elección · {entry.input.targets.map(id => nameOf(game, id)).join(', ')}</p>}
      {entry.input.answer != null && <p>Respuesta · {answerLabel(entry.input.answer)}</p>}
      {!!entry.input.bluffs?.length && <p>Coartadas · {entry.input.bluffs.map(roleName).join(', ')}</p>}
      {entry.input.override && <p>Respuesta manual · {entry.input.override}</p>}
      {entry.input.note && <p>{entry.input.note}</p>}
      {game.events.findLast(value => value.type === 'nightAction' && value.step.id === step.id && value.round === game.round)?.changes.map(text => <p key={text}>{text}</p>)}
      <div className="actions"><Button onClick={previous}>Anterior</Button><Button icon={ArrowDown} onClick={next}>Siguiente</Button></div>
    </div> : toymaker === 'required' ? <>
      <p>El Diablillo se queda dormido. Debe pasar esta noche sin atacar por el Juguetero.</p>
      <Button variant="primary" icon={Check} onClick={() => record('recorded', true)}>Registrar noche sin ataque</Button>
    </> : <>
      <Warnings items={warnings} />
      {plan && <div className="split-heading">
        <p>Bolsa · {plan.answer === 0 ? '0 forasteros' : [roleName(plan.answer), ...plan.targets.map(id => nameOf(game, id))].join(' · ')}</p>
      </div>}
      {lunatic && showCard('Elección del Lunático', lunatic)}
      {minionInfo && showCard('Demonio', shownDemons.map(seat => seat.name))}
      {demonInfo && <>
        {!!shownMinions.length && showCard('Esbirros', shownMinions.map(seat => seat.name))}
        {game.seats.some(p => p.role === 'lunatic') && showCard('Tu personaje', demons.map(p => roleName(p.role)))}
        {game.seats.some(p => p.role === 'lunatic') && showCard('Lunático', game.seats.filter(p => p.role === 'lunatic').map(p => p.name))}
        <h3>Coartadas</h3>
        <Bluffs options={bluffs} value={validBluffs} onChange={bluffs => update({ bluffs })} />
        <Button icon={Eye} disabled={!validBluffs.length || validBluffs.length !== Math.min(3, bluffs.length)}
          onClick={() => reveal({ title: 'Coartadas', lines: validBluffs.map(id => roleName(id) + ' · ' + roleType(id)) }, step.id)}>Mostrar coartadas</Button>
      </>}
      {targetCount > 0 && <>
        <div className="split-heading night-target-heading">
          <h3>{instructions[step.kind]}</h3>
          {playerChooses && <Button icon={Eye} onClick={showPlayerChoices}>Pasar al jugador</Button>}
        </div>
        <TableCircle seats={tableSeats} actor={step.actor} selected={targets} onPick={pick}
          links={nightLinks(step.actor, targets, canRedirect ? draft.redirect : null)}
          allowed={seats.map(seat => seat.id)} label="Elegir objetivos">
          <small>{targets.length}/{targetCount}</small>
          <strong>{targets.length ? targets.map(id => nameOf(game, id)).join(' · ') : 'Elige'}</strong>
        </TableCircle>
        {!playerChooses && targets.length > 0 && <details className="drawer">
          <summary>Detalles privados de las personas señaladas</summary>
          <TargetDetails game={game} targets={targets} pairType={pairTypes[step.kind]} choice={choice} />
        </details>}
      </>}
      {!!referenceTargets.length && <TableCircle seats={game.seats} actor={step.actor} label={referenceLabel}
        links={nightLinks(step.actor, referenceTargets)}>
        <small>{referenceLabel}</small>
        <strong>{referenceTargets.map(id => nameOf(game, id)).join(' · ')}</strong>
      </TableCircle>}
      {canRedirect && <Field label="Redirigir la muerte del Alcalde"><SeatSelect seats={game.seats.filter(seat => seat.id !== target.id)}
        value={draft.redirect} onChange={redirect => update({ redirect, successor: '' })} blank="Permitir la muerte del Alcalde" /></Field>}
      {successors.length > 0 && <Field label="Nuevo Diablillo">
        <SeatSelect seats={game.seats.filter(seat => successors.includes(seat.id))} blank={successors.length === 1 ? `Automático · ${nameOf(game, successors[0])}` : 'Elige a quien hereda'}
          value={draft.successor} onChange={successor => update({ successor })} />
      </Field>}
      {isInfo && <div className="answer-box">
        <div className="split-heading"><h3>{!targetCount ? instructions[step.kind] : 'Respuesta'}</h3><div className="actions">
          <Button icon={Dices} disabled={!pair && !pool.choices.length} onClick={random}>Al azar</Button>
          {plan && <Button disabled={usingPlan} onClick={() => update({ ...plan, override: '' })}>Restaurar plan</Button>}
        </div></div>
        <div className="role-buttons answer-options">{answerOptions.map(option => <AnswerCard option={option} key={String(option.value)}
          selected={choice === option} onPick={() => update({ answer: option.value, override: '' })} />)}</div>
        {!pool.choices.length && targets.length === targetCount && <p>Revisa la elección o indica otra respuesta.</p>}
      </div>}
      {canShow && !minionInfo && !demonInfo && <Button icon={Eye}
        onClick={() => reveal(payload, step.id)}>{spy ? 'Mostrar grimorio' :
          `Mostrar · ${payload.lines?.length ? payload.lines.join(' · ') : payload.title}`}</Button>}
      {actor && rolesFor(game).includes('mathematician') && <label className="check-line">
        <input type="checkbox" checked={!!draft.abnormal} onChange={e => update({ abnormal: e.target.checked })} />Falló por otra habilidad
      </label>}
      <details className="drawer"><summary>{isInfo ? 'Nota o respuesta manual' : 'Nota privada'}</summary>
        {(isInfo || step.kind === 'custom') && <Field label="Texto para mostrar">
          <input value={draft.override} onChange={e => update({ override: e.target.value })} maxLength={140} /></Field>}
        <Field label="Nota privada"><input value={draft.notes} onChange={e => update({ notes: e.target.value })} maxLength={350} placeholder="Opcional" /></Field>
      </details>
      <div className="step-controls">
        <Button icon={SkipForward} onClick={() => record('skipped')}>Omitir</Button>
        <Button variant="primary" icon={Check} disabled={!valid} onClick={() => record('recorded')}>
          {warnings.length ? 'Registrar con avisos' : 'Siguiente'}
        </Button>
      </div>
      {toymaker === 'optional' && <Button onClick={() => record('recorded', true)}>El Diablillo decide no atacar</Button>}
    </>}
  </section>;
}

export function NightView({ game, change, reveal, advance }) {
  const steps = nightSteps(game);
  const preferred = steps.find(step => !game.nightActions[step.id]);
  const [position, savePosition] = usePending(`vigilia/order/${game.id}/${game.round}`, { selected: '' });
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  function setSelected(selected) {
    savePosition({ selected });
    setExpanded(false);
    window.scrollTo(0, 0);
  }
  const step = steps.find(entry => entry.id === position.selected) ?? preferred;
  const maskedOrder = !!step && (!!step.actor || ['minions', 'demon_info'].includes(step.kind));
  const completed = steps.filter(entry => game.nightActions[entry.id]).length;
  const current = steps.indexOf(step);
  const Step = basicSteps.includes(step?.kind) ? StepForm : PowerStep;
  const alerts = preparedAlerts(game, steps);
  useEffect(() => {
    function navigateByKey(e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || e.isComposing ||
          document.querySelector('dialog[open]') || e.target.closest('input,select,textarea,[contenteditable]')) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const index = current < 0 ? steps.length : current;
      const destination = steps[index + (e.key === 'ArrowLeft' ? -1 : 1)];
      if (destination) {
        e.preventDefault();
        setSelected(destination.id);
      }
    }
    document.addEventListener('keydown', navigateByKey);
    return () => document.removeEventListener('keydown', navigateByKey);
  });
  return <section className="page-block">
    <div className="page-title"><div><h1>{phaseLabel(game)}</h1></div>
      <Button icon={Sunrise} variant={preferred ? "secondary" : "primary"} onClick={advance}>Amanecer</Button></div>
    <Warnings items={[
      ...alerts.filter(alert => alert.stepId === step?.id).map(alert => alert.message),
      alerts.some(alert => alert.stepId !== step?.id) && 'Hay información preparada afectada. Revisa el orden en privado antes de despertar a esa persona.',
    ].filter(Boolean)} />
    {!!steps.length && !maskedOrder && <progress aria-label="Progreso de la noche" value={completed} max={steps.length} />}
    <div className={`night-layout${maskedOrder ? ' masked-order' : ''}`}>
      <button className="order-toggle" aria-expanded={expanded} aria-controls={!maskedOrder || expanded ? 'night-steps' : undefined}
        onClick={() => setExpanded(!expanded)}>
        <ListOrdered size={19} /> Orden nocturno{!maskedOrder && ` · ${completed}/${steps.length}`} <ChevronDown size={18} />
      </button>
      {(!maskedOrder || expanded) && <aside id="night-steps" className={`panel night-index ${expanded ? "expanded" : ""}`} aria-label="Orden nocturno">
        <div className="split-heading"><h3>Orden nocturno</h3>{!maskedOrder && <Badge>{completed}/{steps.length}</Badge>}</div>
        {steps.map(entry => <button type="button" className="night-item" key={entry.id} aria-current={step?.id === entry.id ? 'step' : undefined}
          onClick={() => setSelected(entry.id)}>
          <span className="step-dot">{game.nightActions[entry.id]?.status === 'skipped' ? <SkipForward size={15} aria-label="Omitido" /> :
            game.nightActions[entry.id] ? <Check size={15} aria-label="Registrado" /> : <Moon size={14} />}</span>
          <span><strong>{name(entry)}</strong>{entry.actor && <small>{nameOf(game, entry.actor)}</small>}</span>
        </button>)}
        <Button icon={Plus} onClick={() => setAdding(true)}>Añadir paso</Button>
      </aside>}
      {step ? <Step key={step.id} game={game} step={step} change={change} reveal={reveal}
        previous={() => setSelected(steps[current - 1]?.id ?? step.id)} next={() => setSelected(steps[current + 1]?.id ?? '')}
        onRecorded={() => setSelected('')} /> :
        <div className="panel empty"><Sunrise size={32} /><h2>{steps.length ? 'Noche revisada' : 'No hay pasos previstos'}</h2>
          <p>Revisa los pasos o abre el día.</p></div>}
    </div>
    {adding && <AddStep game={game} onClose={() => setAdding(false)} onAdd={async item => {
      if (await change('Añadió un paso nocturno', state => {
        state.extraSteps.push(item);
        event(state, 'customStep', { step: item });
      })) { setAdding(false); setSelected(item.id); }
    }} />}
  </section>;
}

function AddStep({ game, onAdd, onClose }) {
  const [title, setTitle] = useState('');
  const [actor, setActor] = useState('');
  return <Modal title="Añadir paso nocturno" onClose={onClose}>
    <p>Para una decisión especial o una habilidad adicional. Podrás mostrar una respuesta y guardar una nota privada.</p>
    <form className="form-stack" onSubmit={e => {
      e.preventDefault();
      if (title.trim()) onAdd({ kind: 'custom', actor: actor || null, id: 'custom/' + newId(), title: title.trim() });
    }}>
      <Field label="Nombre del paso"><input value={title} onChange={e => setTitle(e.target.value)} maxLength={90} /></Field>
      <Field label="Despertar a"><SeatSelect seats={game.seats} value={actor} onChange={setActor} blank="Nadie" /></Field>
      <div className="actions"><Button onClick={onClose}>Volver</Button>
        <Button variant="primary" type="submit" disabled={!title.trim()}>Añadir paso</Button>
      </div>
    </form>
  </Modal>;
}
