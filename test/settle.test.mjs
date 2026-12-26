// Settle readings: the doubtful places of a Reread, and the editor's choice put into the text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T3ED = createRequire(import.meta.url)('../js/thread3-edition.js');

const wrap = (...ls) => '<div type="edition" xml:lang="he"><pb n="1r"/><ab>' + ls.map((l, i) => `\n<lb n="${i + 1}"/>${l}`).join('') + '</ab></div>';
const FIRST = wrap('לו כשהיו <abbr>יש<am>\'</am></abbr> מחלקין', 'באו בני בנימין ליטול', 'לאנטוכיא <unclear>לבורי</unclear> והיו');
const BLIND = wrap('לו כשהיו <abbr>יש<am>׳</am></abbr> מחלקין', 'באו בני בנימן ליטול', 'לאנטוכיא לבודי והיו').replace('<pb n="1r"/>', '');
const find = (w, p = {}) => T3ED.settlePlaces(p, w, FIRST, BLIND).places;

test('only differences in letters and unclear places are listed, without a page number in the blind reading', () => {
	const ps = find(FIRST);
	assert.deepEqual(ps.map(p => [p.line, p.text, p.unclear, p.readings.map(r => r.text).sort()]), [
		['2', 'בנימין', false, ['בנימין', 'בנימן']], ['3', 'לבורי', true, ['לבודי', 'לבורי']]]);
	assert.deepEqual(ps[0].readings.find(r => r.text === 'בנימן').from, ['blind reading']);
	assert.ok(ps[0].at[0] > .3 && ps[0].at[1] < .8);
});

test('a choice changes only its letters, is noted as the editor’s, is not asked again, and can be undone', () => {
	const p = {}, b = { WORK: FIRST, DECISIONS: '- line 1: as written.' };
	assert.equal(T3ED.settle(p, b, find(b.WORK, p)[0], 'בנימן'), '');
	assert.equal(b.WORK, FIRST.replace('בנימין', 'בנימן'));
	assert.match(b.DECISIONS, /^- line 1: as written\.\n- line 2 \(page 1r\): the editor read “בנימן” on the image \(also proposed: “בנימין”\)\.$/);
	assert.deepEqual(find(b.WORK, p).map(x => x.line), ['3']);
	const k = Object.keys(p.settled)[0];
	assert.equal(T3ED.unsettle(p, b, k), true);
	assert.deepEqual([b.WORK, b.DECISIONS, find(b.WORK, p).length], [FIRST, '- line 1: as written.', 2]);
});

test('a sure reading loses its unclear mark, and "can’t tell" adds one', () => {
	const p = {}, b = { WORK: FIRST, DECISIONS: '' };
	T3ED.settle(p, b, find(b.WORK, p)[1], 'לבודי');
	assert.ok(b.WORK.includes('לאנטוכיא לבודי והיו'));
	T3ED.settle(p, b, find(b.WORK, p)[0], null);
	assert.ok(b.WORK.includes('בני <unclear>בנימין</unclear> ליטול'));
	assert.equal(find(b.WORK, p).length, 0);
});

test('the editor’s own reading is escaped, and an unclear mark on part of a word is taken off', () => {
	const w = wrap('אבגד הוז'.replace('ג', '<unclear>ג</unclear>')), pl = T3ED.settlePlaces({}, w, '', '').places[0];
	assert.equal(T3ED.settleText(w, pl, 'אבכד').xml, wrap('אבכד הוז'));
	assert.equal(T3ED.settleText(w, pl, 'אב<ד').xml, wrap('אב&lt;ד הוז'));
	assert.ok(T3ED.settleText(w, pl, '  ').error);
});

test('markup round the letters that stay is kept, and a change across other markup is refused', () => {
	const a = wrap('<abbr>שנ<am>\'</am></abbr> אחד'), pl = T3ED.settlePlaces({}, a, '', wrap('שמ\' אחד')).places[0];
	assert.equal(T3ED.settleText(a, pl, 'שמ\'').xml, wrap('<abbr>שמ<am>\'</am></abbr> אחד'));
	assert.ok(T3ED.settleText(a, pl, 'כל').error);
});

test('a line whose readings share almost nothing is reported, not guessed at', () => {
	const r = T3ED.settlePlaces({}, wrap('אבג דהו זחט'), '', wrap('כלמ נסע פצק'));
	assert.deepEqual([r.places.length, r.skipped], [0, ['1r.1']]);
});

test('a place is found between four marked points, on a sloping page, and boxes that do not match the lines are not used', () => {
	const w = wrap('אבג', 'אבג', 'אבג'), p = { materials: [{ id: 'M1', images: [{ name: 'a.jpg', url: 'x' }] }], lineBoxes: { 'M1/a.jpg': { width: 100, height: 100, columns: [{ box: [0, 0, 100, 100], lines: [[0, 0, 100, 10], [0, 20, 100, 30]] }] } } };
	const spot = () => T3ED.settleSpot(p, w, '1r', '2', [0, .5]);
	assert.equal(spot(), null);
	p.lineBoxes['M1/a.jpg'].columns[0].lines.push([0, 40, 100, 50]);
	assert.deepEqual([spot().x, spot().y], [.75, .25]);   // right to left: the first half of the line is on the right
	p.linePoints = { [T3ED.linePointsKey('1r', '2')]: { key: 'M1/a.jpg', points: [[.9, .1], [.1, .2], [.9, .5], [.1, .6]] } };
	const s = spot();
	assert.deepEqual([s.x, s.y, s.pitch].map(v => +v.toFixed(3)), [.7, .325, .2]);
});
test('letters are compared with clear words on other lines', () => {
	const w = wrap('בנימין', 'בית <unclear>נר</unclear>', 'נתן'), pl = { page: '1r', line: '1' };
	assert.deepEqual(T3ED.settleExamples(w, ['נ'], pl).map(x => [x.line, x.word]), [['3', 'נתן']]);
});

test('letters in square brackets are supplied: lost, but certain', () => {
	const w = wrap('donec <unclear reason="damaged">corpus</unclear> <gap/>'), pl = T3ED.settlePlaces({}, w, '', '').places[0];
	assert.equal(T3ED.settleText(w, pl, 'corpu[s]').xml, wrap('donec corpu<supplied reason="lost">s</supplied> <gap/>'));
	for (const bad of ['corpu[s', 'corpu[]', 'corpu[.]']) assert.match(T3ED.settleText(w, pl, bad).error, /square brackets/);
	const p = {}, b = { WORK: w, DECISIONS: '' };
	T3ED.settle(p, b, pl, 'corpu[s]');
	assert.equal(T3ED.settlePlaces(p, b.WORK, '', '').places.length, 0);
});
