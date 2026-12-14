#!/usr/bin/env node
//
// Downloads a Leaflet 2 release from npm into examples/vendor/ as the "next"
// build, which the browser suites run alongside the vendored ones, and prints
// its version. By default that is the newest 2.x on npm by semver precedence,
// prereleases included, so it keeps working when 2.0.0 itself is released.
//
// Leaflet 2 is still in prerelease, with betas about weekly, while the suites
// pin the builds vendored in examples/vendor/. 2.0.0-beta.1 broke every release
// of this plugin up to 1.1.1, and users found out first. The leaflet-next
// workflow runs this weekly so the next such release is found here instead:
//
//   LEAFLET_NEXT=$(node tools/fetch-leaflet-next.mjs) npm test
//   LEAFLET_NEXT=$(node tools/fetch-leaflet-next.mjs 2.0.0-beta.5) npm test
//
// It writes examples/vendor/leaflet2-next-global.js and leaflet2-next.css,
// which ?leaflet=2-next in test/fixtures/overlay.html loads. Both are
// git-ignored: what this tests is whatever npm has that week, and vendoring a
// release stays a deliberate commit with its own line in BUILDS.
//
// The tarball comes from `npm pack`, which checks it against the registry's
// integrity hash and runs none of its scripts, and only the two files the
// fixture needs are extracted from it.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'examples', 'vendor');

// What ?leaflet=2-next resolves to, from the package's own dist/. The global
// build is the one that sets window.L, which the fixture and the UMD need.
const FILES = {
    'dist/leaflet-global.js': 'leaflet2-next-global.js',
    'dist/leaflet.css': 'leaflet2-next.css',
};

function fail(message) {
    console.error(`fetch-leaflet-next: ${message}`);
    process.exit(1);
}

// stdout is the version alone, for $(...); npm's own notices go to stderr.
function npm(args, cwd = root) {
    return execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

/** Semver precedence (semver.org, section 11), enough for Leaflet's versions. */
function compareVersions(a, b) {
    const parse = (v) => {
        const [core, ...pre] = v.split('+')[0].split('-');
        return { core: core.split('.').map(Number), pre: pre.length ? pre.join('-').split('.') : [] };
    };
    const x = parse(a), y = parse(b);
    for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
    // A release outranks any of its prereleases.
    if (!x.pre.length || !y.pre.length) return y.pre.length - x.pre.length;
    for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
        const p = x.pre[i], q = y.pre[i];
        if (p === q) continue;
        const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
        if (pn && qn) return Number(p) - Number(q);
        if (pn !== qn) return pn ? -1 : 1;
        return p < q ? -1 : 1;
    }
    return x.pre.length - y.pre.length;
}

const published = JSON.parse(npm(['view', 'leaflet', 'versions', '--json']));
const twos = published.filter((v) => v.startsWith('2.')).sort(compareVersions);

const wanted = process.argv[2];
if (wanted && !twos.includes(wanted)) {
    fail(`leaflet ${wanted} is not a Leaflet 2 release on npm; there are ${twos.join(', ')}`);
}
const version = wanted || twos.at(-1);
if (!version) fail('npm lists no Leaflet 2 release');

// fail() exits at once, which would skip a finally, so it waits until the
// temporary directory is gone.
const work = mkdtempSync(join(tmpdir(), 'leaflet-next-'));
let missing;
try {
    const [{ filename }] = JSON.parse(npm(['pack', `leaflet@${version}`, '--ignore-scripts', '--json'], work));
    try {
        execFileSync('tar', ['-xzf', filename, ...Object.keys(FILES).map((f) => `package/${f}`)],
            { cwd: work, stdio: ['ignore', 'ignore', 'pipe'] });
        for (const [from, to] of Object.entries(FILES)) copyFileSync(join(work, 'package', from), join(vendor, to));
    } catch (error) {
        missing = `leaflet ${version} does not ship ${Object.keys(FILES).join(' and ')}: `
            + String(error.stderr ?? error.message).trim();
    }
} finally {
    rmSync(work, { recursive: true, force: true });
}
if (missing) fail(missing);

console.error(`fetch-leaflet-next: Leaflet ${version} is in examples/vendor/ as ${Object.values(FILES).join(' and ')}`);
console.log(version);
