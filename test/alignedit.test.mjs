/*
	Tests for js/thread3-alignedit.js: linking a translation's words to the
	text's <w xml:id> by <seg corresp>, as the Translate curation's link bar does.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-alignedit.js'));

const TR = '<div type="edition"><ab n="1"><w xml:id="w1">La</w> <w xml:id="w2">Nation</w></ab></div>\n'
	+ '<div type="translation" xml:lang="en"><ab n="1"><seg corresp="#w1">The</seg> nation makes <note>a note word</note> billets.</ab></div>';
const at = (xml, text) => A.units(xml).find(u => u.text === text).at;

test('units: segs and loose words of the translation only, skipping notes and punctuation', () => {
	const u = A.units(TR);
	assert.deepEqual(u.map(x => x.kind + ':' + x.text), ['seg:The', 'word:nation', 'word:makes', 'word:billets.']);
	assert.deepEqual(u[0].ids, ['w1']);
});

test('link: adjacent loose words are wrapped in a new seg', () => {
	const ats = [at(TR, 'nation'), at(TR, 'makes')];
	assert.ok(A.canLink(TR, ['w2'], ats));
	const out = A.link(TR, ['w2'], ats);
	assert.match(out, /<seg corresp="#w2">nation makes<\/seg> <note>/);
	assert.equal(A.units(out).filter(u => u.kind === 'seg').length, 2);
});

test('link: words with a note between them, or a seg and a word together, cannot be linked', () => {
	assert.equal(A.canLink(TR, ['w2'], [at(TR, 'makes'), at(TR, 'billets.')]), false);
	assert.equal(A.canLink(TR, ['w2'], [at(TR, 'The'), at(TR, 'nation')]), false);
	assert.equal(A.canLink(TR, [], [at(TR, 'nation')]), false);
	assert.equal(A.canLink(TR, ['w2'], []), false);
});

test('link: a seg gains ids; a link it already has is not offered again', () => {
	assert.equal(A.canLink(TR, ['w1'], [at(TR, 'The')]), false);
	const out = A.link(TR, ['w2'], [at(TR, 'The')]);
	assert.match(out, /<seg corresp="#w1 #w2">The<\/seg>/);
});

test('unlink: removes the picked ids, and unwraps a seg left with none', () => {
	const two = A.link(TR, ['w2'], [at(TR, 'The')]);
	assert.match(A.unlink(two, ['w1'], [at(two, 'The')]), /<seg corresp="#w2">The<\/seg>/);
	assert.equal(A.canUnlink(TR, ['w2'], [at(TR, 'The')]), false);
	assert.equal(A.canUnlink(TR, [], [at(TR, 'nation')]), false);
	const out = A.unlink(TR, [], [at(TR, 'The')]);
	assert.match(out, /<ab n="1">The nation makes/);
	const low = '<div type="translation"><ab><seg cert="low" corresp="#w1">X</seg></ab></div>';
	const kept = A.unlink(low, ['w1'], [at(low, 'X')]);
	assert.match(kept, /<seg cert="low">X<\/seg>/);
});
