import { ROLES, rolesFor } from './content.js';
import { assignment } from './assignment.js';

// First-night cues have no player IDs until the physical draw is complete.
// Resolve a repeated character to consecutive seats, then show the result
// in seating order so the first selection never identifies the true match.
export function resolveTargets(seats, roles = [], except = null) {
  const left = [...roles];
  const matches = seats.filter(p => {
    if (except === p.id) return false;
    const i = left.indexOf(p.role);
    if (i < 0) return false;
    left.splice(i, 1);
    return true;
  });
  return left.length ? [] : matches.map(p => p.id);
}

const cues = {
  steward: ['Persona buena', 1], knight: ['Personas que no son el demonio', 2],
  noble: ['Tres personas, una malvada', 3], bounty_hunter: ['Primer malvado señalado', 1],
  high_priestess: ['Primera conversación', 1], balloonist: ['Primera persona', 1],
  pixie: ['Aldeano que se muestra', 1, 'role'], alchemist: ['Habilidad de esbirro', 1, 'role'],
  boffin: ['Habilidad del demonio', 1, 'role'],
};

export function cueOptions(setup) {
  const { bag } = setup;
  const cuesForBag = [];
  if (bag.includes('lunatic') && (bag.length >= 7 || setup.modifiers?.includes('toymaker'))) {
    const count = bag.filter(id => ROLES[id].type === 'minion').length;
    if (count) cuesForBag.push({ kind: 'lunatic', count, label: 'Esbirros aparentes',
      options: [...new Set(bag.filter(id => id !== 'lunatic'))] });
  }
  for (const [kind, [label, count, field]] of Object.entries(cues)) {
    if (![...bag, setup.drunkAs, setup.marionetteAs].includes(kind)) continue;
    const actor = setup.drunkAs === kind ? 'drunk' : setup.marionetteAs === kind ? 'marionette' : kind;
    const options = field ? rolesFor(setup).filter(id => {
      if (kind === 'boffin') return ROLES[id].team === 'good' && !bag.includes(id);
      return ROLES[id].type === (kind === 'pixie' ? 'townsfolk' : 'minion');
    }) : bag.filter(id => id !== actor);
    cuesForBag.push({ kind, label, count, options: [...new Set(options)], field });
  }
  return cuesForBag;
}

export function cueExplanation(setup, kind, role) {
  const type = ROLES[role]?.type;
  const team = setup.links?.bounty_hunter === role ? 'evil' : ROLES[role]?.team;
  const drunk = setup.drunkAs === kind || setup.marionetteAs === kind;
  const note = drunk ? 'La información puede ser falsa para quien recibe la ficha.' : '';
  if (kind === 'lunatic') return type === 'minion' ? 'Esbirro real · puede aparecer en la información.' : 'No es esbirro · puede mostrarse como esbirro aparente.';
  if (kind === 'steward') return team === 'good' ? 'Bueno · respuesta veraz si conserva su alineación.' : `Malvado · respuesta falsa. ${note}`.trim();
  if (kind === 'bounty_hunter') return team === 'evil' || setup.links?.bounty_hunter === role ? 'Malvado · puede señalarse.' : `Bueno · respuesta falsa salvo cambio de alineación. ${note}`.trim();
  if (kind === 'knight') return type === 'demon' ? `Demonio · respuesta falsa. ${note}`.trim() : 'No es demonio · puede señalarse.';
  if (kind === 'noble') return team === 'evil' ? 'Malvado · revisa que sea el único entre los tres.' : 'Bueno · revisa que solo uno de los tres sea malvado.';
  if (kind === 'pixie') return setup.bag.includes(role) ? 'En la bolsa · puede mostrarse.' : `Fuera de la bolsa · respuesta falsa. ${note}`.trim();
  if (kind === 'alchemist') return 'Habilidad de esbirro · comprueba las reglas especiales del guion.';
  if (kind === 'boffin') return 'Habilidad buena disponible para el demonio.';
  if (kind === 'high_priestess') return 'El narrador decide si conviene esta conversación.';
  if (kind === 'balloonist') return 'Primera persona · su tipo condiciona la siguiente elección.';
  return '';
}

export function plannedCue(game, step) {
  if (game.round !== 1) return null;
  const plan = game.setup.cues?.[step.kind];
  const spec = cueOptions(game.setup).find(cue => cue.kind === step.kind);
  if (!plan || !spec || plan.filter(Boolean).length !== spec.count) return null;
  if (spec.field === 'role') return { role: plan[0] };
  const dealt = game.seats.map(seat => ({ id: seat.id, role: assignment(game.setup, seat.id).role ?? seat.role }));
  const targets = resolveTargets(dealt, plan, step.actor);
  return targets.length === plan.length ? { targets } : null;
}

export function plannedLink(game, step) {
  if (game.round !== 1 || !['grandmother', 'evil_twin'].includes(step.kind)) return null;
  const role = game.setup.links?.[step.kind];
  if (!role) return null;
  const dealt = game.seats.map(seat => ({ id: seat.id, role: assignment(game.setup, seat.id).role ?? seat.role }));
  const targets = resolveTargets(dealt, [role], step.actor);
  return targets.length ? { targets } : null;
}
