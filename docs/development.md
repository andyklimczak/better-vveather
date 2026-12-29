# Development and testing

Use Node.js 22 and npm. From the repository root, install dependencies and start WXT in development mode:

```sh
npm ci
npm run dev          # Chrome
npm run dev:firefox  # Firefox
```

## Load in Chrome

From the repository root, run `npm ci` and `npm run build`. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `.output/chrome-mv3`.

## Verify changes

```sh
npm ci
npm run lint
npm run compile
npm run test:unit
npm run build
npm run build:firefox
npx playwright install --with-deps chromium firefox
npm test
```

The unit tests check forecast windows, URL parameters, weather labels, and icon selection. Playwright tests both built popups and Options pages in Chromium and Firefox using mocked extension storage and weather data. Neither suite calls the live weather API or publishes the extension.

`npm run compile` uses the native TypeScript 7 compiler (`@typescript/native`). The separate `typescript` dependency stays on TypeScript 5 for the ESLint parser’s JavaScript API and peer dependency.

## Updating the icon

The README and default extension icon share the artwork in `assets/icon.svg`. After editing it, regenerate the bundled PNGs with `rsvg-convert`:

```sh
for size in 16 32 48 96 128; do
  rsvg-convert -w "$size" -h "$size" -o "public/icon/$size.png" assets/icon.svg
done
```

## Dependency updates

[Dependabot](../.github/dependabot.yml) checks npm and GitHub Actions dependencies. The [auto-merge workflow](../.github/workflows/dependabot-automerge.yml) can squash-merge verified patch and minor updates once the PR is up to date with `master` and the required `lint` CI job passes. Major and unclassified updates are reviewed manually.

The workflow reads `DEPENDABOT_AUTOMERGE_PAT` from the Actions and Dependabot secret stores. It does not check out or run code from the PR.
