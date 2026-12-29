import assert from 'node:assert/strict';
import { quiz, table } from './fixture.js';
import { ROLES } from '../../src/content.js';
import { distribution, fitsBag } from '../../src/bag.js';
import { ballotOptions, bishopNeedsNomination, countBallot, narrator } from '../../src/ballots.js';
import { dayActions } from '../../src/day-actions.js';
import { interactions } from '../../src/jinxes.js';
import { nightCards } from '../../src/night-cards.js';
import { publicDayOf, publishTable } from '../../src/model.js';
import {
  apparentWin,
  execute,
  kill,
  nominationOptions,
  nominate,
  recordVote,
  voteStanding,
  voteStats,
} from '../../src/rules.js';
import { impaired } from '../../src/state.js';
import { exile, joinTraveller } from '../../src/travellers.js';

const residents = ['imp', 'poisoner', 'chef', 'empath', 'soldier'];
const id = (t, role) => t.seat(role).id;
function traveller(t, role, team = 'good') {
  const player = joinTraveller(t.game, { name: ROLES[role].name, role, team });
  return t.game.seats.find((seat) => seat.id === player);
}
function setup(roles = [], bag = residents) {
  const t = table('tb', bag, { travellers: roles });
  t.next();
  t.game.dayStage = 'voting';
  return t;
}
function killSeat(t, role) {
  kill(t.game, id(t, role), 'manual');
}
function ballot(t, from, to, votes) {
  return nominate(t.game, id(t, from), id(t, to), votes);
}

