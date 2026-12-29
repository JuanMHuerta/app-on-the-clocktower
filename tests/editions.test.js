import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, apparentWin, execute, changeRole, kill, mark, nightSteps, nominationOptions, nominate, playersAlive, recordVote, resolveNight, voteStats, works } from '../src/rules.js';
import { amendEvent, changeGame, createGame, emptyBook, publicDayOf, publishTable, startGame, undo } from '../src/model.js';
import { joinTraveller, leaveTraveller, exile } from '../src/travellers.js';
import { countBallot, narrator } from '../src/ballots.js';
import { dayActions, performDay } from '../src/day-actions.js';
import { nightTask } from '../src/night-tasks.js';
import { nightAnswer } from '../src/night-answers.js';
import { physicalRoles, reconcileSetup } from '../src/setup.js';
import { nightCards, spyCard } from '../src/night-cards.js';
import { preparedAlerts } from '../src/prepared-alerts.js';
import { plannedLink } from '../src/prep.js';

function table(bag, edition = 'bmr', extras = {}) {
  const book = emptyBook();
  book.people = bag.map((_, i) => ({ id: 'p' + i, name: 'Jugador ' + i }));
  book.sessions.push({ id: 'test', people: book.people.map(p => p.id) });
  createGame(book, 'test', edition);
  const game = book.games.at(-1);
  Object.assign(game.setup, { bag, freeCounts: true, ...extras });
  physicalRoles(game.setup).forEach((token, i) => { game.setup.drawn['p' + i] = token; });
  reconcileSetup(game);
  startGame(game);
  const seat = role => game.seats.find(p => p.role === role);
  const step = kind => {
    const value = nightSteps(game).find(s => s.kind === kind && !game.nightActions[s.id]);
    assert.ok(value, 'Expected pending step for ' + kind);
    return value;
  };
  function act(kind, input = {}) {
    const id = step(kind);
    changeGame(book, game.id, kind, state => resolveNight(state, id, input));
  }
  const next = () => advance(game);
  const night = () => { if (game.phase === 'night') next(); next(); };
  return { book, game, seat, act, next, night, step };
}

test('Active external protections are applied before consuming the Fool', () => {
  const { game, seat } = table(['fool', 'innkeeper', 'professor', 'assassin', 'po']);
  mark(game, seat('innkeeper').id, 'innkeeper_guard', seat('fool').id, { ability: 'innkeeper', untilDawn: true });
  assert.equal(kill(game, seat('fool').id, 'attack'), null);
  assert.equal(seat('fool').used, false);
  advance(game);
  assert.equal(execute(game, seat('fool').id).survived, true);
  assert.equal(seat('fool').used, true);
  assert.equal(seat('fool').alive, true);
  assert.equal(kill(game, seat('fool').id, 'tinker').role, 'fool');
});

test('Zombuul counts as dead to the table but keeps the game alive until its second death', () => {
  const { game, seat, next, night } = table(['zombuul', 'professor', 'assassin', 'grandmother', 'exorcist']);
  const zombie = seat('zombuul');
  next();
  execute(game, zombie.id);
  assert.equal(zombie.alive, false);
  assert.equal(zombie.ghost, 'available');
  assert.equal(playersAlive(game).length, 4);
  assert.equal(apparentWin(game), null);
  night();
  assert.ok(!nightSteps(game).some(s => s.kind === 'zombuul'));
  night();
  assert.ok(nightSteps(game).some(s => s.kind === 'zombuul'));
  next();
  execute(game, zombie.id);
  assert.ok(game.events.at(-1).hidden);
  assert.equal(apparentWin(game).team, 'good');
});

test('Actual characters, including the Lunatic, receive role-based links after a physical draw', () => {
  const { game, seat } = table(['grandmother', 'po', 'lunatic', 'godfather', 'tinker'], 'bmr', { links: { grandmother: 'lunatic' } });
  assert.equal(seat('lunatic').id, 'p1');
  assert.equal(seat('po').id, 'p2');
  assert.ok(seat('grandmother').link === 'p1');
  kill(game, 'p1', 'attack');
  assert.equal(seat('grandmother').alive, false);
  assert.equal(seat('po').alive, true);
});

