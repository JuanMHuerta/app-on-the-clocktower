import { ROLES, roleName, rolesFor } from './content.js';
import { isMinion, spend } from './abilities.js';
import { atNight, onceUsed, startRound } from './night-order.js';
import { extraNomination } from './ballots.js';
import { execute, kill, opposing } from './mortality.js';
import {
  event, executions, findSeat, hasAbility, impaired, isActive, neighbors,
  playersAlive, registersAs, scenes, works,
} from './state.js';
import { isTraveller } from './scripts.js';

const visits = ['gossip', 'savant', 'artist', 'juggler', 'tinker', 'mutant', 'flowergirl', 'yaggababble', 'fisherman',
  'amnesiac', 'puzzlemaster', 'cult_leader', 'alsaahir', 'psychopath', 'goblin', 'vizier', 'cacklejack',
  'gunslinger', 'judge', 'butcher', 'beggar', 'gangster', 'matron', 'gnome', 'pixie'];
const afterDeath = ['moonchild', 'klutz'];
const once = ['artist', 'fisherman', 'puzzlemaster', 'judge', 'pixie'];
const messages = {
  gossip: 'Declaración pública', artist: 'Pregunta privada', fisherman: 'Consejo', amnesiac: 'Pregunta y pista',
  savant: 'Primera afirmación', alsaahir: 'Identificaciones públicas', cult_leader: 'Invitación pública',
};
const flags = {
  gossip: 'La afirmación es cierta', flowergirl: 'Votó al menos un demonio', cult_leader: 'Se unieron todos los buenos',
  alsaahir: 'Acertó todos los personajes malvados', judge: 'Imponer la ejecución', harpy: 'También muere el acusado',
};
const labels = {
  flowergirl: 'Registrar voto del demonio', tinker: 'Causar la muerte', mutant: 'Ejecutar por locura',
  cerenovus: 'Ejecutar por locura', klutz: 'Declaración del Torpe', moonchild: 'Elección del Niño de la Luna',
  atheist: 'Ejecutar al narrador', goblin: 'Declaración de Duende', pixie: 'Conceder habilidad',
  beggar: 'Recibir una ficha de voto', gunslinger: 'Disparo tras la primera votación', damsel: 'Apuesta de los esbirros',
};
const executionKinds = ['mutant', 'cerenovus', 'vizier', 'atheist', 'judge'];

export function dayActions(game) {
  const actions = [];
  const today = scenes(game);
  const executed = executions(game).length;
  const living = playersAlive(game);
  function add(actor, kind, effect) {
    const id = [kind, actor?.id, effect?.target].filter(Boolean).join('/');
    const records = today.filter(e => e.type === 'ability' && e.actionId === id);
    const times = kind === 'matron' ? 3 : game.effects.some(e => e.kind === 'double' && e.target === actor?.id) ? 2 : 1;
    if (records.length >= times && !['flowergirl', 'beggar'].includes(kind)) return;
    if (executionKinds.includes(kind) && executed) return;
    if (actor && once.includes(kind) && onceUsed(actor, kind)) return;
    if (kind === 'juggler' && startRound(actor, kind) !== game.round) return;
    if (kind === 'psychopath' && game.dayStage === 'voting') return;
    if (kind === 'gunslinger' && !today.some(e => e.type === 'nomination' && e.votes != null)) return;
    if (kind === 'butcher' && executed !== 1) return;
    if (kind === 'pixie' && (!actor.related || findSeat(game, actor.related)?.alive)) return;
    if (kind === 'goblin' && !today.some(e => e.type === 'nomination' && e.to === actor.id)) return;
    const last = today.findLast(e => e.type === 'nomination');
    const ghostDonors = game.seats.filter(p => !p.alive && p.ghost === 'available');
    if (kind === 'beggar' && !ghostDonors.length) return;
    if (kind === 'judge' && (!last || last.from === actor.id || last.triggered || last.pardoned)) return;
    const firstVote = today.find(e => e.type === 'nomination' && e.votes != null);
    const options = {
      beggar: ghostDonors,
      klutz: living, moonchild: living, psychopath: game.seats, damsel: game.seats, gunslinger: game.seats.filter(p => !firstVote?.voterIds || firstVote.voterIds.includes(p.id)),
      cacklejack: game.seats, puzzlemaster: game.seats, vizier: living.filter(p => !isTraveller(p)),
      gangster: kind === 'gangster' ? neighbors(game, actor.id) : [], judge: game.seats.filter(p => p.id === last?.to),
      butcher: living.filter(p => !isTraveller(p)), matron: game.seats, gnome: living,
    }[kind];
    const linked = effect?.target && findSeat(game, effect.target);
    actions.push({
      id, actor, kind, options, effect, label: labels[kind] || roleName(kind),
      title: linked?.name ?? actor?.name ?? 'Narrador', message: messages[kind], flag: flags[kind],
      urgent: afterDeath.includes(kind), previous: records.at(-1),
      prompt: effect ? roleName(kind) + ' · ' + [linked?.name, effect.role && roleName(effect.role),
        effect.other && findSeat(game, effect.other)?.name].filter(Boolean).join(' → ') : ROLES[kind].prompt,
    });
  }
  for (const actor of game.seats) {
    for (const kind of atNight(actor)) {
      if (afterDeath.includes(kind) && !actor.alive && game.events.some(e => e.type === 'death' && e.player === actor.id &&
        e.round === game.round && [e.role, e.gained, actor.believed].includes(kind))) add(actor, kind);
      if (isActive(game, actor) && visits.includes(kind)) add(actor, kind);
      if (kind === 'damsel' && actor.alive && !game.events.some(e => e.type === 'ability' && e.kind === kind)) add(actor, kind);
    }
  }
  for (const effect of game.effects.filter(e => ['cerenovus', 'harpy'].includes(e.kind))) {
    const actor = findSeat(game, effect.source);
    if (works(game, actor, effect.kind)) add(actor, effect.kind, effect);
  }
  if (rolesFor(game).includes('atheist')) add(null, 'atheist');
  return actions.sort((a,b) => Number(b.urgent) - Number(a.urgent));
}

