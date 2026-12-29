import { ROLES } from './content.js';
import { rolesOfType } from './bag.js';

export function assignment(setup, playerId) {
  const token = setup.drawn?.[playerId];
  if (!ROLES[token]) return { role: null, believed: null };
  const { bag } = setup;
  if (bag.includes('drunk') && token === setup.drunkAs) return { role: 'drunk', believed: token };
  if (bag.includes('marionette') && token === setup.marionetteAs) return { role: 'marionette', believed: token };
  if (bag.includes('lunatic')) {
    if (setup.lunaticAs && token === setup.lunaticAs) return { role: 'lunatic', believed: token };
    const demon = rolesOfType(bag, 'demon')[0];
    if (!setup.lunaticAs && demon) {
      if (token === 'lunatic') return { role: demon, believed: demon };
      if (token === demon) return { role: 'lunatic', believed: demon };
    }
  }
  return { role: token, believed: token };
}
