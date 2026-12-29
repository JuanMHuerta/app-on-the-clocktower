import { FIRST, LATER, ROLES, SCRIPT_FIRST, SCRIPT_LATER, START_INFO } from './content.js';
import { isTraveller } from './scripts.js';
import { activeRole, effectsOn, findSeat, isActive, isDemon, lastDay, opposingTwin, playersAlive, scenes, unique } from './state.js';

export function deathFor(game, id) {
  return scenes(game).findLast(event => event.type === 'death' && event.player === id);
}

export function previousExecutionDeath(game) {
  return lastDay(game).findLast(e => e.type === 'death' && e.cause === 'execution');
}

export const onceAtNight = ['courtier', 'professor', 'assassin', 'seamstress', 'philosopher', 'engineer',
  'nightwatchman', 'huntsman', 'wizard', 'bone_collector'];
export const onceUsed = (seat, kind) => kind === seat?.gained || kind === seat?.extraAbility ? seat?.gainedUsed : seat?.used;
export const actsAs = seat => ['drunk', 'marionette'].includes(seat.role) ? seat.believed : seat.role;
export const startRound = (seat, kind) => (seat.gained === kind || seat.extraAbility === kind) && seat.gainedRound ? seat.gainedRound : seat.abilityRound;
export const atNight = seat => unique([actsAs(seat), seat.gained, seat.extraAbility].filter(Boolean));
const firstOnly = unique([...START_INFO, ...SCRIPT_FIRST.filter(id => !SCRIPT_LATER.includes(id))]);
const deathPowers = ['ravenkeeper', 'barber', 'sweetheart', 'hatter', 'plague_doctor', 'banshee', 'sage', 'farmer'];
export const demonInfoEnabled = game => (game.seats.filter(p => !isTraveller(p)).length >= 7 ||
  game.setup.modifiers?.includes('toymaker')) && !game.seats.some(seat => seat.role === 'atheist');

function shouldWake(game, seat, kind, day) {
  const first = startRound(seat, kind) === game.round;
  if (deathPowers.includes(kind)) {
    if (seat.alive) return false;
    const now = deathFor(game, seat.id);
    const death = now || day.findLast(e => e.type === 'death' && e.player === seat.id);
    if (!death || ![death.role, death.gained, seat.believed !== seat.role && seat.believed].includes(kind)) return false;
    if (['banshee', 'sage'].includes(kind)) return !!now?.demonKill;
    if (['ravenkeeper', 'farmer'].includes(kind)) return !!now;
    return !!now || day.some(e => e.type === 'death' && e.player === seat.id);
  }
  if (kind === 'moonchild') return day.some(e => e.type === 'ability' && e.kind === 'moonchild' && e.player === seat.id);
  if (kind === 'poppy_grower') return !seat.alive && [ ...day, ...scenes(game) ].some(e =>
    e.type === 'death' && e.player === seat.id && !e.impairedAtDeath);
  if (!isActive(game, seat)) return false;
  if (seat.revivedRound === game.round && seat.revivedAfter && !firstOnly.includes(kind) &&
      SCRIPT_LATER.indexOf(kind) <= SCRIPT_LATER.indexOf(seat.revivedAfter)) return false;
  if (kind === 'chambermaid' && playersAlive(game).filter(p => p.id !== seat.id).length < 2) return false;
  if (kind === 'legion' && seat !== game.seats.find(p => p.role === 'legion' && p.alive)) return false;
  if (kind === 'grandmother' && !first) return false;
  if (kind === 'godfather' && !first && !day.some(event => event.type === 'death' && ROLES[event.role]?.type === 'outsider')) return false;
  if (kind === 'undertaker' && !previousExecutionDeath(game)) return false;
  if (kind === 'witch' && playersAlive(game).length <= 3) return false;
  if (kind === 'juggler' && game.round !== startRound(seat, kind) + 1) return false;
  if (kind === 'gossip' && !day.some(e => e.type === 'ability' && e.kind === 'gossip' && e.player === seat.id)) return false;
  if (kind === 'tinker' && !seat.alive) return false;
  if (kind === 'summoner' && !first && game.round !== 3 && !(game.round === 2 && game.setup.roleIds?.includes('pukka'))) return false;
  if (kind === 'choirboy' && !scenes(game).some(e => e.type === 'death' && e.role === 'king' && e.demonKill)) return false;
  if (kind === 'bounty_hunter' && !first && findSeat(game, seat.related)?.alive) return false;
  if (kind === 'xaan' && game.round !== game.setup.bag.filter(id => ROLES[id].type === 'outsider').length) return false;
  if (kind === 'riot' && game.round !== 3) return false;
  if (kind === 'king' && !first && playersAlive(game).length * 2 > game.seats.length) return false;
  if (kind === 'princess' && game.round !== startRound(seat, kind) + 1) return false;
  if (kind === 'damsel' && !first) return false;
  if (kind === 'lunatic' && !first && seat.believed === 'zombuul' && day.some(e => e.type === 'death')) return false;
  if (ROLES[kind]?.type === 'demon') {
    if (seat.noAttackRound === game.round || effectsOn(game, seat.id, 'exorcist').length) return false;
    if (kind === 'zombuul' && day.some(e => e.type === 'death')) return false;
  }
  if (kind === 'mezepheles' && seat.used) return false;
  if (onceAtNight.includes(kind) && onceUsed(seat, kind) && !effectsOn(game, seat.id, 'double').length) return false;
  return !firstOnly.includes(kind) || first;
}

