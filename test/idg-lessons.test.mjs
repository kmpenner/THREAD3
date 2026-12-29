// Lessons from the IDG transcription trials: a model that hardly read the page, a line found in pieces, retired models.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
globalThis.DOMParser = DOMParser; globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const T3ED = globalThis.T3ED;

const page = lines => '<div type="edition" subtype="diplomatic" xml:lang="la"><pb n="1r"/><ab>' + lines.map((l, i) => `<lb n="${i + 1}"/>${l}`).join('\n') + '</ab></div>';
const hit = (lines, stage = 'transcribe') => T3ED.check(T3ED.newProject({ title: 'x', section: 'x' }), stage, { WORK: page(lines), STATUS: 'done' }).filter(c => c.code === 'barely_read');

test('a page the model hardly read is reported, however it says so', () => {
	const said = ['<unclear reason="faded">oribus fiunt</unclear>', '<unclear reason="not established">[line not transcribed]</unclear>', '<unclear reason="faded"/>', '… in loco …', '<gap reason="illegible"/>'];
	const c = hit(said);
	assert.equal(c.length, 1);
	assert.match(c[0].msg, /Page 1r: .*5 of 5 lines/);
	assert.equal(T3ED.checkAxis('barely_read'), 'fidelity');
	assert.equal(hit(said, 'reread').length, 1);
});
test('a page with some doubt is not', () => {
	assert.equal(hit(['oribus fiunt', 'tur <unclear>et</unclear> sanatur', '<unclear>cataplasmate</unclear>', 'utamur <gap reason="illegible"/>', 'maria']).length, 0);
});
test('the Autopilot pilot refuses a model that leaves lines open with an ellipsis', () => {
	const g = globalThis.T3ED_PARTS.pilotGate || T3ED.pilotGate;
	const r = g(T3ED.newProject({ title: 'x', section: 'x' }), 'transcribe', '=== WORK ===\n' + page(['… oculos', '… in loco', '… arte', 'uenis', 'capiti']));
	assert.equal(r.ok, false);
	assert.match(r.reasons.join(' '), /60% of lines/);
});

// lines 43 px apart falling 40 px from left to right, as on Vat. ebr. 32 f. 52v
const L = (x0, x1, row, text) => { const y = x => Math.round(600 + row * 43 + (x - 400) * 40 / 1450); return { x0, x1, y0: y(x0), y1: y(x1), text }; };
const xml = ls => '<PcGts><Page imageFilename="p.jpg" imageWidth="2100" imageHeight="2900"><TextRegion id="r">' + ls.map(l =>
	`<TextLine><Coords points="${l.x0},${l.y0 - 25} ${l.x1},${l.y1 - 25} ${l.x1},${l.y1 + 8} ${l.x0},${l.y0 + 8}"/><Baseline points="${l.x0},${l.y0} ${l.x1},${l.y1}"/><TextEquiv><Unicode>${l.text}</Unicode></TextEquiv></TextLine>`).join('') + '</TextRegion></Page></PcGts>';
const read = (ls, o) => T3ED.layoutTEI(xml(ls), o).split(/<lb\b[^>]*>/).slice(1).map(s => s.replace(/<[^>]*>/g, '').trim());

test('a sloping line found in pieces is one line again, in the direction of its script', () => {
	const he = [L(400, 1850, 0, 'אאא'), L(400, 1850, 1, 'בבב'), L(1565, 1850, 2, 'קיני'), L(1375, 1560, 2, 'סל'), L(400, 1355, 2, 'ויסעו'), L(400, 1850, 3, 'גגג'), L(400, 1850, 4, 'דדד')];
	assert.deepEqual(read(he), ['אאא', 'בבב', 'קיני סל ויסעו', 'גגג', 'דדד']);
	assert.equal(read(he, { joinPieces: false }).length, 7);
	const out = T3ED.layoutTEI(xml(he));
	assert.match(out, /2 lines found in pieces, rejoined/);
	assert.equal((out.match(/<zone xml:id=/g) || []).length, 5, 'one zone for the line');
	const la = he.map(l => ({ ...l, text: { 'קיני': 'c', 'סל': 'b', 'ויסעו': 'a' }[l.text] || 'x' }));
	assert.equal(read(la)[2], 'a b c');
});
test('two columns stay apart, even where one line was read across both', () => {
	const cols = [];
	for (let r = 0; r < 8; r++) if (r !== 4) cols.push(L(400, 1100, r, 'a' + r)); else cols.push(L(400, 1850, r, 'across'));
	for (let r = 0; r < 8; r++) if (r !== 4) cols.push(L(1130, 1850, r, 'b' + r));
	assert.equal(read(cols).length, 15);
});
test('the model lists name no model known to be retired', () => {
	const routing = fs.readFileSync('data/model-routing.json', 'utf8'), data = JSON.parse(routing);
	for (const [name, preset] of Object.entries(data.presets)) for (const [tier, e] of Object.entries(preset)) {
		assert.notEqual(e.model, 'meta/muse-spark-1.3-contributor', name + '.' + tier);
		assert.ok(data.taskCosts[e.model] || name !== 'economy', name + '.' + tier + ' has costs');
	}
	assert.ok(!fs.readFileSync('js/thread3-llm.js', 'utf8').includes('muse-spark-1.3-contributor'));
});
