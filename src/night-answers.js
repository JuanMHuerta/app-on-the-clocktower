import { anyRegistered, registration } from './ballots.js';
import { roleName, ROLES, rolesFor } from './content.js';
import { findSeat, hasAbility, impaired, isDemon, lastDay, registeredTeams, registersAs, scenes, unique } from './state.js';
import { nightSteps } from './night-order.js';
import { activeMagician, hiddenTeam, isMinion, pickedGoon, truthMode } from './abilities.js';
import { previousAction } from './night-tasks.js';

export const numberRange = n => Array.from({ length: n + 1 }, (_, i) => i);
const choiceLabels = { yes: 'Sí', no: 'No', good: 'Bien', evil: 'Mal', draw: 'Empate', cw: 'Sentido horario', ccw: 'Sentido antihorario' };
export const clueLabel = value => choiceLabels[value] ?? ROLES[value]?.name ?? String(value ?? '');

// Wake-ups for team introductions, a change of role, a choice made *by*
// someone else, or a passive trigger are not uses of the player's own ability.
const passive = ['minions', 'demon_info', 'custom', 'notify', 'new_imp', 'scarlet_woman', 'tinker', 'sweetheart', 'barber',
  'sage_notice', 'king_notice', 'gossip', 'marionette', 'moonchild', 'princess', 'damsel', 'plague_doctor', 'poppy_grower',
  'snitch', 'barista', 'farmer', 'xaan', 'banshee', 'leviathan', 'vizier', 'riot', 'legion', 'setup_link', 'pukka_delay'];
export function wakesByAbility(game, seat) {
  if (seat.chosenRound === game.round && hasAbility(seat, 'goon') &&
      scenes(game).some(e => e.type === 'alignment' && e.player === seat.id)) return true;
  const steps = nightSteps(game).filter(s => s.actor === seat.id);
  return steps.some(s => {
    if (passive.includes(s.kind) || (s.kind === 'king' && seat.abilityRound === game.round)) return false;
    if (s.kind === 'mathematician' && !game.nightActions[s.id]) return true;
    return game.nightActions[s.id]?.status === 'recorded';
  });
}

export function clockDistance(game) {
  const { seats } = game;
  const distances = seats.flatMap((d, i) => !isDemon(d) ? [] : seats.flatMap((m, j) =>
    m !== d && isMinion(m) ? [Math.min(Math.abs(j - i), seats.length - Math.abs(j - i))] : []));
  return distances.length ? Math.min(...distances) : null;
}

function direction(game, actor) {
  const { seats } = game;
  const center = seats.indexOf(actor);
  for (let i = 1; i <= seats.length / 2; i++) {
    const answer = [];
    if (seats[(center + i) % seats.length].team === 'evil') answer.push('cw');
    if (seats[(center - i + seats.length) % seats.length].team === 'evil') answer.push('ccw');
    if (answer.length) return answer;
  }
  return [];
}