test('A prepared Grandmother link stays with the dealt person and reports a later character change', () => {
  const { game, seat, step } = table(['grandmother', 'po', 'lunatic', 'godfather', 'tinker'], 'bmr', { links: { grandmother: 'lunatic' } });
  const id = seat('lunatic').id;
  const grandmother = step('grandmother');
  assert.deepEqual(plannedLink(game, grandmother), { targets: [id] });
  changeRole(game, seat('lunatic'), 'professor');
  assert.deepEqual(plannedLink(game, grandmother), { targets: [id] });
  assert.match(preparedAlerts(game, nightSteps(game))[0].message, /persona señalada cambió/);
});

test('A sober Pukka leaves poison until the next attack. Exorcism prevents a new choice, not the pending death', () => {
  const { game, seat, act, night } = table(['pukka', 'gambler', 'professor', 'assassin', 'exorcist']);
  act('pukka', { targets: [seat('gambler').id] });
  assert.ok(!works(game, seat('gambler'), 'gambler'));
  night();
  act('exorcist', { targets: [seat('pukka').id] });
  assert.ok(!nightSteps(game).some(step => step.kind === 'pukka'));
  act('pukka_delay');
  const death = game.events.find(e => e.type === 'death');
  assert.equal(death.impairedAtDeath, true);
  assert.equal(death.role, 'gambler');
  assert.equal(seat('pukka').previous, null);
  assert.ok(!game.effects.some(e => e.kind === 'pukka'));
});

test('A drunk Po still charges and resolves three choices in order until they pick a Goon', () => {
  const { game, seat, act, night } = table(['po', 'goon', 'tinker', 'assassin', 'gambler', 'exorcist']);
  night();
  seat('po').drunk = true;
  act('po', { charge: true });
  assert.ok(seat('po').charged);
  seat('po').drunk = false;
  night();
  act('po', { targets: [seat('tinker').id, seat('goon').id, seat('gambler').id] });
  assert.equal(seat('tinker').alive, false);
  assert.equal(seat('goon').team, 'evil');
  assert.equal(seat('gambler').alive, true);
  assert.equal(seat('po').charged, false);
  assert.equal(works(game, seat('po'), 'po'), false);
  undo(game);
  assert.equal(seat('tinker').alive, true);
  assert.equal(seat('po').charged, true);
  assert.equal(seat('goon').team, 'good');
});

test('Courtier effects expire after three nights and days, unlike a one-night Innkeeper shield', () => {
  const { game, seat, act, night } = table(['shabaloth', 'courtier', 'professor', 'assassin', 'innkeeper']);
  act('courtier', { role: 'assassin' });
  assert.equal(works(game, seat('assassin'), 'assassin'), false);
  night();
  const targets = [seat('courtier').id, seat('professor').id];
  act('innkeeper', { targets, secondary: targets[1] });
  act('shabaloth', { targets });
  assert.ok(seat('professor').alive);
  assert.ok(seat('courtier').alive);
  night();
  assert.equal(works(game, seat('assassin'), 'assassin'), false);
  assert.ok(works(game, seat('professor'), 'professor'));
  act('shabaloth', { targets: [targets[1], seat('innkeeper').id] });
  assert.equal(seat('professor').alive, false);
  night();
  assert.ok(works(game, seat('assassin'), 'assassin'));
  act('shabaloth', { revive: targets[1], targets: [seat('assassin').id, seat('innkeeper').id] });
  assert.ok(seat('professor').alive);
});

test('Professor revives a townsfolk with a fresh once-per-game ability. The Assassin bypasses it', () => {
  const { game, seat, act, night } = table(['po', 'professor', 'fool', 'assassin', 'grandmother']);
  const id = seat('fool').id;
  kill(game, id, 'attack');
  kill(game, id, 'attack');
  night();
  act('professor', { targets: [id] });
  assert.equal(seat('fool').used, false);
  assert.equal(seat('fool').alive, true);
  assert.equal(seat('fool').ghost, null);
  act('assassin', { targets: [id] });
  assert.equal(seat('fool').alive, false);
  night();
  assert.ok(!nightSteps(game).some(s => ['professor', 'assassin'].includes(s.kind)));
});

