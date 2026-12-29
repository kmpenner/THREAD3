/*
	Lines followed across the page: sloping and bent lines found, kept through
	TEI zones, moved and bent by hand, cropped level, and compared with the text.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

// a page of upright strokes in lines that follow course(x), the first at y0
const W = 900, H = 700;
function page(course, n = 12, x0 = 100, x1 = 800, g = new Uint8Array(W * H).fill(230)) {
	for (let i = 0; i < n; i++) for (let x = x0; x < x1; x++) {
		if (x % 9 > 3 || Math.floor(x / 9) % 7 === 6) continue;
		const y = Math.round(80 + i * 42 + course(x)), up = Math.floor(x / 9) % 5 === 0 ? 14 : 8;
		for (let k = -up; k <= 8; k++) if (y + k >= 0 && y + k < H) g[(y + k) * W + x] = 40;
	}
	return g;
}
function follows(course) {
	const L = T3ED.followLines(page(course), W, H, [60, 20, 840, 690]);
	assert.equal(L.length, 12);
	L.forEach((l, i) => { for (let x = 130; x < 780; x += 50) assert.ok(Math.abs(T3ED.lineYAt(l, x) - (80 + i * 42 + course(x))) < 10, `line ${i + 1} at ${x}: ${T3ED.lineYAt(l, x)}`); });
	return L;
}

test('level, sloping and bent lines are followed from end to end', () => {
	follows(() => 0);
	follows(x => (x - 450) * 0.07);
	follows(x => (450 - x) * 0.07);
	follows(x => 25 * Math.sin((x - 100) / 700 * Math.PI));
});

test('the text block leaves out a narrow strip of the next leaf, and two columns are two', () => {
	const g = page(() => 0, 12, 100, 420); page(() => 0, 12, 470, 790, g); page(() => 0, 12, 870, 890, g);
	const b = T3ED.findBoxes(g, W, H, 2);
	assert.deepEqual(b.columns.map(c => c.lines.length), [12, 12]);
	assert.ok(b.columns[1].box[2] < 850, String(b.columns[1].box));
	assert.equal(T3ED.findBoxes(g, W, H, 1, [[460, 265, 800, 480]]).columns[0].lines.length, 5, 'only inside the area drawn');
	assert.deepEqual(T3ED.followLines(new Uint8Array(W * H).fill(200), W, H), []);
});

test('a sloping line keeps its course through a TEI zone', () => {
	const L = follows(x => (x - 450) * 0.07), xml = T3ED.boxesSurface({ width: W, height: H, columns: [{ box: [60, 20, 840, 690], lines: L.concat([[10, 600, 50, 640]]) }] }, { page: '1' });
	assert.equal((xml.match(/ points="/g) || []).length, 12);
	const back = T3ED.readBoxesSurface(xml).columns[0].lines;
	assert.equal(back[12].length, 4);
	L.forEach((l, i) => {
		assert.deepEqual(back[i].slice(0, 4), l.slice(0, 4));
		assert.ok(Math.abs(back[i][4].half - l[4].half) <= .11);
		l[4].mid.forEach((p, k) => assert.ok(Math.abs(p[0] - back[i][4].mid[k][0]) <= 1 && Math.abs(p[1] - back[i][4].mid[k][1]) <= .11));
	});
	assert.equal(T3ED.polygonLine([[0, 0], [10, 0], [8, 5]]), null);
});

test('a line can be moved, resized and bent; its crop slices follow it', () => {
	const l = T3ED.bendLine([100, 50, 300, 70], 2, 20);
	assert.equal(T3ED.lineYAt(l, 100), 60); assert.equal(T3ED.lineYAt(l, 200), 60); assert.equal(T3ED.lineYAt(l, 300), 80);
	assert.deepEqual(l.slice(0, 4), [100, 50, 300, 90]);
	assert.equal(T3ED.lineYAt(T3ED.moveLine(l, 10, 5), 310), 85);
	const r = T3ED.resizeLine(l, [100, 40, 300, 90]);
	assert.equal(r[1], 40); assert.equal(r[3], 90); assert.equal(r[4].half, 15);
	const s = T3ED.cropSlices(l);
	assert.equal(s[0].y, 50); assert.ok(s[s.length - 1].y > 69); assert.equal(s.reduce((a, b) => a + b.w, 0), 200);
	assert.deepEqual(T3ED.cropSlices([1, 2, 11, 22]), [{ x: 1, y: 2, w: 10, h: 20 }]);
	// a short line at the low end of a slope stands above the long one below it
	assert.ok(T3ED.lineOrder(T3ED.bendLine([0, 40, 100, 60], 0, 0), T3ED.bendLine([0, 10, 400, 30], 0, 80)) < 0);
});

test('crops are not used while the boxes and the text disagree', () => {
	const P = T3ED.newProject({}), key = 'R1/f1.jpg', text = n => ({ status: 'approved', cycles: [], approved: { WORK: '<ab>' + Array.from({ length: n }, (_, i) => '<lb n="' + (i + 1) + '"/>a').join('') + '</ab>' } });
	P.materials = [{ id: 'R1', kind: 'images', images: [{ name: 'f1.jpg', url: 'data:image/jpeg;base64,AA==' }] }];
	P.lineBoxes = { [key]: { width: 10, height: 10, sendCrops: true, columns: [{ box: [0, 0, 10, 10], lines: [[0, 0, 10, 5], [0, 5, 10, 10]] }], crops: [1, 2].map(n => ({ col: 1, n, url: 'data:image/jpeg;base64,B' + n })) } };
	const sent = () => /base64,B1/.test(JSON.stringify(T3ED.buildPrompt(P, 'reread', { common: '', stages: { reread: 'go' } }, { page: T3ED.pages(P, 'reread')[0] })));
	assert.equal(T3ED.lineCounts(P, key), null);
	assert.ok(T3ED.cropFor(P, '', '1'));
	P.phases.transcribe = text(2);
	assert.deepEqual(T3ED.lineCounts(P, key), { text: [2], found: [2], same: true });
	assert.ok(T3ED.cropFor(P, '', '1') && sent());
	P.phases.transcribe = text(3);
	assert.equal(T3ED.lineCounts(P, key).same, false);
	assert.equal(T3ED.cropFor(P, '', '1'), ''); assert.ok(!sent());
});

test('Settle readings finds the place on a sloping line', () => {
	const work = '<ab><lb n="1"/>aaa bbb</ab>', P = { materials: [{ id: 'M', images: [{ name: 'a', url: 'x' }] }], lineBoxes: { 'M/a': { width: 400, height: 100, columns: [{ box: [0, 0, 400, 100], lines: [T3ED.bendLine([0, 20, 400, 40], 2, 40)] }] } } };
	const left = T3ED.settleSpot(P, work, '', '1', [0, .1]), right = T3ED.settleSpot(P, work, '', '1', [.9, 1]);
	assert.ok(Math.abs(left.y - .3) < .01 && right.y > .6, JSON.stringify([left, right]));
	assert.equal(right.pitch, .2);
});

test('a line is split at a point, each part keeping its course and height, and joined again', () => {
	const l = T3ED.bendLine([100, 50, 300, 70], 2, 20), [a, b] = T3ED.splitLine(l, 180);
	assert.deepEqual([a[0], a[2], b[0], b[2]], [100, 180, 180, 300]);
	for (const x of [110, 150, 180]) assert.ok(Math.abs(T3ED.lineYAt(a, x) - T3ED.lineYAt(l, x)) < 1);
	for (const x of [180, 250, 300]) assert.ok(Math.abs(T3ED.lineYAt(b, x) - T3ED.lineYAt(l, x)) < 1);
	assert.equal(a[4].half, l[4].half);
	const j = T3ED.joinLines(b, a);
	assert.deepEqual([j[0], j[2], j[4].half], [100, 300, l[4].half]);
	for (const x of [100, 170, 190, 300]) assert.ok(Math.abs(T3ED.lineYAt(j, x) - T3ED.lineYAt(l, x)) < 1);
	assert.equal(T3ED.splitLine(l, 103), null);
	assert.deepEqual(T3ED.splitLine([0, 0, 100, 20], 40), [[0, 0, 40, 20], [40, 0, 100, 20]]);
});
test('halves at different heights join into one that follows both; strips join into one that covers both', () => {
	const j = T3ED.joinLines([0, 0, 100, 20], [120, 10, 200, 30]);
	assert.deepEqual([j[0], j[2], T3ED.lineYAt(j, 50), T3ED.lineYAt(j, 160), j[4].half], [0, 200, 10, 20, 10]);
	assert.deepEqual(T3ED.joinLines([0, 0, 100, 10], [5, 10, 100, 22]), [0, 0, 100, 22]);
	const s = T3ED.joinLines(T3ED.bendLine([0, 0, 100, 10], 2, 10), [0, 10, 100, 20]);
	assert.ok(s[1] <= 0 && s[3] >= 20);
});

test('the pieces of a split line keep reading order, however the line slopes', () => {
	for (const dy of [-60, 60]) {
		const [a, b] = T3ED.splitLine(T3ED.bendLine([0, 100, 400, 130], 2, dy), 220);
		assert.deepEqual([b, a].sort((p, q) => T3ED.lineOrder(p, q)), [a, b]);
		assert.deepEqual([a, b].sort((p, q) => T3ED.lineOrder(p, q, true)), [b, a]);
	}
	assert.ok(T3ED.lineOrder([300, 10, 400, 30], [0, 60, 200, 80]) < 0);
});
