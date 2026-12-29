/* What THREAD3 does around Kraken: the model for a language, the order of the lines, PAGE, and the command with a stand-in for Kraken. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
globalThis.window = globalThis; globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const ROOT = path.resolve(import.meta.dirname, '..');

const line = (x0, x1, y, fall = 0) => ({ b: [[x0, y], [x1, y + fall]], p: [[x0, y - 25], [x1, y - 25 + fall], [x1, y + 10 + fall], [x0, y + 10]] });
const two = (n = 12) => Array.from({ length: n }, (_, i) => [line(100, 450, 200 + 50 * i), line(550, 900, 200 + 50 * i)]).flat();
const ys = c => c.map(l => l.b[0][1]);

test('a model is suggested by language, given as a name or a code', () => {
	for (const [l, m] of [['Hebrew', 'ppocr'], ['he', 'ppocr'], ['Aramaic', 'ppocr'], ['Latin', 'catmus'], ['la', 'catmus'], ['Old French', 'catmus'], ['Ancient Greek', 'greekNFC'], ['grc', 'greekNFC'], ['Georgian', 'ppocr'], ['Ethiopic', 'ethiopic'], ["Ge'ez", 'ethiopic'], ['gez', 'ethiopic'], ['Amharic', 'ethiopic'], ['American English', 'ppocr'], ['Greek', 'greekNFC'], ['', 'ppocr']]) assert.equal(T3ED.krakenModel(l).name, m, l);
	assert.ok(T3ED.KRAKEN_MODELS.every(m => /^10\.5281\/zenodo\.\d+$/.test(m.doi)));
});
test('columns are read in the order of the script, each from the top', () => {
	const mixed = two().sort((a, b) => (a.b[0][0] * 7 + a.b[0][1] * 13) % 101 - (b.b[0][0] * 7 + b.b[0][1] * 13) % 101);
	const l = T3ED.arrangeLines(mixed, 1000, 1000), r = T3ED.arrangeLines(mixed, 1000, 1000, { rtl: true });
	assert.deepEqual(l.columns.map(c => c.length), [12, 12]); assert.equal(l.columns[0][0].b[0][0], 100); assert.equal(r.columns[0][0].b[0][0], 550);
	for (const c of l.columns) assert.deepEqual(ys(c), ys(c).slice().sort((a, b) => a - b));
	assert.deepEqual(T3ED.arrangeLines([], 1000, 1000).columns, []);
});
test('a line run across both columns is cut between them; a heading over both is not', () => {
	const run = two().filter(l => l.b[0][1] !== 400).concat([line(100, 900, 400, 8)]), a = T3ED.arrangeLines(run, 1000, 1000);
	assert.equal(a.split, 1); assert.deepEqual(a.columns.map(c => c.length), [12, 12]);
	const [x, y] = a.columns.map(c => c[4]);
	assert.ok(Math.max(...x.p.map(q => q[0])) <= 505 && Math.min(...y.p.map(q => q[0])) >= 495);
	assert.ok(Math.abs(x.b[1][1] - 404) < .1 && Math.abs(y.b[0][1] - 404) < .1, 'cut along its slope');
	const h = T3ED.arrangeLines(two().concat([line(100, 900, 150)]), 1000, 1000);
	assert.equal(h.split, 0); assert.equal(h.columns.flat().length, 25);
});
test('folio numbers, notes and footers are set aside and listed; so is a large initial', () => {
	const a = T3ED.arrangeLines(two().concat([line(930, 980, 60), line(20, 80, 420), line(300, 700, 985), line(102, 135, 304), line(550, 551, 302)]), 1000, 1000);
	assert.deepEqual(a.columns.map(c => c.length), [12, 12]);
	assert.deepEqual(a.outside.map(l => l.b[0][0]).sort((x, y) => x - y), [20, 300, 930]); assert.deepEqual(a.initials.map(l => l.b[0][0]), [102]);
	// the first word of a line, found apart from the rest, is not an initial: it is read, and in its place
	const word = two().filter(l => !(l.b[0][0] === 100 && l.b[0][1] === 400)).concat([line(210, 450, 398), line(100, 190, 402)]), k = T3ED.arrangeLines(word, 1000, 1000);
	assert.equal(k.initials.length, 0); assert.deepEqual(k.columns[0].slice(4, 6).map(l => l.b[0][0]), [100, 210]);
	assert.deepEqual(T3ED.arrangeLines(word.map(l => ({ b: l.b.map(q => [1000 - q[0], q[1]]).reverse(), p: l.p.map(q => [1000 - q[0], q[1]]) })), 1000, 1000, { rtl: true }).columns[0].slice(4, 6).map(l => l.b[1][0]), [900, 790]);
	// a line found as two types counts once, and the longer stays
	const ty = (l, t) => ({ ...l, t }), dup = two().map(l => ty(l, 'text')).concat([ty(line(105, 300, 402), 'heading'), ty(line(550, 900, 201), 'heading')]);
	assert.deepEqual(T3ED.arrangeLines(dup, 1000, 1000).columns.map(c => c.length), [12, 12]);
	// a short last line of a paragraph is text
	const s = two().filter(l => !(l.b[0][0] === 100 && l.b[0][1] === 400)).concat([line(100, 135, 400)]);
	assert.equal(T3ED.arrangeLines(s, 1000, 1000).columns[0].length, 12);
	// and so are the few lines of a short page
	assert.equal(T3ED.arrangeLines([line(100, 800, 100), line(100, 780, 150), line(100, 300, 200)], 1000, 1000).columns[0].length, 3);
});
test('on a printed page the apparatus, running head, page number and verse numbers are zones of their own', () => {
	const t = (l, t, s) => ({ ...l, t, s }), word = (s, x0, x1) => [...s].map((c, i) => [c, .9, x0 + (x1 - x0) * i / s.length, x0 + (x1 - x0) * (i + 1) / s.length]);
	const body = Array.from({ length: 12 }, (_, i) => t(line(100, i % 3 ? 800 : 840, 200 + 40 * i), 'DefaultLine', i % 3 ? [['λογοσ', 100, 300], ['κυριου', 600, 798]] : [['ακουε', 100, 300], ['αρχοντεσ', 550, 796], ['9', 820, 835]]));
	body[4].s = [['λογοσ', 100, 300], ['αρχοντεσ', 500, 740], ['γη', 770, 797]];
	const foot = Array.from({ length: 6 }, (_, i) => t(line(100, 800, 740 + 28 * i), 'ApparatusLine', [['om', 100, 140]]));
	const lines = [t(line(100, 140, 100), 'DefaultLine', [['19', 100, 140]]), t(line(400, 520, 100), 'HeadingLine', [['ΗΣΑΙΑΣ', 400, 520]]), ...body, t(line(100, 130, 742), 'DefaultLine', [['A', 100, 130]]), ...foot.slice(1), t(line(160, 800, 740), 'ApparatusLine', [['om', 160, 190]]), t(line(430, 480, 1000), 'DefaultLine', [['102', 430, 480]])];
	const a = T3ED.arrangeLines(lines, 1000, 1100);
	assert.deepEqual(a.columns.map(c => c.length), [12]); assert.deepEqual(a.outside, []);
	assert.deepEqual(a.apart.map(z => [z.role, z.lines.length]), [['footer', 1], ['header', 2], ['apparatus', 7]], 'a line of the wrong type stays with the lines around it');
	const of = l => lines.find(m => m.b === l.b || String(m.b) === String(l.b)).s;
	[...a.columns.flat(), ...a.apart.flatMap(z => z.lines)].forEach(l => { l.chars = of(l).flatMap(([s, x, y], i) => [...(i ? [[' ', 1, x, x]] : []), ...word(s, x, y)]); });
	const xml = T3ED.krakenPAGE([{ image: 'p.png', w: 1000, h: 1100, ...a }]), p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Greek' });
	T3ED.importTEI(p, xml, { file: 'Kraken' });
	const w = T3ED.approvedWork(p, 'transcribe') || p.phases.transcribe.approved.WORK, has = (re, n) => assert.equal((w.match(re) || []).length, n, String(re));
	has(/<lb\b/g, 12); has(/<note type="apparatus"/g, 7); has(/<note place="margin"[^>]*>9</g, 4); has(/<fw type="header"/g, 2); has(/<fw type="pageNum"[^>]*>102</g, 1);
	assert.match(w, /γη/); assert.doesNotMatch(w.slice(w.indexOf('<lb')), />9<|9\s*(<|$)/m, 'no verse number is left in the text');
	// without an apparatus nothing is taken out of the lines, and typed margins are still kept apart
	const m = T3ED.arrangeLines(two().map(l => t(l, 'default')).concat([t(line(20, 80, 420), 'MarginText')]), 1000, 1000);
	assert.deepEqual([m.columns.map(c => c.length), m.apart.map(z => z.role), m.outside.length], [[12, 12], ['margin'], 0]);
});
test('the reading becomes PAGE that THREAD3 takes in: words, places, and the least sure letter', () => {
	const chars = 'de & <b>'.split('').map((c, i) => [c, i === 1 ? .4 : .98, 100 + 40 * i, 135 + 40 * i]);
	const xml = T3ED.krakenPAGE([{ image: '1r & v.png', w: 1000, h: 1000, columns: [[{ ...line(100, 450, 200), chars }, { ...line(100, 450, 250), chars: [['x', .9, 100, 120]] }]] }]);
	const p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Latin' });
	T3ED.importTEI(p, xml, { file: 'Kraken' });
	const w = p.phases.transcribe.approved.WORK;
	assert.match(w, /<w facs="[^"]+" cert="low">de<\/w> <w facs="[^"]+">&amp;<\/w> <w facs="[^"]+">&lt;b&gt;<\/w>/);
	assert.match(p.phases.layout.approved.WORK, /ulx="100" uly="175" lrx="175" lry="210"/);
});
test('each page is matched to its own image by name, also when only some images were read', () => {
	const p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Latin' });
	p.materials.push({ id: 'R1', kind: 'image', images: ['1r.png', '1v.png', '2r.png'].map(name => ({ name, url: 'data:image/png;base64,AA' })) });
	const pg = image => ({ image, w: 1000, h: 1000, columns: [[{ ...line(100, 450, 200), chars: [['x', .9, 100, 120]] }]] });
	T3ED.importTEI(p, T3ED.krakenPAGE([pg('1v.png'), pg('2r.png')]), { file: 'Kraken' });
	assert.deepEqual(T3ED.checkPages(p, p.phases.transcribe.approved.WORK).pages.map(x => x.key), ['R1/1v.png', 'R1/2r.png']);
});

// a python that answers as kraken_read.py does
const FAKE = `#!/usr/bin/env node
const fs=require('fs'),a=process.argv.slice(2);if(a[0]==='-c')process.exit(0);
const [,what,img,out]=a,o=k=>a[a.indexOf(k)+1];
if(what==='segment'&&a.includes('--model')&&!/lines\\.mlmodel$/.test(o('--model'))){console.error('RuntimeError: not a line finder');process.exit(1)}
const L=[];for(let i=0;i<8;i++)for(const x of [100,550])L.push({b:[[x,200+50*i],[x+350,200+50*i]],p:[[x,170+50*i],[x+350,170+50*i],[x+350,212+50*i],[x,212+50*i]]});
if(what==='segment'){fs.writeFileSync(out,JSON.stringify({version:'7.3',size:[1000,700],lines:L}));process.exit(0)}
if(!/fake\\.mlmodel$/.test(o('--model'))){console.error('RuntimeError: bad model');process.exit(1)}
const w=JSON.parse(fs.readFileSync(o('--lines')));
fs.writeFileSync(out,JSON.stringify({version:'7.3',lines:w.map(l=>({id:l.id,chars:[...('l'+l.id+' '+o('--direction'))].map((c,i)=>[c,.9,l.b[0][0]+i*20,l.b[0][0]+i*20+18])}))}));
`;
const magick = ['magick', 'convert'].find(t => { const r = spawnSync(t, ['-version'], { encoding: 'utf8' }); return !r.error && /ImageMagick/.test(r.stdout); });
test('the command: from the page image to a checked-line task, in reading order', { skip: (!magick && 'ImageMagick is not installed') || (process.platform === 'win32' && 'needs a script that runs by its first line') }, () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3kr-')), d = path.join(base, 'p'), py = path.join(base, 'python'), model = path.join(base, 'fake.mlmodel');
	const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, XDG_DATA_HOME: base, THREAD3_KRAKEN: '', THREAD3_KRAKEN_MODELS: '' } });
	try {
		fs.writeFileSync(py, FAKE, { mode: 0o755 }); fs.writeFileSync(model, 'x'); fs.writeFileSync(path.join(base, 'bad.mlmodel'), 'x');
		execFileSync(magick, ['-size', '1000x700', 'xc:white', path.join(base, '1r.png')]);
		cli('new', d, '--witness', 'W', '--section', 'S');
		assert.throws(() => cli('kraken', d), /--language/);
		assert.throws(() => cli('kraken', d, '--language', 'Latin'), /no page image/);
		cli('material', d, '--image', path.join(base, '1r.png'));
		assert.throws(() => cli('kraken', d, '--language', 'Latin', '--python', py), /kraken get 10\.5281\/zenodo\.21488839/);
		assert.throws(() => cli('kraken', d, '--language', 'Latin', '--python', path.join(base, 'none'), '--model', model), /Kraken was not found[\s\S]*pip install/);
		assert.throws(() => cli('kraken', d, '--language', 'Latin', '--python', py, '--model', path.join(base, 'bad.mlmodel')), /bad model/);
		assert.ok(!JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8')).phases.transcribe.approved, 'a failure changes nothing');
		const said = cli('kraken', d, '--language', 'Latin', '--python', py, '--model', model);
		assert.match(said, /2 columns, 16 lines/); assert.match(said, /1 page task, 16 lines/);
		const p = JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8')), w = p.phases.transcribe.approved;
		assert.deepEqual(w.WORK.match(/l\d+(?=<)/g).map(x => +x.slice(1)), Array.from({ length: 16 }, (_, i) => i));
		assert.match(w.NOTES, /Kraken 7\.3, model fake\.mlmodel/); assert.equal(p.item.language, 'Latin'); assert.match(w.WORK, /ltr/);
		assert.match(fs.readFileSync(path.join(d, 'tasks/linecheck-transcribe-1/page-1/prompt.md'), 'utf8'), /9\tl8 ltr/);
		assert.throws(() => cli('kraken', d, '--python', py, '--model', model), /--replace/);
		// a line finder of one's own, and the one that goes with a model
		const again = ['kraken', d, '--replace', '--no-check', '--language', 'Greek', '--python', py];
		const notes = () => JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8')).phases.transcribe.approved.NOTES;
		assert.throws(() => cli(...again, '--model', model, '--lines', model), /not a line finder/);
		fs.writeFileSync(path.join(base, 'my-lines.mlmodel'), 'x');
		cli(...again, '--model', model, '--lines', path.join(base, 'my-lines.mlmodel'));
		assert.match(notes(), /lines found by my-lines\.mlmodel/);
		assert.throws(() => cli(...again, '--model', 'greekPrint'), /kraken get 10\.5281\/zenodo\.23999544/);
		const got = path.join(base, 'kraken-models', 'x'); fs.mkdirSync(got, { recursive: true });
		fs.writeFileSync(path.join(got, 'CLLG - 3.safetensors'), 'x');
		assert.throws(() => cli(...again, '--model', 'greekPrintLines'), /not on this computer/);
		// the fake reader turns any other model down, which is far enough to see the finder left out, then taken
		let out = spawnSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...again, '--model', 'greekPrint'], { encoding: 'utf8', env: { ...process.env, XDG_DATA_HOME: base, THREAD3_KRAKEN: '', THREAD3_KRAKEN_MODELS: '' } });
		assert.match(out.stdout, /own line finder is used[\s\S]*zenodo\.24077353/); assert.match(out.stderr, /bad model/);
		fs.writeFileSync(path.join(got, 'cllg-combined.safetensors'), 'x');
		assert.throws(() => cli(...again, '--model', 'greekPrintLines'), /finds lines and does not read/);
		out = spawnSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...again, '--model', 'greekPrint'], { encoding: 'utf8', env: { ...process.env, XDG_DATA_HOME: base, THREAD3_KRAKEN: '', THREAD3_KRAKEN_MODELS: '' } });
		assert.match(out.stdout, /own line finder is used: Kraken stopped: RuntimeError: not a line finder[\s\S]*Reading with/, 'the finder that goes with the model is tried, and its failure does not stop the reading');
	} finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('a line outlined at its foot alone is noticed', async () => {
	const { cutLines } = await import('../cli/commands-kraken.mjs');
	const line = (y, up) => ({ b: [[100, y], [900, y]], p: [[100, y - up], [900, y - up], [900, y + 18], [100, y + 18]] });
	assert.deepEqual(cutLines([line(100, 4), line(200, 42), line(300, 47), line(400, 50), line(500, 2)]).map(l => l.b[0][1]), [100, 500]);
	assert.equal(cutLines([line(100, 40), line(200, 42), line(300, 30)]).length, 0);
	assert.equal(cutLines([]).length, 0);
});
