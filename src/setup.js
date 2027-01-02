import { cueOptions, resolveTargets } from './prep.js';
import { assignment } from './assignment.js';
export { assignment } from './assignment.js';
import { rolesFor, ROLES } from './content.js';
import { canReportZero, pairTypes, registersAs } from './rules.js';

import { bagRequirements, distribution, fitsBag, rolesOfType, shuffle } from './bag.js';
export { expectedCounts, fitsBag, rolesOfType, shuffle, suggestBag } from './bag.js';

export function physicalRoles(setup) {
  return setup.bag.map(id => {
    if (id === 'drunk') return setup.drunkAs;
    if (id === 'marionette') return setup.marionetteAs;
    if (id === 'lunatic') return setup.lunaticAs || id;
    return id;
  }).filter(Boolean);
}

export function remainingTokens(setup, drawn = setup.drawn) {
  const remaining = physicalRoles(setup);
  for (const token of Object.values(drawn)) {
    const index = remaining.indexOf(token);
    if (index !== -1) remaining.splice(index, 1);
  }
  return remaining;
}

export function herringOptions(setup) {
  return setup.bag.includes('fortune_teller') ? setup.bag.filter(id => ROLES[id]?.team === 'good') : [];
}

export function plannedActor(setup, kind) {
  if (setup.bag.includes('drunk') && setup.drunkAs === kind) return 'drunk';
  if (setup.bag.includes('marionette') && setup.marionetteAs === kind) return 'marionette';
  return kind;
}

// Each real character stands in for a seat until the physical draw is complete.
export function firstNightOptions(setup, kind) {
  const actor = plannedActor(setup, kind);
  const drunk = actor !== kind || setup.bag.includes('vortox');
  if (!pairTypes[kind] || !setup.bag.includes(actor)) return [];
  const table = { setup, effects: [], seats: setup.bag.map(role => ({ id: role, role })) };
  const others = table.seats.filter(seat => seat.role !== actor);
  const options = [];
  if (kind === 'librarian' && (drunk || canReportZero(table))) options.push({ answer: 0, matches: [] });
  for (const answer of rolesOfType(rolesFor(setup), pairTypes[kind])) {
    const matches = others.filter(seat => drunk || registersAs(table, seat).includes(answer)).map(seat => seat.role);
    if (matches.length) options.push({ answer, matches });
  }
  return options;
}

// Explain the complete clue against the bag. Registration is optional and
// nighttime poison can change the final answer after these choices are made.
export function firstNightExplanation(setup, kind, answer, targets = []) {
  const actor = plannedActor(setup, kind);
  const source = actor === 'drunk' ? 'el Borracho' : actor === 'marionette' ? 'la Marioneta' : '';
  const table = { setup, effects: [], seats: setup.bag.map(role => ({ id: role, role })) };
  const selected = targets.filter(Boolean);
  if (answer === 0) {
    const trueZero = table.seats.every(seat => ROLES[seat.role]?.type !== 'outsider');
    if (trueZero) return 'Veraz · no hay forasteros en la bolsa.';
    if (canReportZero(table)) return 'Posible por registro · los forasteros pueden registrar como otro tipo.';
    return source ? `Falsa · ${source} puede recibir información falsa.` : 'Falsa · hay forasteros en la bolsa.';
  }
  const matches = selected.filter(role => registersAs(table, { id: role, role }).includes(answer));
  if (selected.length) {
    if (matches.includes(answer)) return 'Veraz · entre los señalados está ese personaje.';
    if (matches.length) return `Posible por registro · ${matches.map(id => ROLES[id].name).join(', ')} puede registrar como ese personaje.`;
    if (source) return `Falsa · ${source} puede recibir información falsa.`;
    if (setup.bag.includes('vortox')) return 'Falsa · ninguno de los señalados registra como ese personaje.';
    return 'Falsa · ninguno de los señalados registra como ese personaje.';
  }
  const possible = firstNightOptions(setup, kind).find(option => option.answer === answer);
  const direct = possible?.matches.includes(answer);
  const registration = possible?.matches.filter(id => id !== answer && registersAs(table, { id, role: id }).includes(answer));
  if (direct) return 'Puede ser veraz si señalas a ese personaje.';
  if (registration?.length) return `Posible por registro · ${registration.map(id => ROLES[id].name).join(', ')} puede registrar como ese personaje.`;
  if (source) return `Falsa · ${source} puede recibir información falsa.`;
  return 'Falsa · no hay un personaje que registre así en la bolsa.';
}