quiz('T-E', [
  [
    'Nine living including Traveller requires five votes',
    () => {
      const t = setup(['scapegoat'], [...residents, 'ravenkeeper', 'virgin', 'butler']);
      traveller(t, 'scapegoat');
      assert.equal(voteStats(t.game).minimum, 5);
      assert.equal(ballot(t, 'chef', 'imp', 4).threshold, 5);
      assert.equal(voteStanding(t.game).nominee, null);
    },
  ],
  [
    'Four living Travellers do not count toward the two-resident end condition',
    () => {
      const roles = ['scapegoat', 'beggar', 'gunslinger', 'thief'];
      const t = setup(roles);
      roles.forEach((role) => traveller(t, role));
      for (const role of ['chef', 'empath', 'soldier']) killSeat(t, role);
      assert.equal(voteStats(t.game).living, 6);
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'Nine seats require five exile supporters including dead seats',
    () => {
      const t = setup(['scapegoat'], [...residents, 'ravenkeeper', 'virgin', 'butler']);
      const target = traveller(t, 'scapegoat');
      for (const role of ['imp', 'chef', 'soldier', 'ravenkeeper', 'virgin']) killSeat(t, role);
      const under = structuredClone(t.game);
      exile(under, target.id, 4);
      assert.equal(under.events.at(-1).approved, false);
      exile(t.game, target.id, 5);
      assert.equal(target.alive, false);
    },
  ],
  [
    'Exile support does not spend dead vote tokens',
    () => {
      const t = setup(['scapegoat']);
      const target = traveller(t, 'scapegoat');
      killSeat(t, 'chef');
      exile(t.game, target.id, 3);
      assert.equal(t.seat('chef').ghost, 'available');
    },
  ],
  [
    'Exiled Traveller is dead, cannot nominate and receives a ghost vote',
    () => {
      const t = setup(['gunslinger']);
      const target = traveller(t, 'gunslinger');
      exile(t.game, target.id, 3);
      ballot(t, 'chef', 'imp', 3);
      assert.equal(target.alive, false);
      assert.equal(target.ghost, 'available');
      assert.ok(!nominationOptions(t.game, 'from').includes(target));
      assert.ok(!dayActions(t.game).some((a) => a.kind === 'gunslinger'));
    },
  ],
  [
    'Scapegoat can be executed instead of a same-team nominee',
    () => {
      const t = setup(['scapegoat']);
      const target = traveller(t, 'scapegoat');
      ballot(t, 'empath', 'chef', 3);
      assert.equal(voteStanding(t.game).nominee, id(t, 'chef'));
      execute(t.game, target.id, false, 'scapegoat');
      assert.equal(t.seat('chef').alive, true);
      assert.equal(target.alive, false);
      assert.equal(t.events('execution')[0].reason, 'scapegoat');
    },
  ],
  [
    'Gunslinger may shoot a voter from the first ballot',
    () => {
      const t = setup(['gunslinger']);
      traveller(t, 'gunslinger');
      const first = ballot(t, 'chef', 'imp', null);
      recordVote(t.game, first.id, null, [], t.ids('empath', 'poisoner'));
      const action = dayActions(t.game).find((a) => a.kind === 'gunslinger');
      assert.deepEqual(new Set(action.options.map((p) => p.id)), new Set(t.ids('empath', 'poisoner')));
      t.day('gunslinger', { target: id(t, 'empath') });
      assert.equal(t.seat('empath').alive, false);
      assert.equal(t.events('execution').length, 0);
    },
  ],
  [
    'Beggar can receive and spend a dead player’s vote',
    () => {
      const t = setup(['beggar']);
      const target = traveller(t, 'beggar');
      killSeat(t, 'poisoner');
      assert.ok(!ballotOptions(t.game).includes(target));
      t.day('beggar', { target: id(t, 'poisoner') });
      assert.equal(t.seat('poisoner').ghost, 'used');
      assert.equal(target.tokens, 1);
      recordVote(t.game, ballot(t, 'chef', 'imp', null).id, null, [], [target.id]);
      assert.equal(target.tokens, 0);
    },
  ],
  [
    'Thief makes one of four votes subtract one',
    () => {
      const t = setup(['thief']);
      traveller(t, 'thief');
      t.night();
      t.act('thief', ['chef']);
      t.next();
      assert.equal(countBallot(t.game, t.ids('chef', 'soldier', 'empath', 'imp')).votes, 2);
    },
  ],
  [
    'Bureaucrat makes two voters contribute four votes',
    () => {
      const t = setup(['bureaucrat']);
      traveller(t, 'bureaucrat');
      t.night();
      t.act('bureaucrat', ['chef']);
      t.next();
      assert.equal(countBallot(t.game, t.ids('chef', 'imp')).votes, 4);
    },
  ],
  [
    'Bureaucrat weight does not apply to exile support',
    () => {
      const t = setup(['bureaucrat', 'scapegoat']);
      traveller(t, 'bureaucrat');
      const target = traveller(t, 'scapegoat');
      t.night();
      t.act('bureaucrat', ['chef']);
      t.next();
      assert.equal(countBallot(t.game, t.ids('chef', 'empath')).votes, 4);
      exile(t.game, target.id, 2);
      assert.equal(t.events('exile').at(-1).approved, false);
      assert.equal(target.alive, true);
    },
  ],
  [
    'Apprentice alignment restricts the choice of ability',
    () => {
      for (const [team, goodRole, badRole] of [
        ['good', 'chef', 'poisoner'],
        ['evil', 'poisoner', 'chef'],
      ]) {
        const t = setup(['apprentice']);
        const apprentice = traveller(t, 'apprentice', team);
        t.night();
        assert.throws(() => t.act('apprentice', [], { role: badRole }), /Aprendiz/);
        t.act('apprentice', [], { role: goodRole });
        assert.equal(apprentice.gained, goodRole);
      }
    },
  ],
  [
    'Matron swaps use current seats on each action',
    () => {
      const t = setup(['matron']);
      const model = traveller(t, 'matron');
      t.day('matron', { target: id(t, 'imp'), second: id(t, 'poisoner') });
      t.day('matron', { target: id(t, 'poisoner'), second: id(t, 'chef') });
      assert.deepEqual(
        t.game.seats.map((p) => p.id),
        [...t.ids('chef', 'imp', 'poisoner', 'empath', 'soldier'), model.id],
      );
    },
  ],
  [
    'Judge can force an immediate execution',
    () => {
      const t = setup(['judge']);
      traveller(t, 'judge');
      ballot(t, 'chef', 'imp', 1);
      t.day('judge', { target: id(t, 'imp'), correct: true });
      assert.equal(t.events('execution')[0].reason, 'judge');
      assert.equal(t.seat('imp').alive, false);
    },
  ],
  [
    'Judge pardon returns the block to the prior leader',
    () => {
      const t = setup(['judge']);
      traveller(t, 'judge');
      ballot(t, 'chef', 'imp', 3);
      const latest = ballot(t, 'soldier', 'empath', 4);
      t.day('judge', { target: id(t, 'empath'), correct: false });
      assert.equal(latest.pardoned, true);
      assert.equal(voteStanding(t.game).nominee, id(t, 'imp'));
    },
  ],
  [
    'Voudon and dead players vote without spending ghost tokens',
    () => {
      const t = setup(['voudon']);
      const target = traveller(t, 'voudon');
      killSeat(t, 'chef');
      assert.deepEqual(
        ballotOptions(t.game).map((p) => p.id),
        [id(t, 'chef'), target.id],
      );
      recordVote(t.game, ballot(t, 'empath', 'imp', null).id, null, [], [id(t, 'chef'), target.id]);
      assert.equal(t.seat('chef').ghost, 'available');
      assert.equal(voteStats(t.game).minimum, 1);
    },
  ],
  [
    'Bishop transfers nominations to the Storyteller and requires an opposite alignment',
    () => {
      const t = setup(['bishop']);
      traveller(t, 'bishop', 'evil');
      assert.deepEqual(nominationOptions(t.game, 'from'), [narrator]);
      assert.throws(() => ballot(t, 'chef', 'imp', null), /nominó/);
      assert.equal(bishopNeedsNomination(t.game), true);
      nominate(t.game, narrator.id, id(t, 'imp'), 0);
      assert.equal(bishopNeedsNomination(t.game), true);
      nominate(t.game, narrator.id, id(t, 'chef'), 0);
      assert.equal(bishopNeedsNomination(t.game), false);
      assert.equal(t.events('nomination')[0].from, narrator.id);
    },
  ],
  [
    'Butcher gets a separate ballot following the first execution',
    () => {
      const t = setup(['butcher']);
      traveller(t, 'butcher');
      execute(t.game, id(t, 'chef'));
      t.day('butcher', { target: id(t, 'imp') });
      const nomination = t.events('nomination').at(-1);
      recordVote(t.game, nomination.id, 3);
      assert.equal(voteStanding(t.game).nominee, id(t, 'imp'));
      execute(t.game, id(t, 'imp'), false, 'butcher');
      assert.equal(t.events('execution').length, 2);
      assert.equal(t.seat('imp').alive, false);
    },
  ],
  [
    'Bone Collector gives a dead Dreamer their wake without revival',
    () => {
      const t = setup(['bone_collector'], ['imp', 'poisoner', 'dreamer', 'empath', 'soldier']);
      traveller(t, 'bone_collector');
      killSeat(t, 'dreamer');
      t.night();
      t.act('bone_collector', ['dreamer']);
      assert.equal(t.step('dreamer').actor, id(t, 'dreamer'));
      assert.equal(t.seat('dreamer').alive, false);
      t.night();
      assert.ok(!t.kinds().includes('dreamer'));
    },
  ],
  [
    'Consenting Harlot target can reveal their role and both can die',
    () => {
      const t = setup(['harlot']);
      const harlot = traveller(t, 'harlot');
      t.night();
      const { task, input } = t.select('harlot', ['chef'], { option: 'die' });
      assert.ok(nightCards(t.game, task, input).some((c) => c.payload.title === ROLES.chef.name));
      t.act('harlot', ['chef'], { option: 'die' });
      assert.equal(harlot.alive, false);
      assert.equal(t.seat('chef').alive, false);
    },
  ],
  [
    'Barista allows Vigormortis to act twice in sequence',
    () => {
      const t = setup(['barista'], ['vigormortis', 'poisoner', 'chef', 'empath', 'soldier']);
      traveller(t, 'barista');
      t.night();
      t.act('barista', ['vigormortis'], { option: 'double' });
      t.act('vigormortis', ['chef']);
      assert.equal(t.seat('empath').alive, true);
      t.act('vigormortis', ['empath']);
      assert.deepEqual(
        t.events('death').map((e) => e.player),
        t.ids('chef', 'empath'),
      );
    },
  ],
  [
    'Storyteller assigns Barista sobriety, health and truthful information',
    () => {
      const t = setup(['barista']);
      traveller(t, 'barista');
      t.night();
      assert.equal(t.select('barista').task.player, false);
      t.act('barista', ['empath'], { option: 'sober' });
      t.act('poisoner', ['empath']);
      assert.equal(impaired(t.game, t.seat('empath')), false);
      assert.equal(t.clue('empath').canLie, false);
    },
  ],
  [
    'Funny Deviant survives a unanimously supported exile',
    () => {
      const t = setup(['deviant']);
      const target = traveller(t, 'deviant');
      exile(t.game, target.id, t.game.seats.length, true);
      publishTable(t.game);
      assert.equal(t.events('exile').at(-1).approved, true);
      assert.equal(publicDayOf(t.game).seats.find((p) => p.id === target.id).alive, true);
      assert.equal(t.events('death').length, 0);
    },
  ],
]);

function fabled(role, edition = 'tb', bag = residents) {
  return table(edition, bag, { modifiers: [role] });
}

quiz('FA-E', [
  [
    'Doomsayer requests a same-alignment victim',
    'The character reference explains the rule. The app has no Doomsayer invocation or target selector.',
  ],
  [
    'Angel advises a discretionary consequence for a beginner’s death',
    () => {
      const t = fabled('angel');
      t.next();
      execute(t.game, id(t, 'chef'));
      assert.equal(ROLES.angel.type, 'fabled');
      assert.match(ROLES.angel.prompt, /consecuencia.*principiante/);
      assert.equal(t.events('death').length, 1);
    },
  ],
  [
    'Buddhist shows the two-minute silence instruction',
    () => {
      const t = fabled('buddhist');
      assert.ok(t.kinds().includes('buddhist'));
      assert.match(ROLES.buddhist.prompt, /veteranos.*dos primeros minutos/);
    },
  ],
  [
    'Hell’s Librarian advises a discretionary reaction to speaking after silence',
    () => {
      const t = fabled('hells_librarian');
      assert.ok(t.game.setup.modifiers.includes('hells_librarian'));
      assert.match(ROLES.hells_librarian.prompt, /sancionar.*silencio/);
    },
  ],
  [
    'Revolutionary neighbours draw characters with the same alignment',
    'The app includes the rules reference, but does not pair Revolutionary players during token assignment.',
  ],
  [
    'Fiddler ends the game by a special vote',
    'The app includes the rules reference, but does not run a Fiddler choice or special vote.',
  ],
  [
    'Toymaker enables both evil introductions with six players',
    () => {
      const t = fabled('toymaker', 'tb', [...residents, 'butler']);
      assert.ok(t.kinds().includes('minions') && t.kinds().includes('demon_info'));
    },
  ],
  [
    'Toymaker requires a missed Imp attack if it could end the game',
    () => {
      for (const voluntary of [false, true]) {
        const t = fabled('toymaker');
        t.night();
        if (voluntary) t.act('imp', [], { pass: true });
        else t.act('imp', ['empath']);
        t.next();
        execute(t.game, id(t, 'chef'));
        t.night();
        if (voluntary) killSeat(t, 'empath');
        if (!voluntary) {
          assert.throws(() => t.act('imp', ['poisoner']), /Juguetero/);
          assert.equal(t.seat('poisoner').alive, true);
          t.act('imp', [], { pass: true });
          t.night();
        }
        t.act('imp', ['poisoner']);
        assert.equal(t.seat('poisoner').alive, false);
      }
    },
  ],
  [
    'Fibbin changes a clue once per game',
    'The app includes a rules reference and allows manual clues, but does not track Fibbin expenditure.',
  ],
  [
    'Duchess counts one evil visitor and prompts a single false clue',
    () => {
      const t = fabled('duchess');
      t.night();
      const answer = t.answer('duchess', 'imp', 'chef', 'empath');
      assert.deepEqual(answer.correct, [1]);
      assert.ok(answer.options.includes(0));
      assert.match(answer.help, /dos visitantes.*otra distinta al tercero/);
    },
  ],
  [
    'Sentinel allows zero, one or two Outsiders at eight players',
    () => {
      const t = fabled('sentinel');
      const extras = ['mayor', 'monk', 'virgin', 'butler', 'saint'];
      for (const change of [-1, 0, 1]) {
        const setup = { ...t.game.setup, freeCounts: false, sentinel: change };
        const townsfolk = [...residents.filter((r) => ROLES[r].type === 'townsfolk'), ...extras.slice(0, 3)].slice(
          0,
          5 - change,
        );
        const tokens = [...townsfolk, ...extras.slice(3, 4 + change), 'poisoner', 'imp'];
        assert.equal(distribution(8, setup, tokens).outsider, 1 + change);
        assert.ok(fitsBag(8, tokens, setup));
      }
    },
  ],
  [
    'Spirit of Ivory stops a second extra evil player after Fang Gu conversion',
    () => {
      const t = fabled('spirit_of_ivory', 'snv', ['fang_gu', 'mutant', 'goon', 'artist', 'sage', 'pit_hag']);
      t.night();
      t.act('fang_gu', ['mutant']);
      t.night();
      t.act('fang_gu', ['goon']);
      assert.equal(t.seat('mutant').team, 'evil');
      assert.equal(t.seat('goon').team, 'good');
    },
  ],
  [
    'Script guidance includes a jinx even if neither role is in the bag',
    () => {
      const t = table('tb', residents, { modifiers: ['djinn'], roleIds: [...residents, 'widow', 'poppy_grower'] });
      assert.ok(!t.game.setup.bag.includes('widow') && !t.game.setup.bag.includes('poppy_grower'));
      assert.ok(
        interactions(t.game.setup.roleIds).some((pair) => pair.a === 'widow' && pair.b === 'poppy_grower'),
      );
    },
  ],
]);
