// What a consumer gets from the built bundle, and that registering on L can
// never crash again.
//
// 1.0.0 threw on require() whenever Leaflet resolved as a real ES module,
// because a module namespace is non-extensible and the plugin assigned onto it.
// Rather than install every Leaflet version, these tests hand the UMD a stub L
// through the module loader - a frozen one to stand in for an ES namespace, an
// ordinary object to stand in for a <script> global - in the two shapes Leaflet's
// classes have come in: extend() and initialize() (1.x and the 2.0 alphas), and
// ES classes only (the 2.0 betas).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Minimal stand-in for the Leaflet surface the plugin touches at load time, as
 * Leaflet 1.x and the 2.0 alphas have it: a static extend(), defaults on the
 * prototype, and set-up in initialize().
 */
function leafletStub() {
    class VideoOverlay {
        static extend(props) {
            const Sub = class extends this { };
            Object.assign(Sub.prototype, props);
            return Sub;
        }
        static include(props) { Object.assign(this.prototype, props); return this; }
        static mergeOptions(options) { Object.assign(this.prototype.options, options); return this; }
        static addInitHook() { return this; }
        getEvents() { return { zoom: null, viewreset: null, zoomanim: null }; }
    }
    VideoOverlay.prototype.options = { opacity: 1, autoplay: true, loop: true };
    VideoOverlay.prototype._initImage = () => { };
    return {
        version: '1.9.4', VideoOverlay,
        Util: { setOptions() { }, extend: Object.assign }, LatLngBounds: class { },
    };
}

/**
 * The same surface as Leaflet 2.0.0-beta.1 onwards has it: ES classes only. There
 * is no static extend(), defaults live in a static defaultOptions, and the base
 * constructor throws when the instance has an initialize() method. The global
 * build's L is an ordinary object, as here.
 */
function leaflet2BetaStub() {
    class Class {
        static include(props) { Object.assign(this.prototype, props); return this; }
        static mergeOptions(options) {
            if (!Object.hasOwn(this, 'defaultOptions')) {
                this.defaultOptions = Object.create(this.defaultOptions ?? Object.prototype);
            }
            Object.assign(this.defaultOptions, options);
            return this;
        }
        static addInitHook() { return this; }
        constructor() {
            if (this.initialize) {
                throw new Error(`${this.constructor.name}: initialize() is not called in Leaflet 2.`);
            }
        }
        callInitHooks() { }
    }
    class VideoOverlay extends Class {
        static defaultOptions = { opacity: 1, autoplay: true, loop: true };
        getEvents() { return { zoom: null, viewreset: null, moveend: null, zoomanim: null }; }
        _initImage() { }
    }
    return {
        version: '2.0.0-beta.6', Class, VideoOverlay,
        Util: { setOptions() { } }, LatLngBounds: class { }, LatLng: class { },
    };
}

const SHAPES = [
    ['Leaflet 1 / 2.0 alpha shape', leafletStub],
    ['Leaflet 2.0 beta shape', leaflet2BetaStub],
];

/** Load dist/<file> with require('leaflet') resolving to `stub`. */
function loadWithLeaflet(file, stub) {
    const path = join(root, 'dist', file);
    const original = Module._load;
    Module._load = function (request, ...rest) {
        if (request === 'leaflet') return stub;
        return original.call(this, request, ...rest);
    };
    try {
        delete require.cache[require.resolve(path)];
        return require(path);
    } finally {
        Module._load = original;
    }
}

for (const file of ['index.js', 'index.min.js']) for (const [shape, makeL] of SHAPES) {
    test(`${file} (${shape}): exports the factory and the class`, () => {
        const m = loadWithLeaflet(file, makeL());

        assert.equal(typeof m.distortableVideoOverlay, 'function', 'named factory');
        assert.equal(typeof m.DistortableVideoOverlay, 'function', 'named class');
        assert.equal(m.default, m.distortableVideoOverlay, 'default is the factory');
    });

    test(`${file} (${shape}): the class extends the L.VideoOverlay it was given`, () => {
        const L = makeL();
        const m = loadWithLeaflet(file, L);

        assert.ok(m.DistortableVideoOverlay.prototype instanceof L.VideoOverlay);
    });

    test(`${file} (${shape}): registers on a mutable L`, () => {
        const L = makeL();
        loadWithLeaflet(file, L);

        assert.equal(typeof L.distortableVideoOverlay, 'function');
        assert.equal(typeof L.DistortableVideoOverlay, 'function');
    });

    // The 1.0.0 crash: TypeError: Cannot add property DistortableVideoOverlay,
    // object is not extensible.
    test(`${file} (${shape}): does not throw when L is frozen, and still exports`, () => {
        const L = Object.freeze(makeL());

        let m;
        assert.doesNotThrow(() => { m = loadWithLeaflet(file, L); });
        assert.equal(typeof m.distortableVideoOverlay, 'function',
            'named exports must still work when the L registration is skipped');
        assert.equal(L.distortableVideoOverlay, undefined, 'must not have been added to a frozen L');
    });

    test(`${file} (${shape}): binds resize so a hidden container can recover`, () => {
        const L = makeL();
        const m = loadWithLeaflet(file, L);
        const events = m.DistortableVideoOverlay.prototype.getEvents.call({});

        // Without this the first _reset on a 0x0 viewport is never retried and
        // the video is left with no transform at all.
        assert.ok('resize' in events, 'getEvents must include resize');
    });
}

test('package.json points at files that exist and ship', () => {
    const pkg = require(join(root, 'package.json'));

    assert.ok(require.resolve(join(root, pkg.main)), 'main');
    assert.ok(require.resolve(join(root, pkg.types)), 'types');
    assert.equal(pkg.dependencies, undefined, 'no runtime dependencies');
    assert.ok(pkg.peerDependencies.leaflet.includes('1'), 'leaflet 1 in peer range');
    assert.ok(pkg.peerDependencies.leaflet.includes('2'), 'leaflet 2 in peer range');
});
