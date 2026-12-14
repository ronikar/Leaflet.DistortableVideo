// The plugin is a class apps build on, not just a layer they add: they subclass
// it, mix into it, change its defaults and hook its constructor. These pin down
// what that looks like from outside, on every Leaflet build in BUILDS, so how the
// class is defined can change without any of it changing.
//
// What a build cannot do is decided by asking that Leaflet, never by its version
// string: the 2.0 alphas still have extend() and initialize() and the 2.0 betas
// do not, so "is this Leaflet 1?" is the wrong question. Where a build lacks the
// API a test needs, the test is skipped and says so.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDS, TOLERANCE, useBrowser, cornerErrors } from './helpers/browser.mjs';

const browser = useBrowser();
const { open } = browser;

/**
 * Installs window.__facts(layer, Cls) in the page: everything a subclass test
 * checks about one constructed layer, as plain data. A layer built from the
 * fixture's corners has a north edge of 32.
 */
function installFacts(page) {
    return page.evaluate(() => {
        window.__hooked = [];
        window.__facts = (layer, Cls) => {
            const corners = layer.getCorners(), given = window.__corners;
            const element = layer.getElement();
            return {
                instanceOf: {
                    own: layer instanceof Cls,
                    DistortableVideoOverlay: layer instanceof L.DistortableVideoOverlay,
                    VideoOverlay: layer instanceof L.VideoOverlay,
                    Layer: layer instanceof L.Layer,
                },
                corners: !!corners && ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].every((k) =>
                    corners[k] && corners[k].lat === given[k].lat && corners[k].lng === given[k].lng),
                bounds: layer.getBounds() instanceof L.LatLngBounds && layer.getBounds().getNorth() === 32,
                onMap: window.__map.hasLayer(layer),
                options: { muted: layer.options.muted, className: layer.options.className },
                element: !!element && element.classList.contains(layer.options.className),
                hooks: window.__hooked.filter((h) => h === layer).length,
            };
        };
    });
}

const FACTS = (className, hooks = 1) => ({
    instanceOf: { own: true, DistortableVideoOverlay: true, VideoOverlay: true, Layer: true },
    corners: true, bounds: true, onMap: true,
    options: { muted: true, className }, element: true, hooks,
});

async function assertOnCorners(page, layer) {
    for (const [i, error] of (await cornerErrors(page, { layer })).entries()) {
        assert.ok(error <= TOLERANCE, `${layer}: corner ${i} is ${error.toFixed(1)}px out (max ${TOLERANCE})`);
    }
}

