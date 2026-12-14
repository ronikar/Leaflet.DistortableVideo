#!/usr/bin/env node
//
// npm version's "version" script (see package.json): dates this release's entry
// in CHANGELOG.md, and stops the release when there is no entry to date.
//
// Changes are written up as they land, under a heading for the next version:
//
//   ## 1.2.1 — Unreleased
//
// npm version runs this after it has bumped package.json and before it commits,
// and the script's `git add CHANGELOG.md` puts the result in the "Publish x.y.z"
// commit, so the tag carries the entry as released:
//
//   ## 1.2.1 — 2026-12-14
//
// The date is UTC, like npm's own publish times, so it does not depend on the
// time zone of the machine that cut the release.
//
// Without that heading, with two of it, or with nothing listed under it, this
// fails, and npm version stops before its commit and tag. npm does not undo its
// bump when a version script fails, so the message says how to.
// --ignore-scripts (or ignore-scripts=true in the npm config) skips this script
// altogether; test/changelog.test.mjs, which CI and the publish job run,
// catches a release made that way.
//
// It works on the current directory's package.json and CHANGELOG.md, which is
// the package root when npm runs it.

import { readFileSync, writeFileSync } from 'node:fs';

// An em dash, as in every heading of CHANGELOG.md. A hyphen or an en dash is
// not taken for it: the error lists such a heading instead, so it gets fixed
// rather than released in a second spelling.
const DASH = '\u2014';

function fail(message) {
    console.error(`stamp-changelog: ${message}`);
    process.exit(1);
}

// npm has already written the new version here.
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const date = new Date().toISOString().slice(0, 10);
const text = readFileSync('CHANGELOG.md', 'utf8');

const undo = `npm has already bumped package.json and package-lock.json to ${version}. `
    + 'Undo that with\n\n    git checkout -- package.json package-lock.json\n\nthen run npm version again.';

// Escaped, so 1.2.1 cannot match 1x2y1. A multiline $ matches before \r as well
// as \n, so a CRLF line ending stays as it was.
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unreleased = new RegExp(`^## ${escaped} ${DASH} Unreleased[ \\t]*$`, 'gm');
const wanted = `## ${version} ${DASH} Unreleased`;

const found = text.match(unreleased) ?? [];
if (found.length > 1) {
    fail(`CHANGELOG.md has ${found.length} "${wanted}" headings - merge them into one. ${undo}`);
}
if (found.length === 0) {
    // Point at the heading that is probably meant: another version's, or this
    // one's spelled with the wrong dash.
    const near = text.split(/\r?\n/).filter((line) => /^##\s.*unreleased/i.test(line));
    const hint = near.length
        ? ` It has ${near.map((line) => `"${line.trim()}"`).join(', ')} - is that this release?`
        : '';
    fail(`CHANGELOG.md has no "${wanted}" heading, so ${version} would be released with no changelog `
        + `entry.${hint} Add that heading (with an em dash) above the latest release, list what changed `
        + `under it and commit that. ${undo}`);
}

// The heading alone is not an entry: one opened early and never filled in, or
// left with only its "### Fixed" subheadings, would be dated and released as
// if it recorded something. The entry runs to the next "## " heading.
const after = text.slice(text.search(unreleased) + found[0].length);
const next = after.search(/^## /m);
const entry = (next === -1 ? after : after.slice(0, next)).split(/\r?\n/);
if (!entry.some((line) => line.trim() !== '' && !line.trimStart().startsWith('#'))) {
    fail(`CHANGELOG.md's "${wanted}" entry is empty, so ${version} would be released with nothing `
        + `recorded. List what changed under it and commit that. ${undo}`);
}

writeFileSync('CHANGELOG.md', text.replace(unreleased, () => `## ${version} ${DASH} ${date}`));
console.error(`stamp-changelog: CHANGELOG.md now has "## ${version} ${DASH} ${date}"`);
