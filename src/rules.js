import { consumeBallot, countBallot, narrator, presiding, registration, ballotCapacity } from './ballots.js';
import { allowsDeadNominees, isTraveller } from './scripts.js';
import { activeRole, hasAbility, protectedBy, event, effectLabels, executions, findSeat, impaired, isDemon, mark, neighbors, playersAlive, registeredTeams, registersAs, residentsAlive, scenes, tableSnapshot, unique, works } from './state.js';
import { checkAcrobats, resolvePower } from './powers.js';
import { spend, selectGoon, truthMode } from './abilities.js';
export * from './state.js';
import { rolesFor, FIRST, LATER, ROLES, START_INFO } from './content.js';

const range = n => Array.from({ length: n + 1 }, (_, i) => i);

function teamAssignments(game, seats) {
  return seats.reduce((lists, seat) => lists.flatMap(list => registeredTeams(game, seat).map(team => [...list, team])), [[]]);
}

function chefCounts(game, teamsFor = seat => registeredTeams(game, seat)) {
  if (game.seats.length < 2) return [0];
  const teams = game.seats.map(teamsFor);
  // Registration can change from one neighboring pair to the next.
  const pairs = teams.length === 2 ? [[teams[0], teams[1]]] : teams.map((team, i) => [team, teams[(i + 1) % teams.length]]);
  const minimum = pairs.filter(pair => pair.every(team => team.length === 1 && team[0] === 'evil')).length;
  const maximum = pairs.filter(pair => pair.every(team => team.includes('evil'))).length;
  return range(maximum - minimum).map(value => minimum + value);
}

export function targetsFor(game, step) {
  return game.seats.filter(seat => !['monk', 'butler'].includes(step.kind) || seat.id !== step.actor);
}

export function bluffsFor(game) {
  return rolesFor(game).filter(id => ROLES[id].team === 'good' && !game.seats.some(seat => seat.role === id || seat.believed === id));
}

function classify(values, supported, actual, uncertain, canLie, redHerring = false) {
  return values.flatMap(value => {
    const valid = supported.includes(value);
    if (!valid && !canLie) return [];
    if (uncertain) return [{ value, status: 'possible' }];
    if (valid && actual.includes(value)) return [{ value, status: 'truthful' }];
    if (valid) return [{ value, status: redHerring && value === true ? 'herring' : 'registration' }];
    return [{ value, status: 'false' }];
  });
}

export const infoKinds = ['washerwoman', 'librarian', 'investigator', 'chef', 'empath', 'fortune_teller', 'undertaker', 'ravenkeeper'];
export const pairTypes = { washerwoman: 'townsfolk', librarian: 'outsider', investigator: 'minion' };

export function canReportZero(game) {
  return game.seats.every(seat => !seat.role || registersAs(game, seat).some(id => ROLES[id].type !== 'outsider'));
}

