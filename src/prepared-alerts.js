import { roleName } from './content.js';
import { assignment } from './assignment.js';
import { plannedCue, plannedLink } from './prep.js';
import { plannedInformation } from './setup.js';
import { information } from './rules.js';
import { findSeat, impairmentCauses } from './state.js';

// Preparation is recorded before the physical draw and before night effects.
// Re-evaluate it against the current board before waking the recipient.
export function preparedAlerts(game, steps) {
  if (game.round !== 1) return [];
  return steps.flatMap(step => {
    if (game.nightActions[step.id]) return [];
    const pair = game.setup.firstNight?.[step.kind];
    const cue = game.setup.cues?.[step.kind];
    const link = ['grandmother', 'evil_twin'].includes(step.kind) && game.setup.links?.[step.kind];
    if (!pair && !cue && !link) return [];
    const actor = findSeat(game, step.actor);
    if (!actor) return [];
    const plan = pair ? plannedInformation(game, step) : cue ? plannedCue(game, step) : plannedLink(game, step);
    const prefix = `${roleName(step.kind)} · ${actor.name}`;
    if (!plan) return [{ stepId: step.id, message: `${prefix}. La preparación ya no coincide con los personajes actuales. Revisa la pista antes de despertar.` }];
    const causes = impairmentCauses(game, actor).filter(cause => !['drunk', 'marionette'].includes(cause));
    if (causes.length) return [{ stepId: step.id, message: `${prefix}. Su estado cambió desde la preparación. Revisa el veneno o la ebriedad antes de despertar. Puedes cambiar la información según corresponda.` }];
    const starting = game.events.find(entry => entry.type === 'start')?.roles ?? [];
    const changedTarget = (plan.targets ?? []).some(id => {
      const person = findSeat(game, id);
      const dealt = assignment(game.setup, id).role;
      const initial = starting.find(entry => entry.id === id);
      return !person || !person.alive || dealt && dealt !== person.role || initial && initial.team !== person.team ||
        impairmentCauses(game, person).some(cause => !['drunk', 'marionette'].includes(cause));
    });
    if (changedTarget) return [{ stepId: step.id, message: `${prefix}. El estado de una persona señalada cambió desde la preparación. Revisa la pista antes de despertar.` }];
    if (pair && !information(game, step, plan.targets).choices.some(option => Object.is(option.value, plan.answer))) {
      return [{ stepId: step.id, message: `${prefix}. La respuesta preparada ya no está disponible con los efectos actuales. Revisa los personajes y registros antes de despertar.` }];
    }
    return [];
  });
}
