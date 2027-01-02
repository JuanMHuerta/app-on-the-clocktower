import assert from 'node:assert/strict';
import test from 'node:test';
import { table } from './quiz/fixture.js';
import { COUNTS, ROLES } from '../src/content.js';
import { amendEvent, changeGame, closeGame, createGame, editSeat, emptyBook, lastUndoable, newSeat, publicDayOf, publicTable, startGame, undo } from '../src/model.js';
import { reposition, herringOptions, assignToken, bagProblems, completeBag, reconcileSetup, assignment, expectedCounts, firstNightExplanation, firstNightOptions, physicalRoles, plannedInformation, setupWarnings, suggestBag } from '../src/setup.js';
import { preparedAlerts } from '../src/prepared-alerts.js';
import {
  advance, apparentWin, attack, bluffsFor, execute, executions, guarded, impaired, information, kill,
  neighbors, nightSteps, nominate, nominationWarnings, poisoned, previousExecutionDeath, registersAs,
  recordVote, resolveNight, scenes, setRole, skipVote, slay, targetsFor, voteStanding, voteStats,
} from '../src/rules.js';

function gameOf(roles, phase = 'night', round = 1) {
  const seats = roles.map((role, i) => ({
    ...newSeat({ id: String(i), name: `Player ${i}` }), role, believed: role, team: ROLES[role]?.team,
  }));
  const book = emptyBook();
  book.people = seats.map(({ id, name }) => ({ id, name, notes: '' }));
  book.sessions.push({ id: 'session', date: '2026-12-24', people: book.people.map(person => person.id) });
  const id = createGame(book, 'session');
  const game = book.games[0];
  Object.assign(game, { seats, phase, round, status: 'active' });
  return { book, game, id, seats };
}

const stepFor = (game, kind) => nightSteps(game).find(step => step.kind === kind);
const choices = (game, kind, targets) => information(game, stepFor(game, kind), targets).choices;
const matches = (game, kind, targets) => choices(game, kind, targets)
  .filter(value => ['truthful', 'registration', 'herring'].includes(value.status)).map(value => value.value);
function record(game, kind, ...targets) {
  return resolveNight(game, stepFor(game, kind), { targets });
}

test('Bag suggestions honor all printed player counts including a Baron swap', () => {
  for (const count of Object.keys(COUNTS).map(Number)) {
    for (const random of [() => 0, () => .51, () => .99, Math.random]) {
      const bag = suggestBag(count, random);
      assert.equal(new Set(bag).size, count);
      const expected = expectedCounts(count, bag.includes('baron'));
      for (const type of Object.keys(expected)) {
        assert.equal(bag.filter(id => ROLES[id].type === type).length, expected[type]);
      }
    }
  }
  assert.deepEqual(expectedCounts(5, true), { townsfolk: 1, outsider: 2, minion: 1, demon: 1 });
  assert.deepEqual(expectedCounts(15, true), { townsfolk: 7, outsider: 4, minion: 3, demon: 1 });
});

test('Drunk distribution assigns the person who drew the substitute and wakes them as perceived', () => {
  const { game } = gameOf(['washerwoman', 'chef', 'drunk', 'butler', 'baron', 'imp']);
  game.status = 'setup';
  game.setup.bag = ['washerwoman', 'chef', 'drunk', 'saint', 'butler', 'baron', 'imp'];
  game.setup.bag.splice(3, 1);
  game.setup.drunkAs = 'empath';
  game.setup.drawn = { 0: 'washerwoman', 1: 'chef', 2: 'empath', 3: 'butler', 4: 'baron', 5: 'imp' };
  assert.deepEqual(physicalRoles(game.setup), ['washerwoman', 'chef', 'empath', 'butler', 'baron', 'imp']);
  assert.deepEqual(assignment(game.setup, '2'), { role: 'drunk', believed: 'empath' });
  assert.match(setupWarnings(game).join(' '), /distribución/);
  assert.throws(() => startGame(game), /distribución/);
  game.setup.bag[0] = 'saint';
  game.setup.drawn[0] = 'saint';
  startGame(game);
  assert.equal(stepFor(game, 'empath').actor, '2');
  assert.ok(choices(game, 'empath').some(value => value.status === 'false'));
  assert.ok(!bluffsFor(game).includes('empath'));
});