export function information(game, step, targets = []) {
  const actor = findSeat(game, step.actor);
  const kind = step.kind;
  const mode = truthMode(game, actor, kind, ['fortune_teller', 'ravenkeeper'].includes(kind) ? targets : []);
  const canLie = mode !== 'true';
  const answers = (...args) => mode === 'false'
    ? args[0].filter(value => !args[1].includes(value)).map(value => ({ value, status: 'false' }))
    : classify(...args);
  // A pending, bypassed or skipped effect can leave the recorded board incomplete.
  const poisonUnknown = Object.values(game.nightActions).some(entry => entry.step.kind === 'poisoner' && entry.status === 'skipped') ||
    nightSteps(game).some(entry => entry.kind === 'poisoner' && !game.nightActions[entry.id] &&
      (FIRST.includes(kind) || LATER.includes(kind)) && kind !== 'poisoner');
  const attackUnknown = game.round > 1 && ['empath', 'fortune_teller', 'undertaker'].includes(kind) &&
    nightSteps(game).some(entry => entry.kind === 'imp' && game.nightActions[entry.id]?.status !== 'recorded');
  const generalUnknown = poisonUnknown || attackUnknown;
  const pairType = pairTypes[kind];

  if (pairType) {
    const values = rolesFor(game).filter(id => ROLES[id].type === pairType);
    if (kind === 'librarian') values.push(0);
    if (targets.length !== 2 && kind !== 'librarian') return { choices: [], canLie, uncertain: generalUnknown };
    const selected = targets.map(id => findSeat(game, id));
    const options = selected.map(seat => registersAs(game, seat));
    const unknownTarget = options.some(ids => !ids.length);
    const tableUnknown = game.seats.some(seat => !seat.role);
    const canHaveZero = canReportZero(game);
    const supported = values.filter(value => value === 0 ? canHaveZero : targets.length === 2 &&
      (unknownTarget || options.some(ids => ids.includes(value))));
    const actual = values.filter(value => value === 0 ? game.seats.every(seat => ROLES[seat.role]?.type !== 'outsider') :
      selected.some(seat => seat?.role === value));
    const scoped = values.filter(value => targets.length === 2 || value === 0);
    const uncertain = generalUnknown || unknownTarget || (kind === 'librarian' && canHaveZero && tableUnknown);
    const choices = answers(scoped, supported, actual, uncertain, canLie || generalUnknown);
    return { choices, canLie, uncertain };
  }

  let candidates = [];
  let supported = [];
  let actual = [];
  let redHerring = false;
  let uncertain = generalUnknown;
  if (kind === 'chef') {
    candidates = range(game.seats.length);
    supported = chefCounts(game);
    actual = chefCounts(game, seat => [seat.team]);
    uncertain ||= game.seats.some(seat => !seat.team);
  }
  if (kind === 'empath') {
    const near = neighbors(game, step.actor);
    candidates = range(2);
    supported = unique(teamAssignments(game, near).map(teams => teams.filter(team => team === 'evil').length));
    actual = [near.filter(seat => seat.team === 'evil').length];
    uncertain ||= near.some(seat => !seat.team);
  }
  if (kind === 'fortune_teller' && targets.length === 2) {
    const herring = actor?.redHerring;
    const selected = targets.map(id => findSeat(game, id));
    const registers = selected.map(seat => registersAs(game, seat));
    redHerring = Boolean(herring && targets.includes(herring));
    const certainYes = redHerring ||
      registers.some(ids => ids.length && ids.every(id => ROLES[id].type === 'demon'));
    const unknown = !herring || registers.some(ids => !ids.length);
    const possibleYes = unknown || registers.some(ids => ids.some(id => ROLES[id].type === 'demon'));
    uncertain ||= unknown && !certainYes;
    candidates = [true, false];
    supported = certainYes ? [true] : possibleYes ? [true, false] : [false];
    actual = [selected.some(isDemon)];
  }
  if (kind === 'undertaker' || (kind === 'ravenkeeper' && targets.length === 1)) {
    const prior = previousExecutionDeath(game);
    const target = findSeat(game, kind === 'undertaker' ? prior?.player : targets[0]);
    candidates = rolesFor(game);
    supported = target?.role ? registersAs(game, target) : rolesFor(game);
    actual = target?.role ? [target.role] : [];
    uncertain ||= !target?.role;
  }
  return { choices: answers(candidates, supported, actual, uncertain, canLie || generalUnknown, redHerring), canLie, uncertain };
}

import { previousExecutionDeath, nightSteps, onceUsed } from './night-order.js';
export * from './night-order.js';

import { attack, execute, kill } from './mortality.js';
export * from './mortality.js';

export const basicSteps = [...infoKinds, 'minions', 'demon_info', 'monk', 'butler', 'poisoner', 'imp', 'spy', 'new_imp', 'scarlet_woman', 'custom'];

export function impToymaker(game) {
  if (!game.setup?.modifiers?.includes('toymaker')) return null;
  const passed = game.events.some(e => e.type === 'nightAction' && e.step.kind === 'imp' &&
    e.status === 'recorded' && e.input.pass);
  return !passed && residentsAlive(game).length === 3 ? 'required' : 'optional';
}

