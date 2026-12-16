# Changelog

All notable changes to `leaflet-distortable-video`. The project follows
[semantic versioning](https://semver.org/). Releases before 1.0.0 are not
recorded here; see the git history.

Changes are recorded as they land, under a `## <next version> — Unreleased`
heading. `npm version` puts the release date in its place, and stops a release
that has no such heading.

## 1.3.1 — Unreleased

### Changed
- Internal simplification of the source, comments and tests. No behavior
  change.

### Fixed
- The default import, where 1.2 gave the UMD's module object, has that
  object's keys again, in its order (`DistortableVideoOverlay`, `default`,
  `distortableVideoOverlay`), and its non-enumerable `__esModule: true`. 1.3.0
  listed them in another order and had no `__esModule`. It stays the factory,
  so `typeof` is `'function'` where 1.2 gave `'object'`: 1.2 gave the factory
  itself in other setups (esbuild and Vite without `"type": "module"`, for
  one), and one default cannot be both.
- esbuild bundling for `platform: 'node'` with conditions of its own, which
  replace its default `module`, builds again, as a CommonJS bundle too, from
  the UMD build as in 1.2. 1.3.0 gave it `dist/index.node.mjs`, whose
  top-level await failed the build (`Top-level await is currently not
  supported with the "cjs" output format`). Node's `import` now finds that file
  under the `node-addons` condition, which bundlers do not set, and other tools
  that match `node` get `dist/index.webpack.mjs`. Node versions without
  `require()` of ES modules (before 20.19 and 22.12) keep loading Leaflet 2 by
  `import`, except on 16.0 to 16.9, which have no `node-addons`, and under
  `--no-addons`.
