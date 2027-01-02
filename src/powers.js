import { ROLES, roleName, rolesFor, TEAMS } from './content.js';
import {
  align, assignRole, healthyAtDeath, isMinion, isTown, notify, selectGoon, spend, swapCharacters,
} from './abilities.js';
import { attackKinds, resolveDemon } from './demons.js';
import { kill } from './mortality.js';
import { onceAtNight, onceUsed } from './night-order.js';
import { nightTask } from './night-tasks.js';
import {
  findSeat, hasAbility, impaired, isDemon, lastDay, mark,
  registersAs, revive, unique, works,
} from './state.js';

export function replacementOptions(game, task, input) {
  const group = task.group;
  const type = input.groupType === 'demon' ? 'demon' : 'minion';
  const sources = game.seats.filter(p => group === 'hatter' ? isDemon(p) || isMinion(p) : ROLES[p.role]?.type === type);
  const eligible = game.seats.filter(p => !isDemon(p) && ROLES[p.role]?.team);
  const amount = game.seats.filter(isMinion).length;
  const rows = group === 'minions' ? Array.from({ length: amount }, (_, i) => ({ key: String(i), type: 'minion' })) :
    sources.map(p => ({ key: p.id, seat: p, type: ROLES[p.role].type }));
  return { rows, eligible };
}

export function taskProblem(game, task, input) {
  if (input.pass) return task.optional ? null : 'Esta acción no es opcional.';
  if (input.charge) return task.charge ? null : 'No se puede cargar ahora.';
  const selected = input.targets ?? [];
  if (!Array.isArray(selected) || unique(selected).length !== selected.length || selected.length > task.count ||
      !task.variable && selected.length !== task.count || selected.some(id => !task.seats.some(p => p.id === id))) {
    return 'Completa la elección de personas.';
  }
  for (const field of task.fields) {
    const value = input[field.key];
    if (field.optional && !value) continue;
    if (field.type === 'text' ? !value?.trim() : !field.options.includes(value)) return 'Completa «' + field.label + '».';
  }
  if (task.bluffs) {
    const sets = task.snitchRecipients
      ? task.snitchRecipients.map(seat => input.bluffsBySeat?.[seat.id])
      : [input.bluffs ?? []];
    if (sets.some(value => !Array.isArray(value) || value.length !== Math.min(3, task.bluffs.length) ||
        value.length !== unique(value).length || value.some(id => !task.bluffs.includes(id)))) {
      return 'Completa las coartadas.';
    }
  }
  if (task.lifeChoices && selected.some(id => !['live', 'die'].includes(input.life?.[id]))) return 'Registra las tres decisiones.';
  if (task.group) {
    const { rows, eligible } = replacementOptions(game, task, input);
    const roles = [], targets = [];
    for (const row of rows) {
      const id = row.seat?.id ?? input.mapping?.[row.key]?.target;
      const role = input.mapping?.[row.key]?.role ?? row.seat?.role;
      if ((!row.seat && !eligible.some(p => p.id === id)) || !rolesFor(game).includes(role) ||
          ROLES[role].type !== row.type) return 'Elige las nuevas identidades.';
      if (targets.includes(id) || roles.includes(role) && role !== 'legion') return 'Revisa las personas o personajes repetidos.';
      targets.push(id);
      roles.push(role);
    }
    if (!rows.length) return 'No hay personajes de este tipo en la mesa.';
  }
  return null;
}

function changeGroup(game, task, input) {
  const { rows } = replacementOptions(game, task, input);
  const chosen = rows.map(row => ({
    target: row.seat ?? findSeat(game, input.mapping[row.key].target),
    role: input.mapping?.[row.key]?.role ?? row.seat?.role,
  }));
  if (task.group === 'minions') {
    // The bag reserved as many Minion seats as needed. Give the good roles
    // displaced by the Demon to the original placeholders, preserving counts.
    const remaining = game.seats.filter(p => isMinion(p) && !chosen.some(c => c.target === p));
    const replaced = chosen.filter(c => !isMinion(c.target));
    remaining.forEach((seat, i) => assignRole(game, seat, replaced[i].target.role, task.actor, 'good'));
  }
  for (const { target, role } of chosen) {
    if (target.role !== role) assignRole(game, target, role, task.actor, task.group === 'minions' ? 'evil' : target.team);
  }
}

function grant(game, holder, role, extra = false) {
  holder[extra ? 'extraAbility' : 'gained'] = role;
  holder.gainedRound = game.round;
  holder.gainedUsed = false;
}

function canApply(game, task) {
  const { kind, actor } = task;
  if (kind === 'setup_link' || kind === 'ogre') return true;
  if (kind === 'moonchild') return hasAbility(actor, kind) && !impaired(game, actor);
  if (['barber', 'sweetheart', 'farmer', 'banshee', 'plague_doctor', 'hatter', 'sage'].includes(kind)) {
    return hasAbility(actor, kind) && healthyAtDeath(game, actor);
  }
  return !actor || works(game, actor, kind);
}

const noAction = ['notify', 'marionette', 'poppy_grower', 'lunatic_attack', 'lunatic', 'pukka_delay', 'shabaloth_return'];