test('First-night plans follow swapped tokens and distinguish a Drunk recipient from a Drunk target', () => {
  const bag = ['librarian', 'investigator', 'chef', 'drunk', 'scarlet_woman', 'imp'];
  const { game } = gameOf(bag);
  game.status = 'setup';
  Object.assign(game.setup, { bag, drunkAs: 'washerwoman', firstNight: {
    librarian: { answer: 'drunk', targets: ['drunk', 'chef'] },
    investigator: { answer: 'scarlet_woman', targets: ['scarlet_woman', 'drunk'] },
    washerwoman: { answer: 'soldier', targets: ['imp', 'chef'] },
  } });
  assert.deepEqual(firstNightOptions(game.setup, 'librarian').map(o => o.answer), ['drunk']);
  physicalRoles(game.setup).slice(0, -1).forEach((role, i) => assignToken(game, String(i), role));
  assignToken(game, '5', 'washerwoman');
  startGame(game);
  assert.equal(stepFor(game, 'washerwoman').actor, '5');
  assert.deepEqual(plannedInformation(game, stepFor(game, 'washerwoman')), { answer: 'soldier', targets: ['2', '3'] });
  assert.deepEqual(plannedInformation(game, stepFor(game, 'librarian')), { answer: 'drunk', targets: ['2', '5'] });
  assert.deepEqual(plannedInformation(game, stepFor(game, 'investigator')), { answer: 'scarlet_woman', targets: ['4', '5'] });
  assert.deepEqual(game.nightActions, {});
  game.round = 2;
  assert.equal(plannedInformation(game, { kind: 'washerwoman', actor: '5' }), null);
});

test('A poisoned recipient is flagged before their prepared clue and may receive a false answer', () => {
  const { game } = gameOf(['washerwoman', 'chef', 'empath', 'poisoner', 'imp']);
  game.setup.bag = game.seats.map(seat => seat.role);
  game.setup.drawn = Object.fromEntries(game.seats.map(seat => [seat.id, seat.role]));
  game.setup.firstNight = { washerwoman: { answer: 'chef', targets: ['chef', 'imp'] } };
  assert.deepEqual(preparedAlerts(game, nightSteps(game)), []);
  record(game, 'poisoner', '0');
  const alerts = preparedAlerts(game, nightSteps(game));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].message, /Lavandera.*estado cambió.*antes de despertar/);
  assert.ok(choices(game, 'washerwoman', ['1', '4']).some(choice => choice.value === 'empath' && choice.status === 'false'));
  assert.deepEqual(plannedInformation(game, stepFor(game, 'washerwoman')), { answer: 'chef', targets: ['1', '4'] });
  setRole(game, game.seats[1], 'soldier');
  assert.deepEqual(plannedInformation(game, stepFor(game, 'washerwoman')), { answer: 'chef', targets: ['1', '4'] });
  game.effects = [];
  assert.match(preparedAlerts(game, nightSteps(game))[0].message, /persona señalada cambió/);
});

test('Bag edits drop affected plans and keep valid zero or registration answers', () => {
  const bag = ['librarian', 'investigator', 'chef', 'recluse', 'spy', 'imp'];
  const { game } = gameOf(bag);
  game.status = 'setup';
  Object.assign(game.setup, { bag, firstNight: {
    librarian: { answer: 0, targets: [] },
    investigator: { answer: 'baron', targets: ['recluse', 'chef'] },
  } });
  reconcileSetup(game);
  assert.deepEqual(firstNightOptions(game.setup, 'investigator').find(o => o.answer === 'baron').matches, ['recluse']);
  const edited = structuredClone(game);
  edited.setup.bag[2] = 'soldier';
  reconcileSetup(edited);
  assert.deepEqual(edited.setup.firstNight, { librarian: { answer: 0, targets: [] } });
  edited.setup.bag[3] = 'saint';
  reconcileSetup(edited);
  assert.deepEqual(edited.setup.firstNight, {});
  bag.slice(0, -1).forEach((role, i) => assignToken(game, String(i), role));
  startGame(game);
  assert.deepEqual(plannedInformation(game, stepFor(game, 'librarian')), { answer: 0, targets: [] });
  const plan = plannedInformation(game, stepFor(game, 'investigator'));
  assert.ok(matches(game, 'investigator', plan.targets).includes(plan.answer));
  game.seats[3].poisoned = true;
  assert.ok(!matches(game, 'investigator', plan.targets).includes(plan.answer));
});

test('First-night card explanations distinguish truth, registration and impaired information', () => {
  const setup = { bag: ['washerwoman', 'chef', 'recluse', 'poisoner', 'imp'], drunkAs: '' };
  assert.match(firstNightExplanation(setup, 'washerwoman', 'chef', ['chef', 'imp']), /Veraz/);
  assert.match(firstNightExplanation(setup, 'investigator', 'baron', ['recluse', 'chef']), /registro.*Recluso/i);
  assert.match(firstNightExplanation(setup, 'washerwoman', 'chef', ['poisoner', 'imp']), /Falsa/);
  setup.bag[0] = 'drunk';
  setup.drunkAs = 'washerwoman';
  assert.match(firstNightExplanation(setup, 'washerwoman', 'chef', ['poisoner', 'imp']), /Falsa.*Borracho/);
  assert.match(firstNightExplanation(setup, 'librarian', 0), /Falsa.*forasteros/);
});