export function dayProblem(game, action, input) {
  const { kind, message, options } = action;
  if (options && !options.some(p => p.id === input.target)) return 'Elige a una persona.';
  if (message && !input.note?.trim()) return 'Anota la declaración o la pista.';
  if (kind === 'savant' && !input.other?.trim()) return 'Anota las dos afirmaciones.';
  if (kind === 'artist' && !input.answer) return 'Indica la respuesta.';
  if (kind === 'matron' && (!findSeat(game, input.second) || input.second === input.target)) return 'Elige dos personas distintas.';
  if (kind === 'damsel' && !game.seats.some(p => p.id === input.minion && isMinion(p))) return 'Indica qué esbirro hizo la apuesta.';
  if (kind === 'yaggababble' && (!Number.isInteger(input.count) || input.count < 0)) return 'Indica el número de repeticiones.';
  if (kind === 'juggler' && (!Array.isArray(input.guesses) || input.guesses.length > 5 ||
    input.guesses.some(g => !findSeat(game, g.target) || !rolesFor(game).includes(g.role)))) return 'Completa cada persona y personaje.';
  return null;
}

export function performDay(game, id, input) {
  const action = dayActions(game).find(a => a.id === id);
  if (game.phase !== 'day' || !action) throw new Error('La habilidad ya no está disponible.');
  const problem = dayProblem(game, action, input);
  if (problem) throw new Error(problem);
  const { actor, kind, effect } = action;
  const target = findSeat(game, input.target || effect?.target);
  const data = {
    kind, player: actor?.id, actionId: id, targets: target ? [target.id] : [],
    note: input.note?.trim(), other: input.other?.trim(), answer: input.answer,
    abnormal: input.abnormal, correct: action.flag ? !!input.correct : undefined,
  };
  const worksNow = !actor || (afterDeath.includes(kind) ? hasAbility(actor, kind) && !impaired(game, actor) : works(game, actor, kind));
  if (once.includes(kind)) spend(actor, kind);
  if (kind === 'juggler') {
    data.guesses = input.guesses;
    data.count = data.guesses.filter(g => registersAs(game, findSeat(game, g.target)).includes(g.role)).length;
  }
  if (kind === 'moonchild' || kind === 'klutz') data.correct = target.team === 'good';
  if (kind === 'matron') data.targets.push(input.second);
  if (kind === 'yaggababble') data.count = input.count;
  if (kind === 'damsel') data.minion = input.minion;
  event(game, 'ability', data);
  if (!worksNow && !['moonchild', 'gossip', 'juggler', 'flowergirl'].includes(kind)) return ['Habilidad afectada. Se guardó la declaración sin aplicar el efecto.'];
  switch (kind) {
    case 'tinker': kill(game, actor.id, kind); break;
    case 'mutant': execute(game, actor.id, false, kind); break;
    case 'cerenovus': execute(game, target.id, false, kind); break;
    case 'klutz':
      if (!data.correct) game.verdict = { team: opposing(actor.team), reason: 'El Torpe señaló a una persona malvada' };
      break;
    case 'cult_leader':
      if (data.correct) game.verdict = { team: actor.team, reason: 'Todos los buenos se unieron a la secta' };
      break;
    case 'alsaahir':
      if (data.correct) game.verdict = { team: 'good', reason: 'Alsaahir identificó al equipo malvado' };
      break;
    case 'atheist':
      game.verdict = { team: game.seats.some(p => p.role === 'atheist') ? 'good' : 'evil', reason: 'Se ejecutó al narrador' };
      break;
    case 'psychopath':
    case 'gangster':
    case 'gunslinger':
    case 'gnome': kill(game, target.id, kind); break;
    case 'goblin': actor.claimedRound = game.round; break;
    case 'damsel':
      if (target === actor) game.verdict = { team: opposing(actor.team), reason: 'Un esbirro identificó a la Damisela' };
      break;
    case 'harpy':
      kill(game, target.id, kind);
      if (data.correct) kill(game, effect.other, kind);
      break;
    case 'beggar':
      target.ghost = 'used';
      actor.tokens = (actor.tokens ?? 0) + 1;
      break;
    case 'judge':
      if (!input.correct) {
        const nomination = scenes(game).findLast(e => e.type === 'nomination');
        nomination.pardoned = true;
        break;
      }
      execute(game, target.id, false, kind);
      break;
    case 'vizier': execute(game, target.id, false, kind); break;
    case 'butcher': extraNomination(game, actor, target); break;
    case 'pixie':
      actor.gained = findSeat(game, actor.related)?.role;
      actor.gainedRound = game.round + 1;
      actor.gainedUsed = false;
      break;
    case 'matron': {
      const i = game.seats.indexOf(target);
      const j = game.seats.findIndex(p => p.id === input.second);
      [game.seats[i], game.seats[j]] = [game.seats[j], game.seats[i]];
      break;
    }
  }
  return [];
}
