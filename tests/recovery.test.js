import assert from 'node:assert/strict';
import { test } from 'node:test';
import { table } from './quiz/fixture.js';
import { advance, execute, event, nominate, recordVote } from '../src/rules.js';
import { changeGame, closeGame, createGame, emptyBook, publicDayOf, replayGame, restartGame, startGame, undo } from '../src/model.js';
import { gameStatistics } from '../src/statistics.js';
import { buildExport } from '../src/data-export.js';

function fixture() {
  const book = emptyBook();
  const roles = ['chef', 'soldier', 'monk', 'spy', 'imp'];
  book.people = roles.map((role, i) => ({ name: 'Persona ' + i, id: 'p' + i }));
  book.sessions = [{ id: 's', date: '2026-12-31', location: 'Centro', people: book.people.map(p => p.id) }];
  const id = createGame(book, 's', 'tb', undefined, 'Luna');
  const game = book.games[0];
  const change = edit => changeGame(book, id, 'Cambio', edit);
  change(g => {
    g.setup.stage = 'bag';
    g.setup.bag = roles;
  });
  change(g => {
    g.setup.stage = 'draw';
    g.setup.drawn = Object.fromEntries(g.seats.map((seat, i) => [seat.id, roles[i]]));
  });
  change(startGame);
  return { book, id, game, change };
}

test('Reconstruct every recorded step including changed ballots, corrections and undo', () => {
  const { book, id, game, change } = fixture();
  const saved = [];
  function snapshot() {
    const { initialState, log, ...state } = game;
    saved.push([log.length, structuredClone(state)]);
  }
  snapshot();
  change(advance);
  snapshot();
  change(g => { g.dayStage = 'voting'; });
  change(g => nominate(g, 'p1', 'p2', null));
  snapshot();
  change(g => recordVote(g, g.events.at(-1).id, 4, []));
  snapshot();
  change(g => execute(g, 'p2'));
  snapshot();
  undo(game);
  snapshot();
  change(g => event(g, 'note', { text: 'Reservado' }));
  assert.doesNotMatch(JSON.stringify(publicDayOf(game)), /Reservado|Luna|spy/);
  change(g => closeGame(g, 'completed', 'good'));
  change(g => { g.outcome = 'evil'; });
  snapshot();
  const restored = JSON.parse(buildExport(book, { gameId: id })['datos.json']).game;
  for (const [count, state] of saved) {
    assert.deepEqual(JSON.parse(JSON.stringify(replayGame(restored, count))), JSON.parse(JSON.stringify(state)));
  }
});

test('Restarts preserve each attempt, clear draws, and keep a single active game until cancellation', () => {
  const { book, id, game, change } = fixture();
  change(advance);
  change(g => execute(g, 'p2'));
  assert.throws(() => createGame(book, 's', 'tb'));
  restartGame(book, id, true);
  const second = book.games[0];
  assert.equal(second.id, id);
  assert.equal(second.storyteller, 'Luna');
  assert.equal(second.attempts[0].seats[2].alive, false);
  assert.deepEqual(second.setup.bag, game.setup.bag);
  assert.deepEqual(second.setup.drawn, {});
  assert.equal(second.setup.stage, 'seats');
  assert.ok(second.seats.every(p => p.alive && !p.role));
  assert.throws(() => createGame(book, 's', 'tb'));
  restartGame(book, id, false);
  const third = book.games[0];
  assert.equal(third.attempts.length, 2);
  assert.deepEqual(third.setup.bag, []);
  assert.deepEqual(third.events, []);
  assert.deepEqual(third.log, []);
  assert.deepEqual(third.setup.roleIds, second.setup.roleIds);
  change(g => closeGame(g, 'abandoned'));
  assert.throws(() => restartGame(book, id, true));
  createGame(book, 's', 'tb');
  assert.equal(book.games[1].number, 2);
});

test('Separate elapsed play, seating, bag and distribution using the saved stage boundaries', () => {
  const { game } = fixture();
  const minute = n => new Date(Date.UTC(2026, 11, 31, 10, n)).toISOString();
  game.createdAt = minute(0);
  game.log[0].at = minute(2);
  game.log[1].at = minute(7);
  game.log[2].at = minute(10);
  game.events[0].at = minute(10);
  game.endedAt = minute(45);
  const stats = gameStatistics(game);
  assert.deepEqual(stats.prep, { seats: 120000, bag: 300000, draw: 180000 });
  assert.equal(stats.duration, 35 * 60000);
  assert.equal(stats.total, 45 * 60000);
});

test('The recap keeps the Undertaker’s actual information, subject and impairment at the time of the wake', () => {
  const { game, next, act, seat } = table('tb', ['imp', 'poisoner', 'undertaker', 'washerwoman', 'soldier']);
  next();
  execute(game, seat('washerwoman').id, false, 'manual');
  next();
  act('poisoner', ['undertaker']);
  act('undertaker', [], { answer: 'drunk' });
  const entry = game.events.at(-1);
  assert.deepEqual(entry.subject, { id: seat('washerwoman').id, role: 'washerwoman' });
  assert.equal(entry.input.answer, 'drunk');
  assert.ok(entry.conditions.includes('Veneno'));
  advance(game);
  advance(game);
  assert.ok(entry.conditions.includes('Veneno'));
});
