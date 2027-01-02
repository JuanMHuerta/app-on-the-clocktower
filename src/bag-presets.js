import { rolesFor } from './content.js';
import { newId } from './id.js';
import { applyScript, normalize, scriptsOf } from './scripts.js';
import { bagProblems, reconcileSetup } from './setup.js';

const format = 'clocktower-bag';
export const bagFileLimit = 256000;
const validSize = size => Number.isInteger(size) && size >= 5 && size <= 15;
const record = value => value && Object.getPrototypeOf(value) === Object.prototype;

function bagSettings(setup, roleIds) {
  const role = value => roleIds.includes(value);
  const optionalRole = value => value == null || value === '' || role(value);
  const roles = (value, max) => Array.isArray(value) && value.length <= max && value.every(role);
  const roleMap = (value, validValue) => record(value) &&
    Object.entries(value).every(([key, item]) => role(key) && validValue(item));
  const flag = value => typeof value === 'boolean';
  const shift = value => [-1, 0, 1].includes(value);
  const validators = {
    bag: value => roles(value, 15),
    drunkAs: optionalRole,
    marionetteAs: optionalRole,
    lunaticAs: optionalRole,
    redHerringRole: optionalRole,
    godfather: value => value === -1 || value === 1,
    sentinel: shift,
    outsiderCount: value => value == null || Number.isInteger(value) && value >= 0 && value <= 15,
    balloonist: flag,
    hermit: flag,
    littleMonster: flag,
    freeCounts: flag,
    allowDeadNominees: flag,
    bluffs: value => roles(value, 3),
    snitchBluffs: value => roles(value, 3),
    summonerBluffs: value => roles(value, 3),
    lunaticBluffs: value => roles(value, 3),
    splitSnitchBluffs: flag,
    snitchBluffsByRole: value => roleMap(value, choices => roles(choices, 3)),
    links: value => roleMap(value, role),
    cues: value => roleMap(value, selection => roles(selection, 15)),
    firstNight: value => roleMap(value, plan => record(plan) &&
      (plan.answer === 0 || role(plan.answer)) && roles(plan.targets, 2)),
  };
  if (!record(setup) || !Object.hasOwn(setup, 'bag')) throw new Error('Falta la bolsa en el archivo.');
  return Object.fromEntries(Object.keys(validators).map(key => {
    const value = Object.hasOwn(setup, key) ? setup[key] : undefined;
    if (value !== undefined && !validators[key](value)) {
      throw new Error('La bolsa contiene una opción inválida para este guion.');
    }
    const data = key === 'firstNight' && value ? Object.fromEntries(Object.entries(value)
      .map(([kind, { answer, targets }]) => [kind, { answer, targets: [...targets] }])) : structuredClone(value);
    return [key, data];
  }));
}

export function bagPresetGame(script, size = 8) {
  const game = { status: 'setup', seats: Array.from({ length: size }, (_, index) => ({ id: String(index) })) };
  applyScript(game, script);
  game.setup.stage = 'bag';
  return game;
}

export function bagPresetsFor(book, scriptId) {
  return (book.bagPresets ?? []).filter(preset => preset.scriptId === scriptId);
}

function validatedSetup(game, setup) {
  const parts = bagSettings(setup, rolesFor(game));
  const next = { ...game, setup: { ...game.setup, ...parts, drawn: {}, redHerring: '', stage: 'bag' } };
  if (next.setup.freeCounts && ['tb', 'bmr', 'snv'].includes(game.scriptId ?? 'tb')) {
    throw new Error('El guion base usa sus cupos de personajes.');
  }
  // Check required decisions before reconciliation can clear an incompatible choice.
  const [problem] = bagProblems(next);
  if (problem) throw new Error(problem);
  reconcileSetup(next);
  const [remaining] = bagProblems(next);
  if (remaining) throw new Error(remaining);
  return next;
}

export function applyBagPreset(game, preset) {
  if (game.status !== 'setup' || (game.scriptId ?? 'tb') !== preset.scriptId || game.seats.length !== preset.size) {
    throw new Error('La bolsa guardada debe coincidir con el guion y la cantidad de residentes.');
  }
  game.setup = validatedSetup(game, preset.setup).setup;
}

export function saveBagPreset(book, scriptId, { id, name, size, setup }) {
  const script = scriptsOf(book).find(entry => entry.id === scriptId);
  if (!script || !validSize(size)) throw new Error('Elige un guion y entre 5 y 15 residentes.');
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 70) {
    throw new Error('Dale a la bolsa un nombre de hasta 70 caracteres.');
  }
  const presets = bagPresetsFor(book, scriptId);
  if (presets.some(preset => preset.id !== id && normalize(preset.name) === normalize(name))) {
    throw new Error('Ya hay una bolsa con ese nombre en este guion.');
  }
  if (id && !presets.some(preset => preset.id === id)) throw new Error('Esa bolsa ya no está disponible.');
  const validated = validatedSetup(bagPresetGame(script, size), setup);
  const preset = {
    id: id ?? newId(), scriptId, name: name.trim(), size,
    setup: bagSettings(validated.setup, validated.setup.roleIds),
  };
  book.bagPresets = [...(book.bagPresets ?? []).filter(entry => entry.id !== id), preset];
}

export function exportBagPreset(script, { name, size, setup }) {
  return JSON.stringify({ format, version: 1, script: { name: script.name, roles: script.roles }, name, size, setup }, null, 2);
}

export function parseBagPreset(text, script) {
  if (text.length > bagFileLimit) throw new Error('El archivo supera 256 kB.');
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('No se pudo leer el JSON de la bolsa.'); }
  if (data?.format !== format || data.version !== 1 || !validSize(data.size)) {
    throw new Error('Elige un archivo JSON exportado desde Bolsas guardadas.');
  }
  const roles = data.script?.roles;
  if (!Array.isArray(roles) || roles.length !== script.roles.length || new Set(roles).size !== roles.length ||
      roles.some(role => !script.roles.includes(role))) {
    throw new Error('La bolsa pertenece a un guion con otros personajes.');
  }
  return { name: data.name, size: data.size, setup: data.setup };
}
