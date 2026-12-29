import assert from 'node:assert/strict';
import test from 'node:test';
import { changeGame, createGame, emptyBook, publicTable, startGame, undo } from '../src/model.js';
import { assignToken } from '../src/setup.js';
import {
  advance, apparentWin, execute, findSeat, guarded, information, nightSteps, nominate,
  poisoned, previousExecutionDeath, recordVote, resolveNight, slay, voteStanding,
} from '../src/rules.js';

// Keep player IDs independent of roles so that a handoff never changes identity.
function deal(bag, options = {}) {
  const book = emptyBook();
  book.people = bag.map((_, i) => ({ id: 'p' + i, name: 'Player ' + i }));
  book.sessions.push({ id: 'table', people: book.people.map(person => person.id) });
  createGame(book, 'table');
  const [game] = book.games;
  Object.assign(game.setup, { bag, ...options });
  const ids = Object.fromEntries(bag.map((role, i) => [role, book.people[i].id]));
  for (const role of bag.slice(0, -1)) {
    assignToken(game, ids[role], role === 'drunk' ? options.drunkAs : role);
  }
  startGame(game);
  return { game, ids, change: (label, edit) => changeGame(book, game.id, label, edit) };
}

function step(game, kind) {
  const matches = nightSteps(game).filter(item => item.kind === kind);
  assert.equal(matches.length, 1, 'Expected one step for ' + kind);
  return matches[0];
}

function act(game, kind, ...targets) {
  resolveNight(game, step(game, kind), { targets });
}

function nextNight(game) {
  advance(game);
  advance(game);
}

test('Retail night order inserts the Ravenkeeper after the attack and drops first-night information', () => {
  const { game, ids } = deal([
    'washerwoman', 'librarian', 'investigator', 'chef', 'empath', 'fortune_teller',
    'monk', 'undertaker', 'ravenkeeper', 'butler', 'saint', 'spy', 'poisoner', 'scarlet_woman', 'imp',
  ], { redHerringRole: 'saint' });
  const order = () => nightSteps(game).map(item => item.kind);
  assert.deepEqual(order(), [
    'minions', 'demon_info', 'poisoner', 'spy', 'washerwoman', 'librarian',
    'investigator', 'chef', 'empath', 'fortune_teller', 'butler',
  ]);
  advance(game);
  execute(game, ids.chef);
  advance(game);
  assert.deepEqual(order(), [
    'poisoner', 'monk', 'spy', 'imp', 'undertaker', 'empath', 'fortune_teller', 'butler',
  ]);
  act(game, 'poisoner', ids.investigator);
  act(game, 'monk', ids.empath);
  act(game, 'imp', ids.ravenkeeper);
  assert.deepEqual(order(), [
    'poisoner', 'monk', 'spy', 'imp', 'ravenkeeper', 'undertaker', 'empath', 'fortune_teller', 'butler',
  ]);
  assert.deepEqual(information(game, step(game, 'undertaker')).choices, [{ value: 'chef', status: 'truthful' }]);
  nextNight(game);
  assert.deepEqual(order(), ['poisoner', 'monk', 'spy', 'imp', 'empath', 'fortune_teller', 'butler']);
});

test('A Drunk holding the Monk token wakes and chooses, but cannot prevent a death', () => {
  const { game, ids } = deal(['drunk', 'imp', 'spy', 'chef', 'soldier', 'empath'], { drunkAs: 'monk' });
  nextNight(game);
  assert.equal(step(game, 'monk').actor, ids.drunk);
  act(game, 'monk', ids.chef);
  assert.equal(guarded(game, findSeat(game, ids.chef)), false);
  act(game, 'imp', ids.chef);
  assert.equal(findSeat(game, ids.chef).alive, false);
});

