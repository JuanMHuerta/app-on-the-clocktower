import { catalogIds, GROUPS, ROLES, rolesFor } from './content.js';
import { newId } from './id.js';

export const editions = [
  ['tb', 'Trouble Brewing', 'Iniciación', 'Pistas, engaños y un demonio que puede cambiar de manos.'],
  ['bmr', 'Bad Moon Rising', 'Intermedio', 'Muertes inesperadas, protección y segundas oportunidades.'],
  ['snv', 'Sects & Violets', 'Intermedio', 'Locura, información falsa y cambios de personaje.'],
].map(([id, name, level, description]) => ({
  id, name, level, description, official: true, art: id,
  roles: catalogIds.filter(role => ROLES[role].edition === id),
}));

export const scriptsOf = book => [...editions, ...(book?.scripts ?? [])];
export const getScript = (book, id = book?.preferredScript) => scriptsOf(book).find(script => script.id === id) ?? editions[0];
export const normalize = value => value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const aliases = { snitch: 'soplón', drunk: 'borrachín', ravenkeeper: 'cuervo', librarian: 'bibliotecaria', goon: 'matón' };
const searchText = new Map(catalogIds.map(id => [id,
  normalize([ROLES[id].name, ROLES[id].english, id.replaceAll('_', ''), aliases[id]].join(' '))]));
export const matchesRole = (id, query) => searchText.get(id)?.includes(normalize(query)) ?? false;
export const countGroups = roles => Object.fromEntries(Object.keys(GROUPS).map(type => [type, roles.filter(id => ROLES[id]?.type === type).length]));
export const residentsOf = script => script.roles.filter(id => ROLES[id]?.team);
export const isTraveller = seat => ROLES[seat?.role]?.type === 'traveller';
export const allowsDeadNominees = game => game.canNominateDead ?? game.setup?.allowDeadNominees ??
  rolesFor(game).some(id => id === 'zombuul' || id === 'vortox');
export const residentsAt = game => game.seats.filter(seat => !isTraveller(seat));
export const travellersFor = game => game.setup.travellerIds ?? editions[0].roles.filter(role => ROLES[role].type === 'traveller');
export const gameCharacters = game => [...rolesFor(game), ...travellersFor(game), ...(game.setup.modifiers ?? [])];

export function applyScript(game, script) {
  if (game.status !== 'setup') throw new Error('El guion de una partida iniciada es fijo.');
  game.script = script.name;
  game.scriptId = script.id;
  game.setup = {
    stage: 'seats', bag: [], drawn: {}, drunkAs: '', redHerringRole: '', redHerring: '', bluffs: [], firstNight: {},
    roleIds: residentsOf(script), travellerIds: script.roles.filter(id => ROLES[id].type === 'traveller'),
    modifiers: script.roles.filter(id => ['fabled', 'loric'].includes(ROLES[id].type)),
    art: script.art, author: script.author ?? '', description: script.official ? '' : script.description,
  };
}

export function scriptErrors(book, draft) {
  const errors = [];
  const name = draft.name.trim();
  if (!name || name.length > 70) errors.push('Dale un nombre de hasta 70 caracteres.');
  if (name && scriptsOf(book).some(s => normalize(s.name) === normalize(name))) errors.push('Ya hay un guion con ese nombre. Elige otro para guardar una copia.');
  if (!draft.roles.length) errors.push('Añade personajes al guion.');
  if (draft.roles.some(id => !catalogIds.includes(id)) || draft.roles.length !== new Set(draft.roles).size) errors.push('Hay personajes desconocidos o repetidos.');
  return errors;
}

export function saveScript(book, draft) {
  const [error] = scriptErrors(book, draft);
  if (error) throw new Error(error);
  const script = {
    id: newId(), name: draft.name.trim(), author: draft.author?.trim().slice(0, 70) ?? '',
    description: draft.description?.trim().slice(0, 350) ?? '', art: editions.some(e => e.id === draft.art) ? draft.art : 'custom',
    roles: [...draft.roles], createdAt: new Date().toISOString(),
  };
  book.scripts ??= [];
  book.scripts.push(script);
  return script.id;
}

export function removeScript(book, id) {
  if (!book.scripts?.some(script => script.id === id)) throw new Error('No se puede eliminar ese guion.');
  book.scripts = book.scripts.filter(script => script.id !== id);
  if (book.bagPresets) book.bagPresets = book.bagPresets.filter(preset => preset.scriptId !== id);
  if (book.preferredScript === id) book.preferredScript = 'tb';
}

export function copyName(book, name) {
  const base = name.slice(0, 54).trim();
  const taken = scriptsOf(book).map(script => normalize(script.name));
  let i = 1;
  while (taken.includes(normalize(`${base} · ${i + 1}`))) i++;
  return `${base} · ${i + 1}`;
}

// Script Tool IDs are compact. Never load graphics, code or remote URLs from a file.
const external = id => id.replaceAll('_', '');
const byId = new Map(catalogIds.map(id => [external(id), id]));
export function parseScript(text) {
  if (text.length > 256000) throw new Error('El archivo supera 256 kB.');
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('No se pudo leer el JSON. Elige un guion exportado.'); }
  if (!Array.isArray(data) || !data.length) throw new Error('El archivo debe contener una lista de personajes.');
  const meta = data.find(row => row?.id === '_meta') ?? {};
  const field = (key, max) => typeof meta[key] === 'string' ? meta[key].trim().slice(0, max) : '';
  const roles = [];
  for (const row of data) {
    if (row === meta) continue;
    const key = typeof row === 'string' ? row : row?.id;
    const role = typeof key === 'string' && byId.get(normalize(key).replace(/[-_ '’]/g, ''));
    if (!role) throw new Error(`Personaje desconocido (${String(key).slice(0, 45)}). Usa personajes del catálogo.`);
    if (roles.includes(role)) throw new Error(`Se repite ${ROLES[role].name}.`);
    roles.push(role);
  }
  if (!roles.length) throw new Error('No se encontraron personajes.');
  const art = editions.find(script => script.id === meta.laVigilia?.art)?.id ?? 'custom';
  return { name: field('name', 70), author: field('author', 70), description: field('description', 350), roles, art };
}

export function exportScript(script) {
  return JSON.stringify([{ id: '_meta', name: script.name, author: script.author || undefined, description: script.description || undefined,
    laVigilia: editions.some(e => e.id === script.art) ? { art: script.art } : undefined },
    ...script.roles.map(external)], null, 2);
}
