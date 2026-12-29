import assert from 'node:assert/strict';
import { quiz, table } from './fixture.js';
import { align, truthMode } from '../../src/abilities.js';
import { dayActions } from '../../src/day-actions.js';
import { roleName } from '../../src/content.js';
import { clueWarnings } from '../../src/night-answers.js';
import { nightCards } from '../../src/night-cards.js';
import { taskProblem } from '../../src/powers.js';
import { apparentWin, execute, impaired, kill, mark, nominate, poisoned, recordVote } from '../../src/rules.js';

const snv = (bag) => table('snv', bag);
const id = (t, role) => t.seat(role).id;
const alive = (t, role, expected = true) => assert.equal(t.seat(role).alive, expected, role);
const options = (t, kind, expected, ...targets) => assert.deepEqual(t.answer(kind, ...targets).options, expected);
const dispose = (t, role) => kill(t.game, id(t, role), 'manual');
function warning(t, kind, targets, fields) {
  const { step, task, input } = t.select(kind, targets, fields);
  return clueWarnings(t.game, step, task, input);
}
function vote(t, from, to, voters = []) {
  t.game.dayStage = 'voting';
  const nomination = nominate(t.game, ...t.ids(from, to), null);
  recordVote(t.game, nomination.id, null, [], t.ids(...voters));
  return nomination;
}
function pair(t, role) {
  t.act('evil_twin', [role]);
}
function marks(t, count) {
  assert.match(t.answer('mathematician').help, new RegExp('^' + count + ' marcadas'));
}