test('Evil Twin delays victory and punishes the execution of the good twin even after a demon dies', () => {
  const { game, seat, next } = table(['no_dashii', 'clockmaker', 'evil_twin', 'oracle', 'artist'], 'snv', { links: { evil_twin: 'artist' } });
  kill(game, seat('no_dashii').id, 'manual');
  assert.equal(apparentWin(game), null);
  next();
  execute(game, seat('artist').id);
  assert.equal(apparentWin(game).team, 'evil');
});

test('Fang Gu can jump once. The new Demon learns their role but cannot act again that night', () => {
  const { game, seat, night, act } = table(['fang_gu', 'sweetheart', 'mutant', 'witch', 'clockmaker', 'oracle'], 'snv');
  const original = seat('fang_gu');
  const next = seat('sweetheart');
  night();
  act('fang_gu', { targets: [next.id] });
  assert.equal(original.alive, false);
  assert.equal(next.role, 'fang_gu');
  assert.equal(next.team, 'evil');
  assert.equal(next.alive, true);
  assert.equal(apparentWin(game), null);
  assert.ok(nightSteps(game).some(s => s.actor === next.id && s.kind === 'notify'));
  assert.ok(!nightSteps(game).some(s => s.actor === next.id && s.kind === 'fang_gu'));
  night();
  act('fang_gu', { targets: [seat('mutant').id] });
  assert.equal(seat('mutant').alive, false);
  assert.equal(next.alive, true);
});

test('Vigormortis retains a dead minion and poisons the selected neighbouring townsfolk until it dies', () => {
  const { game, seat, act, night } = table(['vigormortis', 'oracle', 'witch', 'artist', 'clockmaker'], 'snv');
  night();
  act('vigormortis', { targets: [seat('witch').id], secondary: seat('artist').id });
  assert.ok(!seat('witch').alive);
  assert.ok(works(game, seat('witch'), 'witch'));
  assert.ok(!works(game, seat('artist'), 'artist'));
  seat('vigormortis').drunk = true;
  assert.ok(!works(game, seat('witch'), 'witch'));
  assert.ok(works(game, seat('artist'), 'artist'));
  seat('vigormortis').drunk = false;
  night();
  act('witch', { targets: [seat('artist').id] });
  kill(game, seat('vigormortis').id, 'manual');
  assert.ok(!works(game, seat('witch'), 'witch'));
  assert.ok(works(game, seat('artist'), 'artist'));
});

function useDay(game, kind, input = {}) {
  const action = dayActions(game).find(a => a.kind === kind);
  assert.ok(action, 'Expected a day action for ' + kind);
  performDay(game, action.id, input);
}

test('Witch removes the nominator but leaves the vote open. Public projections contain no causes or roles', () => {
  const { game, seat, act, next } = table(['fang_gu', 'witch', 'artist', 'sage', 'oracle', 'mutant'], 'snv');
  const cursed = seat('sage').id;
  act('witch', { targets: [cursed] });
  next();
  game.dayStage = 'voting';
  const entry = nominate(game, cursed, seat('artist').id, null);
  assert.ok(!seat('sage').alive);
  assert.ok(!entry.triggered);
  recordVote(game, entry.id, 3);
  entry.note = 'secret';
  publishTable(game);
  const day = publicDayOf(game);
  assert.equal(day.events.length, 1);
  assert.deepEqual(day.events[0].publicDeaths, [cursed]);
  assert.ok(!JSON.stringify(day.events).includes('witch'));
  assert.ok(!JSON.stringify(day).includes('secret'));
  assert.ok(day.seats.every(p => !p.role && !p.team));
  assert.equal(voteStats(day).living, 5);
});

test('Moonchild uses the selected alignment at the moment of choice and its own impairment at night', () => {
  const { game, seat, night, next, act } = table(['po', 'moonchild', 'goon', 'assassin', 'tinker'], 'bmr');
  next();
  const target = seat('goon');
  kill(game, seat('moonchild').id, 'manual');
  seat('moonchild').drunk = true;
  useDay(game, 'moonchild', { target: target.id });
  target.team = 'evil';
  night();
  seat('moonchild').drunk = false;
  act('moonchild');
  assert.equal(target.alive, false);
});

