import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, firefox, webkit } from 'playwright-core';
import { preview } from 'vite';
import { table as quizTable } from './quiz/fixture.js';
import { kill } from '../src/rules.js';

const engine = { chromium, firefox, webkit }[process.env.VIGILIA_BROWSER || 'chromium'];
if (!engine) throw new Error('VIGILIA_BROWSER must be chromium, firefox or webkit');
const touch = { hasTouch: true, ...(engine === firefox ? {} : { isMobile: true }) };

let browser;
let server;
let url;
let launchOptions;
const phone = { width: 390, height: 844 };
const tablet = { width: 900, height: 1280 };

before(async () => {
  server = await preview({ build: { outDir: process.env.VIGILIA_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } });
  url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  let executablePath = engine === chromium ? process.env.CHROME_BIN : undefined;
  if (engine === chromium && !executablePath) {
    try { await access('/usr/bin/google-chrome'); executablePath = '/usr/bin/google-chrome'; }
    catch { /* Use Playwright's Chromium installation if available. */ }
  }
  launchOptions = engine === chromium ? { executablePath, args: ['--no-sandbox'] } : {};
  browser = await engine.launch(launchOptions);
});

after(async () => {
  await browser?.close();
  await server?.close();
});

const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const click = (page, name) => button(page, name).click();
const visible = locator => locator.waitFor({ state: 'visible', timeout: 5000 });
const hidden = locator => locator.waitFor({ state: 'hidden', timeout: 5000 });
const select = (page, label, value) => page.getByLabel(label, { exact: true }).selectOption(value);
async function chooseRole(scope, label, role) {
  const group = scope.getByRole('group', { name: label, exact: true });
  await group.locator('.bluff-slots button').first().click();
  await group.locator('.role-card').filter({ hasText: role }).click();
}
async function choosePrepared(scope, kind, slot, role) {
  const group = scope.getByRole('group', { name: `Información · ${kind}`, exact: true });
  await group.getByRole('button', { name: slot, exact: true }).click();
  await group.locator('.role-card').filter({ hasText: role }).click();
}

async function unlock(page) {
  await click(page, 'Vista privada');
  await visible(heading(page, 'Abrir vista privada'));
  await click(page, 'Abrir grimorio');
}

async function addPlayer(page, name, notes) {
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  if (notes) await page.getByLabel('Nota del jugador', { exact: true }).fill(notes);
  await click(page, 'Agregar persona');
}

