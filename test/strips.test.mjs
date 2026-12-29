// A page cut into its columns for the model, and the sign list that every page's prompt carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { scripts, ROOT } from './scripts.mjs';

globalThis.window = globalThis; globalThis.DOMParser = DOMParser; globalThis.XMLSerializer = XMLSerializer;
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED } = globalThis;

const column = (x0, x1, n, y = 100, pitch = 50) => ({ box: [x0, y, x1, y + n * pitch], lines: Array.from({ length: n }, (_, i) => [x0, y + i * pitch, x1, y + i * pitch + 36]) });
const page = { width: 2000, height: 2300, columns: [column(100, 900, 40), column(1100, 1900, 40)] };

test('a long column is cut in parts that share one line, and every line is whole in some part', () => {
	const s = T3ED.planStrips(page, { lines: [40, 39] });
	assert.deepEqual(s.map(x => [x.col, x.part, x.parts]), [[1, 1, 2], [1, 2, 2], [2, 1, 2], [2, 2, 2]]);
	assert.deepEqual([s[0].numbers[0].n, s[0].numbers.at(-1).n, s[1].numbers[0].n, s[1].numbers.at(-1).n], [1, 20, 20, 40]);
	// column 2 has one line more than Layout counted, so a number could sit beside the wrong line
	assert.deepEqual([s[2].numbers, s[3].numbers], [[], []]);
	assert.equal(T3ED.planStrips(page, { lines: [40, 39], trusted: true })[3].numbers.length, 21, 'the editor set these boxes');
	page.columns.forEach((c, i) => c.lines.forEach(l => assert.ok(s.some(x => x.col === i + 1 && x.box[1] <= l[1] && x.box[3] >= l[3]), 'line ' + l)));
	for (const x of s) {
		assert.ok(x.box[0] <= (x.col === 1 ? 100 : 1100) && x.box[2] >= (x.col === 1 ? 900 : 1900));
		for (const q of x.numbers) { const l = page.columns[0].lines[q.n - 1] , y = x.box[1] + q.y / x.scale; assert.ok(y > l[1] && y < l[3], 'number ' + q.n + ' is level with its line'); }
	}
});

test('right-to-left pages start with the right column; a small scan is enlarged, no more than twice', () => {
	assert.equal(T3ED.planStrips(page, { rtl: true })[0].box[0] > 1000, true);
	assert.equal(T3ED.planStrips({ width: 300, height: 400, columns: [column(20, 280, 5, 20, 40)] }, {})[0].scale, 2);
	assert.equal(T3ED.planStrips({ width: 2000, height: 1000, columns: [column(50, 1900, 5)] }, {})[0].scale, 1);
	const bare = T3ED.planStrips({ width: 1000, height: 4000, columns: [{ box: [0, 0, 1000, 4000], lines: [] }] }, {});
	assert.ok(bare.length > 1 && bare[1].box[1] < bare[0].box[3] && bare.at(-1).box[3] === 4000, 'without lines the parts still overlap and cover the column');
});

const px = 'data:image/png;base64,iVBORw0KGgo=';
function project(url = px) {
	const p = T3ED.newProject({ title: 'T', witness: 'W', section: 'S' });
	p.materials = [{ id: 'R1', kind: 'images', name: 'pages', images: [{ name: '1r.png', url }] }];
	return p;
}
const SKILL = { common: '', independent: 'read', stages: { transcribe: 'go', reread: 'go', layout: 'go' } };
const build = (p, s = 'transcribe') => T3ED.buildPrompt(p, s, SKILL, { page: T3ED.pages(p, s)[0] });

test('the pieces go straight after their page, and only there', () => {
	const p = project(), pr = build(p), t = T3ED.stripTargets(p, pr);
	assert.deepEqual(t.map(x => [x.key, pr.parts[x.at].image_url.url]), [['R1/1r.png', px]]);
	const plan = T3ED.planStrips(page, { lines: [40, 39] }), out = T3ED.insertStrips(pr, { 'R1/1r.png': plan.map((x, i) => ({ plan: x, url: 'u' + i })) });
	const after = out.parts.slice(t[0].at + 1, t[0].at + 10);
	assert.match(after[0].text, /red number in the white margin.*not part of the manuscript/s);
	assert.deepEqual(after.filter(x => x.type === 'image_url').map(x => x.image_url.url), ['u0', 'u1', 'u2', 'u3']);
	assert.equal(after[1].text, '[column 1 of 2, part 1 of 2 (from the top), lines 1 to 20]');
	assert.equal(out.parts.length, pr.parts.length + 9);
	assert.equal(T3ED.insertStrips(pr, {}).parts.length, pr.parts.length, 'a page that could not be cut goes whole');
	p.strips = false;
	assert.deepEqual(T3ED.stripTargets(p, pr), []);
});

test('Layout\'s line counts are matched to the page images by order, and only when that is safe', () => {
	const p = project(); p.materials[0].images = ['sheet.png', '1r.png', '1v.png'].map(name => ({ name, url: px }));
	const lines = r => { p.phases.layout.cycles = [{ n: 1, record: r }]; return T3ED.pages(p, 'transcribe').flatMap(page => T3ED.stripTargets(p, T3ED.buildPrompt(p, 'transcribe', SKILL, { page })).map(t => t.file + ' ' + t.lines)); };
	const pg = (n, l) => `page: ${n}\ncolumns: 2\nlines: ${l}\n\n`, sheet = 'image: sheet.png\nnot a page: contact sheet\n\n';
	assert.deepEqual(lines(sheet + pg('1r', '39, 38') + pg('1v', '40, 40')), ['1r.png 39,38', '1v.png 40,40'], 'and a contact sheet is not cut');
	assert.deepEqual(lines(pg('1r', '39, 38') + pg('1v', '40, 40')), ['sheet.png ', '1r.png ', '1v.png '], 'two records for three images');
	assert.deepEqual(lines(pg('1r', '39, 39') + pg('1v', '39, 39')), ['sheet.png 39,39', '1r.png 39,39', '1v.png 39,39']);
});

