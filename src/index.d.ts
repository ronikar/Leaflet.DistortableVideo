import * as L from 'leaflet';

/**
 * Four corners by name. As getCorners() returns them, each is an L.LatLng.
 * Where corners are taken, `GeographicalCorners<L.LatLngExpression>` also
 * lets each be a [lat, lng] tuple or a {lat, lng} literal, as at runtime.
 */
export interface GeographicalCorners<P = L.LatLng> {
    topLeft: P;
    topRight: P;
    bottomRight: P;
    bottomLeft: P;
}

/** Four corners clockwise from top-left. */
export type ClockwiseCorners<P = L.LatLng> = [P, P, P, P];

// What the plugin accepts as corners. It turns each into an L.LatLng, the way
// L.latLng() would, so any form Leaflet reads as a point is accepted here.
// Readonly so an `as const` tuple is accepted too. The plugin never writes to
// the array; ClockwiseCorners itself stays mutable for code that does.
type CornersInput = GeographicalCorners<L.LatLngExpression> | Readonly<ClockwiseCorners<L.LatLngExpression>>;

// Deliberately not named Video/Bounds: these are referenced from inside the
// `declare module 'leaflet'` block below, where Leaflet's own exports win the
// name lookup. `Bounds` there resolved to L.Bounds - pixel bounds - so the
// augmentation demanded the wrong type and rejected every correct call.
export type VideoSource = string | string[] | HTMLVideoElement;

/**
 * Where to put the video: named corners, or an array of points, or a box. An
 * array of four points is read as corners, not as bounds, clockwise from
 * top-left: [topLeft, topRight, bottomRight, bottomLeft]. A longer array uses
 * its first four. A shorter one, or an L.LatLngBounds, is an axis-aligned box.
 * A point can be an L.LatLng, a [lat, lng] tuple or a {lat, lng} literal.
 */
export type VideoBounds = CornersInput | L.LatLngBoundsExpression;

/**
 * The options L.VideoOverlay takes, unchanged. `keepAspectRatio` has no effect:
 * the video always fills its four corners. Pass `muted: true` for `autoplay` to
 * work in Chrome, which blocks autoplay unless the video is muted;
 * L.VideoOverlay defaults to `muted: false`.
 */
export type DistortableVideoOverlayOptions = L.VideoOverlayOptions;

export class DistortableVideoOverlay extends L.VideoOverlay {
    /** @param bounds - Four corners, or a box. See {@link VideoBounds}. */
    constructor(video: VideoSource, bounds: VideoBounds, options?: DistortableVideoOverlayOptions);
    /** Moves the video onto an axis-aligned box, north-up. */
    setBounds(bounds: L.LatLngBoundsExpression): this;
    /** Moves the video onto four new corners, each any point Leaflet accepts. */
    setCorners(corners: CornersInput): this;
    /** The four corners, each an L.LatLng, in a new object. getBounds() is their axis-aligned hull. */
    getCorners(): GeographicalCorners;
}

/** @param bounds - Four corners, or a box. See {@link VideoBounds}. */
export function distortableVideoOverlay(
    video: VideoSource, bounds: VideoBounds, options?: DistortableVideoOverlayOptions
): DistortableVideoOverlay;

/**
 * @deprecated Import the named export instead:
 * `import { distortableVideoOverlay } from 'leaflet-distortable-video'`.
 * The package is a UMD bundle, so in Node ESM, and in a `"type": "module"`
 * project built by Vite, esbuild or webpack, the default import is the module
 * object, not this factory, and calling it throws.
 */
export default distortableVideoOverlay;

// Referred to through aliases because inside the augmentation Leaflet's own
// exports win the name lookup, and `const DistortableVideoOverlay` below would
// otherwise shadow the class. That shadowing is what made the old `Bounds` alias
// resolve to L.Bounds. These names cannot collide with anything Leaflet exports.
type OverlayInstance = DistortableVideoOverlay;
type OverlayStatic = typeof DistortableVideoOverlay;

// Not @deprecated: these are the right names for a <script>-tag page, and the
// compiler cannot tell that page from a bundled module.
declare module 'leaflet' {
    /**
     * Reliably set on `L` only by a `<script>` tag, which reads Leaflet's global
     * `L`, or after Leaflet 1's `import L from 'leaflet'`. After Leaflet 1's
     * `import * as L from 'leaflet'` it depends on the bundler: webpack sets it,
     * but Vite and esbuild production builds leave it undefined, though `vite
     * dev` hides that. With Leaflet 2's ES module it is always undefined. In a
     * module, import `distortableVideoOverlay` from 'leaflet-distortable-video'.
     */
    function distortableVideoOverlay(
        video: VideoSource, bounds: VideoBounds, options?: DistortableVideoOverlayOptions
    ): OverlayInstance;

    /**
     * Reliably set on `L` only by a `<script>` tag, which reads Leaflet's global
     * `L`, or after Leaflet 1's `import L from 'leaflet'`. After Leaflet 1's
     * `import * as L from 'leaflet'` it depends on the bundler: webpack sets it,
     * but Vite and esbuild production builds leave it undefined, though `vite
     * dev` hides that. With Leaflet 2's ES module it is always undefined. In a
     * module, import `DistortableVideoOverlay` from 'leaflet-distortable-video'.
     */
    const DistortableVideoOverlay: OverlayStatic;
    /** The instance type, so `L.DistortableVideoOverlay` works as a type like `L.VideoOverlay`. */
    type DistortableVideoOverlay = OverlayInstance;
}
