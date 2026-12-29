import assert from 'node:assert/strict';
import { quiz, table } from './fixture.js';
import { roleName } from '../../src/content.js';
import { publicDayOf, publishTable } from '../../src/model.js';
import { lunaticChoice, nightCards } from '../../src/night-cards.js';
import { apparentWin, execute, kill, poisoned } from '../../src/rules.js';
import { impairmentCauses, protectedBy, residentsAlive } from '../../src/state.js';

const bmr = (bag, extra) => table('bmr', bag, extra);
const id = (t, role) => t.seat(role).id;
const dead = (t, role) => assert.equal(t.seat(role).alive, false, role);
const alive = (t, role) => assert.equal(t.seat(role).alive, true, role);
const drugged = (t, role) => impairmentCauses(t.game, t.seat(role)).length > 0;
const remove = (t, role) => kill(t.game, id(t, role), 'manual');
function field(t, kind, targets, key) {
  return t.select(kind, targets).task.fields.find((f) => f.key === key);
}
function inn(t, first, second, drunk = second) {
  t.act('innkeeper', [first, second], { secondary: id(t, drunk) });
}

quiz('BMR-E', [
  [
    'Grandmother receives a good Professor and their character',
    () => {
      const t = bmr(['grandmother', 'professor', 'fool', 'po', 'assassin']);
      const { task, input } = t.select('grandmother', ['professor'], { answer: 'professor' });
      assert.deepEqual(t.answer('grandmother', 'professor').options, ['professor']);
      assert.deepEqual(nightCards(t.game, task, input)[0].payload.lines, [t.seat('professor').name]);
      t.act('grandmother', ['professor'], { answer: 'professor' });
      assert.equal(t.seat('grandmother').link, id(t, 'professor'));
    },
  ],
  [
    'Sober Sailor cannot die by execution',
    () => {
      const t = bmr(['sailor', 'fool', 'professor', 'po', 'assassin']);
      t.act('sailor', ['fool'], { secondary: id(t, 'fool') });
      t.next();
      assert.equal(execute(t.game, id(t, 'sailor')).survived, true);
      alive(t, 'sailor');
    },
  ],
  [
    'Chambermaid counts one actual ability wake',
    () => {
      const t = bmr(['chambermaid', 'sailor', 'professor', 'po', 'assassin']);
      t.act('sailor', ['professor'], { secondary: id(t, 'professor') });
      assert.deepEqual(t.answer('chambermaid', 'sailor', 'assassin').options, [1]);
    },
  ],
  [
    'Exorcist notifies Shabaloth and suppresses the attack',
    () => {
      const t = bmr(['exorcist', 'fool', 'professor', 'shabaloth', 'assassin']);
      t.night();
      t.act('exorcist', ['shabaloth']);
      assert.ok(!t.kinds().includes('shabaloth'));
      assert.deepEqual(t.seat('shabaloth').notice.lines, [t.seat('exorcist').name]);
    },
  ],
  [
    'Innkeeper protects one of three Po targets',
    () => {
      const t = bmr(['innkeeper', 'grandmother', 'professor', 'exorcist', 'fool', 'po', 'assassin']);
      t.night();
      t.act('po', [], { charge: true });
      t.night();
      inn(t, 'grandmother', 'fool');
      t.act('po', ['grandmother', 'professor', 'exorcist']);
      alive(t, 'grandmother');
      dead(t, 'professor');
      dead(t, 'exorcist');
    },
  ],
  [
    'Gambler dies from a wrong guess',
    () => {
      const t = bmr(['gambler', 'fool', 'tea_lady', 'po', 'godfather']);
      t.night();
      t.act('gambler', ['godfather'], { role: 'tea_lady' });
      dead(t, 'gambler');
      assert.equal(t.events('death')[0].cause, 'gambler');
    },
  ],
  [
    'True Gossip allows a Storyteller-selected death',
    () => {
      const t = bmr(['gossip', 'professor', 'exorcist', 'po', 'assassin']);
      t.next();
      t.day('gossip', { note: 'Una afirmación verdadera', correct: true });
      t.night();
      t.act('gossip', ['professor']);
      dead(t, 'professor');
    },
  ],
  [
    'Courtier drunk lasts three days and nights',
    () => {
      const t = bmr(['courtier', 'professor', 'exorcist', 'pukka', 'assassin']);
      t.act('courtier', [], { role: 'pukka' });
      for (let round = 1; round <= 3; round++) {
        assert.ok(drugged(t, 'pukka'));
        t.next();
        assert.ok(drugged(t, 'pukka'));
        t.next();
      }
      assert.ok(!drugged(t, 'pukka'));
    },
  ],
  [
    'Professor revives the dead Gambler',
    () => {
      const t = bmr(['professor', 'gambler', 'exorcist', 'po', 'assassin']);
      remove(t, 'gambler');
      t.night();
      t.act('professor', ['gambler']);
      alive(t, 'gambler');
      assert.equal(t.seat('gambler').ghost, null);
    },
  ],
  [
    'Minstrel makes everyone else drunk through the next day',
    () => {
      const t = bmr(['minstrel', 'professor', 'exorcist', 'po', 'assassin']);
      t.next();
      execute(t.game, id(t, 'assassin'));
      assert.ok(drugged(t, 'po') && drugged(t, 'professor') && !drugged(t, 'minstrel'));
      t.night();
      assert.ok(drugged(t, 'po'));
      t.next();
      assert.ok(drugged(t, 'po'));
      t.night();
      assert.ok(!drugged(t, 'po'));
    },
  ],
  [
    'Tea Lady protects a good living neighbour from execution',
    () => {
      const t = bmr(['professor', 'tea_lady', 'exorcist', 'po', 'assassin']);
      t.next();
      assert.equal(execute(t.game, id(t, 'professor')).survived, true);
      alive(t, 'professor');
    },
  ],
  [
    'Pacifist leaves the execution survival decision to the Storyteller',
    () => {
      for (const spare of [false, true]) {
        const t = bmr(['pacifist', 'professor', 'exorcist', 'po', 'assassin']);
        t.next();
        assert.equal(execute(t.game, id(t, 'professor'), spare).survived, spare);
        assert.equal(t.seat('professor').alive, spare);
      }
    },
  ],
  [
    'Fool spends protection on first Po attack',
    () => {
      const t = bmr(['fool', 'professor', 'exorcist', 'po', 'assassin']);
      t.night();
      t.act('po', ['fool']);
      alive(t, 'fool');
      assert.equal(t.seat('fool').used, true);
      t.night();
      t.act('po', ['fool']);
      dead(t, 'fool');
    },
  ],
  [
    'Storyteller can cause the Tinker death on night two',
    () => {
      const t = bmr(['tinker', 'professor', 'exorcist', 'po', 'assassin']);
      t.night();
      t.act('tinker');
      dead(t, 'tinker');
      assert.equal(t.events('death')[0].cause, 'tinker');
    },
  ],
  [
    'Moonchild choice kills a good target the following night',
    () => {
      const t = bmr(['moonchild', 'professor', 'exorcist', 'po', 'assassin']);
      t.next();
      execute(t.game, id(t, 'moonchild'));
      t.day('moonchild', { target: id(t, 'professor') });
      alive(t, 'professor');
      t.night();
      t.act('moonchild');
      dead(t, 'professor');
    },
  ],
  [
    'Goon disables Zombuul attack and changes alignment',
    () => {
      const t = bmr(['goon', 'professor', 'exorcist', 'zombuul', 'assassin']);
      t.night();
      t.act('zombuul', ['goon']);
      assert.ok(drugged(t, 'zombuul'));
      assert.equal(t.seat('goon').team, 'evil');
      alive(t, 'goon');
    },
  ],
  [
    'Simulated Lunatic attack cannot kill, real Po attack can',
    () => {
      const t = bmr(['lunatic', 'professor', 'exorcist', 'po', 'assassin']);
      t.night();
      t.act('lunatic', ['professor']);
      t.act('po', ['exorcist']);
      alive(t, 'professor');
      dead(t, 'exorcist');
    },
  ],
  [
    'Daytime Lunatic death enables the Godfather attack',
    () => {
      const t = bmr(['lunatic', 'professor', 'exorcist', 'po', 'godfather']);
      t.next();
      execute(t.game, id(t, 'lunatic'));
      t.night();
      t.act('godfather', ['professor']);
      dead(t, 'professor');
    },
  ],
  [
    'Assassin kills protected Sailor and spends the use',
    () => {
      const t = bmr(['sailor', 'professor', 'fool', 'po', 'assassin']);
      t.night();
      t.act('sailor', ['fool'], { secondary: id(t, 'fool') });
      t.act('assassin', ['sailor']);
      dead(t, 'sailor');
      assert.equal(t.seat('assassin').used, true);
    },
  ],
  [
    'Devil’s Advocate saves the execution target without a public explanation',
    () => {
      const t = bmr(['devils_advocate', 'professor', 'fool', 'po', 'assassin']);
      t.act('devils_advocate', ['professor']);
      t.next();
      execute(t.game, id(t, 'professor'));
      publishTable(t.game);
      const execution = publicDayOf(t.game).events.find((e) => e.type === 'execution');
      assert.equal(execution.survived, true);
      assert.ok(!JSON.stringify(publicDayOf(t.game)).includes('devils_advocate'));
    },
  ],
  [
    'Mastermind extra-day execution of good Courtier gives evil victory',
    () => {
      const t = bmr(['mastermind', 'courtier', 'professor', 'fool', 'po']);
      t.next();
      execute(t.game, id(t, 'po'));
      assert.equal(apparentWin(t.game), null);
      t.night();
      t.next();
      execute(t.game, id(t, 'courtier'));
      assert.equal(apparentWin(t.game).team, 'evil');
    },
  ],
  [
    'First Zombuul execution is an apparent death',
    () => {
      const t = bmr(['zombuul', 'professor', 'fool', 'exorcist', 'assassin']);
      t.next();
      execute(t.game, id(t, 'zombuul'));
      publishTable(t.game);
      assert.ok(residentsAlive(t.game).includes(t.seat('zombuul')));
      assert.equal(publicDayOf(t.game).seats[0].alive, false);
      assert.equal(t.events('death')[0].simulated, true);
    },
  ],
  [
    'Pukka poisons immediately and kills on its following action',
    () => {
      const t = bmr(['pukka', 'professor', 'fool', 'exorcist', 'assassin']);
      t.act('pukka', ['professor']);
      alive(t, 'professor');
      assert.ok(poisoned(t.game, t.seat('professor')));
      t.night();
      t.act('pukka', ['exorcist']);
      dead(t, 'professor');
    },
  ],
  [
    'Shabaloth can return one of its victims and no unrelated dead player',
    () => {
      const t = bmr(['shabaloth', 'grandmother', 'professor', 'exorcist', 'gambler', 'assassin']);
      t.next();
      execute(t.game, id(t, 'gambler'));
      t.night();
      t.act('shabaloth', ['grandmother', 'professor']);
      t.night();
      assert.deepEqual(
        field(t, 'shabaloth', ['assassin', 'exorcist'], 'revive').options,
        t.ids('grandmother', 'professor'),
      );
      assert.throws(() => t.act('shabaloth', ['assassin', 'exorcist'], { revive: id(t, 'gambler') }), /Resucitar/);
      t.act('shabaloth', ['assassin', 'exorcist'], { revive: id(t, 'professor') });
      alive(t, 'professor');
      dead(t, 'grandmother');
      dead(t, 'gambler');
    },
  ],
  [
    'Po charging requires three distinct targets next time',
    () => {
      const t = bmr(['po', 'grandmother', 'professor', 'exorcist', 'assassin']);
      t.night();
      t.act('po', [], { charge: true });
      t.night();
      assert.throws(() => t.act('po', ['professor']), /elección/);
      t.act('po', ['professor', 'exorcist', 'assassin']);
      assert.equal(t.events('death').length, 3);
    },
  ],
]);