test('Poisoning the Soldier disables innate protection but leaves the Monk’s protection intact', () => {
  const { game, ids } = deal(['imp', 'poisoner', 'monk', 'soldier', 'chef']);
  nextNight(game);
  act(game, 'poisoner', ids.soldier);
  act(game, 'monk', ids.soldier);
  act(game, 'imp', ids.soldier);
  const soldier = findSeat(game, ids.soldier);
  assert.equal(soldier.alive, true);
  advance(game);
  assert.equal(guarded(game, soldier), false);
  advance(game);
  act(game, 'poisoner', ids.monk);
  act(game, 'monk', ids.chef);
  assert.equal(guarded(game, soldier), true);
  act(game, 'imp', ids.chef);
  assert.equal(findSeat(game, ids.chef).alive, false);
});

test('A poisoned Recluse loses optional Demon registration until the next night', () => {
  const { game, ids } = deal(['imp', 'poisoner', 'recluse', 'fortune_teller', 'soldier', 'chef'],
    { redHerringRole: 'chef' });
  const answers = () => information(game, step(game, 'fortune_teller'), [ids.recluse, ids.soldier]).choices;
  act(game, 'poisoner', ids.recluse);
  assert.deepEqual(answers(), [{ value: false, status: 'truthful' }]);
  nextNight(game);
  act(game, 'poisoner', ids.chef);
  act(game, 'imp', ids.soldier);
  assert.deepEqual(answers(), [{ value: true, status: 'registration' }, { value: false, status: 'truthful' }]);
});

test('A blocked self-attack leaves the Imp alive and creates no successor notice', () => {
  const { game, ids } = deal(['imp', 'scarlet_woman', 'monk', 'chef', 'empath']);
  nextNight(game);
  act(game, 'monk', ids.imp);
  act(game, 'imp', ids.imp);
  assert.equal(findSeat(game, ids.imp).alive, true);
  assert.equal(findSeat(game, ids.scarlet_woman).role, 'scarlet_woman');
  assert.equal(nightSteps(game).some(item => item.kind === 'new_imp'), false);
});

test('Choosing a successor ends outgoing poison, keeps the death private and supports undo across dawn', () => {
  const { game, ids, change } = deal([
    'imp', 'poisoner', 'spy', 'chef', 'soldier', 'monk', 'empath', 'mayor', 'slayer', 'virgin',
  ]);
  nextNight(game);
  act(game, 'poisoner', ids.soldier);
  const attack = step(game, 'imp');
  const before = structuredClone(game);
  assert.throws(() => resolveNight(game, attack, { targets: [ids.imp] }), /hereda/);
  assert.deepEqual(game, before);
  change('Self-attack', draft => resolveNight(draft, attack, { targets: [ids.imp], successor: ids.poisoner }));
  assert.equal(findSeat(game, ids.poisoner).role, 'imp');
  assert.equal(poisoned(game, findSeat(game, ids.soldier)), false);
  assert.equal(step(game, 'new_imp').actor, ids.poisoner);
  assert.equal(step(game, 'imp').actor, ids.imp);
  assert.equal(apparentWin(game), null);
  assert.deepEqual(publicTable(game), publicTable(before));
  change('Dawn', advance);
  const former = publicTable(game).seats.find(seat => seat.id === ids.imp);
  assert.equal(former.alive, false);
  assert.equal(former.ghost, 'available');
  undo(game);
  assert.deepEqual(publicTable(game), publicTable(before));
  undo(game);
  assert.deepEqual({ ...game, log: [] }, before);
});

test('The Virgin interrupts a pending ballot without spending a ghost vote and the Undertaker learns the nominator', () => {
  const { game, ids } = deal(['imp', 'spy', 'virgin', 'undertaker', 'chef', 'empath', 'soldier']);
  nextNight(game);
  act(game, 'imp', ids.chef);
  advance(game);
  game.dayStage = 'voting';
  const pending = nominate(game, ids.spy, ids.imp, null);
  const interruption = nominate(game, ids.empath, ids.virgin, 3, false, [ids.chef]);
  assert.equal(interruption.triggered, true);
  assert.deepEqual(interruption.ghostVoters, []);
  assert.equal(interruption.votes, null);
  assert.throws(() => recordVote(game, pending.id, 3, [ids.chef]), /pendiente/);
  assert.equal(findSeat(game, ids.chef).ghost, 'available');
  advance(game);
  act(game, 'imp', ids.soldier);
  assert.equal(previousExecutionDeath(game).player, ids.empath);
  assert.deepEqual(information(game, step(game, 'undertaker')).choices, [{ value: 'empath', status: 'truthful' }]);
});

