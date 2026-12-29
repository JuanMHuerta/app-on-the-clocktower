import { ROLES, roleName, TEAMS } from './content.js';
import { activeRole, canTurnEvil, changeRole, effectsOn, event, findSeat, hasAbility, impaired, isDemon, mark, setTeam, works } from './state.js';
import { deathFor } from './night-order.js';

export const isMinion = seat => ROLES[seat?.role]?.type === 'minion';
export const isTown = seat => ROLES[seat?.role]?.type === 'townsfolk';
export const isOutsider = seat => ROLES[seat?.role]?.type === 'outsider';
export const healthyAtDeath = (game, actor) => {
  const death = game.events.findLast(e => e.type === 'death' && e.player === actor.id);
  return !!death && !death.impairedAtDeath;
};

export function spend(seat, kind) {
  seat[seat.gained === kind || seat.extraAbility === kind ? 'gainedUsed' : 'used'] = true;
}

export function notify(game, actor, title, lines) {
  actor.notice = {
    round: game.phase === 'day' ? game.round + 1 : game.round, kind: 'notify',
    title: title || 'Cambio de personaje',
    lines: lines || [roleName(actor.believed), TEAMS[actor.team]].filter(Boolean),
  };
  // A second change in one night needs a fresh notification. Earlier notices
  // are still preserved by the events and the undo log.
  delete game.nightActions['notify/' + actor.id];
}

export function assignRole(game, seat, role, source, team = seat.team) {
  changeRole(game, seat, role, source?.id, team);
  notify(game, seat);
}

export function align(game, seat, team, source, silent = false) {
  if (seat.team === team || team === 'evil' && !canTurnEvil(game, seat)) return;
  setTeam(game, seat, team);
  event(game, 'alignment', { player: seat.id, team, source: source?.id });
  if (!silent) notify(game, seat, 'Tu alineación', [TEAMS[team]]);
}

export function swapCharacters(game, a, b, source, swapTeam = false) {
  if (!a || !b || a === b) return;
  const previous = { ...a };
  const otherToken = b.believed;
  assignRole(game, a, b.role, source, swapTeam ? b.team : a.team);
  assignRole(game, b, previous.role, source, swapTeam ? previous.team : b.team);
  a.believed = otherToken;
  b.believed = previous.believed;
  notify(game, a);
  notify(game, b);
  if (previous.carriesMonster || b.carriesMonster) {
    a.carriesMonster = !!b.carriesMonster;
    b.carriesMonster = !!previous.carriesMonster;
  }
}

// The Goon acts on choices by a player, including an already impaired one.
// The Storyteller pointing at a player for a clue does not trigger this.
export function pickedGoon(game, actor, ids) {
  if (!actor) return null;
  return ids.map(id => findSeat(game, id)).find(p =>
    p && p !== actor && p.chosenRound !== game.round && works(game, p, 'goon'));
}

export function selectGoon(game, actor, ids) {
  const goon = pickedGoon(game, actor, ids);
  if (!goon) return null;
  goon.chosenRound = game.round;
  mark(game, goon.id, 'goon', actor.id, { independent: true });
  const blocked = actor.team === 'evil' && !canTurnEvil(game, goon);
  align(game, goon, actor.team, actor);
  const alignment = blocked ? `${goon.name} conserva su alineación por el Espíritu de marfil.` : `${goon.name} pertenece al ${TEAMS[goon.team]}.`;
  return `${alignment} ${actor.name} queda bajo los efectos del Matón hasta el anochecer.`;
}

export function truthMode(game, seat, kind, selected = []) {
  if (!seat) return 'any';
  if (effectsOn(game, seat.id, 'sober').length) return 'true';
  if (isTown(seat) && activeRole(game, 'vortox')) return 'false';
  const death = ['ravenkeeper', 'sage'].includes(kind) && deathFor(game, seat.id);
  if (!hasAbility(seat, kind) || (death ? death.impairedAtDeath : impaired(game, seat)) ||
      pickedGoon(game, seat, selected)) return 'any';
  return 'true';
}

export const hiddenTeam = game => !!activeRole(game, 'poppy_grower');
export const activeMagician = game => !activeRole(game, 'vizier') && activeRole(game, 'magician');

export function evilInfo(game) {
  const magician = activeMagician(game);
  const minions = game.seats.filter(p => isMinion(p) && p.role !== 'marionette');
  const demons = game.seats.filter(isDemon);
  const display = group => hiddenTeam(game) ? [] : game.seats.filter(p => group.includes(p) || p === magician);
  return { demons, minions, shownMinions: display(minions), shownDemons: display(demons) };
}