export function nightSteps(game) {
  const initial = game.round === 1;
  const retail = (!game.scriptId || game.scriptId === 'tb') && !game.seats.some(isTraveller);
  const order = retail ? (initial ? FIRST : LATER) : (initial ? SCRIPT_FIRST : SCRIPT_LATER);
  const day = lastDay(game);
  const steps = [];
  function add(kind, actor = null, extra = {}) {
    const id = extra.id ?? [kind, actor].filter(Boolean).join('/');
    if (!steps.some(step => step.id === id)) steps.push({ id, kind, actor, ...extra });
  }
  if (initial && demonInfoEnabled(game)) {
    const hidden = activeRole(game, 'poppy_grower');
    if (!hidden && game.seats.some(p => ROLES[p.role]?.type === 'minion' && p.role !== 'marionette')) add('minions');
    if (game.seats.some(isDemon) && !activeRole(game, 'legion')) add('demon_info');
  }
  if (game.setup.littleMonster && !game.monsterLocked) add('lil_monsta', null);
  if (game.arbitraryRound === game.round) add('arbitrary', null, { title: 'Muertes a elección' });
  for (const modifier of game.setup.modifiers ?? []) if (order.includes(modifier)) add(modifier);
  for (const seat of game.seats) {
    if (initial && ['bounty_hunter', 'lycanthrope', 'puzzlemaster'].includes(seat.role) && !seat.link) {
      add('setup_link', seat.id, { title: 'Preparar ' + ROLES[seat.role].name });
    }
    if (initial && seat.role === 'marionette') add('marionette', seat.id);
    if (seat.alive && effectsOn(game, seat.id, 'exorcist').length) {
      if (seat.role === 'pukka' && seat.previous) add('pukka_delay', seat.id, { title: 'Pukka · veneno anterior' });
      if (seat.role === 'shabaloth') add('shabaloth_return', seat.id, { title: 'Shabaloth · resurrección' });
    }
    if (seat.notice?.round === game.round) add(seat.notice.kind, seat.id, { title: seat.notice.title });
    for (const kind of atNight(seat)) {
      if (kind === 'scarlet_woman') continue;
      if (kind === 'evil_twin') {
        const first = startRound(seat, kind) === game.round;
        if (isActive(game, seat) && (first || !opposingTwin(game, seat))) {
          const completed = Object.values(game.nightActions).filter(e => e.step.kind === kind && e.step.actor === seat.id);
          const last = completed.at(-1);
          if (!last) add(kind, seat.id);
          else if (!opposingTwin(game, seat) && last.status === 'recorded' &&
            findSeat(game, last.input.targets?.[0])?.team === seat.team) {
            add(kind, seat.id, { id: `${kind}/${seat.id}/${completed.length + 1}` });
          }
        }
        continue;
      }
      if (!order.includes(kind) && !(firstOnly.includes(kind) && startRound(seat, kind) === game.round) &&
          !(deathPowers.includes(kind) && !seat.alive) && !(kind === 'grandmother' && startRound(seat, kind) === game.round)) continue;
      if (!shouldWake(game, seat, kind, day)) continue;
      add(kind, seat.id);
      const double = effectsOn(game, seat.id, 'double')[0];
      if (double && !double.spent?.includes(kind) && !deathPowers.includes(kind)) {
        steps.push({ kind, actor: seat.id, id: kind + '/' + seat.id + '/2', bonus: true, title: ROLES[kind].name + ' · 2' });
      }
      if (kind === 'lunatic' && initial && seat.believed === 'pukka') add('lunatic_attack', seat.id, { title: 'Lunático · Pukka' });
    }
  }
  for (const entry of Object.values(game.nightActions)) {
    if (entry.step.actor && !findSeat(game, entry.step.actor)) continue;
    if (!steps.some(step => step.id === entry.step.id)) steps.push(entry.step);
  }
  steps.push(...game.extraSteps.filter(step => !steps.some(entry => entry.id === step.id)));
  const orderOf = kind => {
    if (order.includes(kind)) return order.indexOf(kind);
    if (kind === 'notify' || kind === 'setup_link') return -1;
    if (kind === 'arbitrary') return order.indexOf('vigormortis') + .5;
    if (kind === 'pukka_delay') return order.indexOf('pukka');
    if (kind === 'shabaloth_return') return order.indexOf('shabaloth');
    if (kind === 'lunatic_attack') return order.indexOf('pukka') - .5;
    if (kind === 'custom') return 999;
    return Math.max(0, order.indexOf('empath')) - .5;
  };
  return steps.sort((a, b) => orderOf(a.kind) - orderOf(b.kind));
}
