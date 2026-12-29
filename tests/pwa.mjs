import assert from 'node:assert/strict';
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

async function run(t, check) {
  const tmp = await mkdtemp(join(tmpdir(), 'vigilia-pwa-'));
  const outDir = join(tmp, 'build');
  await cp(process.env.VIGILIA_DIST ?? 'dist', outDir, { recursive: true });
  const server = await preview({ build: { outDir }, base: '/narrador/', preview: { host: '127.0.0.1', port: 0 } });
  let executablePath = process.env.CHROME_BIN;
  if (!executablePath) {
    try { await access('/usr/bin/google-chrome'); executablePath = '/usr/bin/google-chrome'; }
    catch { /* Use the browser installed for Playwright. */ }
  }
  const context = await chromium.launchPersistentContext(join(tmp, 'profile'), {
    executablePath, args: ['--no-sandbox'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  t.after(async () => {
    await context.close();
    await server.close();
    await rm(tmp, { recursive: true, force: true });
  });
  const page = context.pages()[0] ?? await context.newPage();
  const errors = [];
  context.on('requestfailed', r => { if (!r.url().endsWith('/sw.js')) errors.push(r.url() + ' · ' + r.failure()?.errorText); });
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(7000);
  const root = `http://127.0.0.1:${server.httpServer.address().port}/narrador/`;
  await page.goto(root);
  await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector('.offline-link.ready'));
  await check({ context, page, root, outDir });
  assert.deepEqual(errors, []);
}

test('Installed scope, icons, startup and all shipped app assets work offline under a subdirectory', { timeout: 30000 }, async t => {
  await run(t, async ({ context, page, root }) => {
    const client = await context.newCDPSession(page);
    const manifest = await client.send('Page.getAppManifest');
    assert.deepEqual(manifest.errors, []);
    const data = JSON.parse(manifest.data);
    assert.equal(data.name, 'App on the Clocktower · Grimorio de mesa');
    assert.equal(data.short_name, 'App on the Clocktower');
    assert.equal(data.display, 'standalone');
    assert.equal(new URL(data.start_url, manifest.url).href, root);
    assert.equal(new URL(data.scope, manifest.url).href, root);
    assert.ok(data.icons.some(i => i.purpose === 'maskable'));
    const icons = await page.evaluate(async icons => Promise.all(icons.map(async icon => {
      const img = new Image();
      img.src = icon.src;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight].join('x');
    })), data.icons);
    assert.deepEqual(icons, data.icons.map(i => i.sizes));
    const status = await client.send('Page.getInstallabilityErrors');
    assert.deepEqual(status.installabilityErrors, []);
    const cache = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key =>
      (await (await caches.open(key)).keys()).map(r => r.url)))).flat());
    assert.ok(cache.every(url => url.startsWith(root)));
    for (const pattern of [/manifest\.webmanifest/, /editions\.webp/, /clock-maskable\.png/, /\.woff2/, /assets\/workbox-window/]) {
      assert.ok(cache.some(url => pattern.test(url)), 'Missing cached resource ' + pattern);
    }
    await context.setOffline(true);
    await page.reload();
    await page.locator('.offline-link.ready').waitFor();
    await page.getByRole('button', { name: 'Biblioteca de guiones' }).click();
    await page.getByText('Sects & Violets', { exact: true }).first().waitFor();
    await page.locator('.offline-link').click();
    await page.getByRole('dialog').getByText('Disponible sin conexión', { exact: true }).waitFor();
    await page.getByText('iPhone o iPad').click();
    assert.ok(await page.getByText(/En Safari/).isVisible());
    assert.ok(await page.evaluate(async () => {
      await document.fonts.ready;
      return document.fonts.check('1em "DM Sans"') && document.documentElement.scrollWidth <= innerWidth;
    }));
    const failures = await page.evaluate(async urls => (await Promise.all(urls.map(async url => {
      try {
        const response = await fetch(url.split('?')[0]);
        return response.ok ? null : url;
      } catch { return url; }
    }))).filter(Boolean), cache);
    assert.deepEqual(failures, []);
  });
});

test('A waiting worker leaves the open page intact until an explicit refresh', { timeout: 30000 }, async t => {
  await run(t, async ({ page, outDir }) => {
    const worker = join(outDir, 'sw.js');
    await writeFile(worker, (await readFile(worker, 'utf8')) + '\n// release two\n');
    await page.evaluate(async () => {
      window.vigiliaProbe = 'open';
      await (await navigator.serviceWorker.ready).update();
    });
    await page.waitForFunction(() => document.querySelector('.offline-link')?.textContent.includes('Actualización'));
    assert.equal(await page.evaluate(() => window.vigiliaProbe), 'open');
    await page.locator('.offline-link').click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Actualizar ahora' }).click(),
    ]);
    assert.equal(await page.evaluate(() => window.vigiliaProbe), undefined);
    await page.locator('.offline-link.ready').waitFor();
  });
});