test('Bag checklist identifies each incomplete selection and allows an optional plan to be cleared', () => {
  const { game } = gameOf(['washerwoman', 'chef', 'empath', 'poisoner', 'imp']);
  game.status = 'setup';
  Object.assign(game.setup, { bag: ['washerwoman', 'chef', 'empath', 'poisoner', 'imp'], firstNight: {
    washerwoman: { answer: 'chef', targets: ['chef'] },
  } });
  assert.ok(bagProblems(game).some(value => /Lavandera.*falta 1/.test(value)));
  delete game.setup.firstNight.washerwoman;
  assert.deepEqual(bagProblems(game), []);
  game.setup.bag[1] = 'fortune_teller';
  assert.ok(bagProblems(game).some(value => /señuelo de la Adivina/.test(value)));
});

test('Only tables of seven or more receive starting evil information', () => {
  for (const count of [5, 6, 7, 15]) {
    const { game } = gameOf(['imp', 'spy', ...Array(count - 2).fill('chef')]);
    assert.equal(Boolean(stepFor(game, 'minions')), count >= 7);
    assert.equal(Boolean(stepFor(game, 'demon_info')), count >= 7);
    assert.equal(stepFor(game, 'imp'), undefined);
    assert.ok(stepFor(game, 'spy'));
  }
});

test('Washerwoman, Librarian and Investigator can use registration and cannot show an unrelated healthy result', () => {
  const { game, seats } = gameOf(['washerwoman', 'librarian', 'investigator', 'spy', 'recluse', 'imp', 'chef']);
  assert.ok(matches(game, 'washerwoman', ['3', '4']).includes('soldier'));
  assert.ok(matches(game, 'librarian', ['3', '4']).includes('drunk'));
  assert.ok(matches(game, 'librarian', []).includes(0));
  assert.ok(matches(game, 'investigator', ['3', '4']).includes('scarlet_woman'));
  assert.deepEqual(choices(game, 'librarian', ['3', '6']).filter(option => option.value !== 0).map(option => option.status),
    ['registration', 'registration', 'registration', 'registration']);
  assert.equal(choices(game, 'librarian', ['3', '4']).find(option => option.value === 'recluse').status, 'truthful');
  assert.equal(choices(game, 'librarian', []).find(option => option.value === 0).status, 'registration');
  assert.equal(matches(game, 'washerwoman', ['4', '5']).length, 0);
  seats[3].poisoned = true;
  assert.deepEqual(registersAs(game, seats[3]), ['spy']);
  assert.equal(matches(game, 'washerwoman', ['3', '4']).length, 0);
  seats[2].drunk = true;
  assert.ok(choices(game, 'investigator', ['0', '1']).some(value => value.status === 'false'));
});

test('Chef uses wraparound seating and registration can vary per pair', () => {
  const { game } = gameOf(['imp', 'recluse', 'baron', 'empath', 'chef', 'soldier']);
  assert.deepEqual(matches(game, 'chef'), [0, 1, 2]);
  assert.deepEqual(choices(game, 'chef').map(option => option.status), ['truthful', 'registration', 'registration']);
  game.seats[5].team = 'evil';
  assert.deepEqual(matches(game, 'chef'), [1, 2, 3]);
});

test('Empath looks past corpses and can count the Recluse as evil or good', () => {
  const { game, seats } = gameOf(['empath', 'soldier', 'recluse', 'mayor', 'imp']);
  seats[1].alive = false;
  assert.deepEqual(neighbors(game, '0').map(seat => seat.id), ['4', '2']);
  assert.deepEqual(matches(game, 'empath').sort(), [1, 2]);
  assert.deepEqual(choices(game, 'empath').map(option => option.status), ['truthful', 'registration']);
});

test('Fortune Teller detects the red herring and a dead demon, with optional dead Recluse registration', () => {
  const { game, seats } = gameOf(['fortune_teller', 'imp', 'recluse', 'soldier', 'chef']);
  seats[0].redHerring = '3';
  seats[1].alive = false;
  seats[2].alive = false;
  assert.deepEqual(matches(game, 'fortune_teller', ['1', '4']), [true]);
  assert.deepEqual(matches(game, 'fortune_teller', ['3', '4']), [true]);
  assert.deepEqual(choices(game, 'fortune_teller', ['3', '4']), [{ value: true, status: 'herring' }]);
  assert.deepEqual(matches(game, 'fortune_teller', ['2', '4']), [true, false]);
  assert.deepEqual(choices(game, 'fortune_teller', ['2', '4']).map(option => option.status), ['registration', 'truthful']);
  seats[2].drunk = true;
  assert.deepEqual(matches(game, 'fortune_teller', ['2', '4']), [false]);
  seats[0].redHerring = null;
  assert.ok(information(game, stepFor(game, 'fortune_teller'), ['2', '4']).uncertain);
});

