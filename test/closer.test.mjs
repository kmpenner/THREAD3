// A closer look at a doubtful place: like words, crops, the prompt, the reply, and its reading as one more choice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T3ED = createRequire(import.meta.url)('../js/thread3-edition.js');

const W = '<div type="edition" xml:lang="la"><pb n="44r"/><ab>\n<lb n="1"/>cum aqua pluuie\n<lb n="2"/>uel aqua <unclear>indiuuie</unclear> et\n<lb n="3"/><unclear>induuie</unclear> et corpus</ab></div>';
const P = () => ({ item: { language: 'Latin' }, materials: [{ id: 'M1', images: [{ name: 'a.jpg', url: 'x' }] }],
	lineBoxes: { 'M1/a.jpg': { width: 1000, height: 1000, columns: [{ box: [100, 100, 900, 400], lines: [[100, 100, 900, 200], [100, 200, 900, 300], [100, 300, 900, 400]] }] } } });
const place = p => T3ED.settlePlaces(p, W, W.replace('indiuuie', 'induuie'), '').places[0];

test('the clear words most like the readings are found, and unclear ones are not', () => {
	assert.deepEqual(T3ED.settleAlike(W, place(P())).map(x => [x.line, x.word]), [['1', 'pluuie']]);
});

test('the crops are the line with its neighbours, the word with room on both sides, and the comparisons', () => {
	const p = P(), c = T3ED.settleCrops(p, W, place(p));
	assert.deepEqual(c.slice(0, 3).map(x => x.kind), ['line', 'word', 'alike']);
	const [line, word] = c.map(x => x.box);
	assert.deepEqual([line[1], line[3]].map(v => +v.toFixed(2)), [.1, .4]);
	const s = T3ED.settleSpot(p, W, '44r', '2', place(p).at);
	assert.ok(word[0] < s.x - s.w / 2 && word[2] > s.x + s.w / 2 && word[2] - word[0] < line[2] - line[0]);
	assert.deepEqual(T3ED.settleCrops({}, W, place(p)), []);
});

test('a crop of a line whose course is known carries it, and one without is a plain box', () => {
	const p = P(), L = p.lineBoxes['M1/a.jpg'].columns[0].lines;
	assert.ok(T3ED.settleCrops(p, W, place(p)).every(c => c.box.length === 4));
	L[1] = [100, 200, 900, 300, { mid: [[100, 220], [900, 280]], half: 20 }];
	const [line, word] = T3ED.settleCrops(p, W, place(p)).map(c => c.box);
	assert.equal(line.length, 5);
	const y = (line[1] + line[3]) / 2;
	assert.deepEqual(line[4].map(([x, dy]) => [x, +(y + dy).toFixed(3)]), [[.1, .22], [.9, .28]]);
	const s = T3ED.settleSpot(p, W, '44r', '2', place(p).at);
	assert.ok(Math.abs((word[1] + word[3]) / 2 - s.y) < 1e-9 && Math.abs(s.y - (.22 + (s.x - .1) * .075)) < 1e-9);
});

test('the prompt shows every crop and names no reading as the present one', () => {
	const p = P(); T3ED.setSignList(p, 'ꝰ for -us');
	const pl = place(p), q = T3ED.lookPrompt(p, pl, T3ED.settleCrops(p, W, pl).map(c => ({ ...c, url: 'data:' + c.kind })));
	const text = q.parts.filter(x => x.type === 'text').map(x => x.text).join('\n');
	assert.equal(q.parts.filter(x => x.type === 'image_url').length, T3ED.settleCrops(p, W, pl).length);
	assert.match(text, /- indiuuie\n- induuie/);
	assert.match(text, /ꝰ for -us/);
	assert.doesNotMatch(text, /present text|blind reading|transcription/);
});

test('a reply is read with or without bold and quotes, and one without a reading is refused', () => {
	assert.deepEqual(T3ED.readLook('**STROKES:** five minims\n**READING:** “induuie”\n**WHY:** Five strokes.\n**SURE:** Fairly'), { reading: 'induuie', why: 'Five strokes.', strokes: 'five minims', sure: 'fairly' });
	assert.equal(T3ED.readLook('I cannot tell.'), null);
	assert.equal(T3ED.readLook('READING: a\nSURE: maybe').sure, 'no');
});

test('what it read is one more choice, and the place is still settled only by the editor', () => {
	const p = P(), pl = place(p);
	T3ED.setLook(p, pl, { reading: 'indiuie', why: 'x', sure: 'yes' });
	const now = place(p);
	assert.equal(now.key, pl.key);
	assert.deepEqual(now.readings.find(r => r.text === 'indiuie').from, ['closer look']);
	const b = { WORK: W, DECISIONS: '' };
	assert.equal(T3ED.settle(p, b, now, 'indiuie'), '');
	assert.ok(b.WORK.includes('aqua indiuie et'));
	assert.ok(T3ED.settlePlaces(p, b.WORK, W.replace('indiuuie', 'induuie'), '').places.every(x => x.line !== '2'));
});
