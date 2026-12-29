import assert from 'node:assert/strict';
import { quiz, table } from './fixture.js';
import { distribution, suggestSetup } from '../../src/bag.js';
import { ROLES } from '../../src/content.js';
import { evilInfo } from '../../src/abilities.js';
import { publicDayOf, publishTable } from '../../src/model.js';
import { joinTraveller, travellerCard } from '../../src/travellers.js';
import { suggestedBluffs } from '../../src/setup.js';
import {
  apparentWin,
  bluffsFor,
  changeRole,
  execute,
  kill,
  nominate,
  recordVote,
  resolveNight,
  voteStanding,
} from '../../src/rules.js';

const tb = (roles = ['imp', 'poisoner', 'empath', 'chef', 'soldier'], setup) => table('tb', roles, setup);
function ballots(roles) {
  const t = tb(roles);
  t.next();
  t.game.dayStage = 'voting';
  t.nom = (from, to, votes = null) => nominate(t.game, ...t.ids(from, to), votes);
  return t;
}

quiz('F-E', [
  [
    'Imp execution gives good victory without a successor',
    () => {
      const t = ballots();
      execute(t.game, t.seat('imp').id);
      assert.equal(apparentWin(t.game).team, 'good');
      assert.equal(t.seat('poisoner').role, 'poisoner');
    },
  ],
  [
    'Two living residents with an Imp gives evil victory',
    () => {
      const t = tb();
      for (const role of ['empath', 'chef', 'soldier']) kill(t.game, t.seat(role).id, 'manual');
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'Four votes at seven alive puts a player on the block without killing them',
    () => {
      const t = ballots(['imp', 'poisoner', 'empath', 'chef', 'soldier', 'monk', 'recluse']);
      assert.equal(t.nom('chef', 'imp', 4).threshold, 4);
      assert.equal(voteStanding(t.game).nominee, t.seat('imp').id);
      assert.equal(t.seat('imp').alive, true);
      assert.equal(t.events('execution').length, 0);
    },
  ],
  [
    'Four, five and seven votes at ten alive produce the seven-vote leader',
    () => {
      const t = ballots([
        'imp',
        'poisoner',
        'spy',
        'empath',
        'chef',
        'soldier',
        'monk',
        'recluse',
        'saint',
        'butler',
      ]);
      for (const [from, to, votes, leader] of [
        ['spy', 'imp', 4, null],
        ['empath', 'chef', 5, 'chef'],
        ['monk', 'soldier', 7, 'soldier'],
      ]) {
        t.nom(from, to, votes);
        assert.equal(voteStanding(t.game).nominee, leader ? t.seat(leader).id : null);
      }
      execute(t.game, voteStanding(t.game).nominee);
      assert.equal(t.seat('soldier').alive, false);
    },
  ],
  [
    'Tied top tally leaves the block empty',
    () => {
      const t = ballots();
      t.nom('chef', 'imp', 5);
      t.nom('soldier', 'empath', 5);
      assert.deepEqual(voteStanding(t.game), { incomplete: false, tie: true, nominee: null, high: 5 });
      assert.equal(t.events('execution').length, 0);
    },
  ],
  [
    'Three living after the Imp attacks is not an automatic victory',
    () => {
      const t = tb();
      kill(t.game, t.seat('chef').id, 'manual');
      t.night();
      t.act('imp', ['empath']);
      assert.equal(t.seat('empath').alive, false);
      assert.equal(apparentWin(t.game), null);
    },
  ],
  [
    'A resident cannot nominate twice on the same day',
    () => {
      const t = ballots();
      t.nom('chef', 'imp', 3);
      assert.throws(() => t.nom('chef', 'empath', 3), /ya nominó/);
      assert.equal(t.events('nomination').length, 1);
    },
  ],
  [
    'Living voter can vote on two nominations',
    () => {
      const t = ballots();
      for (const [from, to] of [
        ['chef', 'imp'],
        ['empath', 'poisoner'],
      ]) {
        const nomination = t.nom(from, to);
        recordVote(t.game, nomination.id, null, [], t.ids('soldier'));
        assert.equal(nomination.votes, 1);
      }
    },
  ],
]);

// Keep the original question numbers after the omitted voting procedure.
quiz('F-E', [
  [
    'Fortune Teller wakes and requires two distinct targets',
    () => {
      const t = tb(['imp', 'poisoner', 'fortune_teller', 'chef', 'soldier']);
      assert.throws(() => t.act('fortune_teller', ['imp']), /selección/);
      assert.throws(() => t.act('fortune_teller', ['imp', 'imp']), /selección/);
      t.act('fortune_teller', ['imp', 'chef']);
      assert.deepEqual(t.events('nightAction')[0].input.targets, t.ids('imp', 'chef'));
    },
  ],
  [
    'Monk wakes on night two and not night one',
    () => {
      const t = tb(['imp', 'poisoner', 'monk', 'chef', 'soldier']);
      assert.ok(!t.kinds().includes('monk'));
      t.night();
      assert.equal(t.step('monk').actor, t.seat('monk').id);
    },
  ],
  [
    'Empath execution reveals only public death state',
    () => {
      const t = ballots();
      execute(t.game, t.seat('empath').id);
      publishTable(t.game);
      const view = publicDayOf(t.game);
      const seat = view.seats.find((p) => p.id === t.seat('empath').id);
      assert.equal(seat.alive, false);
      assert.ok(!('role' in seat) && !('team' in seat));
      assert.ok(!JSON.stringify(view).includes('empath'));
    },
  ],
  [
    'Death preserves the player and seating order',
    () => {
      const t = tb();
      const order = t.game.seats.map((p) => p.id);
      kill(t.game, t.seat('empath').id, 'manual');
      assert.deepEqual(
        t.game.seats.map((p) => p.id),
        order,
      );
      assert.equal(t.seat('empath').ghost, 'available');
    },
  ],
  [
    'Executed Empath no longer wakes',
    () => {
      const t = ballots();
      execute(t.game, t.seat('empath').id);
      t.night();
      assert.ok(!t.kinds().includes('empath'));
    },
  ],
  [
    'Dead player cannot nominate and spends only one ghost vote',
    () => {
      const t = ballots();
      const [ghost] = t.ids('empath');
      kill(t.game, ghost, 'manual');
      assert.throws(() => t.nom('empath', 'imp'), /muerto/);
      recordVote(t.game, t.nom('chef', 'imp').id, 1, [ghost]);
      assert.equal(t.seat('empath').ghost, 'used');
      assert.throws(() => recordVote(t.game, t.nom('soldier', 'poisoner').id, 1, [ghost]), /fantasma/);
    },
  ],
  [
    'Ordinary eight-player bag follows the printed count',
    () => {
      const t = tb();
      const setup = { ...t.game.setup, roleIds: t.game.setup.roleIds.filter((role) => role !== 'baron') };
      const { bag } = suggestSetup(8, setup, () => 0.25);
      assert.deepEqual(distribution(8, setup, bag), { townsfolk: 5, outsider: 1, minion: 1, demon: 1 });
      for (const [type, count] of Object.entries({ townsfolk: 5, outsider: 1, minion: 1, demon: 1 })) {
        assert.equal(bag.filter((role) => ROLES[role].type === type).length, count);
      }
    },
  ],
  [
    'Eleven-player evil introductions show the opposing role group',
    () => {
      const t = tb([
        'imp',
        'poisoner',
        'spy',
        'empath',
        'chef',
        'soldier',
        'monk',
        'mayor',
        'virgin',
        'saint',
        'recluse',
      ]);
      assert.ok(t.kinds().includes('minions') && t.kinds().includes('demon_info'));
      const info = evilInfo(t.game);
      assert.deepEqual(
        info.shownDemons.map((p) => p.id),
        t.ids('imp'),
      );
      assert.deepEqual(
        info.shownMinions.map((p) => p.id),
        t.ids('poisoner', 'spy'),
      );
    },
  ],
  [
    'Three suggested Demon bluffs exclude real and perceived tokens',
    () => {
      const t = tb(['imp', 'poisoner', 'drunk', 'empath', 'chef', 'monk', 'mayor'], { drunkAs: 'slayer' });
      const choices = bluffsFor(t.game);
      assert.ok(choices.length >= 3);
      assert.ok(
        choices.every(
          (role) => ROLES[role].team === 'good' && !t.game.setup.bag.includes(role) && role !== 'slayer',
        ),
      );
      const suggested = suggestedBluffs(choices, ['slayer', 'chef']);
      assert.equal(new Set(suggested).size, 3);
      assert.ok(suggested.every((role) => choices.includes(role)));
      resolveNight(t.game, t.step('demon_info'), { bluffs: suggested });
      assert.deepEqual(t.events('nightAction')[0].input.bluffs, suggested);
    },
  ],
  [
    'Poisoner changed into Imp stops waking as Poisoner',
    () => {
      const t = tb();
      t.act('poisoner', ['empath']);
      changeRole(t.game, t.seat('poisoner'), 'imp');
      t.night();
      assert.equal(t.kinds().filter((kind) => kind === 'imp').length, 2);
      assert.ok(!t.kinds().includes('poisoner'));
    },
  ],
  [
    'Poisoned Empath can receive true or false information',
    () => {
      const t = tb();
      t.act('poisoner', ['empath']);
      const clue = t.clue('empath');
      assert.equal(clue.canLie, true);
      assert.deepEqual(clue.choices.map((a) => a.value).sort(), [0, 1, 2]);
    },
  ],
  [
    'Poisoned Soldier dies to the Imp',
    () => {
      const t = tb();
      t.night();
      t.act('poisoner', ['soldier']);
      t.act('imp', ['soldier']);
      assert.equal(t.seat('soldier').alive, false);
    },
  ],
  [
    'Good Scapegoat is public while allegiance is private',
    () => {
      const t = ballots();
      const id = joinTraveller(t.game, { name: 'Invitada', role: 'scapegoat', team: 'good' });
      const visible = publicDayOf(t.game).seats.find((p) => p.id === id);
      assert.equal(visible.role, 'scapegoat');
      assert.ok(!('team' in visible));
    },
  ],
  [
    'Evil Traveller privately learns who the Demon is',
    () => {
      const t = ballots();
      const id = joinTraveller(t.game, { name: 'Invitada', role: 'scapegoat', team: 'evil' });
      const seat = t.game.seats.find((p) => p.id === id);
      assert.deepEqual(travellerCard(t.game, seat), {
        title: 'Mal',
        lines: [ROLES.scapegoat.name, 'Demonio · ' + t.seat('imp').name],
      });
      assert.ok(!('team' in publicDayOf(t.game).seats.find((p) => p.id === id)));
    },
  ],
  [
    'Angel is a script modifier rather than a bag token',
    () => {
      const t = tb(undefined, { modifiers: ['angel'] });
      assert.ok(t.game.setup.modifiers.includes('angel'));
      assert.ok(!t.game.setup.roleIds.includes('angel'));
      assert.ok(t.game.seats.every((p) => p.role !== 'angel'));
    },
  ],
  [
    'Small standard tables omit both evil introduction steps',
    () => {
      const t = tb(['imp', 'poisoner', 'empath', 'chef', 'soldier', 'monk']);
      assert.ok(!t.kinds().includes('minions') && !t.kinds().includes('demon_info'));
    },
  ],
], 10);