test('Executing a Recluse already slain on the block creates no second death or Undertaker wake', () => {
  const { game, ids } = deal(['imp', 'spy', 'slayer', 'recluse', 'undertaker', 'chef']);
  advance(game);
  game.dayStage = 'voting';
  nominate(game, ids.chef, ids.recluse, 3);
  slay(game, ids.slayer, ids.recluse, true);
  assert.equal(voteStanding(game).nominee, ids.recluse);
  execute(game, voteStanding(game).nominee);
  assert.deepEqual(game.events.filter(e => e.type === 'death').map(e => e.cause), ['slayer']);
  advance(game);
  assert.equal(previousExecutionDeath(game), undefined);
  assert.equal(nightSteps(game).some(item => item.kind === 'undertaker'), false);
});

test('A pending vote rejects duplicate ghost tokens, accepts zero and cannot be submitted twice', () => {
  const { game, ids } = deal(['imp', 'spy', 'chef', 'soldier', 'empath']);
  nextNight(game);
  act(game, 'imp', ids.chef);
  advance(game);
  game.dayStage = 'voting';
  nominate(game, ids.spy, ids.soldier, 2);
  const pending = nominate(game, ids.empath, ids.imp, null);
  assert.equal(voteStanding(game).nominee, null);
  assert.throws(() => recordVote(game, pending.id, 2, [ids.chef, ids.chef]), /fantasma/);
  assert.equal(pending.votes, null);
  recordVote(game, pending.id, 0);
  assert.throws(() => recordVote(game, pending.id, 3, [ids.chef]), /pendiente/);
  assert.equal(findSeat(game, ids.chef).ghost, 'available');
  assert.equal(pending.votes, 0);
  assert.equal(voteStanding(game).nominee, ids.soldier);
});

test('A poisoned Scarlet Woman cannot save the Demon from the Slayer even with ten alive', () => {
  const { game, ids } = deal([
    'imp', 'scarlet_woman', 'poisoner', 'slayer', 'chef', 'empath', 'monk', 'soldier', 'mayor', 'virgin',
  ]);
  act(game, 'poisoner', ids.scarlet_woman);
  advance(game);
  slay(game, ids.slayer, ids.imp);
  assert.equal(findSeat(game, ids.scarlet_woman).role, 'scarlet_woman');
  assert.equal(apparentWin(game).team, 'good');
});

test('Executing a poisoned Saint does not trigger a delayed loss when poison expires', () => {
  const { game, ids } = deal(['imp', 'poisoner', 'saint', 'chef', 'undertaker', 'soldier']);
  act(game, 'poisoner', ids.saint);
  advance(game);
  execute(game, ids.saint);
  assert.equal(apparentWin(game), null);
  advance(game);
  assert.equal(poisoned(game, findSeat(game, ids.saint)), false);
  assert.equal(previousExecutionDeath(game).impairedAtDeath, true);
  act(game, 'poisoner', ids.chef);
  act(game, 'imp', ids.soldier);
  assert.deepEqual(information(game, step(game, 'undertaker')).choices, [{ value: 'saint', status: 'truthful' }]);
  assert.equal(apparentWin(game), null);
});

test('A poisoned Mayor at three alive must survive until a healthy day ends without execution', () => {
  const { game, ids } = deal(['imp', 'poisoner', 'mayor', 'chef', 'empath']);
  advance(game);
  execute(game, ids.chef);
  advance(game);
  act(game, 'poisoner', ids.mayor);
  act(game, 'imp', ids.empath);
  advance(game);
  assert.equal(apparentWin(game, true), null);
  advance(game);
  act(game, 'poisoner', ids.chef);
  act(game, 'imp', ids.empath);
  advance(game);
  assert.equal(apparentWin(game), null);
  assert.equal(apparentWin(game, true).team, 'good');
});
