// What the browser suites share: the Leaflet builds they run against, the
// browser and server lifecycle, opening the fixture, and the page-side probes.
//
// The browser is skipped when playwright or its browser is missing, so
// `npm test` still works on a machine that has not run `npx playwright install
// chromium` - but never in CI, where a silent skip would turn a broken browser
// into a green build and quietly stop protecting anything.

import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { serve } from './server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// The engine the suites drive: BROWSER=chromium (the default), firefox or
// webkit, after `npx playwright install <engine>`. CI runs all three, because
// the plugin's whole output is a matrix3d transform on a <video>, which is where
// engines differ. Any other value is an error, in CI or not: falling back to
// Chromium would let a typo report a Chromium run as a Firefox one.
//
// xdg-open and Python's webbrowser read BROWSER too, as a command to open URLs
// with. A shell that sets it for them gets this error; unset it for npm test.
const ENGINES = ['chromium', 'firefox', 'webkit'];
export const ENGINE = process.env.BROWSER || 'chromium';
if (!ENGINES.includes(ENGINE)) {
    throw new Error(`BROWSER=${ENGINE} is not a browser the tests can drive - use one of ${ENGINES.join(', ')}, `
        + 'or leave it unset for chromium');
}

// Every browser suite runs once per entry. `query` selects the vendored build in
// test/fixtures/overlay.html, and `version` is the L.version it must report, so
// a build that quietly fails to load or is the wrong file cannot pass as
// another. Adding a build is its files in examples/vendor/ plus one line here.
//
// Two betas, because the betas differ in what the plugin touches: 2.0.0-beta.6
// wraps an overlay's image in a clipping box and beta.1 to beta.5 do not. 1.2.0
// assumed the box and threw from addTo() on beta.1 to beta.5, which a suite
// that only ran beta.6 could not see.
export const BUILDS = [
    { name: '1.9.4', query: 'leaflet=1', version: '1.9.4' },
    { name: '2.0.0-alpha.1', query: 'leaflet=2-alpha', version: '2.0.0-alpha.1' },
    { name: '2.0.0-beta.1', query: 'leaflet=2-beta1', version: '2.0.0-beta.1' },
    { name: '2.0.0-beta.6', query: 'leaflet=2', version: '2.0.0-beta.6' },
];

// LEAFLET_NEXT=<version> adds one build that is not vendored: a Leaflet 2
// release that tools/fetch-leaflet-next.mjs has downloaded from npm into
// examples/vendor/leaflet2-next-global.js and leaflet2-next.css (git-ignored),
// held to that version like the rest. The weekly leaflet-next workflow runs the
// suites this way, to hear about a Leaflet 2 release that breaks the plugin
// before users do:
//
//   LEAFLET_NEXT=$(node tools/fetch-leaflet-next.mjs) npm test
const next = process.env.LEAFLET_NEXT;
if (next) {
    if (!existsSync(join(root, 'examples', 'vendor', 'leaflet2-next-global.js'))) {
        throw new Error(`LEAFLET_NEXT=${next}, but examples/vendor/leaflet2-next-global.js is missing - `
            + `fetch it with: node tools/fetch-leaflet-next.mjs ${next}`);
    }
    BUILDS.push({ name: `${next} from npm`, query: 'leaflet=2-next', version: next });
}

export const VIEWPORT = { width: 1000, height: 700 };
export const TOLERANCE = 3; // px

/**
 * Registers the suite-wide before/after hooks and returns the handle the tests
 * use. `unavailable` is set (outside CI) when there is no browser to drive.
 */
