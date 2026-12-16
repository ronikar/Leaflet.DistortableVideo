# Module resolution

The package has a UMD build and an ES module build of the same source, and its `package.json`
`"exports"` picks one for each consumer. Each imports Leaflet by the name `leaflet` and bundles no
copy of it.

| Consumer | Gets |
| --- | --- |
| `<script>` tag | `dist/index.js` or `dist/index.min.js`, the UMD build, which reads the global `L` |
| Importmap, or an ES module from a CDN | `dist/index.mjs` or `dist/index.min.mjs` |
| Vite, esbuild and other bundlers that match the `module` condition, for `import` and `require()` alike | `dist/index.mjs` |
| webpack 5 | `import`: `dist/index.webpack.mjs`, the UMD build with the factory as the default export. `require()`: `dist/index.js` |
| webpack 4, Parcel 2, and other tools that read the `"module"` field and not `"exports"` | `dist/index.webpack.mjs` |
| Node `import` | `dist/index.node.mjs` (under the `node-addons` condition), which loads the UMD build, or `dist/index.mjs` where Node cannot `require()` Leaflet |
| Bundlers that match `node` but not `module` or `webpack`, such as esbuild with custom conditions | `import`: `dist/index.webpack.mjs`. `require()`: `dist/index.js` |
| `require()` in Node and in webpack | `dist/index.js` |
| TypeScript | `src/index.d.mts` for `import`, `src/index.d.ts` for `require()` |

webpack and Node get the UMD build for `import` so that an app that both imports and requires the
plugin, or reads `L.distortableVideoOverlay` after `import * as L from 'leaflet'` in webpack, gets
one plugin and the `L` it got in 1.2. webpack 4 could not build the ES module build with Leaflet 1
at all: it reads an `.mjs` file strictly, and Leaflet 1 is CommonJS. Measured: in webpack 4 and 5,
Parcel 2, esbuild, Vite builds and Node, an app that does both has one `DistortableVideoOverlay`
class.

* **Node 16 and 18 with Leaflet 2.** Node cannot `require()` an ES module before 20.19 and 22.12,
  and Leaflet 2 is one, so `require('leaflet-distortable-video')` throws `ERR_REQUIRE_ESM` there,
  as it did up to 1.2. `import` works from 1.3.0: use it, or a newer Node. Leaflet 1 works either
  way.
* **Deep imports.** Every file the package ships still resolves by its full name, to the same file
  as before 1.3.0: `dist/index.js`, `dist/index.min.js`, the source maps, `src/...`, `README.md`,
  `LICENSE` and `package.json`. So do the paths `require()` completed: `dist`, `dist/index`,
  `package`, and the `.js` files without the extension. TypeScript still finds the declarations at
  `src/index`. From 1.3.1, `leaflet-distortable-video/dist/` resolves to `dist/index.js` again, except in
  webpack 5 and Vite 8; Node 17+ warns (DEP0155). Prefer `dist` without the slash.
  Import the package by its name, though. Vite and esbuild take the ES module build for the name,
  so a deep import of `dist/index.js` beside it is a second copy of the plugin, with a second
  `DistortableVideoOverlay` class.
* **Custom conditions.** esbuild with `platform: 'node'` and conditions of your own gets
  `dist/index.webpack.mjs`, which builds as CommonJS too (1.3.0 broke this). Node itself finds
  `dist/index.node.mjs` under `node-addons`; Node 16.0–16.9 and `--no-addons` lack that condition,
  so Leaflet 2 can't load there on Node versions before 20.19 and 22.12, as up to 1.2.