test('Incomplete character data does not make an obvious Fortune Teller answer interchangeable', () => {
  const { game } = gameOf(['fortune_teller', 'imp', null, 'soldier', 'chef']);
  game.seats[0].redHerring = '3';
  assert.deepEqual(matches(game, 'fortune_teller', ['1', '2']), [true]);
  assert.deepEqual(choices(game, 'fortune_teller', ['2', '4']).map(value => value.status), ['possible', 'possible']);
});

test('Poisoner can target the dead, poison lasts through day, and ends on source death or at dusk', () => {
  const { game, seats } = gameOf(['poisoner', 'empath', 'imp', 'chef', 'soldier']);
  record(game, 'poisoner', '1');
  assert.equal(impaired(game, seats[1]), true);
  assert.ok(choices(game, 'empath').some(value => value.status === 'false'));
  advance(game);
  assert.equal(impaired(game, seats[1]), true);
  advance(game);
  assert.equal(impaired(game, seats[1]), false);
  seats[4].alive = false;
  record(game, 'poisoner', '4');
  assert.equal(poisoned(game, seats[4]), true);
  kill(game, '0', 'manual');
  assert.equal(poisoned(game, seats[4]), false);
});

test('Impaired Poisoner wastes the action and omitted poison leaves information uncertain', () => {
  const { game, seats } = gameOf(['poisoner', 'chef', 'imp', 'soldier', 'empath']);
  const step = stepFor(game, 'poisoner');
  resolveNight(game, step, {}, 'skipped');
  assert.equal(information(game, stepFor(game, 'chef')).uncertain, true);
  seats[0].drunk = true;
  resolveNight(game, step, { targets: ['1'] });
  assert.equal(poisoned(game, seats[1]), false);
  assert.equal(information(game, stepFor(game, 'chef')).uncertain, false);
});

test('Monk and Soldier stop a demon attack; a poisoned Soldier can die; Monk protection expires at dawn', () => {
  const { game, seats } = gameOf(['monk', 'imp', 'soldier', 'ravenkeeper', 'butler'], 'night', 2);
  assert.ok(!targetsFor(game, stepFor(game, 'monk')).some(seat => seat.id === '0'));
  record(game, 'monk', '3');
  assert.equal(guarded(game, seats[3]), true);
  assert.match(attack(game, '1', '3')[0], /protección/);
  assert.match(attack(game, '1', '2')[0], /protección/);
  seats[2].poisoned = true;
  assert.match(attack(game, '1', '2')[0], /murió/);
  assert.ok(!seats[2].alive);
  advance(game);
  assert.equal(guarded(game, seats[3]), false);
});

test('Mayor can redirect to a protected target or trigger a Ravenkeeper death', () => {
  const { game, seats } = gameOf(['imp', 'mayor', 'soldier', 'ravenkeeper', 'chef'], 'night', 2);
  assert.match(attack(game, '0', '1', { redirect: '2' })[0], /no causó/);
  assert.match(attack(game, '0', '1', { redirect: '3' })[0], /murió/);
  assert.equal(seats[1].alive, true);
  assert.equal(stepFor(game, 'ravenkeeper').actor, '3');
  assert.deepEqual(matches(game, 'ravenkeeper', ['4']), ['chef']);
});

test('Ravenkeeper dying impaired still receives simulated information and can target the dead', () => {
  const { game, seats } = gameOf(['imp', 'ravenkeeper', 'recluse', 'soldier', 'mayor'], 'night', 2);
  seats[1].poisoned = true;
  seats[2].alive = false;
  record(game, 'imp', '1');
  const answers = choices(game, 'ravenkeeper', ['2']);
  assert.ok(answers.find(option => option.value === 'recluse' && option.status === 'truthful'));
  assert.ok(answers.find(option => option.value === 'washerwoman' && option.status === 'false'));
});

test('Undertaker sees the true character of someone who died by execution, not a separate death', () => {
  const { game, seats } = gameOf(['undertaker', 'drunk', 'imp', 'soldier', 'chef', 'baron'], 'day');
  seats[1].believed = 'mayor';
  kill(game, '3', 'manual');
  execute(game, '1');
  advance(game);
  record(game, 'imp', '3');
  assert.equal(previousExecutionDeath(game).player, '1');
  assert.deepEqual(matches(game, 'undertaker'), ['drunk']);
});

