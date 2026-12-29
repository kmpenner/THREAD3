// Three faults a trial on a 13-page codex showed: the poorer of two images of a page won the merge,
// Autopilot approved a Reread that shared no text with its blind reading, and blank lines went unreported.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { scripts } from './scripts.mjs';
const { DOMParser } = createRequire(import.meta.url)('@xmldom/xmldom');
globalThis.DOMParser = globalThis.DOMParser || DOMParser;
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../data/schema/tei-spec.js', import.meta.url), 'utf8').replace('var T3SPEC_DATA', 'globalThis.T3SPEC_DATA'));
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const E = globalThis.T3ED;

const jpeg = (w, h) => 'data:image/jpeg;base64,' + Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 1, 2, 0xFF, 0xC4, 0, 4, 9, 9, 0xFF, 0xC0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]).toString('base64');
const png = (w, h) => { const b = Buffer.alloc(33); b.write('\x89PNG\r\n\x1a\n', 0, 'latin1'); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return 'data:image/png;base64,' + b.toString('base64'); };
const reply = (pb, word, n = 8) => '=== WORK ===\n<div><pb n="' + pb + '"/><ab>' + Array.from({ length: n }, (_, i) => '<lb n="' + (i + 1) + '"/>' + word + ' reading ' + pb + ' ' + i).join('\n') + '</ab></div>\n=== STATUS ===\ndone\n';
const project = (a, b) => {
	const P = E.newProject({ title: 'x' });
	E.addMaterial(P, { kind: 'image', label: 'one', images: [{ name: 'a.jpg', url: a }] });
	E.addMaterial(P, { kind: 'image', label: 'two', images: [{ name: 'b.jpg', url: b }, { name: 'c.jpg', url: b }] });
	return P;
};
const merged = (P, replies) => E.parseBlocks(E.mergePageReplies(replies, E.pages(P, 'transcribe')));

test('page records carry the pixel count of a JPEG or PNG', () => {
	assert.deepEqual(E.pages(project(jpeg(1024, 1395), png(3349, 4470)), 'transcribe').map(p => p.px), [1024 * 1395, 3349 * 4470, 3349 * 4470]);
	assert.ok(!('px' in E.pages(project('data:,', 'https://example.org/b.jpg'), 'transcribe')[0]));
});

test('of two readings of one page, the one from the clearly larger image is kept, in the first one\'s place', () => {
	const m = merged(project(jpeg(1024, 1395), jpeg(3349, 4470)), [reply('43v', 'poor'), reply('43v', 'sharp'), reply('44r', 'next')]);
	assert.match(m.WORK, /sharp/); assert.doesNotMatch(m.WORK, /poor/);
	assert.ok(m.WORK.indexOf('sharp') < m.WORK.indexOf('next'));
	assert.match(m.NOTES, /R1\/a\.jpg/); assert.doesNotMatch(m.NOTES, /R2\/b\.jpg/);
});

test('the first reading stays when the sizes are alike, unknown or reversed, or the larger image shows only part of the page', () => {
	const pages = [reply('43v', 'poor'), reply('43v', 'sharp'), reply('44r', 'next')];
	for (const [a, b] of [[jpeg(1000, 1000), jpeg(1010, 1010)], ['data:,', jpeg(3000, 4000)], [jpeg(3000, 4000), jpeg(1000, 1000)]]) assert.match(merged(project(a, b), pages).WORK, /poor/);
	assert.match(merged(project(jpeg(1000, 1000), jpeg(3000, 4000)), [reply('43v', 'whole'), reply('43v', 'detail', 3), reply('44r', 'next')]).WORK, /whole/);
});

const divergent = () => {
	const P = E.newProject({ title: 't' });
	P.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<ab><lb n="1"/>alpha beta gamma delta epsilon zeta eta</ab>', STATUS: 'done' } };
	P.phases.reread = { status: 'active', cycles: [{ n: 1, independent: '=== WORK ===\n<ab><lb n="1"/>completely different unrelated text here now</ab>',
		curated: { WORK: '<ab><lb n="1"/>alpha beta gamma delta epsilon zeta eta</ab>', DECISIONS: 'none', NOTES: '', STATUS: 'done' } }] };
	return P;
};
test('Autopilot leaves a Reread to the editor when its two readings share almost no text', () => {
	const P = divergent();
	assert.ok(E.check(P, 'reread', P.phases.reread.cycles[0].curated).some(c => c.code === 'blind_divergent'));
	assert.throws(() => E.machineApprove(P, 'reread', 'm'), /editor must decide.*share almost no text/);
	assert.equal(P.phases.reread.status, 'active');
	assert.ok(!P.phases.reread.cycles[0].acks);
});

const blanks = (P, stage, work) => E.check(P, stage, { WORK: work, STATUS: 'done' }).filter(c => c.code === 'blank_lines');
const page = ls => '<div><pb n="43v"/><ab>' + ls.map((l, i) => '<lb n="' + (i + 1) + '"/>' + l).join('\n') + '</ab></div>';
test('blank lines are reported: a few as a warning, many as an error, explained ones not at all', () => {
	const P = E.newProject({ title: 't' }), full = Array(10).fill('verba scribae');
	assert.equal(E.checkAxis('blank_lines'), 'fidelity');
	assert.equal(blanks(P, 'reread', page(full)).length, 0);
	const one = blanks(P, 'reread', page(full.map((l, i) => i === 4 ? '<note>faded</note>' : l)));
	assert.equal(one[0].level, 'warn'); assert.match(one[0].msg, /43v: 1 of 10 .*\(5\)/);
	assert.equal(blanks(P, 'transcribe', page(full.map((l, i) => i < 4 ? '' : l)))[0].level, 'error');
	assert.equal(blanks(P, 'reread', page(full.map((l, i) => i < 2 ? '<gap reason="illegible"/>' : i < 4 ? '<space/>' : l))).length, 0);
});
test('a Reread line holding only a scrap of its Transcribe line counts as blank', () => {
	const P = E.newProject({ title: 't' }), full = Array(10).fill('verba scribae antiqui');
	P.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: page(full), STATUS: 'done' } };
	const w = blanks(P, 'reread', page(full.map((l, i) => i < 5 ? 'ue' : l)));
	assert.equal(w[0].level, 'error'); assert.match(w[0].msg, /5 of 10 .*scrap/);
});