quiz('BMR-I', [
  [
    'Grandmother dies alongside a Demon-killed grandchild',
    () => {
      const t = bmr(['grandmother', 'professor', 'exorcist', 'po', 'assassin']);
      t.act('grandmother', ['professor']);
      t.night();
      t.act('po', ['professor']);
      dead(t, 'professor');
      dead(t, 'grandmother');
    },
  ],
  [
    'Assassin bypasses protection without killing the Grandmother',
    () => {
      const t = bmr(['grandmother', 'professor', 'innkeeper', 'po', 'assassin']);
      t.act('grandmother', ['professor']);
      t.night();
      inn(t, 'professor', 'grandmother');
      t.act('assassin', ['professor']);
      dead(t, 'professor');
      alive(t, 'grandmother');
    },
  ],
  [
    'Sailor made drunk can die by execution',
    () => {
      const t = bmr(['sailor', 'professor', 'exorcist', 'po', 'assassin']);
      t.act('sailor', ['professor'], { secondary: id(t, 'sailor') });
      t.next();
      execute(t.game, id(t, 'sailor'));
      dead(t, 'sailor');
    },
  ],
  [
    'Chambermaid counts Exorcist and excludes suppressed Po',
    () => {
      const t = bmr(['chambermaid', 'exorcist', 'professor', 'po', 'assassin']);
      t.night();
      t.act('exorcist', ['po']);
      assert.deepEqual(t.answer('chambermaid', 'exorcist', 'po').options, [1]);
    },
  ],
  [
    'Exorcism does not charge Po',
    () => {
      const t = bmr(['exorcist', 'professor', 'grandmother', 'po', 'assassin']);
      t.night();
      t.act('po', ['professor']);
      t.night();
      t.act('exorcist', ['po']);
      assert.ok(!t.kinds().includes('po'));
      t.night();
      assert.equal(t.select('po').task.count, 1);
    },
  ],
  [
    'Exorcised Pukka still resolves the earlier poisoned victim',
    () => {
      const t = bmr(['exorcist', 'professor', 'fool', 'pukka', 'assassin']);
      t.act('pukka', ['professor']);
      t.night();
      t.act('exorcist', ['pukka']);
      assert.ok(!t.kinds().includes('pukka'));
      t.act('pukka_delay');
      dead(t, 'professor');
    },
  ],
  [
    'First Innkeeper choice of Goon prevents all Innkeeper effects',
    () => {
      const t = bmr(['innkeeper', 'goon', 'professor', 'po', 'assassin']);
      t.night();
      inn(t, 'goon', 'professor');
      assert.ok(drugged(t, 'innkeeper'));
      assert.ok(!drugged(t, 'professor'));
      assert.ok(!protectedBy(t.game, t.seat('professor'), 'innkeeper_guard'));
    },
  ],
  [
    'Po resolves attacks in order as Innkeeper protection ends',
    () => {
      const t = bmr(['grandmother', 'exorcist', 'innkeeper', 'professor', 'po', 'assassin']);
      t.night();
      t.act('po', [], { charge: true });
      t.night();
      inn(t, 'grandmother', 'exorcist');
      t.act('po', ['grandmother', 'innkeeper', 'exorcist']);
      alive(t, 'grandmother');
      dead(t, 'innkeeper');
      dead(t, 'exorcist');
    },
  ],
  [
    'Dead Gossip does not cause a night death',
    () => {
      const t = bmr(['gossip', 'professor', 'exorcist', 'po', 'assassin']);
      t.next();
      t.day('gossip', { note: 'Afirmación verdadera', correct: true });
      execute(t.game, id(t, 'gossip'));
      t.night();
      assert.ok(!t.kinds().includes('gossip'));
    },
  ],
  [
    'Gossip may be drunk by day and sober at resolution',
    () => {
      const t = bmr(['gossip', 'professor', 'exorcist', 'po', 'assassin', 'poisoner']);
      t.act('poisoner', ['gossip']);
      t.next();
      t.day('gossip', { note: 'Afirmación verdadera', correct: true });
      t.night();
      t.act('poisoner', ['professor']);
      t.act('gossip', ['exorcist']);
      dead(t, 'exorcist');
    },
  ],
  [
    'Drunk Assassin spends ability without killing',
    () => {
      const t = bmr(['courtier', 'professor', 'exorcist', 'po', 'assassin']);
      t.act('courtier', [], { role: 'assassin' });
      t.night();
      t.act('assassin', ['professor']);
      alive(t, 'professor');
      assert.equal(t.seat('assassin').used, true);
    },
  ],
  [
    'Poisoning Courtier suspends the drunk effect on Assassin',
    () => {
      const t = bmr(['courtier', 'professor', 'exorcist', 'po', 'assassin', 'poisoner']);
      t.act('poisoner', ['professor']);
      t.act('courtier', [], { role: 'assassin' });
      assert.ok(drugged(t, 'assassin'));
      t.night();
      t.act('poisoner', ['courtier']);
      assert.ok(!drugged(t, 'assassin'));
    },
  ],
  [
    'Drunk Minstrel does not trigger later upon sobering',
    () => {
      const t = bmr(['minstrel', 'courtier', 'professor', 'po', 'assassin']);
      t.act('courtier', [], { role: 'minstrel' });
      t.next();
      execute(t.game, id(t, 'assassin'));
      assert.ok(!drugged(t, 'po'));
      t.night();
      t.night();
      t.night();
      assert.ok(!drugged(t, 'po'));
      assert.ok(!t.game.effects.some((e) => e.kind === 'minstrel'));
    },
  ],
  [
    'Executing an already-dead Minion does not trigger Minstrel',
    () => {
      const t = bmr(['minstrel', 'professor', 'exorcist', 'zombuul', 'assassin']);
      remove(t, 'assassin');
      t.next();
      execute(t.game, id(t, 'assassin'));
      assert.equal(t.events('death').length, 1);
      assert.ok(!t.game.effects.some((e) => e.kind === 'minstrel'));
    },
  ],
  [
    'Devil’s Advocate saves Fool before Fool spends their own protection',
    () => {
      const t = bmr(['fool', 'devils_advocate', 'professor', 'po', 'assassin']);
      t.act('devils_advocate', ['fool']);
      t.next();
      execute(t.game, id(t, 'fool'));
      assert.equal(t.seat('fool').used, false);
      t.night();
      t.next();
      execute(t.game, id(t, 'fool'));
      alive(t, 'fool');
      assert.equal(t.seat('fool').used, true);
    },
  ],
  [
    'Goon disables Exorcist but can die to a later Shabaloth choice',
    () => {
      const t = bmr(['exorcist', 'goon', 'professor', 'shabaloth', 'assassin']);
      t.night();
      t.act('exorcist', ['goon']);
      t.act('shabaloth', ['goon', 'professor']);
      assert.ok(drugged(t, 'exorcist'));
      dead(t, 'goon');
    },
  ],
  [
    'Pukka Lunatic can receive invented first-night Minion identities',
    () => {
      const t = bmr(['lunatic', 'pukka', 'assassin', 'professor', 'exorcist', 'fool', 'sailor']);
      const { task, input } = t.select('lunatic', ['professor']);
      const card = nightCards(t.game, task, input).find((c) => c.label === 'Para el Lunático');
      assert.deepEqual(card.payload.lines, [t.seat('professor').name]);
    },
  ],
  [
    'Actual Demon receives the Lunatic’s selected target and identity',
    () => {
      const t = bmr(['lunatic', 'po', 'assassin', 'professor', 'exorcist', 'fool', 'sailor']);
      t.night();
      t.act('lunatic', ['professor']);
      assert.deepEqual(lunaticChoice(t.game), [t.seat('professor').name]);
      const { task, input } = t.select('po', ['exorcist']);
      assert.ok(nightCards(t.game, task, input).some((c) => c.label === 'Elección del Lunático'));
      // The private Demon introduction separately identifies which player is the Lunatic.
      assert.equal(t.seat('lunatic').role, 'lunatic');
    },
  ],
  [
    'Godfather sees the Outsider characters',
    () => {
      const t = bmr(['godfather', 'goon', 'moonchild', 'po', 'professor']);
      const { task, input } = t.select('godfather');
      assert.deepEqual(nightCards(t.game, task, input)[0].payload.lines, ['goon', 'moonchild'].map(roleName));
    },
  ],
  [
    'Apparent Zombuul death suppresses next-night attack wake',
    () => {
      const t = bmr(['zombuul', 'professor', 'exorcist', 'fool', 'assassin']);
      t.next();
      execute(t.game, id(t, 'zombuul'));
      t.night();
      assert.ok(!t.kinds().includes('zombuul'));
    },
  ],
  [
    'Apparent Zombuul death does not activate Mastermind',
    () => {
      const t = bmr(['zombuul', 'professor', 'exorcist', 'fool', 'mastermind']);
      t.next();
      execute(t.game, id(t, 'zombuul'));
      assert.equal(t.game.finalDay, undefined);
      assert.equal(apparentWin(t.game), null);
    },
  ],
  [
    'Apparent-dead Zombuul still counts among three living residents',
    () => {
      const t = bmr(['zombuul', 'professor', 'exorcist', 'fool', 'assassin']);
      remove(t, 'exorcist');
      remove(t, 'fool');
      t.next();
      execute(t.game, id(t, 'zombuul'));
      assert.equal(residentsAlive(t.game).length, 3);
      assert.equal(apparentWin(t.game), null);
    },
  ],
  [
    'Pukka poison disables Fool protection at death',
    () => {
      const t = bmr(['pukka', 'fool', 'professor', 'exorcist', 'assassin']);
      t.act('pukka', ['fool']);
      t.night();
      t.act('pukka', ['professor']);
      dead(t, 'fool');
      assert.equal(t.events('death')[0].impairedAtDeath, true);
    },
  ],
  [
    'Innkeeper saves Pukka’s prior victim and old poison clears',
    () => {
      const t = bmr(['pukka', 'innkeeper', 'professor', 'exorcist', 'assassin']);
      t.act('pukka', ['professor']);
      t.night();
      inn(t, 'professor', 'exorcist');
      t.act('pukka', ['assassin']);
      alive(t, 'professor');
      assert.ok(!poisoned(t.game, t.seat('professor')));
    },
  ],
  [
    'Pukka’s pending poison resumes after temporary drunkenness',
    () => {
      const t = bmr(['pukka', 'sailor', 'professor', 'innkeeper', 'assassin']);
      t.act('sailor', ['professor'], { secondary: id(t, 'professor') });
      t.act('pukka', ['sailor']);
      t.night();
      inn(t, 'pukka', 'professor', 'pukka');
      t.act('pukka', ['professor']);
      alive(t, 'sailor');
      assert.ok(!poisoned(t.game, t.seat('sailor')));
      t.night();
      assert.ok(poisoned(t.game, t.seat('sailor')));
      t.act('pukka', ['professor']);
      dead(t, 'sailor');
    },
  ],
]);