test('Juggler, Flowergirl and Town Crier have independent records and Vortox inverts townsfolk information', () => {
  const { game, seat, next, night, step } = table(['vortox', 'witch', 'juggler', 'flowergirl', 'town_crier', 'oracle'], 'snv');
  next();
  useDay(game, 'juggler', { guesses: [{ target: seat('witch').id, role: 'witch' }, { target: seat('witch').id, role: 'artist' }] });
  useDay(game, 'flowergirl', { correct: true });
  game.dayStage = 'voting';
  nominate(game, seat('witch').id, seat('oracle').id, 3);
  assert.equal(apparentWin(game, true).team, 'evil');
  night();
  const options = role => nightAnswer(game, nightTask(game, step(role))).options;
  assert.deepEqual(options('juggler'), [0,2]);
  assert.deepEqual(options('town_crier'), ['no']);
  seat('flowergirl').poisoned = true;
  assert.deepEqual(options('flowergirl'), ['no']);
  seat('vortox').drunk = true;
  assert.deepEqual(options('juggler'), [1]);
  assert.deepEqual(options('town_crier'), ['yes']);
});

test('A Philosopher learns a starting ability on a later night without changing character', () => {
  const { game, seat, night, act, step } = table(['fang_gu', 'philosopher', 'clockmaker', 'witch', 'oracle'], 'snv');
  act('philosopher', { pass: true });
  night();
  act('philosopher', { role: 'clockmaker' });
  const philosopher = seat('philosopher');
  assert.equal(step('clockmaker').actor, philosopher.id);
  assert.equal(works(game, seat('clockmaker'), 'clockmaker'), false);
  assert.ok(works(game, philosopher, 'clockmaker'));
  assert.equal(philosopher.role, 'philosopher');
  kill(game, philosopher.id, 'manual');
  assert.ok(works(game, seat('clockmaker'), 'clockmaker'));
});

test('A Snake Charmer swaps character and team, leaving the old Demon poisoned even after the new one dies', () => {
  const { game, seat, act } = table(['fang_gu', 'snake_charmer', 'dreamer', 'witch', 'oracle'], 'snv');
  const old = seat('fang_gu');
  const next = seat('snake_charmer');
  act('snake_charmer', { targets: [old.id] });
  assert.equal(next.role, 'fang_gu');
  assert.equal(next.team, 'evil');
  assert.equal(old.role, 'snake_charmer');
  assert.equal(old.team, 'good');
  assert.equal(old.believed, old.role);
  assert.equal(next.believed, next.role);
  kill(game, next.id, 'manual');
  assert.ok(!works(game, old, 'snake_charmer'));
});

test('Dead nominations depend on the script and do not disclose which character was drawn', () => {
  const { game, next, seat } = table(['po', 'assassin', 'tinker', 'gambler', 'gossip']);
  next();
  kill(game, seat('gossip').id, 'manual');
  publishTable(game);
  const day = publicDayOf(game);
  assert.ok(nominationOptions(day, 'to').some(p => p.id === seat('gossip').id));
  assert.ok(!nominationOptions(day, 'from').some(p => p.id === seat('gossip').id));
});

test('Mastermind waits through one more night and decides by the extra day execution', () => {
  const { game, next, seat } = table(['po', 'mastermind', 'tinker', 'gambler', 'gossip']);
  next();
  execute(game, seat('po').id);
  assert.equal(apparentWin(game, true), null);
  next();
  assert.equal(apparentWin(game), null);
  next();
  assert.equal(apparentWin(game), null);
  assert.equal(apparentWin(game, true).team, 'good');
  execute(game, seat('tinker').id);
  assert.equal(apparentWin(game, true).team, 'evil');
});

test('Traveller exile uses every seat, cannot reuse a call or spend a ghost token, and is not an execution', () => {
  const { game, seat, next } = table(['po', 'assassin', 'tinker', 'gossip', 'chambermaid']);
  const id = joinTraveller(game, { name: 'Helen', role: 'matron', team: 'evil', after: seat('po').id });
  assert.equal(game.seats[1].id, id);
  next();
  kill(game, seat('gossip').id, 'manual');
  assert.ok(!nominationOptions(game, 'to').some(p => p.id === id));
  exile(game, id, 3);
  assert.equal(seat('matron').alive, false);
  assert.equal(seat('gossip').ghost, 'available');
  assert.throws(() => exile(game, id, 6));
  execute(game, seat('tinker').id);
  leaveTraveller(game, id);
  assert.equal(game.seats.length, 5);
  assert.equal(game.departed[0].name, 'Helen');
});

