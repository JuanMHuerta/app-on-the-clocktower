import assert from 'node:assert/strict';
import test from 'node:test';
import { ROLES, allRoles, catalogIds, SCRIPT_FIRST, SCRIPT_LATER } from '../src/content.js';
import { createGame, emptyBook, newSeat, publicDayOf, publishTable } from '../src/model.js';
import { advance, apparentWin, basicSteps, effectLabels, event, information, nightSteps, resolveNight, voteStats } from '../src/rules.js';
import { nightCards } from '../src/night-cards.js';
import { clueWarnings, nightAnswer } from '../src/night-answers.js';
import { nightTask } from '../src/night-tasks.js';
import { dayActions } from '../src/day-actions.js';
import { taskProblem, replacementOptions } from '../src/powers.js';

function fixture(role, round) {
  const book = emptyBook();
  book.sessions.push({ id: 'table', people: [] });
  createGame(book, 'table');
  const game = book.games[0];
  const modifier = ['fabled', 'loric'].includes(ROLES[role].type);
  const bag = [role, 'chef', 'artist', 'gossip', 'monk', 'damsel', 'witch', 'po']
    .map((id, i) => i && id === role ? 'oracle' : id);
  game.scriptId = 'custom';
  game.setup = { ...game.setup, roleIds: allRoles, bag, modifiers: modifier ? [role] : [] };
  game.seats = bag.map((id, i) => {
    const actual = modifier && !i ? 'oracle' : id;
    return {
      ...newSeat({ id: 'p' + i, name: 'Player ' + i }), role: actual, team: ROLES[actual].team || 'good',
      believed: ({ lunatic: 'po', marionette: 'clockmaker', drunk: 'chef' })[actual] || actual,
    };
  });
  game.round = round;
  game.status = 'active';
  const actor = game.seats[0];
  if (['farmer', 'sweetheart', 'barber', 'plague_doctor', 'sage', 'banshee', 'ravenkeeper', 'hatter'].includes(role)) {
    actor.alive = false;
    event(game, 'death', { player: actor.id, role, demonKill: true, impairedAtDeath: false });
  } else {
    game.seats[2].alive = false;
  }
  if (['moonchild', 'gossip', 'juggler'].includes(role)) {
    event(game, 'ability', { player: actor.id, kind: role, phase: 'day', round: round - 1, targets: ['p1'], correct: true, count: 1 });
  }
  const step = { kind: role, actor: modifier || role === 'lil_monsta' ? null : actor.id, id: role + '/p0' };
  return { game, step };
}

function makeInput(game, step) {
  const initial = nightTask(game, step);
  const input = { targets: initial.seats.slice(0, initial.count).map(p => p.id), life: {} };
  const task = nightTask(game, step, input);
  if (task.bluffs) input.bluffs = task.bluffs.slice(0,3);
  for (const field of task.fields) if (!field.optional) input[field.key] = field.options?.[0] ?? 'Test';
  // Some powers expose another field only after a character is selected.
  for (const field of nightTask(game, step, input).fields) if (!field.optional && !input[field.key]) input[field.key] = field.options?.[0] ?? 'Test';
  if (task.lifeChoices) for (const p of input.targets) input.life[p] = 'die';
  if (task.group) {
    const { rows, eligible } = replacementOptions(game, task, input);
    input.mapping = {};
    rows.forEach((row, i) => {
      input.mapping[row.key] = row.seat ? { role: row.seat.role } : { target: eligible[i].id, role: 'witch' };
    });
  }
  return input;
}

test('Every catalogue entry can be put in a custom table, evaluated and passed safely through a day boundary', () => {
  for (const id of catalogIds) {
    for (const round of [1,2]) {
      const { game } = fixture(id, round);
      assert.doesNotThrow(() => {
        for (const step of nightSteps(game)) {
          if (basicSteps.includes(step.kind)) information(game, step);
          else {
            const task = nightTask(game, step);
            nightAnswer(game, task);
            clueWarnings(game, step, task, {});
            nightCards(game, task, {});
          }
        }
        game.seats.forEach(p => effectLabels(game, p));
        advance(game);
        publishTable(game);
        voteStats(publicDayOf(game));
        dayActions(game);
        apparentWin(game);
        advance(game);
      }, id + '/night ' + round);
    }
  }
});

test('A complete night selection can be previewed and recorded for each non-core night-order entry', () => {
  const tested = new Set();
  for (const [round, order] of [[1, SCRIPT_FIRST], [2, SCRIPT_LATER]]) {
    for (const id of order.filter(id => !basicSteps.includes(id) && ROLES[id])) {
      const { game, step } = fixture(id, round);
      const input = makeInput(game, step);
      const task = nightTask(game, step, input);
      assert.equal(taskProblem(game, task, input), null, id);
      const answer = nightAnswer(game, task);
      if (answer) input.answer = answer.options[0];
      nightCards(game, task, input);
      clueWarnings(game, step, task, input);
      assert.doesNotThrow(() => resolveNight(game, step, input), id);
      assert.equal(game.nightActions[step.id]?.status, 'recorded');
      tested.add(id);
    }
  }
  assert.ok(tested.size > 85);
});
