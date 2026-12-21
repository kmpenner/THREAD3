// ocrgraft lessons: transcription lines and words placed on located boxes; runaway-repeat guard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const T = globalThis.T3ED;

const WORK = '<div type="edition"><pb n="1"/><ab><lb n="1"/>in the beginning <note>marg.</note>was<lb n="2"/>the word and the<lb n="3"/>word was with god<lb n="4"/>and god was the word</ab><pb n="2"/><ab><lb n="1"/>other page</ab></div>';

test('transcriptionLines splits a page at lb, without notes', () => {
	const L = T.transcriptionLines(WORK, '1');
	assert.deepEqual(L, [{ n: '1', text: 'in the beginning was' }, { n: '2', text: 'the word and the' }, { n: '3', text: 'word was with god' }, { n: '4', text: 'and god was the word' }]);
	assert.deepEqual(T.transcriptionLines(WORK, '2'), [{ n: '1', text: 'other page' }]);
});

test('graftWords ties lines despite misreads, reports unplaced and unread', () => {
	const L = T.transcriptionLines(WORK, '1');
	const located = [
		{ text: 'in tbe beginnmg was', box: [10, 10, 410, 40], words: [{ text: 'in', box: [10, 10, 40, 40] }, { text: 'tbe', box: [50, 10, 110, 40] }, { text: 'beginnmg', box: [120, 10, 300, 40] }, { text: 'was', box: [320, 10, 410, 40] }] },
		{ text: 'tbe w0rd and the', box: [10, 50, 400, 80] },
		// line 3 not found by the locator
		{ text: 'and g0d was tbe word', box: [10, 130, 420, 160] },
		{ text: 'XQZJKV PLMRTW', box: [10, 170, 300, 200] }
	];
	const g = T.graftWords(L, located);
	assert.deepEqual(g.unplaced, ['3']);
	assert.deepEqual(g.unread, [3]);
	assert.deepEqual(g.lines[0].box, [10, 10, 410, 40]);
	assert.deepEqual(g.lines[0].words.map(w => [w.text, w.box, w.est]), [['in', [10, 10, 40, 40], false], ['the', [50, 10, 110, 40], false], ['beginning', [120, 10, 300, 40], false], ['was', [320, 10, 410, 40], false]]);
	assert.deepEqual(g.lines[3].box, [10, 130, 420, 160]);
	assert.ok(g.lines[1].words.every(w => w.est && w.box[1] === 50 && w.box[3] === 80));
	assert.ok(g.lines[1].words[1].box[0] > g.lines[1].words[0].box[2]);
	assert.equal(g.placed, 4);
	assert.equal(g.estimated, 9);

	const rec = T.graftRecord(g, { width: 500, height: 300 });
	assert.equal(rec.columns[0].lines.length, 4);
	const guess = rec.columns[0].lines[2];
	assert.ok(guess[1] > 50 && guess[3] < 130, 'guessed line 3 sits between lines 2 and 4: ' + guess);
	assert.deepEqual(rec.graft.guessed, ['3']);
	assert.deepEqual(rec.graft.lineNumbers, ['1', '2', '3', '4']);
	assert.equal(rec.words['1.1'][1].t, 'the');
	// the record is a normal line-box record: the facsimile surface takes it
	const surf = T.boxesSurface(rec, { key: 'm/p.jpg', page: '1', url: 'p.jpg' });
	assert.match(surf, /line-4/);
});

test('graftWords without located text ties by order only when counts agree', () => {
	const L = T.transcriptionLines(WORK, '1');
	const boxes = { columns: [{ box: [0, 0, 10, 40], lines: [[0, 0, 10, 9], [0, 10, 10, 19], [0, 20, 10, 29], [0, 30, 10, 39]] }] };
	assert.equal(T.graftWords(L, T.locatedFromBoxes(boxes)).unplaced.length, 0);
	assert.equal(T.graftWords(L, T.locatedFromBoxes(boxes).slice(1)).unplaced.length, 4);
});

test('graftWords on the Marchalianus sample: Greek with accents still ties', () => {
	const P = JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8'));
	const work = P.phases.transcribe.cycles.at(-1).curated.WORK;
	const L = T.transcriptionLines(work, '175');
	assert.ok(L.length > 10, 'sample has lines: ' + L.length);
	// a locator that drops a letter in each line and misses one line
	const located = L.map((l, i) => ({ text: l.text.normalize('NFD').replace(/[̀-ͯ]/g, '').slice(1), box: [0, i * 40, 600, i * 40 + 30] })).filter((_, i) => i !== 5);
	const g = T.graftWords(L, located);
	assert.deepEqual(g.unplaced, [L[5].n]);
	assert.equal(g.lines[6].box[1], 240);
});

test('runawayRepeat catches a stuck tail, not normal text', () => {
	const r = T.runawayRepeat('καὶ εἶπεν ' + 'ἀμὴν '.repeat(60));
	assert.equal(r.chunk, 'ἀμὴν ' .trim() === r.chunk.trim() ? r.chunk : null);
	assert.ok(r.times >= 20);
	assert.equal(T.runawayRepeat('ἀμὴν '.repeat(10)), null);
	assert.equal(T.runawayRepeat(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8').slice(0, 5000)), null);
});

test('check flags a looping transcription as runaway_repeat', () => {
	const P = JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8'));
	const c = P.phases.transcribe.cycles.at(-1);
	const clean = T.check(P, 'transcribe', c.curated);
	assert.ok(!clean.some(x => x.code === 'runaway_repeat'));
	const stuck = Object.assign({}, c.curated, { WORK: c.curated.WORK.replace(/<\/ab>/, 'ΚΑΙ'.repeat(90) + '</ab>') });
	const hit = T.check(P, 'transcribe', stuck).find(x => x.code === 'runaway_repeat');
	assert.equal(hit && hit.level, 'error');
});

test('searchablePDF puts the words, invisible, where their boxes are', async () => {
	const { execFileSync } = await import('node:child_process');
	for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
	const words = [{ t: 'ΕΝ', b: [100, 100, 300, 160] }, { t: 'ἀρχῇ', b: [340, 100, 600, 160] }, { t: 'ܒܪܫܝܬ', b: [100, 300, 400, 360] }, { t: 'בְּרֵאשִׁית', b: [100, 500, 500, 560] }];
	const many = Array.from({ length: 300 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
	const pdf = globalThis.T3PUB.searchablePDF([{ jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 1000, height: 1400, words }, { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 1000, height: 1400, words: [{ t: many, b: [0, 0, 1000, 50] }] }], { title: 'Test ἀρχή' });
	const head = Buffer.from(pdf.slice(0, 8)).toString('latin1');
	assert.equal(head, '%PDF-1.4');
	assert.match(Buffer.from(pdf).toString('latin1'), /3 Tr/);
	let txt;
	try { txt = execFileSync('pdftotext', ['-enc', 'UTF-8', '-', '-'], { input: Buffer.from(pdf), stdio: ['pipe', 'pipe', 'ignore'] }).toString(); }
	catch (e) { if (e.code === 'ENOENT') return; throw e; }
	for (const w of words) assert.ok(txt.normalize('NFC').includes(w.t.normalize('NFC')), w.t + ' in ' + JSON.stringify(txt));
	assert.ok(txt.includes(many), 'a page with more than 255 distinct letters spans two fonts');
});