export function nightAnswer(game, task) {
  const { kind, actor, chosen, day } = task;
  if (chosen.length !== task.count) return null;
  const mode = truthMode(game, actor, kind, task.player ? chosen.map(p => p.id) : []);
  const yesNo = ['yes', 'no'];
  const count = numberRange(game.seats.length);
  const yesterday = lastDay(game);
  const voted = yesterday.filter(e => e.type === 'nomination');
  const manual = yesterday.some(e => e.type === 'execution' && e.reason === 'manual');
  const alive = game.seats.filter(p => p.alive);
  const dead = game.seats.filter(p => !p.alive);
  const evilCount = list => list.filter(p => p.team === 'evil').length;
  function answer(label, options, actual, help) {
    const correct = Array.isArray(actual) ? actual : actual == null ? [] : [actual];
    const available = mode === 'any' || !correct.length ? options :
      options.filter(val => correct.includes(val) === (mode === 'true'));
    return { label, options: available, correct, help, mode };
  }
  switch (kind) {
    case 'grandmother':
      return answer('Personaje del nieto', rolesFor(game), registersAs(game, chosen[0]));
    case 'chambermaid': {
      const awake = chosen.filter(p => wakesByAbility(game, p));
      return answer('Despertares por habilidad propia', [0, 1, 2], awake.length,
        awake.length ? 'Despertaron por su habilidad · ' + awake.map(p => p.name).join(', ') : 'Sin despertares registrados por habilidad propia.');
    }
    case 'clockmaker': {
      const length = clockDistance(game);
      const uncertain = game.seats.some(p => ['spy', 'recluse', 'legion'].includes(p.role) && !impaired(game, p));
      return answer('Pasos al esbirro más cercano', numberRange(Math.floor(game.seats.length / 2)).slice(1),
        uncertain ? null : length, uncertain && 'Distancia sin registros alternativos · ' + (length ?? '—'));
    }
    case 'oracle': {
      const possible = dead.filter(p => registeredTeams(game, p).includes('evil')).length;
      const certain = dead.filter(p => !registeredTeams(game, p).includes('good')).length;
      return answer('Muertos malvados', count, numberRange(possible - certain).map(n => n + certain));
    }
    case 'town_crier': {
      const nominations = voted.map(e => 'minionNominated' in e ? e.minionNominated :
        registration(game, findSeat(game, e.from), 'minion'));
      if (manual) nominations.push(null);
      const registered = anyRegistered(nominations);
      const names = voted.map(e => findSeat(game, e.from)?.name).filter(Boolean);
      return answer('¿Nominó un esbirro?', yesNo, registered == null ? null : registered ? 'yes' : 'no',
        manual ? 'Ejecución manual. Confirma las nominaciones con la mesa.' : 'Nominaron · ' + (names.join(', ') || 'nadie'));
    }
    case 'flowergirl': {
      const note = lastDay(game).findLast(e => e.type === 'ability' && e.kind === 'flowergirl');
      const registered = anyRegistered(voted.filter(e => !e.triggered && !e.pardoned).map(e => {
        if ('demonVoted' in e) return e.demonVoted;
        const known = e.voterIds ?? e.ghostVoters ?? [];
        const ghost = anyRegistered(known.map(id => registration(game, findSeat(game, id), 'demon')));
        if (!e.voterIds && e.votes !== 0 && !ghost) return null;
        return ghost;
      }));
      const counted = note ? note.correct : manual && !registered ? null : registered;
      const result = counted == null ? null : counted ? 'yes' : 'no';
      return answer('¿Votó un demonio?', yesNo, result,
        result == null ? 'Revisa los votos y los registros alternativos antes de responder.' : null);
    }
    case 'mathematician': {
      const affected = unique([...lastDay(game), ...scenes(game)].flatMap(e => e.input?.abnormal || e.abnormal ? [e.step?.actor || e.player] : []).filter(Boolean));
      return answer('Personas con fallos por otra habilidad', count, null,
        `${affected.length} marcadas desde el amanecer. Revisa los fallos de habilidades pasivas y las respuestas antes de decidir.`);
    }
    case 'juggler':
      return answer('Aciertos del primer día', numberRange(day?.guesses?.length ?? 5), day?.count,
        day?.guesses?.map(g => findSeat(game, g.target)?.name + ' · ' + roleName(g.role)).join(' / ') || 'No hay apuestas anotadas.');
    case 'seamstress': {
      const [a, b] = chosen;
      return answer('¿Comparten alineación?', yesNo, unique(registeredTeams(game, a).flatMap(first =>
        registeredTeams(game, b).map(second => first === second ? 'yes' : 'no'))));
    }
    case 'shugenja': return answer('Dirección del malvado más cercano', ['cw', 'ccw'], direction(game, actor));
    case 'village_idiot': return answer('Alineación', ['good', 'evil'], registeredTeams(game, chosen[0]));
    case 'general': return answer('Quién va ganando', ['good', 'draw', 'evil'], null);
    case 'choirboy': return answer('Demonio', game.seats.map(p => p.id), alive.filter(isDemon).map(p => p.id));
    case 'harpy': return null;
    case 'duchess': return answer('Malvados de la visita', [0, 1, 2, 3], evilCount(chosen), 'Da esta cifra a dos visitantes y otra distinta al tercero.');
    default: return null;
  }
}

