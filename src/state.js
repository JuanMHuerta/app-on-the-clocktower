import { COUNTS, ROLES, roleName, rolesFor } from './content.js';
import { newId } from './id.js';
import { isTraveller } from './scripts.js';

export const findSeat = (game, id) => game.seats.find(seat => seat.id === id);
export const playersAlive = game => game.seats.filter(seat => seat.alive);
export const residentsAlive = game => game.seats.filter(seat => !isTraveller(seat) && (seat.alive || seat.feignsDeath));
export const scenes = game => game.events.filter(entry => entry.round === game.round && entry.phase === game.phase);
export const executions = game => scenes(game).filter(entry => entry.type === 'execution');
export const lastDay = game => game.events.filter(entry => entry.phase === 'day' && entry.round === game.round - Number(game.phase === 'night'));
export const unique = values => [...new Set(values)];
export const isDemon = seat => ROLES[seat?.role]?.type === 'demon' || !!seat?.carriesMonster;
export const hasAbility = (seat, role) => seat?.role === role || seat?.gained === role || seat?.extraAbility === role;
export const effectsOn = (game, id, kind) => game.effects.filter(effect => effect.target === id && effect.kind === kind);
export function opposingTwin(game, seat) {
  const partner = findSeat(game, seat?.link);
  return seat?.team && partner?.team && partner.team !== seat.team ? partner : null;
}

export function setTeam(game, seat, team) {
  if (seat.team === team) return;
  seat.team = team;
  for (const twin of game.seats) {
    if (hasAbility(twin, 'evil_twin') && twin.link && (twin === seat || twin.link === seat.id) &&
        !opposingTwin(game, twin)) delete twin.link;
  }
}

export function canTurnEvil(game, seat) {
  if (seat.team === 'evil' || isTraveller(seat) || !game.setup?.modifiers?.includes('spirit_of_ivory')) return true;
  const residents = game.seats.filter(player => !isTraveller(player));
  const [, , minions, demons] = COUNTS[residents.length] ?? [];
  if (minions == null) return true;
  // Dead residents keep their alignment. A Fang Gu jump adds to the evil team.
  return residents.filter(player => player.team === 'evil').length < minions + demons + 1;
}
export const isActive = (game, seat, seen) => !!seat && (seat.alive || seat.feignsDeath ||
  game.effects.some(e => {
    if (e.target !== seat.id || !['bone_collector', 'retained'].includes(e.kind)) return false;
    const source = findSeat(game, e.source);
    return source?.alive && !states(game, source, seen).length;
  }));

// Store the clockwise order and private state as they were at this boundary.
// Later changes (including traveller departures) must not rewrite past phases.
export function tableSnapshot(game) {
  return {
    rotation: game.rotation,
    roles: structuredClone(game.seats.map(({ publicAlive, publicGhost, publicBanshee, notes, ...seat }) => seat)),
    effects: structuredClone(game.effects),
  };
}

export function event(game, type, data) {
  const record = { id: newId(), phase: game.phase, round: game.round, at: new Date().toISOString(), type, ...data };
  game.events.push(record);
  return record;
}

export function neighbors(game, id, accepts = seat => seat.alive) {
  const { seats } = game;
  const center = seats.findIndex(seat => seat.id === id);
  if (center < 0) return [];
  const pair = [];
  for (const direction of [-1, 1]) {
    for (let distance = 1; distance < seats.length; distance++) {
      const seat = seats[(center + distance * direction + seats.length) % seats.length];
      if (accepts(seat)) { pair.push(seat); break; }
    }
  }
  return unique(pair);
}

export const townNeighbors = (game, id) => neighbors(game, id, seat => ROLES[seat.role]?.type === 'townsfolk');

// Timed effects last through a particular day or stop at dawn. Independent
// effects outlive the source (e.g. Sweetheart, or poison after Snake Charmer).
export function mark(game, source, kind, target, extra = {}) {
  const effect = { source, kind, target, through: game.round, ...extra };
  game.effects = game.effects.filter(e => e.source !== source || e.kind !== kind || e.target !== target);
  game.effects.push(effect);
  return effect;
}