export function bagProblems(game) {
  const { setup, seats } = game;
  const { bag } = setup;
  const problems = [];
  const counts = distribution(seats.length, setup);
  if (!counts) return ['Se necesitan entre 5 y 15 residentes.'];
  if (setup.freeCounts) {
    if (bag.length !== seats.length) problems.push(`Bolsa · ${bag.length} de ${seats.length} personajes.`);
  } else {
    for (const [type, expected] of Object.entries(counts)) {
      const current = rolesOfType(bag, type).length;
      if (current !== expected) problems.push(`${{townsfolk: 'Aldeanos', outsider: 'Forasteros', minion: 'Esbirros', demon: 'Demonios'}[type]} · ${current} de ${expected}.`);
    }
    problems.push(...bagRequirements(setup));
  }
  if (bag.includes('drunk') && (!setup.drunkAs || bag.includes(setup.drunkAs))) problems.push('Elige la ficha del Borracho.');
  if (bag.includes('marionette') && (!setup.marionetteAs || bag.includes(setup.marionetteAs) || setup.marionetteAs === setup.drunkAs)) problems.push('Elige la ficha de la Marioneta.');
  if (bag.includes('lunatic') && !setup.lunaticAs && !rolesOfType(bag, 'demon').length) problems.push('Elige la ficha del Lunático.');
  if (herringOptions(setup).length && !setup.redHerringRole) problems.push('Elige el señuelo de la Adivina.');
  for (const [kind, plan] of Object.entries(setup.firstNight ?? {})) {
    const missing = 2 - plan.targets.filter(Boolean).length;
    if (plan.answer !== 0 && missing > 0) problems.push(`${ROLES[kind].name} · ${missing === 1 ? 'falta 1 personaje' : `faltan ${missing} personajes`} por señalar.`);
  }
  for (const cue of cueOptions(setup)) {
    const selected = setup.cues?.[cue.kind];
    const missing = cue.count - (selected?.filter(Boolean).length ?? 0);
    if (selected && missing > 0) problems.push(`${ROLES[cue.kind].name} · ${missing === 1 ? 'falta 1 selección' : `faltan ${missing} selecciones`}.`);
  }
  if (!problems.length && !completeBag(game)) problems.push('Revisa la distribución y las fichas especiales de la bolsa.');
  return problems;
}

export function plansComplete(setup) {
  return Object.values(setup.firstNight ?? {}).every(plan => plan.answer === 0 || plan.targets.length === 2) &&
    cueOptions(setup).every(cue => !setup.cues?.[cue.kind] || setup.cues[cue.kind].filter(Boolean).length === cue.count);
}

export function plannedInformation(game, step) {
  const plan = game.setup.firstNight?.[step.kind];
  if (!plan || game.round !== 1 || game.setup.drawn[step.actor] !== step.kind) return null;
  // The physical draw fixes the people represented by the prepared roles.
  // Later character changes must not silently move the clue to another seat.
  const dealt = game.seats.map(seat => ({ id: seat.id, role: assignment(game.setup, seat.id).role ?? seat.role }));
  const targets = resolveTargets(dealt, plan.targets, step.actor);
  if (targets.includes(step.actor) || targets.length !== (plan.answer === 0 ? 0 : 2)) return null;
  return { answer: plan.answer, targets };
}

export function reposition(seats, from, to, insert) {
  const a = seats.findIndex(p => p.id === from);
  const b = seats.findIndex(p => p.id === to);
  if (a < 0 || b < 0 || a === b) return;
  if (insert) {
    const [seat] = seats.splice(a, 1);
    seats.splice(seats.findIndex(p => p.id === to), 0, seat);
  } else {
    [seats[a], seats[b]] = [seats[b], seats[a]];
  }
}