export function useBrowser() {
    let browser, server;
    const handle = { unavailable: undefined, load, open, withPage };

    before(async () => {
        try {
            const playwright = await import('playwright');
            browser = await playwright[ENGINE].launch();
        } catch (error) {
            const why = `playwright ${ENGINE} unavailable: ${error.message.split('\n')[0]}`;
            if (process.env.CI) throw new Error(`${why} - refusing to skip the render tests in CI`);
            handle.unavailable = why;
            return;
        }
        // Named in the output, so a CI log shows which engine and release it
        // actually ran rather than which one the job asked for.
        console.log(`browser: ${browser.browserType().name()} ${browser.version()}`);
        server = await serve(root);
    });

    after(async () => {
        await browser?.close();
        await server?.close();
    });

    /**
     * Load the fixture on `build` and report how far it got, without judging:
     * { context, page, fatal, errors, version }. The caller closes the context.
     * The fixture is overlay.html unless the build names another.
     */
    async function load(build, query = '') {
        const context = await browser.newContext({ viewport: VIEWPORT });
        try {
            const page = await context.newPage();
            const fixture = build.fixture || 'overlay.html';
            await page.goto(`${server.origin}/test/fixtures/${fixture}?${build.query}&${query}`, { waitUntil: 'load' });
            await page.waitForFunction(() => window.__ready === true || window.__fatal !== undefined,
                null, { timeout: 10000 });

            const state = await page.evaluate(() => ({
                fatal: window.__fatal, errors: window.__errors, version: window.__leafletVersion,
            }));
            return { context, page, ...state };
        } catch (error) {
            await context.close();
            throw error;
        }
    }

    /**
     * Load the fixture on `build`, ready for a test. Fails at once, with the
     * page's own error, when the fixture could not build its map and layer -
     * which is how a plugin that throws on load shows up - rather than waiting
     * for a timeout.
     *
     * `video: false` skips waiting for the fixture's video to have data, for
     * pages opened with layer=none.
     */
    async function open(build, query = '', { video = true } = {}) {
        const { context, page, fatal, errors, version } = await load(build, query);
        try {
            if (fatal !== undefined) {
                const earlier = errors.length ? ` - page errors: ${errors.join(' | ')}` : '';
                throw new Error(`fixture failed on Leaflet ${build.name}: ${fatal}${earlier}`);
            }
            if (!isVersion(version, build.version)) {
                throw new Error(`fixture should be running Leaflet ${build.version}, got ${version}`);
            }

            if (video) {
                await page.waitForFunction(() => {
                    const v = window.__layer && window.__layer.getElement();
                    return v && v.readyState >= 2;
                }, null, { timeout: 20000 });
            }
            return { context, page };
        } catch (error) {
            await context.close();
            throw error;
        }
    }

    /**
     * withPage(t, build, query?, options?, fn): skip `t` when there is no
     * browser, otherwise open() the fixture, run fn(page, context) and close the
     * context afterwards, whatever happens.
     */
    async function withPage(t, ...args) {
        const fn = args.pop();
        if (handle.unavailable) return t.skip(handle.unavailable);
        const { context, page } = await open(...args);
        try {
            return await fn(page, context);
        } finally {
            await context.close();
        }
    }

    return handle;
}

/** L.version can carry build metadata, as 1.5.1+build.2e3e0ffb does. */
export function isVersion(actual, expected) {
    return typeof actual === 'string' && actual.split('+')[0] === expected;
}

/**
 * Map a layer's video corners through its computed transform and return how far
 * each lands from where Leaflet places the corner it was given.
 *
 * `layer` and `corners` name window globals in the fixture page.
 */
export function cornerErrors(page, { layer = '__layer', corners = '__corners' } = {}) {
    return page.evaluate(({ layer, corners }) => {
        const video = window[layer].getElement();
        const matrix = new DOMMatrix(getComputedStyle(video).transform);
        const width = parseFloat(video.style.width);
        const height = parseFloat(video.style.height);

        const pane = video.parentElement.getBoundingClientRect();
        const container = window.__map.getContainer().getBoundingClientRect();

        const project = (x, y) => {
            const p = matrix.transformPoint(new DOMPoint(x, y));
            const w = p.w || 1;
            return { x: p.x / w + pane.left, y: p.y / w + pane.top };
        };

        const order = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];
        const drawn = [project(0, 0), project(width, 0), project(width, height), project(0, height)];

        return order.map((name, i) => {
            const expected = window.__map.latLngToContainerPoint(window[corners][name]);
            return Math.hypot(drawn[i].x - (container.left + expected.x),
                              drawn[i].y - (container.top + expected.y));
        });
    }, { layer, corners });
}

/**
 * Assert that every corner of a layer's video is within TOLERANCE of where
 * Leaflet places it. `layer` and `corners` are as for cornerErrors(); `when`
 * says which check this is in the failure message.
 */
export async function assertOnCorners(page, { layer, corners, when } = {}) {
    const names = {};
    if (layer) names.layer = layer;
    if (corners) names.corners = corners;
    for (const [i, error] of (await cornerErrors(page, names)).entries()) {
        assert.ok(error <= TOLERANCE, `${layer ? layer + ': ' : ''}corner ${i} is ${error.toFixed(1)}px out`
            + `${when ? ' ' + when : ''} (max ${TOLERANCE})`);
    }
}

