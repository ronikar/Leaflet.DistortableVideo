// Does the overlay actually land on the ground it was given?
//
// These assert geometry rather than exact transform strings: the video's own
// four corners are mapped through its computed CSS transform and compared with
// where Leaflet says those coordinates are. That catches a wrong matrix, a
// dropped update and a NaN without being brittle about formatting.
//
// Every test runs against each Leaflet build in BUILDS (test/helpers/browser.mjs)
// from the one plugin build, because supporting them all is a promise the
// package makes and they differ in ways this code touches - Leaflet 2 dropped the
// lowercase factories and ships an ES module by default, the 2.0 betas dropped
// extend() and initialize(), and from 2.0.0-beta.6 Leaflet wraps an overlay's
// image in a clipping box, which betas 1 to 5 do not.
//
// Skipped when playwright or its browser is missing, outside CI only; see
// test/helpers/browser.mjs.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
    BUILDS, TOLERANCE, useBrowser, isVersion, cornerErrors, probeVisibility, zoomDrift,
} from './helpers/browser.mjs';

const browser = useBrowser();
const { open } = browser;

for (const build of BUILDS) describe(`rendering (Leaflet ${build.name})`, () => {
    // Checks the vendored file and the fixture's ?leaflet= switch, not the
    // plugin, so it passes even when the plugin fails on this build - which keeps
    // "the plugin is broken here" apart from "the test is not running this build".
    test(`the fixture loads Leaflet ${build.version}`, async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, version } = await browser.load(build);
        try {
            assert.ok(isVersion(version, build.version), `expected L.version ${build.version}, got ${version}`);
        } finally { await context.close(); }
    });

    // Measures what the browser shows rather than the transform alone: the
    // transform can be right while an ancestor clips the video to nothing, which
    // is what Leaflet 2's clipping box around overlay images does to a video
    // whose _reset no longer sizes that box. Chrome then pauses the muted
    // autoplay video too, so this also checks that it keeps playing.
    test('the video is visible on the map and plays', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await probeVisibility(page);

            assert.deepEqual(result.blockers, [], 'nothing between the video and its pane may hide it');
            assert.deepEqual(result.missed, [], 'the video must be the topmost element inside its quad');
            assert.ok(result.size[0] > 100 && result.size[1] > 100, `the video is drawn ${result.size.join('x')}`);
            assert.equal(result.playing.paused, false,
                `the autoplay video must not be paused: ${JSON.stringify(result.playing)}`);
            assert.ok(result.playing.advanced, `the video's time must advance: ${JSON.stringify(result.playing)}`);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // Leaflet eases zoom-animated layers with a CSS transition that applies only
    // to elements marked leaflet-zoom-animated. If the video is not covered by it,
    // _animateZoom's transform lands at once: the overlay snaps to the new zoom
    // while the map is still easing towards it. Judged by the video's drawn box
    // in each frame, so it holds however the easing is arranged.
    //
    // Frames can be too far apart to judge by. Leaflet's curve takes the overlay
    // through the middle 80% of its growth in about 145ms, and a page that stalls
    // for longer than that between two frames sees it jump even though it eased.
    // WebKit on Linux did that once in 66 runs. A jump between frames SPARSE or
    // more apart is therefore no evidence either way, and that zoom is tried
    // again, up to three times. A jump between frames closer than that is the
    // snap, and fails at once.
    test('an animated zoom eases the overlay and ends on its corners', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const SPARSE = 100; // ms
        const { context, page } = await open(build, 'shape=corners');
        try {
            // `restart` is the zoom a retry goes back to first, without animating.
            const zoomIn = (restart) => page.evaluate((restart) => new Promise((resolve) => {
                const map = window.__map, video = window.__layer.getElement(), container = map.getContainer();
                if (restart !== null) map.setZoom(restart, { animate: false });
                const from = map.getZoom();
                const frames = [];
                let ended = false, after = 0;
                const sample = () => {
                    const cs = getComputedStyle(video), r = video.getBoundingClientRect();
                    frames.push({
                        // Leaflet 1 puts the class on the map pane, not the container.
                        animating: container.classList.contains('leaflet-zoom-anim')
                            || !!container.querySelector('.leaflet-zoom-anim'),
                        computed: cs.transform, inline: video.style.transform,
                        transition: `${cs.transitionProperty} ${cs.transitionDuration}`,
                        width: r.width, height: r.height, time: performance.now(),
                    });
                    if (ended && ++after > 3) return resolve({ from, frames });
                    requestAnimationFrame(sample);
                };
                map.once('zoomend', () => { ended = true; });
                setTimeout(() => resolve({ from, frames, timedOut: true }), 5000);
                sample();
                map.setZoom(from + 1, { animate: true });
            }), restart);

            let run = null, frames, start, end, between, gap;
            for (let attempt = 1; attempt <= 3; attempt++) {
                run = await zoomIn(run && run.from);
                ({ frames } = run);
                assert.ok(!run.timedOut, 'zoomend must fire');
                assert.ok(frames.some((f) => f.animating), 'precondition: the map ran an animated zoom');

                const broken = frames.filter((f) => /NaN|Infinity/.test(f.computed + f.inline));
                assert.deepEqual(broken, [], 'no frame may carry a non-finite transform');

                start = frames[0].width; end = frames[frames.length - 1].width;
                assert.ok(end > start * 1.5, `precondition: zooming in grows the overlay (${start} -> ${end})`);
                const margin = (end - start) * 0.1;
                between = frames.filter((f) => f.width > start + margin && f.width < end - margin);
                if (between.length > 0) break;

                // With nothing in the band, the frames before and after the jump.
                const after = frames.findIndex((f) => f.width >= end - margin);
                gap = Math.round(frames[after].time - frames[after - 1].time);
                if (gap < SPARSE) break;
            }
            const transitions = [...new Set(frames.filter((f) => f.animating).map((f) => f.transition))];
            assert.ok(between.length > 0,
                `the overlay must ease between ${Math.round(start)}px and ${Math.round(end)}px wide, not jump; `
                + `widths seen: ${frames.map((f) => Math.round(f.width)).join(', ')}, `
                + `jumping between frames ${gap}ms apart; `
                + `video transition while animating: ${transitions.join(' | ')}`);

            for (const [i, error] of (await cornerErrors(page)).entries()) {
                assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out after the animated zoom`);
            }
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // 1.2.0 and earlier wrote a fresh matrix3d for the end of the zoom, and the
    // transition interpolated between the two perspective matrices, which does
    // not follow the map: half-way through zooming in, this trapezoid's corners
    // were hundreds of pixels from the ground they belong on, on every build and
    // in every browser. The test above passes regardless, because a quad that
    // is nearly a parallelogram drifts only ~10px and it checks widths alone.
    //
    // The box zoomed in 3 levels holds the fix itself to account. Its first
    // version drew corners rounded to whole pixels, which the zoom then scaled:
    // a box, which 1.2.0 kept on its corners, came 5.6px off them mid-zoom and
    // jumped as far when the zoom ended.
    const zooms = [
        { name: 'the video stays on its corners half-way through zooming in', shape: 'trapezoid', delta: 1 },
        { name: 'the video stays on its corners half-way through zooming out', shape: 'trapezoid', delta: -1 },
        { name: 'an axis-aligned box stays on its corners half-way through zooming in 3 levels', shape: 'bounds', delta: 3 },
    ];
    for (const { name, shape, delta } of zooms) {
        test(name, async (t) => {
            if (browser.unavailable) return t.skip(browser.unavailable);
            const { context, page } = await open(build, `shape=${shape}`);
            try {
                // A box is given as bounds, so its corners are worked out here
                // rather than read back from the plugin under test.
                const corners = shape === 'bounds' ? '__box' : '__corners';
                await page.evaluate(() => {
                    const b = new L.LatLngBounds(window.__bounds);
                    window.__box = {
                        topLeft: b.getNorthWest(), topRight: b.getNorthEast(),
                        bottomRight: b.getSouthEast(), bottomLeft: b.getSouthWest(),
                    };
                });
                const result = await zoomDrift(page, { delta, fraction: 0.5, corners });

                assert.deepEqual(result.animated, { video: true, markers: 4 },
                    'precondition: the video and the four reference markers were all mid-transition');
                assert.ok(result.markerTravel > 20,
                    `precondition: the frozen frame is part-way through a zoom (markers moved ${result.markerTravel.toFixed(1)}px)`);
                assert.equal(result.zoom[1], result.zoom[0] + delta, 'precondition: the zoom completed');

                const worst = Math.max(...result.drift);
                assert.ok(worst <= TOLERANCE,
                    `mid-zoom the video's corners are ${result.drift.map((d) => d.toFixed(1)).join(', ')}px `
                    + `from where the map draws them (max ${TOLERANCE})`);
                assert.ok(Math.max(...result.jump) <= TOLERANCE,
                    `when the zoom ends the video's corners jump ${result.jump.map((d) => d.toFixed(1)).join(', ')}px `
                    + `from the transition's last frame to the redraw (max ${TOLERANCE})`);

                for (const [i, error] of (await cornerErrors(page, { corners })).entries()) {
                    assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out once the zoom ends`);
                }
                assert.deepEqual(await page.evaluate(() => window.__errors), []);
            } finally { await context.close(); }
        });
    }

    test('a general quad lands on its four corners', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const transform = await page.evaluate(() => getComputedStyle(window.__layer.getElement()).transform);
            assert.doesNotMatch(transform, /NaN|Infinity/, 'transform must be finite');
            assert.notEqual(transform, 'none', 'a transform must be applied');

            for (const [i, error] of (await cornerErrors(page)).entries()) {
                assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out (max ${TOLERANCE})`);
            }
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('an axis-aligned box still renders', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=bounds');
        try {
            const transform = await page.evaluate(() => getComputedStyle(window.__layer.getElement()).transform);
            assert.doesNotMatch(transform, /NaN|Infinity/);
            assert.notEqual(transform, 'none');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // 1.0.0: getEvents never bound resize, so the first _reset bailed on a 0x0
    // viewport and nothing retried. The video kept no transform and no size.
    test('a map built in a hidden container recovers when shown', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners&hidden=1');
        try {
            assert.equal(await page.evaluate(() => window.__layer.getElement().style.transform), '',
                'precondition: nothing is drawn while the container is hidden');

            await page.evaluate(() => {
                document.getElementById('wrap').className = '';
                window.__map.invalidateSize();
            });
            await page.waitForFunction(() => {
                const t = window.__layer.getElement().style.transform;
                return t !== '' && !t.includes('NaN');
            }, null, { timeout: 10000 });

            const transform = await page.evaluate(() => getComputedStyle(window.__layer.getElement()).transform);
            assert.notEqual(transform, 'none', 'a transform must be applied once the container has a size');
            assert.doesNotMatch(transform, /NaN|Infinity/);

            for (const [i, error] of (await cornerErrors(page)).entries()) {
                assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out after reveal`);
            }
        } finally { await context.close(); }
    });

    // Three corners on one line: distinct, so areSomeCornersEqual passes it to the
    // projective solver, whose determinant is zero. Before the guard this produced
    // matrix3d(Infinity, ...), which the browser rejects wholesale - the video lost
    // its transform and painted at viewport size over the top-left of the map.
    test('a collapsed quad falls back instead of emitting a broken matrix', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=degenerate');
        try {
            const transform = await page.evaluate(() => getComputedStyle(window.__layer.getElement()).transform);
            assert.doesNotMatch(transform, /NaN|Infinity/, 'a degenerate quad must not produce a broken matrix');
            assert.notEqual(transform, 'none', 'the browser must have accepted the transform');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('panning and zooming keep the overlay on its corners', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const before = await page.evaluate(() => window.__layer.getElement().style.transform);
            await page.evaluate(() => {
                window.__map.panBy([180, 120], { animate: false });
                window.__map.setZoom(window.__map.getZoom() + 1, { animate: false });
            });
            await page.waitForFunction(
                (previous) => window.__layer.getElement().style.transform !== previous,
                before, { timeout: 10000 });

            for (const [i, error] of (await cornerErrors(page)).entries()) {
                assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out after pan and zoom`);
            }
        } finally { await context.close(); }
    });
});