async function noSecretDom(page, extra = []) {
  for (const value of ['Información de esbirros', 'Borracho', 'Habilidad gastada', 'Anotación secreta', 'Texto interno', ...extra]) {
    assert.equal(await text(page, value).count(), 0, `Private text mounted in safe screen: ${value}`);
  }
  assert.equal(await page.locator('.private-bar, .grimoire, .night-index, .night-arrows').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function openBook(page, book) {
  await page.goto(url);
  await visible(button(page, 'Nueva partida'));
  await page.evaluate(localBook => new Promise((resolve, reject) => {
    const request = indexedDB.open('la-vigilia', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('registro', 'readwrite');
      tx.objectStore('registro').put(localBook, 'grimorio');
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => { db.close(); resolve(); };
    };
  }), book);
  await page.reload();
}

test('FA-E-08 Toymaker directs the Storyteller to record a required missed Imp attack', async () => {
  const context = await browser.newContext({ viewport: phone, ...touch });
  try {
    const { book, game, seat, night } = quizTable('tb', ['imp', 'baron', 'chef', 'monk', 'soldier'], {
      modifiers: ['toymaker'],
    });
    kill(game, seat('chef').id, 'manual');
    kill(game, seat('monk').id, 'manual');
    night();
    const page = await context.newPage();
    await openBook(page, book);
    await unlock(page);
    await visible(heading(page, 'Juguetero'));
    await click(page, 'Siguiente');
    await visible(text(page, 'El Diablillo se queda dormido. Debe pasar esta noche sin atacar por el Juguetero.'));
    assert.equal(await page.getByRole('group', { name: 'Elegir objetivos' }).count(), 0);
    await click(page, 'Registrar noche sin ataque');
    await visible(heading(page, 'Noche revisada'));
    await click(page, 'Ocultar grimorio');
    await noSecretDom(page, ['Juguetero']);
  } finally {
    await context.close();
  }
});

test('Runs an offline Spanish session across setup, reveal, daytime, night, undo, recovery and historical corrections', { timeout: 60_000 }, async () => {
  const context = await browser.newContext({ viewport: phone, ...touch });
  const pageErrors = [];
  let page = await context.newPage();
  const watch = page => {
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => pageErrors.push(error.message));
  };
  watch(page);
  try {
    await page.goto(url);
    await visible(heading(page, 'App on the Clocktower'));
    if (process.env.VIGILIA_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.VIGILIA_SCREENSHOT_DIR}/home-phone.png` });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    });
    await context.setOffline(true);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva', 'Fran', 'Gabi', 'Hugo']) await addPlayer(page, name, name === 'Ana' ? 'Texto interno' : '');
    await click(page, 'Crear partida');
    await visible(heading(page, 'Preparar la mesa'));
    const position = () => button(page, 'Ana').evaluate(el => el.style.left);
    const original = await position();
    await click(page, 'Girar a la derecha');
    await page.waitForFunction(x => document.querySelector('.place').style.left !== x, original);
    assert.equal(await page.locator('.place').first().getAttribute('aria-label'), 'Ana');
    await click(page, 'Girar a la izquierda');
    await click(page, 'Insertar');
    await click(page, 'Hugo');
    await click(page, 'Ciro');
    await visible(page.locator('.place').nth(2).filter({ hasText: 'Hugo' }));
    await click(page, 'Deshacer');
    await click(page, 'Deshacer acción');
    await visible(page.locator('.place').last().filter({ hasText: 'Hugo' }));
    await click(page, 'Intercambiar');
    await click(page, 'Bea');
    await click(page, 'Ana');
    await visible(page.locator('.place').first().filter({ hasText: 'Bea' }));
    await click(page, 'Elegir bolsa');
    for (const role of ['Cocinero', 'Adivina', 'Monje', 'Criador de cuervos', 'Soldado', 'Borracho', 'Envenenador', 'Diablillo']) await click(page, role);
    await visible(page.getByRole('button', { name: 'Diablillo', exact: true, pressed: true }));
    assert.ok(await button(page, 'Virgen').isDisabled());
    assert.ok(await button(page, 'Reparto físico').isDisabled());
    const slot = name => page.getByRole('group', { name, exact: true });
    const drunk = slot('Ficha que recibe el Borracho');
    await drunk.locator('button').click();
    await drunk.locator('.chip').filter({ hasText: 'Empática' }).click();
    assert.ok(await button(page, 'Reparto físico').isDisabled());
    const herring = slot('Señuelo de la Adivina');
    await herring.locator('button').click();
    assert.equal(await herring.getByText('Empática').count(), 0);
    await herring.locator('.chip').filter({ hasText: 'Monje' }).click();
    const bluffSlots = slot('Coartadas del demonio');
    await visible(bluffSlots.locator('.bluff-slots button').first());
    assert.equal(await bluffSlots.locator('button small.role-type').count(), 3);
    const bluffs = await bluffSlots.locator('.bluff-slots button > span:not(.role-icon)').allTextContents();
    assert.equal(new Set(bluffs).size, 3);
    await click(page, 'Reparto físico');
    await visible(heading(page, 'Bea'));
    assert.equal(await button(page, 'Virgen').count(), 0);
    for (const role of ['Empática', 'Cocinero', 'Adivina', 'Monje', 'Criador de cuervos', 'Soldado', 'Envenenador']) await click(page, role);
    await visible(heading(page, 'Reparto completo'));
    await visible(button(page, 'Hugo').getByText('Diablillo'));
    await visible(text(page, 'Señuelo de la Adivina · Dani (Monje)'));
    await click(page, 'Empezar la primera noche');
    await visible(heading(page, 'Noche 1'));
    await click(page, 'Mostrar demonio');
    await visible(page.getByRole('main', { name: 'Pantalla para mostrar' }));
    await visible(text(page, 'Hugo'));
    await noSecretDom(page, ['Gabi', 'Ana']);
    await page.setViewportSize(tablet);
    await noSecretDom(page, ['Gabi', 'Ana']);
    if (process.env.VIGILIA_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.VIGILIA_SCREENSHOT_DIR}/reveal-tablet.png` });
    await click(page, 'Volver al narrador');
    await visible(heading(page, 'Gabi'));
    await click(page, 'Siguiente');
    await visible(heading(page, 'Hugo'));
    assert.deepEqual(await page.locator('.bluff-slots button > span:not(.role-icon)').allTextContents(), bluffs);
    await click(page, 'Mostrar esbirros');
    await visible(page.locator('.reveal h1'));
    await noSecretDom(page, ['Hugo', ...bluffs]);
    await click(page, 'Volver al narrador');
    await page.locator('.bluff-slots button').first().click();
    await page.locator('.bluffs .role-buttons button').first().click();
    await click(page, 'Mostrar coartadas');
    await visible(page.locator('.reveal h1'));
    assert.equal(await page.locator('.reveal li').count(), 3);
    await noSecretDom(page, ['Hugo', 'Gabi', bluffs[0]]);
    await click(page, 'Ocultar');
    await visible(page.getByRole('region', { name: 'Vista pública' }));
    await noSecretDom(page);
    await unlock(page);
    await click(page, 'Siguiente');
    await visible(heading(page, 'Gabi'));
    await visible(button(page, 'Ana').getByText('Ana', { exact: true }));
    assert.equal(await page.locator('.step-panel .role-icon, .step-panel .with-roles').count(), 0);
    await click(page, 'Pasar al jugador');
    await visible(page.getByRole('main', { name: 'Pantalla para mostrar' }));
    await noSecretDom(page, ['Cocinero', 'Envenenador', 'Diablillo']);
    assert.equal(await page.locator('.with-roles, .place.awake, .place.dead, .place .token b').count(), 0);
    await click(page, 'Ana');
    assert.equal(await page.locator('.reveal svg').count(), 0);
    await click(page, 'Volver al narrador');
    await visible(heading(page, 'Gabi'));
    assert.equal(await button(page, 'Ana').getAttribute('aria-pressed'), 'true');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Ana'));
    await visible(text(page, 'Está bajo veneno. Puedes darle una respuesta falsa.'));
    await click(page, 'Al azar');
    assert.equal(await page.locator('.answer-option[aria-pressed=true]').count(), 1);
    await click(page, 'Registrar con avisos');
    await visible(heading(page, 'Bea'));
    await visible(text(page, 'Es el Borracho y cree ser Empática. Puedes darle una respuesta falsa.'));
    await click(page, 'Al azar');
    await click(page, 'Registrar con avisos');
    await visible(heading(page, 'Ciro'));
    await click(page, 'Dani');

    // A reload begins on the public projection and restores the private step draft after deliberate unlock.
    await page.close();
    page = await context.newPage();
    watch(page);
    await page.goto(url);
    await visible(heading(page, 'Noche 1'));
    await noSecretDom(page);
    await unlock(page);
    await visible(heading(page, 'Ciro'));
    assert.equal(await button(page, 'Dani').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.step-panel .role-icon, .night-targets, .step-panel .with-roles').count(), 0);
    assert.equal(await page.locator('.step-panel .place').getByText('Monje', { exact: true }).count(), 0);
    await visible(button(page, 'Orden nocturno'));
    assert.equal(await page.locator('.night-index, progress[aria-label="Progreso de la noche"]').count(), 0);
    await click(page, 'Orden nocturno');
    await visible(page.locator('.night-item').first());
    await click(page, 'Orden nocturno');
    assert.equal(await page.locator('.night-index').count(), 0);
    await click(page, 'Pasar al jugador');
    await visible(page.getByRole('main', { name: 'Pantalla para mostrar' }));
    assert.equal(await page.locator('.place.chosen').count(), 0);
    await noSecretDom(page, ['Monje', 'Señuelo', 'Veneno']);
    await click(page, 'Dani');
    await click(page, 'Ana');
    assert.equal(await page.locator('.reveal svg').count(), 0);
    await click(page, 'Volver al narrador');
    await page.locator('.answer-option').filter({ hasText: 'Sí' }).click();
    await click(page, 'Mostrar · Sí');
    await visible(heading(page, 'Sí'));
    await noSecretDom(page, ['Adivina', 'Monje', 'Señuelo', 'Falsa por señuelo', 'Dani', 'Ana']);
    assert.equal(await page.locator('.reveal svg').count(), 0);
    await click(page, 'Volver al narrador');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Noche revisada'));
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await visible(heading(page, 'Día 1'));
    await noSecretDom(page);
    await page.setViewportSize(tablet);
    await noSecretDom(page);
    if (process.env.VIGILIA_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.VIGILIA_SCREENSHOT_DIR}/table-tablet.png` });

    await click(page, 'Vista privada');
    await visible(page.locator('.discussion .place').filter({ hasText: 'Borracho' }));
    await page.getByText('Roles y estados', { exact: true }).click();
    const roster = page.locator('.day-roster');
    await visible(roster.locator('li').filter({ hasText: 'Ana' }).getByText('Veneno', { exact: true }));
    await visible(roster.locator('li').filter({ hasText: 'Bea' }).getByText('Ebriedad', { exact: true }));
    assert.equal(await roster.locator('li').count(), 8);
    await click(page, 'Ocultar grimorio');
    await noSecretDom(page, ['Veneno', 'Ebriedad', 'Roles y estados']);
    await click(page, 'Iniciar temporizador');
    await click(page, 'Pausar temporizador');
    await click(page, 'Reiniciar temporizador');
    await click(page, 'Abrir nominaciones');
    await click(page, 'Bea');
    await click(page, 'Ana');
    await page.getByLabel('Total de votos', { exact: true }).fill('5');
    await click(page, 'Registrar votos');
    await visible(text(page, '5 votos'));
    assert.ok(await button(page, 'Bea').isDisabled());
    await visible(button(page, 'Bea').locator('.outgoing'));
    await visible(button(page, 'Ana').locator('.incoming'));
    await visible(button(page, 'Ana').locator('.block'));
    await click(page, 'Ciro');
    assert.ok(await button(page, 'Ana').isDisabled());
    await click(page, 'Corregir selección');
    await click(page, 'Preparar ejecución');
    assert.equal(await page.getByLabel('Registrar que sobrevive').count(), 0);
    await click(page, 'Registrar ejecución');
    await visible(text(page, 'Registró ejecución. Ana murió.'));
    await click(page, 'Muerte');
    await click(page, 'Fran');
    await click(page, 'Registrar muerte');
    await visible(text(page, 'Registró muerte. Fran murió.'));
    await click(page, 'Fran Disponible');
    await visible(button(page, 'Fran Usado'));
    await visible(page.locator('.day-counts div').last().filter({ hasText: '7' }));

    await click(page, 'Grimorio');
    await click(page, 'Ana');
    const details = page.getByRole('dialog');
    await details.getByLabel('Notas privadas', { exact: true }).fill('Anotación secreta');
    await details.getByLabel('Alineación', { exact: true }).selectOption('evil');
    await visible(text(page, 'La alineación difiere de la inicial del personaje.'));
    await click(page, 'Guardar con avisos');
    await visible(page.locator('.reminder-line').filter({ hasText: 'Anotación secreta' }));

    await click(page, 'Acciones del día');
    await click(page, 'Cerrar el día');
    await click(page, 'Empezar la noche');
    await visible(heading(page, 'Noche 2'));
    await click(page, 'Ana');
    await visible(page.locator('.night-arrows .arrow-line'));
    await click(page, 'Ana');
    await hidden(page.locator('.night-arrows'));
    await click(page, 'Ana');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Dani'));
    await click(page, 'Ciro');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Hugo'));
    await click(page, 'Eva');
    await click(page, 'Siguiente');
    await visible(text(page, 'Eva murió.'));
    await visible(heading(page, 'Eva'));
    await click(page, 'Ocultar grimorio');
    await noSecretDom(page);
    await click(page, 'Eva');
    await visible(text(page, 'Vivo'));
    await unlock(page);
    await click(page, 'Deshacer');
    await click(page, 'Deshacer acción');
    await visible(text(page, 'Deshecho · Registró el paso Diablillo'));
    await click(page, 'Grimorio');
    await visible(button(page, 'Eva'));
    assert.equal(await page.locator('.place.dead').filter({hasText: 'Eva'}).count(), 0);
    await page.setViewportSize(phone);
    await noHorizontalScroll(page);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    await visible(page.getByRole('region', { name: 'Vista pública' }));
    await noSecretDom(page);
    await unlock(page);
    await visible(heading(page, 'Grimorio'));
    await click(page, 'Hugo');
    await select(page, 'Vida', 'dead');
    await click(page, 'Guardar con avisos');
    await visible(text(page, 'Posible victoria del bien'));
    await click(page, 'Continuar');
    await hidden(text(page, 'Posible victoria del bien'));
    await click(page, 'Deshacer');
    await click(page, 'Deshacer acción');
    await click(page, 'Confirmar victoria');
    assert.equal(await page.getByLabel('Equipo ganador', { exact: true }).inputValue(), 'good');
    await click(page, 'Confirmar cierre');
    await visible(heading(page, 'Estadísticas de la partida'));
    await visible(heading(page, 'Fases de juego'));
    await visible(heading(page, 'Ficha de la partida'));
    await noHorizontalScroll(page);
    await click(page, 'Exportar partida');
    const gameDownload = page.waitForEvent('download');
    await click(page, 'Descargar ZIP');
    const archive = await gameDownload;
    assert.match(archive.suggestedFilename(), /^clocktower-partida-.*\.zip$/);
    const bytes = await readFile(await archive.path());
    assert.equal(bytes.readUInt32LE(0), 0x04034b50);
    await click(page, 'Eventos');
    await page.locator('.history-row').filter({ hasText: 'Bea nominó a Ana' }).getByRole('button', { name: 'Editar' }).click();
    await page.getByLabel('Total de votos', { exact: true }).fill('6');
    await click(page, 'Guardar corrección');
    await visible(text(page, 'Bea nominó a Ana · 6'));
    await click(page, 'Auditoría');
    await visible(text(page, 'Edición histórica'));
    const audit = page.locator('.history-row').filter({ hasText: 'Corrigió un evento' });
    await audit.getByText('Ver cambios guardados', { exact: true }).click();
    await visible(audit.getByText('Bea nominó a Ana · 5 → Bea nominó a Ana · 6', { exact: true }));
    await click(page, 'Ocultar grimorio');
    await visible(heading(page, 'Historial de partidas'));
    await click(page, 'Exportar todos los datos');
    const bookDownload = page.waitForEvent('download');
    await click(page, 'Descargar ZIP');
    assert.match((await bookDownload).suggestedFilename(), /^clocktower-datos-.*\.zip$/);
    await page.locator('.list-row').filter({ hasText: 'Partida 1' }).click();
    await click(page, 'Abrir grimorio');
    await click(page, 'Eventos');
    await visible(text(page, 'Bea nominó a Ana · 6'));
    await click(page, 'Inicio');
    await click(page, 'Nueva partida');
    await page.getByLabel('Fran', { exact: true }).uncheck();
    await addPlayer(page, 'Iris');
    await click(page, 'Crear partida');
    await visible(heading(page, 'Preparar la mesa'));
    assert.equal(await page.locator('.place').first().innerText().then(value => value.includes('Bea')), true);
    assert.equal(await page.locator('.place').filter({ hasText: 'Fran' }).count(), 0);
    await visible(page.locator('.place').filter({ hasText: 'Iris' }));
  } finally {
    await context.close();
  }
  assert.deepEqual(pageErrors, []);
});

async function noHorizontalScroll(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

test('Recovers preparation after a browser restart and rejects conflicting tab saves', { timeout: 45_000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'vigilia-browser-'));
  let context;
  try {
    context = await engine.launchPersistentContext(profile, { ...launchOptions, viewport: tablet });
    let page = context.pages()[0];
    await page.goto(url);
    await visible(heading(page, 'App on the Clocktower'));
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await click(page, 'Nueva partida');
    for (const name of ['Iris', 'Ada', 'Susi', 'Mario', 'Luz']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await visible(heading(page, 'Preparar la mesa'));
    await click(page, 'Elegir bolsa');
    await click(page, 'Soldado');
    await visible(page.getByRole('button', { name: 'Soldado', exact: true, pressed: true }));
    await context.close();

    context = await engine.launchPersistentContext(profile, { ...launchOptions, viewport: tablet, offline: true });
    page = context.pages()[0];
    await page.goto(url);
    await visible(heading(page, 'Preparación'));
    await noSecretDom(page, ['Soldado']);
    const other = await context.newPage();
    await other.goto(url);
    await unlock(page);
    await unlock(other);
    await visible(page.getByRole('button', { name: 'Soldado', exact: true, pressed: true }));
    await click(page, 'Monje');
    await visible(page.getByRole('button', { name: 'Monje', exact: true, pressed: true }));
    await click(other, 'Criador de cuervos');
    await visible(other.getByRole('alert').getByText(/Otra pestaña actualizó el grimorio/));
    await click(other, 'Recargar datos');
    await visible(other.getByRole('button', { name: 'Monje', exact: true, pressed: true }));
    await visible(other.getByRole('button', { name: 'Criador de cuervos', exact: true, pressed: false }));
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('Phone shortcuts, seat corrections, private masking and independent day forms', { timeout: 45_000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await click(page, 'Personajes');
    assert.equal(await page.locator('.guide-row').count(), 22);
    await page.getByLabel('Buscar personaje').fill('empath');
    await visible(page.locator('.guide-row').getByText('Empática', { exact: true }));
    assert.equal(await page.locator('.guide-row').count(), 1);
    await click(page, 'Cerrar');
    await click(page, 'Nueva partida');
    assert.equal(await button(page, 'Crear partida').isDisabled(), true);
    const longName = 'A'.repeat(60);
    await addPlayer(page, longName);
    for (let n = 2; n <= 14; ++n) await addPlayer(page, 'Jugador ' + n);
    await click(page, 'Crear partida');
    await click(page, 'Agregar');
    await page.getByLabel('Nombre', { exact: true }).fill('Sol');
    await click(page, 'Agregar asiento');
    await click(page, 'Sol');
    await click(page, 'Retirar');
    await click(page.getByRole('dialog'), 'Cancelar');
    assert.equal(await page.locator('.place').count(), 15);
    await noHorizontalScroll(page);
    assert.ok(await page.locator('.private-bar').evaluate(bar => bar.clientHeight < 70));
    await click(page, 'Elegir bolsa');
    await click(page, 'Sugerir bolsa');
    await visible(page.locator('.chip[aria-pressed=true]').first());
    assert.equal(await page.locator('.chip[aria-pressed=true]').count(), 15);
    const herring = page.getByRole('group', { name: 'Señuelo de la Adivina' });
    if (await herring.count()) {
      await herring.locator('button').click();
      await herring.locator('.chip').first().click();
    }
    await click(page, 'Reparto físico');
    await visible(page.locator('.flow-info .role-buttons button').first());
    await noHorizontalScroll(page);
    for (let i = 15; i >= 2; i--) {
      await page.waitForFunction(count => document.querySelectorAll('.flow-info .role-buttons button').length === count, i);
      await page.locator('.flow-info .role-buttons button').first().click();
    }
    await visible(heading(page, 'Reparto completo'));
    await click(page, 'Empezar la primera noche');
    await page.locator('.order-toggle').click();
    await visible(page.locator('.night-item').first());
    assert.equal(await button(page, 'Añadir').count(), 0);
    await click(page, 'Grimorio');
    await visible(heading(page, 'Grimorio'));
    await noHorizontalScroll(page);
    await click(page, 'Sol');
    await page.getByRole('dialog').getByRole('button', { name: 'Ocultar grimorio' }).click();
    await visible(page.getByRole('region', { name: 'Vista pública' }));
    await noSecretDom(page);
    await unlock(page);
    await click(page, 'Asistente nocturno');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await click(page, 'Vista privada');
    await click(page, 'Abrir nominaciones');
    await click(page, longName);
    await click(page, 'Sol');
    await click(page, 'Sumar voto');
    await click(page, 'Sumar voto');
    await click(page, 'Restar voto');
    await click(page, 'Muerte');
    assert.equal(await page.locator('.place.chosen').count(), 0);
    await click(page, 'Nominación');
    assert.equal(await page.getByLabel('Total de votos', { exact: true }).inputValue(), '1');
    await visible(page.locator('.place.chosen').getByText('Sol', { exact: true }));
    await noHorizontalScroll(page);
  } finally {
    await context.close();
  }
});

test('Spy sees the seating circle, the public clock survives a view change and day closes from the table', async () => {
  const context = await browser.newContext({ viewport: phone, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    await click(page, 'Barón');
    await click(page, 'Soldado');
    await visible(page.getByRole('button', { name: 'Soldado', exact: true, pressed: true }));
    assert.equal(await button(page, 'Cocinero').isDisabled(), true);
    await click(page, 'Barón');
    for (const role of ['Monje', 'Criador de cuervos', 'Espía', 'Diablillo']) await click(page, role);
    await click(page, 'Reparto físico');
    for (const role of ['Soldado', 'Monje', 'Criador de cuervos', 'Espía']) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Mostrar grimorio');
    await visible(page.locator('.spy-reveal .place').first());
    assert.equal(await page.locator('.spy-reveal .place').count(), 5);
    await visible(button(page, 'Eva').getByText('Diablillo'));
    await click(page, 'Eva');
    await visible(page.locator('.reveal-card p').filter({ hasText: 'Mal' }));
    await click(page, 'Volver al narrador');
    await click(page, 'Siguiente');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await visible(text(page, '05:00'));
    await click(page, '−1 min');
    await click(page, '+30 s');
    await visible(text(page, '04:30'));
    await click(page, '−30 s');
    await visible(text(page, '04:00'));
    await click(page, 'Iniciar temporizador');
    await click(page, '+1 min');
    await visible(text(page, '04:59'));
    await click(page, 'Vista privada');
    await click(page, 'Pausar temporizador');
    await click(page, 'Reiniciar temporizador');
    await visible(text(page, '05:00'));
    await click(page, 'Abrir nominaciones');
    await click(page, 'Ana');
    await click(page, 'Dani');
    await click(page, 'Ocultar grimorio');
    await visible(button(page, 'Vista privada'));
    assert.equal(await page.locator('.place.chosen').count(), 2);
    await noSecretDom(page, ['Espía', 'Diablillo']);
    assert.equal(await page.getByRole('timer').count(), 0);
    await click(page, 'Cerrar el día');
    await click(page, 'Empezar la noche');
    await visible(heading(page, 'Noche 2'));
  } finally {
    await context.close();
  }
});

test('Phone ballots preserve orientation, reject dead players, spend one ghost token and clear the block on ties', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Girar a la derecha');
    await page.waitForFunction(() => document.querySelector('.place').style.left !== '50%');
    const left = () => page.locator('.place').first().evaluate(el => el.style.left);
    const orientation = await left();
    await click(page, 'Elegir bolsa');
    for (const role of ['Soldado', 'Monje', 'Criador de cuervos', 'Espía', 'Diablillo']) await click(page, role);
    await click(page, 'Reparto físico');
    for (const role of ['Soldado', 'Monje', 'Criador de cuervos', 'Espía']) await click(page, role);
    assert.equal(await left(), orientation);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Mostrar grimorio');
    assert.equal(await left(), orientation);
    await click(page, 'Volver al narrador');
    await click(page, 'Siguiente');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await visible(page.getByRole('timer'));
    assert.equal(await left(), orientation);
    assert.equal(await button(page, 'Ana').count(), 0);
    await click(page, 'Abrir nominaciones');
    await click(page, 'Vista privada');
    await click(page, 'Muerte');
    await click(page, 'Ciro');
    await click(page, 'Registrar muerte');
    await visible(button(page, 'Ciro Disponible'));
    await click(page, 'Ocultar grimorio');
    await page.reload();
    await visible(button(page, 'Ana'));
    assert.equal(await left(), orientation);
    assert.ok(await button(page, 'Ciro').isDisabled());
    await click(page, 'Ana');
    assert.ok(await button(page, 'Ciro').isDisabled());
    await click(page, 'Bea');
    const total = page.getByLabel('Total de votos', { exact: true });
    await total.fill('5');
    assert.ok(await button(page, 'Registrar votos').isEnabled());
    await click(page.locator('.ballot-ghosts'), 'Ciro');
    assert.ok(await button(page, 'Registrar votos').isEnabled());
    await total.fill('3');
    await click(page, 'Registrar votos');
    await visible(button(page, 'Ciro Usado'));
    assert.deepEqual(await page.locator('.day-counts strong').allTextContents(), ['4', '4', '4']);
    await click(page, 'Bea');
    await click(page, 'Ana');
    await click(page, 'Dejar pendiente');
    await click(page, 'Añadir total');
    assert.equal(await page.locator('.ballot-ghosts').count(), 0);
    await total.fill('3');
    await click(page, 'Registrar votos');
    await visible(text(page, 'Empate'));
    assert.equal(await page.locator('.token .block').count(), 0);
    assert.equal(await button(page, 'Preparar ejecución').count(), 0);
    for (const name of ['Bea', 'Ana']) {
      assert.ok(await button(page, name).isDisabled());
      assert.equal(await button(page, name).locator('.seat-mark').count(), 2);
    }
    await noSecretDom(page, ['Espía', 'Monje', 'Criador de cuervos']);
    await noHorizontalScroll(page);
  } finally {
    await context.close();
  }
});

test('First-night answers use the role cards and reveal only the chosen information', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    await visible(page.getByText(/Aldeanos · 0 de 3/));
    for (const role of ['Lavandera', 'Cocinero', 'Empática', 'Envenenador', 'Diablillo']) await click(page, role);
    const plan = page.getByRole('group', { name: 'Lavandera', exact: true });
    const answer = plan.getByRole('group', { name: 'Información · Lavandera' });
    await visible(answer);
    assert.equal(await answer.locator('.bluff-slots button').count(), 3);
    await answer.getByRole('button', { name: 'Mostrar', exact: true }).click();
    await visible(answer.getByText(/Puede ser veraz si señalas a ese personaje/).first());
    await answer.locator('.role-card').filter({ hasText: 'Cocinero' }).click();
    await visible(answer.getByRole('button', { name: 'Y también a', exact: true }));
    await visible(page.getByText(/Lavandera · falta 1 personaje por señalar/));
    assert.ok(await button(page, 'Reparto físico').isDisabled());
    await visible(answer.getByRole('button', { name: 'Señalar a', exact: true }).getByText('Cocinero', { exact: true }));
    await click(plan, 'Decidir de noche');
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Reparto físico') && !button.disabled));
    assert.ok(await button(page, 'Reparto físico').isEnabled());
    await choosePrepared(plan, 'Lavandera', 'Mostrar', 'Cocinero');
    await choosePrepared(plan, 'Lavandera', 'Y también a', 'Diablillo');
    await noHorizontalScroll(page);
    await click(page, 'Reparto físico');
    for (const role of ['Lavandera', 'Cocinero', 'Empática', 'Envenenador']) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Ana');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Ana'));
    assert.deepEqual(await page.locator('.night-targets li strong').allTextContents(), ['Bea', 'Eva']);
    const cards = page.locator('.answer-option.role-card');
    assert.equal(await cards.filter({ hasText: 'Cocinero' }).getAttribute('aria-pressed'), 'true');
    await visible(cards.filter({ hasText: 'Cocinero' }).getByText('Veraz', { exact: true }));
    const falseCard = cards.filter({ hasText: 'Empática' });
    await visible(falseCard.getByText('Falsa', { exact: true }));
    await visible(falseCard.getByText('Aldeano', { exact: true }));
    await visible(falseCard.locator('.role-icon'));
    await noHorizontalScroll(page);
    await falseCard.click();
    await click(page, 'Restaurar plan');
    assert.ok(await button(page, 'Restaurar plan').isDisabled());
    await falseCard.click();
    await click(page, 'Mostrar · Bea · Eva');
    await visible(heading(page, 'Empática'));
    await noSecretDom(page, ['Veraz', 'Falsa', 'Cocinero', 'Diablillo', 'Ana', 'Dani']);
    await click(page, 'Volver al narrador');
    await page.reload();
    await unlock(page);
    await visible(falseCard);
    assert.equal(await falseCard.getAttribute('aria-pressed'), 'true');
  } finally {
    await context.close();
  }
});

test('Poisoning the Recluse invalidates a prepared zero and a planned Minion registration', async () => {
  const context = await browser.newContext({ viewport: phone, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva', 'Fran']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    const roles = ['Bibliotecario', 'Investigador', 'Cocinero', 'Recluso', 'Envenenador', 'Diablillo'];
    for (const role of roles) await click(page, role);
    await choosePrepared(page.getByRole('group', { name: 'Bibliotecario', exact: true }), 'Bibliotecario', 'Mostrar', '0 forasteros');
    const investigator = page.getByRole('group', { name: 'Investigador', exact: true });
    await choosePrepared(investigator, 'Investigador', 'Mostrar', 'Barón');
    await choosePrepared(investigator, 'Investigador', 'Y también a', 'Envenenador');
    await click(page, 'Reparto físico');
    for (const role of roles.slice(0, -1)) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Dani');
    await click(page, 'Siguiente');
    const warning = page.getByText(/La respuesta preparada ya no es válida/);
    await visible(warning);
    await visible(text(page, 'Bolsa · 0 forasteros'));
    assert.ok(await button(page, 'Registrar con avisos').isDisabled());
    await click(page, 'Omitir');
    await visible(heading(page, 'Bea'));
    await visible(warning);
    assert.equal(await page.locator('.answer-option[aria-pressed=true]').count(), 0);
    assert.equal(await page.locator('.step-panel').getByRole('button', { name: /^Mostrar/ }).count(), 0);
    await page.locator('.answer-option').filter({ hasText: 'Envenenador' }).click();
    await visible(button(page, 'Mostrar · Dani · Eva'));
  } finally {
    await context.close();
  }
});

test('A poisoned prepared recipient is warned before waking and their original clue remains recoverable', async t => {
  const page = await browser.newPage({ viewport: phone, ...touch });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await setupTable(page, 'tb', ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva'],
    ['Lavandera', 'Cocinero', 'Empática', 'Envenenador', 'Diablillo']);
  const plan = page.getByRole('group', { name: 'Lavandera', exact: true });
  await choosePrepared(plan, 'Lavandera', 'Mostrar', 'Cocinero');
  await choosePrepared(plan, 'Lavandera', 'Y también a', 'Diablillo');
  await click(page, 'Reparto físico');
  for (const role of ['Lavandera', 'Cocinero', 'Empática', 'Envenenador']) await click(page, role);
  await click(page, 'Empezar la primera noche');
  await click(page, 'Ana');
  await click(page, 'Siguiente');
  await visible(heading(page, 'Ana'));
  await visible(page.getByText(/estado cambió desde la preparación.*antes de despertar/));
  assert.equal(await page.locator('.night-index').count(), 0);
  assert.equal(await page.locator('.step-panel .place small').count(), 0);
  await visible(page.getByText(/Está bajo veneno/));
  const falseCard = page.locator('.answer-option.role-card').filter({ hasText: 'Empática' });
  await visible(falseCard.getByText('Falsa', { exact: true }));
  await page.evaluate(() => { Math.random = () => 0.9999; });
  await click(page, 'Al azar');
  assert.ok(await button(page, 'Restaurar plan').isEnabled());
  await click(page, 'Restaurar plan');
  assert.equal(await page.locator('.answer-option.role-card').filter({ hasText: 'Cocinero' }).getAttribute('aria-pressed'), 'true');
  await falseCard.click();
  await click(page, 'Mostrar · Bea · Eva');
  await visible(heading(page, 'Empática'));
  await noSecretDom(page, ['Cocinero', 'Lavandera', 'Veneno', 'estado cambió']);
});

test('Snitch can copy the demon bluffs before the physical draw', async t => {
  const page = await browser.newPage({ viewport: phone, ...touch });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  await page.goto(url);
  await click(page, 'Biblioteca de guiones');
  await click(page, 'Modificar copia de Trouble Brewing');
  await page.getByLabel('Nombre del guion').fill('Prueba de buchón');
  await page.getByLabel('Buscar personaje', { exact: true }).fill('snitch');
  await click(page, 'Buchón');
  await click(page, 'Guardar copia');
  await click(page, 'Inicio de App on the Clocktower');
  await click(page, 'Nueva partida');
  await click(page, 'Pegar lista');
  await page.getByLabel('Nombres en orden de asiento').fill('Ana, Bea, Ciro, Dani, Eva, Fran, Gabi, Hugo');
  await click(page, 'Agregar lista · 8');
  await click(page, 'Crear partida');
  await click(page, 'Elegir bolsa');
  for (const role of ['Cocinero', 'Empática', 'Monje', 'Soldado', 'Alcalde', 'Buchón', 'Envenenador', 'Diablillo']) await click(page, role);
  const demon = page.getByRole('group', { name: 'Coartadas del demonio' });
  const minions = page.getByRole('group', { name: 'Coartadas de los esbirros' });
  await visible(demon);
  await visible(minions);
  const names = scope => scope.locator('.bluff-slots button > span:not(.role-icon)').allTextContents();
  const original = await names(demon);
  await click(page, 'Copiar demonio');
  await page.waitForFunction(expected => {
    const group = document.querySelector('[aria-label="Coartadas de los esbirros"]');
    return JSON.stringify([...group.querySelectorAll('.bluff-slots button > span:not(.role-icon)')].map(el => el.textContent)) === JSON.stringify(expected);
  }, original);
  assert.deepEqual(await names(minions), original);
});

test('The Librarian remains marked as awake while choosing targets and distinguishes real Outsiders from Spy registration', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva', 'Gabi']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    for (const role of ['Bibliotecario', 'Sepulturero', 'Cocinero', 'Santo', 'Espía', 'Diablillo']) await click(page, role);
    await click(page, 'Reparto físico');
    for (const role of ['Bibliotecario', 'Sepulturero', 'Cocinero', 'Santo', 'Espía']) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Ana'));
    await click(page, 'Bea');
    await click(page, 'Eva');
    const awake = page.locator('.place.awake');
    assert.equal(await awake.count(), 1);
    assert.equal(await awake.getAttribute('aria-label'), 'Ana');
    assert.equal(await awake.locator('.token').evaluate(token => getComputedStyle(token).outlineStyle), 'dashed');
    assert.equal(await button(page, 'Bea').getAttribute('aria-pressed'), 'true');
    assert.equal(await button(page, 'Eva').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('.night-targets li strong').allTextContents(), ['Bea', 'Eva']);
    assert.equal(await page.locator('.answer-option .registration').count(), 4);
    assert.equal(await page.locator('.answer-option .truthful').count(), 0);

    await click(page, 'Bea');
    await click(page, 'Dani');
    const saint = page.locator('.answer-option').filter({ hasText: 'Santo' });
    await visible(saint.getByText('Veraz', { exact: true }));
    await visible(page.locator('.answer-option').filter({ hasText: 'Mayordomo' }).getByText('Falsa por registro', { exact: true }));
    await saint.click();
    await page.getByText('Detalles privados de las personas señaladas').click();
    await visible(page.locator('.night-targets').getByText('Coincide con el personaje real', { exact: true }));
    await noHorizontalScroll(page);
  } finally {
    await context.close();
  }
});

test('The public day records a Slayer declaration and its outcome without revealing characters', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    for (const role of ['Cazador', 'Monje', 'Criador de cuervos', 'Espía', 'Diablillo']) await click(page, role);
    await click(page, 'Reparto físico');
    for (const role of ['Cazador', 'Monje', 'Criador de cuervos', 'Espía']) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Siguiente');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    const dialog = page.getByRole('dialog', { name: 'Disparo' });
    async function shoot(from) {
      await click(page, 'Disparo');
      await visible(dialog);
      assert.equal(await dialog.locator('.role-icon, .with-roles').count(), 0);
      await click(dialog, from);
      await click(dialog, 'Eva');
      await click(dialog, 'Registrar disparo');
    }
    await shoot('Bea');
    await visible(dialog.getByText('El disparo no causó una muerte.', { exact: true }));
    await click(dialog, 'Volver al día');
    await visible(page.getByRole('timer'));
    await click(page, 'Abrir nominaciones');
    await shoot('Ana');
    await visible(dialog.getByText('Eva murió.', { exact: true }));
    await noSecretDom(page, ['Cazador', 'Diablillo', 'Monje', 'Roles y estados']);
    await click(dialog, 'Volver al día');
    await visible(button(page, 'Eva Disponible'));
    assert.ok(await button(page, 'Eva').isDisabled());
    await noHorizontalScroll(page);
  } finally {
    await context.close();
  }
});

test('Confirming a nomination against the Virgin immediately executes the Townsfolk before any votes', async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, ...touch });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url);
    await click(page, 'Nueva partida');
    for (const name of ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    for (const role of ['Cocinero', 'Virgen', 'Soldado', 'Espía', 'Diablillo']) await click(page, role);
    await click(page, 'Reparto físico');
    for (const role of ['Cocinero', 'Virgen', 'Soldado', 'Espía']) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await click(page, 'Abrir nominaciones');
    await click(page, 'Ana');
    await click(page, 'Bea');
    assert.equal(await page.getByLabel('Total de votos', { exact: true }).count(), 0);
    await visible(text(page, 'Ana murió en la ejecución.'));
    await visible(text(page, 'Interrumpida'));
    assert.equal(await page.getByLabel('Total de votos', { exact: true }).count(), 0);
    assert.equal(await button(page, 'Registrar votos').count(), 0);
    assert.equal(await button(page, 'Registrar nominación').count(), 0);
    await visible(button(page, 'Ana Disponible'));
    await noSecretDom(page, ['Virgen', 'Cocinero']);
    await click(page, 'Deshacer nominación');
    await visible(button(page, 'Ana'));
    assert.ok(await button(page, 'Ana').isEnabled());
    await noHorizontalScroll(page);
  } finally {
    await context.close();
  }
});

test('A Spy can optionally register as Townsfolk before an automatic Virgin nomination', async t => {
  const page = await browser.newPage({ viewport: phone, ...touch });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await setupTable(page, 'tb', ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva'],
    ['Cocinero', 'Virgen', 'Soldado', 'Espía', 'Diablillo']);
  await click(page, 'Reparto físico');
  for (const role of ['Espía', 'Virgen', 'Cocinero', 'Soldado']) await click(page, role);
  await click(page, 'Empezar la primera noche');
  await click(page, 'Amanecer');
  await click(page, 'Mostrar mesa pública');
  await click(page, 'Vista privada');
  await click(page, 'Abrir nominaciones');
  await click(page, 'Ana');
  await page.getByLabel('El Espía registra como aldeano').check();
  await click(page, 'Bea');
  await visible(text(page, 'Ana murió en la ejecución.'));
  assert.equal(await page.getByLabel('Total de votos', { exact: true }).count(), 0);
  await click(page, 'Ocultar grimorio');
  await noSecretDom(page, ['Espía', 'Virgen']);
});

test('Script copies, drafts, imports and exports survive offline across mobile and desktop', { timeout: 45000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 320, height: 780 }, ...touch });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    await page.goto(url);
    await visible(page.locator('.offline-link.ready'));
    await context.setOffline(true);
    await click(page, 'Biblioteca de guiones');
    await click(page, 'Modificar copia de Trouble Brewing');
    await page.getByLabel('Nombre del guion').fill('Campanario');
    const search = page.getByLabel('Buscar personaje', { exact: true });
    await search.fill('Zombuul');
    await click(page, 'Zombuul');
    await search.fill('poisoner');
    await click(page, 'Envenenador');
    await noHorizontalScroll(page);
    await page.reload();
    await click(page, 'Biblioteca de guiones');
    await click(page, 'Continuar edición');
    assert.equal(await page.getByLabel('Nombre del guion').inputValue(), 'Campanario');
    await search.fill('witch');
    await click(page, 'Bruja');
    await click(page, 'Guardar copia');
    await visible(button(page, 'Ver Campanario'));
    await click(page, 'Ver Campanario');
    await search.fill('Zombuul');
    await visible(page.locator('.guide-row').filter({ hasText: 'Zombuul' }));
    await select(page, 'Contenido de la guía', 'order');
    await visible(page.locator('.reference-order').getByText('Zombuul'));
    await click(page, 'Cerrar');
    await click(page, 'Ver Trouble Brewing');
    await search.fill('Zombuul');
    await visible(page.getByText(/Sin coincidencias/));
    await click(page, 'Cerrar');
    const file = page.waitForEvent('download');
    await click(page, 'Exportar Campanario');
    const download = await file;
    assert.equal(download.suggestedFilename(), 'Campanario.json');
    const source = await download.path();
    await page.setViewportSize({ width: 1366, height: 820 });
    await page.getByLabel('Archivo de guion').setInputFiles(source);
    await visible(heading(page, 'Crear guion'));
    assert.equal(await page.getByLabel('Nombre del guion').inputValue(), 'Campanario · 2');
    await click(page, 'Guardar como nuevo');
    await click(page, 'Eliminar Campanario');
    await click(page, 'Eliminar guion');
    await hidden(button(page, 'Ver Campanario'));
    await visible(button(page, 'Ver Campanario · 2'));
    await page.getByLabel('Archivo de guion').setInputFiles({ name: 'fallo.json', mimeType: 'application/json', buffer: Buffer.from('["bad_input"]') });
    await visible(page.getByText(/Personaje desconocido/));
    await click(page, 'Inicio de App on the Clocktower');
    await click(page, 'Nueva partida');
    assert.equal(await page.getByLabel('Guion', { exact: true }).locator('option:checked').textContent(), 'Campanario · 2');
    for (const name of ['Ana','Beto','Ciro','Dina','Eva']) await addPlayer(page, name);
    await click(page, 'Crear partida');
    await click(page, 'Elegir bolsa');
    assert.ok(!await button(page, 'Envenenador').count());
    await visible(button(page, 'Zombuul'));
    await visible(button(page, 'Bruja'));
    await noHorizontalScroll(page);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

async function setupTable(page, edition, names, roles) {
  await page.goto(url);
  await click(page, 'Nueva partida');
  await select(page, 'Guion', edition);
  for (const name of names) await addPlayer(page, name);
  await click(page, 'Crear partida');
  await click(page, 'Elegir bolsa');
  for (const role of roles) await click(page, role);
}

test('The Lunatic token uses cards and can return to the in-play Demon', async t => {
  const page = await browser.newPage({ viewport: phone, ...touch });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await setupTable(page, 'bmr', ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva', 'Fran'],
    ['Abuela', 'Marinero', 'Doncella', 'Lunático', 'Asesino', 'Po']);
  await chooseRole(page, 'Ficha del Lunático', 'Pukka');
  await visible(page.getByText('Quien saque esa ficha será el Lunático.'));
  await click(page, 'Usar demonio en juego');
  await visible(page.getByText(/Quien saque Lunático será el demonio real/));
  await click(page, 'Reparto físico');
  await visible(heading(page, 'Ana'));
});

test('Bad Moon Rising keeps Grandma’s setup private and supports a mid-game Traveller and exile on a phone', { timeout: 45000 }, async () => {
  const page = await browser.newPage({ viewport: phone, ...touch });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    const roles = ['Abuela', 'Marinero', 'Doncella', 'Asesino', 'Po'];
    await setupTable(page, 'bmr', ['Ana','Bea','Ciro','Dani','Eva'], roles);
    await chooseRole(page, 'Nieto de la Abuela', 'Doncella');
    await click(page, 'Reparto físico');
    for (const role of roles.slice(0, -1)) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await visible(heading(page, 'Bea'));
    await click(page, 'Pasar al jugador');
    await visible(page.locator('.reveal'));
    await noSecretDom(page, roles);
    await click(page, 'Dani');
    await click(page, 'Volver al narrador');
    await select(page, 'Quién queda ebrio', await page.getByLabel('Quién queda ebrio').locator('option').last().getAttribute('value'));
    await click(page, 'Siguiente');
    await visible(heading(page, 'Ana'));
    assert.equal(await button(page, 'Ciro').getAttribute('aria-pressed'), 'true');
    await page.locator('.show-card').click();
    await visible(page.locator('.reveal'));
    await noSecretDom(page, ['Abuela','Marinero','Dani','Eva','Asesino']);
    await visible(heading(page, 'Doncella'));
    await visible(text(page, 'Ciro'));
    await click(page, 'Volver al narrador');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Ciro'));
    await click(page, 'Ana');
    await click(page, 'Bea');
    await visible(page.locator('.clue-choices').getByText('2'));
    await click(page, 'Siguiente');
    await click(page, 'Grimorio');
    await click(page, 'Agregar viajero');
    await page.getByLabel('Nombre', { exact: true }).fill('Vera');
    await select(page, 'Viajero', 'matron');
    await click(page, 'Sentar viajero');
    await visible(page.locator('.traveller-row'));
    await noHorizontalScroll(page);
    await click(page, 'Asistente nocturno');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await visible(heading(page, 'Día 1'));
    await noSecretDom(page, [...roles, 'Vínculo con Ciro']);
    await click(page, 'Exilio');
    await page.getByLabel('Apoyos').fill('3');
    await click(page, 'Registrar apoyos');
    await visible(heading(page, 'Votos fantasma'));
    await visible(button(page, 'Abrir nominaciones'));
    await noHorizontalScroll(page);
    await page.reload();
    await visible(heading(page, 'Día 1'));
    await noSecretDom(page, roles);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('Sects & Violets enforces false answers, keeps Savant clues private and carries Juggler guesses into night two', { timeout: 45000 }, async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 795 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    const roles = ['Relojero', 'Erudito', 'Malabarista', 'Bruja', 'Vortox'];
    await setupTable(page, 'snv', ['Ana','Bea','Ciro','Dani','Eva'], roles);
    await click(page, 'Reparto físico');
    for (const role of roles.slice(0, -1)) await click(page, role);
    await click(page, 'Empezar la primera noche');
    await visible(heading(page,'Dani'));
    await click(page, 'Ana');
    await click(page, 'Siguiente');
    await visible(heading(page, 'Ana'));
    await visible(page.getByText(/Vortox activo/));
    assert.deepEqual(await page.locator('.clue-choices button').allTextContents(), ['2']);
    await click(page, 'Registrar con avisos');
    await click(page, 'Amanecer');
    await click(page, 'Mostrar mesa pública');
    await visible(heading(page, 'Día 1'));
    assert.equal(await button(page, 'Disparo').count(), 0);
    await noSecretDom(page, roles);
    await click(page, 'Vista privada');
    await page.locator('.ability-choice').filter({ hasText: 'Erudito' }).click();
    await page.getByLabel('Primera afirmación').fill('Secreto uno');
    await page.getByLabel('Segunda afirmación').fill('Secreto dos');
    await click(page, 'Mostrar respuesta');
    await visible(heading(page, 'Tus dos pistas'));
    await noSecretDom(page, [...roles, 'Bea', 'Vortox activo. Las dos afirmaciones deben ser falsas.']);
    await visible(text(page, 'Secreto uno'));
    await click(page, 'Volver al narrador');
    await click(page, 'Registrar habilidad');
    await hidden(page.locator('dialog'));
    await page.locator('.ability-choice').filter({ hasText: 'Malabarista' }).click();
    await click(page, 'Añadir apuesta');
    await page.getByLabel('Persona 1', { exact: true }).selectOption({ label: 'Eva' });
    await select(page, 'Personaje 1', 'vortox');
    await click(page, 'Registrar habilidad');
    await hidden(page.locator('dialog'));
    await click(page, 'Ocultar grimorio');
    await noSecretDom(page, [...roles, 'Secreto uno', 'Secreto dos']);
    await click(page, 'Abrir nominaciones');
    await click(page, 'Ana');
    await click(page, 'Bea');
    await visible(heading(page, 'Votos fantasma'));
    await page.getByLabel('Total de votos', { exact: true }).fill('3');
    await click(page, 'Registrar votos');
    await click(page, 'Preparar ejecución');
    await click(page, 'Registrar ejecución');
    await click(page, 'Cerrar el día');
    await click(page, 'Empezar la noche');
    await visible(heading(page, 'Noche 2'));
    await click(page, 'Orden nocturno');
    await page.locator('.night-item').filter({ hasText: 'Malabarista' }).click();
    await visible(heading(page, 'Ciro'));
    assert.deepEqual(await page.locator('.clue-choices button').allTextContents(), ['0']);
    await noHorizontalScroll(page);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('Blocked storage and interrupted saves offer retry without publishing uncommitted changes', { timeout: 30000 }, async t => {
  const context = await browser.newContext({ viewport: phone });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      if (args[0] === 'la-vigilia') {
        IDBFactory.prototype.open = open;
        throw new DOMException('denied', 'SecurityError');
      }
      return open.apply(this, args);
    };
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite' && args[2]) throw new TypeError('unsupported transaction options');
      return tx.apply(this, args);
    };
  });
  await page.goto(url);
  await visible(page.getByText(/El navegador bloqueó el almacenamiento local/));
  await click(page, 'Recargar datos');
  await visible(heading(page, 'App on the Clocktower'));
  await click(page, 'Nueva partida');
  for (const name of ['Ada', 'Bea', 'Cris', 'Dani', 'Edu']) await addPlayer(page, name);
  await click(page, 'Crear partida');
  await visible(heading(page, 'Preparar la mesa'));
  await click(page, 'Elegir bolsa');
  await visible(button(page, 'Monje'));
  await page.evaluate(() => {
    const write = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name !== 'registro') return write.apply(this, args);
      IDBObjectStore.prototype.put = write;
      throw new DOMException('disk full', 'QuotaExceededError');
    };
  });
  await click(page, 'Monje');
  await visible(page.getByText(/Falta espacio/));
  assert.equal(await button(page, 'Monje').getAttribute('aria-pressed'), 'false');
  await click(page, 'Recargar datos');
  await hidden(page.getByText(/Falta espacio/));
  await click(page, 'Monje');
  await visible(page.getByRole('button', { name: 'Monje', exact: true, pressed: true }));
  await page.evaluate(() => {
    localStorage.setItem('vigilia/script-draft', JSON.stringify({ name: 'Nueva copia' }));
    localStorage.setItem('vigilia/night/otro/1/otro', 'other');
    const request = indexedDB.open('la-vigilia');
    return new Promise(resolve => {
      request.onsuccess = () => {
        const db = request.result;
        const book = db.transaction('registro').objectStore('registro').get('grimorio');
        book.onsuccess = () => {
          const key = 'vigilia/night/' + book.result.games[0].id + '/1/custom';
          localStorage.setItem(key, 'private');
          db.close();
          resolve();
        };
      };
    });
  });
  await click(page, 'Abandonar preparación');
  await click(page, 'Confirmar cierre');
  await hidden(button(page, 'Confirmar cierre'));
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('vigilia/')).sort()),
    ['vigilia/night/otro/1/otro', 'vigilia/script-draft']);
  assert.deepEqual(errors, []);
});

test('Bulk seating, drag, night shortcuts, manual reveals and private ballots work together', { timeout: 45000 }, async t => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 910 } });
  t.after(() => page.close());
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.goto(url);
  await click(page, 'Nueva partida');
  await select(page, 'Guion', 'snv');
  await click(page, 'Pegar lista');
  const paste = page.getByLabel('Nombres en orden de asiento');
  await paste.fill('Ada, Bea, ADA');
  await visible(page.getByText(/La lista repite/));
  await paste.fill('Ada, Bea\nCiro, Dani, Eva');
  await click(page, 'Agregar lista · 5');
  await click(page, 'Crear partida');
  const order = () => page.locator('.place').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
  await button(page, 'Ada').dragTo(button(page, 'Bea'));
  await visible(page.locator('.place').first().filter({ hasText: 'Bea' }));
  assert.deepEqual(await order(), ['Bea', 'Ada', 'Ciro', 'Dani', 'Eva']);
  await click(page, 'Deshacer');
  await click(page, 'Deshacer acción');
  await visible(page.locator('.place').first().filter({ hasText: 'Ada' }));
  await click(page, 'Elegir bolsa');
  const roles = ['Relojero', 'Florista', 'Pregonero', 'Bruja', 'Vortox'];
  for (const role of roles) await click(page, role);
  await click(page, 'Reparto físico');
  for (const role of roles.slice(0, -1)) await click(page, role);
  await click(page, 'Empezar la primera noche');
  await visible(heading(page, 'Dani'));
  await page.keyboard.press('ArrowRight');
  await visible(heading(page, 'Ada'));
  await page.keyboard.press('ArrowLeft');
  await visible(heading(page, 'Dani'));
  assert.equal(await page.locator('.night-index, progress[aria-label="Progreso de la noche"]').count(), 0);
  await click(page, 'Orden nocturno');
  await click(page, 'Añadir paso');
  await page.getByLabel('Nombre del paso').fill('Acuerdo privado');
  await click(page.getByRole('dialog'), 'Añadir paso');
  await visible(heading(page, 'Acuerdo privado'));
  await text(page, 'Nota privada').first().click();
  await page.getByLabel('Texto para mostrar').fill('El pozo está vacío');
  await page.getByLabel('Nota privada').fill('Solo para el narrador');
  await page.keyboard.press('ArrowLeft');
  await click(page, 'Mostrar · El pozo está vacío');
  await visible(heading(page, 'El pozo está vacío'));
  await noSecretDom(page, [...roles, 'Acuerdo privado', 'Solo para el narrador']);
  await click(page, 'Volver al narrador');
  await click(page, 'Siguiente');
  await visible(heading(page, 'Dani'));
  await click(page, 'Amanecer');
  await click(page, 'Mostrar mesa pública');
  await click(page, 'Vista privada');
  await click(page, 'Abrir nominaciones');
  await click(page, 'Dani');
  await click(page, 'Ada');
  await page.getByLabel('Contar por persona').check();
  for (const name of ['Bea', 'Dani', 'Eva']) await click(page, name);
  await visible(text(page, 'Total · 3 votos'));
  await click(page, 'Registrar votos');
  await visible(text(page, 'Votaron · Bea, Dani, Eva'));
  await click(page, 'Ocultar grimorio');
  await visible(text(page, '3 votos'));
  await noSecretDom(page, [...roles, 'Votaron · Bea, Dani, Eva', 'Acuerdo privado', 'Solo para el narrador']);
  assert.deepEqual(errors, []);
});


test('External nominations, manual execution, undo and another game with the same group', async () => {
  const page = await browser.newPage({ viewport: { width: 1366, height: 845 } });
  page.setDefaultTimeout(4000);
  try {
    const { book, next } = quizTable('tb', ['imp', 'spy', 'chef', 'monk', 'soldier']);
    book.sessions[0].date = '2026-12-25';
    next();
    await openBook(page, book);
    await click(page, 'Ejecución manual');
    await select(page, 'Persona ejecutada', 'p2');
    await click(page, 'Registrar ejecución');
    await visible(text(page, 'Registró ejecución. Jugador 3 murió.'));
    assert.equal(await page.locator('.nomination-row').count(), 0);
    await click(page, 'Deshacer');
    await click(page, 'Deshacer acción');
    await click(page, 'Abrir nominaciones');
    await click(page, 'Jugador 1');
    await click(page, 'Jugador 2');
    await click(page, 'Omitir recuento');
    await page.getByLabel('Solo registrar nominaciones').check();
    await click(page, 'Jugador 2');
    await click(page, 'Jugador 3');
    await click(page, 'Jugador 3');
    await click(page, 'Jugador 4');
    await visible(page.locator('.nomination-row').nth(2));
    assert.equal(await page.locator('.nomination-row').filter({ hasText: 'Recuento externo' }).count(), 3);
    assert.equal(await button(page, 'Registrar votos').count(), 0);
    await click(page, 'Ocultar grimorio');
    await page.reload();
    await visible(button(page, 'Ejecución manual'));
    await noSecretDom(page, ['Espía', 'Monje']);
    await click(page, 'Cerrar el día');
    assert.equal(await page.getByText(/total de votos pendiente/).count(), 0);
    await click(page, 'Volver');
    await click(page, 'Ejecución manual');
    await select(page, 'Persona ejecutada', 'p3');
    await click(page, 'Registrar ejecución');
    await visible(text(page, 'Registró ejecución. Jugador 4 murió.'));
    await click(page, 'Terminar partida');
    await click(page, 'Confirmar cierre');
    await click(page, 'Otra partida en esta sesión');
    await page.getByLabel('Jugador 4', { exact: true }).uncheck();
    await addPlayer(page, 'Nueva');
    await click(page, 'Crear partida');
    await visible(heading(page, 'Preparar la mesa'));
    assert.equal(await button(page, 'Jugador 4').count(), 0);
    await click(page, 'Jugador 1');
    await click(page, 'Nueva');
    await visible(page.locator('.place').first().filter({ hasText: 'Nueva' }));
    await click(page, 'Abandonar preparación');
    await click(page, 'Confirmar cierre');
    await click(page, 'Otra partida en esta sesión');
    assert.equal(await page.getByLabel('Jugador 4', { exact: true }).isChecked(), false);
    await click(page, 'Todo el grupo · 6');
    assert.equal(await page.getByLabel('Jugador 4', { exact: true }).isChecked(), true);
    await noHorizontalScroll(page);
    await click(page, 'Cancelar');
    await click(page, 'Inicio');
    await click(page.locator('.home-grid'), 'Sesiones');
    await click(page, 'Exportar sesión');
    const download = page.waitForEvent('download');
    await click(page, 'Descargar ZIP');
    assert.match((await download).suggestedFilename(), /^clocktower-sesion-.*\.zip$/);
    await text(page, 'Historial de la sesión · 2').click();
    assert.equal(await page.locator('.list-row').count(), 2);
  } finally {
    await page.close();
  }
});
