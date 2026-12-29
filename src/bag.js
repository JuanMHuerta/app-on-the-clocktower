import { COUNTS, ROLES, rolesFor } from './content.js';
import { interactions } from './jinxes.js';

export const rolesOfType = (bag, type) => bag.filter(id => ROLES[id]?.type === type);
const hasAny = (bag, list) => list.some(role => bag.includes(role));
export function expectedCounts(number, hasBaron = false) {
  const printed = COUNTS[number];
  if (!printed) return null;
  const [townsfolk, outsider, minion, demon] = printed;
  return { townsfolk: townsfolk - (hasBaron ? 2 : 0), outsider: outsider + (hasBaron ? 2 : 0), minion, demon };
}

// Compute the effective distribution before validating any individual slot.
// Positive and negative modifiers can cancel one another on mixed scripts.
export function distribution(size, setup, bag = setup.bag) {
  const counts = expectedCounts(size, bag.includes('baron'));
  if (!counts) return null;
  let delta = Number(bag.includes('fang_gu')) - Number(bag.includes('vigormortis'));
  if (bag.includes('godfather')) delta += setup.godfather === -1 && counts.outsider + delta > 0 ? -1 : 1;
  if (bag.includes('balloonist') && setup.balloonist) delta++;
  if (bag.includes('hermit') && setup.hermit) delta--;
  if (setup.modifiers?.includes('sentinel')) delta += setup.sentinel ?? 0;
  if (bag.includes('atheist')) counts.minion = counts.demon = 0;
  if (bag.includes('summoner')) counts.demon = 0;
  if (bag.includes('lord_of_typhon')) counts.minion++;
  if (setup.littleMonster) { counts.minion++; counts.demon = 0; }
  if (bag.includes('legion')) {
    counts.demon = Math.max(1, bag.filter(role => role === 'legion').length);
    counts.minion = 0;
  }
  counts.outsider = Math.max(0, counts.outsider + delta);
  if (hasAny(bag, ['kazali', 'lord_of_typhon', 'xaan', 'legion']) && setup.outsiderCount != null) {
    counts.outsider = setup.outsiderCount;
  }
  counts.townsfolk = size - counts.outsider - counts.minion - counts.demon;
  return counts;
}

export function shuffle(values, random = Math.random) {
  const shuffled = [...values];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function fitsBag(size, bag, setup = {}) {
  const counts = distribution(size, setup, bag);
  if (!counts || bag.length > size || !bag.every(id => rolesFor(setup).includes(id) && id !== 'lil_monsta')) return false;
  const duplicates = bag.filter((id, i) => bag.indexOf(id) !== i);
  if (duplicates.some(id => id !== 'legion' && !(id === 'village_idiot' && bag.filter(role => role === id).length <= 3) &&
      !(setup.modifiers?.includes('pope') && ROLES[id].team === 'good'))) return false;
  if (interactions(bag).some(pair => !pair.rule)) return false;
  if (setup.freeCounts) return true;
  return Object.keys(counts).every(type => rolesOfType(bag, type).length <= counts[type]);
}

export function bagRequirements(setup) {
  const { bag } = setup;
  return [
    bag.includes('choirboy') && !bag.includes('king') && 'El Monaguillo requiere al Rey.',
    bag.includes('huntsman') && !bag.includes('damsel') && 'El Montero requiere a la Damisela.',
    bag.includes('legion') && rolesOfType(bag, 'demon').length <= bag.length / 2 && 'Legión necesita una mayoría de asientos.',
    setup.littleMonster && !rolesFor(setup).includes('lil_monsta') && 'El Pequeño Monstruo no pertenece al guion.',
  ].filter(Boolean);
}

// Try alternate demons, minions and flexible counts when a script has very few
// Outsiders. Never fill a short custom script with characters from another one.
export function suggestSetup(size, setup = {}, random = Math.random) {
  if (!COUNTS[size]) return null;
  const roles = rolesFor(setup);
  const byType = type => rolesOfType(roles, type);
  const demons = byType('demon');
  if (roles.includes('atheist') || roles.includes('summoner')) demons.push(null);
  const modifiers = setup.modifiers ?? [];
  for (const demon of shuffle(demons, random)) {
    for (let i = 0; i < 36; i++) {
      const littleMonster = demon === 'lil_monsta';
      const atheist = !demon && roles.includes('atheist') && (!roles.includes('summoner') || i % 2 === 0);
      const legion = demon === 'legion';
      const minionCount = atheist || legion ? 0 : COUNTS[size][2] + Number(littleMonster || demon === 'lord_of_typhon');
      const minions = shuffle(byType('minion').filter(id => id !== 'summoner'), random);
      if (!demon && !atheist) minions.unshift('summoner');
      const bag = minions.slice(0, minionCount);
      if (legion) bag.push(...Array(Math.max(Math.floor(size / 2) + 1, size - Math.ceil(size / 3))).fill('legion'));
      else if (atheist) bag.push('atheist');
      else if (!littleMonster && demon) bag.push(demon);
      const candidate = { bag, modifiers, roleIds: roles, littleMonster, godfather: i % 2 ? -1 : 1,
        balloonist: !!(i % 2), hermit: !!(i % 2), sentinel: [0, -1, 1][i % 3], outsiderCount: null };
      if (hasAny(bag, ['kazali', 'lord_of_typhon', 'xaan', 'legion'])) candidate.outsiderCount = i % (Math.min(size - bag.length, byType('outsider').length) + 1);
      const townsfolk = shuffle(byType('townsfolk').filter(id => id !== 'atheist'), random);
      const outsiders = shuffle(byType('outsider'), random);
      if (townsfolk.includes('village_idiot') && townsfolk.length < size) townsfolk.push('village_idiot', 'village_idiot');
      // Townsfolk and Outsiders can themselves modify the count.
      const initial = distribution(size, candidate).outsider;
      for (const n of new Set([initial, initial + 1, initial - 1])) {
        if (n < 0 || n > outsiders.length || n > size - bag.length) continue;
        const next = [...bag, ...outsiders.slice(0, n), ...townsfolk.slice(0, size - bag.length - n)];
        if (next.length !== size || !fitsBag(size, next, candidate)) continue;
        const planned = { ...candidate, bag: next };
        if (bagRequirements(planned).length) continue;
        const spare = roles.filter(id => !next.includes(id) && ROLES[id].team === 'good');
        planned.drunkAs = next.includes('drunk') ? rolesOfType(spare, 'townsfolk')[0] : '';
        planned.marionetteAs = next.includes('marionette') ? spare.find(role => role !== planned.drunkAs) : '';
        if (planned.drunkAs == null || planned.marionetteAs == null) continue;
        if (next.includes('lunatic') && !demon && !demons.some(Boolean)) continue;
        if (next.includes('lunatic') && !rolesOfType(next, 'demon').length) {
          planned.lunaticAs = demons.find(id => id && id !== 'lil_monsta');
          if (!planned.lunaticAs) continue;
        }
        return planned;
      }
    }
  }
  return null;
}

export function suggestBag(number, random = Math.random) {
  return suggestSetup(number, {}, random)?.bag ?? [];
}
