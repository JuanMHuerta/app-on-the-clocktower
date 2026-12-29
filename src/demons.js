import { assignRole, isMinion, isOutsider, selectGoon } from './abilities.js';
import { kill, protection } from './mortality.js';
import { canTurnEvil, findSeat, guarded, mark, revive, works } from './state.js';

export const attackKinds = ['zombuul', 'pukka', 'pukka_delay', 'po', 'shabaloth', 'shabaloth_return',
  'no_dashii', 'vortox', 'vigormortis', 'fang_gu', 'kazali', 'lord_of_typhon', 'lleech', 'ojo',
  'legion', 'al_hadikhia', 'yaggababble', 'lil_monsta'];

function delayPoison(game, actor, target) {
  const last = actor.previous;
  if (target && !guarded(game, target)) {
    mark(game, actor.id, 'pukka', target.id, { permanent: true });
    actor.previous = target.id;
  } else actor.previous = null;
  if (!last) return;
  // When a player is chosen twice in a row, the second poison remains even
  // after resolving the first. Capture poisoning on the death record first.
  if (works(game, actor, 'pukka')) kill(game, last, 'pukka', null, { source: actor.id });
  if (last !== actor.previous) game.effects = game.effects.filter(e =>
    !(e.source === actor.id && e.kind === 'pukka' && e.target === last));
}

function hit(game, actor, target, input) {
  const kind = actor.role;
  const victim = works(game, target, 'mayor') && !guarded(game, target) && input.redirect ?
    findSeat(game, input.redirect) : target;
  if (!victim) return;
  if (kind === 'fang_gu' && !game.fangJumped && victim.alive && isOutsider(victim) && canTurnEvil(game, victim) &&
      !protection(game, victim, 'attack') && !protection(game, actor, 'fang_gu')) {
    const death = kill(game, actor.id, 'fang_gu', null, { noSuccession: true, source: actor.id });
    if (death) {
      game.fangJumped = true;
      assignRole(game, victim, kind, actor, 'evil');
      victim.noAttackRound = game.round;
      return;
    }
  }
  const retain = kind === 'vigormortis' && isMinion(victim);
  const death = kill(game, victim.id, 'attack', null, { retain, source: actor.id });
  if (retain && death) {
    mark(game, actor.id, 'retained', victim.id, { permanent: true });
    if (input.secondary) mark(game, actor.id, 'vigormortis', input.secondary, { permanent: true, minion: victim.id });
  }
}

export function resolveDemon(game, task, input, changes) {
  const { actor, kind, first, chosen } = task;
  const [target] = chosen;
  const blocked = game.blockKills === game.round || game.arbitraryRound === game.round;
  if (kind === 'lil_monsta') {
    for (const p of game.seats) p.carriesMonster = p === target;
    if (input.secondary && !blocked) kill(game, input.secondary, 'attack', null, { source: target.id });
    return;
  }
  if (kind === 'po') {
    actor.charged = !!input.charge;
    if (actor.charged) { changes.push('Po elegirá tres víctimas en su próxima acción.'); return; }
  }
  if (['shabaloth', 'shabaloth_return'].includes(kind) && input.revive && works(game, actor, 'shabaloth')) {
    revive(game, findSeat(game, input.revive), actor.id);
  }
  if (kind === 'shabaloth_return') return;
  if (kind === 'pukka_delay') {
    if (works(game, actor, 'pukka')) delayPoison(game, actor);
    return;
  }
  if (kind === 'yaggababble' && first) {
    actor.secret = input.message;
    return;
  }
  if (kind === 'ojo') {
    const victims = game.seats.filter(seat => seat.role === input.role);
    if (input.secondary && !victims.length) victims.push(findSeat(game, input.secondary));
    if (works(game, actor, kind) && !blocked) victims.forEach(p => hit(game, actor, p, input));
    return;
  }
  if (kind === 'al_hadikhia') {
    const reaction = selectGoon(game, actor, input.targets);
    if (reaction) changes.push(reaction);
    if (!works(game, actor, kind) || blocked) return;
    for (const p of chosen) {
      if (input.life[p.id] === 'live') revive(game, p, actor.id);
      else hit(game, actor, p, input);
    }
    if (chosen.every(p => p.alive)) chosen.forEach(p => hit(game, actor, p, input));
    return;
  }
  for (const victim of chosen) {
    // Resolve multi-target attacks in order. Choosing the Goon second can't
    // undo the first kill. A dead Demon cannot continue to attack.
    const reaction = task.player && selectGoon(game, actor, [victim.id]);
    if (reaction) changes.push(reaction);
    if (!works(game, actor, kind)) break;
    if (kind === 'lleech' && first) {
      actor.link = victim.id;
      mark(game, actor.id, kind, victim.id, { permanent: true });
    } else if (kind === 'pukka') delayPoison(game, actor, victim);
    else if (!blocked) hit(game, actor, victim, input);
  }
  if (blocked) changes.push('La acción se anotó sin causar muertes directas.');
}