export function resolveNight(game, step, input, status = 'recorded') {
  if (game.phase !== 'night') throw new Error('El asistente solo registra acciones durante la noche.');
  if (game.nightActions[step.id]?.status === 'recorded') throw new Error('El paso ya está registrado. Usa Deshacer para revertirlo.');
  const entry = { step, status, input };
  const actor = findSeat(game, step.actor);
  if (actor) entry.conditions = effectLabels(game, actor);
  const targets = input.targets ?? [];
  if (step.kind === 'undertaker' || step.kind === 'ravenkeeper') {
    const subject = step.kind === 'undertaker' ? previousExecutionDeath(game)?.player : targets[0];
    const seat = findSeat(game, subject);
    if (seat) entry.subject = { id: seat.id, role: seat.role };
  }
  const impAction = status === 'recorded' && step.kind === 'imp';
  const toymaker = impAction && impToymaker(game);
  if (impAction && input.pass && (!toymaker || targets.length)) throw new Error('El Diablillo debe elegir un objetivo.');
  if (toymaker === 'required' && !input.pass) throw new Error('El Juguetero impide el ataque esta noche.');
  if (status === 'recorded' && !(impAction && input.pass) &&
      ['poisoner', 'monk', 'butler', 'imp', 'fortune_teller', 'ravenkeeper'].includes(step.kind)) {
    const count = step.kind === 'fortune_teller' ? 2 : 1;
    const valid = targetsFor(game, step).map(seat => seat.id);
    if (targets.length !== count || unique(targets).length !== count || targets.some(id => !valid.includes(id))) {
      throw new Error('Completa la selección de personas antes de guardar.');
    }
  }
  const changes = [];
  if (status === 'recorded' && ['poisoner', 'monk', 'butler', 'imp', 'fortune_teller', 'ravenkeeper'].includes(step.kind)) {
    const reaction = selectGoon(game, actor, targets);
    if (reaction) changes.push(reaction);
  }
  if (status === 'recorded' && ['poisoner', 'monk', 'butler'].includes(step.kind)) {
    if (works(game, actor, step.kind)) {
      if (!step.bonus) game.effects = game.effects.filter(effect => effect.kind !== step.kind || effect.source !== actor.id);
      mark(game, actor.id, step.kind, targets[0]);
      entry.applied = true;
      changes.push(`Se aplicó el recordatorio a ${findSeat(game, targets[0]).name}.`);
    } else changes.push('Se anotó la elección. La habilidad no aplicó un efecto.');
  }
  if (impAction) changes.push(...input.pass ? ['Sin ataque por el Juguetero.'] : attack(game, step.actor, targets[0], input));
  if (status === 'recorded' && actor && START_INFO.includes(step.kind) && input.answer != null && targets.length === 2) {
    const qualifying = targets.filter(id => registersAs(game, findSeat(game, id)).includes(input.answer));
    if (qualifying.length === 1) entry.match = qualifying[0];
  }
  if (status === 'recorded' && !basicSteps.includes(step.kind)) changes.push(...resolvePower(game, step, input));
  checkAcrobats(game);
  game.nightActions[step.id] = entry;
  event(game, 'nightAction', { ...entry, changes });
  return changes;
}

export function advance(game) {
  if (game.phase === 'night') {
    game.effects = game.effects.filter(effect => effect.kind !== 'monk' && !effect.untilDawn);
    if (game.arbitraryRound === game.round) delete game.arbitraryRound;
    game.phase = 'day';
    game.dayStage = 'discussion';
  } else {
    game.phase = 'night';
    game.round++;
    game.effects = game.effects.filter(effect => effect.permanent || effect.through >= game.round);
    game.nightActions = {};
    game.extraSteps = [];
  }
  game.dismissedWin = null;
  event(game, 'phase', tableSnapshot(game));
}

export function voteStats(game) {
  const stats = ballotCapacity(game);
  const required = Math.max(stats.minimum, (voteStanding(game).high ?? -1) + 1);
  return { ...stats, required };
}

// Older nominations stored only the non-ghost capacity. A correction
// must still allow ghost votes that have since been spent.
export function ballotLimit(game, entry) {
  if (!entry) return ballotCapacity(game).available;
  return entry.maxVotes ?? Math.max(game.seats.length,
    (entry.voteCapacity ?? entry.livingIds?.length ?? 0) + (entry.ghostVoters?.length ?? 0));
}

