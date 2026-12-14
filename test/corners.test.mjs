// What the plugin does with corners it cannot place: input that used to fail
// deep inside Leaflet now throws a TypeError that says what was wrong with it,
// and corners in an order that makes the quad cross itself draw a warning.
// Everything the plugin accepted before is still accepted, unchanged.
//
// Runs on every Leaflet build in BUILDS: Leaflet 1 and 2 read points
// differently - Leaflet 1's L.latLng() returns null for what it cannot read, and
// Leaflet 2's LatLng constructor throws - and the errors must not depend on that.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDS, useBrowser } from './helpers/browser.mjs';

const browser = useBrowser();
const { open } = browser;

for (const build of BUILDS) describe(`corner input (Leaflet ${build.name})`, () => {
    // Each of these threw before too, but with an error about the plugin's or
    // Leaflet's internals, measured on 1.2.0: "Cannot destructure property
    // 'topLeft' of 'value' as it is null", "Cannot read properties of undefined
    // (reading 'lat')", "r is not iterable", "Maximum call stack size exceeded".
    // A corner that is not a point was accepted on Leaflet 1 and failed only
    // once the layer was on a map.
    test('malformed corners throw a TypeError that names the problem', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const c = window.__corners;
                const inputs = {
                    'null': [null, /expected corners .* got null$/],
                    'undefined': [undefined, /got undefined$/],
                    'a string': ['abc', /got "abc"$/],
                    'a number': [42, /got 42$/],
                    'an empty object': [{}, /got \{\}/],
                    'an empty array': [[], /got \[\]/],
                    'an empty LatLngBounds': [new L.LatLngBounds(), /got \{\}/],
                    'two of four corners': [{ topLeft: c.topLeft, topRight: c.topRight }, /the corners have no bottomRight or bottomLeft\. They need all four/],
                    'three of four corners': [{ topLeft: c.topLeft, topRight: c.topRight, bottomRight: c.bottomRight }, /the corners have no bottomLeft\./],
                    'a corner that is a string': [Object.assign({}, c, { topLeft: 'abc' }), /the topLeft corner is not a point: "abc"/],
                    'a corner that is a number': [Object.assign({}, c, { bottomLeft: 7 }), /the bottomLeft corner is not a point: 7/],
                    'a point array with a NaN': [[[NaN, 1], c.topRight, c.bottomRight, c.bottomLeft], /the topLeft corner is not a point: \[null,1\]/],
                    'a point array with words': [[c.topLeft, c.topRight, ['north', 'east'], c.bottomLeft], /the bottomRight corner is not a point: \["north","east"\]/],
                };
                const attempt = (fn) => {
                    try { fn(); return { threw: false }; } catch (e) {
                        return { threw: true, type: e.constructor.name, message: e.message };
                    }
                };
                const out = {};
                for (const [name, [value, pattern]] of Object.entries(inputs)) {
                    const constructed = attempt(() => new L.DistortableVideoOverlay(window.__videoUrl, value));
                    const factory = attempt(() => L.distortableVideoOverlay(window.__videoUrl, value));

                    // A failed setCorners() leaves the layer where it was.
                    const layer = new L.DistortableVideoOverlay(window.__videoUrl, c, { autoplay: false }).addTo(window.__map);
                    const setCorners = attempt(() => layer.setCorners(value));
                    const kept = layer.getCorners().topLeft === c.topLeft && layer.getBounds().getNorth() === 32;
                    layer.remove();

                    const check = (r) => r.threw && r.type === 'TypeError'
                        && r.message.startsWith('DistortableVideoOverlay: ') && pattern.test(r.message)
                        ? 'ok' : r;
                    out[name] = { constructed: check(constructed), factory: check(factory), setCorners: check(setCorners), kept };
                }
                return out;
            });

            for (const [name, got] of Object.entries(result)) {
                assert.deepEqual(got, { constructed: 'ok', factory: 'ok', setCorners: 'ok', kept: true }, name);
            }
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('setBounds() rejects what is not a box the same way', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const layer = new L.DistortableVideoOverlay(window.__videoUrl, window.__corners, { autoplay: false });
                const out = {};
                for (const [name, value] of Object.entries({ 'null': null, 'a string': 'abc', 'an empty array': [] })) {
                    try { layer.setBounds(value); out[name] = 'did not throw'; } catch (e) {
                        out[name] = e instanceof TypeError && /^DistortableVideoOverlay: expected corners/.test(e.message)
                            ? 'ok' : e.message;
                    }
                }
                out.kept = layer.getCorners().topLeft === window.__corners.topLeft;
                return out;
            });
            assert.deepEqual(result, { 'null': 'ok', 'a string': 'ok', 'an empty array': 'ok', kept: true });
        } finally { await context.close(); }
    });

    // The README and the types document these, or they worked before without
    // complaint; none of them may start throwing or warning.
    test('every form accepted before is still accepted, without a warning', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const warnings = [];
                const warn = console.warn;
                console.warn = (...args) => warnings.push(args.join(' '));
                const c = window.__corners;
                const tuple = (p) => [p.lat, p.lng];
                const inputs = {
                    'named LatLngs': c,
                    'named [lat, lng]': { topLeft: tuple(c.topLeft), topRight: tuple(c.topRight), bottomRight: tuple(c.bottomRight), bottomLeft: tuple(c.bottomLeft) },
                    'named {lat, lng} as strings': { topLeft: { lat: '30.6', lng: '-129' }, topRight: c.topRight, bottomRight: c.bottomRight, bottomLeft: c.bottomLeft },
                    'four LatLngs': [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft],
                    'five points, of which four are used': [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft, [0, 0]],
                    'counter-clockwise, a mirrored video': [c.topRight, c.topLeft, c.bottomLeft, c.bottomRight],
                    'bounds as [[s, w], [n, e]]': window.__bounds,
                    'an L.LatLngBounds': new L.LatLngBounds(window.__bounds),
                    'three points, read as a box': [c.topLeft, c.topRight, c.bottomRight],
                    // Three corners on one parallel: the plugin draws it as a box.
                    'a collapsed quad': { topLeft: new L.LatLng(30, -129), topRight: new L.LatLng(20, -120), bottomRight: new L.LatLng(20, -110), bottomLeft: new L.LatLng(20, -100) },
                };
                const out = {};
                for (const [name, value] of Object.entries(inputs)) {
                    try {
                        const layer = new L.DistortableVideoOverlay(window.__videoUrl, value, { autoplay: false }).addTo(window.__map);
                        out[name] = layer.getBounds().isValid() && Object.values(layer.getCorners()).every((p) => p instanceof L.LatLng);
                        layer.remove();
                    } catch (e) {
                        out[name] = e.message;
                    }
                }
                console.warn = warn;
                return { out, warnings };
            });

            for (const [name, ok] of Object.entries(result.out)) assert.equal(ok, true, name);
            assert.deepEqual(result.warnings, []);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // Four entries with a hole among them drew as the box around the other
    // points in 1.2.0, without a word. That is kept, but the README says four
    // points are corners, so it warns: a hole there is likelier a lookup that
    // came back empty than a box.
    test('four entries with a hole are still read as a box, with a warning', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const warnings = [];
                const warn = console.warn;
                console.warn = (...args) => warnings.push(args.join(' '));
                const c = window.__corners;
                const holed = [c.topLeft, c.topRight, null, c.bottomLeft];
                const box = new L.LatLngBounds([c.topLeft, c.topRight, c.bottomLeft]);

                const counts = [];
                const layer = new L.DistortableVideoOverlay(window.__videoUrl, holed, { autoplay: false }).addTo(window.__map);
                const asBox = layer.getBounds().equals(box) && layer.getCorners().topLeft.equals(box.getNorthWest());
                counts.push(warnings.length);
                layer.setCorners(holed.slice());
                counts.push(warnings.length);
                layer.setCorners(c);
                counts.push(warnings.length);
                layer.setCorners([c.topLeft, undefined, undefined, c.bottomLeft, c.bottomRight]);
                counts.push(warnings.length);
                layer.remove();
                console.warn = warn;
                return { asBox, counts, warnings };
            });

            assert.equal(result.asBox, true, 'drawn on the box around the other three points, as in 1.2.0');
            assert.deepEqual(result.counts, [1, 1, 1, 2], 'once, until the corners change');
            assert.equal(result.warnings[0], 'DistortableVideoOverlay: the array is read as the box around its points, '
                + 'not as four corners, because its first four entries are not all points: [2] is null. '
                + 'For corners, give four points clockwise from the top left.');
            assert.match(result.warnings[1], /not all points: \[1\] is undefined, \[2\] is undefined\./);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // The order Leaflet.DistortableImage documents, NW, NE, SW, SE, read here as
    // [topLeft, topRight, bottomRight, bottomLeft]: the last two edges cross, and
    // 1.2.0 drew a large wrong shape with no word about why.
    test('corners in Z order warn once, and draw as before', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const warnings = [];
                const warn = console.warn;
                console.warn = (...args) => warnings.push(args.join(' '));
                const c = window.__corners;
                const zOrder = [c.topLeft, c.topRight, c.bottomLeft, c.bottomRight];
                // topRight pulled in past the line from topLeft to bottomRight.
                const concave = [c.topLeft, new L.LatLng(20, -118), c.bottomRight, c.bottomLeft];

                const counts = [];
                const layer = new L.DistortableVideoOverlay(window.__videoUrl, zOrder, { autoplay: false }).addTo(window.__map);
                counts.push(warnings.length);
                layer.setCorners(zOrder);
                layer.setCorners(zOrder.slice());
                counts.push(warnings.length);
                layer.setCorners(c);
                counts.push(warnings.length);
                layer.setCorners(zOrder);
                counts.push(warnings.length);
                layer.setCorners(concave);
                counts.push(warnings.length);
                const drawn = layer.getElement().style.transform;
                layer.remove();
                console.warn = warn;
                return { counts, warnings, drawn };
            });

            assert.deepEqual(result.counts, [1, 1, 1, 2, 3],
                'once when the corners go wrong, not again while they stay so, and again once they have been right');
            assert.match(result.warnings[0], /^DistortableVideoOverlay: .*two of its edges cross\. Give the corners clockwise from the top left: \[topLeft, topRight, bottomRight, bottomLeft\]\. Leaflet\.DistortableImage .*Z order \(NW, NE, SW, SE\): swap the last two\.$/);
            assert.equal(result.warnings[1], result.warnings[0]);
            assert.match(result.warnings[2], /it is not convex/);
            assert.match(result.drawn, /matrix3d\(/, 'still drawn: the warning changes nothing else');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // The warning judges the quad the map draws, in pixels. Web Mercator is not
    // a linear map of degrees, so over a large span of latitude a quad can be
    // convex in degrees and folded on the map, or the other way round; judged
    // in degrees, the first drew a false warning and the second none. The
    // premise is checked here too, from the map's own latLngToContainerPoint().
    test('the warning judges the quad as the map draws it, not in degrees', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const warnings = [];
                const warn = console.warn;
                console.warn = (...args) => warnings.push(args.join(' '));
                const map = window.__map;
                // The turns at the four corners: all one sign when convex.
                const turns = (points) => points.map((a, i) => {
                    const b = points[(i + 1) % 4], c = points[(i + 2) % 4];
                    return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
                });
                const shapes = {
                    // bottomLeft is inside the diagonal in degrees, outside on the map.
                    convexOnTheMap: [[80, 0], [80, 20], [0, 20], [50, 10]],
                    // topRight is outside the diagonal in degrees, inside on the map.
                    concaveOnTheMap: [[65, 0], [52, 15], [35, 30], [35, 0]],
                };
                const out = {};
                for (const [name, corners] of Object.entries(shapes)) {
                    const onMap = turns(corners.map((p) => map.latLngToContainerPoint(p)));
                    const inDegrees = turns(corners.map(([lat, lng]) => ({ x: lng, y: lat })));
                    const before = warnings.length;
                    const layer = new L.DistortableVideoOverlay(window.__videoUrl, corners, { autoplay: false });
                    const beforeAdd = warnings.length - before;
                    layer.addTo(map);
                    out[name] = {
                        convexOnMap: new Set(onMap).size === 1,
                        convexInDegrees: new Set(inDegrees).size === 1,
                        beforeAdd,
                        warnings: warnings.slice(before),
                    };
                    layer.remove();
                }
                console.warn = warn;
                return out;
            });

            assert.deepEqual([result.convexOnTheMap.convexOnMap, result.convexOnTheMap.convexInDegrees], [true, false], 'precondition');
            assert.deepEqual([result.concaveOnTheMap.convexOnMap, result.concaveOnTheMap.convexInDegrees], [false, true], 'precondition');
            assert.deepEqual(result.convexOnTheMap.warnings, [], 'no warning for a quad the map draws convex');
            assert.equal(result.concaveOnTheMap.warnings.length, 1, 'one warning for a quad the map draws folded');
            assert.match(result.concaveOnTheMap.warnings[0], /it is not convex/);
            assert.equal(result.concaveOnTheMap.beforeAdd, 0, 'judged once there is a map to draw on');
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // The two-copies setup the README warns about: an app's LatLngBounds from
    // one Leaflet handed to a plugin built on another. Leaflet itself could not
    // read it ("r is not iterable" on 2, an empty box on 1).
    test('an L.LatLngBounds from another copy of Leaflet is named as such', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const foreign = {
                    getNorthWest() { return new L.LatLng(32, -130); }, getNorthEast() { return new L.LatLng(32, -100); },
                    getSouthWest() { return new L.LatLng(13, -130); }, getSouthEast() { return new L.LatLng(13, -100); },
                    isValid() { return true; },
                };
                try {
                    new L.DistortableVideoOverlay(window.__videoUrl, foreign);
                    return 'did not throw';
                } catch (e) {
                    return e instanceof TypeError ? e.message : `${e.constructor.name}: ${e.message}`;
                }
            });
            assert.match(result, /^DistortableVideoOverlay: the box is an L\.LatLngBounds from a different copy of Leaflet/);
        } finally { await context.close(); }
    });
});
