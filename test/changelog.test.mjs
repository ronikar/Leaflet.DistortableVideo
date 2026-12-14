// Every release has a dated entry in CHANGELOG.md: tools/stamp-changelog.mjs,
// which npm version runs to date the entry and which stops a release that has
// none, and the check that the version in package.json has one.
//
// The script itself only runs when a release is cut, so these tests are what
// exercise it in between. They run the real script, in a temporary directory
// standing in for the package root, as npm version runs it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(root, 'tools', 'stamp-changelog.mjs');
const utcDate = () => new Date().toISOString().slice(0, 10);

/**
 * Run the script on `changelog` with package.json at `version`, as npm version
 * would, with `env` added to its environment.
 */
function stamp(version, changelog, env = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'stamp-changelog-'));
    try {
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ version }));
        writeFileSync(join(dir, 'CHANGELOG.md'), changelog);
        // Either side of the run, in case it straddles midnight UTC.
        const dates = [utcDate()];
        const run = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
        dates.push(utcDate());
        return { status: run.status, stderr: run.stderr, dates, after: readFileSync(join(dir, 'CHANGELOG.md'), 'utf8') };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const RELEASED = '## 1.2.0 — 2026-12-13\n\n### Fixed\n- Something.\n';

// The date has to be UTC wherever the release is cut. Run at UTC+14 and at
// UTC-12, because at any hour one of the two is on another date than UTC, so a
// local date fails at least one of them whenever the suite runs.
for (const TZ of ['Pacific/Kiritimati', 'Etc/GMT+12']) {
    test(`dates the release's Unreleased heading in UTC and changes nothing else (TZ=${TZ})`, () => {
        const before = '# Changelog\n\nWrite "## x.y.z — Unreleased" for the next one.\n\n'
            + '## 1.2.1 — Unreleased\n\n### Fixed\n- A bug.\n\n' + RELEASED;
        const { status, stderr, dates, after } = stamp('1.2.1', before, { TZ });

        assert.equal(status, 0, stderr);
        const date = dates.find((d) => after.includes(`## 1.2.1 — ${d}\n`));
        assert.ok(date, `expected "## 1.2.1 — ${dates[0]}" (UTC) in:\n${after}`);
        assert.equal(after, before.replace('## 1.2.1 — Unreleased', `## 1.2.1 — ${date}`));
    });
}

test('stops a release with no entry, and says how to undo npm\'s bump', () => {
    const before = '# Changelog\n\n' + RELEASED;
    const { status, stderr, after } = stamp('1.2.1', before);

    assert.equal(status, 1);
    assert.match(stderr, /no "## 1\.2\.1 — Unreleased" heading/);
    assert.match(stderr, /git checkout -- package\.json package-lock\.json/);
    assert.equal(after, before, 'a failed run must leave CHANGELOG.md alone');
});

test('points at an Unreleased heading that is probably meant, and does not take it', () => {
    // Another version's heading, this version's with a hyphen, and one whose dots
    // only match if the version is not escaped.
    const before = '## 1.3.0 — Unreleased\n\n## 1.2.1 - Unreleased\n\n## 1x2y1 — Unreleased\n\n' + RELEASED;
    const { status, stderr, after } = stamp('1.2.1', before);

    assert.equal(status, 1);
    assert.match(stderr, /"## 1\.3\.0 — Unreleased", "## 1\.2\.1 - Unreleased", "## 1x2y1 — Unreleased"/);
    assert.equal(after, before);
});

test('stops a release with two entries', () => {
    const before = '## 1.2.1 — Unreleased\n\n## 1.2.1 — Unreleased\n\n' + RELEASED;
    const { status, stderr, after } = stamp('1.2.1', before);

    assert.equal(status, 1);
    assert.match(stderr, /2 "## 1\.2\.1 — Unreleased" headings/);
    assert.equal(after, before);
});

test('stops a release whose entry lists nothing', () => {
    // Nothing under the heading, and a heading with only an empty subheading,
    // one of them as the last entry in the file.
    for (const before of ['## 1.2.1 — Unreleased\n\n' + RELEASED, '## 1.2.1 — Unreleased\n\n### Fixed\n\n']) {
        const { status, stderr, after } = stamp('1.2.1', before);

        assert.equal(status, 1, JSON.stringify(before));
        assert.match(stderr, /"## 1\.2\.1 — Unreleased" entry is empty/);
        assert.match(stderr, /git checkout -- package\.json package-lock\.json/);
        assert.equal(after, before);
    }
});

test('keeps CRLF line endings', () => {
    const before = '# Changelog\r\n\r\n## 1.2.1 — Unreleased \r\n\r\n- A bug.\r\n';
    const { status, stderr, dates, after } = stamp('1.2.1', before);

    assert.equal(status, 0, stderr);
    assert.ok(dates.some((d) => after === `# Changelog\r\n\r\n## 1.2.1 — ${d}\r\n\r\n- A bug.\r\n`),
        JSON.stringify(after));
});

// The script runs only inside npm version, and --ignore-scripts or
// ignore-scripts=true in the npm config skips it. This holds between releases
// too, because package.json keeps the last released version until npm version
// bumps it, and it fails the "Publish x.y.z" push and the publish job when a
// release skipped the script.
test('the version in package.json has a dated entry in CHANGELOG.md', () => {
    const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    assert.match(changelog, new RegExp(`^## ${escaped} — \\d{4}-\\d{2}-\\d{2}$`, 'm'),
        `CHANGELOG.md has no dated "## ${version} — YYYY-MM-DD" entry. npm version dates the `
        + `"## ${version} — Unreleased" heading through its version script, unless scripts were skipped`);
});
