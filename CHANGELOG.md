# Changelog

All notable changes to `leaflet-distortable-video`. The project follows
[semantic versioning](https://semver.org/). Releases before 1.0.0 are not
recorded here; see the git history.

Changes are recorded as they land, under a `## <next version> — Unreleased`
heading. `npm version` puts the release date in its place, and stops a release
that has no such heading.

## 1.2.1 — Unreleased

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
