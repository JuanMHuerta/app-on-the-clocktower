import assert from 'node:assert/strict';
import test from 'node:test';
import { allRoles, catalogIds, ROLES, rolesFor, SCRIPT_FIRST, SCRIPT_LATER } from '../src/content.js';
import { scriptsOf, editions, saveScript, copyName, removeScript, getScript, applyScript, parseScript, exportScript,
  residentsOf, travellersFor, countGroups, matchesRole } from '../src/scripts.js';
import { changeGame, closeGame, createGame, emptyBook, startGame, undo } from '../src/model.js';
import { distribution, fitsBag, suggestSetup } from '../src/bag.js';
import { completeBag, physicalRoles, reconcileSetup, setupWarnings } from '../src/setup.js';
import { interactions } from '../src/jinxes.js';
import { icons } from '../src/character-icons.js';
import { nightSteps } from '../src/rules.js';

function build(size, scriptId, book = emptyBook()) {
  book.people = Array.from({ length: size }, (_, i) => ({ id: 'player' + i, name: 'Person ' + i }));
  book.sessions = [{ id: 'group', date: '2026-12-28', people: book.people.map(p => p.id) }];
  createGame(book, 'group', scriptId);
  return book.games.at(-1);
}

test('The three complete editions have 72 different resident roles and 15 recommended Travellers', () => {
  assert.deepEqual(editions.map(e => e.name), ['Trouble Brewing', 'Bad Moon Rising', 'Sects & Violets']);
  const residents = editions.flatMap(residentsOf);
  assert.equal(new Set(residents).size, 72);
  assert.equal(new Set(editions.flatMap(e => e.roles)).size, 87);
  for (const script of editions) {
    assert.deepEqual(countGroups(script.roles), {
      townsfolk: 13, outsider: 4, minion: 4, demon: script.id === 'tb' ? 1 : 4, traveller: 5, fabled: 0, loric: 0,
    });
  }
  assert.equal(catalogIds.length, 181);
  assert.equal(new Set(catalogIds.map(id => icons[id])).size, catalogIds.length);
  for (const id of catalogIds) {
    assert.ok(icons[id]);
    assert.ok(ROLES[id].prompt.length > 20);
    assert.ok(matchesRole(id, ROLES[id].english));
  }
  assert.ok(matchesRole('baron', 'Baron'));
  for (const order of [SCRIPT_FIRST, SCRIPT_LATER]) {
    assert.strictEqual(new Set(order).size, order.length);
    assert.ok(order.every(id => catalogIds.includes(id) || ['minions', 'demon_info', 'new_imp'].includes(id)));
  }
  assert.equal(interactions(catalogIds).length, 131);
});

test('Every edition deals a legal, complete bag for 5–15 players with role-specific physical tokens', () => {
  let seed = 23576;
  function random() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  const covered = new Set();
  for (const script of editions) {
    for (let size = 5; size <= 15; size++) {
      for (let attempt = 0; attempt < 16; attempt++) {
        const game = build(size, script.id);
        const { setup } = game;
        const planned = suggestSetup(size, setup, random);
        assert.ok(planned, script.name + ' ' + size);
        Object.assign(setup, planned);
        if (setup.bag.includes('fortune_teller')) setup.redHerringRole = 'fortune_teller';
        assert.ok(completeBag(game));
        assert.ok(setup.bag.every(id => script.roles.includes(id)));
        setup.bag.forEach(id => covered.add(id));
        const tokens = physicalRoles(setup);
        assert.equal(tokens.length, size);
        assert.equal(new Set(tokens).size, size);
        game.seats.forEach((p,i) => { setup.drawn[p.id] = tokens[i]; });
        reconcileSetup(game);
        assert.deepEqual(setupWarnings(game), []);
        startGame(game);
        assert.deepEqual(game.seats.map(s => s.role).sort(), [...setup.bag].sort());
        assert.ok(nightSteps(game).every(s => !s.actor || game.seats.some(p => p.id === s.actor)));
      }
    }
  }
  assert.equal(covered.size, 72);
});

