import assert from 'node:assert/strict';
import { quiz, table } from './fixture.js';
import { distribution } from '../../src/bag.js';
import { countBallot } from '../../src/ballots.js';
import { spyCard } from '../../src/night-cards.js';
import { publicDayOf } from '../../src/model.js';
import { apparentWin, changeRole, execute, kill, nominate, poisoned, recordVote, slay } from '../../src/rules.js';
import { protectedBy } from '../../src/state.js';

const tb = (bag, setup) => table('tb', bag, setup);
const values = (clue) => clue.choices.map((option) => option.value);
const is = (t, kind, expected, ...targets) => assert.deepEqual(values(t.clue(kind, ...targets)), [expected]);
function soberClue(bag, kind, expected, ...targets) {
  const t = tb(bag);
  t.act('poisoner', ['poisoner']);
  is(t, kind, expected, ...targets);
}
function pair(kind, role) {
  const evil = role === 'baron' ? 'baron' : 'poisoner';
  const t = tb([kind, 'empath', 'chef', 'imp', evil, ...(role === 'saint' ? ['saint'] : [])]);
  if (evil === 'poisoner') t.act('poisoner', ['poisoner']);
  const choices = t.clue(kind, role, 'chef').choices;
  assert.ok(choices.some((choice) => choice.value === role && choice.status === 'truthful'));
  t.act(kind, [role, 'chef'], { answer: role });
  assert.deepEqual(t.events('nightAction').at(-1).input.targets, t.ids(role, 'chef'));
}