export function setupWarnings(game) {
  const { seats, setup } = game;
  const expected = distribution(seats.length, setup);
  const warnings = [];
  if (!expected) warnings.push('La distribución estándar cubre de 5 a 15 residentes.');
  if (!plansComplete(setup)) warnings.push('Completa la información de la primera noche o elige «Decidir de noche».');
  if (setup.bag.length !== seats.length) warnings.push('La cantidad de personajes y de asientos es distinta.');
  if (!setup.freeCounts && expected && Object.keys(expected).some(type => setup.bag.filter(id => ROLES[id]?.type === type).length !== expected[type])) {
    warnings.push('La bolsa se aparta de la distribución esperada para esta mesa.');
  }
  if (setup.bag.includes('drunk') && (ROLES[setup.drunkAs]?.type !== 'townsfolk' || setup.bag.includes(setup.drunkAs))) {
    warnings.push('El Borracho necesita una ficha aldeana distinta de las que ya están en la bolsa.');
  }
  const tokens = seats.map(p => setup.drawn[p.id]).filter(Boolean);
  if (tokens.length !== seats.length) warnings.push('Quedarán personajes sin registrar.');
  if (tokens.length + remainingTokens(setup).length !== physicalRoles(setup).length) {
    warnings.push('Hay fichas repetidas o asignaciones fuera de la bolsa física.');
  }
  const red = setup.redHerringRole ? seats.find(p => assignment(setup, p.id).role === setup.redHerringRole) :
    seats.find(p => p.id === setup.redHerring);
  if (seats.some(p => assignment(setup, p.id).role === 'fortune_teller') &&
    (!red || ROLES[assignment(setup, red.id).role]?.team !== 'good')) {
    warnings.push('Falta elegir un señuelo con alineación buena conocida para la Adivina.');
  }
  return warnings;
}

export function completeBag({ seats, setup }) {
  const { bag, drunkAs, marionetteAs, lunaticAs } = setup;
  const roles = rolesFor(setup);
  if (bag.length !== seats.length || !fitsBag(seats.length, bag, setup)) return false;
  if (bagRequirements(setup).length && !setup.freeCounts) return false;
  if (bag.includes('drunk') && (!roles.includes(drunkAs) || ROLES[drunkAs].type !== 'townsfolk' || bag.includes(drunkAs))) return false;
  if (bag.includes('marionette') && (!roles.includes(marionetteAs) || ROLES[marionetteAs].team !== 'good' ||
      bag.includes(marionetteAs) || marionetteAs === drunkAs)) return false;
  if (bag.includes('lunatic') && (lunaticAs ? !roles.includes(lunaticAs) || ROLES[lunaticAs].type !== 'demon' ||
      bag.includes(lunaticAs) : !rolesOfType(bag, 'demon').length)) return false;
  return true;
}

export function bluffOptions(setup) {
  return rolesFor(setup).filter(id => ROLES[id].team === 'good' && !setup.bag.includes(id) && id !== setup.drunkAs && id !== setup.marionetteAs);
}

export function suggestedBluffs(choices, previous = []) {
  const kept = [...new Set(previous)].filter(id => choices.includes(id));
  return [...kept, ...shuffle(choices.filter(id => !kept.includes(id)))].slice(0, 3);
}

export function snitchMinionRoles(setup) {
  return [...new Set(rolesOfType(setup.bag, 'minion'))].filter(role => role !== 'marionette');
}

// Keep each audience's information independent. A Lunatic can be shown
// good characters in play. Real bluffs must also exclude disguised tokens.
export function bluffPlans(setup, size) {
  const { bag } = setup;
  const introductions = size >= 7 || setup.modifiers?.includes('toymaker');
  const outside = bluffOptions(setup);
  const plans = [];
  if (introductions && !bag.includes('atheist') && !bag.includes('summoner') && !setup.littleMonster) {
    plans.push({ key: 'bluffs', label: 'Coartadas del demonio', options: outside });
  }
  if (bag.includes('snitch')) plans.push({ key: 'snitchBluffs', label: 'Coartadas de los esbirros', options: outside });
  if (bag.includes('summoner')) plans.push({ key: 'summonerBluffs', label: 'Coartadas del Invocador', options: outside });
  if (introductions && bag.includes('lunatic')) {
    plans.push({ key: 'lunaticBluffs', label: 'Coartadas del Lunático',
      options: rolesFor(setup).filter(id => ROLES[id].team === 'good') });
  }
  return plans;
}

