# Contributing

How to build, test and run the examples from a checkout of this repository. None of this is
needed to use the plugin, so it lives here rather than in the README, which is also the package's
page on npm. This file is not in the npm package.

## Node.js 20 or newer
Building and testing this repository needs Node.js 20 or newer; CI and publishing use Node 26.
On older versions the tools themselves fail:

* Node 16 and 18: `npm run build` fails, because `@rollup/plugin-terser` throws
  `crypto is not defined`.
* Node 16: `npm run typecheck` fails, because TypeScript 7's `tsc` cannot load.
* Node 18 and older: Playwright 1.66, which drives the browser tests, exits with "Playwright
  requires Node.js 20 or higher".

This applies only to working on the repository. Apps that install the package are not affected:
its `dist/` is plain ES2015 that a bundler reads like any other file, and bundling it with webpack
5 or esbuild works on Node 16, 18, 20, 22 and 24. The exception is `dist/index.node.mjs`, which
only Node's own `import` loads, and which uses top-level `await`, as Node 16 and later support. The
package declares no `engines` field.

## Building
```sh
npm install
npm run build    # rollup: dist/index.js, index.min.js, index.mjs and index.min.mjs, with source maps
npm run watch    # rebuild on every change to src/
```

Rollup builds `src/` twice into `dist/`: a UMD bundle, `index.js`, which loads from a plain
`<script>` tag, CommonJS or AMD, and an ES module, `index.mjs`, each with a minified copy. It also
writes `index.webpack.mjs` and `index.node.mjs`, the small entries that `package.json` gives
webpack's and Node's `import`, and its `"module"` field webpack 4 and Parcel 2;
`rollup.config.mjs` explains why they load the UMD bundle. The
README's "Module resolution" table says which consumer gets which file. `dist/` is committed, and
CI checks that a clean `npm run build` reproduces it exactly. Rebuild and commit `dist/` together
with the change to `src/` it comes from.

## Testing
```sh
npx playwright install chromium
npm test
```

`npm test` type-checks the declarations in `src/index.d.ts` and `src/index.d.mts` against
`test/types/api.ts` and `api.mts`, which import the package by name, as an app does, then runs the
Node tests in `test/`. The browser suites (`render.test.mjs`, `class.test.mjs` and
`corners.test.mjs`) load `test/fixtures/overlay.html` in Playwright's Chromium once for each
Leaflet build in `BUILDS` in `test/helpers/browser.mjs`, from the copies vendored in
`examples/vendor/`. `esm.test.mjs` loads the ES module build in `test/fixtures/esm.html`, a page
with no bundler that maps `leaflet` to Leaflet 2's ES module with an importmap; that Leaflet is the
`leaflet-2-beta` devDependency, 2.0.0-beta.6 from npm. Without a browser the browser suites are
skipped, except with `CI=1` set, where a missing browser fails the run. Use `CI=1 npm test` to be
sure nothing was skipped.

To test against another Leaflet build, put its files in `examples/vendor/` under the names the
fixture's `?leaflet=` switch expects (see the comment in `test/fixtures/overlay.html`) and add one
line to `BUILDS`.

## Running the examples offline
The examples have no network dependencies. Leaflet, `leaflet-rotate-map` and the marker icons are
vendored under `examples/vendor/`, and both video clips are in `examples/media/`.

The basemap is the one thing that cannot be self-contained, since a tile layer needs a tile server.
So each example also carries a static Blue Marble image (`media/basemap.jpg`, GIBS, public domain)
in a pane *below* the tile layer. Online the tiles cover it completely; offline it is what you see,
so the video still has recognisable ground to be registered against. It spans 0–45°N, 140–85°W,
which covers the demo area; pan outside that and the background is empty.

Serve the folder over HTTP rather than opening the files directly, since browsers block `file://`
media and XHR:

```sh
python3 -m http.server 8000    # then open http://localhost:8000/examples/
```

## Generating a demo video
`examples/media/pacific.mp4` and `pacific-rotated.mp4` are built from
[NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/) satellite imagery (public domain) by
`tools/make-demo-video.mjs`, which also prints the four corners to display it at and writes them
next to the clip, in `pacific.json` and `pacific-rotated.json`.

```sh
npm run demo:video -- --bounds 13,-130,32,-100 --rotate 30 \
  --layer VIIRS_SNPP_CorrectedReflectance_TrueColor \
  --dates 2024-10-08..2024-10-15 --out examples/media/pacific-rotated.mp4
```

The point of generating rather than hotlinking is that the footprint is known exactly, so the
coastlines in the video line up with the coastlines on the basemap instead of approximately
matching. `--rotate` turns the imagery off north-up, which is what makes the overlay do a real
projective placement rather than a scale-and-translate.

Requires `ffmpeg` on `PATH`. Run `npm run demo:video -- --help` for all options.
