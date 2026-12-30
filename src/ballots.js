import { ROLES } from './content.js';
import { event, findSeat, isDemon, playersAlive, protectedBy, registersAs, scenes, works } from './state.js';
import { allowsDeadNominees, isTraveller } from './scripts.js';

export const narrator = { id: 'storyteller', name: 'Narrador', alive: true };
export const presiding = game => game.seats.find(p => p.role === 'bishop' && p.alive);
export const specialVoters = game => game.seats.some(p => p.alive && p.role === 'voudon');

export function bishopNeedsNomination(game) {
  const bishop = presiding(game);
  if (!works(game, bishop, 'bishop')) return false;
  const opposite = team => team && team !== bishop.team;
  const canNominate = game.seats.some(p => !isTraveller(p) && opposite(p.team) && (p.alive || allowsDeadNominees(game)));
  return canNominate && !scenes(game).some(e => e.type === 'nomination' && e.from === narrator.id &&
    opposite(e.nomineeTeam ?? findSeat(game, e.to)?.team));
}

export function ballotCapacity(game) {
  const living = playersAlive(game).length;
  const voudon = specialVoters(game);
  const ghosts = game.seats.filter(p => !voudon && !p.alive && !p.banshee && p.ghost !== 'used');
  const minimum = voudon ? 1 : Math.ceil(living / 2);
  const bonus = game.seats.filter(p => p.banshee && !p.alive || p.alive && p.role === 'bureaucrat').length * 2 +
    Number(game.setup?.modifiers?.includes('god_of_ug') ?? !!game.hasHat);
  return { living, ghosts, minimum, bonus, voudon, available: voudon ? game.seats.length - living + 1 : living + ghosts.length + bonus };
}

export function ballotOptions(game) {
  if (specialVoters(game)) return game.seats.filter(p => p.role === 'voudon' || !p.alive);
  return game.seats.filter(p => p.alive ? p.role !== 'beggar' || p.tokens > 0 : p.banshee || p.ghost !== 'used');
}

export function voteWeight(game, seat) {
  if (protectedBy(game, seat, 'thief')) return -1;
  if (protectedBy(game, seat, 'bureaucrat')) return 3;
  return 1;
}

// Preserve registration at the time of the vote or nomination. A null
// reading means the storyteller has a choice (Spy, Recluse, etc.).
export function registration(game, seat, type) {
  if (seat === narrator) return false;
  if (!seat?.role) return null;
  if (type === 'minion' && works(game, seat, 'legion')) return true;
  if (type === 'demon' && isDemon(seat)) return true;
  const matches = registersAs(game, seat).map(id => ROLES[id].type === type);
  return matches.every(Boolean) ? true : matches.some(Boolean) ? null : false;
}

export function anyRegistered(values) {
  return values.includes(true) ? true : values.includes(null) ? null : false;
}

// Named ballots are private. Calculate weights against the table at voting
// time. Later alignment or character changes cannot alter the old result.
export function countBallot(game, voters) {
  const available = ballotOptions(game);
  const chosen = voters.map(id => available.find(p => p.id === id));
  const valid = chosen.every(p => p && chosen.filter(other => p === other).length <= (p.banshee && !p.alive ? 2 : 1));
  if (!valid) throw new Error('Revisa quién votó y sus fichas disponibles.');
  const ghostVoters = specialVoters(game) ? [] : chosen.filter(p => !p.alive && !p.banshee).map(p => p.id);
  const evilOnly = chosen.length > 0 && chosen.every(p => p.team === 'evil') && game.seats.some(p => works(game, p, 'legion'));
  return {
    votes: evilOnly ? 0 : chosen.reduce((sum, p) => sum + voteWeight(game, p), 0), ghostVoters,
    voterIds: [...voters], demonVoted: anyRegistered(chosen.map(p => registration(game, p, 'demon'))), evilOnly,
  };
}

export function consumeBallot(game, ballot) {
  for (const id of ballot.ghostVoters) findSeat(game, id).ghost = 'used';
  for (const id of ballot.voterIds ?? []) {
    const voter = findSeat(game, id);
    if (voter.role === 'beggar' && voter.alive) voter.tokens--;
  }
}

export function extraNomination(game, actor, target) {
  if (isTraveller(target)) throw new Error('Los viajeros se exilian.');
  const livingIds = playersAlive(game).map(p => p.id);
  const { minimum, available, ghosts } = ballotCapacity(game);
  return event(game, 'nomination', { from: actor.id, to: target.id, fromRole: actor.role, toRole: target.role, butcher: true, livingIds,
    availableGhostIds: ghosts.map(p => p.id),
    votes: null, ghostVoters: [], minionNominated: registration(game, actor, 'minion'), threshold: minimum, maxVotes: available,
  });
}