quiz('TB-E', [
  ['Washerwoman receives the Empath clue', () => pair('washerwoman', 'empath')],
  ['Librarian receives the Saint clue', () => pair('librarian', 'saint')],
  ['Investigator receives the Baron clue', () => pair('investigator', 'baron')],
  [
    'Chef sees zero with separated evil seats',
    () => soberClue(['imp', 'chef', 'poisoner', 'empath', 'soldier'], 'chef', 0),
  ],
  [
    'Empath sees zero from two good neighbours',
    () => soberClue(['chef', 'empath', 'soldier', 'imp', 'poisoner'], 'empath', 0),
  ],
  [
    'Fortune Teller detects the Demon',
    () =>
      soberClue(
        ['chef', 'fortune_teller', 'soldier', 'imp', 'poisoner'],
        'fortune_teller',
        true,
        'imp',
        'soldier',
      ),
  ],
  [
    'Undertaker learns an executed Investigator',
    () => {
      const t = tb(['investigator', 'undertaker', 'soldier', 'imp', 'poisoner']);
      t.next();
      execute(t.game, t.seat('investigator').id);
      t.night();
      t.act('poisoner', ['poisoner']);
      t.act('imp', ['soldier']);
      is(t, 'undertaker', 'investigator');
    },
  ],
  [
    'Monk prevents a Demon kill',
    () => {
      const t = tb(['monk', 'empath', 'soldier', 'imp', 'poisoner']);
      t.night();
      t.act('monk', ['empath']);
      t.act('imp', ['empath']);
      assert.equal(t.seat('empath').alive, true);
      assert.equal(t.events('death').length, 0);
    },
  ],
  [
    'Dead Ravenkeeper learns the Washerwoman',
    () => {
      const t = tb(['ravenkeeper', 'washerwoman', 'soldier', 'imp', 'poisoner']);
      t.night();
      t.act('poisoner', ['poisoner']);
      t.act('imp', ['ravenkeeper']);
      is(t, 'ravenkeeper', 'washerwoman', 'washerwoman');
    },
  ],
  [
    'Virgin executes a Townsfolk nominator immediately',
    () => {
      const t = tb(['virgin', 'chef', 'soldier', 'imp', 'poisoner']);
      t.next();
      t.game.dayStage = 'voting';
      assert.equal(nominate(t.game, ...t.ids('chef', 'virgin'), null).triggered, true);
      assert.equal(t.events('execution')[0].player, t.seat('chef').id);
    },
  ],
  [
    'Slayer kills the Imp without an execution',
    () => {
      const t = tb(['slayer', 'chef', 'soldier', 'imp', 'poisoner']);
      t.next();
      slay(t.game, ...t.ids('slayer', 'imp'));
      assert.equal(t.seat('imp').alive, false);
      assert.equal(apparentWin(t.game).team, 'good');
      assert.equal(t.events('execution').length, 0);
    },
  ],
  [
    'Healthy Soldier survives a Demon attack',
    () => {
      const t = tb(['chef', 'empath', 'soldier', 'imp', 'poisoner']);
      t.night();
      t.act('imp', ['soldier']);
      assert.equal(t.events('death').length, 0);
      assert.equal(t.seat('soldier').alive, true);
    },
  ],
  [
    'Mayor wins at dusk with three alive and no execution',
    () => {
      const t = tb(['mayor', 'empath', 'soldier', 'imp', 'poisoner']);
      for (const p of t.ids('empath', 'soldier')) kill(t.game, p, 'manual');
      t.next();
      assert.equal(apparentWin(t.game), null);
      assert.equal(apparentWin(t.game, true).team, 'good');
    },
  ],
  [
    'Butler master is tracked privately and the app can count an accidental ballot',
    () => {
      const t = tb(['butler', 'empath', 'soldier', 'imp', 'poisoner']);
      t.act('butler', ['empath']);
      t.next();
      assert.ok(protectedBy(t.game, t.seat('empath'), 'butler'));
      assert.equal(countBallot(t.game, t.ids('empath')).votes, 1);
      assert.equal(countBallot(t.game, t.ids('empath', 'butler')).votes, 2);
      assert.ok(!JSON.stringify(publicDayOf(t.game)).includes('butler'));
    },
  ],
  [
    'Drunk Empath receives any of the three numbers',
    () => {
      const t = tb(['drunk', 'chef', 'soldier', 'imp', 'poisoner'], { drunkAs: 'empath' });
      assert.equal(t.step('empath').actor, t.seat('drunk').id);
      assert.deepEqual(values(t.clue('empath')).sort(), [0, 1, 2]);
    },
  ],
  [
    'Drunk Slayer does not kill the Imp',
    () => {
      const t = tb(['drunk', 'chef', 'soldier', 'imp', 'poisoner'], { drunkAs: 'slayer' });
      t.next();
      slay(t.game, ...t.ids('drunk', 'imp'));
      assert.equal(t.events('slayer')[0].effect, false);
      assert.equal(t.seat('imp').alive, true);
    },
  ],
  [
    'Undertaker can see Recluse or an evil registration',
    () => {
      const t = tb(['recluse', 'undertaker', 'soldier', 'imp', 'poisoner']);
      t.next();
      execute(t.game, t.seat('recluse').id);
      t.night();
      t.act('poisoner', ['poisoner']);
      t.act('imp', ['soldier']);
      const choices = t.clue('undertaker').choices;
      assert.ok(choices.some((c) => c.value === 'recluse' && c.status === 'truthful'));
      assert.ok(choices.some((c) => c.value === 'baron' && c.status === 'registration'));
    },
  ],
  [
    'Healthy Saint execution gives evil victory',
    () => {
      const t = tb(['saint', 'chef', 'soldier', 'imp', 'poisoner']);
      t.next();
      execute(t.game, t.seat('saint').id);
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'Poisoned Ravenkeeper may receive arbitrary character information',
    () => {
      const t = tb(['ravenkeeper', 'chef', 'soldier', 'imp', 'poisoner']);
      t.night();
      t.act('poisoner', ['ravenkeeper']);
      t.act('imp', ['ravenkeeper']);
      const clue = t.clue('ravenkeeper', 'chef');
      assert.equal(clue.canLie, true);
      assert.ok(values(clue).includes('chef') && values(clue).includes('mayor'));
    },
  ],
  [
    'Spy wakes and receives the entire private grimoire',
    () => {
      const t = tb(['spy', 'chef', 'soldier', 'imp', 'recluse']);
      assert.equal(t.step('spy').actor, t.seat('spy').id);
      assert.deepEqual(
        spyCard(t.game).spy.map((p) => p.role),
        t.game.seats.map((p) => p.role),
      );
    },
  ],
  [
    'Scarlet Woman succeeds the Imp at six living before death',
    () => {
      const t = tb(['scarlet_woman', 'chef', 'soldier', 'imp', 'recluse', 'empath']);
      t.next();
      execute(t.game, t.seat('imp').id);
      assert.equal(t.seat('scarlet_woman').role, 'imp');
      assert.equal(apparentWin(t.game), null);
    },
  ],
  [
    'Baron produces four Outsiders at nine players',
    () => {
      const t = tb(['baron', 'imp', 'chef', 'soldier', 'monk', 'recluse', 'saint', 'butler', 'drunk'], {
        drunkAs: 'mayor',
      });
      assert.deepEqual(distribution(9, t.game.setup), { townsfolk: 3, outsider: 4, minion: 1, demon: 1 });
    },
  ],
  [
    'Unprotected Empath dies to Imp and play continues',
    () => {
      const t = tb(['imp', 'poisoner', 'empath', 'chef', 'soldier']);
      t.night();
      t.act('imp', ['empath']);
      assert.equal(t.events('death')[0].player, t.seat('empath').id);
      assert.equal(apparentWin(t.game), null);
    },
  ],
]);

quiz('TB-I', [
  [
    'Washerwoman may register Spy as any Townsfolk',
    () => {
      const t = tb(['washerwoman', 'spy', 'empath', 'imp', 'soldier']);
      assert.ok(values(t.clue('washerwoman', 'empath', 'spy')).includes('chef'));
    },
  ],
  [
    'Drunk Librarian can choose arbitrary pair and Outsider',
    () => {
      const t = tb(['drunk', 'poisoner', 'chef', 'imp', 'soldier'], { drunkAs: 'librarian' });
      assert.ok(values(t.clue('librarian', 'chef', 'soldier')).includes('saint'));
    },
  ],
  [
    'Investigator can register Recluse as Scarlet Woman',
    () => {
      const t = tb(['investigator', 'poisoner', 'recluse', 'imp', 'soldier']);
      t.act('poisoner', ['poisoner']);
      assert.deepEqual(
        t.clue('investigator', 'recluse', 'soldier').choices.find((c) => c.value === 'scarlet_woman'),
        { value: 'scarlet_woman', status: 'registration' },
      );
    },
  ],
  [
    'Chef may count zero, one or two from Spy and Recluse registrations',
    () => {
      const t = tb(['recluse', 'imp', 'spy', 'chef', 'soldier']);
      assert.deepEqual(values(t.clue('chef')).sort(), [0, 1, 2]);
    },
  ],
  [
    'Red herring yields yes without a Demon selected',
    () => {
      const t = tb(['fortune_teller', 'imp', 'spy', 'chef', 'soldier'], { redHerringRole: 'chef' });
      assert.deepEqual(t.clue('fortune_teller', 'chef', 'soldier').choices, [{ value: true, status: 'herring' }]);
    },
  ],
  [
    'Imp self-kill passes to an eligible Minion',
    () => {
      const t = tb(['imp', 'poisoner', 'chef', 'empath', 'soldier']);
      t.night();
      t.act('imp', ['imp']);
      assert.equal(t.seat('poisoner').role, 'imp');
      assert.equal(t.seat('imp').alive, false);
    },
  ],
  [
    'Monk stops a starpass by protecting the Imp',
    () => {
      const t = tb(['imp', 'poisoner', 'monk', 'empath', 'soldier']);
      t.night();
      t.act('monk', ['imp']);
      t.act('imp', ['imp']);
      assert.equal(t.seat('imp').alive, true);
      assert.equal(t.seat('poisoner').role, 'poisoner');
    },
  ],
  [
    'Healthy Ravenkeeper cannot register a poisoned Recluse as evil',
    () => {
      const t = tb(['imp', 'poisoner', 'ravenkeeper', 'recluse', 'soldier']);
      t.night();
      t.act('poisoner', ['recluse']);
      t.act('imp', ['ravenkeeper']);
      is(t, 'ravenkeeper', 'recluse', 'recluse');
    },
  ],
  [
    'Virgin can accept or decline Spy registration',
    () => {
      for (const register of [false, true]) {
        const t = tb(['imp', 'spy', 'virgin', 'chef', 'soldier']);
        t.next();
        t.game.dayStage = 'voting';
        assert.equal(nominate(t.game, ...t.ids('spy', 'virgin'), null, register).triggered, register);
        assert.equal(t.seat('spy').alive, !register);
      }
    },
  ],
  [
    'Slayer may kill a registering Recluse without execution',
    () => {
      const t = tb(['imp', 'poisoner', 'slayer', 'recluse', 'soldier']);
      t.next();
      slay(t.game, ...t.ids('slayer', 'recluse'), true);
      assert.equal(t.events('death')[0].cause, 'slayer');
      assert.equal(t.events('execution').length, 0);
    },
  ],
  ...[
    ['chef', false, 'Mayor redirects to an eligible player'],
    ['soldier', true, 'Mayor can redirect to a protected Soldier'],
    ['imp', false, 'Mayor redirect back to Imp can produce a starpass'],
  ].map(([target, alive, title]) => [
    title,
    () => {
      const t = tb(['imp', 'poisoner', 'mayor', 'chef', 'soldier']);
      t.night();
      t.act('imp', ['mayor'], { redirect: t.seat(target).id });
      assert.equal(t.seat('mayor').alive, true);
      assert.equal(t.seat(target).alive, alive);
      if (target === 'imp') assert.equal(t.seat('poisoner').role, 'imp');
    },
  ]),
  [
    'Accidental Butler vote stays counted and keeps voter identity off the public ballot',
    () => {
      const t = tb(['butler', 'chef', 'soldier', 'imp', 'poisoner']);
      t.act('butler', ['chef']);
      t.next();
      t.game.dayStage = 'voting';
      const nomination = nominate(t.game, ...t.ids('soldier', 'imp'), null);
      recordVote(t.game, nomination.id, null, [], t.ids('butler'));
      assert.equal(nomination.votes, 1);
      assert.ok(!('voterIds' in publicDayOf(t.game).events[0]));
    },
  ],
  [
    'Poisoned Drunk Undertaker may receive an arbitrary clue without automatic disclosure',
    () => {
      const t = tb(['drunk', 'chef', 'soldier', 'imp', 'poisoner'], { drunkAs: 'undertaker' });
      t.next();
      execute(t.game, t.seat('chef').id);
      t.night();
      t.act('poisoner', ['drunk']);
      t.act('imp', ['soldier']);
      assert.ok(t.clue('undertaker').canLie);
      assert.equal(t.step('undertaker').actor, t.seat('drunk').id);
      t.act('undertaker', [], { answer: 'mayor' });
      assert.equal(t.events('nightAction').at(-1).input.answer, 'mayor');
    },
  ],
  [
    'Undertaker learns Drunk instead of their believed Mayor',
    () => {
      const t = tb(['drunk', 'undertaker', 'soldier', 'imp', 'poisoner'], { drunkAs: 'mayor' });
      t.next();
      execute(t.game, t.seat('drunk').id);
      t.night();
      t.act('poisoner', ['poisoner']);
      t.act('imp', ['soldier']);
      is(t, 'undertaker', 'drunk');
    },
  ],
  [
    'Recluse registration can differ between Ravenkeeper and Undertaker',
    () => {
      const t = tb(['ravenkeeper', 'undertaker', 'recluse', 'soldier', 'imp', 'poisoner']);
      t.night();
      t.act('imp', ['ravenkeeper']);
      assert.ok(values(t.clue('ravenkeeper', 'recluse')).includes('scarlet_woman'));
      t.act('ravenkeeper', ['recluse'], { answer: 'scarlet_woman' });
      t.next();
      execute(t.game, t.seat('recluse').id);
      t.night();
      t.act('imp', ['soldier']);
      assert.ok(values(t.clue('undertaker')).includes('baron'));
    },
  ],
  [
    'Changing the Poisoner to Imp ends their outgoing poison',
    () => {
      const t = tb(['undertaker', 'chef', 'soldier', 'imp', 'poisoner']);
      t.act('poisoner', ['undertaker']);
      assert.ok(poisoned(t.game, t.seat('undertaker')));
      changeRole(t.game, t.seat('poisoner'), 'imp');
      assert.ok(!poisoned(t.game, t.seat('undertaker')));
    },
  ],
  [
    'Scarlet Woman succession includes exactly five living before death',
    () => {
      const t = tb(['scarlet_woman', 'chef', 'soldier', 'imp', 'recluse']);
      t.next();
      execute(t.game, t.seat('imp').id);
      assert.equal(t.seat('scarlet_woman').role, 'imp');
    },
  ],
  [
    'Later-night Imp cannot record an empty attack',
    () => {
      const t = tb(['chef', 'empath', 'soldier', 'imp', 'poisoner']);
      t.night();
      assert.throws(() => t.act('imp'), /selección/);
      assert.equal(t.events('nightAction').length, 0);
    },
  ],
  [
    'Imp may select an already-dead player without a second death',
    () => {
      const t = tb(['chef', 'empath', 'soldier', 'imp', 'poisoner']);
      kill(t.game, t.seat('chef').id, 'manual');
      t.night();
      t.act('imp', ['chef']);
      assert.equal(t.events('death').length, 1);
      assert.deepEqual(t.events('nightAction')[0].input.targets, t.ids('chef'));
    },
  ],
]);
