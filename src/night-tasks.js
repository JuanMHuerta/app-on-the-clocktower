import { ROLES, rolesFor } from './content.js';
import { isTraveller } from './scripts.js';
import { findSeat, isDemon, lastDay, neighbors, opposingTwin, playersAlive, townNeighbors } from './state.js';
import { demonInfoEnabled, onceAtNight, startRound } from './night-order.js';
import { isMinion, isTown } from './abilities.js';

const single = 'sailor exorcist gambler godfather devils_advocate assassin zombuul pukka po fang_gu no_dashii vortox vigormortis dreamer snake_charmer witch pit_hag cerenovus preacher village_idiot acrobat lycanthrope nightwatchman huntsman ogre widow fearmonger kazali lord_of_typhon lleech thief bureaucrat harlot bone_collector'.split(' ');
const pair = ['innkeeper', 'chambermaid', 'shabaloth', 'seamstress', 'barber', 'harpy'];
const other = ['chambermaid', 'seamstress', 'dreamer', 'ogre', 'thief', 'bureaucrat', 'harlot'];
const onlyLiving = ['sailor', 'chambermaid', 'devils_advocate', 'snake_charmer', 'lycanthrope', 'huntsman'];
const chooseForClue = ['grandmother', 'evil_twin', 'steward', 'knight', 'noble', 'sage', 'bounty_hunter', 'high_priestess', 'balloonist'];

export function previousAction(game, step) {
  return game.events.findLast(e => e.type === 'nightAction' && e.step.actor === step.actor && e.step.kind === step.kind &&
    e.round === game.round - 1 && e.status === 'recorded');
}

export function dayAction(game, step) {
  return lastDay(game).findLast(e => e.type === 'ability' && e.player === step.actor && e.kind === step.kind);
}