test('Execution without death has no Undertaker trigger and the Soldier can be executed', () => {
  const { game, seats } = gameOf(['undertaker', 'mayor', 'imp', 'soldier', 'chef'], 'day');
  assert.throws(() => execute(game, '1', true), /sobrevivir/);
  assert.equal(executions(game).length, 0);
  kill(game, '1', 'manual');
  const execution = execute(game, '1');
  assert.equal(execution.survived, null);
  assert.throws(() => amendEvent(game, execution.id, { survived: true }), /supervivencia/);
  assert.equal(executions(game).length, 1);
  assert.equal(seats[1].alive, false);
  advance(game);
  assert.equal(stepFor(game, 'undertaker'), undefined);
  advance(game);
  execute(game, '3');
  assert.equal(seats[3].alive, false);
});

test('Virgin consumes her first valid nomination including while impaired and allows Spy registration', () => {
  const setup = () => gameOf(['virgin', 'spy', 'chef', 'imp', 'soldier'], 'day').game;
  const normal = setup();
  const nomination = nominate(normal, '1', '0', 4, true);
  assert.equal(nomination.triggered, true);
  assert.equal(nomination.votes, null);
  assert.equal(executions(normal)[0].player, '1');
  assert.throws(() => recordVote(normal, nomination.id, 4), /ya no está pendiente/);
  const immediate = setup();
  assert.equal(nominate(immediate, '2', '0', null).triggered, true);
  assert.equal(immediate.seats[2].alive, false);
  const poisonedVirgin = setup();
  poisonedVirgin.seats[0].drunk = true;
  assert.equal(nominate(poisonedVirgin, '2', '0', 2).triggered, false);
  assert.equal(poisonedVirgin.seats[0].used, true);
  const dead = setup();
  dead.seats[2].alive = false;
  assert.throws(() => nominate(dead, '2', '0', 2), /muerto/);
  assert.equal(dead.seats[0].used, false);
});

test('Slayer only works once and can kill a registering Recluse while a poisoned shot is spent', () => {
  const { game, seats } = gameOf(['slayer', 'recluse', 'imp', 'chef', 'soldier'], 'day');
  slay(game, '0', '1', true);
  assert.equal(seats[1].alive, false);
  assert.equal(executions(game).length, 0);
  slay(game, '0', '2');
  assert.equal(seats[2].alive, true);
  seats[0].used = false;
  seats[0].poisoned = true;
  slay(game, '0', '2');
  assert.equal(seats[0].used, true);
  assert.equal(seats[2].alive, true);
});

test('Butler chooses someone else, including the dead, and leaves a one-day reminder', () => {
  const { game, seats } = gameOf(['butler', 'saint', 'imp', 'chef', 'soldier']);
  seats[1].alive = false;
  assert.throws(() => record(game, 'butler', '0'), /selección/);
  record(game, 'butler', '1');
  assert.equal(game.effects[0].target, '1');
  advance(game);
  assert.equal(game.effects.length, 1);
  advance(game);
  assert.equal(game.effects.length, 0);
});

test('Scarlet Woman takes over at five living and the Imp can pass below five by self-attack', () => {
  const first = gameOf(['imp', 'scarlet_woman', 'poisoner', 'chef', 'soldier'], 'day');
  execute(first.game, '0');
  assert.equal(first.seats[1].role, 'imp');
  assert.equal(apparentWin(first.game), null);
  advance(first.game);
  assert.equal(stepFor(first.game, 'scarlet_woman').actor, '1');
  assert.equal(stepFor(first.game, 'imp').actor, '1');

  const second = gameOf(['imp', 'scarlet_woman', 'poisoner', 'soldier'], 'night', 2);
  attack(second.game, '0', '0', { successor: '2' });
  assert.equal(second.seats[2].role, 'imp');
  assert.equal(stepFor(second.game, 'imp'), undefined);
  assert.equal(stepFor(second.game, 'new_imp').actor, '2');

  const third = gameOf(['imp', 'scarlet_woman', 'chef', 'soldier'], 'day');
  execute(third.game, '0');
  assert.equal(third.seats[1].role, 'scarlet_woman');
  assert.equal(apparentWin(third.game).team, 'good');
});

test('Self-attack gives active Scarlet Woman priority and Imp with an impaired attack never passes', () => {
  const { game, seats } = gameOf(['imp', 'scarlet_woman', 'poisoner', 'chef', 'soldier'], 'night', 2);
  seats[0].poisoned = true;
  attack(game, '0', '0', { successor: '2' });
  assert.equal(seats[0].alive, true);
  seats[0].poisoned = false;
  attack(game, '0', '0', { successor: '2' });
  assert.equal(seats[1].role, 'imp');
  assert.equal(seats[2].role, 'poisoner');
});