function resolveEffect(game, task, input, changes) {
  const { kind, actor, chosen, first, day } = task;
  const [target, second] = chosen;
  const source = actor?.id;
  const { role, secondary } = input;
  const activeBefore = canApply(game, task);
  if (kind === 'notify') return;
  if (onceAtNight.includes(kind)) {
    if (onceUsed(actor, kind) && !game.effects.some(e => e.target === source && e.kind === 'double')) throw new Error('Esta habilidad ya se usó.');
    spend(actor, kind);
  }
  if (task.group) {
    if (activeBefore) changeGroup(game, task, input);
    return;
  }
  if (attackKinds.includes(kind)) {
    resolveDemon(game, task, input, changes);
    return;
  }
  const playerChoices = kind === 'courtier' ? game.seats.filter(p => p.role === role).map(p => p.id) :
    task.player ? input.targets ?? [] : [];
  const reaction = selectGoon(game, task.picker, playerChoices);
  if (reaction) changes.push(reaction);
  if (kind === 'lunatic' || kind === 'lunatic_attack') {
    if (!first || kind === 'lunatic_attack') {
      actor.charged = !!input.charge;
      actor.previous = input.targets ?? [];
    }
    return;
  }
  if (!canApply(game, task) && !(kind === 'assassin' && activeBefore && reaction)) {
    if (!noAction.includes(kind)) changes.push('Sin efecto por el estado de la habilidad.');
    return;
  }
  const reminder = (id, type = kind, options) => mark(game, source, type, id, options);
  const permanent = { permanent: true };
  const victim = (id, cause = kind) => kill(game, id, cause, null, { source });
  switch (kind) {
    case 'setup_link':
      actor.link = target.id;
      if (actor.role === 'bounty_hunter') align(game, target, 'evil', actor);
      if (actor.role === 'puzzlemaster') reminder(target.id, actor.role, { ...permanent, independent: true });
      break;
    case 'grandmother':
    case 'evil_twin':
      actor.link = target.id;
      changes.push('Vínculo con ' + target.name + '.');
      break;
    case 'sailor':
    case 'innkeeper':
      if (kind === 'innkeeper') chosen.forEach(p => reminder(p.id, 'innkeeper_guard', { ability: kind, untilDawn: true }));
      reminder(secondary);
      changes.push(findSeat(game, secondary).name + ' recibe ebriedad hasta el anochecer.');
      break;
    case 'courtier':
      for (const p of game.seats.filter(p => p.role === role)) reminder(p.id, kind, { through: game.round + 2 });
      break;
    case 'gambler':
      if (!registersAs(game, target).includes(role)) victim(source);
      break;
    case 'exorcist':
      if (isDemon(target)) {
        reminder(target.id, kind, { untilDawn: true });
        notify(game, target, 'Te exorcizó', [actor.name]);
      }
      break;
    case 'devils_advocate':
    case 'witch':
    case 'fearmonger':
    case 'bureaucrat':
    case 'thief':
      reminder(target.id);
      if (kind === 'fearmonger') {
        if (actor.previous !== target.id) changes.push('Anuncia a la mesa que el Agitador ha elegido a alguien.');
        actor.previous = target.id;
      }
      break;
    case 'professor':
      if (registersAs(game, target).some(id => ROLES[id].type === 'townsfolk')) revive(game, target, source);
      break;
    case 'gossip': if (day?.correct) victim(target.id); break;
    case 'godfather': if (!first) victim(target.id); break;
    case 'tinker': victim(source); break;
    case 'moonchild': if (day?.correct) victim(day.targets[0]); break;
    case 'assassin': victim(target.id); break;
    case 'snake_charmer':
      if (target !== actor && isDemon(target)) {
        swapCharacters(game, actor, target, actor, true);
        reminder(target.id, 'snake_charmer', { ...permanent, independent: true });
      }
      break;
    case 'philosopher':
    case 'apprentice':
    case 'alchemist':
      grant(game, actor, role);
      changes.push('Habilidad adquirida · ' + roleName(role));
      break;
    case 'sweetheart':
      reminder(target.id, kind, { ...permanent, independent: true });
      break;
    case 'barber':
      if (reaction) break;
      swapCharacters(game, target, second, actor);
      for (const p of chosen.filter(isDemon)) p.noAttackRound = game.round;
      break;
    case 'cerenovus':
      reminder(target.id, kind, { role });
      break;
    case 'pit_hag':
      if (game.seats.some(p => p.role === role)) {
        changes.push('Ese personaje ya está en juego.');
        break;
      }
      assignRole(game, target, role, actor);
      if (isDemon(target)) {
        game.arbitraryRound = game.round;
        target.noAttackRound = game.round;
        changes.push('Se creó un demonio. Decide las muertes en el paso especial.');
      }
      break;
    case 'arbitrary': chosen.forEach(p => victim(p.id, 'pit_hag')); break;
    default: resolveExtra(game, task, input, changes);
  }
}

