import { ROLES, roleName, rolesFor } from './content.js';
import { isTraveller } from './scripts.js';
import {
  activeRole, changeRole, event, executions, findSeat, guarded, hasAbility, impaired, impairmentCauses,
  isDemon, mark, neighbors, opposingTwin, playersAlive, protectedBy, removeSource, residentsAlive, works,
} from './state.js';

export const opposing = team => team === 'evil' ? 'good' : 'evil';
const attackers = ['attack', 'selfAttack', 'pukka', 'fang_gu'];
export function successorOptions(game, original) {
  const alive = residentsAlive(game);
  const scarlet = alive.find(seat => works(game, seat, 'scarlet_woman'));
  if (alive.length >= 5 && scarlet) return [scarlet.id];
  return alive.filter(seat => seat.id !== original && ROLES[seat.role]?.type === 'minion').map(seat => seat.id);
}

function transfer(game, seat, former, kind) {
  changeRole(game, seat, former.role, former.id);
  seat.notice = { round: game.phase === 'day' ? game.round + 1 : game.round, kind };
  if (game.phase === 'night') seat.noAttackRound = game.round;
}

export function protection(game, seat, cause) {
  if (!seat || ['manual', 'assassin', 'host'].includes(cause)) return null;
  if (game.stormSafe && cause !== 'execution' && seat.role === game.stormSafe) return 'storm_catcher';
  if (attackers.includes(cause) && guarded(game, seat)) return 'protección frente al demonio';
  if (cause === 'execution' && protectedBy(game, seat, 'devils_advocate')) return 'devils_advocate';
  if (game.phase === 'night' && protectedBy(game, seat, 'innkeeper_guard')) return 'innkeeper';
  if (works(game, seat, 'sailor')) return 'sailor';
  if (game.phase === 'day' && works(game, seat, 'vizier') && !seat.carriesMonster) return 'vizier';
  if (works(game, seat, 'lleech') && findSeat(game, seat.link)?.alive) return 'lleech';
  for (const lady of game.seats) {
    if (!works(game, lady, 'tea_lady')) continue;
    const pair = neighbors(game, lady.id);
    if (pair.length === 2 && pair.includes(seat) && pair.every(p => p.team === 'good')) return 'tea_lady';
  }
  if (works(game, seat, 'fool') && !(seat.role === 'fool' ? seat.used : seat.gainedUsed)) return 'fool';
  return null;
}

export function kill(game, id, cause, successor, options = {}) {
  const seat = findSeat(game, id);
  if (!seat || (!seat.alive && !seat.feignsDeath)) return null;
  if (attackers.includes(cause) && (game.blockKills === game.round || game.arbitraryRound === game.round)) return null;
  const savedBy = options.force ? null : protection(game, seat, cause);
  if (savedBy) {
    if (savedBy === 'fool') seat[seat.role === 'fool' ? 'used' : 'gainedUsed'] = true;
    event(game, 'survival', { player: id, cause, savedBy });
    return null;
  }
  const alive = residentsAlive(game).length;
  const scarlet = activeRole(game, 'scarlet_woman');
  const potentialSuccessors = cause === 'selfAttack' ? successorOptions(game, id) : [];
  const impairmentAtDeath = impairmentCauses(game, seat);
  const simulated = !seat.feignsDeath && (options.simulate || works(game, seat, 'zombuul') && !['assassin', 'manual'].includes(cause));
  const hidden = !!seat.feignsDeath;
  const death = event(game, 'death', {
    player: id, cause, role: seat.role, teamAtDeath: seat.team,
    impairedAtDeath: impairmentAtDeath.length > 0, impairmentAtDeath,
    demonKill: attackers.includes(cause), source: options.source, simulated, hidden, gained: seat.gained,
  });
  seat.alive = false;
  if (!hidden) seat.ghost = 'available';
  seat.feignsDeath = simulated;
  if (simulated) return death;
  if (!options.retain) removeSource(game, id);
  if (isDemon(seat) && !options.noSuccession) {
    const next = alive >= 5 && scarlet && scarlet !== seat ? scarlet :
      potentialSuccessors.includes(successor) ? findSeat(game, successor) : null;
    if (next) {
      if (seat.carriesMonster) {
        seat.carriesMonster = false;
        next.carriesMonster = true;
        game.monsterLocked = true;
      } else transfer(game, next, seat, cause === 'selfAttack' ? 'new_imp' : 'scarlet_woman');
    } else if (cause === 'execution' && !residentsAlive(game).some(isDemon) && activeRole(game, 'mastermind')) {
      game.finalDay = game.round + 1;
    }
  }
  if (cause === 'execution' && ROLES[seat.role]?.type === 'minion') {
    const minstrel = activeRole(game, 'minstrel');
    if (minstrel) for (const other of game.seats) {
      if (other !== minstrel && !isTraveller(other)) mark(game, minstrel.id, 'minstrel', other.id, { through: game.round + 1 });
    }
  }
  if (playersAlive(game).length <= 3) game.effects = game.effects.filter(e => e.kind !== 'witch');
  for (const relative of game.seats.filter(other => other.link === seat.id)) {
    if (death.demonKill && works(game, relative, 'grandmother')) kill(game, relative.id, 'grandmother');
    if (works(game, relative, 'lleech')) kill(game, relative.id, 'host');
  }
  return death;
}