test('Saint, Mayor and baseline victories are proposed from distinct conditions', () => {
  const make = roles => gameOf(roles, 'day').game;
  const saint = make(['saint', 'imp', 'mayor', 'chef', 'soldier']);
  execute(saint, '0');
  assert.equal(apparentWin(saint).team, 'evil');
  const impairedSaint = make(['saint', 'imp', 'mayor', 'chef', 'soldier']);
  impairedSaint.seats[0].drunk = true;
  execute(impairedSaint, '0');
  assert.equal(apparentWin(impairedSaint), null);
  const mayor = make(['mayor', 'imp', 'chef']);
  assert.equal(apparentWin(mayor), null);
  assert.equal(apparentWin(mayor, true).team, 'good');
  execute(mayor, '2');
  assert.equal(apparentWin(mayor, true).team, 'evil');
  assert.equal(apparentWin(mayor).team, 'evil');
  kill(mayor, '1', 'manual');
  assert.equal(apparentWin(mayor).team, 'good');
});

test('Vote standings handle thresholds, ties, missing totals and unknown ghost votes', () => {
  const { game, seats } = gameOf(['chef', 'mayor', 'monk', 'imp', 'soldier', 'spy'], 'day');
  kill(game, '5', 'manual');
  nominate(game, '0', '1', 3);
  assert.equal(voteStanding(game).nominee, '1');
  assert.equal(seats[5].ghost, 'available');
  assert.equal(voteStats(game).available, 6);
  seats[5].ghost = 'unknown';
  assert.equal(voteStats(game).available, 6);
  nominate(game, '1', '2', 3);
  assert.equal(voteStanding(game).tie, true);
  nominate(game, '2', '3', null);
  assert.equal(voteStanding(game).incomplete, true);
  assert.match(nominationWarnings(game, '2', '3', 7).join(' '), /nominó/);
});

test('Undo reverses a triggered execution and death together; historical edits carry before and after', () => {
  const { game, book, id } = gameOf(['virgin', 'chef', 'imp', 'mayor', 'soldier'], 'day');
  changeGame(book, id, 'Nomination', draft => nominate(draft, '1', '0', null));
  assert.equal(scenes(game).length, 3);
  assert.equal(game.seats[1].alive, false);
  undo(game);
  assert.equal(scenes(game).length, 0);
  assert.equal(game.seats[1].alive, true);
  assert.equal(game.seats[0].used, false);
  changeGame(book, id, 'Nomination', draft => nominate(draft, '0', '3', null));
  const row = game.events[0];
  changeGame(book, id, 'Close', draft => closeGame(draft, 'completed'));
  changeGame(book, id, 'Correction', draft => amendEvent(draft, row.id, { votes: 4 }));
  const audit = game.log.at(-1);
  assert.equal(audit.kind, 'correction');
  assert.equal(audit.delta.events.before[0].votes, null);
  assert.equal(audit.delta.events.after[0].votes, 4);
  assert.equal(lastUndoable(game), null);
});

test('Public projection omits hidden fields and holds deaths until dawn', () => {
  const { game, book, id } = gameOf(['imp', 'chef', 'soldier', 'spy', 'mayor'], 'night', 2);
  changeGame(book, id, 'Private death', draft => kill(draft, '1', 'attack'));
  assert.equal(publicTable(game).seats[1].alive, true);
  assert.deepEqual(Object.keys(publicTable(game).seats[1]), ['id', 'name', 'alive', 'ghost']);
  changeGame(book, id, 'Day', advance);
  assert.equal(publicTable(game).seats[1].alive, false);
});

test('Manual role changes reset ability and cease outgoing effects; a new round can wake start information again', () => {
  const { game, seats } = gameOf(['poisoner', 'empath', 'imp', 'chef', 'soldier']);
  record(game, 'poisoner', '1');
  setRole(game, seats[0], 'washerwoman');
  assert.equal(poisoned(game, seats[1]), false);
  assert.ok(stepFor(game, 'washerwoman'));
  advance(game);
  editSeat(game, '4', { alive: true, role: 'investigator', believed: 'investigator' });
  advance(game);
  assert.ok(stepFor(game, 'investigator'));
});

test('Active game is exclusive and the next game takes previous seating plus roster changes', () => {
  const { book, game } = gameOf(['imp', 'mayor', 'chef', 'soldier', 'spy']);
  assert.throws(() => createGame(book, 'session'), /partida en curso/);
  [game.seats[0], game.seats[2]] = [game.seats[2], game.seats[0]];
  closeGame(game, 'abandoned');
  book.people.push({ id: '5', name: 'New player' });
  book.sessions[0].people = ['0', '1', '2', '4', '5'];
  const id = createGame(book, 'session');
  const next = book.games.find(entry => entry.id === id);
  assert.deepEqual(next.seats.map(seat => seat.id), ['2', '1', '0', '4', '5']);
});

