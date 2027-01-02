import { roleName, TEAMS, ROLES } from './content.js';
import { effectLabels, findSeat, isDemon, works } from './state.js';
import { activeMagician, evilInfo, hiddenTeam, isOutsider } from './abilities.js';
import { clueLabel } from './night-answers.js';

export const answerText = (game, answer) => findSeat(game, answer)?.name ?? clueLabel(answer);

export function spyCard(game) {
  if (hiddenTeam(game)) return null;
  const magician = activeMagician(game);
  return {
    title: 'Grimorio',
    spy: game.seats.map(seat => magician && (seat === magician || isDemon(seat)) ?
      { name: seat.name, alive: seat.alive, role: null, effects: 'Ficha oculta' } : ({
      name: seat.name, role: seat.role, alive: seat.alive,
      effects: [TEAMS[seat.team], seat.believed !== seat.role && 'Cree ser ' + roleName(seat.believed),
        ...seat.reminders, ...effectLabels(game, seat)].filter(Boolean).join(' · '),
    })),
  };
}

// Whitelist the text for each audience. Never send whole game/seat objects
// to a reveal. An override takes precedence even for a lethal death trigger.
export function nightCards(game, task, input) {
  const { actor, chosen, kind, first } = task;
  const { role, secondRole, message, bluffs } = input;
  const [target] = chosen;
  const names = chosen.map(p => p.name);
  const cards = [];
  const add = (title, lines, label = title, roles) => {
    if (title && (!lines || lines.length)) cards.push({ label, payload: { title, lines, ...(roles && { roles }) } });
  };
  if (input.override?.trim()) {
    add(input.override.trim(), undefined, 'Mensaje manual');
    return cards;
  }
  if (input.answer != null) {
    add(answerText(game, input.answer), kind === 'grandmother' ? names : undefined, 'Respuesta', ROLES[input.answer] ? [input.answer] : undefined);
  }
  switch (kind) {
    case 'notify':
      add(actor.notice?.title, actor.notice?.lines?.length ? actor.notice.lines : undefined);
      break;
    case 'evil_twin':
      if (target) {
        add('Tu gemelo', [target.name, roleName(target.role)], 'Para ' + actor.name);
        add('Tu gemelo', [actor.name, roleName(kind)], 'Para ' + target.name);
      }
      break;
    case 'godfather':
      if (first && works(game, actor, kind)) {
        const roles = game.seats.filter(isOutsider).map(p => p.role);
        add('Forasteros', roles.length ? roles.map(roleName) : ['0'], 'Forasteros', roles);
      }
      break;
    case 'lunatic':
      if (first && names.length === task.count) add('Esbirros', names, 'Para el Lunático');
      if (first && !task.bluffs) add('Lunático', [actor.name], 'Para el demonio');
      break;
    case 'poppy_grower': {
      const team = evilInfo(game);
      add('Demonio', team.shownDemons.map(p => p.name), 'Para los esbirros');
      add('Esbirros', team.shownMinions.map(p => p.name), 'Para el demonio');
      break;
    }
    case 'dreamer':
      if (chosen.length && role && secondRole) add('Uno de estos personajes', [roleName(role), roleName(secondRole)], 'Uno de estos personajes', [role, secondRole]);
      break;
    case 'cerenovus':
      if (target && role && works(game, actor, kind)) add('Debes convencer de que eres', [roleName(role)], 'Para ' + target.name, [role]);
      break;
    case 'harpy':
      if (chosen.length === 2) add('Debes convencer de que pertenece al Mal', [chosen[1].name], 'Para ' + target.name);
      break;
    case 'bounty_hunter':
    case 'knight':
    case 'noble':
    case 'high_priestess':
    case 'balloonist':
    case 'sage':
    case 'steward':
      if (chosen.length === task.count) add(roleName(kind), names, 'Pista');
      break;
    case 'apprentice':
    case 'pixie':
    case 'alchemist':
    case 'boffin':
      if (role) add(roleName(role), undefined, 'Personaje', [role]);
      break;
    case 'widow': {
      const payload = works(game, actor, kind) && spyCard(game);
      if (payload) cards.push({ label: 'Grimorio', payload });
      break;
    }
    case 'marionette':
      if (!activeMagician(game) && !hiddenTeam(game)) add('Marioneta', [actor.name], 'Para el demonio');
      break;
    case 'damsel': add('Hay una Damisela en juego', undefined, 'Para los esbirros'); break;
    case 'king':
      if (first) add('Rey', [actor.name], 'Para el demonio');
      else if (role) add(roleName(role), undefined, 'Personaje', [role]);
      break;
    case 'mezepheles':
    case 'yaggababble':
      if (first && message?.trim()) add(message.trim(), undefined, 'Mensaje');
      break;
    case 'harlot':
      if (target && works(game, actor, kind)) {
        add('Te eligió ' + roleName(kind), ['¿Revelas tu personaje?'], 'Para ' + target.name);
        if (['allow', 'die'].includes(input.option)) add(roleName(target.role), undefined, 'Para ' + actor.name, [target.role]);
      }
      break;
    case 'lil_monsta': if (target) add('Tienes al Pequeño Monstruo', undefined, 'Para ' + target.name); break;
  }
  if (task.snitchRecipients) {
    for (const seat of task.snitchRecipients) {
      const roles = input.bluffsBySeat?.[seat.id];
      if (roles?.length && roles.length === Math.min(task.bluffs.length, 3)) {
        cards.push({ label: 'Mostrar coartadas a ' + seat.name, recipientId: seat.id, payload: {
          title: 'Coartadas', roles, lines: roles.map(roleName),
        } });
      }
    }
  } else if (bluffs?.length && bluffs.length === Math.min(task.bluffs?.length, 3)) {
    add('Coartadas', bluffs.map(roleName), 'Coartadas', bluffs);
  }
  if (actor && isDemon(actor)) {
    const choice = lunaticChoice(game);
    if (choice) add('Elección del Lunático', choice);
  }
  return cards;
}

export function lunaticChoice(game) {
  const choice = Object.values(game.nightActions).find(e => e.status === 'recorded' &&
    (e.step.kind === 'lunatic_attack' || e.step.kind === 'lunatic' && game.round > 1));
  if (!choice) return null;
  return choice.input.charge ? ['Nadie'] : (choice.input.targets ?? []).map(id => findSeat(game, id)?.name).filter(Boolean);
}