export function clueWarnings(game, step, task, input) {
  const { actor, chosen, kind, first } = task;
  const [target] = chosen;
  const mode = truthMode(game, actor, kind, task.player ? chosen.map(p => p.id) : []);
  const warnings = [];
  if (kind === 'widow' && hiddenTeam(game)) warnings.push('La Cultivadora impide mostrar el grimorio.');
  if (kind === 'marionette' && (activeMagician(game) || hiddenTeam(game))) warnings.push('No reveles la identidad de la Marioneta.');
  const goon = task.player && pickedGoon(game, task.picker, chosen.map(p => p.id));
  if (goon) warnings.push('El Matón embriagará a quien lo elija y adoptará su alineación.');
  if (actor && impaired(game, actor) && !['notify', 'marionette', 'setup_link'].includes(kind)) {
    warnings.push('Habilidad afectada. Revisa los recordatorios antes de mostrar la información.');
  }
  if (mode === 'false') warnings.push('Vortox activo. La información aldeana debe ser falsa.');
  if (target && mode !== 'any') {
    const truth = mode === 'true';
    const good = target.team === 'good';
    if (kind === 'grandmother' && !good && truth) warnings.push('Elige un nieto de alineación buena.');
    if (kind === 'evil_twin' && target.team === actor.team) warnings.push('Elige una persona de la alineación opuesta.');
    if (kind === 'sage' && chosen.length === 2 && chosen.some(isDemon) !== truth) warnings.push('Revisa si debes incluir al demonio.');
    if (kind === 'steward' && good !== truth || kind === 'bounty_hunter' && good === truth) warnings.push('Revisa la alineación de la persona señalada.');
    if (kind === 'noble' && chosen.length === 3 && (chosen.filter(p => p.team === 'evil').length === 1) !== truth) warnings.push('Revisa cuántos malvados señalas.');
    if (kind === 'knight' && chosen.length === 2 && chosen.some(isDemon) === truth) warnings.push('Revisa si debes incluir al demonio.');
    if (kind === 'balloonist' && actor.previous === ROLES[target.role]?.type && truth) warnings.push('Ya señalaste ese tipo la noche anterior.');
    if (kind === 'pit_hag' && game.seats.some(p => p.role === input.role)) warnings.push('El personaje ya está en juego. No habrá cambio.');
    if (kind === 'dreamer' && input.role && input.secondRole &&
        registersAs(game, target).some(id => [input.role, input.secondRole].includes(id)) !== truth) {
      warnings.push(truth ? 'Uno de los personajes debe coincidir con el objetivo.' : 'Ninguno de los dos debe coincidir con el objetivo.');
    }
  }
  if (kind === 'king' && !first && input.role && game.seats.some(p => p.alive && p.role === input.role) === (mode === 'false'))
    warnings.push('Revisa si el personaje está vivo.');
  if (kind === 'pixie' && input.role && game.seats.some(p => p.role === input.role) === (mode === 'false'))
    warnings.push('Revisa si el personaje está en juego.');
  if (kind === 'shabaloth' && previousAction(game, step)?.input.targets?.length) warnings.push('Resuelve la posible resurrección antes del ataque.');
  if (kind === 'po' && actor.charged) warnings.push('Po tiene una carga. Le corresponden tres elecciones.');
  if (game.arbitraryRound === game.round && ROLES[kind]?.type === 'demon') warnings.push('La Bruja del pozo creó un demonio. Decide las muertes en el paso especial.');
  return warnings;
}
