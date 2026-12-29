// Original artwork. Run with npm run icons to render the launcher artwork
// at native sizes and keep the face inside the circular Android safe zone.
import { access } from 'node:fs/promises';
import { chromium } from 'playwright-core';

let executablePath = process.env.CHROME_BIN;
if (!executablePath) {
  try { await access('/usr/bin/google-chrome'); executablePath = '/usr/bin/google-chrome'; }
  catch { /* Fall back to Playwright's Chromium. */ }
}
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  for (const [file, size, scale] of [['192', 192, 1], ['512', 512, 1], ['apple', 180, .94], ['maskable', 512, .82]]) {
    const rose = Array.from({ length: 12 }, (_, i) => `
      <g transform="rotate(${30*i})">
        <path d="M0 -139v29" fill="none" stroke="#f8d493" stroke-width="8"/>
        ${i % 3 === 0 ? '<path d="M0 -221L20 -177L0 -149L-20 -177Z"/><path d="M0 -221L0 -149L-20 -177Z" fill="#ffdf9f"/>' : ''}
      </g>`).join('');
    const ticks = Array.from({ length: 60 }, (_, i) => i % 5 ? `<path d="M0 -140v10" transform="rotate(${i*6})"/>` : '').join('');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<!doctype html><body style="margin:0;background:#090f1d">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="-256 -256 512 512" style="display:block">
        <defs>
          <radialGradient id="night"><stop stop-color="#273f65"/><stop offset="1" stop-color="#090f1d"/></radialGradient>
          <linearGradient id="brass" x2="0.55" y2="1">
            <stop stop-color="#ffedb9"/><stop offset=".4" stop-color="#dfaf69"/>
            <stop offset=".65" stop-color="#ffe4a9"/><stop offset="1" stop-color="#c48f4e"/>
          </linearGradient>
        </defs>
        <rect x="-256" y="-256" width="512" height="512" fill="url(#night)"/>
        <g transform="scale(${scale})" fill="url(#brass)">
          <circle r="178" fill="none" stroke="url(#brass)" stroke-width="11"/>
          <circle r="154" fill="none" stroke="url(#brass)" stroke-width="4"/>
          <g stroke="#d6ab73" stroke-width="2.3">${ticks}</g>
          ${rose}
          <path d="M-79 -71L0 0L83 -104" stroke="#ffe1a2" stroke-width="19" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <circle r="22"/><circle r="7" fill="#986338"/>
          <path d="M0 38L7 66L33 73L7 80L0 108L-7 80L-33 73L-7 66Z"/>
        </g>
      </svg></body>`);
    await page.screenshot({ path: `public/clock-${file}.png` });
  }
} finally {
  await browser.close();
}
