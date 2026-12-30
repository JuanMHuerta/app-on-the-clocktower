# App on the Clocktower

**A Spanish-language Storyteller companion for in-person Blood on the Clocktower games.**

[Open the app](https://juanmhuerta.github.io/app-on-the-clocktower/) · [Artwork notes](docs/artwork.md) · [Edition references](docs/editions.md)

![A moonlit village and clock tower](public/village.webp)

Prepare the bag, record physical token draws, and keep the grimoire close at hand throughout the game. This is an independent fan project: the Storyteller makes the final call on abilities and unusual interactions.

## At the table

- Set up players and characters using the three base scripts or a custom script, with a wider character catalogue for reference.
- Follow night prompts, track conditions and reminders, and manage nominations, votes, executions, and day actions.
- Enter vote totals with optional ghost tracking, skip a count with **Omitir recuento**, or use **Solo registrar nominaciones** for consecutive nominations. Choose **Ejecución manual** to record the outcome directly.
- Select **Otra partida en esta sesión** after a game to reuse the last table. Adjust who plays, then swap or move seats before preparing a fresh bag.
- Review history and statistics, undo changes, and export a game, a session or all local data as JSON and CSV files. Exports include setup, seating and role snapshots, votes, executions, deaths, actions, reveals and the audit trail. Older games may lack some fields.
- Install the app from a supported browser and use it offline after its first successful load.

Game data stays in the browser on that device; it is not synchronized and may be lost when browser data is cleared. Exports contain private player and grimoire information, so keep them secure. Wait for **Disponible sin conexión** before going offline.

## Run locally

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

For a production build, run `npm run build` and `npm run preview`. The app is built with React and Vite and can be served from a root or subdirectory. Pushing to `main` runs the checks and deploys to GitHub Pages through [GitHub Actions](.github/workflows/pages.yml).

## Verify

```sh
npm run check
```

This runs the unit and browser tests. Browser tests require Chrome or Chromium; set `CHROME_BIN` if it is not at `/usr/bin/google-chrome` or installed through Playwright.

## License and attribution

Application code is copyright © 2026 JuanMHuerta and is available under the [GNU General Public License, version 3](LICENSE). Blood on the Clocktower, its characters, and related trademarks belong to The Pandemonium Institute. This fan-made companion is not affiliated with or endorsed by the publisher. Consult the official rules and almanacs for authoritative rulings.
