import { cueExplanation, cueOptions } from './prep.js';
import { newId } from './id.js';
import { useState } from 'react';
import { ArrowRight, ArrowLeftRight, MoveRight, Dices, Moon, UserPlus, UserMinus } from 'lucide-react';
import { roleName, rolesFor, ROLES, TYPES } from './content.js';
import { startGame } from './model.js';
import { bagRequirements, distribution, suggestSetup } from './bag.js';
import { allowsDeadNominees, applyScript, getScript, scriptsOf } from './scripts.js';
import { interactions } from './jinxes.js';
import { Cover, PairNotes } from './script-library.jsx';
import { assignment, assignToken, bagProblems, bluffPlans, suggestedBluffs, completeBag, firstNightExplanation, firstNightOptions, fitsBag, herringOptions, plansComplete, reposition, physicalRoles, plannedActor, remainingTokens, reconcileSetup, rolesOfType, setupWarnings } from './setup.js';
import { pairTypes } from './rules.js';
import { Button, Field, Modal, SeatSelect, Warnings } from './ui.jsx';
import { RotateTable, RoleSlots, TableCircle, RoleButtons, Bluffs } from './table.jsx';

const stages = [['seats', 'Asientos'], ['bag', 'Bolsa'], ['draw', 'Reparto']];