- A trailing slash, `leaflet-distortable-video/dist/`, resolves to
  `dist/index.js` again, as it did up to 1.2, in Node's `require()` (16 to 26)
  and now its `import` too, in esbuild, Rollup and Vite 6. 1.3.0 refused it
  (`MODULE_NOT_FOUND`; in esbuild "Importing the directory "./dist/" is
  forbidden"). It still fails in webpack 5 and Vite 8, which refuse any path
  ending in a slash once a package has `"exports"`, and for the package root,
  `leaflet-distortable-video/`, which Node and esbuild cannot map. Node 17 and
  later print a DEP0155 deprecation warning for any path ending in a slash,
  even one that then fails to resolve, such as `src/`. Write `dist` without the
  slash.

## 1.3.0 — 2026-12-14

### Added
- An ES module build, `dist/index.mjs`, and a minified `dist/index.min.mjs`
  for CDNs. A page with no bundler that loads Leaflet 2 as an ES module, with
  an importmap as Leaflet 2's migration guide does, can now load the plugin
  the same way, and the page has one Leaflet. Up to 1.2 such a page could only
  add Leaflet's global build for the UMD to read, a second copy of Leaflet:
  overlays were not instances of the imported `VideoOverlay`, and
  `map.fitBounds(overlay.getBounds())` threw `r is not iterable`. See "Leaflet
  2 without a bundler" in the README.
- `"exports"` and `"module"` in `package.json`, which give each consumer a
  build: the ES module build to Vite, esbuild and importmaps, and the UMD build
  to `<script>` tags, `require()`, and to webpack's and Node's `import`, so that
  an app that both imports and requires the plugin has one plugin class.
  `"module"`, which webpack 4 and Parcel 2 read, names the same entry over the
  UMD build as webpack 5 gets. Every file the package ships still resolves by
  its full name, and so do the paths `require()` completed: `dist`,
  `dist/index`, `package`, and the `.js` files without the extension.
  `src/index` still resolves for TypeScript. See "Module resolution" in the
  README.
- Node 16 and 18 with Leaflet 2: `import('leaflet-distortable-video')` works.
  Up to 1.2 it threw `ERR_REQUIRE_ESM`, because the UMD build require()s
  Leaflet, which those Node versions cannot do for an ES module. `require()`
  of the plugin still throws there.
- Corners that are not points throw a `TypeError` that names the corner and
  the value, such as `DistortableVideoOverlay: the corners have no
  bottomLeft`. Up to 1.2, `null` threw `Cannot destructure property 'topLeft'
  of 'value' as it is null`, a missing corner `Cannot read properties of
  undefined (reading 'lat')` or `r is not iterable`, and a string `Maximum call
  stack size exceeded`. A `setCorners()` that throws leaves the overlay where
  it was. Every form of corners accepted before is still accepted.
- A console warning when the four corners make a quadrilateral whose edges
  cross, or that is not convex, which the video cannot be drawn on. It judges
  the shape as the map draws it, once the overlay is on a map. The likeliest
  cause is corners in Leaflet.DistortableImage's Z order, `[NW, NE, SW, SE]`;
  the warning says to swap the last two. The overlay is drawn as before.
- A console warning when an array of four entries or more has a hole among
  its first four, such as `[topLeft, topRight, null, bottomLeft]`. It is read
  as the box around the points it has, as before, and not as corners.

### Changed
- A path with a trailing slash, such as `leaflet-distortable-video/dist/`, no
  longer resolves. `"exports"` cannot keep it on Node 18 and later.
- esbuild bundling for `platform: 'node'` with conditions of its own, which
  replace its default `module`, gets `dist/index.node.mjs`, which is for Node
  itself. An import of the plugin then fails to build as CommonJS
  (`Top-level await is currently not supported`), where 1.2 built. Add
  `module` to the conditions.
- Where the default import was the module object up to 1.2, it is now the
  factory (see Fixed), so code that checks its `typeof` sees `'function'`.

### Fixed
- The default import is the factory in Vite, esbuild and webpack under
  `"type": "module"`, and in Node's `import`. It was the module object, so
  calling it threw, for example `(0 , ki.default) is not a function`. It still
  carries `distortableVideoOverlay`, `DistortableVideoOverlay` and `default`,
  so code written for the module object keeps working. TypeScript types an ES
  module's default import from the new `src/index.d.mts` to match, and the
  default export is no longer `@deprecated`.
- `L.distortableVideoOverlay` was `undefined` after `import L from 'leaflet'`
  with Leaflet 1.9.1 in Vite, webpack 4 and 5 and Parcel 2, and with
  2.0.0-alpha.1 in Vite, esbuild and webpack; and after `import * as L from
  'leaflet'` with Leaflet 1.9.4 in a Vite build. It is set there now.

## 1.2.1 — 2026-12-14

### Fixed
- **Leaflet 2.0.0-beta.1 to beta.5**: 1.2.0 threw from `addTo()`
  (`Cannot read properties of undefined (reading 'style')`), so the app's code
  after it never ran. It assumed a wrapper element that Leaflet only added in
  2.0.0-beta.6, so 1.2.0 worked on beta.6 alone, not on "2.0.0-beta.1 and
  later" as its entry below says. The tests now run on beta.1 as well as beta.6.
- During an animated zoom the video came off its corners, then snapped back
  when the zoom ended: by about 10 px for a nearly rectangular footprint, and
  by hundreds to thousands of pixels for a trapezoid such as an oblique
  camera's, on every Leaflet build and in every browser. It now moves with the
  map. Zooming one to three levels in Chromium, Firefox and WebKit, no corner
  was more than 1.4 px off at any point we measured, and the video no longer
  jumps when the zoom ends.
- `getCorners()` returned the corners as given, so corners passed as
  `[lat, lng]` or `{lat, lng}` came back without `.lat` or `.distanceTo()`,
  although the types promise `L.LatLng`. It now always returns `L.LatLng`
  corners, in an object of the overlay's own; `L.LatLng` corners you pass are
  returned as the same objects. Changing the object you passed in afterwards no
  longer changes what `getCorners()` returns.
- TypeScript: corners given as `[lat, lng]` tuples or `{lat, lng}` literals,
  which the plugin has always accepted, now type-check wherever corners are
  taken. Before, most of those forms were rejected, and `setCorners()` took
  only `L.LatLng`. `GeographicalCorners<L.LatLngExpression>` and
  `ClockwiseCorners<L.LatLngExpression>` describe them; without the type
  argument both still mean `L.LatLng`, as `getCorners()` returns.
- TypeScript: `L.DistortableVideoOverlay` can be used as a type, like
  `L.VideoOverlay`, and corner arrays written `as const` are accepted.

### Changed
- The video's inline `transform` now starts with `translate3d(…) scale(…)`,
  followed by what it was before, usually a `matrix3d(…)`. The translate and
  scale are what let the zoom transition follow the map. Code that parses
  `getElement().style.transform` sees the new form. Corners are also no
  longer rounded to whole pixels: on Leaflet 1 and the 2.0 alphas the video
  can sit up to 0.7 px from where it did, and on the 2.0 betas it now lands
  exactly on `latLngToContainerPoint()`, where it was about 0.5 px off.
- The peer range is now `^1.1.0 || ^2.0.0-alpha`. Leaflet 1.0.x has no
  `L.VideoOverlay`, and the plugin threw as it loaded there, but npm installed
  the pair without a warning.
- TypeScript: the default export is marked `@deprecated`. Under
  `"type": "module"` (Vite, esbuild, webpack) and in Node, it is the module
  object rather than the factory, and calling it throws. Import
  `distortableVideoOverlay` or `DistortableVideoOverlay` by name instead.
- TypeScript: new `DistortableVideoOverlayOptions` export, which is
  `L.VideoOverlayOptions` with notes on `muted` and the ignored
  `keepAspectRatio`.

### Docs
- Every README snippet now runs as written: each passes `muted: true`, which
  Chrome needs to autoplay, and each creates a map with a view. The main
  example uses the demo clip's real corners.
- Bundler setups for Leaflet 1 and Leaflet 2 with the named imports, and why
  neither the default import nor `L.distortableVideoOverlay` after
  `import * as L` is reliable in a bundled app.
- `<script>` tags that load the plugin from unpkg, for both majors.
- New sections on requirements (Leaflet 1.1 or later), TypeScript
  (`@types/leaflet` on Leaflet 1) and the API, including `setBounds()` and the
  options.
- Building, testing and the demo tools moved to CONTRIBUTING.md, which notes
  that working on the repository needs Node 20 or newer.

### Maintenance
- Publishing checks what it ships: it runs only from master, only on the commit
  tagged with the version, and tests the same build it packs.
- `npm version` dates the release's entry in this changelog, and will not
  release without one.
- CI runs the browser suites in Chromium, Firefox and WebKit, and weekly against
  the newest Leaflet 2 on npm. Dependabot proposes updates to the dev
  dependencies and actions weekly.

## 1.2.0 — 2026-12-13

### Added
- **Leaflet 2.0 beta support** (2.0.0-beta.1 and later). Leaflet 2.0.0-beta.1
  removed `Class.extend()` and `initialize()`, so every earlier release throws
  on load with any 2.0 beta (`L.VideoOverlay.extend is not a function`). On the
  betas the overlay is now a native class extending `L.VideoOverlay`. Hooks
  added with `addInitHook()` still see the corners, as on Leaflet 1.

### Fixed (Leaflet 2.0 beta only)
- The video was invisible: the betas wrap overlays in a clipping element that
  only Leaflet's own `_reset()` sizes, and this plugin replaces `_reset()`.
- Animated zoom snapped to the end instead of easing with the map.

### Unchanged
- On Leaflet 1.x and the 2.0 alphas the class is defined exactly as before, so
  `extend()` subclasses, `include()`, `mergeOptions()`, `addInitHook()` and
  options behave as they did.
- The peer range `^1.0.0 || ^2.0.0-alpha` already covered the alphas and betas.

### Maintenance
- Dev dependencies upgraded, clearing GHSA-6jpm-p5cq-9q44 (terser) and
  GHSA-m5mm-p8h7-m29v (serialize-javascript). Neither reached the published
  package.
- CI and publishing moved to Node 26 and GitHub Actions v7.
- The browser suites run on Leaflet 1.9.4, 2.0.0-alpha.1 and 2.0.0-beta.6.

## 1.1.1 — 2026-08-08

### Fixed
- TypeScript: the `L.distortableVideoOverlay` declaration expected pixel
  `L.Bounds` instead of geographic bounds, so the documented `<script>` usage
  was a type error.
- TypeScript: `L.DistortableVideoOverlay` is registered at runtime but was not
  declared.
- The `VideoSource` and `VideoBounds` types are exported, since they appear in
  public signatures.

### Maintenance
- The shipped declarations are type-checked in CI, and publishing runs the test
  suite first.

## 1.1.0 — 2026-08-08

### Fixed
- `getBounds()` returned a plain object, so `getBounds().getCenter()`,
  `layer.getCenter()`, `map.fitBounds(layer.getBounds())` and popups threw. It
  now returns a real `LatLngBounds` around the corners.
- A collapsed quad (three corners in a line) produced `matrix3d(Infinity, …)`.
  It now falls back to a plain scale and translate.

### Added
- `getCorners()`, which returns the corners as given and round-trips with
  `setCorners()`.

### Maintenance
- A regression suite running in a real browser, in CI on every pull request,
  against both Leaflet majors.

## 1.0.1 — 2026-08-07

### Fixed
- A map built in a hidden container (a tab, modal or accordion) never placed
  the video. The overlay now recomputes on `resize`.
- `require('leaflet-distortable-video')` threw with Leaflet 2 installed, because
  Node hands over a frozen module namespace. Registration on `L` is now skipped
  when `L` cannot be extended.

### Added
- Named exports `DistortableVideoOverlay` and `distortableVideoOverlay`, the
  reliable way to reach the plugin from a bundler.
- A `types` entry. The declarations now describe the package's own exports, and
  `ClosewiseCorners` is corrected to `ClockwiseCorners`.
- The MIT licence text.

### Changed
- `@types/leaflet` moved to `devDependencies`, so it no longer leaks Leaflet 1
  types into Leaflet 2 apps.

## 1.0.0 — 2026-08-07

### Added
- Leaflet 2 (2.0 alpha) support from the same build.

### Changed
- jQuery was removed, and numeric.js was replaced by a closed-form projective
  solver, so neither is a dependency any more.
- Built with Rollup instead of webpack and Babel.
- The examples work offline, with a self-hosted demo video and a generator for
  new ones.