/**
 * Start an animated zoom by `delta` levels, freeze it part-way, and measure how
 * far each of the video's corners is from where the map is drawing that corner
 * at that moment.
 *
 * The reference is a zero-size L.Marker at each corner's LatLng: Leaflet
 * animates markers itself, in the same transition as the video, so at any
 * instant a marker is where that point of the map is. Freezing goes through the
 * Web Animations API - every running animation is paused and set to `fraction`
 * of its duration - so the result does not depend on frame timing.
 *
 * Everything is read in one task, right after Leaflet starts the transition:
 * Leaflet ends the zoom on a 250ms timer whether or not the transitions are
 * paused, and that redraws the video at the final zoom. The animations are
 * then resumed and this waits for zoomend.
 *
 * `jump` is how far each corner moves between the last frame of the transition
 * and the redraw at zoomend. Nothing marks the end of the transition, so a
 * transition that ends off the corners shows up as a visible jump here even
 * when the redraw puts the video back exactly.
 *
 * Runs in the page. `layer` and `corners` name window globals.
 */
export function zoomDrift(page, { delta, fraction = 0.5, layer = '__layer', corners = '__corners' }) {
    return page.evaluate(async ({ delta, fraction, layer: layerName, corners: cornersName }) => {
        const map = window.__map, video = window[layerName].getElement(), corners = window[cornersName];
        const order = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

        const markers = order.map((k) => new L.Marker(corners[k], {
            icon: new L.DivIcon({ iconSize: [0, 0], iconAnchor: [0, 0], className: '' }),
            interactive: false,
        }).addTo(map));
        const markerCorners = () => markers.map((m) => {
            const r = m.getElement().getBoundingClientRect();
            return { x: r.left, y: r.top };
        });
        const videoCorners = () => {
            const matrix = new DOMMatrix(getComputedStyle(video).transform);
            const pane = video.parentElement.getBoundingClientRect();
            const w = parseFloat(video.style.width), h = parseFloat(video.style.height);
            return [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => {
                const p = matrix.transformPoint(new DOMPoint(x, y));
                return { x: p.x / p.w + pane.left, y: p.y / p.w + pane.top };
            });
        };

        // A transition needs a computed style to start from, and a marker that
        // has never been styled jumps straight to its end. Reading the layout
        // styles them, and two frames let the page settle.
        const start = markerCorners();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const fromZoom = map.getZoom();
        // Registered before the zoom starts, so it cannot be missed.
        const zoomEnded = new Promise((resolve, reject) => {
            map.once('zoomend', resolve);
            setTimeout(() => reject(new Error('zoomend did not fire')), 5000);
        });
        const frozen = await new Promise((resolve, reject) => {
            // Leaflet starts the zoom in an animation frame, setting each layer's
            // end transform in its zoomanim handler. The microtask runs once
            // every handler has.
            map.once('zoomanim', () => queueMicrotask(() => {
                try {
                    // getAnimations() flushes styles, which creates the transitions.
                    const animations = document.getAnimations();
                    animations.forEach((a) => a.pause());
                    animations.forEach((a) => { a.currentTime = a.effect.getComputedTiming().duration * fraction; });

                    const targets = animations.map((a) => a.effect.target);
                    const drawn = videoCorners(), expected = markerCorners();

                    // The last frame of the transition, then back to where it was.
                    animations.forEach((a) => { a.currentTime = a.effect.getComputedTiming().duration; });
                    const last = videoCorners();
                    animations.forEach((a) => { a.currentTime = a.effect.getComputedTiming().duration * fraction; });

                    resolve({
                        animated: {
                            video: targets.includes(video),
                            markers: markers.filter((m) => targets.includes(m.getElement())).length,
                        },
                        drift: order.map((_, i) => Math.hypot(drawn[i].x - expected[i].x, drawn[i].y - expected[i].y)),
                        markerTravel: Math.max(...expected.map((p, i) => Math.hypot(p.x - start[i].x, p.y - start[i].y))),
                        last,
                    });
                    animations.forEach((a) => a.play());
                } catch (error) {
                    reject(error);
                }
            }));
            map.setZoom(fromZoom + delta, { animate: true });
        });

        await zoomEnded;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const redrawn = videoCorners();
        const { last, ...result } = frozen;
        markers.forEach((m) => m.remove());
        return {
            ...result,
            jump: order.map((_, i) => Math.hypot(redrawn[i].x - last[i].x, redrawn[i].y - last[i].y)),
            zoom: [fromZoom, map.getZoom()],
        };
    }, { delta, fraction, layer, corners });
}

