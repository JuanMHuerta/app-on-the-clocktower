import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildExport } from '../src/data-export.js';
import { gameStatistics } from '../src/statistics.js';

const hour = minutes => new Date(Date.UTC(2026, 11, 29, 20, minutes)).toISOString();
function fixture() {
  const journal = [
    ['start', 'night', 1, 3, { roles: [{ id: 'ana', role: 'zombuul', team: 'evil' }] }],
    ['nightAction', 'night', 1, 4, { status: 'skipped', step: { id: 'one' }, input: {} }],
    ['phase', 'day', 1, 5],
    ['execution', 'day', 1, 7, { player: 'ana' }],
    ['death', 'day', 1, 7, { player: 'ana', simulated: true }],
    ['phase', 'night', 2, 8],
    ['death', 'night', 2, 9, { player: 'ana', hidden: true }],
    ['revival', 'night', 2, 9, { player: 'ana' }],
    ['outcome', 'night', 2, 10, { team: 'good' }],
  ];
  return {
    id: 'game-1', sessionId: 'session-1', number: 1, status: 'completed', phase: 'night', round: 2, outcome: 'evil',
    createdAt: hour(0), endedAt: hour(10), notes: 'Notas, con "comillas"',
    seats: [{ id: 'ana', name: '=2+2', role: 'zombuul', team: 'evil', alive: true }],
    events: journal.map(([type, phase, round, minutes, details], index) =>
      ({ id: String(index), type, phase, round, at: hour(minutes), ...details })),
    log: [{ id: 'edit', kind: 'correction', delta: { outcome: { before: 'good', after: 'evil' } } }],
  };
}

test('Statistics count real deaths separately and measure phases from journal boundaries', () => {
  const game = fixture();
  const stats = gameStatistics(game);
  assert.equal(stats.duration, 7 * 60_000);
  assert.deepEqual(stats.phases.map(phase => phase.duration), [120_000, 180_000, 120_000]);
  assert.equal(stats.deaths, 1);
  assert.equal(stats.executions, 1);
  assert.equal(stats.skipped, 1);
  assert.deepEqual(stats.milestones.map(entry => entry.type), ['execution', 'death', 'death', 'revival']);
  game.events = game.events.filter(event => event.type !== 'start');
  const partial = gameStatistics(game);
  assert.equal(partial.duration, null);
  assert.equal(partial.phases[0].duration, null);
  assert.equal(partial.phases[1].duration, 180_000);
  game.events = game.events.filter(event => event.type === 'outcome');
  assert.deepEqual(gameStatistics(game).phases, []);
});

test('Exports retain raw records and drafts while CSV reflects the corrected result and escapes text', () => {
  const game = fixture();
  const book = { version: 1, games: [game, { ...game, id: 'game-2' }], people: [], sessions: [],
    scripts: [{ id: 'custom-1', name: 'Mi guion' }] };
  const drafts = { 'vigilia/night/game-1/2/one': '{"targets":["ana"]}' };
  const all = buildExport(book, { exportedAt: hour(11), drafts });
  assert.deepEqual(JSON.parse(all['datos.json']).book, book);
  assert.deepEqual(JSON.parse(all['datos.json']).drafts, drafts);
  assert.match(all['partidas.csv'], /"completed","evil"/);
  assert.match(all['partidas.csv'], /"Notas, con ""comillas"""/);
  assert.match(all['jugadores.csv'], /"'=2\+2"/);
  assert.equal(all['muertes.csv'].trim().split('\r\n').length, 5);
  const single = buildExport(book, { gameId: game.id, exportedAt: hour(11) });
  assert.deepEqual(JSON.parse(single['datos.json']).game, game);
  assert.doesNotMatch(single['partidas.csv'], /game-2/);
  assert.equal(single['muertes.csv'].trim().split('\r\n').length, 3);
});