quiz('SV-E', [
  [
    'Clockmaker measures two clockwise seats to the nearest Minion',
    () => {
      const t = snv(['fang_gu', 'clockmaker', 'pit_hag', 'artist', 'sage']);
      options(t, 'clockmaker', [2]);
    },
  ],
  [
    'Dreamer offers Barber and an evil character',
    () => {
      const t = snv(['dreamer', 'barber', 'sage', 'fang_gu', 'pit_hag']);
      const fields = { role: 'barber', secondRole: 'fang_gu' };
      const { task, input } = t.select('dreamer', ['barber'], fields);
      assert.equal(taskProblem(t.game, task, input), null);
      assert.deepEqual(warning(t, 'dreamer', ['barber'], fields), []);
      assert.deepEqual(nightCards(t.game, task, input)[0].payload.lines, ['barber', 'fang_gu'].map(roleName));
    },
  ],
  [
    'Snake Charmer swaps roles and alignment with Fang Gu',
    () => {
      const t = snv(['snake_charmer', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.act('snake_charmer', ['fang_gu']);
      assert.deepEqual([t.seat('snake_charmer').role, t.seat('snake_charmer').team], ['fang_gu', 'evil']);
      assert.deepEqual([t.seat('fang_gu').role, t.seat('fang_gu').team], ['snake_charmer', 'good']);
      assert.ok(poisoned(t.game, t.seat('fang_gu')));
    },
  ],
  [
    'Mathematician counts one Storyteller-marked abnormality',
    () => {
      const t = snv(['mathematician', 'clockmaker', 'seamstress', 'fang_gu', 'pit_hag', 'poisoner']);
      t.act('poisoner', ['clockmaker']);
      t.act('clockmaker', [], { answer: 1, abnormal: true });
      mark(t.game, id(t, 'poisoner'), 'poisoner', id(t, 'seamstress'));
      t.act('seamstress', ['clockmaker', 'mathematician'], { answer: 'yes', abnormal: false });
      marks(t, 1);
    },
  ],
  [
    'Flowergirl learns that the Demon voted',
    () => {
      const t = snv(['flowergirl', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      vote(t, 'artist', 'sage', ['fang_gu']);
      t.night();
      options(t, 'flowergirl', ['yes']);
    },
  ],
  [
    'Town Crier learns no Minion nominated',
    () => {
      const t = snv(['town_crier', 'artist', 'klutz', 'fang_gu', 'pit_hag']);
      t.next();
      for (const [from, to] of [
        ['artist', 'klutz'],
        ['fang_gu', 'artist'],
        ['klutz', 'fang_gu'],
      ])
        vote(t, from, to);
      t.night();
      options(t, 'town_crier', ['no']);
    },
  ],
  [
    'Oracle counts two evil among four dead',
    () => {
      const t = snv(['oracle', 'artist', 'sage', 'fang_gu', 'pit_hag', 'dreamer', 'savant']);
      for (const r of ['artist', 'sage', 'fang_gu', 'pit_hag']) dispose(t, r);
      t.night();
      options(t, 'oracle', [2]);
    },
  ],
  [
    'Savant has truthful-mode guidance and records both authored statements',
    () => {
      const t = snv(['savant', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      assert.equal(truthMode(t.game, t.seat('savant'), 'savant'), 'true');
      t.day('savant', { note: 'El Artista está vivo.', other: 'El Sabio está muerto.' });
      assert.deepEqual(
        [t.events('ability')[0].note, t.events('ability')[0].other],
        ['El Artista está vivo.', 'El Sabio está muerto.'],
      );
    },
  ],
  [
    'Seamstress sees different alignments for Juggler and Fang Gu',
    () => {
      const t = snv(['seamstress', 'artist', 'juggler', 'fang_gu', 'pit_hag']);
      options(t, 'seamstress', ['no'], 'juggler', 'fang_gu');
    },
  ],
  [
    'Philosopher gains Artist and original Artist becomes drunk',
    () => {
      const t = snv(['philosopher', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.act('philosopher', [], { role: 'artist' });
      assert.equal(t.seat('philosopher').gained, 'artist');
      assert.ok(impaired(t.game, t.seat('artist')));
    },
  ],
  [
    'Healthy Artist can record the truthful answer about Evil Twin',
    () => {
      const t = snv(['artist', 'dreamer', 'sage', 'fang_gu', 'evil_twin']);
      t.next();
      assert.equal(truthMode(t.game, t.seat('artist'), 'artist'), 'true');
      t.day('artist', { note: '¿Jugador 5 es la Gemela malvada?', answer: 'yes' });
      assert.equal(t.events('ability')[0].answer, 'yes');
      assert.ok(!dayActions(t.game).some((a) => a.kind === 'artist'));
    },
  ],
  [
    'Four Juggler guesses yield two correct',
    () => {
      const t = snv(['juggler', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      t.day('juggler', {
        guesses: [
          ['artist', 'artist'],
          ['sage', 'sage'],
          ['fang_gu', 'vortox'],
          ['pit_hag', 'witch'],
        ].map(([target, role]) => ({ target: id(t, target), role })),
      });
      t.night();
      options(t, 'juggler', [2]);
    },
  ],
  [
    'Sage killed by Demon can see that Demon and a decoy',
    () => {
      const t = snv(['sage', 'artist', 'dreamer', 'fang_gu', 'pit_hag']);
      t.night();
      t.act('fang_gu', ['sage']);
      const { task, input } = t.select('sage', ['fang_gu', 'artist']);
      assert.deepEqual(warning(t, 'sage', ['fang_gu', 'artist']), []);
      assert.ok(warning(t, 'sage', ['pit_hag', 'artist']).some((w) => /demonio/.test(w)));
      assert.deepEqual(nightCards(t.game, task, input)[0].payload.lines, [
        t.seat('fang_gu').name,
        t.seat('artist').name,
      ]);
    },
  ],
  [
    'Discretionary Mutant execution closes ordinary nominations',
    () => {
      const t = snv(['mutant', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      t.day('mutant');
      t.game.dayStage = 'voting';
      alive(t, 'mutant', false);
      assert.throws(() => nominate(t.game, ...t.ids('artist', 'sage'), null), /ejecución/);
    },
  ],
  [
    'Sweetheart death can apply persistent drunkenness',
    () => {
      const t = snv(['sweetheart', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      execute(t.game, id(t, 'sweetheart'));
      t.night();
      t.act('sweetheart', ['artist']);
      assert.ok(impaired(t.game, t.seat('artist')));
      t.night();
      assert.ok(impaired(t.game, t.seat('artist')));
    },
  ],
  [
    'Barber swaps characters without changing alignment',
    () => {
      const t = snv(['barber', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      execute(t.game, id(t, 'barber'));
      t.night();
      t.act('barber', ['fang_gu', 'artist']);
      assert.deepEqual([t.seat('artist').role, t.seat('artist').team], ['fang_gu', 'good']);
      assert.deepEqual([t.seat('fang_gu').role, t.seat('fang_gu').team], ['artist', 'evil']);
    },
  ],
  [
    'Dead sober Klutz choosing evil loses for their team',
    () => {
      const t = snv(['klutz', 'artist', 'sage', 'vigormortis', 'pit_hag']);
      t.next();
      execute(t.game, id(t, 'klutz'));
      t.day('klutz', { target: id(t, 'vigormortis') });
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'Executing the good twin gives evil victory',
    () => {
      const t = snv(['evil_twin', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      pair(t, 'artist');
      t.next();
      execute(t.game, id(t, 'artist'));
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'Witch kills a nominator but leaves the ballot open',
    () => {
      const t = snv(['witch', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.act('witch', ['artist']);
      t.next();
      vote(t, 'artist', 'sage', ['sage']);
      alive(t, 'artist', false);
      assert.equal(t.events('nomination')[0].votes, 1);
      assert.equal(t.events('execution').length, 0);
    },
  ],
  [
    'Cerenovus madness execution is optional and ends the nomination stage if used',
    () => {
      const t = snv(['cerenovus', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.act('cerenovus', ['artist'], { role: 'clockmaker' });
      t.next();
      alive(t, 'artist');
      t.day('cerenovus');
      alive(t, 'artist', false);
      assert.equal(t.events('execution')[0].reason, 'cerenovus');
      assert.throws(() => vote(t, 'sage', 'pit_hag'), /ejecución/);
    },
  ],
  [
    'Pit-Hag creates an out-of-play Mutant',
    () => {
      const t = snv(['pit_hag', 'artist', 'sage', 'fang_gu', 'witch']);
      t.night();
      t.act('pit_hag', ['artist'], { role: 'mutant' });
      assert.equal(t.seat('artist').role, 'mutant');
    },
  ],
  [
    'First Fang Gu attack on an Outsider converts and replaces the Demon',
    () => {
      const t = snv(['fang_gu', 'mutant', 'artist', 'sage', 'pit_hag']);
      t.night();
      t.act('fang_gu', ['mutant']);
      alive(t, 'fang_gu', false);
      assert.deepEqual([t.seat('mutant').role, t.seat('mutant').team], ['fang_gu', 'evil']);
    },
  ],
  [
    'Vigormortis retains a killed Pit-Hag ability',
    () => {
      const t = snv(['vigormortis', 'artist', 'pit_hag', 'sage', 'dreamer']);
      t.night();
      t.act('vigormortis', ['pit_hag'], { secondary: id(t, 'artist') });
      alive(t, 'pit_hag', false);
      t.night();
      assert.equal(t.step('pit_hag').actor, id(t, 'pit_hag'));
    },
  ],
  [
    'No Dashii poisons its dead as well as living nearest Townsfolk',
    () => {
      const t = snv(['flowergirl', 'no_dashii', 'philosopher', 'sage', 'pit_hag']);
      dispose(t, 'flowergirl');
      assert.ok(poisoned(t.game, t.seat('flowergirl')) && poisoned(t.game, t.seat('philosopher')));
      assert.ok(!poisoned(t.game, t.seat('sage')));
    },
  ],
  [
    'Artist under Vortox is guided to give a false answer',
    () => {
      const t = snv(['artist', 'dreamer', 'sage', 'vortox', 'pit_hag']);
      t.next();
      assert.equal(truthMode(t.game, t.seat('artist'), 'artist'), 'false');
      t.day('artist', { note: '¿Jugador 4 es el demonio?', answer: 'no' });
      assert.equal(t.events('ability')[0].answer, 'no');
    },
  ],
]);

quiz('SV-I', [
  [
    'Vortox Dreamer can show two incorrect characters',
    () => {
      const t = snv(['dreamer', 'artist', 'sage', 'vortox', 'pit_hag']);
      assert.ok(
        !warning(t, 'dreamer', ['sage'], { role: 'artist', secondRole: 'pit_hag' }).some((w) => /Ninguno/.test(w)),
      );
      assert.ok(
        warning(t, 'dreamer', ['sage'], { role: 'sage', secondRole: 'pit_hag' }).some((w) => /Ninguno/.test(w)),
      );
    },
  ],
  [
    'Drunk Dreamer still receives Vortox false-information guidance',
    () => {
      const t = snv(['dreamer', 'artist', 'sage', 'vortox', 'pit_hag']);
      mark(t.game, id(t, 'pit_hag'), 'courtier', id(t, 'dreamer'), { independent: true });
      assert.ok(impaired(t.game, t.seat('dreamer')));
      assert.ok(
        warning(t, 'dreamer', ['sage'], { role: 'sage', secondRole: 'pit_hag' }).some((w) => /Ninguno/.test(w)),
      );
    },
  ],
  [
    'Snake Charmer swaps with Vortox normally',
    () => {
      const t = snv(['snake_charmer', 'artist', 'sage', 'vortox', 'pit_hag']);
      t.act('snake_charmer', ['vortox']);
      assert.equal(t.seat('snake_charmer').role, 'vortox');
      assert.equal(t.seat('vortox').team, 'good');
      assert.ok(poisoned(t.game, t.seat('vortox')));
    },
  ],
  [
    'Former Vigormortis cannot swap as a self-poisoned Snake Charmer',
    () => {
      const t = snv(['snake_charmer', 'artist', 'sage', 'vigormortis', 'pit_hag']);
      t.act('snake_charmer', ['vigormortis']);
      t.night();
      t.act('snake_charmer', ['snake_charmer']);
      assert.equal(t.seat('snake_charmer').role, 'vigormortis');
      assert.equal(t.seat('vigormortis').role, 'snake_charmer');
    },
  ],
  [
    'Barber swap does not transfer the former Snake Charmer’s poison',
    () => {
      const t = snv(['snake_charmer', 'artist', 'barber', 'vigormortis', 'pit_hag']);
      t.act('snake_charmer', ['vigormortis']);
      t.next();
      execute(t.game, id(t, 'barber'));
      t.night();
      t.act('barber', ['vigormortis', 'artist']);
      assert.equal(t.seat('artist').role, 'snake_charmer');
      assert.ok(!poisoned(t.game, t.seat('artist')) && !poisoned(t.game, t.seat('vigormortis')));
    },
  ],
  [
    'Evil Snake Charmer and Fang Gu swap while both stay evil',
    () => {
      const t = snv(['snake_charmer', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      align(t.game, t.seat('snake_charmer'), 'evil');
      t.act('snake_charmer', ['fang_gu']);
      assert.equal(t.seat('snake_charmer').role, 'fang_gu');
      assert.deepEqual([t.seat('snake_charmer').team, t.seat('fang_gu').team], ['evil', 'evil']);
    },
  ],
  [
    'Town Crier keeps the nominator’s role at the time of nomination',
    () => {
      const t = snv(['town_crier', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.next();
      vote(t, 'pit_hag', 'sage');
      t.night();
      t.act('pit_hag', ['pit_hag'], { role: 'mutant' });
      options(t, 'town_crier', ['yes']);
    },
  ],
  [
    'Savant under Vortox records two Storyteller-authored false statements',
    () => {
      const t = snv(['savant', 'artist', 'sage', 'vortox', 'pit_hag']);
      t.next();
      assert.equal(truthMode(t.game, t.seat('savant'), 'savant'), 'false');
      t.day('savant', { note: 'El Artista ha muerto.', other: 'Hay un Fang Gu.' });
      assert.ok(t.events('ability')[0].other);
    },
  ],
  [
    'Original Artist sobers when Philosopher dies',
    () => {
      const t = snv(['philosopher', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      t.act('philosopher', [], { role: 'artist' });
      assert.ok(impaired(t.game, t.seat('artist')));
      dispose(t, 'philosopher');
      assert.ok(!impaired(t.game, t.seat('artist')));
    },
  ],
  [
    'Pit-Hag creates a Juggler whose own first day enables the clue',
    () => {
      const t = snv(['pit_hag', 'artist', 'sage', 'fang_gu', 'witch']);
      t.night();
      t.night();
      t.act('pit_hag', ['artist'], { role: 'juggler' });
      t.next();
      t.day('juggler', { guesses: [{ target: id(t, 'sage'), role: 'sage' }] });
      t.night();
      options(t, 'juggler', [1]);
    },
  ],
  [
    'Both Twins receive each other’s identity and character',
    () => {
      const t = snv(['evil_twin', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      const { input, task } = t.select('evil_twin', ['artist']);
      assert.deepEqual(
        nightCards(t.game, task, input).map((c) => c.payload.lines),
        [
          [t.seat('artist').name, roleName('artist')],
          [t.seat('evil_twin').name, roleName('evil_twin')],
        ],
      );
    },
  ],
  [
    'Dead Evil Twin cannot cause a later good-twin execution loss',
    () => {
      const t = snv(['evil_twin', 'artist', 'sage', 'fang_gu', 'pit_hag', 'savant']);
      pair(t, 'artist');
      t.next();
      execute(t.game, id(t, 'evil_twin'));
      t.night();
      t.next();
      execute(t.game, id(t, 'artist'));
      assert.equal(apparentWin(t.game), null);
    },
  ],
  [
    'Executing the final-three Demon while twins live gives evil victory at two alive',
    () => {
      const t = snv(['evil_twin', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      pair(t, 'artist');
      dispose(t, 'sage');
      dispose(t, 'pit_hag');
      t.next();
      execute(t.game, id(t, 'fang_gu'));
      assert.equal(apparentWin(t.game)?.team, 'evil');
    },
  ],
  [
    'No Dashii poison moves when its Townsfolk neighbour becomes Witch',
    () => {
      const t = snv(['sage', 'artist', 'no_dashii', 'dreamer', 'pit_hag']);
      assert.ok(poisoned(t.game, t.seat('artist')));
      t.night();
      t.act('pit_hag', ['artist'], { role: 'witch' });
      assert.ok(!poisoned(t.game, t.seat('artist')) && poisoned(t.game, t.seat('sage')));
    },
  ],
  [
    'New good Evil Twin keeps their team and can pair with an evil player',
    () => {
      const t = snv(['pit_hag', 'artist', 'sage', 'fang_gu', 'witch']);
      t.night();
      t.act('pit_hag', ['artist'], { role: 'evil_twin' });
      assert.equal(t.seat('artist').team, 'good');
      pair(t, 'witch');
      assert.equal(t.seat('artist').link, id(t, 'witch'));
    },
  ],
  [
    'Executing a good holder of Evil Twin gives evil victory',
    () => {
      const t = snv(['evil_twin', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      align(t.game, t.seat('evil_twin'), 'good');
      pair(t, 'pit_hag');
      t.next();
      execute(t.game, id(t, 'evil_twin'));
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'Twins becoming same alignment opens a replacement pairing',
    () => {
      const t = snv(['evil_twin', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      pair(t, 'artist');
      t.night();
      align(t.game, t.seat('artist'), 'evil');
      pair(t, 'sage');
      assert.equal(t.seat('evil_twin').link, id(t, 'sage'));
    },
  ],
  [
    'Cerenovus can target dead players but death removes the power to execute',
    () => {
      const t = snv(['cerenovus', 'artist', 'sage', 'fang_gu', 'pit_hag']);
      dispose(t, 'sage');
      t.act('cerenovus', ['sage'], { role: 'clockmaker' });
      t.next();
      assert.ok(dayActions(t.game).some((a) => a.kind === 'cerenovus'));
      dispose(t, 'cerenovus');
      assert.ok(!dayActions(t.game).some((a) => a.kind === 'cerenovus'));
    },
  ],
  [
    'Pit-Hag cannot create an already present Sweetheart',
    () => {
      const t = snv(['pit_hag', 'sweetheart', 'sage', 'fang_gu', 'witch']);
      t.night();
      t.act('pit_hag', ['sage'], { role: 'sweetheart' });
      assert.equal(t.seat('sage').role, 'sage');
    },
  ],
  [
    'Creating a Demon lets the Storyteller pick arbitrary deaths',
    () => {
      const t = snv(['pit_hag', 'artist', 'sage', 'fang_gu', 'witch']);
      t.night();
      t.act('pit_hag', ['artist'], { role: 'vortox' });
      const { task } = t.select('arbitrary');
      assert.equal(task.variable, true);
      t.act('arbitrary', ['witch']);
      alive(t, 'witch', false);
      alive(t, 'sage');
    },
  ],
  [
    'Fang Gu does not convert a second Outsider',
    () => {
      const t = snv(['fang_gu', 'mutant', 'sweetheart', 'artist', 'sage', 'pit_hag']);
      t.night();
      t.act('fang_gu', ['mutant']);
      t.night();
      t.act('fang_gu', ['sweetheart']);
      alive(t, 'mutant');
      alive(t, 'sweetheart', false);
      assert.equal(t.seat('sweetheart').role, 'sweetheart');
    },
  ],
  [
    'Vigormortis may select which Townsfolk neighbour to poison',
    () => {
      const t = snv(['vigormortis', 'artist', 'pit_hag', 'sage', 'dreamer']);
      t.night();
      const { task } = t.select('vigormortis', ['pit_hag']);
      assert.deepEqual(task.fields.find((f) => f.key === 'secondary').options, t.ids('artist', 'sage'));
      t.act('vigormortis', ['pit_hag'], { secondary: id(t, 'sage') });
      assert.ok(poisoned(t.game, t.seat('sage')) && !poisoned(t.game, t.seat('artist')));
    },
  ],
  [
    'Barber swap ends old Vigormortis retention',
    () => {
      const t = snv(['vigormortis', 'artist', 'pit_hag', 'sage', 'barber', 'witch']);
      t.night();
      t.act('vigormortis', ['pit_hag'], { secondary: id(t, 'artist') });
      t.next();
      execute(t.game, id(t, 'barber'));
      t.night();
      t.act('barber', ['vigormortis', 'witch']);
      assert.ok(!t.kinds().includes('pit_hag'));
      assert.ok(!poisoned(t.game, t.seat('artist')));
    },
  ],
  [
    'Vortox wins at dusk if there was no execution',
    () => {
      const t = snv(['vortox', 'artist', 'sage', 'witch', 'pit_hag']);
      t.next();
      assert.equal(apparentWin(t.game), null);
      assert.equal(apparentWin(t.game, true).team, 'evil');
    },
  ],
  [
    'Mathematician tracks external abnormalities separately from self-poison',
    () => {
      const t = snv(['mathematician', 'dreamer', 'klutz', 'vortox', 'snake_charmer', 'pit_hag', 'poisoner']);
      t.act('snake_charmer', ['vortox']);
      t.next();
      mark(t.game, id(t, 'poisoner'), 'poisoner', id(t, 'klutz'), { through: 1 });
      execute(t.game, id(t, 'klutz'));
      t.day('klutz', { target: id(t, 'snake_charmer'), abnormal: true });
      assert.equal(apparentWin(t.game), null);
      t.night();
      t.act('snake_charmer', ['snake_charmer'], { abnormal: false });
      t.act('dreamer', ['mathematician'], { role: 'sage', secondRole: 'pit_hag', abnormal: true });
      marks(t, 2);
    },
  ],
]);