test('line crops the editor sends replace the pieces', () => {
	const p = project();
	p.lineBoxes = { 'R1/1r.png': Object.assign({ sendCrops: true, crops: [{ col: 1, n: 1, url: 'c' }] }, page) };
	assert.deepEqual(T3ED.stripTargets(p, build(p)), []);
	p.lineBoxes['R1/1r.png'].sendCrops = false;
	assert.equal(T3ED.stripTargets(p, build(p))[0].boxes.columns.length, 2);
});

test('the sign list goes to Transcribe, Reread and the blind reading, and to no other phase', () => {
	const p = project(), has = x => JSON.stringify(x.parts).includes('write ꝰ here');
	assert.equal(T3ED.signNote(p), '');
	T3ED.setSignList(p, '  - us: write ꝰ here  \r\n');
	assert.equal(p.signList.text, '- us: write ꝰ here');
	assert.deepEqual(['transcribe', 'reread', 'layout'].map(s => has(build(p, s))), [true, true, false]);
	assert.ok(has(T3ED.buildIndependentPrompt(p, SKILL, T3ED.pages(p, 'reread')[0])));
	T3ED.setSignList(p, ' ');
	assert.equal('signList' in p, false);
});

test('a proposed list gives each sign with examples, and what the pages write in two ways', () => {
	const w = '<div><pb n="1r"/><ab><lb n="1"/>corpꝰ fuiſſe ul\' ho<lb n="2" break="no"/>mīs</ab><note>ꝝ</note><pb n="1v"/><ab><lb n="1"/>corp\u1dd2 fuisse ⁊ sunt</ab></div>';
	const r = T3ED.proposeSignList(w), by = Object.fromEntries(r.signs.map(s => [s.sign, s]));
	assert.deepEqual([by['ꝰ'].count, by['ꝰ'].examples, by['ꝰ'].pages], [1, ['corpꝰ'], ['1r']]);
	assert.deepEqual(by['\u0304'].examples, ['homīs'], 'a word is read across a line break');
	assert.equal(by['ꝝ'], undefined, 'a note is not the scribe');
	assert.ok(!by.s && !by['.']);
	assert.match(r.text, /^- a raised 9 \(us\): write ꝰ, as in corpꝰ\.$/m);
	assert.deepEqual(r.choices.map(c => c.signs[0]), ['ſ', 'ꝰ']);
	assert.match(r.choices[0].text, /1 of 2 pages and never on 1v/);
	assert.match(T3ED.proposeSignList('<ab>occl\' eiꝰ occlꝰ</ab>').choices[0].text, /occl' and occlꝰ/);
	assert.equal(T3ED.proposeSignList('<ab>בְּרֵאשִׁית</ab>').signs.length, 0, 'vowel points are the text');
});

const magick = ['magick', 'convert'].find(t => { const r = spawnSync(t, ['-version'], { encoding: 'utf8' }); return !r.error && /ImageMagick/.test(r.stdout); });
test('the CLI sets the list, and its task holds the numbered columns', { skip: !magick && 'ImageMagick is not installed' }, () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3strips-')), d = path.join(base, 'p');
	const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });
	try {
		// two columns of five dark lines
		const W = 800, H = 500, g = Buffer.alloc(W * H, 240);
		for (const x0 of [60, 440]) for (let i = 0; i < 5; i++) for (let y = 60 + i * 80; y < 90 + i * 80; y++) for (let x = x0; x < x0 + 300; x++) if ((x + y) % 3) g[y * W + x] = 20;
		fs.writeFileSync(path.join(base, '1r.pgm'), Buffer.concat([Buffer.from(`P5\n${W} ${H}\n255\n`), g]));
		// image servers write a comment into their files (the Vatican's does), which once left the page uncut
		execFileSync(magick, [path.join(base, '1r.pgm'), '-set', 'comment', 'Generated by IIPImage', path.join(base, '1r.png')]);
		const p = project('data:image/png;base64,' + fs.readFileSync(path.join(base, '1r.png')).toString('base64'));
		p.lineBoxes = { 'R1/1r.png': Object.assign({ width: W, height: H }, { columns: T3ED.findBoxes(new Uint8Array(g), W, H, 2).columns }) };
		T3ED.STAGES.forEach(s => { if (T3ED.STAGES.indexOf(s) < T3ED.STAGES.indexOf('transcribe')) p.phases[s].status = 'skipped'; });
		p.phases.transcribe.status = 'active'; p.current = 'transcribe';
		fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify(p));
		fs.writeFileSync(path.join(base, 's.md'), '- us: write ꝰ here\n');
		assert.match(cli('signs', d, '--file', path.join(base, 's.md')), /Sign list set: 1 signs/);
		assert.match(cli('signs', d), /write ꝰ here/);
		cli('prepare', d, 'transcribe');
		const all = fs.readdirSync(path.join(d, 'tasks'), { recursive: true }).map(String), md = fs.readFileSync(path.join(d, 'tasks', all.find(f => /prompt\.md$/.test(f))), 'utf8');
		assert.match(md, /column 1 of 2, lines 1 to 5/); assert.match(md, /column 2 of 2, lines 1 to 5/); assert.match(md, /write ꝰ here/);
		const img = all.filter(f => /images\/.+\.\w+$/.test(f));
		assert.equal(img.length, 3, 'the page and two columns: ' + img);
		assert.match(cli('signs', d, '--remove'), /removed/);
	} finally { fs.rmSync(base, { recursive: true, force: true }); }
});
