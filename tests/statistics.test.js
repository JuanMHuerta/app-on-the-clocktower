import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildExport } from '../src/data-export.js';
import { table } from './quiz/fixture.js';
import { closeGame } from '../src/model.js';
import { event, execute, nominate, recordVote, skipVote } from '../src/rules.js';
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

test('Game exports keep phase snapshots, external counts, named ballots and manual execution links', () => {
  const { game, book, seat, ids, next } = table('tb', ['imp', 'spy', 'chef', 'monk', 'soldier']);
  book.sessions[0].date = '2026-12-26';
  next();
  game.dayStage = 'voting';
  const skipped = nominate(game, ...ids('chef', 'imp'), null);
  skipVote(game, skipped.id);
  const named = nominate(game, ...ids('spy', 'monk'), null);
  recordVote(game, named.id, null, [], ids('spy', 'soldier'));
  nominate(game, ...ids('monk', 'spy'), 0);
  event(game, 'ability', { kind: 'artist', player: 'p0', answer: 'yes' });
  event(game, 'reveal', { payload: { title: '=test', lines: ['Sí'] } });
  const execution = execute(game, seat('monk').id, false, 'manual');
  closeGame(game, 'completed', 'good', 'Fin de prueba');
  game.setup.bag.length = 0;
  const files = buildExport(book, { gameId: game.id, exportedAt: hour(11) });
  const { game: saved, sessionDate } = JSON.parse(files['datos.json']);
  assert.equal(sessionDate, '2026-12-26');
  assert.equal(saved.events[0].setup.bag.length, 5);
  assert.equal(saved.events.find(e => e.type === 'phase').roles[3].alive, true);
  assert.equal(saved.events.at(-1).roles[3].alive, false);
  assert.match(files['partidas.csv'], /"Fin de prueba"/);
  assert.match(files['preparacion.csv'], /soldier/);
  assert.equal(files['mesa.csv'].trim().split('\r\n').length, 16);
  assert.match(files['nominaciones.csv'], /"p2","p0","externo",,,/);
  assert.match(files['nominaciones.csv'], /"p1","p3","por_persona","2"/);
  assert.match(files['nominaciones.csv'], /"p3","p1","total","0"/);
  assert.match(files['ejecuciones.csv'], /"p3","monk","good","manual","false"/);
  assert.ok(files['muertes.csv'].includes(execution.id));
  assert.match(files['acciones-diurnas.csv'], /"artist","p0",,"yes"/);
  assert.match(files['informacion-mostrada.csv'], /"'=test"/);
  assert.equal(files['personas.csv'], undefined);
});

test('Session archives include returning participants and only drafts from the selected games', () => {
  const game = fixture();
  const book = {
    games: [game, { ...game, id: 'game-2' }, { ...game, id: 'other-game', sessionId: 'other' }],
    sessions: [{ id: 'session-1', date: '2026-12-25', people: ['bea'] }, { id: 'other', people: ['carla'] }],
    people: [{ id: 'ana' }, { id: 'bea' }, { id: 'carla', notes: 'unrelated' }],
  };
  const drafts = { 'vigilia/day/game-2/1': '{}', 'vigilia/day/other-game/1': 'unrelated', 'vigilia/script-draft': 'unrelated' };
  const files = buildExport(book, { sessionId: 'session-1', exportedAt: hour(11), drafts });
  const raw = JSON.parse(files['datos.json']);
  assert.deepEqual(raw.games.map(g => g.id), ['game-1', 'game-2']);
  assert.deepEqual(raw.people.map(p => p.id), ['ana', 'bea']);
  assert.deepEqual(Object.keys(raw.drafts), ['vigilia/day/game-2/1']);
  assert.doesNotMatch(Object.values(files).join(''), /other-game|carla|unrelated/);
  assert.throws(() => buildExport(book, { sessionId: 'missing' }), /sesión/);
});