export function SetupView({ game, book, change, onStart, onAbandon, onAddSeat }) {
  const { seats, setup } = game;
  const [adding, setAdding] = useState(false);
  const [insert, setInsert] = useState(false);
  const [selected, select] = useState('');
  const [removing, setRemoving] = useState(false);
  const chosen = seats.find(seat => seat.id === selected);
  const available = book.people.filter(person => !seats.some(seat => seat.id === person.id));
  const counts = distribution(seats.length, setup);
  const [switching, setSwitching] = useState('');
  const scripts = scriptsOf(book);
  const ready = completeBag(game) && (!herringOptions(setup).length || !!setup.redHerringRole) && plansComplete(setup);
  const stage = !counts ? 'seats' : setup.stage === 'draw' && !ready ? 'bag' : setup.stage;
  const edit = (label, apply) => change(label, draft => {
    apply(draft);
    reconcileSetup(draft);
  });
  function go(next) {
    select('');
    edit('Cambió el paso de preparación', state => { state.setup.stage = next; });
  }
  async function move(from, to) {
    if (await edit(insert ? 'Movió un asiento' : 'Intercambió dos asientos', state => {
      reposition(state.seats, from, to, insert);
    })) select('');
  }
  function reorder(seat) {
    if (!chosen || chosen === seat) return select(chosen ? '' : seat.id);
    return move(selected, seat.id);
  }
  return <section className="page-block setup-flow">
    <div className="page-title"><h1>Preparar la mesa</h1>
      {stage === 'seats' && <Button icon={UserPlus} disabled={seats.length >= 15} onClick={() => setAdding(true)}>Agregar</Button>}
    </div>
    {stage === 'seats' && <div className="panel setup-script">
      <Cover art={setup.art}/>
      <Field label="Guion de la partida">
        <select value={game.scriptId ?? 'tb'} onChange={e => {
          const id = e.target.value;
          if (setup.bag.length) setSwitching(id);
          else edit('Cambió el guion', state => applyScript(state, getScript(book, id)));
        }}>
          {game.scriptId && !scripts.some(s => s.id === game.scriptId) && <option value={game.scriptId}>{game.script}</option>}
          {scripts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
    </div>}
    {switching && <Modal title="Cambiar guion" onClose={() => setSwitching('')}>
      <p>Se conservarán los asientos. Se vaciarán la bolsa, el reparto y la información preparada para «{game.script}».</p>
      <div className="actions"><Button onClick={() => setSwitching('')}>Cancelar</Button>
        <Button variant="primary" onClick={async () => {
          if (await edit('Cambió el guion', state => applyScript(state, getScript(book, switching)))) setSwitching('');
        }}>Cambiar guion</Button></div>
    </Modal>}
    <nav className="step-tabs" aria-label="Preparación">{stages.map(([key, title], i) =>
      <button key={key} onClick={() => go(key)} disabled={key === 'bag' ? !counts : key === 'draw' && !ready}
        aria-current={stage === key ? 'step' : undefined}>
        <span>{i + 1}</span>{title}
      </button>)}</nav>
    {stage === 'seats' && <section className="panel flow-table seating">
      <TableCircle seats={seats} selected={[selected]} onPick={reorder} onMove={move}>
        <strong>{chosen?.name ?? seats.length}</strong><small>{chosen ? insert ? 'Antes de…' : 'Cambiar con…' : 'Jugadores'}</small>
      </TableCircle>
      <div className="flow-info">
        <RotateTable change={change} />
        <div className="step-tabs seat-modes" role="group" aria-label="Orden de la mesa">
          <button aria-pressed={!insert} onClick={() => setInsert(false)}><ArrowLeftRight size={17} />Intercambiar</button>
          <button aria-pressed={insert} onClick={() => setInsert(true)}><MoveRight size={17} />Insertar</button>
        </div>
        <p>{insert ? chosen ? <>Toca a quien quedará después de <strong>{chosen.name}</strong> en sentido horario.</> :
          'Toca a quien quieres mover. Luego elige delante de quién colocarlo en sentido horario.' :
          chosen ? <>Toca otro asiento para intercambiarlo con <strong>{chosen.name}</strong>.</> :
          'Toca dos asientos o arrastra uno sobre otro para intercambiarlos.'}</p>
        {chosen && <div className="actions"><Button onClick={() => select('')}>Cancelar</Button>
          <Button icon={UserMinus} onClick={() => setRemoving(true)}>Retirar</Button></div>}
        {!counts && <p className="inline-note">Necesitas entre 5 y 15 jugadores para preparar la bolsa.</p>}
        <Button icon={ArrowRight} variant="primary" disabled={!counts} onClick={() => go('bag')}>Elegir bolsa</Button>
      </div>
      {adding && <AddSeat available={available} seats={seats} onClose={() => setAdding(false)} onAdd={onAddSeat} />}
      {removing && chosen && <Modal title={`¿Retirar a ${chosen.name}?`} onClose={() => setRemoving(false)}>
        <p>Se quitará su asiento y su ficha. Seguirá en el grupo de la sesión.</p>
        <div className="actions"><Button onClick={() => setRemoving(false)}>Cancelar</Button>
          <Button variant="primary" onClick={async () => {
            if (await edit('Retiró un asiento', state => {
              state.seats = state.seats.filter(p => p.id !== selected);
            })) { select(''); setRemoving(false); }
          }}>Retirar asiento</Button></div>
      </Modal>}
    </section>}
    {stage === 'bag' && <Bag game={game} counts={counts} edit={edit} ready={ready} go={go} />}
    {stage === 'draw' && <Draw game={game} edit={edit} start={async () => {
      if (await change('Inició la partida', startGame)) onStart();
    }} />}
    <div className="game-footer actions"><Button onClick={onAbandon}>Abandonar preparación</Button></div>
  </section>;
}

function Bag({ game, counts, edit, ready, go }) {
  const { setup, seats } = game;
  const { bag } = setup;
  const size = seats.length;
  const roles = rolesFor(setup);
  const baron = bag.includes('baron');
  const [noSuggestion, setNoSuggestion] = useState(false);
  const suggest = () => {
    const proposal = suggestSetup(size, setup);
    setNoSuggestion(!proposal);
    if (proposal) edit('Generó una bolsa', state => {
      Object.assign(state.setup, proposal, { firstNight: {}, bluffs: [], snitchBluffs: [], summonerBluffs: [], lunaticBluffs: [], freeCounts: false,
        redHerringRole: '', redHerring: '', drawn: {}, links: {}, cues: {}, lunaticAs: proposal.lunaticAs ?? '' });
    });
  };
  function toggle(id) {
    setNoSuggestion(false);
    return edit('Ajustó la bolsa', state => {
      const current = state.setup.bag;
      if (id === 'lil_monsta') {
        state.setup.littleMonster = !state.setup.littleMonster;
        return;
      }
      const removing = current.includes(id);
      const next = removing ? current.filter(role => role !== id) : [...current, id];
      if (!removing && !fitsBag(size, next, state.setup)) throw new Error('Revisa los cupos de la bolsa.');
      state.setup.bag = next;
    });
  }
  const incompatible = interactions(roles).filter(({a,b,rule}) => !rule && (bag.includes(a) || bag.includes(b)));
  const excess = Object.keys(counts).some(type => rolesOfType(bag, type).length > counts[type]);
  const mustReduce = baron ? rolesOfType(bag, 'outsider').length > counts.outsider - 2 :
    rolesOfType(bag, 'townsfolk').length > counts.townsfolk - 2;
  return <section className="panel content-panel bag-panel">
    <div className="section-label">{game.script}</div>
    <div className="split-heading"><h2>Bolsa · {bag.length}/{size}</h2>
      <Button icon={Dices} onClick={suggest}>Sugerir bolsa</Button></div>
    {noSuggestion && <p className="inline-note">No se encontró una distribución para {size} residentes con este guion. Revisa los cupos o elige los personajes a mano.</p>}
    <BagOptions setup={setup} size={size} edit={edit} />
    {!!incompatible.length && <p className="inline-note">No combines en la bolsa {incompatible.map(pair => roleName(pair.a) + ' y ' + roleName(pair.b)).join(', ')}.</p>}
    {excess && !setup.freeCounts && <p className="inline-note">Retira los personajes que superen el cupo o genera una bolsa nueva.</p>}
    <div className="role-groups">{Object.entries(TYPES).map(([type, title]) => {
      const count = rolesOfType(bag, type).length;
      return <div className={`role-group ${type}`} key={type}>
        <h3>{title} <small>{count} / {counts[type]} {count === counts[type] && '✓'}</small></h3>
        <RoleButtons roles={rolesOfType(roles, type)} selected={setup.littleMonster ? [...bag, 'lil_monsta'] : bag} onPick={toggle}
          disabled={id => bag.includes(id) ? !setup.freeCounts && id === 'baron' && mustReduce :
            id === 'lil_monsta' ? !setup.littleMonster && !!count : !fitsBag(size, [...bag, id], setup)} />
        {type === 'minion' && baron && !setup.freeCounts && <p className="baron-note">
          Barón activo · −2 aldeanos, +2 forasteros.
          {mustReduce && ' Quita los forasteros extra antes de retirar al Barón.'}</p>}
      </div>;
    })}</div>
    <SetupChoices game={game} edit={edit}/>
    {bag.includes('drunk') && <div className="role-group">
      <h3>Ficha que recibe el Borrachín</h3>
      <RoleSlots label="Ficha que recibe el Borrachín" value={[setup.drunkAs]}
        options={rolesOfType(roles, 'townsfolk').filter(id => !bag.includes(id) && id !== setup.marionetteAs)}
        onChange={([id]) => edit('Cambió la ficha del Borrachín', state => { state.setup.drunkAs = id; })} />
    </div>}
    {bag.includes('fortune_teller') && <div className="role-group">
      <div className="split-heading"><h3>Señuelo de la Adivina</h3>
        <Button icon={Dices} aria-label="Sugerir señuelo" onClick={() => edit('Sugirió el señuelo', state => {
          const choices = herringOptions(state.setup);
          state.setup.redHerringRole = choices[Math.floor(Math.random() * choices.length)];
        })}>Al azar</Button></div>
      <RoleSlots compact label="Señuelo de la Adivina" value={[setup.redHerringRole]} options={herringOptions(setup)}
        describe={() => 'Personaje bueno · puede registrar como demonio para la Adivina.'}
        onChange={([id]) => edit('Eligió el señuelo', state => { state.setup.redHerringRole = id; })} />
    </div>}
    {completeBag(game) && bluffPlans(setup, size).map(({ key, label, options }) => {
      const set = value => edit('Cambió las coartadas', state => { state.setup[key] = value; });
      return <div className="role-group" key={key}>
        <div className="split-heading"><h3>{label}</h3>
          <div className="actions"><Button icon={Dices} aria-label={'Sugerir ' + label.toLowerCase()} disabled={options.length < 2}
            onClick={() => set(suggestedBluffs(options))}>Al azar</Button>
          {key === 'snitchBluffs' && <Button disabled={!setup.bluffs?.length || setup.bluffs.some(id => !options.includes(id))}
            onClick={() => set([...setup.bluffs])}>Copiar demonio</Button>}</div></div>
        <Bluffs label={label} options={options} value={setup[key] ?? []} onChange={set}
          describe={id => bag.includes(id) ? 'En juego · puede mostrarse como coartada ficticia.' : 'Fuera de juego · coartada disponible.'} />
      </div>;
    })}
    {completeBag(game) && <FirstNightPrep setup={setup} edit={edit} />}
    {!ready && <div className="bag-missing" role="status"><strong>Para continuar</strong>
      <ul>{bagProblems(game).map(problem => <li key={problem}>{problem}</li>)}</ul>
    </div>}
    <Button icon={ArrowRight} variant="primary" disabled={!ready} onClick={() => go('draw')}>Reparto físico</Button>
  </section>;
}

function FirstNightPrep({ setup, edit }) {
  const kinds = Object.keys(pairTypes).filter(kind => physicalRoles(setup).includes(kind));
  const cues = cueOptions(setup);
  if (!kinds.length && !cues.length) return null;
  return <section className="role-group">
    <h3>Información de la primera noche</h3>
    <p>Elige qué mostrar y a qué personajes señalar. Tras el reparto verás sus nombres y podrás cambiar la respuesta.</p>
    {kinds.map(kind => <FirstNightPlan key={kind} kind={kind} setup={setup} edit={edit} />)}
    {cues.map(cue => <div className="night-plan" key={cue.kind}>
      <div className="split-heading"><strong>{roleName(cue.kind)}</strong>
        <Button disabled={!setup.cues?.[cue.kind]} onClick={() => edit('Restableció la preparación', state => {
          delete state.setup.cues[cue.kind];
        })}>Decidir de noche</Button></div>
      <span className="field-label">{cue.label}</span>
      <RoleSlots label={cue.label} count={cue.count} options={cue.options} value={setup.cues?.[cue.kind] ?? []}
        describe={role => cueExplanation(setup, cue.kind, role)}
        onChange={roles => edit('Preparó ' + roleName(cue.kind), state => {
          state.setup.cues = { ...state.setup.cues, [cue.kind]: roles };
        })} />
      {setup.cues?.[cue.kind] && setup.cues[cue.kind].filter(Boolean).length < cue.count &&
        <small className="selection-missing">{cue.count - setup.cues[cue.kind].filter(Boolean).length === 1 ? 'Falta 1 selección.' : `Faltan ${cue.count - setup.cues[cue.kind].filter(Boolean).length} selecciones.`}</small>}
    </div>)}
    {!plansComplete(setup) && <p className="inline-note">Completa la selección o elige «Decidir de noche» para continuar.</p>}
  </section>;
}

function FirstNightPlan({ setup, kind, edit }) {
  const options = firstNightOptions(setup, kind);
  const plan = setup.firstNight?.[kind];
  const selected = options.find(option => option.answer === plan?.answer);
  const [first, second] = plan?.targets ?? [];
  const actor = plannedActor(setup, kind);
  const drunk = kind !== actor;
  const others = [...new Set(setup.bag)].filter(role => role !== actor);
  const label = role => role === 'drunk' || role === 'marionette' ?
    `${roleName(role)} (${roleName(role === 'drunk' ? setup.drunkAs : setup.marionetteAs)})` : roleName(role);
  const pick = list => list[Math.floor(Math.random() * list.length)];
  function save(answer, targets = []) {
    edit(`Preparó la información de ${roleName(kind)}`, ({ setup }) => {
      if (answer == null) delete setup.firstNight[kind];
      else setup.firstNight[kind] = { answer, targets };
    });
  }
  function randomize() {
    const { answer, matches } = pick(options);
    if (answer === 0) return save(0);
    const match = pick(matches);
    save(answer, [match, pick(others.filter(role => role !== match))]);
  }
  function choose(value) {
    const option = options.find(item => item.answer === value);
    const match = setup.bag.includes('vortox') ? null : option?.matches.includes(option.answer) && !drunk ? option.answer :
      option?.matches.length === 1 ? option.matches[0] : null;
    save(option?.answer, match ? [match] : []);
  }
  return <div className="night-plan" role="group" aria-label={roleName(kind)}>
    <div className="split-heading">
      <strong>{label(actor)}</strong>
      <div className="actions"><Button disabled={!plan} onClick={() => save(null)}>Decidir de noche</Button>
        <Button icon={Dices} disabled={!options.length} onClick={randomize}>Al azar</Button></div>
    </div>
    {options.length ? <>
      <RoleSlots label={`Información · ${roleName(kind)}`} count={3} options={[]}
        slotLabels={['Mostrar', 'Señalar a', 'Y también a']}
        slotDisabled={i => i > 0 && (plan?.answer == null || plan.answer === 0 || i === 2 && !first)}
        choicesForSlot={i => i === 0 ? options.map(option => option.answer).filter(id => id !== plan?.answer) :
          i === 1 ? [...new Set(selected?.matches ?? [])].filter(id => id !== first) : others.filter(id => id !== first && id !== second)}
        value={[plan?.answer, first, second]}
        placeholderForSlot={i => i > 0 && plan?.answer === 0 ? 'Sin señalar' : 'Elegir'}
        onChange={values => {
          if (values[0] !== plan?.answer) choose(values[0]);
          else if (values[1] !== first) save(plan.answer, [values[1]]);
          else save(plan.answer, [first, values[2]]);
        }}
        name={id => id === 0 ? '0 forasteros' : label(id)} placeholder="Elegir"
        describe={(id, slot) => slot === 0 ? firstNightExplanation(setup, kind, id) :
          firstNightExplanation(setup, kind, plan.answer, slot === 1 ? [id] : [first, id])} />
      {plan && plan.answer !== 0 && !second && <small className="selection-missing">{first ? 'Falta elegir la segunda persona.' : 'Falta elegir las dos personas.'}</small>}
      {plan && <p className="clue-explanation">{firstNightExplanation(setup, kind, plan.answer, plan.targets)}</p>}
      {plan && setup.bag.includes('vortox') && !drunk && <p>Con Vortox activo, la respuesta debe ser falsa.</p>}
      {plan && setup.bag.includes('poisoner') && !drunk && <p>Revisa el veneno antes de mostrar la información.</p>}
    </> : <p>No hay respuestas disponibles para esta bolsa. Puedes decidir de noche.</p>}
  </div>;
}

function Draw({ game, edit, start }) {
  const { seats, setup } = game;
  const [focus, setFocus] = useState('');
  const [swapping, swap] = useState(false);
  const empty = seats.filter(p => !setup.drawn[p.id]);
  const person = seats.find(p => p.id === focus) ?? empty[0];
  const token = setup.drawn[person?.id];
  const exchanging = swapping && !!token;
  const available = [...new Set(remainingTokens(setup))];
  const errors = setupWarnings(game);
  async function assign(id) {
    const next = seats.slice(seats.indexOf(person) + 1).find(p => !setup.drawn[p.id]);
    if (await edit('Registró una ficha', state => assignToken(state, person.id, id))) {
      setFocus(empty.length > 2 ? next?.id ?? '' : '');
      swap(false);
    }
  }
  function pick(seat) {
    if (exchanging) {
      return edit('Intercambió fichas', ({ setup }) => {
        [setup.drawn[person.id], setup.drawn[seat.id]] = [setup.drawn[seat.id], setup.drawn[person.id]];
      }).then(ok => { if (ok) { swap(false); setFocus(''); } });
    }
    setFocus(person?.id === seat.id ? '' : seat.id);
  }
  return <section className="panel flow-table">
    <TableCircle seats={seats.map(p => ({ ...p, role: setup.drawn[p.id] }))} roles onPick={pick}
      allowed={exchanging ? seats.filter(p => p !== person && setup.drawn[p.id]).map(p => p.id) : undefined}
      selected={person ? [person.id] : []} marker={p => assignment(setup, p.id).role !== p.role && p.role ? ({ drunk: 'B', marionette: 'M', lunatic: 'L' })[assignment(setup, p.id).role] || 'D' : ''}>
      <strong>{seats.length - empty.length}/{seats.length}</strong><small>Fichas</small>
    </TableCircle>
    <div className="flow-info">
      {person && <>
        <h2>{person.name}</h2>
        {token && <p>{roleName(token)}{assignment(setup, person.id).role !== token && ' · En realidad ' + roleName(assignment(setup, person.id).role)}</p>}
        {exchanging ? <><p>Toca el asiento con el que quieres intercambiar fichas.</p>
          <Button onClick={() => swap(false)}>Cancelar</Button></> : <>
          {available.length > 0 && <RoleButtons roles={available} onPick={assign} />}
          {token && <div className="actions">
            <Button onClick={() => setFocus('')}>Volver</Button>
            <Button disabled={Object.keys(setup.drawn).length < 2} onClick={() => swap(true)}>Intercambiar fichas</Button>
          </div>}
        </>}
      </>}
      {!empty.length && !person && <>
        <h2>Reparto completo</h2>
        <p>La última ficha se asignó automáticamente. Toca un asiento para corregirlo.</p>
        {setup.drunkAs && <p>B · {seats.find(p => setup.drawn[p.id] === setup.drunkAs)?.name} es el Borrachín y cree ser {roleName(setup.drunkAs)}.</p>}
        {seats.filter(p => setup.drawn[p.id] !== assignment(setup, p.id).role && assignment(setup, p.id).role !== 'drunk').map(p =>
          <p key={p.id}>{p.name} recibió {roleName(setup.drawn[p.id])} y es {roleName(assignment(setup, p.id).role)}.</p>)}
        {setup.redHerring && <p>Señuelo de la Adivina · {seats.find(p => p.id === setup.redHerring)?.name} ({roleName(setup.redHerringRole)})</p>}
        <Warnings items={errors} />
        <Button icon={Moon} variant="primary" disabled={!!errors.length} onClick={start}>Empezar la primera noche</Button>
      </>}
    </div>
  </section>;
}

function AddSeat({ available, seats, onClose, onAdd }) {
  const [candidate, setCandidate] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const person = available.find(value => value.id === candidate);
  const duplicate = seats.some(seat => seat.name.toLowerCase() === (person?.name || name.trim()).toLowerCase());
  return <Modal title="Agregar asiento" onClose={onClose}>
    <p>El jugador también quedará en el grupo de esta sesión.</p>
    <form className="form-stack" onSubmit={async e => {
      e.preventDefault();
      if (saving || (!person && !name.trim())) return;
      setSaving(true);
      if (await onAdd(person ?? { id: newId(), name: name.trim(), notes: '' })) onClose();
      else setSaving(false);
    }}>
      {!!available.length && <Field label="Jugador guardado">
        <SeatSelect seats={available} value={candidate} onChange={setCandidate} blank="Crear jugador" />
      </Field>}
      {!person && <Field label="Nombre"><input maxLength={60} value={name} onChange={e => setName(e.target.value)} /></Field>}
      {duplicate && <Warnings items={['Ya hay un asiento con ese nombre. Usa un apodo para distinguirlos.']} />}
      <div className="actions"><Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" type="submit" disabled={saving || (!person && !name.trim())}>Agregar asiento</Button></div>
    </form>
  </Modal>;
}

function BagOptions({ setup, size, edit }) {
  const { bag, modifiers = [] } = setup;
  const has = id => bag.includes(id) || modifiers.includes(id);
  const adjust = (key, value) => edit('Ajustó la distribución', state => { state.setup[key] = value; });
  const varying = ['kazali', 'lord_of_typhon', 'xaan', 'legion'].some(has);
  const copies = [...new Set(bag.filter(id => ['legion', 'village_idiot'].includes(id) ||
    (has('pope') && ROLES[id].team === 'good')))];
  return <>
    {!!modifiers.length && <details className="drawer"><summary>Reglas de la mesa · {modifiers.length}</summary>
      {modifiers.map(id => <p key={id}><strong>{roleName(id)}</strong> · {ROLES[id].prompt}</p>)}</details>}
    <PairNotes roles={rolesFor(setup)} />
    <div className="bag-options">
      {has('godfather') && <Field label="Padrino · Forasteros">
        <select value={setup.godfather ?? 1} onChange={e => adjust('godfather', Number(e.target.value))}>
          <option value="1">Añadir uno</option>
          <option value="-1" disabled={!distribution(size, { ...setup, godfather: 1 }).outsider || distribution(size, { ...setup, godfather: 1 }).outsider < 2}>Quitar uno</option>
        </select>
      </Field>}
      {has('sentinel') && <Field label="Centinela · Forasteros">
        <select value={setup.sentinel ?? 0} onChange={e => adjust('sentinel', Number(e.target.value))}>
          <option value="0">Sin cambios</option><option value="1">Añadir uno</option><option value="-1">Quitar uno</option>
        </select>
      </Field>}
      {varying && <Field label="Cantidad de forasteros">
        <select value={setup.outsiderCount ?? ''} onChange={e => adjust('outsiderCount', e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Según la mesa</option>
          {Array.from({ length: size + 1 }, (_,i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </Field>}
      {['hermit', 'balloonist'].filter(has).map(id => <label className="check-line" key={id}>
        <input type="checkbox" checked={!!setup[id]} onChange={e => adjust(id, e.target.checked)} />
        {roleName(id)} · {id === 'hermit' ? '−1' : '+1'} forastero
      </label>)}
      {copies.map(role => <div key={role} className="actions">
        <span>{roleName(role)} × {bag.filter(id => id === role).length}</span>
        <Button disabled={!fitsBag(size, [...bag, role], setup)} onClick={() => adjust('bag', [...bag, role])}>Añadir copia</Button>
        <Button disabled={bag.indexOf(role) === bag.lastIndexOf(role)} onClick={() => adjust('bag', bag.filter((_, i) => i !== bag.lastIndexOf(role)))}>Quitar copia</Button>
      </div>)}
    </div>
    {setup.littleMonster && <p>El Pequeño Monstruo no ocupa ficha. Incluye un esbirro adicional y elige al portador de noche.</p>}
    {has('fang_gu') && <p className="baron-note">Fang Gu · +1 forastero, −1 aldeano.</p>}
    {has('vigormortis') && <p className="baron-note">Vigormortis · Quita un forastero si lo hay.</p>}
    {['lord_of_typhon', 'kazali', 'summoner', 'atheist', 'marionette'].filter(has).map(id =>
      <p className="baron-note" key={id}>{roleName(id)} · {ROLES[id].prompt}</p>)}
  </>;
}

function SetupChoices({ game, edit }) {
  const { setup, seats } = game;
  const { bag, links = {} } = setup;
  const roles = rolesFor(setup);
  const good = bag.filter(id => ROLES[id].team === 'good');
  const choose = (key, role) => edit('Ajustó la preparación', state => { state.setup[key] = role; });
  const connect = (id, target) => edit('Preparó ' + roleName(id), state => {
    state.setup.links = { ...state.setup.links, [id]: target };
  });
  const connections = [
    ['grandmother', 'Nieto de la Abuela', good],
    ['evil_twin', 'Pareja del Gemelo malvado', good],
    ['bounty_hunter', 'Aldeano malvado', rolesOfType(bag, 'townsfolk')],
    ['puzzlemaster', 'Persona ebria por el Maestro de acertijos', bag],
    ['lycanthrope', 'Falso positivo del Licántropo', good],
  ].filter(([id]) => bag.includes(id) || ['grandmother'].includes(id) && physicalRoles(setup).includes(id));
  return <>
    {game.scriptId && !['tb', 'bmr', 'snv'].includes(game.scriptId) &&
      <label className="check-line"><input type="checkbox" checked={!!setup.freeCounts} onChange={e => choose('freeCounts', e.target.checked)} />
        Ajustar cupos manualmente</label>}
    <details className="drawer">
      <summary>Reglas de la mesa</summary>
      <label className="check-line">
        <input type="checkbox" checked={allowsDeadNominees(game)} onChange={e => choose('allowDeadNominees', e.target.checked)} />
        Permitir nominar a personas muertas
      </label>
      <p className="inline-note">Se aplica a toda la mesa. Útil para resolver a Zombuul o Vortox sin dar pistas de la bolsa.</p>
    </details>
    {setup.freeCounts && <p className="inline-note">Distribución manual · Comprueba los equipos y las reglas de preparación antes del reparto.</p>}
    <Warnings items={bagRequirements(setup)}/>
    {bag.includes('marionette') && <div className="role-group">
      <h3>Ficha buena de la Marioneta</h3>
      <RoleSlots label="Ficha buena de la Marioneta" value={[setup.marionetteAs]}
        options={roles.filter(id => ROLES[id].team === 'good' && !bag.includes(id) && id !== setup.drunkAs)}
        onChange={([role]) => choose('marionetteAs', role)} />
    </div>}
    {bag.includes('lunatic') && <div className="role-group">
      <div className="split-heading"><h3>Ficha del Lunático</h3>
        {setup.lunaticAs && <Button onClick={() => choose('lunaticAs', '')}>Usar demonio en juego</Button>}</div>
      {!!rolesOfType(roles, 'demon').filter(id => !bag.includes(id)).length &&
        <RoleSlots label="Ficha del Lunático" value={setup.lunaticAs ? [setup.lunaticAs] : []}
          options={rolesOfType(roles, 'demon').filter(id => !bag.includes(id))}
          placeholder="Elegir otro demonio" onChange={([role]) => choose('lunaticAs', role)}
          describe={() => 'Ficha de demonio fuera de la bolsa para el Lunático.'} />}
      <p>{setup.lunaticAs ? 'Quien saque esa ficha será el Lunático.' :
        'Pon ambas fichas en la bolsa. Quien saque Lunático será el demonio real y quien saque el demonio será el Lunático.'}</p>
    </div>}
    {bag.length === seats.length && connections.map(([id, label, candidates]) => <div key={id} className="role-group">
      <div className="split-heading"><h3>{label}</h3>
        <Button disabled={!links[id]} onClick={() => connect(id, '')}>Decidir de noche</Button></div>
      <RoleSlots label={label} value={links[id] ? [links[id]] : []}
        options={[...new Set(candidates)].filter(role => role !== plannedActor(setup, id) || id === 'puzzlemaster' || id === 'bounty_hunter')}
        onChange={([role]) => connect(id, role)} />
    </div>)}
  </>;
}