// _bounds used to hold the plain corners object the projection wants, so every
// inherited method that expected a LatLngBounds threw on it.
for (const build of BUILDS) describe(`layer api (Leaflet ${build.name})`, () => {
    test('getBounds returns a real LatLngBounds around the corners', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await page.evaluate(() => {
                const bounds = window.__layer.getBounds();
                const c = window.__corners;
                return {
                    version: window.__leafletVersion,
                    isLatLngBounds: bounds instanceof L.LatLngBounds,
                    north: bounds.getNorth(), south: bounds.getSouth(),
                    east: bounds.getEast(), west: bounds.getWest(),
                    expected: {
                        north: Math.max(c.topLeft.lat, c.topRight.lat, c.bottomRight.lat, c.bottomLeft.lat),
                        south: Math.min(c.topLeft.lat, c.topRight.lat, c.bottomRight.lat, c.bottomLeft.lat),
                        east: Math.max(c.topLeft.lng, c.topRight.lng, c.bottomRight.lng, c.bottomLeft.lng),
                        west: Math.min(c.topLeft.lng, c.topRight.lng, c.bottomRight.lng, c.bottomLeft.lng),
                    },
                };
            });

            assert.ok(isVersion(result.version, build.version),
                `fixture must be running Leaflet ${build.version}, got ${result.version}`);
            assert.ok(result.isLatLngBounds, 'getBounds() must return a LatLngBounds');
            for (const edge of ['north', 'south', 'east', 'west']) {
                assert.equal(result[edge], result.expected[edge], `${edge} edge must hug the corners`);
            }
        } finally { await context.close(); }
    });

    test('the inherited LatLngBounds consumers all work', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const failures = await page.evaluate(() => {
                const layer = window.__layer, map = window.__map, bad = [];
                const checks = {
                    'getBounds().getCenter()': () => layer.getBounds().getCenter(),
                    'getBounds().contains()': () => layer.getBounds().contains(new L.LatLng(20, -115)),
                    'getCenter()': () => layer.getCenter(),
                    'map.fitBounds(getBounds())': () => map.fitBounds(layer.getBounds()),
                    'bindPopup + openPopup': () => { layer.bindPopup('x'); layer.openPopup(); },
                    'featureGroup.getBounds()': () => new L.FeatureGroup([layer]).getBounds(),
                };
                for (const [name, fn] of Object.entries(checks)) {
                    try { fn(); } catch (e) { bad.push(`${name}: ${e.message.split('\n')[0]}`); }
                }
                return bad;
            });

            assert.deepEqual(failures, [], 'no inherited LatLngBounds consumer may throw');
        } finally { await context.close(); }
    });

    test('getCorners round-trips the quad that getBounds cannot express', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await page.evaluate(() => {
                const corners = window.__layer.getCorners();
                const same = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].every((k) =>
                    corners[k].lat === window.__corners[k].lat && corners[k].lng === window.__corners[k].lng);

                // The hull is not the quad: its north-west is a point no corner
                // sits on, which is exactly what getBounds() alone cannot express.
                const northWest = window.__layer.getBounds().getNorthWest();
                const hullIsWider = northWest.lat !== corners.topLeft.lat
                    || northWest.lng !== corners.topLeft.lng;

                return { same, hullIsWider };
            });

            assert.ok(result.same, 'getCorners() must return the corners as given');
            assert.ok(result.hullIsWider, 'precondition: the fixture quad is not axis-aligned');
        } finally { await context.close(); }
    });

    // 1.2.0 stored the corners as it was given them, so corners passed as
    // [lat, lng] or {lat, lng}, which it placed correctly, came back from
    // getCorners() without .lat or .distanceTo(), though the types promise
    // LatLngs. It also kept the caller's own object, so changing that object
    // afterwards changed getCorners() without moving the video.
    test('getCorners returns LatLngs whatever form the corners were given in', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const order = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];
                const expected = order.map((k) => [window.__corners[k].lat, window.__corners[k].lng]);
                const inputs = {
                    'array of [lat, lng]': {
                        make: () => expected.map(([lat, lng]) => [lat, lng]),
                        mutate: (given) => { given[0][0] = 0; given[1] = [0, 0]; },
                    },
                    'array of {lat, lng}': {
                        make: () => expected.map(([lat, lng]) => ({ lat, lng })),
                        mutate: (given) => { given[0].lat = 0; given[1] = { lat: 0, lng: 0 }; },
                    },
                    'named corners of [lat, lng]': {
                        make: () => Object.fromEntries(order.map((k, i) => [k, [...expected[i]]])),
                        mutate: (given) => { given.topLeft[0] = 0; given.topRight = [0, 0]; },
                    },
                };

                const out = {};
                for (const [name, { make, mutate }] of Object.entries(inputs)) {
                    const read = (layer) => {
                        const corners = layer.getCorners();
                        return {
                            latLngs: order.every((k) => corners[k] instanceof L.LatLng),
                            values: order.map((k) => [corners[k].lat, corners[k].lng]),
                            distance: (() => {
                                try { return corners.topLeft.distanceTo(corners.bottomRight); } catch (e) { return e.message; }
                            })(),
                        };
                    };
                    const given = make();
                    const layer = new L.DistortableVideoOverlay(window.__videoUrl, given, { autoplay: false });
                    const constructed = read(layer);
                    mutate(given);
                    const afterMutation = read(layer).values;

                    const viaSetCorners = new L.DistortableVideoOverlay(window.__videoUrl, window.__bounds, { autoplay: false });
                    viaSetCorners.setCorners(make());
                    out[name] = { constructed, afterMutation, setCorners: read(viaSetCorners) };
                }
                return {
                    expected, out,
                    distance: window.__corners.topLeft.distanceTo(window.__corners.bottomRight),
                };
            });

            const want = { latLngs: true, values: result.expected, distance: result.distance };
            for (const [name, got] of Object.entries(result.out)) {
                assert.deepEqual(got.constructed, want, `${name}: getCorners() after the constructor`);
                assert.deepEqual(got.setCorners, want, `${name}: getCorners() after setCorners()`);
                assert.deepEqual(got.afterMutation, result.expected,
                    `${name}: changing the caller's input afterwards must not change getCorners()`);
            }
        } finally { await context.close(); }
    });

    test('LatLng corners keep their identity, in a corners object of their own', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const order = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];
                const given = Object.assign({}, window.__corners);
                const layer = new L.DistortableVideoOverlay(window.__videoUrl, given, { autoplay: false });
                const corners = layer.getCorners();
                const identity = order.every((k) => corners[k] === given[k]);
                const ownObject = corners !== given;
                given.topLeft = new L.LatLng(0, 0);

                const array = order.map((k) => window.__corners[k]);
                const fromArray = new L.DistortableVideoOverlay(window.__videoUrl, array, { autoplay: false }).getCorners();
                return {
                    identity, ownObject,
                    unchanged: layer.getCorners().topLeft === window.__corners.topLeft,
                    arrayIdentity: order.every((k, i) => fromArray[k] === array[i]),
                };
            });

            assert.deepEqual(result, { identity: true, ownObject: true, unchanged: true, arrayIdentity: true });
        } finally { await context.close(); }
    });

    // Corners given as [lat, lng] still land where LatLng corners do.
    test('corners given as [lat, lng] land on the same ground', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            await page.evaluate(() => {
                const tuples = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']
                    .map((k) => [window.__corners[k].lat, window.__corners[k].lng]);
                window.__tuples = new L.DistortableVideoOverlay(window.__videoUrl, tuples, { autoplay: false })
                    .addTo(window.__map);
            });
            for (const [i, error] of (await cornerErrors(page, { layer: '__tuples' })).entries()) {
                assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out (max ${TOLERANCE})`);
            }
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // Documented, but nothing passed one before. Leaflet 2.0.0-alpha.1's own
    // VideoOverlay cannot take an element: its _initImage calls .map() on the
    // HTMLCollection of <source> children and throws "e.map is not a function".
    // So a stock VideoOverlay given an element decides whether this build can
    // take one, and where it cannot the plugin must fail the same way.
    test('a <video> element works as the source', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const add = (Cls, bounds, name) => {
                    // Leaflet uses a supplied element as it is: the autoplay,
                    // loop and muted options only apply to a video it creates.
                    const video = document.createElement('video');
                    Object.assign(video, { muted: true, autoplay: true, loop: true, src: window.__videoUrl });
                    try {
                        const layer = window[name] = new Cls(video, bounds).addTo(window.__map);
                        return { usesIt: layer.getElement() === video };
                    } catch (e) {
                        return { threw: e.message };
                    }
                };
                return {
                    stock: add(L.VideoOverlay, window.__bounds, '__stockElement'),
                    plugin: add(L.DistortableVideoOverlay, window.__corners, '__element'),
                };
            });

            if (result.stock.threw) {
                assert.deepEqual(result.plugin, result.stock, 'the plugin must fail exactly as stock VideoOverlay does');
                return t.skip(`Leaflet ${build.name}'s own L.VideoOverlay throws on a <video> element: ${result.stock.threw}`);
            }
            assert.deepEqual(result.plugin, { usesIt: true }, 'the overlay draws the element it was given');

            await page.waitForFunction(() => window.__element.getElement().readyState >= 2, null, { timeout: 20000 });
            for (const [i, error] of (await cornerErrors(page, { layer: '__element' })).entries()) {
                assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out (max ${TOLERANCE})`);
            }
            const seen = await probeVisibility(page, { layer: '__element' });
            assert.deepEqual(seen.blockers, []);
            assert.deepEqual(seen.missed, [], 'the video must be the topmost element inside its quad');
            assert.ok(seen.playing.advanced, `the video's time must advance: ${JSON.stringify(seen.playing)}`);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('setBounds and setCorners both keep _bounds a LatLngBounds', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await page.evaluate(() => {
                const layer = window.__layer;

                layer.setBounds([[10, -120], [30, -100]]);
                const afterBounds = layer.getBounds() instanceof L.LatLngBounds;
                const boundsCentre = layer.getCenter();

                layer.setCorners({
                    topLeft: new L.LatLng(31, -128), topRight: new L.LatLng(33, -101),
                    bottomRight: new L.LatLng(14, -98), bottomLeft: new L.LatLng(12, -131),
                });
                const afterCorners = layer.getBounds() instanceof L.LatLngBounds;

                return {
                    afterBounds, afterCorners,
                    boundsCentre: [boundsCentre.lat, boundsCentre.lng],
                    north: layer.getBounds().getNorth(),
                    transform: window.__layer.getElement().style.transform,
                };
            });

            assert.ok(result.afterBounds, 'setBounds() must leave a LatLngBounds behind');
            assert.ok(result.afterCorners, 'setCorners() must leave a LatLngBounds behind');
            assert.deepEqual(result.boundsCentre, [20, -110], 'centre of the box passed to setBounds');
            assert.equal(result.north, 33, 'bounds must track the new corners');
            assert.doesNotMatch(result.transform, /NaN|Infinity/);
        } finally { await context.close(); }
    });

    // Leaflet 2 moved some of these from the image onto the clipping box it
    // wraps the image in, so they are judged by what the browser draws.
    test('constructor options reach the layer and what it draws', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const layer = window.__layer = new L.DistortableVideoOverlay(window.__videoUrl, window.__corners, {
                    opacity: 0.5, className: 'probe-a probe-b', muted: true, autoplay: true, loop: true,
                }).addTo(window.__map);

                const video = layer.getElement(), pane = layer.getPane();
                let drawn = 1;
                for (let el = video; el && el !== pane; el = el.parentElement) {
                    drawn *= parseFloat(getComputedStyle(el).opacity);
                }
                const { opacity, className, muted, autoplay, loop } = layer.options;
                return {
                    options: { opacity, className, muted, autoplay, loop },
                    classes: [...video.classList], drawn,
                    element: { muted: video.muted, autoplay: video.autoplay, loop: video.loop },
                    // Leaflet itself only applies `muted` to the element since 1.7.
                    leafletMutes: 'muted' in new L.VideoOverlay(window.__videoUrl, window.__bounds).options,
                };
            });

            assert.deepEqual(result.options,
                { opacity: 0.5, className: 'probe-a probe-b', muted: true, autoplay: true, loop: true });
            assert.ok(result.classes.includes('probe-a') && result.classes.includes('probe-b'),
                `className must land on the video, which has: ${result.classes.join(' ')}`);
            assert.ok(Math.abs(result.drawn - 0.5) < 0.01, `the video must be drawn at opacity 0.5, got ${result.drawn}`);
            assert.equal(result.element.autoplay, true);
            assert.equal(result.element.loop, true);
            if (result.leafletMutes) assert.equal(result.element.muted, true, 'the video element must be muted');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('setOpacity changes the opacity that is drawn', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await page.evaluate(() => {
                const layer = window.__layer, video = layer.getElement(), pane = layer.getPane();
                const drawn = () => {
                    let opacity = 1;
                    for (let el = video; el && el !== pane; el = el.parentElement) {
                        opacity *= parseFloat(getComputedStyle(el).opacity);
                    }
                    return opacity;
                };
                const initial = drawn();
                const returned = layer.setOpacity(0.4) === layer;
                const faded = drawn();
                layer.setOpacity(1);
                return { initial, faded, restored: drawn(), returned };
            });

            assert.ok(Math.abs(result.initial - 1) < 0.01, `drawn opaque by default, got ${result.initial}`);
            assert.ok(Math.abs(result.faded - 0.4) < 0.01, `setOpacity(0.4) must draw at 0.4, got ${result.faded}`);
            assert.ok(Math.abs(result.restored - 1) < 0.01, `setOpacity(1) must restore, got ${result.restored}`);
            assert.ok(result.returned, 'setOpacity returns the layer');
        } finally { await context.close(); }
    });

    // Stacked against a stock VideoOverlay covering the same ground: which one is
    // on top at the quad's centre is what bringToFront/bringToBack/setZIndex are
    // for, and the plugin's video must still be there to be found.
    //
    // A stock VideoOverlay rather than an ImageOverlay, because Leaflet 1 stacks
    // those two differently: ImageOverlay applies its default zIndex of 1 when it
    // creates the <img>, VideoOverlay's own _initImage never does, so until
    // setZIndex is called any video - stock or this plugin's - sits under every
    // image overlay whatever bringToFront does.
    test('bringToFront, bringToBack and setZIndex restack the visible overlay', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await page.evaluate(() => {
                const map = window.__map, layer = window.__layer, video = layer.getElement();
                const other = new L.VideoOverlay(window.__videoUrl, window.__bounds, { autoplay: false }).addTo(map);
                const image = other.getElement();

                const box = map.getContainer().getBoundingClientRect();
                const quad = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']
                    .map((k) => map.latLngToContainerPoint(window.__corners[k]));
                const x = box.left + quad.reduce((s, p) => s + p.x, 0) / 4;
                const y = box.top + quad.reduce((s, p) => s + p.y, 0) / 4;

                // Non-interactive overlays are transparent to elementFromPoint; lift
                // that for the probe only.
                const probed = [video, image];
                const saved = probed.map((el) => el.style.pointerEvents);
                probed.forEach((el) => { el.style.pointerEvents = 'auto'; });
                const top = () => {
                    const hit = document.elementFromPoint(x, y);
                    if (hit && (hit === video || video.contains(hit))) return 'plugin';
                    if (hit && (hit === image || image.contains(hit))) return 'other';
                    return hit ? hit.tagName.toLowerCase() + '.' + hit.className : 'nothing';
                };

                const steps = [['other added last', top()]];
                const errors = [];
                const step = (name, fn) => {
                    try {
                        if (fn() !== (name.startsWith('other') ? other : layer)) errors.push(`${name} must return its layer`);
                    } catch (e) { errors.push(`${name}: ${e.message}`); }
                    steps.push([name, top()]);
                };
                step('plugin.bringToFront()', () => layer.bringToFront());
                step('plugin.bringToBack()', () => layer.bringToBack());
                step('plugin.bringToFront()', () => layer.bringToFront());
                step('plugin.setZIndex(5)', () => layer.setZIndex(5));
                step('other.setZIndex(10)', () => other.setZIndex(10));
                step('plugin.setZIndex(20)', () => layer.setZIndex(20));

                probed.forEach((el, i) => { el.style.pointerEvents = saved[i]; });
                return { steps, errors };
            });

            assert.deepEqual(result.errors, []);
            assert.deepEqual(result.steps, [
                ['other added last', 'other'],
                ['plugin.bringToFront()', 'plugin'],
                ['plugin.bringToBack()', 'other'],
                ['plugin.bringToFront()', 'plugin'],
                ['plugin.setZIndex(5)', 'plugin'],
                ['other.setZIndex(10)', 'other'],
                ['plugin.setZIndex(20)', 'plugin'],
            ], 'which overlay is on top at the centre of the quad after each call');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('an interactive overlay receives clicks on the video', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const centre = await page.evaluate(() => {
                const map = window.__map;
                const layer = window.__layer = new L.DistortableVideoOverlay(window.__videoUrl, window.__corners, {
                    interactive: true, muted: true, autoplay: true, loop: true,
                }).addTo(map);
                window.__clicks = [];
                layer.on('click', (e) => window.__clicks.push(e.target === layer));

                const box = map.getContainer().getBoundingClientRect();
                const quad = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft']
                    .map((k) => map.latLngToContainerPoint(window.__corners[k]));
                return {
                    x: box.left + quad.reduce((s, p) => s + p.x, 0) / 4,
                    y: box.top + quad.reduce((s, p) => s + p.y, 0) / 4,
                };
            });

            const hit = await page.evaluate(({ x, y }) => {
                const el = document.elementFromPoint(x, y), video = window.__layer.getElement();
                return el === video || video.contains(el) ? 'video' : el && el.tagName.toLowerCase() + '.' + el.className;
            }, centre);
            assert.equal(hit, 'video', 'an interactive overlay must be the pointer target inside its quad');

            await page.mouse.click(centre.x, centre.y);
            await page.waitForFunction(() => window.__clicks.length > 0, null, { timeout: 3000 }).catch(() => { });
            assert.deepEqual(await page.evaluate(() => window.__clicks), [true], 'one click event, from the layer');
        } finally { await context.close(); }
    });

    test('a popup opens on the overlay', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'shape=corners');
        try {
            const result = await page.evaluate(() => {
                const layer = window.__layer;
                layer.bindPopup('<span id="popup-probe">hello</span>').openPopup();
                const at = layer.getPopup().getLatLng(), centre = layer.getBounds().getCenter();
                return {
                    open: layer.isPopupOpen(),
                    shown: !!document.getElementById('popup-probe'),
                    at: [at.lat, at.lng], centre: [centre.lat, centre.lng],
                };
            });

            assert.ok(result.open, 'isPopupOpen()');
            assert.ok(result.shown, 'the popup content is in the page');
            assert.deepEqual(result.at, result.centre, 'opens at the centre of the overlay');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });
});