for (const build of BUILDS) describe(`class api (Leaflet ${build.name})`, () => {
    test('the class is on L, and the factory builds one', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const layer = L.distortableVideoOverlay(window.__videoUrl, window.__corners);
                return {
                    cls: typeof L.DistortableVideoOverlay,
                    factory: typeof L.distortableVideoOverlay,
                    instanceOf: [
                        layer instanceof L.DistortableVideoOverlay, layer instanceof L.VideoOverlay,
                        layer instanceof L.ImageOverlay, layer instanceof L.Layer,
                    ],
                };
            });
            assert.equal(result.cls, 'function');
            assert.equal(result.factory, 'function');
            assert.deepEqual(result.instanceOf, [true, true, true, true]);
        } finally { await context.close(); }
    });

    test('options default to what L.VideoOverlay has', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const plugin = new L.DistortableVideoOverlay(window.__videoUrl, window.__corners);
                const stock = new L.VideoOverlay(window.__videoUrl, window.__bounds);
                const keys = [], differ = [];
                for (const key in stock.options) {
                    keys.push(key);
                    if (plugin.options[key] !== stock.options[key]) {
                        differ.push(`${key}: ${plugin.options[key]} instead of ${stock.options[key]}`);
                    }
                }
                return { keys, differ };
            });
            assert.ok(result.keys.includes('opacity') && result.keys.includes('autoplay'),
                `precondition: VideoOverlay has defaults (${result.keys.join(', ')})`);
            assert.deepEqual(result.differ, [], 'every VideoOverlay default must reach the plugin');
        } finally { await context.close(); }
    });

    // How Leaflet 1 apps subclass, and the alphas still allow it: extend(), and an
    // initialize() that calls the parent's initialize() rather than a constructor.
    test('apps can subclass it with extend()', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            await installFacts(page);
            const result = await page.evaluate(() => {
                if (typeof L.VideoOverlay.extend !== 'function') return null;
                const Base = L.DistortableVideoOverlay;
                if (typeof Base.extend !== 'function') return { baseExtend: typeof Base.extend };

                Base.addInitHook(function () { window.__hooked.push(this); });

                const Sub = Base.extend({ options: { subOption: 1 }, foo() { return 'foo'; } });
                const SubSub = Sub.extend({ bar() { return 'bar'; } });
                const WithInitialize = Base.extend({
                    initialize(url, corners, options) {
                        Base.prototype.initialize.call(this, url, corners, options);
                        // The corners object is the plugin's own copy; the
                        // LatLngs in it are the ones passed in.
                        const own = this.getCorners();
                        this.initialized = !!own && own !== corners
                            && Object.keys(corners).every((k) => own[k] === corners[k]);
                    },
                });

                const out = { baseExtend: 'function', layers: {} };
                for (const [name, Cls] of [['__sub', Sub], ['__subSub', SubSub], ['__withInitialize', WithInitialize]]) {
                    try {
                        const layer = window[name] = new Cls(window.__videoUrl, window.__corners,
                            { muted: true, autoplay: false, className: name });
                        layer.addTo(window.__map);
                        out.layers[name] = window.__facts(layer, Cls);
                    } catch (e) {
                        out.layers[name] = { threw: e.message };
                    }
                }
                const { __sub: sub, __subSub: subSub, __withInitialize: withInitialize } = window;
                out.own = {
                    foo: sub && sub.foo(),
                    subOption: sub && sub.options.subOption,
                    inheritedDefault: sub && sub.options.opacity,
                    notOnBase: new Base(window.__videoUrl, window.__corners).options.subOption,
                    subSub: subSub && [subSub.foo(), subSub.bar(), subSub instanceof Sub],
                    initialized: withInitialize && withInitialize.initialized,
                };
                return out;
            });

            if (result === null) return t.skip(`Leaflet ${build.name} has no extend()`);
            assert.equal(result.baseExtend, 'function', 'L.DistortableVideoOverlay.extend must exist where Leaflet has extend()');
            assert.deepEqual(result.layers.__sub, FACTS('__sub'), 'Base.extend({...})');
            assert.deepEqual(result.layers.__subSub, FACTS('__subSub'), 'Sub.extend({...})');
            assert.deepEqual(result.layers.__withInitialize, FACTS('__withInitialize'),
                'extend() with an initialize() that calls the parent initialize()');
            assert.deepEqual(result.own, {
                foo: 'foo', subOption: 1, inheritedDefault: 1, notOnBase: undefined,
                subSub: ['foo', 'bar', true], initialized: true,
            });

            for (const layer of ['__sub', '__subSub', '__withInitialize']) await assertOnCorners(page, layer);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // A hook on the plugin must run for an ES subclass's instances exactly as a
    // hook on a stock Leaflet subclass does for its ES subclasses - which the
    // control measures. That is once, except on the 2.0 alphas: their
    // callInitHooks() reads each prototype's _initHooks through inheritance, so a
    // hook runs once more per ES class level that has no hooks of its own, for
    // stock classes and the plugin alike.
    test('apps can subclass it with an ES class', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            await installFacts(page);
            const result = await page.evaluate(() => {
                const Base = L.DistortableVideoOverlay;
                Base.addInitHook(function () { window.__hooked.push(this); });

                const Control = typeof L.VideoOverlay.extend === 'function'
                    ? L.VideoOverlay.extend({}) : class extends L.VideoOverlay { };
                const controlRuns = [];
                Control.addInitHook(function () { controlRuns.push(this); });
                class ControlSub extends Control { }
                class ControlSubSub extends ControlSub { }
                const controlSub = new ControlSub(window.__videoUrl, window.__bounds);
                const controlSubSub = new ControlSubSub(window.__videoUrl, window.__bounds);
                const control = {
                    sub: controlRuns.filter((r) => r === controlSub).length,
                    subSub: controlRuns.filter((r) => r === controlSubSub).length,
                };

                class Sub extends Base {
                    constructor(url, corners, options) {
                        super(url, corners, options);
                        this.x = 1;
                    }
                    foo() { return 'foo'; }
                }
                class SubSub extends Sub {
                    bar() { return 'bar'; }
                }

                const out = { control, layers: {} };
                for (const [name, Cls] of [['__sub', Sub], ['__subSub', SubSub]]) {
                    try {
                        const layer = window[name] = new Cls(window.__videoUrl, window.__corners,
                            { muted: true, autoplay: false, className: name });
                        layer.addTo(window.__map);
                        out.layers[name] = window.__facts(layer, Cls);
                    } catch (e) {
                        out.layers[name] = { threw: e.message };
                    }
                }
                const { __sub: sub, __subSub: subSub } = window;
                out.own = {
                    sub: sub && [sub.x, sub.foo()],
                    subSub: subSub && [subSub.x, subSub.foo(), subSub.bar(), subSub instanceof Sub],
                };
                return out;
            });

            const { control } = result;
            assert.ok(control.sub >= 1 && control.subSub >= 1, `precondition: the control's hooks run (${JSON.stringify(control)})`);
            assert.deepEqual(result.layers.__sub, FACTS('__sub', control.sub), 'class Sub extends L.DistortableVideoOverlay');
            assert.deepEqual(result.layers.__subSub, FACTS('__subSub', control.subSub), 'class SubSub extends Sub');
            assert.deepEqual(result.own, { sub: [1, 'foo'], subSub: [1, 'foo', 'bar', true] });

            for (const layer of ['__sub', '__subSub']) await assertOnCorners(page, layer);
            assert.deepEqual(await page.evaluate(() => window.__errors), []);
        } finally { await context.close(); }
    });

    // Leaflet 1 keeps defaults and hooks on prototypes, so a class that does not
    // own its own would change every VideoOverlay - or, for an ES class there,
    // hang its hooks on the parent - without anything failing on the plugin.
    test('include, mergeOptions and addInitHook change the plugin and nothing else', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const Base = L.DistortableVideoOverlay;
                const url = window.__videoUrl, corners = window.__corners, bounds = window.__bounds;
                const out = { statics: {} };
                for (const name of ['include', 'mergeOptions', 'addInitHook']) {
                    out.statics[name] = typeof L.VideoOverlay[name] !== 'function' ? 'not in this Leaflet'
                        : typeof Base[name] !== 'function' ? 'missing on the plugin' : 'ok';
                }
                if (Object.values(out.statics).some((s) => s !== 'ok')) return out;

                const runs = [];
                out.chainable = [
                    Base.include({ bar() { return 'bar'; } }) === Base,
                    Base.mergeOptions({ someOption: 7 }) === Base,
                    Base.addInitHook(function () { runs.push(this); }) === Base,
                ];

                const plugin = new Base(url, corners);
                const overridden = new Base(url, corners, { someOption: 8 });
                const fromFactory = L.distortableVideoOverlay(url, corners);
                const stock = {
                    VideoOverlay: new L.VideoOverlay(url, bounds),
                    ImageOverlay: new L.ImageOverlay('/examples/media/basemap.jpg', bounds),
                };
                const count = (layer) => runs.filter((r) => r === layer).length;

                out.include = {
                    plugin: typeof plugin.bar === 'function' && plugin.bar(),
                    leakedTo: Object.keys(stock).filter((k) => 'bar' in stock[k]),
                };
                out.mergeOptions = {
                    plugin: plugin.options.someOption,
                    overridden: overridden.options.someOption,
                    fromFactory: fromFactory.options.someOption,
                    leakedTo: Object.keys(stock).filter((k) => 'someOption' in stock[k].options),
                };
                out.addInitHook = {
                    plugin: count(plugin), overridden: count(overridden), fromFactory: count(fromFactory),
                    leakedTo: Object.keys(stock).filter((k) => count(stock[k]) > 0),
                };
                return out;
            });

            assert.deepEqual(result.statics, { include: 'ok', mergeOptions: 'ok', addInitHook: 'ok' });
            assert.deepEqual(result.chainable, [true, true, true], 'each returns the class');
            assert.deepEqual(result.include, { plugin: 'bar', leakedTo: [] }, 'include()');
            assert.deepEqual(result.mergeOptions,
                { plugin: 7, overridden: 8, fromFactory: 7, leakedTo: [] }, 'mergeOptions()');
            assert.deepEqual(result.addInitHook,
                { plugin: 1, overridden: 1, fromFactory: 1, leakedTo: [] }, 'addInitHook(): once per plugin instance');
        } finally { await context.close(); }
    });

    // Leaflet 1 and the alphas run init hooks after initialize(), so a hook sees
    // the corners - that is today's behaviour there and must stay. On the 2.0
    // betas a class's own hooks run before its constructor body unless it opts
    // in (static initHooks + callInitHooks(), MIGRATION.md section 12); the
    // plugin opts in, so the same holds there.
    test('an init hook sees the corners already set', async (t) => {
        if (browser.unavailable) return t.skip(browser.unavailable);
        const { context, page } = await open(build, 'layer=none', { video: false });
        try {
            const result = await page.evaluate(() => {
                const seen = [];
                L.DistortableVideoOverlay.addInitHook(function () {
                    const corners = this.getCorners();
                    seen.push({
                        corners: !!corners && corners.topLeft === window.__corners.topLeft
                            && corners.bottomRight === window.__corners.bottomRight,
                        north: this.getBounds() && this.getBounds().isValid() ? this.getBounds().getNorth() : null,
                    });
                });
                new L.DistortableVideoOverlay(window.__videoUrl, window.__corners);
                return seen;
            });

            assert.deepEqual(result, [{ corners: true, north: 32 }]);
        } finally { await context.close(); }
    });
});
