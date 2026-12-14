(function (global, factory) {
    typeof exports === 'object' && typeof module !== 'undefined' ? factory(exports, require('leaflet')) :
    typeof define === 'function' && define.amd ? define(['exports', 'leaflet'], factory) :
    (global = typeof globalThis !== 'undefined' ? globalThis : global || self, factory(global["leaflet-distortable-video"] = {}, global.L));
})(this, (function (exports, L) { 'use strict';

    // Solves for the projective transform that maps `origin` onto `target`, returned
    // as the 4x4 matrix projectiveMatrixToCssValue() serialises into matrix3d().
    //
    // PRECONDITION: `origin` is the axis-aligned rectangle (0,0)-(w,0)-(w,h)-(0,h).
    // Both call sites satisfy this, because they build `origin` with
    // getElementCorners(), which anchors the rectangle at {x: 0, y: 0}.
    //
    // That precondition is what makes the closed form below possible. A general
    // rectangle-to-quadrilateral homography is the classic unit-square-to-quad
    // mapping pre-scaled by 1/w and 1/h, so there is no linear system to solve:
    // one 2x2 determinant replaces the 8x8 Gaussian elimination this used to hand
    // to numeric.solve(). Same result to ~1e-10 px, and no dependency.
    //
    // Returns null when the target has no projective transform, so callers can fall
    // back rather than serialise a matrix the browser will throw away.
    function findProjectiveMatrix(origin, target) {
        const width = origin.bottomRight.x - origin.topLeft.x;
        const height = origin.bottomRight.y - origin.topLeft.y;

        const { x: x0, y: y0 } = target.topLeft;
        const { x: x1, y: y1 } = target.topRight;
        const { x: x2, y: y2 } = target.bottomRight;
        const { x: x3, y: y3 } = target.bottomLeft;

        // Both are zero exactly when the target is a parallelogram, i.e. when the
        // mapping is affine and needs no perspective term. A rotated map produces
        // this case, so it is the common path, not an edge case.
        const sumX = x0 - x1 + x2 - x3;
        const sumY = y0 - y1 + y2 - y3;

        let a11, a21, a12, a22, a13, a23;

        if (sumX === 0 && sumY === 0) {
            a11 = x1 - x0;
            a21 = x3 - x0;
            a13 = 0;

            a12 = y1 - y0;
            a22 = y3 - y0;
            a23 = 0;
        } else {
            const dx1 = x1 - x2, dy1 = y1 - y2;
            const dx2 = x3 - x2, dy2 = y3 - y2;
            const denominator = dx1 * dy2 - dx2 * dy1;

            // Zero exactly when topRight, bottomRight and bottomLeft are collinear:
            // the quad has collapsed onto a line and no projective map exists. Left
            // undivided this yields Infinity or NaN, which the browser rejects as a
            // whole - dropping the transform and painting the video at viewport size
            // in the top-left corner. Corners on one parallel or one meridian
            // reach this exactly, since they project to the same y or x.
            if (!denominator) return null;

            a13 = (sumX * dy2 - dx2 * sumY) / denominator;
            a23 = (dx1 * sumY - sumX * dy1) / denominator;

            a11 = x1 - x0 + a13 * x1;
            a21 = x3 - x0 + a23 * x3;

            a12 = y1 - y0 + a13 * y1;
            a22 = y3 - y0 + a23 * y3;
        }

        return [[a11 / width, a21 / height, 0, x0],
        [a12 / width, a22 / height, 0, y0],
        [0, 0, 1, 0],
        [a13 / width, a23 / height, 0, 1]];
    }

    // The four corners in the order a point array gives them: clockwise from the
    // top left.
    const CORNER_NAMES = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

    function isCorners(value) {
        const { topLeft, topRight, bottomLeft, bottomRight } = value;

        return !!topLeft && !!topRight && !!bottomLeft && !!bottomRight;
    }

    // What is wrong with the quad through four points, taken in order: 'crossed'
    // when two of its edges cross, 'concave' when it folds in at one corner, and
    // null when it is convex, clockwise or counter-clockwise.
    //
    // A convex quad turns the same way at every corner, so the cross products of
    // consecutive edges all have one sign. Crossed edges give two of each sign, and
    // a concave corner one against three. A zero is a straight angle, which a
    // collapsed quad has and the plugin already draws as a box, so it counts as
    // neither.
    function quadProblem(points) {
        let left = 0;
        let right = 0;
        for (let i = 0; i < 4; i++) {
            const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
            const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
            if (cross > 0) left++;
            else if (cross < 0) right++;
        }
        if (!left || !right) return null;
        return left === right ? 'crossed' : 'concave';
    }

    function calculateRectangleCorners(topLeft, height, width) {
        const { x: left, y: top } = topLeft;
        const right = left + width;
        const bottom = top + height;

        const topRight = { x: right, y: top };
        const bottomRight = { x: right, y: bottom };
        const bottomLeft = { x: left, y: bottom };

        return { topLeft, topRight, bottomRight, bottomLeft };
    }

    function areSomeCornersEqual(corners) {
        const { topLeft, topRight, bottomRight, bottomLeft } = corners;

        if (areCornersEqual(topLeft, topRight)) return true;

        const arr = [topLeft, topRight];
        if (arr.some(corner => areCornersEqual(corner, bottomRight))) return true;

        arr.push(bottomRight);

        return arr.some(corner => areCornersEqual(corner, bottomLeft));
    }

    function areCornersEqual(corner, otherCorner) {
        return corner.x === otherCorner.x && corner.y === otherCorner.y;
    }

    function getXCoordinates(corners) {
        const { topLeft, topRight, bottomRight, bottomLeft } = corners;
        return [topLeft.x, topRight.x, bottomRight.x, bottomLeft.x];
    }

    function getYCoordinates(corners) {
        const { topLeft, topRight, bottomRight, bottomLeft } = corners;
        return [topLeft.y, topRight.y, bottomRight.y, bottomLeft.y];
    }

    // Applies a transform to an element. Only the -webkit- prefix is still worth
    // carrying, for older WebKit; -khtml-, -moz-, -ms- and -o- never shipped a
    // matrix3d implementation that unprefixed CSS does not already cover.
    function setTransform(element, value) {
        element.style.webkitTransform = value;
        element.style.transform = value;
    }

    // transform-origin is constant for the lifetime of the layer, so it is set once
    // rather than rewritten on every projection.
    function setTransformOrigin(element, value) {
        element.style.webkitTransformOrigin = value;
        element.style.transformOrigin = value;
    }

    function projectiveMatrixToCssValue(matrix) {
        const matrixValues = [];

        // matrix3d() takes its arguments in column-major order.
        for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 4; j++)
                matrixValues.push(matrix[j][i]);
        }

        return `matrix3d(${matrixValues.join(',')})`;
    }

    function getScale3dCssValue(origin, target) {
        return `scale3d(${target.width / origin.width}, ${target.height / origin.height}, 1)`;
    }

    function getTranslate3dCssValue(tx, ty, tz = 0) {
        return `translate3d(${tx}px, ${ty}px, ${tz}px)`;
    }

    // A namespace import, because Leaflet 2's ES module has no default export. The
    // UMD build hands this the object require('leaflet') returns, or the global L,
    // as it is (rollup's interop 'esModule'), which is what the default import it
    // had before gave it.

    // What this Leaflet has under `name`, which may be nothing. It is read through a
    // parameter rather than as L.latLng or L.default because a bundler checks a
    // namespace member against the module's exports, and Leaflet 2 has neither:
    // webpack fails the build on that, and Vite warns.
    function optional(leaflet, name) {
        return leaflet[name];
    }

    // Leaflet 1's LatLng constructor takes only (lat, lng), so new L.LatLng([lat,
    // lng]) throws there, and only its L.latLng() factory accepts every form.
    // Leaflet 2 removed the factory and its constructor accepts them all instead.
    // Both hand back an L.LatLng unchanged, so a LatLng corner keeps its identity.
    // This asks for the factory rather than checking a version.
    const latLngFactory = optional(L, 'latLng');
    const toLatLng = typeof latLngFactory === 'function'
        ? (value) => latLngFactory(value)
        : (value) => new L.LatLng(value);

    const ACCEPTED = 'corners ({topLeft, topRight, bottomRight, bottomLeft}, or an array of four points '
        + 'clockwise from the top left) or a box (an L.LatLngBounds, or [[south, west], [north, east]])';

    // Input the plugin cannot place used to fail deep inside Leaflet, with errors
    // that named its internals rather than the argument: "Cannot destructure
    // property 'topLeft' of 'value' as it is null", "r is not iterable", "Maximum
    // call stack size exceeded". These name what was wrong with it instead.
    function invalid(message) {
        return new TypeError(`DistortableVideoOverlay: ${message}`);
    }

    function describe(value) {
        if (typeof value === 'function') return 'a function';
        if (typeof value !== 'object' || value === null) {
            return typeof value === 'string' ? JSON.stringify(value) : String(value);
        }
        let text;
        try {
            text = JSON.stringify(value);
        } catch (error) {
            // Circular, or holds a BigInt.
        }
        if (typeof text !== 'string') return Object.prototype.toString.call(value);
        return text.length > 80 ? text.slice(0, 77) + '...' : text;
    }

    // Leaflet 1's L.latLng() returns null for input it cannot read, and its
    // constructor, like Leaflet 2's, throws for a NaN coordinate. Neither says which
    // corner it was, and a null corner only failed later, on the map. Leaflet
    // 2.0.0-alpha.1 and beta.1 build a LatLng from [NaN, lng] without a word, which
    // then threw from the LatLngBounds around the corners.
    function toCorner(name, value) {
        let latLng = null;
        let reason = '';
        try {
            latLng = toLatLng(value);
        } catch (error) {
            reason = ` (${error.message})`;
        }
        if (!latLng || isNaN(latLng.lat) || isNaN(latLng.lng)) {
            throw invalid(`the ${name} corner is not a point: ${describe(value)}${reason}. `
                + 'Give an L.LatLng, [lat, lng] or {lat, lng}.');
        }
        return latLng;
    }

    // Leaflet 2 removed the lowercase factories, so L.latLngBounds() is gone. Its
    // LatLngBounds constructor accepts everything the factory did except an
    // existing LatLngBounds - and Leaflet 1's constructor rejects that too - so this
    // keeps the factory's identity shortcut explicitly. It branches on the input
    // rather than on which Leaflet is loaded, and works on both majors.
    function toLatLngBounds(value) {
        if (value === null || typeof value !== 'object') throw invalid(`expected ${ACCEPTED}, got ${describe(value)}`);

        // The LatLngBounds of a second Leaflet on the page, as when an app maps
        // 'leaflet' to the ES module and the plugin reads the global one. Leaflet
        // cannot read it - "r is not iterable" - and the overlay's own bounds would
        // be just as foreign to that app's map.fitBounds().
        if (!(value instanceof L.LatLngBounds) && typeof value.getNorthWest === 'function') {
            throw invalid('the box is an L.LatLngBounds from a different copy of Leaflet than the one this plugin '
                + 'extends. Load Leaflet once: see "Leaflet 2 without a bundler" in the README.');
        }

        let bounds = null;
        let reason = '';
        try {
            bounds = value instanceof L.LatLngBounds ? value : new L.LatLngBounds(value);
        } catch (error) {
            reason = ` (${error.message})`;
        }
        if (!bounds || !bounds.isValid()) throw invalid(`expected ${ACCEPTED}, got ${describe(value)}${reason}`);
        return bounds;
    }

    // A perspective transform can only put a rectangle onto a convex quad. Corners
    // in the wrong order, such as Leaflet.DistortableImage's Z order, make one
    // whose edges cross, and the video is drawn as a large, wrong shape with no
    // error at all. Every input that does this rendered before as well, so it is a
    // warning, not an exception.
    const QUAD_WARNINGS = {
        crossed: 'two of its edges cross',
        concave: 'it is not convex'
    };

    // An array of four points is read as corners, and a shorter one as a box. An
    // array of four entries or more with a hole among the first four was read as
    // the box around the points it has, without a word, and it still is, because
    // it drew that way before. But the README promises that four points are
    // corners, and a hole there is far likelier a lookup that came back empty than
    // a box.
    function holeWarning(value) {
        const holes = Array.isArray(value) && value.length >= 4
            ? [0, 1, 2, 3].filter((i) => !value[i])
            : [];
        if (!holes.length) return null;
        return 'DistortableVideoOverlay: the array is read as the box around its points, not as four corners, '
            + 'because its first four entries are not all points: '
            + holes.map((i) => `[${i}] is ${describe(value[i])}`).join(', ')
            + '. For corners, give four points clockwise from the top left.';
    }

    function quadWarning(problem) {
        return `DistortableVideoOverlay: the corners make a quadrilateral that the video cannot be drawn on: `
            + `${QUAD_WARNINGS[problem]}. Give the corners clockwise from the top left: `
            + '[topLeft, topRight, bottomRight, bottomLeft]. Leaflet.DistortableImage takes them in a '
            + 'Z order (NW, NE, SW, SE): swap the last two.';
    }

    // Every method except construction. Both class definitions at the bottom of the
    // file use them unchanged.
    const overlayMethods = {
        setBounds: function (bounds) {
            return this.setCorners(this._boundsToCorners(bounds));
        },

        setCorners: function (corners) {
            this._setCorners(corners);

            if (this._map) {
                this._reset();
            }
            return this;
        },

        // The four corners, as L.LatLng. getBounds() is the axis-aligned hull,
        // which cannot describe a rotated or distorted quad, so this is the
        // accessor that round-trips with setCorners().
        getCorners: function () {
            return this._corners;
        },

        // The inherited event map has no resize, so a map that starts hidden or
        // zero-sized never recomputes and the video keeps no transform at all.
        getEvents: function () {
            const events = L.VideoOverlay.prototype.getEvents.call(this);
            events.resize = this._reset;
            return events;
        },

        _initImage: function () {
            L.VideoOverlay.prototype._initImage.call(this);

            this._image.style.objectFit = 'fill';

            // Constant for the lifetime of the layer, so it is set once here rather
            // than rewritten on every projection.
            setTransformOrigin(this._image, '0 0 0');
        },

        // The video is always sized to the map viewport, so the projection's source
        // rectangle is the viewport rectangle anchored at (0,0). map.getSize() is
        // cached by Leaflet, so reading it does not force a layout the way measuring
        // the container did.
        _originRect: function () {
            const size = this._map.getSize();

            // A hidden or zero-sized container gives a degenerate source rectangle,
            // which makes the projective system singular and every matrix entry NaN.
            // Keep the last good transform instead of writing a value the browser
            // discards and nothing ever recomputes.
            if (!size.x || !size.y) return null;

            return calculateRectangleCorners({ x: 0, y: 0 }, size.y, size.x);
        },

        _reset: function () {
            const origin = this._originRect();
            if (!origin) return;

            const size = this._map.getSize();
            this._image.style.width = size.x + 'px';
            this._image.style.height = size.y + 'px';

            // Layer points as they are, not rounded to whole pixels as Leaflet 1's
            // latLngToLayerPoint() rounds them (Leaflet 2's does not). A zoom
            // scales the drawing, so a rounded corner ended the zoom up to 0.7px
            // times the zoom scale from where the redraw after it put the corner,
            // and the video jumped: an axis-aligned box zoomed in 3 levels came
            // off its corners by 5.6px and jumped by as much at zoomend. These are
            // the points the zoom scales to exactly.
            const pixelOrigin = this._map.getPixelOrigin();
            const target = _getTargetCorners(this._corners,
                (point) => this._map.project(point).subtract(pixelOrigin));

            this._projection = this._projectVideoOnMap(origin, target);
            // The point topLeft is drawn on, which _animateZoom() scales about.
            this._zoomAnchor = target.topLeft;

            // Judged on the points the video is drawn on, not on the degrees: Web
            // Mercator, like most of a map's projections, is not linear in
            // latitude, so over a large span a quad convex in degrees can fold on
            // the map, and the other way round.
            // A zoom only scales these points, so the answer holds until the
            // corners or the map's projection change. Warned once each time the
            // corners go wrong, not on every call: an app that drags a corner
            // calls setCorners() on every mouse move.
            const problem = quadProblem(CORNER_NAMES.map((name) => target[name]));
            if (problem && problem !== this._quadProblem) console.warn(quadWarning(problem));
            this._quadProblem = problem;

            // An identity translate and scale in front of the projection, so that
            // the transform _animateZoom writes has the same list of functions.
            setTransform(this._image, _zoomTransform({ x: 0, y: 0 }, 1, this._projection));
        },

        // A zoom moves every layer point the same way: it scales by s and shifts,
        // new = s * old + offset, as it does for Leaflet's own tiles and markers.
        // So the projection itself stays as it is and only gains a scale and a
        // translate in front, which the zoom transition interpolates one function
        // at a time, in step with the map. Writing a new matrix3d here instead made
        // the browser interpolate between two perspective matrices, a path that
        // leaves the map's: a near-rectangle drifted ~10px off its corners
        // mid-zoom, and a trapezoid hundreds of pixels, briefly a sliver.
        _animateZoom: function (e) {
            // Nothing drawn yet, or the container is hidden: _reset() kept the last
            // good transform, and there is nothing to scale.
            if (!this._projection || !this._originRect()) return;

            const scale = this._map.getZoomScale(e.zoom);
            const from = this._zoomAnchor;
            const to = this._map._latLngToNewLayerPoint(this._corners.topLeft, e.zoom, e.center);
            const offset = { x: to.x - scale * from.x, y: to.y - scale * from.y };

            setTransform(this._image, _zoomTransform(offset, scale, this._projection));
        },

        // The transform that puts the video on `target`, the corners in layer
        // pixels, as a CSS transform list.
        _projectVideoOnMap: function (origin, target) {
            // areSomeCornersEqual only catches coincident corners. A quad can also
            // collapse with all four distinct - three of them collinear - which the
            // projective solver reports by returning null.
            const projective = areSomeCornersEqual(target)
                ? null
                : this._projectWithProjectiveMatrix(origin, target);

            return projective || this._projectAsRectangle(origin, target);
        },

        _projectWithProjectiveMatrix: function (origin, target) {
            const matrix3d = findProjectiveMatrix(origin, target);
            if (!matrix3d) return null;

            return projectiveMatrixToCssValue(matrix3d);
        },

        // The quad has collapsed - corners coincide, or three of them are collinear -
        // so the projective system is singular. Fall back to a plain scale/translate
        // onto the target's bounding box.
        _projectAsRectangle: function (origin, target) {
            const xCoordinates = getXCoordinates(target);
            const yCoordinates = getYCoordinates(target);

            const minX = Math.min(...xCoordinates);
            const maxX = Math.max(...xCoordinates);
            const minY = Math.min(...yCoordinates);
            const maxY = Math.max(...yCoordinates);

            const size = { width: origin.bottomRight.x, height: origin.bottomRight.y };
            const afterScalingSize = { width: maxX - minX, height: maxY - minY };

            return `${getTranslate3dCssValue(minX, minY)} ${getScale3dCssValue(size, afterScalingSize)}`;
        },

        // _corners drives the projection. _bounds is their axis-aligned hull and has
        // to be a real LatLngBounds: everything inherited reads it and calls
        // LatLngBounds methods on it - getBounds(), getCenter(), popup placement,
        // map.fitBounds(layer.getBounds()) - all of which threw while this held a
        // plain corners object.
        //
        // Each corner is stored as an L.LatLng, in a new object. Corners given as
        // [lat, lng] or {lat, lng} came back from getCorners() as they were, so
        // .lat was undefined and .distanceTo() threw, though the types promise
        // LatLngs. Storing the caller's own object also let a later change to it
        // move _corners without moving _bounds or redrawing.
        _setCorners: function (value) {
            // Everything that can throw comes before anything is stored, so corners
            // that are rejected leave the layer where it was.
            const given = this._getCorners(value);
            const corners = {};
            for (const name of CORNER_NAMES) corners[name] = toCorner(name, given[name]);
            const bounds = new L.LatLngBounds(CORNER_NAMES.map((name) => corners[name]));

            this._corners = corners;
            this._bounds = bounds;

            // Once each time it changes, like the quad warning in _reset().
            const warning = holeWarning(value);
            if (warning && warning !== this._holeWarning) console.warn(warning);
            this._holeWarning = warning;
        },

        _getCorners: function (value) {
            if (value === null || typeof value !== 'object') throw invalid(`expected ${ACCEPTED}, got ${describe(value)}`);
            if (isCorners(value)) return value;
            if (this._isPointArray(value)) return this._pointArrayToCorners(value);

            // Some of the four but not all, as from a typo or a lookup that came
            // back undefined. Read as a box, that threw "Cannot read properties of
            // undefined (reading 'lat')" on Leaflet 1 and "r is not iterable" on 2.
            const missing = CORNER_NAMES.filter((name) => !value[name]);
            if (missing.length < CORNER_NAMES.length) {
                throw invalid(`the corners have no ${missing.join(' or ')}. `
                    + 'They need all four: topLeft, topRight, bottomRight and bottomLeft.');
            }
            return this._boundsToCorners(value);
        },

        _boundsToCorners: function (value) {
            const bounds = toLatLngBounds(value);

            return {
                topLeft: bounds.getNorthWest(),
                topRight: bounds.getNorthEast(),
                bottomLeft: bounds.getSouthWest(),
                bottomRight: bounds.getSouthEast()
            };
        },

        _pointArrayToCorners: function (points) {
            const [topLeft, topRight, bottomRight, bottomLeft] = points;
            return { topLeft, topRight, bottomRight, bottomLeft };
        },

        _isPointArray: function (value) {
            if (!Array.isArray(value)) return false;

            const [topLeft, topRight, bottomRight, bottomLeft] = value;
            return !!topLeft && !!topRight && !!bottomRight && !!bottomLeft;
        }
    };

    // Leaflet 2.0.0-beta.1 removed Class.extend() and initialize(), so the class is
    // defined by whichever mechanism the loaded Leaflet has. This checks for the
    // feature, not for a version string: the 2.0 alphas still have extend(), and
    // their constructor still calls initialize().
    const DistortableVideoOverlay = typeof L.VideoOverlay.extend === 'function'
        ? defineWithExtend()
        : defineAsClass();

    // Leaflet 1.x and the 2.0 alphas: the same extend() call this plugin has always
    // made, so the class keeps everything a Leaflet class has there - extend(),
    // include(), mergeOptions(), addInitHook(), its own options and init hooks.
    function defineWithExtend() {
        return L.VideoOverlay.extend(Object.assign({
            initialize: function (element, bounds, options) {
                this._url = element;
                this._setCorners(bounds);
                L.Util.setOptions(this, options);
            }
        }, overlayMethods));
    }

    // Leaflet 2.0 beta and later: a native class. A class with an initialize()
    // method throws there, and so does calling extend().
    function defineAsClass() {
        const DistortableVideoOverlay = class DistortableVideoOverlay extends L.VideoOverlay {
            constructor(element, bounds, options) {
                // ImageOverlay's constructor turns its bounds argument into a
                // LatLngBounds, and a corners object is not one, so pass nothing
                // and set the corners afterwards. It still sets _url and options.
                super(element, undefined, options);
                this._setCorners(bounds);

                // Run hooks added with addInitHook() now, once the corners are set,
                // as they are on 1.x. Without this they run before this constructor.
                this.callInitHooks();
            }
        };
        // `static initHooks = true` in the class body would need ES2022.
        DistortableVideoOverlay.initHooks = true;

        DistortableVideoOverlay.include(overlayMethods);
        DistortableVideoOverlay.include({
            // From 2.0.0-beta.6 ImageOverlay wraps the element in a div with
            // overflow:hidden, which only its own _reset() sizes. This class
            // replaces _reset(), so the div stays 0x0 and hides the whole video.
            // The video is placed relative to the pane origin, as on 1.x, so the
            // div must not clip. Betas 1 to 5 have no div and put the video in the
            // pane directly; 1.2.0 assumed the div and threw here on them, after
            // the video was already on the map, so the app's code after addTo()
            // never ran.
            onAdd: function (map) {
                L.VideoOverlay.prototype.onAdd.call(this, map);
                if (this._clip) this._clip.style.overflow = 'visible';
            },

            // In 2.0.0-beta.6 leaflet-zoom-animated moved from the video to that
            // div, and only elements with this class get the zoom transition.
            // _animateZoom() transforms the video, so without it the video snaps
            // to the end of the zoom instead of easing with the map. Betas 1 to 5
            // still put the class on the video, and adding it again changes
            // nothing.
            _initImage: function () {
                overlayMethods._initImage.call(this);
                if (this._zoomAnimated) this._image.classList.add('leaflet-zoom-animated');
            }
        });

        return DistortableVideoOverlay;
    }

    // Both _reset() and _animateZoom() write this shape. A CSS transition
    // interpolates two transform lists function by function only when their
    // functions pair up by type, and two equal matrix3d() stay put. Any other pair
    // of lists, like two different matrix3d(), is decomposed into perspective,
    // rotation, skew and scale, and those do not move the corners in step with the
    // map.
    function _zoomTransform(offset, scale, projection) {
        return `${getTranslate3dCssValue(offset.x, offset.y)} scale(${scale}) ${projection}`;
    }

    function _getTargetCorners(geographicCorners, pixelicPositionProvider) {
        const { topLeft, topRight, bottomLeft, bottomRight } = geographicCorners;

        return {
            topLeft: pixelicPositionProvider(topLeft),
            topRight: pixelicPositionProvider(topRight),
            bottomLeft: pixelicPositionProvider(bottomLeft),
            bottomRight: pixelicPositionProvider(bottomRight)
        };
    }

    function distortableVideoOverlay(url, corners, options) {
        return new DistortableVideoOverlay(url, corners, options);
    }

    // Up to 1.2, a module that imported the default under "type": "module" (Vite,
    // esbuild, webpack) or in Node's ESM got the UMD's module.exports, not this
    // factory, so code written then may read .distortableVideoOverlay,
    // .DistortableVideoOverlay or .default off the default import. The ES module
    // build's default is this function itself, and these keep that code working.
    distortableVideoOverlay.distortableVideoOverlay = distortableVideoOverlay;
    distortableVideoOverlay.DistortableVideoOverlay = DistortableVideoOverlay;
    distortableVideoOverlay.default = distortableVideoOverlay;

    registerOn(L);

    // Puts the class and the factory on each object this Leaflet is reachable as,
    // for code that calls L.distortableVideoOverlay():
    //
    //  - `leaflet` itself: the global L under a <script> tag, the module.exports a
    //    CommonJS require('leaflet') returns, or webpack's namespace object.
    //  - Its default export: Leaflet 1's module.exports, seen from an ES module.
    //    That is the L an app gets from Leaflet 1's `import L from 'leaflet'`.
    //  - window.L: Leaflet 1 always sets it, to the same object, even when bundled.
    //
    // Each must be the Leaflet this plugin extends, so an L from a second copy of
    // Leaflet on the page is left alone, and must take new properties: an ES module
    // namespace never does, and Node's require(esm) hands over a frozen one, where
    // the assignment threw in 1.0.0.
    function registerOn(leaflet) {
        const candidates = [leaflet, optional(leaflet, 'default'), typeof window !== 'undefined' ? window.L : undefined];
        for (const target of candidates) {
            if (target && target.VideoOverlay === L.VideoOverlay && Object.isExtensible(target)) {
                target.DistortableVideoOverlay = DistortableVideoOverlay;
                target.distortableVideoOverlay = distortableVideoOverlay;
            }
        }
    }

    exports.DistortableVideoOverlay = DistortableVideoOverlay;
    exports.default = distortableVideoOverlay;
    exports.distortableVideoOverlay = distortableVideoOverlay;

    Object.defineProperty(exports, '__esModule', { value: true });

}));
//# sourceMappingURL=index.js.map
