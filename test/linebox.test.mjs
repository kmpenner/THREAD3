/*
	Line boxes (Layout): find columns and lines in a page image, round-trip
	them through TEI zones, and send line crops to Transcribe.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

// a synthetic page: two columns of five dark bands (written lines) on white
function page() {
	const w = 400, h = 300, g = new Uint8Array(w * h).fill(240);
	for (const [x0, x1] of [[30, 180], [220, 370]])
		for (let i = 0; i < 5; i++)
			for (let y = 40 + i * 45; y < 60 + i * 45; y++)
				for (let x = x0; x < x1; x++) if ((x + y) % 3) g[y * w + x] = 20;
	return { g, w, h };
}

test('findBoxes finds two columns of five lines', () => {
	const { g, w, h } = page(), b = T3ED.findBoxes(g, w, h, 2);
	assert.equal(b.columns.length, 2);
	b.columns.forEach(c => assert.equal(c.lines.length, 5));
	const l = b.columns[0].lines[0];
	assert.ok(l[0] <= 30 && l[0] >= 20 && l[2] >= 180 && l[2] < 200, 'line trimmed to ink: ' + l);
	assert.ok(l[1] < 40 && l[3] > 59 && l[3] < 85, 'line band holds its ink: ' + l);
	assert.equal(T3ED.lineCount(b), 10);
});

test('boxes round-trip through flat TEI zones', () => {
	const { g, w, h } = page(), b = T3ED.findBoxes(g, w, h, 2);
	const xml = T3ED.boxesSurface(b, { page: '3v' });
	assert.ok(!/<zone[^>]*>[^<]*<zone/.test(xml.replace(/\/>/g, '')), 'no nested zones');
	assert.match(xml, /xml:id="p3v-col-2-line-5"/);
	const back = T3ED.readBoxesSurface(xml);
	assert.deepEqual(back.columns.map(c => c.lines.length), [5, 5]);
	assert.deepEqual(back.columns[1].lines[4], b.columns[1].lines[4]);
});

test('Transcribe gets line crops; Layout does not', () => {
	const P = T3ED.newProject({});
	P.materials = [{ id: 'R1', kind: 'images', images: [{ name: 'f1.jpg', url: 'data:image/jpeg;base64,AA==' }] }];
	P.lineBoxes = { 'R1/f1.jpg': { width: 10, height: 10, columns: [{ box: [0, 0, 10, 10], lines: [[0, 0, 10, 5], [0, 5, 10, 10]] }], sendCrops: true, crops: [{ col: 1, n: 1, url: 'data:image/jpeg;base64,BB==' }, { col: 1, n: 2, url: 'data:image/jpeg;base64,CC==' }] } };
	const imgs = st => {
		const pg = T3ED.pages(P, st)[0];
		const pr = T3ED.buildPrompt(P, st, { common: '', stages: { [st]: 'go' } }, pg ? { page: pg } : {});
		return JSON.stringify(pr).match(/base64,(AA|BB|CC)/g) || [];
	};
	assert.deepEqual(imgs('transcribe'), ['base64,AA', 'base64,BB', 'base64,CC']);
	assert.match(T3ED.promptToText(T3ED.buildPrompt(P, 'transcribe', { common: '', stages: { transcribe: 'go' } }, { page: T3ED.pages(P, 'transcribe')[0] })), /\[line 2\]/);
	assert.deepEqual(imgs('layout'), ['base64,AA']);
	assert.ok(T3ED.facsimileZones(P).byLine['2'], 'facsimile panner reads the boxes');
});

test('model boxes parse from malformed JSON', () => {
	const t = '```json\n[{"col": 1, "line": 1, "box_2d": [100, 50, 140, 480]},\n{"col":2,"line":1,"box_2d":[102,520,141,950]}\n{"col": 1, "line": 2, "box_2d": [150, 52, 190, 470]}, {"line": 3, "box_2d": [1, 2, 3]}';
	const b = T3ED.parseModelBoxes(t, 2000, 1000);
	assert.equal(b.columns.length, 2);
	assert.deepEqual(b.columns[0].lines, [[100, 100, 960, 140], [104, 150, 940, 190]]);
	assert.deepEqual(b.columns[0].box, [100, 100, 960, 190]);
	assert.match(T3ED.modelBoxesPrompt(2), /2-column/);
});

test('reading stages ask for minimal reasoning unless the project says otherwise', () => {
	assert.equal(T3ED.reasoningOf({}, 'transcribe'), 'minimal');
	assert.equal(T3ED.reasoningOf({}, 'independent'), 'minimal');
	assert.equal(T3ED.reasoningOf({}, 'commentary'), '');
	assert.equal(T3ED.reasoningOf({ reasoning: { reread: 'high' } }, 'reread'), 'high');
	assert.equal(T3ED.reasoningOf({ reasoning: { reread: '' } }, 'reread'), '');
});