// A correction uses the original living players, even if someone died later that day.
export function nominationOptions(game, field, entry) {
  const round = entry?.round ?? game.round;
  const used = game.events.filter(e => e.phase === 'day' && e.round === round && e.type === 'nomination' && e.id !== entry?.id);
  if (field === 'from' && (entry ? entry.from === narrator.id : presiding(game))) return [narrator];
  return game.seats.filter(p => {
    const alive = entry ? entry.livingIds?.includes(p.id) ?? true : p.alive;
    const banshee = field === 'from' && !alive && p.banshee;
    if (field === 'to' && isTraveller(p)) return false;
    const deadAllowed = field === 'to' && allowsDeadNominees(game);
    const riot = field === 'from' && p.id === game.riotNext;
    return (alive || deadAllowed || banshee || riot) && used.filter(e => e[field] === p.id).length < (banshee ? 2 : 1);
  });
}

function voteTotalProblems(votes, ghostVoters, maximum, negative = false) {
  if (votes == null) return [];
  const problems = [];
  if (negative && (!Number.isInteger(votes) || votes < -1)) problems.push('El Ladrón permite un total de hasta −1.');
  else if (!negative && (!Number.isInteger(votes) || votes < 0)) problems.push('El total debe ser un número entero de cero o más.');
  else if (!negative && votes < ghostVoters.length) problems.push('El total debe incluir los votos fantasma marcados.');
  if (votes > maximum) problems.push('El total supera los votos disponibles.');
  return problems;
}

function ghostVoteProblems(game, ghostVoters) {
  if (!Array.isArray(ghostVoters)) return ['Revisa los votos fantasma.'];
  const available = voteStats(game).ghosts.map(p => p.id);
  return unique(ghostVoters).length !== ghostVoters.length || ghostVoters.some(id => !available.includes(id))
    ? ['Revisa los votos fantasma disponibles.'] : [];
}

export function ballotProblems(game, { from, to, votes, ghostVoters = [] }, entry) {
  const problems = [];
  for (const field of ['from', 'to']) {
    const id = field === 'from' ? from : to;
    if (nominationOptions(game, field, entry).some(p => p.id === id)) continue;
    if (entry ? entry.livingIds && !entry.livingIds.includes(id) : !findSeat(game, id)?.alive) {
      problems.push(field === 'from' ? 'Quien nomina está muerto.' : 'Elige a una persona viva.');
    } else problems.push(field === 'from' ? 'Esa persona ya nominó hoy.' : 'Esa persona ya fue nominada hoy.');
  }
  const maximum = ballotLimit(game, entry);
  if (!Array.isArray(ghostVoters)) return [...problems, 'Revisa los votos fantasma.'];
  if (!entry) problems.push(...ghostVoteProblems(game, ghostVoters));
  problems.push(...voteTotalProblems(votes, ghostVoters, maximum, game.seats.some(p => p.role === 'thief')));
  return problems;
}

export function nominationWarnings(game, from, to, votes, ghostVoters = []) {
  const warnings = ballotProblems(game, { from, to, votes, ghostVoters });
  if (executions(game).length) warnings.push('El día ya tiene una ejecución registrada.');
  if (game.phase !== 'day' || game.dayStage === 'discussion') warnings.push('Abre las nominaciones primero.');
  return warnings;
}

export function nominate(game, from, to, votes, register = false, ghostVoters = []) {
  const warnings = nominationWarnings(game, from, to, votes, ghostVoters);
  if (warnings.length) throw new Error(warnings.join(' '));
  const before = game.events.length;
  const virgin = findSeat(game, to);
  const nominator = from === narrator.id ? narrator : findSeat(game, from);
  const eligible = hasAbility(virgin, 'virgin') && !onceUsed(virgin, 'virgin');
  let triggered = false;
  if (eligible) {
    const roles = registersAs(game, nominator);
    const canRegister = roles.some(id => ROLES[id].type === 'townsfolk');
    const mustRegister = canRegister && roles.every(id => ROLES[id].type === 'townsfolk');
    triggered = works(game, virgin, 'virgin') && (mustRegister || (canRegister && register));
    spend(virgin, 'virgin');
  }
  const livingIds = playersAlive(game).map(p => p.id);
  const record = event(game, 'nomination', {
    from, to, fromRole: nominator.role, toRole: virgin.role, votes: triggered ? null : votes, threshold: voteStats(game).minimum,
    ...(from === narrator.id && { nomineeTeam: virgin?.team }),
    register: eligible && register, triggered, livingIds, minionNominated: registration(game, nominator, 'minion'), ghostVoters: triggered ? [] : ghostVoters,
  });
  if (triggered) execute(game, from, false, 'virgin');
  else {
    if (playersAlive(game).length > 3 && protectedBy(game, nominator, 'witch')) kill(game, from, 'witch');
    if (works(game, nominator, 'golem') && !onceUsed(nominator, 'golem')) {
      spend(nominator, 'golem');
      if (!isDemon(virgin)) kill(game, to, 'golem');
    }
    if (game.round >= 3 && activeRole(game, 'riot')) {
      kill(game, to, 'riot');
      game.riotNext = to;
      record.triggered = true;
      record.riot = true;
    }
  }
  const stats = ballotCapacity(game);
  record.threshold = stats.minimum;
  record.maxVotes = stats.available;
  record.availableGhostIds = stats.ghosts.map(seat => seat.id);
  if (record.votes != null) record.votedAt = record.at;
  consumeBallot(game, record);
  record.publicDeaths = game.events.slice(before).filter(entry => entry.type === 'death' && !entry.hidden).map(entry => entry.player);
  return record;
}