/**
 * Whether a layer's video can actually be seen, judged by what the browser
 * paints and hit-tests rather than by any one implementation's DOM:
 *
 *  - missed:   points well inside the projected quad where the topmost element
 *              is not the video. Catches an ancestor that clips it away, a
 *              transform that puts it elsewhere, or something drawn over it.
 *  - blockers: anything from the video up to its pane that hides it - display
 *              none, visibility, zero opacity, or a clipping box (overflow,
 *              clip-path) that leaves probe points outside.
 *  - playing:  the autoplaying video is not paused and its time moves. Chrome
 *              pauses a muted autoplay video it considers not visible, so a
 *              video clipped to nothing also stops here.
 *
 * Runs in the page. `layer` and `corners` name window globals.
 */
export function probeVisibility(page, { layer = '__layer', corners = '__corners', play = true } = {}) {
    return page.evaluate(async ({ layer: layerName, corners: cornersName, play }) => {
        const layer = window[layerName], map = window.__map, video = layer.getElement();
        const corners = window[cornersName];
        const describe = (el) => !el ? 'nothing'
            : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string'
                ? '.' + el.className.trim().split(/\s+/).join('.') : '');

        const box = map.getContainer().getBoundingClientRect();
        const quad = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((k) => {
            const p = map.latLngToContainerPoint(corners[k]);
            return { x: box.left + p.x, y: box.top + p.y };
        });
        const centre = {
            x: quad.reduce((s, p) => s + p.x, 0) / 4,
            y: quad.reduce((s, p) => s + p.y, 0) / 4,
        };
        // The centre and points 60% of the way to each corner: inside any convex
        // quad, and clear of the map's controls in the container's corners.
        const probes = [centre, ...quad.map((p) => ({
            x: centre.x + (p.x - centre.x) * 0.6,
            y: centre.y + (p.y - centre.y) * 0.6,
        }))];

        // Leaflet makes a non-interactive overlay transparent to the pointer, which
        // elementFromPoint honours too. Lift that on the video for the probe only.
        const pointerEvents = video.style.pointerEvents;
        video.style.pointerEvents = 'auto';
        const missed = [];
        for (const p of probes) {
            const hit = document.elementFromPoint(p.x, p.y);
            if (!(hit === video || video.contains(hit))) {
                missed.push(`(${Math.round(p.x)}, ${Math.round(p.y)}) hits ${describe(hit)}`);
            }
        }
        video.style.pointerEvents = pointerEvents;

        const pane = layer.getPane();
        const blockers = [];
        if (!pane || !pane.contains(video)) blockers.push('the video is not inside its pane');
        for (let el = video; el && el !== pane; el = el.parentElement) {
            const cs = getComputedStyle(el);
            const name = describe(el);
            if (cs.display === 'none') blockers.push(`${name} is display:none`);
            if (cs.visibility !== 'visible') blockers.push(`${name} is visibility:${cs.visibility}`);
            if (parseFloat(cs.opacity) === 0) blockers.push(`${name} has opacity 0`);

            // A replaced element clips to its own box, which is the video itself.
            if (el === video) continue;
            const clips = cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.clipPath !== 'none';
            if (!clips) continue;
            const r = el.getBoundingClientRect();
            const outside = probes.filter((p) => p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom);
            if (outside.length) {
                blockers.push(`${name} clips (overflow ${cs.overflowX}/${cs.overflowY}, clip-path ${cs.clipPath}, `
                    + `${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}) `
                    + `and cuts off ${outside.length} of ${probes.length} points inside the quad`);
            }
        }

        let playing = null;
        if (play) {
            const start = video.currentTime;
            const deadline = performance.now() + 4000;
            while (performance.now() < deadline && (video.paused || video.currentTime === start)) {
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
            playing = {
                paused: video.paused, start, now: video.currentTime,
                advanced: video.currentTime !== start, muted: video.muted, autoplay: video.autoplay,
                readyState: video.readyState,
            };
        }

        const rect = video.getBoundingClientRect();
        return { missed, blockers, playing, size: [Math.round(rect.width), Math.round(rect.height)] };
    }, { layer, corners, play });
}
