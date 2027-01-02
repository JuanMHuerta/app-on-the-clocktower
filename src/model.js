import { registration } from './ballots.js';
import { newId } from './id.js';
import { allowsDeadNominees, applyScript, gameCharacters, getScript, isTraveller } from './scripts.js';
import { ROLES, rolesFor, SNAPSHOT } from './content.js';
import { assignment, completeBag, reconcileSetup, setupWarnings } from './setup.js';
import { ballotProblems, event, findSeat, kill, mark, revive, setRole, setTeam, tableSnapshot } from './rules.js';

export const emptyBook = () => ({ version: 1, revision: 0, people: [], sessions: [], games: [], scripts: [], preferredScript: 'tb' });
export const nameOf = (game, id) => id === 'storyteller' ? 'Narrador' : findSeat(game, id)?.name ?? game.departed?.find(p => p.id === id)?.name ?? 'Sin registrar';
export const gameLabel = game => `Partida ${game.number}`;
export const phaseLabel = game => `${game.phase === 'night' ? 'Noche' : 'Día'} ${game.round}`;
export const statusLabel = { setup: 'En preparación', active: 'En curso', completed: 'Terminada', abandoned: 'Abandonada' };
const copy = structuredClone;

export function newSeat(person) {
  return {
    id: person.id, name: person.name, role: null, believed: null, team: null, alive: true, publicAlive: true,
    ghost: null, publicGhost: null, notes: '', reminders: [], drunk: false, poisoned: false, protected: false,
    redHerring: null, used: false, abilityRound: 1, notice: null, noAttackRound: null,
  };
}

export function lastLineup(book, session) {
  const last = book.games.findLast(game => game.sessionId === session.id);
  return last?.seats.filter(seat => !isTraveller(seat)).map(seat => seat.id) ?? [];
}

export function createGame(book, sessionId, scriptId, selected, storyteller = '') {
  if (book.games.some(game => ['setup', 'active'].includes(game.status))) {
    throw new Error('Termina o abandona la partida en curso antes de crear otra.');
  }
  const session = book.sessions.find(entry => entry.id === sessionId);
  if (!session) throw new Error('Elige una sesión.');
  const previous = book.games.filter(game => game.sessionId === sessionId);
  const roster = selected ?? session.people;
  const order = lastLineup(book, session).filter(id => roster.includes(id));
  order.push(...roster.filter(id => !order.includes(id)));
  const game = {
    storyteller, id: newId(), number: previous.length + 1, sessionId, sessionDate: session.date, snapshot: SNAPSHOT,
    createdAt: new Date().toISOString(), endedAt: null, status: 'setup', phase: 'night', round: 1, outcome: null,
    seats: order.map(id => newSeat(book.people.find(person => person.id === id))),
    rotation: 0,
    events: [], log: [], effects: [], extraSteps: [], nightActions: {}, dismissedWin: null, notes: '',
  };
  applyScript(game, getScript(book, scriptId));
  game.initialState = copy(game);
  delete game.initialState.log;
  book.games.push(game);
  return game.id;
}

export function restartGame(book, id, reuse) {
  const index = book.games.findIndex(g => g.id === id);
  const current = book.games[index];
  if (!current || !['setup', 'active'].includes(current.status)) throw new Error('Esta partida ya se cerró.');
  const { attempts = [], ...attempt } = current;
  const originalSeats = current.seats.filter(p => !isTraveller(p));
  const seats = originalSeats.map(newSeat);
  changeGame({ games: [attempt] }, id, 'Reinició la partida', state => closeGame(state, 'abandoned', null, reuse ? 'Reinicio con la misma bolsa' : 'Reinicio con bolsa nueva'));

  const game = {
    id, number: current.number, sessionId: current.sessionId, sessionDate: current.sessionDate,
    storyteller: current.storyteller, snapshot: current.snapshot, createdAt: attempt.endedAt,
    endedAt: null, status: 'setup', phase: 'night', round: 1, outcome: null, seats,
    rotation: 0, events: [], log: [],
    effects: [], extraSteps: [], nightActions: {}, dismissedWin: null, notes: '',
  };
  const setup = current.events.find(e => e.type === 'start')?.setup ?? current.setup;
  if (reuse) {
    game.script = current.script;
    game.scriptId = current.scriptId;
    game.setup = { ...copy(setup), stage: 'seats', drawn: {}, redHerring: '' };
    reconcileSetup(game);
  } else {
    applyScript(game, { id: current.scriptId, name: current.script, roles: gameCharacters(current),
      art: setup.art, author: setup.author, description: setup.description });
  }
  game.initialState = copy(game);
  delete game.initialState.log;
  game.attempts = [...attempts, attempt];
  book.games[index] = game;
}