export function removeSource(game, id) {
  game.effects = game.effects.filter(effect => effect.source !== id || effect.independent);
}

export function setRole(game, seat, role, believed = role) {
  if (seat.role !== role) {
    seat.used = false;
    seat.abilityRound = game.phase === 'night' ? game.round : game.round + 1;
    removeSource(game, seat.id);
    for (const key of ['notice', 'noAttackRound', 'redHerring', 'gained', 'extraAbility', 'link', 'previous', 'charged',
      'feignsDeath', 'gainedUsed', 'gainedRound', 'relatedRound', 'secret', 'chosenRound', 'related', 'abilityData']) delete seat[key];
    game.effects = game.effects.filter(e => e.target !== seat.id || !['snake_charmer', 'retained'].includes(e.kind));
  }
  seat.role = role;
  seat.believed = believed;
}

export function changeRole(game, seat, role, source, team = seat.team) {
  setRole(game, seat, role);
  setTeam(game, seat, team);
  event(game, 'roleChange', { player: seat.id, role, source, team });
}

export function revive(game, seat, source) {
  if (!seat || seat.alive) return;
  removeSource(game, seat.id);
  for (const key of ['gained', 'gainedUsed', 'gainedRound', 'charged', 'related', 'previous', 'notice']) delete seat[key];
  seat.alive = true;
  if (game.phase === 'night') {
    seat.revivedRound = game.round;
    seat.revivedAfter = findSeat(game, source)?.role;
  }
  seat.ghost = null;
  seat.used = false;
  seat.feignsDeath = false;
  seat.abilityRound = game.phase === 'night' ? game.round : game.round + 1;
  game.effects = game.effects.filter(e => e.target !== seat.id || !['retained', 'bone_collector'].includes(e.kind));
  event(game, 'revival', { player: seat.id, source });
}

const poisonKinds = ['poisoner', 'pukka', 'snake_charmer', 'vigormortis', 'lleech', 'widow', 'xaan', 'cannibal', 'damsel'];
const drunkKinds = ['sailor', 'courtier', 'innkeeper', 'goon', 'minstrel', 'sweetheart', 'puzzlemaster', 'village_idiot', 'organ_grinder'];

// Evaluate continuous effects against the current table. Stop at an already
// visited source so self-poison and reciprocal effects never recurse forever.
function states(game, seat, seen = new Set()) {
  if (!seat || seat.role === 'beggar') return [];
  const result = [];
  if (seat.role === 'drunk') result.push('drunk');
  if (seat.drunk) result.push('manualDrunk');
  if (seat.poisoned) result.push('poison');
  if (seat.role === 'marionette') result.push('marionette');
  if (seen.has(seat.id)) return result;
  const trail = new Set(seen).add(seat.id);
  const enabled = source => isActive(game, source, trail) && !states(game, source, trail).length;
  for (const effect of game.effects) {
    if (effect.target !== seat.id) continue;
    if (effect.kind === 'sober') return [];
    if (!effect.independent && !enabled(findSeat(game, effect.source))) continue;
    if (effect.kind === 'vigormortis' && !isActive(game, findSeat(game, effect.minion), trail)) continue;
    if (poisonKinds.includes(effect.kind)) result.push('poison');
    if (drunkKinds.includes(effect.kind)) result.push('abilityDrunk');
    if (effect.kind === 'preacher') result.push('silenced');
  }
  for (const source of game.seats) {
    if (source.id === seat.id) continue;
    if (hasAbility(source, 'no_dashii') && townNeighbors(game, source.id).includes(seat) && enabled(source)) result.push('poison');
    if (source.role === 'philosopher' && source.gained === seat.role && enabled(source)) result.push('abilityDrunk');
  }
  return unique(result);
}