test('Named ballots capture a voting demon at vote time without including the record in the public view', () => {
  const { game, seat, next, night, step } = table(['fang_gu', 'witch', 'flowergirl', 'town_crier', 'artist'], 'snv');
  next();
  game.dayStage = 'voting';
  const entry = nominate(game, seat('witch').id, seat('artist').id, null);
  const voters = [seat('fang_gu').id, seat('artist').id];
  recordVote(game, entry.id, null, [], voters);
  assert.equal(entry.votes, 2);
  assert.equal(entry.demonVoted, true);
  assert.deepEqual(entry.voterIds, voters);
  assert.ok(!('voterIds' in publicDayOf(game).events[0]));
  assert.ok(!('demonVoted' in publicDayOf(game).events[0]));
  night();
  assert.deepEqual(nightAnswer(game, nightTask(game, step('flowergirl'))).options, ['yes']);
});

test('Traveller votes can be negative, triple or donated. Removing the source restores the normal weight', () => {
  const { game, seat, act, next } = table(['imp','poisoner','chef','soldier','monk'], 'tb');
  const thief = joinTraveller(game, { name: 'Sue', role: 'thief', team: 'evil' });
  joinTraveller(game, { name: 'Ted', role: 'bureaucrat', team: 'good' });
  const beggar = joinTraveller(game, { name: 'Joe', role: 'beggar', team: 'good' });
  act('thief', { targets: [seat('chef').id] });
  act('bureaucrat', { targets: [seat('soldier').id] });
  next();
  const chosen = [seat('chef').id, seat('soldier').id];
  assert.equal(countBallot(game, chosen).votes, 2);
  assert.equal(countBallot(game, [chosen[0]]).votes, -1);
  assert.throws(() => countBallot(game, [beggar]));
  leaveTraveller(game, thief);
  assert.equal(countBallot(game, chosen).votes, 4);
  kill(game, seat('monk').id, 'manual');
  useDay(game, 'beggar', { target: seat('monk').id });
  assert.equal(seat('monk').ghost, 'used');
  game.dayStage = 'voting';
  const entry = nominate(game, beggar, chosen[0], null);
  recordVote(game, entry.id, null, [], [beggar]);
  assert.equal(entry.votes, 1);
  assert.throws(() => countBallot(game, [beggar]));
});

test('Bishop substitutions, Voudon votes and a Judge pardon leave the nomination order intact', () => {
  const { game, seat, next } = table(['po', 'assassin', 'tinker', 'gossip', 'chambermaid']);
  for (const role of ['bishop','voudon','judge']) joinTraveller(game, { name: role, role, team: 'good' });
  next();
  game.dayStage = 'voting';
  kill(game, seat('tinker').id, 'manual');
  assert.deepEqual(nominationOptions(game, 'from'), [narrator]);
  const entry = nominate(game, narrator.id, seat('po').id, null);
  recordVote(game, entry.id, null, [], [seat('tinker').id, seat('voudon').id]);
  assert.equal(entry.threshold, 1);
  assert.equal(entry.votes, 2);
  assert.equal(seat('tinker').ghost, 'available');
  useDay(game, 'judge', { target: seat('po').id, correct: false });
  assert.ok(entry.pardoned);
  assert.ok(!dayActions(game).some(a => a.kind === 'judge'));
});

test('Barista grants a second action and truth even under Vortox, and the Butcher ballot stands on its own', () => {
  const { game, seat, act, next, step } = table(['vortox','witch','clockmaker','artist','dreamer'], 'snv');
  joinTraveller(game, { role: 'barista', team: 'good', name: 'Joe' });
  joinTraveller(game, { role: 'butcher', team: 'good', name: 'Maria' });
  act('barista', { targets: [seat('clockmaker').id], option: 'sober' });
  assert.deepEqual(nightAnswer(game, nightTask(game, step('clockmaker'))).options, [1]);
  next();
  game.dayStage = 'voting';
  execute(game, seat('artist').id);
  useDay(game, 'butcher', { target: seat('witch').id });
  const ballot = game.events.at(-1);
  assert.equal(ballot.type, 'nomination');
  recordVote(game, ballot.id, 3);
  execute(game, ballot.to, false, 'butcher');
  next();
  act('barista', { targets: [seat('dreamer').id], option: 'double' });
  assert.equal(nightSteps(game).filter(s => s.kind === 'dreamer').length, 2);
});