test('Strict physical draw, automatic final token and legal bluffs across all sizes', () => {
  for (let size = 5; size <= 15; size++) {
    const { game } = gameOf(Array(size).fill(null));
    game.status = 'setup';
    const setup = game.setup;
    setup.bag = suggestBag(size);
    if (setup.bag.includes('drunk')) setup.drunkAs = Object.keys(ROLES).find(id => ROLES[id].type === 'townsfolk' && !setup.bag.includes(id));
    reconcileSetup(game);
    assert.ok(completeBag(game));
    const tokens = physicalRoles(setup);
    assert.throws(() => assignToken(game, '0', 'drunk'), /bolsa/);
    assignToken(game, '0', tokens[0]);
    assert.throws(() => assignToken(game, '1', tokens[0]), /asignada/);
    assert.throws(() => startGame(game), /sin registrar/);
    for (let i = 1; i < size - 1; i++) assignToken(game, String(i), tokens[i]);
    assert.equal(setup.drawn[size - 1], tokens.at(-1));
    assignToken(game, '0', tokens.at(-1));
    assert.equal(setup.drawn[size - 1], tokens[0]);
    if (setup.bag.includes('fortune_teller')) setup.redHerring = game.seats.find(p => ROLES[assignment(setup, p.id).role].team === 'good').id;
    startGame(game);
    assert.equal(new Set(setup.bluffs).size, size >= 7 ? 3 : 0);
    assert.ok(setup.bluffs.every(id => bluffsFor(game).includes(id)));
  }
});

test('Moving a player before another preserves everyone else in clockwise order', () => {
  const { seats } = gameOf(['imp', 'chef', 'monk', 'soldier', 'spy']);
  const order = () => seats.map(p => p.id).join('');
  reposition(seats, '1', '4', true);
  assert.equal(order(), '02314');
  reposition(seats, '4', '0', true);
  assert.equal(order(), '40231');
  reposition(seats, '0', '3', false);
  assert.equal(order(), '43201');
});

test('Red herring follows the real role, including the Drunk, after swaps and loading older setups', () => {
  const { game } = gameOf(['fortune_teller', 'drunk', 'saint', 'baron', 'imp']);
  game.status = 'setup';
  const { setup } = game;
  setup.bag = game.seats.map(p => p.role);
  setup.drunkAs = 'chef';
  setup.redHerringRole = 'drunk';
  assert.deepEqual(herringOptions(setup), ['fortune_teller', 'drunk', 'saint']);
  for (const [index, role] of physicalRoles(setup).slice(0, 4).entries()) assignToken(game, String(index), role);
  assert.equal(setup.redHerring, '1');
  delete setup.redHerringRole;
  reconcileSetup(game);
  assert.equal(setup.redHerringRole, 'drunk');
  assignToken(game, '2', 'chef');
  assert.equal(setup.redHerring, '2');
  const copy = structuredClone(game);
  copy.setup.bag[1] = 'butler';
  reconcileSetup(copy);
  assert.equal(copy.setup.redHerringRole, '');
  assert.equal(copy.setup.redHerring, '');
  startGame(game);
  assert.equal(game.seats[0].redHerring, '2');
  assert.equal(game.seats[2].role, 'drunk');
});

test('Nominations enforce both eligibility lists, even during corrections, and reset at dawn', () => {
  const { game } = gameOf(['chef', 'imp', 'saint', 'spy', 'soldier']);
  advance(game);
  assert.equal(game.dayStage, 'discussion');
  assert.throws(() => nominate(game, '0', '1', 2), /Abre/);
  game.dayStage = 'voting';
  kill(game, '4', 'manual');
  assert.throws(() => nominate(game, '0', '4', 2), /viva/);
  assert.throws(() => nominate(game, '4', '0', 2), /muerto/);
  const row = nominate(game, '0', '1', 2);
  assert.throws(() => nominate(game, '0', '2', 2), /ya nominó/);
  assert.throws(() => nominate(game, '2', '1', 2), /ya fue nominada/);
  nominate(game, '1', '0', 3);
  assert.throws(() => amendEvent(game, row.id, { to: '0' }), /ya fue nominada/);
  assert.throws(() => amendEvent(game, row.id, { from: '4' }), /muerto/);
  assert.throws(() => amendEvent(game, row.id, { votes: 6 }), /supera/);
  execute(game, '0');
  assert.throws(() => nominate(game, '2', '3', 3), /ejecución/);
  amendEvent(game, row.id, { votes: 1 });
  advance(game);
  advance(game);
  assert.equal(game.dayStage, 'discussion');
  game.dayStage = 'voting';
  nominate(game, '1', '1', 2);
  assert.equal(voteStanding(game).nominee, '1');
});