export const impairmentCauses = (game, seat) => states(game, seat);
export const poisoned = (game, seat) => states(game, seat).includes('poison');
export const impaired = (game, seat) => !!states(game, seat).length;
export const works = (game, seat, role) => !!(hasAbility(seat, role) && isActive(game, seat) && !impaired(game, seat));
export const activeRole = (game, role) => game.seats.find(seat => works(game, seat, role));
export const protectedBy = (game, seat, kind) => !!seat && effectsOn(game, seat.id, kind)
  .some(effect => works(game, findSeat(game, effect.source), effect.ability ?? kind));
export const guarded = (game, seat) => !!seat && (works(game, seat, 'soldier') || seat.protected || protectedBy(game, seat, 'monk'));

export function registersAs(game, seat) {
  if (!seat?.role) return [];
  const roles = [seat.role];
  if (!impaired(game, seat)) {
    if (hasAbility(seat, 'spy')) roles.push(...rolesFor(game).filter(id => ROLES[id].team === 'good'));
    if (hasAbility(seat, 'recluse')) roles.push(...rolesFor(game).filter(id => ROLES[id].team === 'evil'));
    if (seat.role === 'legion') roles.push(...rolesFor(game).filter(id => ROLES[id].type === 'minion'));
  }
  if (seat.carriesMonster) roles.push('lil_monsta');
  return unique(roles);
}

export function registeredTeams(game, seat) {
  if (!seat.team) return ['good', 'evil'];
  const teams = [seat.team];
  if (!impaired(game, seat)) {
    if (hasAbility(seat, 'spy')) teams.push('good');
    if (hasAbility(seat, 'recluse')) teams.push('evil');
  }
  return unique(teams);
}

export function effectLabels(game, seat) {
  return seatEffects(game, seat).map(effect => effect.label);
}

export function seatEffects(game, seat) {
  const effects = new Map();
  const add = (kind, label) => effects.set(label, { kind, label });
  const status = states(game, seat);
  if (status.some(id => ['drunk', 'manualDrunk', 'abilityDrunk'].includes(id))) add('drunk', 'Ebriedad');
  if (status.includes('poison')) add('poison', 'Veneno');
  if (status.includes('silenced')) add('silenced', 'Sin habilidad');
  if (guarded(game, seat)) add('guard', 'Protegido del demonio');
  if (game.seats.some(actor => actor.redHerring === seat.id)) add('herring', 'Señuelo');
  if (seat.gained) add('gained', 'Habilidad de ' + roleName(seat.gained));
  if (seat.extraAbility) add('gained', 'Habilidad de ' + roleName(seat.extraAbility));
  if (seat.link) add('link', 'Vínculo con ' + (findSeat(game, seat.link)?.name ?? '—'));
  if (seat.secret) add('secret', seat.secret);
  if (seat.feignsDeath) add('feign', 'Sigue vivo como Zombuul');
  if (seat.carriesMonster) add('monster', 'Lleva al Pequeño Monstruo');
  if (seat.charged) add('charged', 'Po cargado');
  for (const effect of game.effects.filter(e => e.target === seat.id)) {
    const alias = { butler: 'Voto del Mayordomo', witch: 'Maldición', innkeeper_guard: 'Protección del Posadero',
      bone_collector: 'Habilidad recuperada hasta el anochecer', bureaucrat: 'Voto triple', thief: 'Voto negativo',
      devils_advocate: 'A salvo de ejecución', retained: 'Conserva la habilidad', exorcist: 'Exorcismo',
      cerenovus: 'Locura · ' + roleName(effect.role), sober: 'Sobrio y sano', double: 'Actúa dos veces', madness: 'Locura' };
    if (['monk', ...poisonKinds, ...drunkKinds].includes(effect.kind)) continue;
    add(effect.kind, effect.label || alias[effect.kind] || roleName(effect.kind));
  }
  if (seat.role === 'beggar') add('tokens', 'Fichas recibidas · ' + (seat.tokens || 0));
  if (seat.used) add('used', 'Habilidad gastada');
  if (seat.notice?.round >= game.round && !game.nightActions[`${seat.notice.kind}/${seat.id}`]) add('notice', `Informar cambio a ${roleName(seat.role)}`);
  return [...effects.values()];
}