function resolveExtra(game, task, input, changes) {
  const { kind, actor, chosen, first } = task;
  const [target, second] = chosen;
  const source = actor?.id;
  const { role, secondary } = input;
  const permanent = { permanent: true };
  const victim = id => kill(game, id, kind, null, { source });
  switch (kind) {
    case 'pixie': actor.secret = roleName(role); actor.related = game.seats.find(p => p.role === role)?.id; break;
    case 'bounty_hunter': actor.related = target.id; break;
    case 'balloonist': actor.previous = ROLES[target.role]?.type; break;
    case 'cult_leader': align(game, actor, target.team, actor); break;
    case 'preacher':
      if (isMinion(target)) {
        mark(game, source, kind, target.id, permanent);
        notify(game, target, 'Predicador', ['Tu habilidad queda anulada.']);
      }
      break;
    case 'acrobat':
      if (impaired(game, target)) victim(source);
      else mark(game, source, kind, target.id, { untilDawn: true });
      break;
    case 'lycanthrope':
      if (target.team === 'good' && target.id !== actor.link && victim(target.id)) game.blockKills = game.round;
      break;
    case 'nightwatchman': notify(game, target, 'Sereno', [actor.name]); break;
    case 'huntsman': if (target.role === 'damsel') assignRole(game, target, role, actor); break;
    case 'princess':
      if (lastDay(game).some(e => e.type === 'nomination' && e.from === source &&
          lastDay(game).some(record => record.type === 'execution' && record.player === e.to))) game.blockKills = game.round;
      break;
    case 'farmer': assignRole(game, target, 'farmer', actor); break;
    case 'banshee': actor.banshee = true; changes.push('Anuncia la muerte de la Banshee.'); break;
    case 'ogre': align(game, actor, target.team, actor, true); actor.link = target.id; break;
    case 'plague_doctor': game.storytellerAbility = role; changes.push('El narrador recibe ' + roleName(role) + '.'); break;
    case 'mezepheles':
      if (first) actor.secret = input.message;
      else { align(game, target, 'evil', actor); actor.used = true; }
      break;
    case 'amnesiac': if (first) actor.secret = input.message; break;
    case 'harpy': mark(game, source, kind, target.id, { other: second.id, label: 'Arpía · acusa a ' + second.name }); break;
    case 'widow':
      mark(game, source, kind, target.id, permanent);
      notify(game, findSeat(game, secondary), 'Hay una Viuda en juego', []);
      break;
    case 'xaan': game.seats.filter(isTown).forEach(p => mark(game, source, kind, p.id)); break;
    case 'summoner': if (!first) assignRole(game, target, role, actor, 'evil'); break;
    case 'organ_grinder': mark(game, source, kind, source, { independent: true }); break;
    case 'boffin':
      for (const demon of game.seats.filter(isDemon)) {
        grant(game, demon, role, true);
        notify(game, demon, 'Habilidad adicional', [roleName(role)]);
      }
      break;
    case 'riot':
      for (const p of game.seats.filter(p => p.alive && isMinion(p))) assignRole(game, p, kind, actor);
      break;
    case 'barista':
      mark(game, source, input.option, target.id, { independent: true,
        spent: [target.role, target.gained, target.extraAbility].filter(s => s && onceUsed(target, s)),
      });
      notify(game, target, 'Barista', [input.option === 'sober' ? 'Sobriedad, salud e información verdadera' : 'Puedes usar dos veces tu habilidad']);
      break;
    case 'harlot':
      if (input.option === 'die') { victim(target.id); victim(source); }
      break;
    case 'bone_collector':
      mark(game, source, kind, target.id);
      target.abilityRound = game.round;
      target.used = target.gainedUsed = false;
      break;
    case 'cacklejack': assignRole(game, target, role, actor); break;
    case 'storm_catcher': game.stormSafe = role; break;
  }
}

export function resolvePower(game, step, input) {
  const task = nightTask(game, step, input);
  const problem = taskProblem(game, task, input);
  if (problem) throw new Error(problem);
  if (input.pass) return ['Sin usar la habilidad.'];
  const start = game.events.length;
  const changes = [];
  resolveEffect(game, task, input, changes);
  for (const entry of game.events.slice(start)) {
    const seat = findSeat(game, entry.player);
    if (!seat) continue;
    if (entry.type === 'death') changes.push(seat.name + (entry.simulated ? ' aparenta morir.' : ' murió.'));
    if (entry.type === 'survival') changes.push(seat.name + ' sobrevivió · ' + (ROLES[entry.savedBy]?.name ?? entry.savedBy));
    if (entry.type === 'roleChange') changes.push(seat.name + ' recibió ' + roleName(entry.role) + '.');
    if (entry.type === 'revival') changes.push(seat.name + ' volvió a la vida.');
    if (entry.type === 'alignment') changes.push(seat.name + ' ahora pertenece al ' + TEAMS[entry.team] + '.');
  }
  return changes;
}

export function checkAcrobats(game) {
  for (const effect of game.effects.filter(e => e.kind === 'acrobat')) {
    if (impaired(game, findSeat(game, effect.target)) && works(game, findSeat(game, effect.source), 'acrobat')) {
      kill(game, effect.source, 'acrobat');
    }
  }
}