export function nightTask(game, step, input = {}) {
  const { kind } = step;
  const actor = findSeat(game, step.actor);
  const first = !!actor && startRound(actor, kind) === game.round;
  const roles = rolesFor(game);
  const ofType = type => roles.filter(role => ROLES[role].type === type);
  const ofTeam = team => roles.filter(role => ROLES[role].team === team);
  const good = ofTeam('good');
  const chosen = (input.targets ?? []).map(id => findSeat(game, id)).filter(Boolean);
  const [target] = chosen;
  const day = dayAction(game, step);
  const everyone = game.seats;
  const living = playersAlive(game);
  const outside = list => list.filter(id => !everyone.some(p => p.role === id));
  const task = {
    actor, first, kind, day, seats: everyone, chosen, fields: [], count: 0, label: 'Elige una persona',
    player: false, optional: onceAtNight.includes(kind), picker: actor,
  };
  function select(count, label, seats = everyone, player = false) {
    Object.assign(task, { count, label, seats, player });
  }
  function role(label, ids, key = 'role', optional = false) {
    task.fields.push({ key, type: 'role', label, options: ids, optional });
  }
  function person(label, people, key = 'secondary', optional = false) {
    task.fields.push({ key, type: 'person', label, options: people.map(p => p.id), optional });
  }
  function text(label) { task.fields.push({ key: 'message', type: 'text', label }); }
  if (single.includes(kind) || pair.includes(kind)) {
    let seats = onlyLiving.includes(kind) ? living : everyone;
    if (other.includes(kind)) seats = seats.filter(p => p !== actor);
    if (['dreamer', 'pit_hag'].includes(kind)) seats = seats.filter(p => !isTraveller(p));
    if (['devils_advocate', 'exorcist'].includes(kind)) seats = seats.filter(p => !previousAction(game, step)?.input.targets?.includes(p.id));
    select(pair.includes(kind) ? 2 : 1, pair.includes(kind) ? 'Elige dos personas' : 'Elige una persona', seats, true);
  }
  if (chooseForClue.includes(kind)) {
    select(({ sage: 2, knight: 2, noble: 3 })[kind] ?? 1, 'Señala en la mesa', everyone.filter(p => p !== actor));
  }
  switch (kind) {
    case 'grandmother':
      task.preset = actor.link ? [actor.link] : everyone.filter(p => p !== actor && p.role === game.setup.links?.[kind]).slice(0,1).map(p => p.id);
      break;
    case 'evil_twin': {
      task.seats = task.seats.filter(p => p.team && p.team !== actor.team);
      const partner = opposingTwin(game, actor) ?? task.seats.find(p => p.role === game.setup.links?.[kind]);
      task.preset = partner ? [partner.id] : [];
      break;
    }
    case 'setup_link':
      select(1, actor.role === 'bounty_hunter' ? 'Aldeano malvado' :
        actor.role === 'lycanthrope' ? 'Falso positivo' : 'Persona ebria',
        everyone.filter(p => actor.role === 'bounty_hunter' ? isTown(p) : actor.role !== 'lycanthrope' || p.team === 'good'));
      break;
    case 'sailor':
    case 'innkeeper':
      if (chosen.length === task.count) person('Quién queda ebrio', kind === 'sailor' ? [...new Set([actor, target])] : chosen);
      break;
    case 'gambler': role('Personaje que propone', roles); break;
    case 'courtier': role('Personaje elegido', roles); break;
    case 'gossip':
      if (day?.correct !== false) select(1, 'Víctima de la declaración verdadera', living);
      break;
    case 'professor':
    case 'bone_collector':
      select(1, 'Elige a una persona muerta', everyone.filter(p => !p.alive), true);
      break;
    case 'tinker':
      task.optional = true;
      task.useLabel = 'Causar la muerte';
      break;
    case 'lunatic':
    case 'lunatic_attack':
      if (first && kind === 'lunatic') {
        if (demonInfoEnabled(game)) {
          select(everyone.filter(isMinion).length, 'Esbirros aparentes', everyone.filter(p => p !== actor));
          task.bluffs = good;
        }
        break;
      }
      task.charge = actor.believed === 'po' && !actor.charged;
      select(({ shabaloth: 2, po: actor.charged ? 3 : 1, al_hadikhia: 3 })[actor.believed] ?? 1, 'Simula el ataque', everyone, true);
      break;
    case 'godfather':
      if (first) select(0, 'Forasteros en juego');
      break;
    case 'shabaloth':
    case 'shabaloth_return': {
      const last = previousAction(game, { ...step, kind: 'shabaloth' });
      const dead = everyone.filter(p => !p.alive && last?.input.targets?.includes(p.id));
      if (dead.length) person('Resucitar antes del ataque', dead, 'revive', true);
      break;
    }
    case 'po':
      task.charge = !actor.charged;
      if (actor.charged) select(3, 'Elige tres víctimas', everyone, true);
      break;
    case 'vigormortis':
      if (target?.alive && isMinion(target)) {
        const options = townNeighbors(game, target.id);
        if (options.length) person('Vecino aldeano envenenado', options);
      }
      break;
    case 'dreamer':
      role('Personaje bueno', good);
      role('Personaje malvado', ofTeam('evil'), 'secondRole');
      break;
    case 'philosopher': role('Habilidad que adquiere', good.filter(id => id !== kind)); break;
    case 'sweetheart': select(1, 'Quién quedará ebrio'); break;
    case 'barber': {
      const demons = everyone.filter(p => p.alive && isDemon(p));
      if (demons.length > 1) person('Demonio que decide', demons, 'demon');
      task.picker = demons.find(p => p.id === input.demon) ?? demons[0];
      task.optional = true;
      task.passLabel = 'Sin intercambio';
      task.seats = everyone.filter(p => !isTraveller(p) && (!isDemon(p) || p === task.picker));
      break;
    }
    case 'cerenovus': role('Personaje que deberá defender', good); break;
    case 'pit_hag': role('Nuevo personaje', roles); break;
    case 'arbitrary':
      select(living.length, 'Elige quién muere esta noche', living);
      task.variable = true;
      break;
    case 'pixie': role('Aldeano que conoce', ofType('townsfolk')); break;
    case 'cult_leader': select(1, 'Vecino que fija la alineación', neighbors(game, actor.id)); break;
    case 'engineer':
      task.group = 'replace';
      break;
    case 'huntsman':
      if (target?.role === 'damsel') role('Nueva identidad de la Damisela', outside(ofType('townsfolk')));
      break;
    case 'alchemist': role('Habilidad del Alquimista', ofType('minion')); break;
    case 'amnesiac': if (first) text('Habilidad secreta'); break;
    case 'farmer': select(1, 'Nuevo Granjero', living.filter(p => p.team === 'good')); break;
    case 'plague_doctor': role('Habilidad para el narrador', ofType('minion')); break;
    case 'hatter': task.group = 'hatter'; break;
    case 'snitch':
      if (first && game.setup.splitSnitchBluffs) {
        task.snitchRecipients = living.filter(p => isMinion(p) && p.role !== 'marionette');
      }
      if (first) task.bluffs = outside(good).filter(id => id !== game.setup.drunkAs && id !== game.setup.marionetteAs);
      break;
    case 'summoner':
      if (first) task.bluffs = outside(good).filter(id => id !== game.setup.drunkAs && id !== game.setup.marionetteAs);
      else {
        select(1, 'Nuevo demonio', everyone, true);
        role('Personaje del demonio', ofType('demon'));
      }
      break;
    case 'mezepheles':
      if (first) text('Palabra secreta');
      else {
        task.optional = true;
        select(1, 'Quién dijo la palabra', everyone.filter(p => p.team === 'good'));
      }
      break;
    case 'widow': person('Avisar a', everyone.filter(p => p.team === 'good')); break;
    case 'organ_grinder': task.optional = true; task.useLabel = 'Quedar ebrio'; break;
    case 'boffin': role('Habilidad para el demonio', outside(good)); break;
    case 'yaggababble':
      if (first) text('Frase secreta');
      else {
        select(Math.min(day?.count ?? living.length, living.length), 'Víctimas por las repeticiones de hoy', living);
        task.variable = true;
      }
      break;
    case 'lil_monsta':
      select(1, 'Quién cuida al Pequeño Monstruo', living, true);
      if (game.round > 1) person('Posible víctima', living, 'secondary', true);
      break;
    case 'ojo':
      role('Personaje elegido', roles);
      if (input.role && !everyone.some(p => p.role === input.role)) person('Víctima alternativa', everyone);
      break;
    case 'lord_of_typhon':
    case 'kazali':
      if (first && game.round === 1) {
        select(0, '');
        task.group = 'minions';
      }
      break;
    case 'legion':
      select(1, 'Víctima de esta noche', living);
      task.optional = true;
      break;
    case 'lleech': if (first) select(1, 'Elige al huésped', living, true); break;
    case 'al_hadikhia':
      task.optional = true;
      select(3, 'Señala tres personas en orden', everyone, true);
      task.lifeChoices = true;
      break;
    case 'apprentice': role('Habilidad del Aprendiz', ofType(actor.team === 'good' ? 'townsfolk' : 'minion')); break;
    case 'barista':
      select(1, 'A quién se aplica');
      task.fields.push({ key: 'option', type: 'select', label: 'Beneficio', options: ['sober', 'double'], labels: ['Sobriedad, salud y verdad', 'Doble uso'] });
      break;
    case 'harlot':
      task.fields.push({ key: 'option', type: 'select', label: 'Decisión', options: ['refuse', 'allow', 'die'], labels: ['Rechaza', 'Acepta y sobreviven', 'Acepta y mueren'] });
      break;
    case 'cacklejack':
      select(1, 'Quién cambia de personaje', everyone.filter(p => p.id !== day?.targets[0]));
      role('Nuevo personaje', roles);
      break;
    case 'storm_catcher': role('Personaje protegido', good); break;
    case 'duchess': select(3, 'Los tres visitantes'); task.optional = true; break;
    case 'king':
      if (!first) role('Personaje vivo', roles);
      break;
    case 'wizard': text('Deseo, decisión y precio'); break;
  }
  if (task.player && ROLES[kind]?.type === 'demon' && chosen.some(p => p.role === 'mayor')) {
    person('Redirigir desde el Alcalde', everyone.filter(p => p.role !== 'mayor'), 'redirect', true);
  }
  return task;
}