test('Distribution handles script changes and mixed modifiers', () => {
  assert.equal(distribution(7, { bag: ['fang_gu'] }).outsider, 1);
  assert.equal(distribution(7, { bag: ['vigormortis'] }).outsider, 0);
  assert.equal(distribution(12, { bag: ['vigormortis'] }).outsider, 1);
  assert.equal(distribution(12, { bag: ['godfather'], godfather: -1 }).outsider, 1);
  assert.equal(distribution(12, { bag: ['godfather'], godfather: 1 }).outsider, 3);
  assert.equal(distribution(9, { bag: ['godfather', 'baron', 'vigormortis'], godfather: -1 }).outsider, 2);
  const game = build(7, 'tb');
  game.setup.bag.push('imp');
  game.setup.drawn.a = 'imp';
  applyScript(game, editions[1]);
  assert.ok(!game.setup.bag.length && !Object.keys(game.setup.drawn).length);
  assert.ok(!fitsBag(7, ['imp'], game.setup));
  assert.ok(fitsBag(7, ['pukka'], game.setup));
  assert.ok(!fitsBag(7, ['pukka', 'po'], game.setup));
});

test('Edits become independent, uniquely named scripts. An active game keeps its own frozen-in-time contents', () => {
  const book = emptyBook();
  const original = getScript(book, 'bmr');
  const roles = original.roles.map(id => id === 'tinker' ? 'mutant' : id);
  const id = saveScript(book, { ...original, name: 'Niebla', roles });
  const copy = getScript(book, id);
  assert.ok(!copy.official);
  assert.ok(original.roles.includes('tinker'));
  assert.ok(!copy.roles.includes('tinker'));
  assert.throws(() => saveScript(book, { ...copy, name: '  niéblA ' }));
  assert.throws(() => removeScript(book, 'bmr'));
  const nextId = saveScript(book, { ...copy, name: copyName(book, copy.name), roles: [...copy.roles, 'chef'] });
  assert.equal(getScript(book, nextId).name, 'Niebla · 2');
  book.preferredScript = id;
  const game = build(7, undefined, book);
  assert.equal(game.script, copy.name);
  assert.equal(travellersFor(game).length, 5);
  assert.ok(rolesFor(game).includes('mutant'));
  assert.ok(!rolesFor(game).includes('chef'));
  Object.assign(game.setup, suggestSetup(7, game.setup));
  physicalRoles(game.setup).forEach((id, i) => { game.setup.drawn['player' + i] = id; });
  startGame(game);
  assert.throws(() => applyScript(game, editions[0]));
  removeScript(book, id);
  assert.equal(book.preferredScript, 'tb');
  assert.equal(game.script, 'Niebla');
  assert.deepEqual(rolesFor(game), residentsOf(copy));
  assert.equal(scriptsOf(book).length, 4);
  closeGame(game, 'completed', 'good');
  assert.equal(build(7, undefined, book).scriptId, 'tb');
});

test('Script Tool JSON round-trips compact IDs and ignores remote images and scripted content', () => {
  const draft = parseScript('\uFEFF[{"id":"_meta","name":"X","image":"https://example.org"}, "fortune_teller", {"id":"fanggu","name":"X", "image":"x"}, "pit-hag", "lilmonsta"]');
  assert.deepEqual(draft.roles, ['fortune_teller','fang_gu','pit_hag','lil_monsta']);
  assert.equal(draft.name, 'X');
  assert.ok(!exportScript(draft).includes('https:'));
  for (const original of [...editions, { ...draft, roles: catalogIds }]) {
    const next = parseScript(exportScript(original));
    assert.deepEqual(next.roles, original.roles);
    assert.equal(next.name, original.name);
    assert.equal(next.art, original.art);
  }
  for (const text of ['bad','[]','{}','[null]','["__proto__"]','["constructor"]','["no_such_role"]','["fanggu","fang_gu"]',' '.repeat(256001)]) {
    assert.throws(() => parseScript(text));
  }
  assert.throws(() => saveScript(emptyBook(), { name: 'Falso', roles: ['x'] }));
  assert.throws(() => saveScript(emptyBook(), { name: 'Trouble Brewing', roles: ['chef'] }));
});