// Preserve assigned tokens when correcting unrelated roles or changing seats.
export function reconcileSetup(game) {
  const { seats, setup } = game;
  if (!setup.bag.includes('drunk') || setup.bag.includes(setup.drunkAs)) setup.drunkAs = '';
  if (!setup.bag.includes('marionette') || setup.bag.includes(setup.marionetteAs) || setup.marionetteAs === setup.drunkAs) setup.marionetteAs = '';
  if (!setup.bag.includes('lunatic') || setup.bag.includes(setup.lunaticAs)) setup.lunaticAs = '';
  const remaining = physicalRoles(setup);
  const drawn = {};
  for (const seat of seats) {
    const token = setup.drawn[seat.id];
    const index = remaining.indexOf(token);
    if (index !== -1) drawn[seat.id] = remaining.splice(index, 1)[0];
  }
  const vacant = seats.filter(seat => !drawn[seat.id]);
  if (vacant.length === 1 && remaining.length === 1 && completeBag(game)) {
    drawn[vacant[0].id] = remaining[0];
  }
  setup.drawn = drawn;
  for (const [actor, target] of Object.entries(setup.links ?? {})) {
    if (!setup.bag.includes(plannedActor(setup, actor)) || !setup.bag.includes(target)) delete setup.links[actor];
  }
  for (const [kind, roles] of Object.entries(setup.cues ?? {})) {
    const spec = cueOptions(setup).find(c => c.kind === kind);
    if (!spec || roles.some(id => id && !spec.options.includes(id))) delete setup.cues[kind];
  }
  setup.firstNight ??= {};
  for (const [kind, plan] of Object.entries(setup.firstNight)) {
    const option = firstNightOptions(setup, kind).find(item => item.answer === plan.answer);
    const [first, second] = plan.targets;
    const actor = plannedActor(setup, kind);
    if (!option || (first && !option.matches.includes(first)) ||
      (second && (!setup.bag.includes(second) || second === actor || second === first))) {
      delete setup.firstNight[kind];
    }
  }
  // Older setups stored only the player's id. Resolve the chosen real role after every draw or swap.
  const chosen = setup.redHerringRole || assignment(setup, setup.redHerring).role;
  setup.redHerringRole = herringOptions(setup).includes(chosen) ? chosen : '';
  setup.redHerring = seats.find(p => assignment(setup, p.id).role === setup.redHerringRole)?.id ?? '';
  const plans = bluffPlans(setup, seats.length);
  for (const key of ['bluffs', 'snitchBluffs', 'summonerBluffs', 'lunaticBluffs']) {
    if (!plans.some(plan => plan.key === key)) {
      if (key === 'bluffs') setup[key] = [];
      else delete setup[key];
    }
  }
  const complete = completeBag(game);
  if (complete) {
    for (const { key, options } of plans) setup[key] = suggestedBluffs(options, setup[key]);
  }
  if (!setup.bag.includes('snitch')) {
    delete setup.splitSnitchBluffs;
    delete setup.snitchBluffsByRole;
  } else if (setup.splitSnitchBluffs || setup.snitchBluffsByRole) {
    const options = bluffOptions(setup);
    setup.snitchBluffsByRole = Object.fromEntries(snitchMinionRoles(setup).map(role => {
      const prior = setup.snitchBluffsByRole?.[role] ?? setup.snitchBluffs ?? [];
      const valid = [...new Set(prior)].filter(id => options.includes(id));
      return [role, complete ? suggestedBluffs(options, valid) : valid];
    }));
  }
}

export function assignToken(game, player, token) {
  const { setup, seats } = game;
  if (!completeBag(game) || !physicalRoles(setup).includes(token) || !seats.some(seat => seat.id === player)) {
    throw new Error('Elige una ficha de la bolsa y un asiento de la mesa.');
  }
  const other = seats.find(seat => seat.id !== player && setup.drawn[seat.id] === token);
  if (other && !remainingTokens(setup).includes(token)) {
    if (!setup.drawn[player]) throw new Error('Esa ficha ya está asignada.');
    setup.drawn[other.id] = setup.drawn[player];
  }
  setup.drawn[player] = token;
  reconcileSetup(game);
}