export function attack(game, actor, target, options = {}) {
  const demon = findSeat(game, actor);
  if (!works(game, demon, 'imp')) return ['El ataque quedó sin efecto por el estado registrado del Diablillo.'];
  let victim = findSeat(game, target);
  if (!victim?.alive && !victim?.feignsDeath) return ['El objetivo ya estaba muerto.'];
  if (guarded(game, victim)) return [`La protección de ${victim.name} impidió la muerte.`];
  const redirected = works(game, victim, 'mayor') && options.redirect && options.redirect !== victim.id;
  if (redirected) {
    victim = findSeat(game, options.redirect);
    if (!victim?.alive || guarded(game, victim)) return ['El ataque redirigido no causó una muerte.'];
  }
  const cause = actor === victim.id ? 'selfAttack' : 'attack';
  const successors = cause === 'selfAttack' ? successorOptions(game, actor) : [];
  if (successors.length && !successors.includes(options.successor)) {
    if (successors.length > 1) throw new Error('Elige quién hereda al Diablillo antes de registrar el ataque.');
    options = { ...options, successor: successors[0] };
  }
  const death = kill(game, victim.id, cause, options.successor, { source: actor });
  const last = game.events.at(-1);
  return [
    death ? `${victim.name} murió.` : `La protección de ${victim.name} impidió la muerte.`,
    ...(death && last.type === 'roleChange' ? [`${findSeat(game, last.player).name} recibió ${roleName(last.role)}.`] : []),
  ];
}

export const canSurviveExecution = game => rolesFor(game).some(role => [
  'sailor', 'devils_advocate', 'pacifist', 'tea_lady', 'fool', 'lleech', 'vizier', 'psychopath',
].includes(role)) || game.setup.modifiers?.includes('ventriloquist') || game.setup.freeCounts;

