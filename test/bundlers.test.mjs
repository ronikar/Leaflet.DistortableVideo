// What a bundler resolves the package to, through "exports", and that the
// result builds and runs. Each test bundles an app in a scratch directory whose
// node_modules holds this package, linked; 'leaflet' is aliased to a CommonJS
// stand-in, as the package's own node_modules holds a real Leaflet.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = mkdtempSync(join(tmpdir(), 'leaflet-distortable-video-bundlers-'));
after(() => rmSync(app, { recursive: true, force: true }));

mkdirSync(join(app, 'node_modules'));
symlinkSync(root, join(app, 'node_modules', 'leaflet-distortable-video'), 'dir');
const leaflet = join(app, 'leaflet-stub.cjs');
writeFileSync(leaflet, `
class VideoOverlay {
    static extend(props) { const Sub = class extends this { }; Object.assign(Sub.prototype, props); return Sub; }
    static include(props) { Object.assign(this.prototype, props); return this; }
    static mergeOptions(options) { Object.assign(this.prototype.options, options); return this; }
    static addInitHook() { return this; }
}
VideoOverlay.prototype.options = {};
exports.version = '1.9.4';
exports.VideoOverlay = VideoOverlay;
exports.Util = { setOptions() { }, extend: Object.assign };
`);

let builds = 0;

/** Bundle `source` with esbuild; returns the package files it took in and the output file. */
async function bundle(source, options) {
    const outfile = join(app, `out${++builds}.${options.format === 'cjs' ? 'cjs' : 'mjs'}`);
    const result = await build({
        stdin: { contents: source, resolveDir: app, sourcefile: 'app.mjs' },
        bundle: true, write: true, metafile: true, logLevel: 'silent', outfile, alias: { leaflet }, ...options,
    });
    const files = Object.keys(result.metafile.inputs)
        .map((input) => relative(root, join(process.cwd(), input)))
        .filter((file) => file.startsWith('dist/'));
    return { files, outfile };
}

// Conditions of its own replace esbuild's default "module" condition. With
// platform 'node' it then matched "node" under "import", which 1.3.0 pointed at
// dist/index.node.mjs, a file for Node itself that ends in a top-level await,
// so a CommonJS build failed: "Top-level await is currently not supported
// with the "cjs" output format". 1.2 built, from dist/index.js. Node's import
// now finds index.node.mjs under "node-addons", a condition esbuild does not
// set, and "node" names the entry over the UMD.
for (const conditions of [['custom'], []]) {
    test(`esbuild, platform 'node', format 'cjs', conditions ${JSON.stringify(conditions)}: builds from the UMD`, async () => {
        const { files, outfile } = await bundle(`
            import plugin, { distortableVideoOverlay, DistortableVideoOverlay } from 'leaflet-distortable-video';
            export { plugin, distortableVideoOverlay, DistortableVideoOverlay };
        `, { platform: 'node', format: 'cjs', conditions });

        assert.deepEqual(files.sort(), ['dist/index.js', 'dist/index.webpack.mjs']);
        const m = createRequire(outfile)(outfile);
        assert.equal(typeof m.distortableVideoOverlay, 'function');
        assert.equal(m.plugin, m.distortableVideoOverlay, 'the default import is the factory');
        assert.ok(m.distortableVideoOverlay('video.mp4', [[0, 0], [0, 1], [1, 0], [1, 1]]) instanceof m.DistortableVideoOverlay);
    });
}

test('esbuild with its default conditions still takes the ES module build', async () => {
    for (const platform of ['node', 'browser']) {
        const { files } = await bundle(`import 'leaflet-distortable-video';`, { platform, format: 'esm' });
        assert.deepEqual(files, ['dist/index.mjs'], platform);
    }
});

// 'leaflet-distortable-video/dist/' resolved to dist/index.js up to 1.2, and
// failed in 1.3.0: "Importing the directory "./dist/" is forbidden by this
// package". esbuild, as Node, reads no "exports" key that ends in a slash, and
// the pattern "./*/" maps it. webpack 5 and Vite 8 refuse any path that ends
// in a slash once a package has "exports".
test('esbuild resolves a trailing slash, leaflet-distortable-video/dist/, to dist/index.js', async () => {
    for (const platform of ['node', 'browser']) {
        const { files } = await bundle(`import 'leaflet-distortable-video/dist/';`, { platform, format: 'esm' });
        assert.deepEqual(files, ['dist/index.js'], platform);
    }
});
