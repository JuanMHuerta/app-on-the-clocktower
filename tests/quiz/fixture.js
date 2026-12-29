import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROLES } from '../../src/content.js';
import { createGame, emptyBook, startGame } from '../../src/model.js';
import { physicalRoles } from '../../src/setup.js';
import { advance, information, nightSteps, resolveNight } from '../../src/rules.js';
import { dayActions, performDay } from '../../src/day-actions.js';
import { nightTask } from '../../src/night-tasks.js';
import { nightAnswer } from '../../src/night-answers.js';
import { editions } from '../../src/scripts.js';

export function quiz(prefix, cases, startAt = 1) {
  cases.forEach(([title, run], index) => {
    const name = `${prefix}-${String(index + startAt).padStart(2, '0')} ${title}`;
    if (typeof run === 'string') test(name, { todo: run });
    else test(name, run);
  });
}

export function table(edition, bag, extras = {}) {
  const book = emptyBook();
  const { modifiers = [], travellers = [], ...setup } = extras;
  let scriptId = edition;
  if (modifiers.length || travellers.length || bag.some((role) => ROLES[role].edition !== edition)) {
    scriptId = 'quiz';
    const base = editions.find((script) => script.id === edition);
    book.scripts.push({
      ...base,
      id: scriptId,
      roles: [...new Set([...base.roles, ...modifiers, ...travellers, ...bag])],
    });
  }
  book.people = bag.map((_, i) => ({ id: 'p' + i, name: 'Jugador ' + (i + 1) }));
  book.sessions.push({ id: 'quiz', people: book.people.map((p) => p.id) });
  createGame(book, 'quiz', scriptId);
  const [game] = book.games;
  Object.assign(game.setup, {
    bag,
    freeCounts: true,
    redHerringRole: bag.includes('fortune_teller')
      ? bag.find((role) => role !== 'fortune_teller' && ROLES[role].team === 'good')
      : '',
    ...setup,
  });
  const seats = Object.fromEntries(bag.map((role, i) => [role, game.seats[i]]));
  physicalRoles(game.setup).forEach((token, i) => {
    game.setup.drawn[game.seats[i].id] = token;
  });
  if (seats.lunatic && !game.setup.lunaticAs) {
    const demon = bag.find((role) => ROLES[role].type === 'demon');
    // In the shared Demon token mode, the Lunatic token identifies the true Demon to the app.
    game.setup.drawn[seats[demon].id] = 'lunatic';
    game.setup.drawn[seats.lunatic.id] = demon;
  }
  startGame(game);

  const seat = (role) => {
    assert.ok(seats[role], 'Missing fixture seat ' + role);
    return seats[role];
  };
  const ids = (...roles) => roles.map((role) => seat(role).id);
  const step = (kind) => {
    const found = nightSteps(game).find((s) => s.kind === kind && !game.nightActions[s.id]);
    assert.ok(found, 'Missing pending step ' + kind);
    return found;
  };
  function select(kind, targets = [], fields = {}) {
    const current = step(kind);
    const input = { targets: ids(...targets), ...fields };
    return { step: current, input, task: nightTask(game, current, input) };
  }
  function act(kind, targets = [], fields = {}) {
    const { step, input } = select(kind, targets, fields);
    return resolveNight(game, step, input);
  }
  function day(kind, input = {}) {
    const current = dayActions(game).find((a) => a.kind === kind);
    assert.ok(current, 'Missing day action ' + kind);
    return performDay(game, current.id, input);
  }
  return {
    book,
    game,
    seat,
    ids,
    step,
    select,
    act,
    day,
    next: () => advance(game),
    night: () => {
      if (game.phase === 'night') advance(game);
      advance(game);
    },
    kinds: () => nightSteps(game).map((s) => s.kind),
    clue: (kind, ...targets) => information(game, step(kind), ids(...targets)),
    answer: (kind, ...targets) => nightAnswer(game, select(kind, targets).task),
    events: (type) => game.events.filter((e) => e.type === type),
  };
}