export function execute(game, player, survives = false, reason = 'vote') {
  const existing = executions(game).length;
  if (game.phase !== 'day' || (existing && reason !== 'butcher')) throw new Error('Ya se registró una ejecución en este día o la fase no es de día.');
  const seat = findSeat(game, player);
  if (!seat || isTraveller(seat) && reason !== 'scapegoat') throw new Error('Elige un residente de la mesa.');
  if (survives && !canSurviveExecution(game)) throw new Error('Ningún personaje de este guion puede sobrevivir a la ejecución.');
  const twin = activeRole(game, 'evil_twin');
  const paired = opposingTwin(game, twin);
  const goodTwin = seat.team === 'good' && paired && (paired === seat || twin === seat);
  const fear = game.effects.find(e => e.kind === 'fearmonger' && e.target === player && works(game, findSeat(game, e.source), 'fearmonger'));
  const nomination = game.events.findLast(e => e.type === 'nomination' && e.round === game.round && e.to === player);
  const record = event(game, 'execution', {
    player, survived: seat.alive ? false : null, reason, team: seat.team, role: seat.role,
    nominationId: ['vote', 'butcher'].includes(reason) ? nomination?.id : undefined,
  });
  if (goodTwin) game.verdict = { team: 'evil', reason: 'Se ejecutó al gemelo bueno' };
  if (fear && fear.source === nomination?.from) game.verdict = { team: opposing(seat.team), reason: 'El Agitador logró la ejecución de su objetivo' };
  if (works(game, seat, 'goblin') && seat.claimedRound === game.round) game.verdict = { team: seat.team, reason: 'Se ejecutó al Duende tras su declaración' };
  const death = survives ? null : kill(game, player, 'execution');
  if (death) {
    death.executionId = record.id;
    for (const other of game.seats.filter(s => s.role === 'cannibal' && s.alive)) {
      other.gained = seat.role;
      other.gainedUsed = false;
      other.abilityRound = game.round + 1;
      game.effects = game.effects.filter(e => e.kind !== 'cannibal' || e.target !== other.id);
      if (seat.team === 'evil') mark(game, other.id, 'cannibal', other.id, { permanent: true });
    }
  } else if (seat.alive) record.survived = true;
  return record;
}

function endHint(game, team, reason) {
  const heretic = game.seats.find(seat => hasAbility(seat, 'heretic') && !impaired(game, seat));
  if (heretic) {
    team = opposing(team);
    reason += ' · resultado invertido por Hereje';
  }
  const key = `${team}/${reason}/${game.phase}/${game.round}/${playersAlive(game).map(seat => seat.id).join(',')}`;
  return game.dismissedWin === key ? null : { key, team, reason };
}

export function apparentWin(game, endOfDay = false) {
  if (game.status !== 'active') return null;
  const alive = residentsAlive(game);
  const demons = alive.filter(isDemon);
  const twin = activeRole(game, 'evil_twin');
  const bothTwins = opposingTwin(game, twin)?.alive;
  const dusk = game.phase === 'day' && endOfDay;
  const executed = executions(game);
  if (game.verdict) return endHint(game, game.verdict.team, game.verdict.reason);
  if (game.finalDay) {
    if (game.round === game.finalDay && game.phase === 'day' && (executed.length || endOfDay)) {
      return endHint(game, executed.length ? opposing(executed[0].team) : 'good', 'Último día de la Mente maestra');
    }
    return null;
  }
  if (activeRole(game, 'leviathan') && (game.events.filter(e => e.type === 'execution' && e.team === 'good').length > 1 ||
      dusk && game.round >= 5 && !(game.round === 5 && activeRole(game, 'mayor') && !executed.length))) {
    return endHint(game, 'evil', 'Se alcanzó el límite de Leviatán');
  }
  const hadDemon = game.seats.some(isDemon) || game.setup.bag.some(role => ROLES[role]?.type === 'demon');
  if (!demons.length && !bothTwins && alive.every(seat => seat.role) && hadDemon &&
      game.arbitraryRound !== game.round) {
    return endHint(game, 'good', 'No queda ningún demonio vivo');
  }
  const saint = game.events.findLast(entry => entry.type === 'death' && entry.cause === 'execution' &&
    entry.round === game.round && (entry.role === 'saint' || entry.gained === 'saint') && entry.impairedAtDeath === false);
  if (saint?.teamAtDeath) return endHint(game, opposing(saint.teamAtDeath), 'El Santo murió en una ejecución con su habilidad activa');
  if ((demons.length || bothTwins) && alive.length <= 2) return endHint(game, 'evil', 'Quedan dos residentes vivos o menos');
  if (dusk && !executed.length) {
    if (activeRole(game, 'vortox')) return endHint(game, 'evil', 'Terminó el día sin ejecución con Vortox activo');
    const mayor = activeRole(game, 'mayor');
    if (mayor?.team && !bothTwins && (alive.length === 3 || activeRole(game, 'leviathan') && game.round === 5)) {
      return endHint(game, mayor.team, 'Día sin ejecución con la condición del Alcalde');
    }
  }
  return null;
}
