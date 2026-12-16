// What a consumer gets from the built bundles, and that registering on L can
// never crash again.
//
// 1.0.0 threw on require() whenever Leaflet resolved as a real ES module,
// because a module namespace is non-extensible and the plugin assigned onto it.
// Rather than install every Leaflet version, these tests hand the UMD a stub L
// through the module loader - a frozen one to stand in for an ES namespace, an
// ordinary object to stand in for a <script> global - in the two shapes Leaflet's
// classes have come in: extend() and initialize() (1.x and the 2.0 alphas), and
// ES classes only (the 2.0 betas).

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readFileSync, readdirSync, statSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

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

// --- the ES module build ------------------------------------------------------
//
// dist/index.mjs imports 'leaflet' by name, so each test gives it a stub package
// of that name in a directory of its own, next to a copy of the build. The stub
// takes the form Node gives the real thing: a CommonJS module with named
// exports, as Leaflet 1 is, whose module.exports an ES module sees as its
// default export; or an ES module, as Leaflet 2 is, whose namespace takes no
// new properties.

const scratch = mkdtempSync(join(tmpdir(), 'leaflet-distortable-video-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
let cases = 0;

const ESM_SHAPES = [
    ['Leaflet 1 shape, CommonJS', leafletStub, 'commonjs'],
    ['2.0 alpha shape, ES module', leafletStub, 'module'],
    ['2.0 beta shape, ES module', leaflet2BetaStub, 'module'],
];

/**
 * Import a fresh copy of dist/<files>[0] with 'leaflet' resolving to `stub`.
 * With `requireError`, a require('leaflet') throws an error with that code, as
 * Node before 20.19 and 22.12 does for an ES module Leaflet, and only `import`
 * reaches the stub.
 */
async function importWithLeaflet(files, stub, format, requireError) {
    const dir = join(scratch, String(++cases));
    const leaflet = join(dir, 'node_modules', 'leaflet');
    mkdirSync(leaflet, { recursive: true });
    for (const file of files) copyFileSync(join(root, 'dist', file), join(dir, file));

    // Read through a global, so the stub's classes are the very ones the test
    // holds. cjs-module-lexer finds `exports.name =`, as it does in Leaflet 1.
    const key = `__leafletStub${cases}`;
    globalThis[key] = stub;
    const names = Object.keys(stub);
    const manifest = { name: 'leaflet', type: format, main: 'index.js' };
    if (requireError) {
        manifest.exports = { require: './require.cjs', default: './index.js' };
        writeFileSync(join(leaflet, 'require.cjs'),
            `throw Object.assign(new Error('require() of leaflet'), { code: '${requireError}' });`);
    }
    writeFileSync(join(leaflet, 'package.json'), JSON.stringify(manifest));
    writeFileSync(join(leaflet, 'index.js'), names.map((name) => format === 'commonjs'
        ? `exports.${name} = globalThis.${key}.${name};`
        : `export const ${name} = globalThis.${key}.${name};`).join('\n'));

    const module = await import(pathToFileURL(join(dir, files[0])).href);
    return { module, requireLeaflet: () => createRequire(join(dir, 'x.js'))('leaflet') };
}

/**
 * Up to 1.2 an ES module's default import was, in some bundlers, the UMD's
 * module.exports, and in others the factory. 1.3.0 made it the factory
 * everywhere, carrying the module object's properties, but in another order
 * and without __esModule. The factory now has the module object's keys in its
 * order, and its non-enumerable __esModule, so that only typeof tells them
 * apart.
 */
function assertLikeModuleObject(value) {
    assert.equal(typeof value, 'function', 'still callable, as where 1.2 gave the factory');
    assert.deepEqual(Object.keys(value), ['DistortableVideoOverlay', 'default', 'distortableVideoOverlay'],
        "the keys of 1.2's module.exports, in its order");
    assert.deepEqual(Object.getOwnPropertyDescriptor(value, '__esModule'),
        { value: true, writable: false, enumerable: false, configurable: false });
}

/** Run `fn` with a browser-like global window.L, as Leaflet 1 sets it. */
async function withWindowL(L, fn) {
    globalThis.window = { L };
    try { return await fn(); } finally { delete globalThis.window; }
}

for (const file of ['index.mjs', 'index.min.mjs']) for (const [shape, makeL, format] of ESM_SHAPES) {
    test(`${file} (${shape}): exports the factory as the default and by name, and the class`, async () => {
        const L = makeL();
        const { module: m } = await importWithLeaflet([file], L, format);

        assert.deepEqual(Object.keys(m).sort(), ['DistortableVideoOverlay', 'default', 'distortableVideoOverlay']);
        assert.equal(typeof m.distortableVideoOverlay, 'function', 'named factory');
        assert.equal(m.default, m.distortableVideoOverlay, 'default is the factory');
        assert.ok(m.DistortableVideoOverlay.prototype instanceof L.VideoOverlay, 'extends the L.VideoOverlay it imported');

        // Up to 1.2 an ES module's default import was the UMD's module.exports,
        // so code reads these off it.
        assert.equal(m.default.distortableVideoOverlay, m.distortableVideoOverlay);
        assert.equal(m.default.DistortableVideoOverlay, m.DistortableVideoOverlay);
        assert.equal(m.default.default, m.distortableVideoOverlay);
        assertLikeModuleObject(m.default);
    });

    test(`${file} (${shape}): binds resize so a hidden container can recover`, async () => {
        const { module: m } = await importWithLeaflet([file], makeL(), format);
        assert.ok('resize' in m.DistortableVideoOverlay.prototype.getEvents.call({}));
    });

    test(`${file} (${shape}): registers on Leaflet's window.L, and on no other Leaflet's`, async () => {
        const L = makeL();
        const same = Object.assign({}, L);
        await withWindowL(same, () => importWithLeaflet([file], L, format));
        assert.equal(typeof same.distortableVideoOverlay, 'function', 'window.L of the same Leaflet');
        assert.equal(typeof same.DistortableVideoOverlay, 'function');

        const other = makeL();
        await withWindowL(other, () => importWithLeaflet([file], makeL(), format));
        assert.equal(other.distortableVideoOverlay, undefined, 'window.L of another copy of Leaflet');

        const frozen = Object.freeze(Object.assign({}, L));
        await assert.doesNotReject(withWindowL(frozen, () => importWithLeaflet([file], L, format)));
        assert.equal(frozen.distortableVideoOverlay, undefined);
    });
}

// What Leaflet 1's `import L from 'leaflet'` and its require('leaflet') return.
for (const file of ['index.mjs', 'index.min.mjs']) {
    test(`${file} (Leaflet 1 shape, CommonJS): registers on module.exports, as the UMD does`, async () => {
        const { module: m, requireLeaflet } = await importWithLeaflet([file], leafletStub(), 'commonjs');
        assert.equal(requireLeaflet().distortableVideoOverlay, m.distortableVideoOverlay);
        assert.equal(requireLeaflet().DistortableVideoOverlay, m.DistortableVideoOverlay);
    });
}

test('dist/index.mjs imports nothing but leaflet', () => {
    const source = readFileSync(join(root, 'dist', 'index.mjs'), 'utf8');
    assert.deepEqual([...source.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]), ['leaflet']);
});

// The entries "exports" gives webpack's and Node's import: the UMD, re-exported
// with the factory as the default export. There the UMD's require('leaflet')
// returns an object with Leaflet's exports whatever form Leaflet takes, so the
// stub is CommonJS.
for (const entry of ['index.webpack.mjs', 'index.node.mjs']) for (const [shape, makeL] of SHAPES) {
    test(`${entry} (${shape}): the UMD's exports, with the factory as the default`, async () => {
        const L = makeL();
        const { module: m, requireLeaflet } = await importWithLeaflet([entry, 'index.js'], L, 'commonjs');
        const umd = createRequire(join(scratch, String(cases), 'x.js'))('./index.js');

        assert.deepEqual(Object.keys(m).sort(), ['DistortableVideoOverlay', 'default', 'distortableVideoOverlay']);
        assert.equal(m.default, umd.distortableVideoOverlay);
        assert.equal(m.distortableVideoOverlay, umd.distortableVideoOverlay, 'the class a require() gets: one plugin');
        assert.equal(m.DistortableVideoOverlay, umd.DistortableVideoOverlay);
        assert.equal(m.default.DistortableVideoOverlay, m.DistortableVideoOverlay, 'what 1.2 code reads off the default');
        assertLikeModuleObject(m.default);
        assert.deepEqual(Object.keys(m.default), Object.keys(umd), "the keys of the UMD's module.exports");
        assert.ok(m.DistortableVideoOverlay.prototype instanceof L.VideoOverlay);
        assert.equal(requireLeaflet().distortableVideoOverlay, m.distortableVideoOverlay, 'registered as the UMD registers');
    });
}

// Node 16 and 18 cannot require() Leaflet 2, so the UMD cannot load there, and
// up to 1.2 neither could the plugin, by require() or by import.
test('index.node.mjs: where require() cannot load Leaflet, loads the ES module build', async () => {
    const L = leaflet2BetaStub();
    const { module: m } = await importWithLeaflet(['index.node.mjs', 'index.js', 'index.mjs'], L, 'module', 'ERR_REQUIRE_ESM');
    const esm = await import(pathToFileURL(join(scratch, String(cases), 'index.mjs')).href);

    assert.equal(m.DistortableVideoOverlay, esm.DistortableVideoOverlay);
    assert.equal(m.default, esm.default);
    assert.ok(m.DistortableVideoOverlay.prototype instanceof L.VideoOverlay);
});

test('index.node.mjs: any other error from loading the UMD is thrown', async () => {
    await assert.rejects(importWithLeaflet(['index.node.mjs', 'index.js', 'index.mjs'], leaflet2BetaStub(), 'module', 'ERR_SOMETHING_ELSE'),
        { code: 'ERR_SOMETHING_ELSE' });
});

// --- package.json --------------------------------------------------------------

const pkg = require(join(root, 'package.json'));

test('package.json points at files that exist and ship', () => {
    assert.ok(require.resolve(join(root, pkg.main)), 'main');
    assert.ok(require.resolve(join(root, pkg.module)), 'module');
    assert.ok(require.resolve(join(root, pkg.types)), 'types');
    assert.equal(pkg.dependencies, undefined, 'no runtime dependencies');
    assert.ok(pkg.peerDependencies.leaflet.includes('1'), 'leaflet 1 in peer range');
    assert.ok(pkg.peerDependencies.leaflet.includes('2'), 'leaflet 2 in peer range');

    const targets = [];
    const walk = (value) => typeof value === 'string' ? targets.push(value) : Object.values(value).forEach(walk);
    walk(pkg.exports);
    for (const target of targets.filter((t) => !t.includes('*'))) {
        assert.ok(existsSync(join(root, target)), `exports target ${target}`);
        assert.ok(pkg.files.some((f) => target.startsWith(`./${f}`) || target === './package.json'), `${target} ships`);
    }
});

// The package can import itself by name, through "exports", as a consumer would.
test('"exports" gives Node\'s require the UMD and its import the entry over it', () => {
    const self = createRequire(join(root, 'x.js'));
    assert.equal(self.resolve('leaflet-distortable-video'), join(root, 'dist', 'index.js'));
    assert.equal(fileURLToPath(import.meta.resolve('leaflet-distortable-video')), join(root, 'dist', 'index.node.mjs'));
});

// Node's import never read a directory, so 1.2 threw ERR_UNSUPPORTED_DIR_IMPORT
// here; "./*/" gives it the file require() gets.
test('a trailing slash resolves for Node\'s import as for its require()', () => {
    assert.equal(fileURLToPath(import.meta.resolve('leaflet-distortable-video/dist/')), join(root, 'dist', 'index.js'));
});

// webpack 4 and Parcel 2 take "module" and ignore "exports". webpack 4 reads an
// .mjs file strictly, so the ES module build's named imports from Leaflet 1,
// which is CommonJS, failed every build there that 1.2 passed. The entry over
// the UMD imports the UMD's default export only, which webpack 4 allows.
test('"module" names an entry that imports nothing by name', () => {
    const source = readFileSync(join(root, pkg.module), 'utf8');
    assert.deepEqual([...source.matchAll(/^import (.*) from '([^']+)';$/gm)].map((m) => [m[1], m[2]]),
        [['plugin', './index.js']]);
});

// "exports" closes off every path it does not list. Every path a require()
// could reach before it existed must still reach the same file: each file the
// package ships, by its full name, and each path require() completes to one -
// a .js or .json file without its extension, a directory with an index.js,
// with or without a trailing slash. The list is read from the files that ship
// rather than written out, so a new file is covered. 1.3.0 lost the trailing
// slash, 'leaflet-distortable-video/dist/': Node 17 and later read no "exports"
// key that ends in a slash, so the pattern "./*/" maps it.
test('each shipped file, by its name or a path require() completes, resolves as it did without "exports"', () => {
    const self = createRequire(join(root, 'x.js'));
    // npm ships LICENSE and package.json whatever "files" says.
    const shipped = ['LICENSE', 'package.json'];
    const walk = (path) => {
        if (!statSync(join(root, path)).isDirectory()) return shipped.push(path);
        for (const name of readdirSync(join(root, path))) walk(`${path}/${name}`);
    };
    pkg.files.forEach(walk);

    const paths = new Set();
    for (const file of shipped) {
        paths.add(file);
        paths.add(file.replace(/\.(js|json)$/, ''));
        if (/\/index\.js$/.test(file)) {
            paths.add(file.replace(/\/index\.js$/, ''));
            paths.add(file.replace(/index\.js$/, ''));
        }
    }
    const checked = [];
    for (const path of paths) {
        let before;
        try { before = self.resolve(join(root, path)); } catch (error) { continue; }
        assert.equal(self.resolve(`leaflet-distortable-video/${path}`), before, path);
        checked.push(path);
    }
    // Among them those that "exports" without "./*" and "./package" closes off,
    // and one of each other kind.
    for (const path of ['README.md', 'LICENSE', 'package', 'dist', 'dist/', 'dist/index.min', 'src/utility/css', 'dist/index.js.map']) {
        assert.ok(checked.includes(path), `${path} was checked`);
    }
});
