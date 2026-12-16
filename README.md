# Leaflet.DistortableVideo
A Leaflet plugin that places a video on the map by its **four corners**.

Leaflet's own `L.VideoOverlay` can only stretch a video over a north-up rectangle.
`L.DistortableVideoOverlay` takes any four corners and warps the video in perspective to
fit them, so rotated, skewed or obliquely filmed footage (drone flights, satellite
time-lapses, fixed cameras) lines up with the map where it was recorded. The warp is a
single CSS 3D transform, so the video keeps playing smoothly while the map pans and zooms.

* Corners as named points, a clockwise array, or a plain `LatLngBounds`
* Works with Leaflet 1 and Leaflet 2 (2.0 alpha and beta) from the same build
* A UMD build for `<script>` tags and CommonJS, and an ES module build for bundlers and for pages
  that load Leaflet 2 as an ES module, with no bundler
* No dependencies besides Leaflet; TypeScript declarations included

See the [changelog](https://github.com/ronikar/Leaflet.DistortableVideo/blob/master/CHANGELOG.md)
for what each release changed. To build, test or run the examples from a checkout, see
[CONTRIBUTING.md](https://github.com/ronikar/Leaflet.DistortableVideo/blob/master/CONTRIBUTING.md).

## Demo
**https://ronikar.github.io/Leaflet.DistortableVideo/examples/**

| Example | Leaflet | Shows |
| --- | --- | --- |
| [`corners.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/corners.html) | 1.9.4 | Footage stored 30° off north-up, registered by four named corners |
| [`bounds.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/bounds.html) | 1.9.4 | North-up footage, `LatLngBounds` input, axis-aligned |
| [`pointArray.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/pointArray.html) | 1.9.4 | The same rotated footage, corners as a clockwise array |
| [`rotate.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/rotate.html) | 1.9.4 | Rotated footage on a rotated map via `leaflet-rotate-map` |
| [`leaflet2.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/leaflet2.html) | 2.0.0-beta.6 | Side by side against stock `L.VideoOverlay` |

## Requirements
* **Leaflet 1.1 or later** (1.1.0 added `L.VideoOverlay`), or **Leaflet 2.0 alpha or beta**. The
  same build supports both; see [Leaflet 2](#leaflet-2). The tests run on 1.9.4, 2.0.0-alpha.1,
  2.0.0-beta.1 and 2.0.0-beta.6. Some `L.VideoOverlay` features arrived later in Leaflet 1: a
  `<video>` element as the source in 1.2, the `className` option in 1.6, `muted` in 1.7 and
  `playsInline` in 1.8.
* A browser that supports CSS [`object-fit`](https://developer.mozilla.org/en-US/docs/Web/CSS/object-fit)
  and [`matrix3d()`](https://developer.mozilla.org/en-US/docs/Web/CSS/transform-function/matrix3d).
  Every current browser does.
* For TypeScript on Leaflet 1, also `@types/leaflet`; see [TypeScript](#typescript).

## Quick start
A complete page that loads everything from a CDN:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="https://unpkg.com/leaflet-distortable-video@1/dist/index.min.js"></script>
  <style>#map { height: 500px; }</style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = new L.Map('map').setView([22, -115], 4);
    new L.TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    // The ground the clip covers. The clip is stored 30° off north-up, and
    // these corners turn it back into place.
    var corners = {
      topLeft: new L.LatLng(24.169729, -133.16373),
      topRight: new L.LatLng(37.034354, -107.182968),
      bottomRight: new L.LatLng(21.477765, -96.83627),
      bottomLeft: new L.LatLng(6.98185, -122.817032)
    };

    var overlay = L.distortableVideoOverlay('examples/media/pacific-rotated.mp4', corners, {
      muted: true,
      opacity: 0.8
    }).addTo(map);
  </script>
</body>
</html>
```

`examples/media/pacific-rotated.mp4` is the demo clip in this repository, so that path works for a
page served from the root of a checkout. Use your own video's URL anywhere else. The corners are the
clip's real footprint, from
[`examples/media/pacific-rotated.json`](https://github.com/ronikar/Leaflet.DistortableVideo/blob/master/examples/media/pacific-rotated.json).

> **Pass `muted: true` for the video to autoplay.** This is a Leaflet caveat, not one of this
> plugin's: Chrome blocks autoplay unless the video is muted, and Leaflet's `L.VideoOverlay`
> defaults to `autoplay: true` but `muted: false`, so in Chrome the video stays on its first frame.
> The `muted` option arrived in Leaflet 1.7. On 1.1 to 1.6, set `overlay.getElement().muted = true`
> right after `addTo(map)`.

The snippets in this README use `new L.Map(...)` and `new L.LatLng(...)` rather than `L.map(...)` and
`L.latLng(...)`, because Leaflet 2 removed the lowercase factories and the constructors work on both
majors. `L.distortableVideoOverlay(...)` is this plugin's own factory and is there on both.

## Usage

### With a `<script>` tag
Load Leaflet first, then the plugin, which registers `L.distortableVideoOverlay` and
`L.DistortableVideoOverlay` on the global `L`. The [quick start](#quick-start) does this for
Leaflet 1. For Leaflet 2, load its `leaflet-global.js`, the build that still sets the global `L`,
and keep the rest of the page as it is:

```html
<link rel="stylesheet" href="https://unpkg.com/leaflet@2.0.0-beta.6/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@2.0.0-beta.6/dist/leaflet-global.js"></script>
<script src="https://unpkg.com/leaflet-distortable-video@1/dist/index.min.js"></script>
```

`@1` is the newest 1.x release. To pin an exact version, use for example `@1.3.0`. jsDelivr serves the
same file at `https://cdn.jsdelivr.net/npm/leaflet-distortable-video@1/dist/index.min.js`, and an
installed copy is at `node_modules/leaflet-distortable-video/dist/index.min.js`.

### Leaflet 2 without a bundler
Leaflet 2's own migration guide loads it as an ES module, through an
[importmap](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/script/type/importmap) that
maps the name `leaflet` to its `dist/leaflet.js`. Map this plugin's ES module build, 1.3.0 or later,
beside it:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@2.0.0-beta.6/dist/leaflet.css">
  <script type="importmap">
    {
      "imports": {
        "leaflet": "https://unpkg.com/leaflet@2.0.0-beta.6/dist/leaflet.js",
        "leaflet-distortable-video": "https://unpkg.com/leaflet-distortable-video@1/dist/index.min.mjs"
      }
    }
  </script>
  <style>#map { height: 500px; }</style>
</head>
<body>
  <div id="map"></div>
  <script type="module">
    import { Map, LatLng, TileLayer } from 'leaflet';
    import { DistortableVideoOverlay } from 'leaflet-distortable-video';

    const map = new Map('map').setView([22, -115], 4);
    new TileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    const overlay = new DistortableVideoOverlay('examples/media/pacific-rotated.mp4', {
      topLeft: new LatLng(24.169729, -133.16373),
      topRight: new LatLng(37.034354, -107.182968),
      bottomRight: new LatLng(21.477765, -96.83627),
      bottomLeft: new LatLng(6.98185, -122.817032)
    }, { muted: true, opacity: 0.8 }).addTo(map);

    map.fitBounds(overlay.getBounds());
  </script>
</body>
</html>
```

The plugin imports `leaflet` by that name, so it extends the one Leaflet the page has: the overlay
is an instance of `L.VideoOverlay`, and `map.fitBounds(overlay.getBounds())` works. `dist/index.mjs`
is the same build unminified.

Do not load `leaflet-global.js` and the plugin's `dist/index.js` alongside an importmapped Leaflet,
which is all a page could do up to 1.2. That is a second copy of Leaflet: overlays are not
instances of the imported `VideoOverlay`, and `map.fitBounds(overlay.getBounds())` throws. The
plugin throws a `TypeError` that says so when it is handed a box from the other copy. Nothing is
registered on an imported Leaflet here, because an ES module takes no new properties: import the
plugin's exports by name.

### With a bundler
```sh
npm install leaflet leaflet-distortable-video
```

Import the plugin's named exports: the factory `distortableVideoOverlay` and the class
`DistortableVideoOverlay`, which extends `L.VideoOverlay`.

Leaflet 1:

```js
import 'leaflet/dist/leaflet.css';
import * as L from 'leaflet';
import { distortableVideoOverlay } from 'leaflet-distortable-video';

const map = new L.Map('map').setView([22, -115], 4);

const corners = {
  topLeft: new L.LatLng(24.169729, -133.16373),
  topRight: new L.LatLng(37.034354, -107.182968),
  bottomRight: new L.LatLng(21.477765, -96.83627),
  bottomLeft: new L.LatLng(6.98185, -122.817032)
};

distortableVideoOverlay('pacific-rotated.mp4', corners, { muted: true, opacity: 0.8 }).addTo(map);
```

Leaflet 2, whose package is an ES module with named exports only. `npm install leaflet` still
installs Leaflet 1, so ask for the beta:

```sh
npm install leaflet@beta leaflet-distortable-video
```

```js
import 'leaflet/dist/leaflet.css';
import { Map, LatLng } from 'leaflet';
import { DistortableVideoOverlay } from 'leaflet-distortable-video';

const map = new Map('map').setView([22, -115], 4);

const corners = {
  topLeft: new LatLng(24.169729, -133.16373),
  topRight: new LatLng(37.034354, -107.182968),
  bottomRight: new LatLng(21.477765, -96.83627),
  bottomLeft: new LatLng(6.98185, -122.817032)
};

new DistortableVideoOverlay('pacific-rotated.mp4', corners, { muted: true, opacity: 0.8 }).addTo(map);
```

The default export is the factory as well, from 1.3.0, in Vite, esbuild, webpack 4 and 5,
Parcel 2 and Node: `import distortableVideoOverlay from 'leaflet-distortable-video'`. Up to 1.2 it
was the module object instead in Node and whenever the app's `package.json` has `"type": "module"`,
as every create-vite template does, and calling it threw. It still carries `distortableVideoOverlay`,
`DistortableVideoOverlay` and `default`, so code written for the module object keeps working.

Prefer these imports to `L.distortableVideoOverlay` and `L.DistortableVideoOverlay` on an imported
`L`. Those are registered for `<script>` tags, and after Leaflet 1's `import L from 'leaflet'`.
After `import * as L from 'leaflet'` they type-check, but esbuild leaves them `undefined`, and so
does Vite when Leaflet is an ES module (Leaflet 2, or 1.9.0 and 1.9.1). Leaflet 2's ES module, as
a browser or Node loads it, never has them.

### Module resolution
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
| Node `import` | `dist/index.node.mjs`, under the `node-addons` condition, which loads the UMD build, or `dist/index.mjs` where Node cannot `require()` Leaflet |
| Bundlers that match `node` but neither `module` nor `webpack`, such as esbuild with conditions of your own | `import`: `dist/index.webpack.mjs`. `require()`: `dist/index.js` |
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
  `src/index`. A trailing slash, as in `leaflet-distortable-video/dist/`, resolves to
  `dist/index.js` again from 1.3.1 in Node, for `import` as well, esbuild, Rollup and Vite up to
  6, but not in webpack 5 or Vite 8, which refuse a path that ends in a slash once a package has
  `"exports"`, nor for the package root, `leaflet-distortable-video/`. Node 17 and later warn once
  that such a mapping is deprecated (DEP0155), for any path that ends in a slash, even one that
  then fails to resolve. Drop the slash: `leaflet-distortable-video/dist`.
  Import the package by its name, though. Vite and esbuild take the ES module build for the name,
  so a deep import of `dist/index.js` beside it is a second copy of the plugin, with a second
  `DistortableVideoOverlay` class.
* **Custom conditions.** A bundler that matches `node` and `import` but neither `module` nor
  `webpack` gets `dist/index.webpack.mjs`, the UMD build, as it got `dist/index.js` up to 1.2.
  esbuild does this when it bundles for `platform: 'node'` with conditions of your own, which
  replace its default `module`. In 1.3.0 it got `dist/index.node.mjs` instead, which is for Node
  itself: it uses top-level await, so the build failed as CommonJS. Node finds that file under the
  `node-addons` condition, which esbuild does not set. Node sets it from 16.10 on, unless run with
  `--no-addons`; without it, Node gets `dist/index.webpack.mjs` too, which cannot load
  Leaflet 2 on versions without `require()` of ES modules (before 20.19 and 22.12), as up to 1.2.

### Corners
The corners can be given in three forms:

```js
var map = new L.Map('map').setView([22, -115], 4);

// Named corners.
L.distortableVideoOverlay('examples/media/pacific-rotated.mp4', {
  topLeft: new L.LatLng(24.169729, -133.16373),
  topRight: new L.LatLng(37.034354, -107.182968),
  bottomRight: new L.LatLng(21.477765, -96.83627),
  bottomLeft: new L.LatLng(6.98185, -122.817032)
}, { muted: true }).addTo(map);

// An array of four points, clockwise from the top-left:
// [topLeft, topRight, bottomRight, bottomLeft].
L.distortableVideoOverlay('examples/media/pacific-rotated.mp4', [
  [24.169729, -133.16373],
  [37.034354, -107.182968],
  [21.477765, -96.83627],
  [6.98185, -122.817032]
], { muted: true }).addTo(map);

// A north-up box, as L.VideoOverlay takes it: an L.LatLngBounds, or [[south, west], [north, east]].
L.distortableVideoOverlay('examples/media/pacific.mp4', [[13, -130], [32, -100]], {
  muted: true
}).addTo(map);
```

A point can be an `L.LatLng`, a `[lat, lng]` array or a `{ lat, lng }` object. An array of exactly
four points is always read as corners, not as a box. A longer array uses its first four, and a
shorter one is a box. An array of four entries or more with a hole among its first four, such as a
`null`, is read as the box around the points it has, as up to 1.2, and from 1.3.0 the console says
so.

Corners that are not points, such as `null`, three named corners of four, or `['north', 'east']`,
throw a `TypeError` that names the corner and what it was given. The overlay keeps its corners
when `setCorners()` throws.

Corners in the wrong order make a quadrilateral whose edges cross, which no perspective can map
the video onto. The plugin draws it as before, and warns once in the console; it warns, too, when
the quadrilateral is not convex. It judges the shape the map draws, once the overlay is on a map:
over a large span of latitude, a quadrilateral that is convex in degrees can fold on a Web
Mercator map, and the other way round. Leaflet.DistortableImage takes its corners in a Z order,
`[NW, NE, SW, SE]`; swap the last two for this plugin's clockwise order.

### API

#### `distortableVideoOverlay(video, corners, options?)` and `new DistortableVideoOverlay(video, corners, options?)`
* `video`: a URL; an array of URLs, one `<source>` each, of which the browser plays the first it
  can; or a `<video>` element. Leaflet uses an element you pass as it is, and applies the
  `autoplay`, `loop`, `muted` and `playsInline` options only to a video it creates itself.
* `corners`: one of the forms under [Corners](#corners).
* `options`: the `L.VideoOverlay` options, unchanged: `opacity`, `autoplay` (default `true`),
  `loop` (default `true`), `muted` (default `false`, see the [quick start](#quick-start)),
  `playsInline`, `controls` (Leaflet 2 only), `className`, `interactive`, `zIndex` and the rest.
  The one exception is `keepAspectRatio`, which has no effect: the video always fills its four
  corners.

#### `setCorners(corners)`
Moves the video onto new corners, named or a four-point array. Returns the overlay.

#### `setBounds(bounds)`
Moves the video onto a north-up box, an `L.LatLngBounds` or `[[south, west], [north, east]]`.
Returns the overlay.

#### `getCorners()`
Returns `{ topLeft, topRight, bottomRight, bottomLeft }`, each an `L.LatLng`, whatever form the
corners were given in. This is what round-trips with `setCorners()`. The object is the overlay's
own, so changing the one you passed in afterwards does not affect it.

#### `getBounds()`
Inherited from Leaflet: the axis-aligned `L.LatLngBounds` around the corners, which is what
`map.fitBounds()` needs. It cannot describe a rotated or distorted quad; `getCorners()` can.

Everything else comes from `L.VideoOverlay` unchanged, for example `getElement()` (the `<video>`),
`setOpacity()`, `setZIndex()`, `bringToFront()`, `bringToBack()`, popups and the `load` event.

```js
var map = new L.Map('map').setView([22, -115], 4);

var overlay = L.distortableVideoOverlay('examples/media/pacific.mp4', [[13, -130], [32, -100]], {
  muted: true
}).addTo(map);

// Narrow the top edge, as a camera looking north at an angle would see it.
overlay.setCorners([[32, -124], [32, -106], [13, -100], [13, -130]]);

var corners = overlay.getCorners();
console.log(corners.topLeft.distanceTo(corners.topRight)); // in metres

// Back to the north-up box, and fit the map to it.
overlay.setBounds([[13, -130], [32, -100]]);
map.fitBounds(overlay.getBounds());
```

### Rotated maps
The overlay works on a rotated map without any extra configuration. The corners are projected to
layer points, which the map bearing does not affect, and the video sits inside the rotate pane, so
the pane's rotation composes with the `matrix3d` the plugin computes.

[`examples/rotate.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/rotate.html) uses
[leaflet-rotate-map](https://www.npmjs.com/package/leaflet-rotate-map), a drop-in replacement for
Leaflet 1 that adds rotation, and lets you drag the bearing from 0° to 360°. With that build loaded
in place of `leaflet.js`:

```js
var map = new L.Map('map', { rotate: true }).setView([22, -115], 4);

L.distortableVideoOverlay('examples/media/pacific-rotated.mp4', [
  [24.169729, -133.16373],
  [37.034354, -107.182968],
  [21.477765, -96.83627],
  [6.98185, -122.817032]
], { muted: true, opacity: 0.8 }).addTo(map);

map.setBearing(45);
```

The map needs a view before `setBearing()`, which otherwise throws `Set map center and zoom first.`

### Leaflet 2
The same build works on Leaflet 1 and Leaflet 2. There is no separate entry point and no version
switch. See [`examples/leaflet2.html`](https://ronikar.github.io/Leaflet.DistortableVideo/examples/leaflet2.html).

What changes is on the calling side, not in this plugin:

* Leaflet 2 removed the lowercase factories, so `L.map(...)` becomes `new L.Map(...)`,
  `L.latLng(...)` becomes `new L.LatLng(...)`, and so on. The snippets here already use the
  constructors.
* Leaflet 2's package is an ES module. A `<script>` page loads `leaflet-global.js` instead, as
  [shown above](#with-a-script-tag), a page without a bundler maps it with an
  [importmap](#leaflet-2-without-a-bundler), and a bundled app imports Leaflet's classes by name,
  as in the [Leaflet 2 bundler snippet](#with-a-bundler).

All three forms of `corners` behave the same on both majors.

> **Leaflet 2 support is provisional.** Leaflet 2.0 is still in beta, and this plugin overrides
> several of Leaflet's internal overlay methods (`_initImage`, `_reset`, `_animateZoom`). Those
> carry no compatibility guarantee across a major that has not settled yet: 2.0.0-beta.1 removed
> `extend()`, and 2.0.0-beta.6 wrapped overlays in a new element. Releases of this plugin up to 1.1.1
> throw on load with any 2.0 beta, and 1.2.0 throws from `addTo()` on 2.0.0-beta.1 to beta.5.
> It is tested against 2.0.0-alpha.1, 2.0.0-beta.1 and 2.0.0-beta.6.
>
> On 2.0.0-alpha.1, Leaflet's own `L.VideoOverlay` throws when given a `<video>` element
> (`e.map is not a function`), and so does this plugin. Pass a URL there, or use a beta.

## TypeScript
The declarations ship with the package. On Leaflet 1 they build on `@types/leaflet`, which you
install yourself:

```sh
npm install --save-dev @types/leaflet
```

Leaflet 2.0 betas ship their own declarations, and this plugin's build on those. The 2.0 alphas
ship none.

An ES module gets `src/index.d.mts`, whose default export is the factory, and CommonJS gets
`src/index.d.ts`. Both declare the same class.

Besides the factory and the class, the package exports the types `GeographicalCorners`,
`ClockwiseCorners`, `VideoSource`, `VideoBounds` and `DistortableVideoOverlayOptions`.
`L.DistortableVideoOverlay` also works as a type, like `L.VideoOverlay`.

Corners can be given in any form the [Corners](#corners) section shows, `[lat, lng]` and
`{ lat, lng }` included, and `getCorners()` returns them as `L.LatLng`. `GeographicalCorners` and
`ClockwiseCorners` describe the latter; to type the input forms, write
`GeographicalCorners<L.LatLngExpression>` or `ClockwiseCorners<L.LatLngExpression>`.

TypeScript infers an array of four `L.LatLng`s as `LatLng[]`, not as four corners, and Leaflet 1's
types then reject it. Declare such an array as `ClockwiseCorners`, or write it `as const`:

```ts
import * as L from 'leaflet';
import { distortableVideoOverlay, type ClockwiseCorners } from 'leaflet-distortable-video';

const map = new L.Map('map').setView([22, -115], 4);

const corners: ClockwiseCorners = [
  new L.LatLng(24.169729, -133.16373),
  new L.LatLng(37.034354, -107.182968),
  new L.LatLng(21.477765, -96.83627),
  new L.LatLng(6.98185, -122.817032),
];

const overlay = distortableVideoOverlay('pacific-rotated.mp4', corners, { muted: true }).addTo(map);
```

## License
MIT License (MIT)
