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
export type VideoBounds = GeographicalCorners | ClockwiseCorners | L.LatLngBoundsExpression;

export class DistortableVideoOverlay extends L.VideoOverlay {
    constructor(video: VideoSource, bounds: VideoBounds, options?: L.VideoOverlayOptions);
    setBounds(bounds: L.LatLngBoundsExpression): this;
    setCorners(corners: GeographicalCorners | ClockwiseCorners): this;
    /** The four corners, each an L.LatLng, in a new object. getBounds() is their axis-aligned hull. */
    getCorners(): GeographicalCorners;
}

export function distortableVideoOverlay(
    video: VideoSource, bounds: VideoBounds, options?: L.VideoOverlayOptions
): DistortableVideoOverlay;

export default distortableVideoOverlay;

// Both of these are registered on L for <script> tag usage, but not when Leaflet
// resolves as an ES module - prefer the exports above under a bundler.
//
// Referred to through aliases because inside the augmentation Leaflet's own
// exports win the name lookup, and `const DistortableVideoOverlay` below would
// otherwise shadow the class. That shadowing is what made the old `Bounds` alias
// resolve to L.Bounds. These names cannot collide with anything Leaflet exports.
type OverlayInstance = DistortableVideoOverlay;
type OverlayStatic = typeof DistortableVideoOverlay;

declare module 'leaflet' {
    function distortableVideoOverlay(
        video: VideoSource, bounds: VideoBounds, options?: L.VideoOverlayOptions
    ): OverlayInstance;

    const DistortableVideoOverlay: OverlayStatic;
}
