# App on the Clocktower

An unofficial Spanish-language Storyteller companion for in-person games of Blood on the Clocktower. It helps prepare the bag, record physical token draws, manage the grimoire, and guide nights and days.

The app includes the three base scripts, a wider character catalogue, custom scripts, local history, and undo. It works offline after its first successful load and can be installed from a supported browser. The Storyteller remains responsible for judging abilities and unusual interactions.

**[Open the app](https://juanmhuerta.github.io/app-on-the-clocktower/)**

## Run locally

Node.js 22.12 or newer is required.

```sh
npm ci
npm run dev
```

For an offline-capable local build, run `npm run build` followed by `npm run preview`. Wait for **Disponible sin conexión** before going offline. Data is stored in the browser on each device. It is not synchronized and can be lost if browser data is cleared.

## Verify

```sh
npm run check
```

This runs the unit and browser tests. Browser tests need Chrome or Chromium. Set `CHROME_BIN` if it is not at `/usr/bin/google-chrome` or installed through Playwright.

## License and attribution

The original application code is available under the [MIT License](LICENSE). Blood on the Clocktower, its characters, and related trademarks belong to The Pandemonium Institute. This project is an independent fan-made companion and is not affiliated with or endorsed by the publisher. See [artwork notes](docs/artwork.md) for the generated script illustrations.