test('Legacy books and games load with the original residents and can adopt a custom script', () => {
  const book = emptyBook();
  delete book.scripts;
  delete book.preferredScript;
  const game = build(7, 'tb', book);
  delete game.setup.roleIds;
  delete game.setup.travellerIds;
  delete game.scriptId;
  assert.equal(rolesFor(game).length, 22);
  assert.equal(travellersFor(game).length, 5);
  const id = saveScript(book, { name: 'Guion largo', roles: allRoles });
  changeGame(book, game.id, 'Nuevo guion', g => applyScript(g, getScript(book, id)));
  assert.equal(rolesFor(game).length, 138);
  undo(game);
  assert.equal(rolesFor(game).length, 22);
});

test('Selected characters for a custom clue follow the final draw, including repeated tokens', async () => {
  const { plannedCue, resolveTargets } = await import('../src/prep.js');
  const { plansComplete, assignToken } = await import('../src/setup.js');
  const book = emptyBook();
  const bag = ['noble', 'knight', 'clockmaker', 'witch', 'po'];
  const id = saveScript(book, { name: 'La pista', roles: bag });
  const game = build(5, id, book);
  game.setup.bag = bag;
  game.setup.cues = { noble: ['po', 'knight'] };
  assert.equal(plansComplete(game.setup), false);
  game.setup.cues.noble.push('clockmaker');
  for (let i = 0; i < 4; i++) assignToken(game, 'player' + i, bag[i]);
  assignToken(game, 'player4', 'witch');
  assert.equal(plansComplete(game.setup), true);
  startGame(game);
  const step = nightSteps(game).find(s => s.kind === 'noble');
  assert.deepEqual(plannedCue(game, step), { targets: ['player1','player2','player3'] });
  game.seats.find(seat => seat.id === 'player1').role = 'artist';
  assert.deepEqual(plannedCue(game, step), { targets: ['player1','player2','player3'] });
  const copies = [0,1,2].map(id => ({ id, role: 'village_idiot' }));
  assert.deepEqual(resolveTargets(copies, ['village_idiot'], 0), [1]);
  assert.deepEqual(resolveTargets(copies, ['village_idiot', 'village_idiot'], 0), [1,2]);
});

test('Demon, Snitch and Lunatic setup cards survive a token swap and stay independent', async () => {
  const { plannedCue } = await import('../src/prep.js');
  const { assignToken } = await import('../src/setup.js');
  const book = emptyBook();
  const bag = ['lunatic', 'snitch', 'godfather', 'po', 'sailor', 'gambler', 'professor', 'fool'];
  const spare = ['chambermaid', 'gossip', 'courtier', 'innkeeper', 'tinker'];
  const id = saveScript(book, { name: 'El consejo', roles: [...bag, ...spare] });
  const game = build(8, id, book);
  const { setup } = game;
  const bluffs = spare.slice(0, 3), snitchBluffs = spare.slice(2), lunaticBluffs = ['sailor', 'professor', 'fool'];
  Object.assign(setup, { bag, bluffs, snitchBluffs, lunaticBluffs, cues: { lunatic: ['professor'] } });
  reconcileSetup(game);
  for (let i = 0; i < bag.length - 1; i++) assignToken(game, 'player' + i, bag[i]);
  assignToken(game, 'player5', 'professor');
  startGame(game);
  assert.deepEqual(setup.bluffs, bluffs);
  assert.deepEqual(setup.snitchBluffs, snitchBluffs);
  assert.deepEqual(setup.lunaticBluffs, lunaticBluffs);
  const step = nightSteps(game).find(s => s.kind === 'lunatic');
  assert.deepEqual(plannedCue(game, step), { targets: ['player5'] });
});
