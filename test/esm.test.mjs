// The ES module build on a page with no bundler: Leaflet 2's own recommended
// setup, an importmap that maps 'leaflet' to its ES module.
//
// Up to 1.2 the plugin was a UMD bundle, which reads the global L that only
// Leaflet's global build sets, so on this page it threw on load ("Cannot read
// properties of undefined (reading 'VideoOverlay')"). Loading the global build
// as well, to feed it, put two copies of Leaflet on the page: the overlay was
// not an instance of the app's L.VideoOverlay, and map.fitBounds(
// overlay.getBounds()) threw "r is not iterable".
//
// Runs once for dist/index.mjs and once for dist/index.min.mjs, which is the
// file a page would load from a CDN. Skipped when playwright or its browser is
// missing, outside CI only; see test/helpers/browser.mjs.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { TOLERANCE, useBrowser, cornerErrors, probeVisibility } from './helpers/browser.mjs';

const browser = useBrowser();
const { open } = browser;

const BUILDS = ['index.mjs', 'index.min.mjs'].map((file) => ({
    name: `2.0.0-beta.6 ES module, dist/${file}`,
    fixture: 'esm.html',
    query: `build=${file}`,
    version: '2.0.0-beta.6',
}));

async function assertOnCorners(page) {
    for (const [i, error] of (await cornerErrors(page)).entries()) {
        assert.ok(error <= TOLERANCE, `corner ${i} is ${error.toFixed(1)}px out (max ${TOLERANCE})`);
    }
}

for (const build of BUILDS) describe(`importmap (Leaflet ${build.name})`, () => {
    test('one Leaflet: the plugin extends the Leaflet the page imported', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const L = window.__L, plugin = window.__plugin;
                const layer = plugin.distortableVideoOverlay(window.__videoUrl, window.__corners);
                return {
                    globalL: typeof window.L,
                    parent: Object.getPrototypeOf(plugin.DistortableVideoOverlay.prototype) === L.VideoOverlay.prototype,
                    instanceOf: [L.VideoOverlay, L.ImageOverlay, L.Layer].map((Cls) => layer instanceof Cls),
                    exports: Object.keys(plugin),
                    defaultIsFactory: plugin.default === plugin.distortableVideoOverlay,
                    defaultCarries: [
                        plugin.default.distortableVideoOverlay === plugin.distortableVideoOverlay,
                        plugin.default.DistortableVideoOverlay === plugin.DistortableVideoOverlay,
                        plugin.default.default === plugin.distortableVideoOverlay,
                    ],
                    // An ES module namespace takes no new properties, so nothing
                    // can be registered on it, and nothing is attempted.
                    onNamespace: 'distortableVideoOverlay' in L,
                };
            });
            assert.deepEqual(result, {
                globalL: 'undefined', parent: true, instanceOf: [true, true, true],
                exports: ['DistortableVideoOverlay', 'default', 'distortableVideoOverlay'],
                defaultIsFactory: true, defaultCarries: [true, true, true], onNamespace: false,
            });
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('the video lands on its corners, visible and playing', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build);
        try {
            await assertOnCorners(page);
            const seen = await probeVisibility(page);
            assert.deepEqual(seen.blockers, []);
            assert.deepEqual(seen.missed, [], 'the video must be the topmost element inside its quad');
            assert.ok(seen.playing.advanced, `the video's time must advance: ${JSON.stringify(seen.playing)}`);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    test('getBounds() is the page\'s LatLngBounds, so map.fitBounds(overlay.getBounds()) works', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build);
        try {
            const result = await page.evaluate(() => {
                const bounds = window.__layer.getBounds();
                try {
                    window.__map.fitBounds(bounds, { animate: false });
                    return { isPagesClass: bounds instanceof window.__L.LatLngBounds, fit: 'ok' };
                } catch (e) {
                    return { isPagesClass: bounds instanceof window.__L.LatLngBounds, fit: e.message };
                }
            });
            assert.deepEqual(result, { isPagesClass: true, fit: 'ok' });
            await assertOnCorners(page);
        } finally { await context.close(); }
    });

    // A page that also loads Leaflet's global build has two copies of Leaflet.
    // The plugin extends the one it imported, leaves the other's global L alone,
    // and says so when handed a box from the other.
    test('with a second Leaflet on the page, the plugin keeps to the one it imported', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none&global=1', { video: false });
        try {
            const result = await page.evaluate(() => {
                const plugin = window.__plugin;
                let foreignBox;
                try {
                    plugin.distortableVideoOverlay(window.__videoUrl, new window.L.LatLngBounds([[13, -130], [32, -100]]));
                    foreignBox = 'did not throw';
                } catch (e) {
                    foreignBox = e instanceof TypeError ? e.message : `${e.constructor.name}: ${e.message}`;
                }
                return {
                    twoCopies: typeof window.L === 'object' && window.L.VideoOverlay !== window.__L.VideoOverlay,
                    registeredOnGlobal: typeof window.L.distortableVideoOverlay,
                    foreignBox,
                };
            });
            assert.equal(result.twoCopies, true, 'precondition: the global build is a second Leaflet');
            assert.equal(result.registeredOnGlobal, 'undefined');
            assert.match(result.foreignBox, /^DistortableVideoOverlay: the box is an L\.LatLngBounds from a different copy of Leaflet/);
        } finally { await context.close(); }
    });
});
