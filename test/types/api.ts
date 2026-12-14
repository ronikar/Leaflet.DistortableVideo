// Type-level tests for the declarations shipped in package.json's `types`.
//
// Nothing here runs - `tsc --noEmit` is the assertion. It compiles only if the
// public API is described correctly, and the @ts-expect-error lines fail the
// build if a call that should be rejected starts being accepted, which is what
// stops the declarations from quietly widening to `any`.
//
// The declarations drifted unnoticed before: they described only the Leaflet
// augmentation and not the package's own exports, and carried a misspelled
// ClosewiseCorners for two releases.

import * as L from 'leaflet';
import defaultExport, {
    DistortableVideoOverlay,
    distortableVideoOverlay,
    DistortableVideoOverlayOptions,
    GeographicalCorners,
    ClockwiseCorners,
} from 'leaflet-distortable-video';

const corners: GeographicalCorners = {
    topLeft: L.latLng(30.6, -129),
    topRight: L.latLng(32, -100),
    bottomRight: L.latLng(13, -97),
    bottomLeft: L.latLng(13, -130),
};

const clockwise: ClockwiseCorners = [
    L.latLng(30.6, -129), L.latLng(32, -100), L.latLng(13, -97), L.latLng(13, -130),
];

// --- every documented way to construct one -----------------------------------

const fromCorners: DistortableVideoOverlay = distortableVideoOverlay('a.mp4', corners);
const fromClockwise: DistortableVideoOverlay = distortableVideoOverlay('a.mp4', clockwise);
const fromBounds: DistortableVideoOverlay = distortableVideoOverlay('a.mp4', [[32, -130], [13, -100]]);
const fromLatLngBounds: DistortableVideoOverlay = distortableVideoOverlay(
    'a.mp4', L.latLngBounds([32, -130], [13, -100]));

const withOptions = distortableVideoOverlay('a.mp4', corners, { autoplay: true, muted: true, opacity: 0.8 });
const fromArrayOfSources = distortableVideoOverlay(['a.mp4', 'a.webm'], corners);
const fromElement = distortableVideoOverlay(document.createElement('video'), corners);

const constructed = new DistortableVideoOverlay('a.mp4', corners);

// Still accepted, so code that has it keeps compiling. It is marked
// @deprecated, which editors show; tsc does not report that.
const viaDefault = defaultExport('a.mp4', corners);

// An `as const` tuple is readonly. The plugin never writes to the array, so
// that is accepted wherever four corners are, while ClockwiseCorners itself
// stays a mutable tuple for code that assigns into one.
const asConst = [L.latLng(30.6, -129), L.latLng(32, -100), L.latLng(13, -97), L.latLng(13, -130)] as const;
const fromAsConst: DistortableVideoOverlay = distortableVideoOverlay('a.mp4', asConst);
const constructedAsConst = new DistortableVideoOverlay('a.mp4', asConst);
const mutable: ClockwiseCorners = [...clockwise];
mutable[0] = L.latLng(31, -129);

// Each corner can be any point Leaflet reads, as at runtime, where the plugin
// turns it into an L.LatLng: [lat, lng] tuples and {lat, lng} literals, named or
// in a four-point array. Until 1.2.1 only L.LatLng corners type-checked, and four
// tuples only as a LatLngBoundsLiteral.
const namedTuples = distortableVideoOverlay('a.mp4', {
    topLeft: [30.6, -129], topRight: [32, -100], bottomRight: [13, -97], bottomLeft: [13, -130],
});
const namedLiterals = new DistortableVideoOverlay('a.mp4', {
    topLeft: { lat: 30.6, lng: -129 }, topRight: { lat: 32, lng: -100 },
    bottomRight: { lat: 13, lng: -97 }, bottomLeft: { lat: 13, lng: -130 },
});
const arrayOfLiterals = distortableVideoOverlay('a.mp4', [
    { lat: 30.6, lng: -129 }, { lat: 32, lng: -100 }, { lat: 13, lng: -97 }, { lat: 13, lng: -130 },
]);
const tupleInput: GeographicalCorners<L.LatLngExpression> = {
    topLeft: [30.6, -129], topRight: [32, -100], bottomRight: [13, -97], bottomLeft: [13, -130],
};
const tupleArray: ClockwiseCorners<L.LatLngExpression> = [[30.6, -129], [32, -100], [13, -97], [13, -130]];
const fromTupleInput = new DistortableVideoOverlay('a.mp4', tupleInput);
// And they come back as L.LatLng.
const tupleCornerLat: number = namedTuples.getCorners().topLeft.lat;
const tupleCornerDistance: number = namedLiterals.getCorners().topLeft.distanceTo(L.latLng(13, -97));