export function startGame(game) {
  if (game.status !== 'setup' || !game.seats.length) throw new Error('Agrega al menos un asiento para iniciar.');
  if (!completeBag(game)) throw new Error('Completa la distribución de la bolsa.');
  const [issue] = setupWarnings(game);
  if (issue) throw new Error(issue);
  reconcileSetup(game);
  game.status = 'active';
  for (const seat of game.seats) {
    Object.assign(seat, assignment(game.setup, seat.id));
    seat.team = ROLES[seat.role]?.team ?? null;
    if (seat.role === 'fortune_teller') seat.redHerring = game.setup.redHerring || null;
  }
  // Preparations refer to the actual character, never the token or seat number.
  // Re-evaluate after the last physical swap and snapshot the assignment.
  for (const [role, target] of Object.entries(game.setup.links ?? {})) {
    const source = game.seats.find(seat => seat.role === role);
    const linked = game.seats.find(seat => seat.role === target);
    if (!source || !linked) continue;
    source.link = linked.id;
    if (role === 'puzzlemaster') mark(game, source.id, role, linked.id, { permanent: true, independent: true });
    if (role === 'bounty_hunter') linked.team = 'evil';
  }
  const idiots = game.seats.filter(p => p.role === 'village_idiot');
  if (idiots.length > 1) {
    const drunk = idiots[Math.floor(Math.random() * idiots.length)];
    mark(game, drunk.id, 'village_idiot', drunk.id, { permanent: true, independent: true });
  }
  event(game, 'start', { ...tableSnapshot(game), setup: copy(game.setup), bag: copy(game.setup.bag) });
}

export function closeGame(game, status, team = null, reason = '') {
  game.status = status;
  game.outcome = team;
  game.endedAt = new Date().toISOString();
  event(game, 'outcome', { ...tableSnapshot(game), status, team, reason: reason.trim() });
}

export function publishTable(game) {
  game.seats.forEach(seat => {
    seat.publicAlive = seat.alive;
    seat.publicGhost = seat.ghost;
    seat.publicBanshee = !!seat.banshee;
  });
}

export function publicTable(game) {
  return {
    phase: phaseLabel(game),
    script: game.script,
    seats: game.seats.map(seat => ({
      id: seat.id, name: seat.name, alive: seat.publicAlive, ghost: seat.publicGhost,
      ...(isTraveller(seat) ? { role: seat.role } : {}),
      ...(seat.publicBanshee ? { banshee: true } : {}),
    })),
  };
}

// The public day only sees information available to the table. Do not spread
// private events here (they may contain alignments, roles or private notes).
export function publicDayOf(game) {
  const roles = rolesFor(game);
  return {
    id: game.id, clocks: game.clocks, phase: 'day', dayStage: game.dayStage, round: game.round,
    seats: publicTable(game).seats,
    canNominateDead: allowsDeadNominees(game), hasSlayer: roles.includes('slayer'),
    hasHat: !!game.setup.modifiers?.includes('god_of_ug'), riotNext: game.riotNext,
    events: game.events.filter(e => e.phase === 'day' && e.round === game.round &&
      ['nomination', 'execution', 'exile'].includes(e.type)).map(e => Object.fromEntries(
        ['id', 'phase', 'round', 'type', 'from', 'to', 'triggered', 'votes', 'threshold', 'livingIds',
          'voteCapacity', 'maxVotes', 'votesSkipped', 'ghostVoters', 'player', 'survived', 'riot', 'butcher', 'pardoned', 'publicDeaths'].map(key => [key, e[key]]))),
  };
}

export function editSeat(game, id, fields) {
  const seat = findSeat(game, id);
  if (game.status === 'active' && fields.alive === false &&
      (seat.alive || seat.feignsDeath && fields.feignsDeath === false)) {
    kill(game, id, 'manual', null, { simulate: !!fields.feignsDeath && fields.role === 'zombuul' });
  }
  if (game.status === 'active' && !seat.alive && fields.alive) {
    revive(game, seat);
  }
  if (game.status === 'active') setRole(game, seat, fields.role, fields.believed || fields.role);
  if ('team' in fields) setTeam(game, seat, fields.team);
  if ('gained' in fields && fields.gained !== seat.gained) {
    if (fields.gained) seat.gainedRound = game.round + Number(game.phase === 'day');
    else delete seat.gainedRound;
  }
  Object.assign(seat, fields, { believed: fields.believed || fields.role });
  if (seat.alive || seat.role !== 'zombuul') seat.feignsDeath = false;
}

