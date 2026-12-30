import { newId } from './id.js';
import { roleName, TEAMS } from './content.js';
import { newSeat } from './model.js';
import { isTraveller, normalize, travellersFor } from './scripts.js';
import { event, findSeat, isDemon, removeSource, scenes, works } from './state.js';
import { kill } from './mortality.js';

export function travellerCard(game, seat) {
  const demons = seat.team === 'evil' ? game.seats.filter(p => isDemon(p) && (p.alive || p.feignsDeath)) : [];
  return { title: TEAMS[seat.team], lines: [roleName(seat.role), ...demons.map(p => 'Demonio · ' + p.name)] };
}

export function joinTraveller(game, { name, role, team, after }) {
  if (game.status !== 'active' || game.seats.length >= 20 || !travellersFor(game).includes(role) ||
      game.seats.some(p => p.role === role)) throw new Error('Elige un viajero disponible. La mesa admite hasta 20 personas.');
  if (!name.trim() || name.trim().length > 32 || game.seats.some(p => normalize(p.name) === normalize(name))) {
    throw new Error('Usa un nombre distinto de hasta 32 caracteres.');
  }
  if (!['good', 'evil'].includes(team)) throw new Error('Indica la alineación en privado.');
  const seat = newSeat({ id: newId(), name: name.trim() });
  Object.assign(seat, { role, team, believed: role, abilityRound: game.round + Number(game.phase === 'day') });
  const index = game.seats.findIndex(p => p.id === after);
  game.seats.splice(index < 0 ? game.seats.length : index + 1, 0, seat);
  event(game, 'arrival', { player: seat.id, role, team, position: game.seats.indexOf(seat) + 1 });
  return seat.id;
}

export function leaveTraveller(game, id) {
  const seat = findSeat(game, id);
  if (!isTraveller(seat) || game.status !== 'active') throw new Error('Solo se retiran los viajeros.');
  game.departed ??= [];
  game.departed.push(seat);
  removeSource(game, id);
  game.effects = game.effects.filter(effect => effect.target !== id);
  const position = game.seats.indexOf(seat) + 1;
  game.seats.splice(position - 1, 1);
  for (const other of game.seats) {
    for (const key of ['link', 'redHerring', 'related']) if (other[key] === id) other[key] = null;
  }
  game.rotation = (game.rotation ?? 0) % game.seats.length;
  event(game, 'departure', { player: seat.id, role: seat.role, team: seat.team, position });
}

export function canExile(game, traveller) {
  return game.phase === 'day' && isTraveller(traveller) && traveller.alive &&
    !scenes(game).some(entry => entry.type === 'exile' && entry.player === traveller.id);
}

export function exile(game, id, support, spared = false) {
  const seat = findSeat(game, id);
  if (!canExile(game, seat)) throw new Error('Solo se puede proponer el exilio de cada viajero vivo una vez por día.');
  if (!Number.isInteger(support) || support < 0 || support > game.seats.length) throw new Error('Revisa el número de apoyos.');
  const approved = support >= Math.ceil(game.seats.length / 2);
  event(game, 'exile', { player: id, support, approved });
  if (approved && !(spared && works(game, seat, 'deviant'))) kill(game, id, 'exile');
}
