import * as L from 'leaflet';

export interface GeographicalCorners {
    topLeft: L.LatLng;
    topRight: L.LatLng;
    bottomRight: L.LatLng;
    bottomLeft: L.LatLng;
}

/** Four corners clockwise from top-left. */
export type ClockwiseCorners = [L.LatLng, L.LatLng, L.LatLng, L.LatLng];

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
 */
// Readonly so an `as const` tuple is accepted too. The plugin never writes to
// the array; ClockwiseCorners itself stays mutable for code that does.
export type VideoBounds = GeographicalCorners | Readonly<ClockwiseCorners> | L.LatLngBoundsExpression;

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
    /** Moves the video onto four new corners. */
    setCorners(corners: GeographicalCorners | Readonly<ClockwiseCorners>): this;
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
     * Set on `L` only by a `<script>` tag, which reads Leaflet's global `L`, or
     * after Leaflet 1's `import L from 'leaflet'`. After `import * as L from
     * 'leaflet'`, Vite and esbuild production builds leave it undefined, though
     * `vite dev` hides that, and with Leaflet 2's ES module it is always
     * undefined. In a module, import `distortableVideoOverlay` from
     * 'leaflet-distortable-video'.
     */
    function distortableVideoOverlay(
        video: VideoSource, bounds: VideoBounds, options?: DistortableVideoOverlayOptions
    ): OverlayInstance;

    /**
     * Set on `L` only by a `<script>` tag, which reads Leaflet's global `L`, or
     * after Leaflet 1's `import L from 'leaflet'`. After `import * as L from
     * 'leaflet'`, Vite and esbuild production builds leave it undefined, though
     * `vite dev` hides that, and with Leaflet 2's ES module it is always
     * undefined. In a module, import `DistortableVideoOverlay` from
     * 'leaflet-distortable-video'.
     */
    const DistortableVideoOverlay: OverlayStatic;
    /** The instance type, so `L.DistortableVideoOverlay` works as a type like `L.VideoOverlay`. */
    type DistortableVideoOverlay = OverlayInstance;
}