export function amendEvent(game, id, fields) {
  const entry = game.events.find(record => record.id === id);
  if (!entry) throw new Error('El registro ya no está disponible.');
  if (entry.type === 'nomination') {
    const [problem] = ballotProblems(game, { ...entry, ...fields }, entry);
    if (problem) throw new Error(problem);
    if (fields.from && fields.from !== entry.from) {
      fields = { ...fields, fromRole: undefined, minionNominated: registration(game, findSeat(game, fields.from), 'minion') };
    }
    if (fields.to && fields.to !== entry.to) fields = { ...fields, toRole: undefined, nomineeTeam: undefined };
    if ('votes' in fields && fields.votes !== entry.votes) {
      // A corrected total alone no longer proves which people voted.
      fields = { ...fields, votesSkipped: false, votedAt: fields.votes == null ? null : entry.votedAt ?? new Date().toISOString() };
      for (const key of ['voterIds', 'demonVoted', 'evilOnly']) {
        delete entry[key];
        delete fields[key];
      }
    }
  }
  if (entry.type === 'execution' && fields.player && fields.player !== entry.player) {
    fields = { ...fields, role: undefined, team: undefined, nominationId: undefined };
  }
  if (entry.type === 'execution' && fields.survived && !entry.survived) throw new Error('La ejecución no permite supervivencia.');
  Object.assign(entry, fields);
}

// Most journal edits append one event or change the latest nomination. Keep
// just the changed range so marking a ballot doesn't duplicate the full game.
function eventDelta(before, after) {
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let start = 0;
  while (start < before.length && start < after.length && equal(before[start], after[start])) start++;
  if (start === before.length) {
    return start === after.length ? null : { before: start, after: copy(after.slice(start)) };
  }
  let end = before.length, nextEnd = after.length;
  while (end > start && nextEnd > start && equal(before[end - 1], after[nextEnd - 1])) {
    end--;
    nextEnd--;
  }
  return { start, before: before.slice(start, end), after: copy(after.slice(start, nextEnd)) };
}

export function changeGame(book, id, label, edit, details = null) {
  const game = book.games.find(value => value.id === id);
  if (!game) throw new Error('La partida ya no está disponible.');
  const { log, initialState, attempts, ...state } = game;
  const before = copy(state);
  edit(game);
  if (game.phase === 'day' || game.status === 'completed' || game.status === 'abandoned') publishTable(game);
  const delta = {};
  for (const key of Object.keys({ ...before, ...game })) {
    if (['log', 'attempts', 'initialState'].includes(key)) continue;
    if (key === 'events') {
      const difference = eventDelta(before.events, game.events);
      if (difference) delta.events = difference;
    } else if (JSON.stringify(game[key]) !== JSON.stringify(before[key])) {
      delta[key] = { before: before[key], after: copy(game[key]) };
    }
  }
  if (!Object.keys(delta).length) return;
  log.push({
    id: newId(), at: new Date().toISOString(), label, delta, details: details?.clock ? null : details,
    kind: details?.clock ? 'clock' : ['completed', 'abandoned'].includes(before.status) ? 'correction' : before.status === 'setup' ? 'setup' : 'action',
  });
}

export function lastUndoable(game) {
  if (!['active', 'setup'].includes(game.status)) return null;
  const reversed = new Set(game.log.filter(entry => entry.kind === 'undo').map(entry => entry.target));
  return game.log.findLast(entry => ['setup', 'action'].includes(entry.kind) && !reversed.has(entry.id));
}

export function undo(game) {
  const entry = lastUndoable(game);
  if (!entry) return;
  applyDelta(game, entry.delta, false);
  game.log.push({ id: newId(), at: new Date().toISOString(), label: entry.label, kind: 'undo', target: entry.id });
}

function applyDelta(state, delta, forward) {
  for (const [key, { start, before, after }] of Object.entries(delta)) {
    const value = forward ? after : before;
    if (key === 'events' && start != null) {
      state.events.splice(start, forward ? before.length : after.length, ...copy(value));
    } else if (key === 'events' && typeof before === 'number') {
      state.events.length = before;
      if (forward) state.events.push(...copy(after));
    } else if (value === undefined) delete state[key];
    else state[key] = copy(value);
  }
}

// Replay stored outcomes, including random decisions, without rerunning rules.
export function replayGame(game, count) {
  const { log, initialState, attempts, ...current } = game;
  const entries = new Map(log.map(entry => [entry.id, entry]));
  const state = copy(initialState ?? current);
  const apply = (entry, forward) => {
    const reversed = entry.kind === 'undo';
    const delta = reversed ? entries.get(entry.target)?.delta : entry.delta;
    if (delta) applyDelta(state, delta, reversed ? !forward : forward);
  };
  if (!initialState) {
    for (let i = log.length - 1; i >= 0; i--) apply(log[i], false);
  }
  for (const entry of log.slice(0, count)) apply(entry, true);
  return state;
}