test('A new Demon or Minion at night does not retroactively change a daytime nomination or vote', () => {
  const { game, seat, next, night, step } = table(['fang_gu', 'witch', 'flowergirl', 'town_crier', 'artist', 'oracle'], 'snv');
  next();
  game.dayStage = 'voting';
  const witch = seat('witch'), artist = seat('artist');
  const ballot = nominate(game, witch.id, artist.id, null);
  recordVote(game, ballot.id, null, [], [artist.id]);
  night();
  changeRole(game, witch, 'clockmaker');
  changeRole(game, artist, 'vigormortis');
  const answers = kind => nightAnswer(game, nightTask(game, step(kind))).options;
  assert.deepEqual(answers('town_crier'), ['yes']);
  assert.deepEqual(answers('flowergirl'), ['no']);
  amendEvent(game, ballot.id, { votes: 4 });
  assert.ok(!('voterIds' in ballot));
  assert.ok(!('demonVoted' in ballot));
  assert.deepEqual(answers('flowergirl'), ['yes', 'no']);
});

test('Editing a long journal records just the changed range and undo restores each nomination', () => {
  const { game, book, next, seat } = table(['fang_gu', 'witch', 'flowergirl', 'town_crier', 'artist'], 'snv');
  next();
  game.dayStage = 'voting';
  const first = nominate(game, seat('witch').id, seat('artist').id, null);
  nominate(game, seat('fang_gu').id, seat('witch').id, null);
  const before = structuredClone(game.events);
  changeGame(book, game.id, 'Votos', draft => recordVote(draft, first.id, null, [], [seat('artist').id]));
  const diff = game.log.at(-1).delta.events;
  assert.equal(diff.before.length, 1);
  assert.equal(diff.after.length, 1);
  assert.equal(diff.after[0].votes, 1);
  undo(game);
  assert.deepEqual(game.events, before);
});

test('Legion votes count as zero when only evil voted and still register for voting clues', () => {
  const { game, next } = table(['fang_gu', 'witch', 'flowergirl', 'town_crier', 'artist'], 'snv');
  for (const p of game.seats.slice(0, 2)) changeRole(game, p, 'legion');
  next();
  game.dayStage = 'voting';
  const entry = nominate(game, 'p0', 'p3', null);
  recordVote(game, entry.id, null, [], ['p0', 'p1']);
  assert.equal(entry.minionNominated, true);
  assert.equal(entry.votes, 0);
  assert.equal(entry.demonVoted, true);
  assert.equal(entry.evilOnly, true);
  assert.equal(countBallot(game, ['p0', 'p1', 'p4']).votes, 3);
  assert.ok(!('evilOnly' in publicDayOf(game).events[0]));
});

test('Magician and Poppy Grower prevent private identities from being disclosed to a Spy or Widow', () => {
  const { game, seat } = table(['imp', 'spy', 'mayor', 'chef', 'soldier'], 'tb');
  const chef = seat('chef'), mayor = seat('mayor');
  changeRole(game, chef, 'magician');
  const payload = spyCard(game);
  for (const p of [chef, seat('imp')]) {
    const row = payload.spy.find(s => s.name === p.name);
    assert.equal(row.role, null);
    assert.equal(row.effects, 'Ficha oculta');
    assert.ok(!('team' in row));
  }
  changeRole(game, mayor, 'poppy_grower');
  assert.equal(spyCard(game), null);
  const actor = seat('spy');
  changeRole(game, actor, 'widow');
  assert.deepEqual(nightCards(game, { kind: 'widow', actor, chosen: [] }, {}), []);
  mayor.drunk = true;
  assert.ok(nightCards(game, { kind: 'widow', actor, chosen: [] }, {})[0].payload.spy);
});

test('Replacing the last Demon with an absent Townsfolk suggests a good win', () => {
  const { game, seat, act, night } = table(['fang_gu', 'pit_hag', 'artist', 'sage', 'oracle'], 'snv');
  night();
  act('pit_hag', { targets: [seat('fang_gu').id], role: 'clockmaker' });
  assert.equal(apparentWin(game).team, 'good');
});