// The options type is L.VideoOverlayOptions under the plugin's own name.
const options: DistortableVideoOverlayOptions = { autoplay: true, muted: true, opacity: 0.8, keepAspectRatio: true };
const withNamedOptions = new DistortableVideoOverlay('a.mp4', corners, options);
const stockOptions: L.VideoOverlayOptions = options;

// --- the package's own methods -----------------------------------------------

const chainedCorners: DistortableVideoOverlay = fromCorners.setCorners(corners);
const chainedClockwise: DistortableVideoOverlay = fromCorners.setCorners(clockwise);
const chainedAsConst: DistortableVideoOverlay = fromCorners.setCorners(asConst);
const chainedTuples: DistortableVideoOverlay = fromCorners.setCorners([[32, -124], [32, -106], [13, -100], [13, -130]]);
const chainedTypedInput: DistortableVideoOverlay = fromCorners.setCorners(tupleArray);
const chainedBounds: DistortableVideoOverlay = fromCorners.setBounds([[32, -130], [13, -100]]);

// New in 1.1.0. Must come back as corners, not as a LatLngBounds.
const gotCorners: GeographicalCorners = fromCorners.getCorners();
const cornerLat: number = gotCorners.topLeft.lat;

// --- the inherited surface that 1.1.0 fixed ----------------------------------
// These all threw at runtime while _bounds held a plain corners object, so the
// types claiming they work is only honest as of 1.1.0.

const bounds: L.LatLngBounds = fromCorners.getBounds();
const centre: L.LatLng = bounds.getCenter();
const contains: boolean = bounds.contains(L.latLng(20, -115));
const added: DistortableVideoOverlay = fromCorners.addTo(new L.Map(document.createElement('div')));
const popped: DistortableVideoOverlay = fromCorners.bindPopup('hello');

// --- registration on L, for <script> tag users -------------------------------

const viaL: DistortableVideoOverlay = L.distortableVideoOverlay('a.mp4', corners);

// The class is registered alongside the factory, and the README documents it.
// It was missing from the augmentation, so this was a TS2339.
const viaLClass: DistortableVideoOverlay = new L.DistortableVideoOverlay('a.mp4', corners);

// And it names the instance type, as L.VideoOverlay does. This was a TS2724.
const typedViaL: L.DistortableVideoOverlay = viaLClass;
const typedFromExport: L.DistortableVideoOverlay = constructed;
const asVideoOverlay: L.VideoOverlay = typedViaL;
class ViaLSubclass extends L.DistortableVideoOverlay {
    extra(): L.DistortableVideoOverlay { return this.setCorners(corners); }
}
const isOne: boolean = (fromCorners as L.Layer) instanceof L.DistortableVideoOverlay;

// --- calls that must stay rejected -------------------------------------------
// If any of these stops erroring the declarations have gone slack, and tsc fails
// the build on the unused directive.

// @ts-expect-error - bounds are required
distortableVideoOverlay('a.mp4');

// @ts-expect-error - a corners object needs all four corners
distortableVideoOverlay('a.mp4', { topLeft: L.latLng(1, 2), topRight: L.latLng(1, 2) });

// @ts-expect-error - corners must be points, not raw numbers
distortableVideoOverlay('a.mp4', { topLeft: 1, topRight: 2, bottomRight: 3, bottomLeft: 4 });

// @ts-expect-error - nor strings
fromCorners.setCorners({ topLeft: '1', topRight: '2', bottomRight: '3', bottomLeft: '4' });

// @ts-expect-error - getCorners() returns L.LatLng, which a tuple is not
const notTuples: GeographicalCorners = tupleInput;

// @ts-expect-error - ClockwiseCorners is exactly four
const tooFew: ClockwiseCorners = [L.latLng(1, 2), L.latLng(1, 2), L.latLng(1, 2)];

// @ts-expect-error - a readonly tuple is accepted as input, but is not a ClockwiseCorners
const notMutable: ClockwiseCorners = asConst;

// @ts-expect-error - getCorners() returns named corners, not a tuple
const notATuple: ClockwiseCorners = fromCorners.getCorners();

// @ts-expect-error - getCorners takes no arguments
fromCorners.getCorners('nope');

// @ts-expect-error - not a real option
distortableVideoOverlay('a.mp4', corners, { notAnOption: true });

// @ts-expect-error - nor through the options type
const badOptions: DistortableVideoOverlayOptions = { notAnOption: true };

// --- the declaration file by its path ---------------------------------------

// Up to 1.2, with no "exports", the declarations were reachable by their path
// too, and moduleResolution bundler or node16 from CommonJS read them there.
// "exports" keeps that path for types; at runtime it was never a module.
import type { GeographicalCorners as DeepCorners } from 'leaflet-distortable-video/src/index';
const deepCorners: DeepCorners = corners;
