/* An imported draft checked line by line: places, sheets, the reply, the changes in the TEI, undo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
globalThis.window = globalThis; globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const ROOT = path.resolve(import.meta.dirname, '..');

// a page 1000 by 800 with lines falling 40 from left to right
const LINES = [['una', 'prima', 'linea'], ['secunda', 'liuea', 'hic'], ['tertia', 'quoque', 'est'], ['quarta & ultima', 'pars', 'libri']];
const page = conf => `<PcGts><Page imageFilename="1r.png" imageWidth="1000" imageHeight="800"><TextRegion id="r">${LINES.map((ws, i) => {
	const y = 100 + i * 100;
	return `<TextLine id="l${i}"><Coords points="100,${y - 40} 900,${y} 900,${y + 60} 100,${y + 20}"/><Baseline points="100,${y} 900,${y + 40}"/>${ws.map((w, j) => `<Word><Coords points="${100 + j * 250},${y - 30} ${300 + j * 250},${y - 30} ${300 + j * 250},${y + 30} ${100 + j * 250},${y + 30}"/><TextEquiv conf="${w === 'liuea' ? conf : .95}"><Unicode>${w.replace('&', '&amp;')}</Unicode></TextEquiv></Word>`).join('')}<TextEquiv><Unicode>${ws.join(' ').replace('&', '&amp;')}</Unicode></TextEquiv></TextLine>`;
}).join('')}</TextRegion></Page></PcGts>`;
function project(url = 'data:image/png;base64,AAAA') {
	const p = T3ED.newProject({ title: 't', witness: 'W', section: 'S', language: 'Latin' });
	p.materials.push({ id: 'R1', kind: 'image', label: 'page', images: [{ name: '1r.png', url }] });
	T3ED.importTEI(p, page(.4), { file: 'kraken.xml' });
	return p;
}
const work = p => p.phases.transcribe.approved.WORK;

test('each line is found on the image by its zone, level along its baseline', () => {
	const p = project(), r = T3ED.checkPages(p, work(p));
	assert.equal(r.unplaced.length, 0); assert.equal(r.pages.length, 1); assert.equal(r.pages[0].key, 'R1/1r.png');
	const l = r.pages[0].lines[1], b = l.box;
	assert.equal(l.text, 'secunda liuea hic'); assert.equal(l.marked, 'secunda ⟦liuea⟧ hic');
	assert.ok(b[0] < .1 && b[2] > .9);
	assert.ok(Math.abs(b[4][1][1] - b[4][0][1] - 40 / 800) < 1e-9, 'the fall of the line');
	// the middle of the baseline (y 220) lies in the crop, and the lines beside it do not
	assert.ok(b[1] * 800 > 170 && b[1] * 800 < 190 && b[3] * 800 > 235 && b[3] * 800 < 260, JSON.stringify(b));
	assert.deepEqual(T3ED.checkPages(T3ED.newProject({ witness: 'W', section: 'S' }), work(p)).pages, []);
});
test('two lines with one number on a page are left out: a reply could not say which it means', () => {
	const p = project(), r = T3ED.checkPages(p, work(p).replace('<lb n="3"', '<lb n="2"'));
	assert.equal(r.pages[0].lines.length, 2); assert.equal(r.unplaced.length, 2);
});
test('sheets number every line once and stay within the size a model reads', () => {
	const lines = Array.from({ length: 60 }, (_, i) => ({ i: i + 1, box: [.1, i / 61, .9, (i + 1) / 61] }));
	for (const [w, h] of [[3000, 6000], [900, 1200]]) {
		const s = T3ED.checkSheets(lines, w, h);
		assert.deepEqual(s.flatMap(x => x.rows.map(r => r.i)), lines.map(l => l.i));
		assert.ok(s.every(x => x.h <= 1520 && x.w <= 2071), JSON.stringify(s.map(x => [x.w, x.h])));
	}
});
test('the prompt holds the sheets, the marked draft and the sign list, and asks for changed lines only', () => {
	const p = project(); T3ED.setSignList(p, '- us: write ꝰ');
	const q = T3ED.draftCheckPrompt(p, T3ED.checkPages(p, work(p)).pages[0], ['u1', 'u2']);
	assert.deepEqual(q.parts.map(x => x.type), ['text', 'image_url', 'image_url', 'text']);
	assert.match(q.parts[0].text, /write ꝰ[\s\S]*Return only the lines that need a change/);
	assert.match(q.parts[0].text, /manuscript \(Latin\)\./);
	p.item.language = 'Hebrew'; assert.match(T3ED.draftCheckPrompt(p, T3ED.checkPages(p, work(p)).pages[0], []).parts[0].text, /\(Hebrew, written right to left\)/);
	assert.match(q.parts[3].text, /2\tsecunda ⟦liuea⟧ hic\n3\t/);
});
test('the reply: numbered lines, NONE, and anything else refused', () => {
	const L = T3ED.checkPages(project(), work(project())).pages[0].lines;
	assert.deepEqual(T3ED.readDraftCheck('2\tsecunda ⟦linea⟧ hic\n3\ttertia quoque est\n9\tx', L), [{ i: 2, text: 'secunda linea hic' }]);
	assert.deepEqual(T3ED.readDraftCheck('NONE', L), []);
	assert.throws(() => T3ED.readDraftCheck('I cannot read this image.', L), /not a list/);
	assert.throws(() => T3ED.readDraftCheck('', L), /not a list/);
});
test('changed words go into the text; the others keep their boxes', () => {
	const p = project(), pg = T3ED.checkPages(p, work(p)).pages[0];
	const c = T3ED.correctLines(work(p), pg, [{ i: 1, text: 'una prima' }, { i: 2, text: 'secunda linea hic' }, { i: 3, text: 'ter tia quoque est' }, { i: 4, text: 'quarta & <ultima> pars nova libri' }]);
	assert.equal(c.held.length, 0, JSON.stringify(c.held)); assert.ok(!T3ED.checkXML(c.xml));
	const now = T3ED.checkPages(p, c.xml).pages[0].lines;
	assert.deepEqual(now.map(l => l.text), ['una prima', 'secunda linea hic', 'ter tia quoque est', 'quarta & <ultima> pars nova libri']);
	assert.match(c.xml, /<w facs="#page-1-line-2-w2">linea<\/w>/, 'the changed word is no longer marked doubtful');
	assert.ok(!/certainty/.test(c.xml) && /certainty/.test(work(p)), 'nor is the old reading\'s confidence kept');
	assert.match(c.xml, /<w facs="#page-1-line-3-w2">quoque<\/w>/);
});
test('a reply that slipped a line, or a change across other markup, is held back and said', () => {
	const p = project(), w = work(p).replace(/<w facs="#page-1-line-3-w2">quoque<\/w>/, 'qu<hi rend="red">oq</hi>ue'), pg = T3ED.checkPages(p, w).pages[0];
	const c = T3ED.correctLines(w, pg, [{ i: 2, text: 'tertia quoque est' }, { i: 3, text: 'tertia quxne est' }]);
	assert.equal(c.changes.length, 0); assert.equal(c.xml, w);
	assert.match(c.held[0].why, /line 3/); assert.match(c.held[1].why, /other markup/);
	const beside = T3ED.correctLines(w, pg, [{ i: 3, text: 'tertia quoqne est' }]);
	assert.deepEqual(beside.held, []); assert.match(beside.xml, /qu<hi rend="red">oq<\/hi>ne/, 'a letter clear of the markup is changed and the markup stays');
	assert.equal(T3ED.correctLines(w, pg, [{ i: 3, text: 'tertia quoqque est' }]).held.length, 1, 'a letter added at a tag could belong on either side');
});
test('the check makes a draft for the editor, reopens an approved phase, and each change can be put back', () => {
	const p = project(), before = work(p);
	assert.equal(T3ED.recordDraftCheck(p, 'transcribe', [{ page: '1', text: 'NONE' }], { model: 'm' }), null);
	assert.equal(p.phases.transcribe.status, 'approved');
	const c = T3ED.recordDraftCheck(p, 'transcribe', [{ page: '1', text: '2\tsecunda linea hic\n3\ttertia quoqve est' }], { model: 'm' });
	assert.equal(p.phases.transcribe.status, 'active', 'not approved by itself');
	assert.equal(c.draftCheck.changes.length, 2); assert.equal(c.draftCheck.lines, 4);
	assert.match(c.curated.WORK, /linea/); assert.match(c.curated.NOTES, /2 of 4 lines changed/);
	assert.ok(T3ED.undoDraftChange(c, 0)); assert.ok(!T3ED.undoDraftChange(c, 0));
	assert.ok(T3ED.undoDraftChange(c, 1));
	assert.equal(c.curated.WORK.replace(/\s/g, ''), before.replace(/\n?<certainty[^>]*>/g, '').replace(/\s/g, ''));
});
const magick = ['magick', 'convert'].find(t => { const r = spawnSync(t, ['-version'], { encoding: 'utf8' }); return !r.error && /ImageMagick/.test(r.stdout); });
test('the CLI imports a layout file, writes the page task with level lines, and takes the reply', { skip: !magick && 'ImageMagick is not installed' }, () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3check-')), d = path.join(base, 'p');
	const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });
	try {
		// each baseline drawn as a sloping stroke
		execFileSync(magick, ['-size', '1000x800', 'xc:white', '-stroke', 'black', '-strokewidth', '6', ...[100, 200, 300, 400].flatMap(y => ['-draw', `line 100,${y} 900,${y + 40}`]), path.join(base, '1r.png')]);
		cli('new', d, '--witness', 'W', '--section', 'S', '--language', 'Latin'); cli('material', d, '--image', path.join(base, '1r.png'));
		fs.writeFileSync(path.join(base, 'k.xml'), page(.4));
		assert.match(cli('import', d, '--file', path.join(base, 'k.xml')), /Imported layout, transcribe/);
		assert.match(cli('linecheck', d), /1 page task, 4 lines/);
		const td = path.join(d, 'tasks/linecheck-transcribe-1/page-1');
		// the stroke is level: its height at the left and right of the first line
		const g = execFileSync(magick, [path.join(td, 'images/1.jpg'), '-colorspace', 'Gray', '-depth', '8', 'pgm:-'], { maxBuffer: 1 << 28 }), m = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(g.subarray(0, 40).toString('latin1'));
		const W = +m[1], px = g.subarray(m[0].length), dark = x => { let s = 0, n = 0; for (let y = 0; y < 110; y++) if (px[y * W + x] < 90) { s += y; n++; } return s / n; };
		assert.ok(Math.abs(dark(200) - dark(W - 200)) < 3, `${dark(200)} ${dark(W - 200)}`);
		assert.throws(() => cli('linecheck', d, '--ingest'), /no reply\.md/);
		fs.writeFileSync(path.join(td, 'reply.md'), '2\tsecunda linea hic\n'); fs.writeFileSync(path.join(td, 'run.json'), '{"harness":"test","model":"m"}');
		assert.match(cli('linecheck', d, '--ingest'), /1 of 4 lines changed, in cycle 1/);
		const p = JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8'));
		assert.equal(p.phases.transcribe.status, 'active'); assert.match(p.phases.transcribe.cycles[0].curated.WORK, />linea</);
	} finally { fs.rmSync(base, { recursive: true, force: true }); }
});
