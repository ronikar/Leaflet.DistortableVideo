// Type-level tests for the ES module entry, src/index.d.mts, which an ES module
// importing the package gets through package.json's "exports". api.ts covers the
// API itself; this covers what differs for an ES module: the default import.
//
// Up to 1.2 an ES module's default import was the UMD's module.exports. In
// TypeScript that compiled as a module object under node16 and nodenext, and as
// the factory under moduleResolution bundler, where calling it then threw at
// runtime in a "type": "module" project. It is now the factory everywhere, and
// still carries the named exports, so code written either way compiles.

import * as L from 'leaflet';
import defaultExport, {
    DistortableVideoOverlay,
    distortableVideoOverlay,
    type GeographicalCorners,
    type ClockwiseCorners,
    type DistortableVideoOverlayOptions,
    type VideoBounds,
    type VideoSource,
} from 'leaflet-distortable-video';
import * as namespace from 'leaflet-distortable-video';

const corners: GeographicalCorners = {
    topLeft: L.latLng(30.6, -129),
    topRight: L.latLng(32, -100),
    bottomRight: L.latLng(13, -97),
    bottomLeft: L.latLng(13, -130),
};

// The default import is the factory.
const viaDefault: DistortableVideoOverlay = defaultExport('a.mp4', corners);
const viaDefaultWithOptions = defaultExport('a.mp4', [[32, -130], [13, -100]], { muted: true });

// And reads like the module object it was up to 1.2.
const viaDefaultNamed: DistortableVideoOverlay = defaultExport.distortableVideoOverlay('a.mp4', corners);
const viaDefaultClass: DistortableVideoOverlay = new defaultExport.DistortableVideoOverlay('a.mp4', corners);
const viaDefaultDefault: DistortableVideoOverlay = defaultExport.default('a.mp4', corners);

// A namespace import has the same three, and its default is the factory too.
const viaNamespace: DistortableVideoOverlay = namespace.distortableVideoOverlay('a.mp4', corners);
const viaNamespaceClass: DistortableVideoOverlay = new namespace.DistortableVideoOverlay('a.mp4', corners);
const viaNamespaceDefault: DistortableVideoOverlay = namespace.default('a.mp4', corners);
const viaNamespaceDefaultNamed: DistortableVideoOverlay = namespace.default.distortableVideoOverlay('a.mp4', corners);

// The named exports are the very ones api.ts gets through index.d.ts: one class,
// whichever kind of module asks for it.
const named: DistortableVideoOverlay = distortableVideoOverlay('a.mp4', corners);
const constructed = new DistortableVideoOverlay('a.mp4', corners);
const sameClass: L.DistortableVideoOverlay = constructed;
const fromL: DistortableVideoOverlay = L.distortableVideoOverlay('a.mp4', corners);

// Every type export is there.
const clockwise: ClockwiseCorners = [
    L.latLng(30.6, -129), L.latLng(32, -100), L.latLng(13, -97), L.latLng(13, -130),
];
const bounds: VideoBounds = clockwise;
const source: VideoSource = ['a.mp4', 'a.webm'];
const options: DistortableVideoOverlayOptions = { muted: true };

// --- calls that must stay rejected -------------------------------------------

// @ts-expect-error - bounds are required, through the default import too
defaultExport('a.mp4');

// @ts-expect-error - the default carries the named exports, not anything else
defaultExport.setCorners;

// @ts-expect-error - not a real option
defaultExport('a.mp4', corners, { notAnOption: true });