export function pendingVoteProblems(game, nomination, votes, ghostVoters, evilOnly = false) {
  if (game.phase !== 'day' || !nomination || nomination.round !== game.round || nomination.triggered ||
    nomination.pardoned || nomination.votes != null || executions(game).length > Number(!!nomination.butcher)) return ['Esta votación ya no está pendiente.'];
  const ghostProblems = ghostVoteProblems(game, ghostVoters);
  if (votes == null || evilOnly || ghostProblems.length) return ghostProblems;
  const maximum = Math.min(ballotLimit(game, nomination), ballotCapacity(game).available);
  return voteTotalProblems(votes, ghostVoters, maximum, game.seats.some(p => p.alive && p.role === 'thief'));
}

export function skipVote(game, nominationId) {
  const entry = scenes(game).find(e => e.type === 'nomination' && e.id === nominationId);
  const [problem] = pendingVoteProblems(game, entry, null, []);
  if (problem) throw new Error(problem);
  entry.votesSkipped = true;
}

export function recordVote(game, nominationId, votes, ghostVoters = [], voters = null) {
  const nomination = scenes(game).find(entry => entry.type === 'nomination' && entry.id === nominationId);
  const ballot = voters ? countBallot(game, voters) : { votes, ghostVoters };
  const [problem] = pendingVoteProblems(game, nomination, ballot.votes, ballot.ghostVoters, ballot.evilOnly);
  if (problem) throw new Error(problem);
  if (ballot.votes == null) throw new Error('Ingresa el total de votos, incluso si es cero.');
  Object.assign(nomination, ballot, { votedAt: new Date().toISOString(), votesSkipped: false });
  consumeBallot(game, ballot);
}

export function voteStanding(game) {
  const all = scenes(game).filter(entry => entry.type === 'nomination' && !entry.triggered && !entry.pardoned);
  const list = all.some(entry => entry.butcher) ? all.filter(e => e.butcher) : all;
  const incomplete = list.some(entry => entry.votes == null && !entry.votesSkipped);
  // A partial count cannot determine who won an external ballot.
  if (list.some(entry => entry.votesSkipped)) return { incomplete, external: true, tie: false, nominee: null, high: null };
  const eligible = list.filter(entry => entry.votes != null && entry.votes >= entry.threshold);
  const high = eligible.length ? Math.max(...eligible.map(entry => entry.votes)) : null;
  const leaders = eligible.filter(entry => entry.votes === high);
  return { incomplete, tie: leaders.length > 1, nominee: !incomplete && leaders.length === 1 ? leaders[0].to : null, high };
}

export function slay(game, from, to, register = false) {
  const slayer = findSeat(game, from);
  const target = findSeat(game, to);
  if (game.phase !== 'day' || !slayer?.alive || !target) throw new Error('El disparo requiere un tirador vivo y un objetivo durante el día.');
  const spent = onceUsed(slayer, 'slayer');
  const ability = works(game, slayer, 'slayer') && !spent;
  const qualifies = target.alive && (isDemon(target) ||
    (target.role === 'recluse' && !impaired(game, target) && register));
  if (hasAbility(slayer, 'slayer') || slayer.believed === 'slayer') spend(slayer, 'slayer');
  event(game, 'slayer', { from, to, effect: ability && qualifies, spent });
  if (ability && qualifies) kill(game, to, 'slayer');
}