test('Optional ghost ballots are bounded and undoable together with the result', () => {
  const { game, book, id } = gameOf(['chef', 'imp', 'mayor', 'spy', 'soldier', 'monk'], 'day');
  kill(game, '4', 'manual');
  kill(game, '5', 'manual');
  assert.equal(voteStats(game).required, 2);
  assert.equal(voteStats(game).available, 6);
  assert.throws(() => nominate(game, '1', '0', 7), /supera/);
  assert.throws(() => nominate(game, '1', '0', -1), /total/);
  assert.throws(() => nominate(game, '1', '0', 2.5), /total/);
  assert.throws(() => nominate(game, '1', '0', 3, false, ['4', '4']), /fantasma/);
  changeGame(book, id, 'Nomination', draft => nominate(draft, '1', '0', null));
  const ballot = game.events.at(-1);
  assert.equal(game.seats[4].ghost, 'available');
  changeGame(book, id, 'Votes', draft => recordVote(draft, ballot.id, 5, ['4']));
  assert.equal(voteStats(game).available, 5);
  assert.equal(voteStats(game).required, 6);
  assert.equal(game.seats[4].ghost, 'used');
  assert.equal(game.seats[5].ghost, 'available');
  assert.throws(() => nominate(game, '2', '1', 3, false, ['4']), /fantasma/);
  undo(game);
  assert.equal(voteStats(game).available, 6);
  assert.equal(game.events.at(-1).votes, null);
  assert.equal(voteStanding(game).incomplete, true);
  assert.equal(voteStanding(game).nominee, null);
});

test('Anonymous totals can include every unspent vote without spending tokens or inventing voters', () => {
  const { game, seats } = gameOf(['chef', 'imp', 'mayor', 'spy', 'soldier', 'monk'], 'day');
  kill(game, '4', 'manual');
  kill(game, '5', 'manual');
  const first = nominate(game, '0', '1', 6);
  assert.equal(voteStats(game).available, 6);
  const second = nominate(game, '1', '0', null);
  assert.throws(() => recordVote(game, second.id, 7), /supera/);
  recordVote(game, second.id, 6, ['4']);
  assert.equal(second.voterIds, undefined);
  assert.equal(seats[5].ghost, 'available');
  assert.equal(voteStats(game).available, 5);
  assert.throws(() => nominate(game, '2', '3', 6), /supera/);
  amendEvent(game, first.id, { votes: 5 });
  amendEvent(game, first.id, { votes: 6 });
  assert.throws(() => amendEvent(game, first.id, { votes: 7 }), /supera/);
});

test('External counts stay distinct from zero and pending votes, and can be filled in later', () => {
  const { game } = gameOf(['chef', 'imp', 'mayor', 'spy', 'soldier'], 'day');
  const row = nominate(game, '0', '1', null);
  skipVote(game, row.id);
  nominate(game, '2', '3', 4);
  assert.equal(row.votes, null);
  assert.equal(voteStanding(game).incomplete, false);
  assert.equal(voteStanding(game).nominee, null);
  const safe = publicDayOf(game);
  assert.equal(voteStanding(safe).external, true);
  assert.equal(safe.events[0].fromRole, undefined);
  recordVote(game, row.id, 0);
  assert.equal(voteStanding(game).nominee, '3');
  assert.throws(() => skipVote(game, row.id), /pendiente/);
});

test('Fresh games can seat a subset of a session without inheriting legacy rotation or private state', () => {
  const { book, game } = gameOf(['chef', 'imp', 'mayor', 'spy', 'soldier', 'monk'], 'day');
  game.rotation = 2;
  kill(game, '4', 'manual');
  closeGame(game, 'completed', 'good');
  const before = structuredClone(game);
  createGame(book, 'session', 'tb', ['0', '1', '3', '4', '5']);
  const next = book.games.at(-1);
  assert.equal(next.number, 2);
  assert.equal(next.rotation, 0);
  assert.equal(next.seats.length, 5);
  assert.ok(next.seats.every(p => p.alive && !p.ghost && !p.role && p.id !== '2'));
  assert.deepEqual(next.events, []);
  assert.deepEqual(game, before);
  assert.equal(book.sessions[0].people.length, 6);
});

test('A manual execution without nomination records leaves nomination and voting clues unknown', () => {
  const t = table('snv', ['town_crier', 'flowergirl', 'artist', 'fang_gu', 'pit_hag']);
  t.next();
  execute(t.game, t.seat('artist').id, false, 'manual');
  t.next();
  for (const kind of ['town_crier', 'flowergirl']) {
    assert.deepEqual(t.answer(kind).correct, []);
    assert.deepEqual(t.answer(kind).options, ['yes', 'no']);
  }
});
