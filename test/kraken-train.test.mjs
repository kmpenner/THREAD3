/* Teaching Kraken a hand: pages from IIIF, the main column, corrected lines, what is taught, and the commands with stand-ins. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
globalThis.window = globalThis; globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const ROOT = path.resolve(import.meta.dirname, '..');
const line = (x0, x1, y, fall = 0) => ({ b: [[x0, y], [x1, y + fall]], p: [[x0, y - 25], [x1, y - 25 + fall], [x1, y + 10 + fall], [x0, y + 10]] });

test('pages are chosen by the labels of the manifest', () => {
	const c = ['cover', '1r', '1v', '2r', '94', '95', '95.[02.uv]', '96', '97'].map(label => ({ label })), at = s => T3ED.pickCanvases(c, s).map(x => x.label);
	assert.deepEqual(at('95-97'), ['95', '96', '97'], 'not the second image of a page'); assert.deepEqual(at('1r-2r, 94,94'), ['1r', '1v', '2r', '94']); assert.deepEqual(at('95.[02.uv]'), ['95.[02.uv]']);
	assert.throws(() => at('98'), /no page labelled "98"/); assert.throws(() => at('97-95'), /backwards/); assert.throws(() => at('2r-1r'), /backwards/);
});
test('the main column is found among notes, with broken, missed and run-on lines mended, in either direction', () => {
	const at = i => 200 + 40 * i, L = [];
	for (let i = 0; i < 16; i++) {
		if (i === 5) L.push(line(300, 480, at(i)), line(490, 700, at(i) + 3)); // in two pieces
		else if (i === 8) continue;                                             // missed
		else if (i === 11) L.push(line(300, 930, at(i)));                       // run on into a note
		else if (i === 15) L.push(line(300, 380, at(i)));                       // the short last line
		else L.push(line(300, 700, at(i), 4));
	}
	for (let i = 0; i < 25; i++) L.push(line(40, 240, 190 + 25 * i), line(760, 950, 195 + 25 * i));
	const r = T3ED.columnRows(L, 1000, 1000), y = r.map(l => l.b[0][1]);
	assert.equal(r.length, 16); y.forEach((v, i) => assert.ok(Math.abs(v - at(i)) < 6, `row ${i} at ${v}`));
	assert.ok(r.every(l => l.b[0][0] >= 275 && l.b.at(-1)[0] <= 751), 'the notes are cut off'); assert.ok(r[5].b.at(-1)[0] - r[5].b[0][0] > 390);
	const m = T3ED.columnRows(L.map(l => ({ b: l.b.map(q => [1000 - q[0], q[1]]), p: l.p })), 1000, 1000, { rtl: true });
	assert.equal(m.length, 16); assert.ok(m.every(l => l.b[0][0] < l.b.at(-1)[0]));
	assert.equal(T3ED.columnRows(L.slice(0, 4), 1000, 1000), null);
});
test('the main text is the run of rows the model reads surely; a short last line stays', () => {
	const row = (n, sure, x1 = 700) => ({ b: [[300, 1], [x1, 1]], chars: Array.from({ length: n }, () => ['α', sure]) });
	const rows = [row(14, .3), row(20, .35), ...Array.from({ length: 10 }, () => row(28, .95)), row(6, .9, 380), row(18, .3), row(15, .35)];
	assert.deepEqual(T3ED.mainBlock(rows), [2, 12]); assert.deepEqual(T3ED.mainBlock([]), [0, -1]); assert.deepEqual(T3ED.mainBlock([row(0, 0)]), [0, 0]);
	rows[6] = row(3, .2); assert.deepEqual(T3ED.mainBlock(rows), [2, 12], 'one bad row does not break it');
});

test('a text area drawn by the editor is where the lines are looked for', () => {
	const L = []; for (let i = 0; i < 4; i++) L.push(line(300, 700, 300 + 40 * i, 4)); L.push(line(300, 390, 460), line(720, 930, 330), line(300, 700, 240), line(60, 280, 345));
	const area = [290, 260, 710, 480], r = T3ED.columnRows(L, 1000, 1000, { area }); assert.deepEqual(r.map(l => l.b[0][1]), [300, 340, 380, 420, 460], 'a few lines are enough, and nothing outside');
	assert.deepEqual(T3ED.columnRows([line(300, 700, 300), line(300, 1000, 350)], 1000, 1000, { area }).map(l => l.b.at(-1)[0]), [700, 710]); assert.deepEqual(T3ED.columnRows([], 1000, 1000, { area }), []);
	const m = T3ED.columnRows(L.map(l => ({ b: l.b.map(q => [1000 - q[0], q[1]]) })), 1000, 1000, { rtl: true, area: [290, 260, 710, 480] }); assert.equal(m.length, 5);
	const two = [{ box: [50, 260, 270, 480], lines: [], drawn: true }, { box: area, lines: [], drawn: true }, { box: [0, 0, 9, 9], lines: [] }], b = T3ED.boxRows({ width: 500, height: 500, columns: two.map(c => ({ ...c, box: c.box.map(v => v / 2) })) }, 1000, 1000, { lines: L });
	assert.equal(b.areas, 2); assert.deepEqual(b.columns.map(c => c.length), [1, 5], 'a smaller copy of the image will do, and a column only proposed is left');
	assert.deepEqual(T3ED.boxRows({ width: 1000, height: 1000, columns: two }, 1000, 1000, { lines: L, rtl: true }).columns.map(c => c.length), [5, 1]);
	assert.equal(T3ED.boxRows({ width: 1000, height: 1000, columns: two, asked: true }, 1000, 1000, { lines: L }), null); assert.equal(T3ED.boxRows({ width: 9, height: 9, columns: [] }, 9, 9), null); assert.equal(T3ED.boxRows(undefined, 9, 9), null);
});
test('lines set in Line boxes are used as they were set, with the baseline under the letters', () => {
	const strip = (y, fall = 0) => [300, y - 20, 700, y + 20 + fall, { mid: [[300, y], [700, y + fall]], half: 20 }], rec = { width: 1000, height: 1000, columns: [{ box: [300, 80, 700, 300], lines: [strip(200), strip(100, 10), [300, 230, 700, 270]] }] };
	const r = T3ED.boxRows(rec, 1000, 1000, { lines: [line(300, 700, 108, 10), line(300, 700, 208), line(300, 700, 258)] });
	assert.deepEqual(r.columns[0].map(l => l.b), [[[300, 108], [700, 118]], [[300, 208], [700, 208]], [[300, 258], [700, 258]]]); assert.deepEqual(r.columns[0][0].p, [[300, 80], [700, 90], [700, 130], [300, 120]]); assert.equal(r.lines, 3);
	assert.equal(T3ED.boxRows(rec, 1000, 1000).columns[0][1].b[0][1], 206, 'with nothing to go by, a usual place');
	const g = { width: 1000, height: 1000, lines: [[108, 118], [208, 208], [258, 258]].map((y, i) => ({ id: 'l' + i, text: 't' + i, raw: 't', box: [300, y[0] - 9, 700, y[1] + 2], points: '0,0 1,1', baseline: `300,${y[0]} 700,${y[1]}` })) }, was = JSON.stringify(g), at = T3ED.placeByBoxes(g, rec);
	assert.deepEqual(at.lines.map(l => l.baseline), ['300,108 700,118', '300,208 700,208', '300,258 700,258']); assert.equal(at.lines[0].points, '300,80 700,90 700,130 300,120'); assert.equal(at.lines[2].text, 't2'); assert.equal(JSON.stringify(g), was);
	assert.equal(T3ED.placeByBoxes({ ...g, lines: g.lines.slice(1) }, rec), null, 'not when the numbers differ');
	assert.equal(T3ED.placeByBoxes({ ...g, lines: g.lines.map((l, i) => i ? l : { ...l, box: [300, 600, 700, 640], baseline: '300,620 700,620' }) }, rec), null, 'nor when a line has no box'); assert.equal(T3ED.placeByBoxes(g, { ...rec, asked: true }), null); assert.equal(T3ED.placeByBoxes(g), null);
});

const pg = (image, texts) => ({ image, w: 1000, h: 1000, columns: [texts.map((t, i) => ({ ...line(100, 900, 100 + 50 * i), chars: [...t].map((c, k) => [c, c === 'x' ? .3 : .95, 100 + 20 * k, 118 + 20 * k]) }))] });
const project = (...pages) => { const p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Greek' }); T3ED.importTEI(p, T3ED.krakenPAGE(pages), { file: 'Kraken' }); return p; };
const W = p => p.phases.transcribe.approved.WORK, LAY = p => (p.phases.layout.approved || {}).WORK || '';
test('new pages go after those that are there, numbered on, and the first are not touched', () => {
	const a = project(pg('1.png', ['αβγ δε', 'ζη']), pg('2.png', ['θι'])), b = project(pg('3.png', ['κλ x', 'μν'])), w = T3ED.addPages(W(a), W(b)), l = T3ED.addPages(LAY(a), LAY(b));
	assert.equal(T3ED.checkXML(w), null); assert.equal(T3ED.checkXML(l), null);
	const g = T3ED.pageLines(w, l);
	assert.deepEqual(g.map(x => [x.image, x.lines.map(y => y.text)]), [['1.png', ['αβγ δε', 'ζη']], ['2.png', ['θι']], ['3.png', ['κλ x', 'μν']]]);
	assert.deepEqual([...w.matchAll(/<pb\b[^>]*\bn="(\d+)"/g)].map(m => m[1]), ['1', '2', '3']);
	assert.equal((w.match(/<div\b/g) || []).length, 1, 'one edition division');
	const ids = [...l.matchAll(/xml:id="([^"]+)"/g)].map(m => m[1]); assert.equal(new Set(ids).size, ids.length);
	assert.ok([...w.matchAll(/facs="#([^"]+)"/g)].every(m => ids.includes(m[1])), 'every place is there');
	assert.ok(w.includes(W(a).slice(W(a).indexOf('<pb'), W(a).lastIndexOf('</body>')).trim().slice(0, 200)));
});
test('corrections go into the text, and the doubt about a line that was looked at is settled', () => {
	const p = project(pg('1.png', ['αβ x', 'γδ x', 'εζ x', 'ηθ'])), w = W(p), L = T3ED.pageLines(w, LAY(p))[0].lines;
	assert.equal((w.match(/cert="low"/g) || []).length >= 3, true);
	const send = L.map(l => ({ id: l.id, read: l.text, corrected: l.text, unsure: false }));
	send[0].corrected = 'α\u0301β & y'; send[2].unsure = true;
	const r = T3ED.takeLines(w, send), t = T3ED.pageLines(r.xml, LAY(p))[0];
	assert.equal(T3ED.checkXML(r.xml), null); assert.deepEqual(r.changes.map(c => c.text), ['άβ & y']); assert.deepEqual(r.held, []);
	assert.doesNotMatch(t.lines[1].raw, /cert="low"/); assert.match(t.lines[2].raw, /cert="low"/, 'an unsure line keeps its doubt');
	for (const m of r.xml.matchAll(/<certainty\b[^>]*target="#([^"]+)"/g)) assert.ok(t.lines[2].raw.includes(m[1]), 'no doubt is left pointing at a word that is gone');
	assert.deepEqual(T3ED.trainingLines(t, { skip: [L[2].id] }).lines.map(l => l.text), ['άβ & y', 'γδ x', 'ηθ']);
	const old = T3ED.takeLines(r.xml, send); assert.equal(old.held.length + old.changes.length, 0, 'taken twice, nothing happens');
	const empty = T3ED.takeLines(w, [{ id: L[3].id, read: 'ηθ', corrected: '' }]); assert.equal(empty.changes.length, 1); assert.equal(T3ED.trainingLines(T3ED.pageLines(empty.xml, LAY(p))[0]).lines.length, 3, 'an emptied line is not taught');
	assert.match(T3ED.takeLines(w, [{ id: L[0].id, read: 'something else', corrected: 'q' }]).held[0].why, /changed since/);
	assert.match(T3ED.takeLines(w, [{ id: 'page-9-line-1', read: 'a', corrected: 'b' }]).held[0].why, /not in the text/);
	const marked = w.replace(/(<lb\b[^>]*>)/, '$1<hi rend="red">α</hi>'), m = T3ED.pageLines(marked, LAY(p))[0].lines[0];
	assert.match(T3ED.takeLines(marked, [{ id: m.id, read: m.text, corrected: 'q' }]).held[0].why, /markup/);
});
test('only what is visible on the page is taught', () => {
	const z = n => `<zone xml:id="page-1-line-${n}" ulx="0" uly="${n * 10}" lrx="9" lry="${n * 10 + 9}"/>`, w = '<div type="edition"><pb n="1" facs="#page-1"/><ab><note place="margin"><lb n="1" facs="#page-1-line-1"/>a note<lb n="2" facs="#page-1-line-2"/>in another hand</note><lb n="3" facs="#page-1-line-3"/>text</ab></div>';
	assert.deepEqual(T3ED.pageLines(w, `<facsimile><surface xml:id="page-1" ulx="0" uly="0" lrx="9" lry="99"><graphic url="1.png"/>${z(1)}${z(2)}${z(3)}</surface></facsimile>`)[0].lines.map(l => l.text), ['text'], 'notes are not taught');
	const l = raw => ({ id: 'i' + raw.length, raw, box: [0, 0, 9, 9], baseline: '0,8 9,8' }), t = (...raw) => T3ED.trainingLines({ lines: raw.map(l) });
	assert.deepEqual(t('<w>α</w> <choice><abbr>κ̅ς̅</abbr><expan>κύριος</expan></choice>', '<choice><sic>τω</sic><corr>τῷ</corr></choice><note>see <hi>x</hi></note>', 'a &amp; <w cert="low">b</w>').lines.map(x => x.text), ['α κ̅ς̅', 'τω', 'a & b']);
	assert.deepEqual(t('a<gap/>', '<unclear>b</unclear>', '<supplied>c</supplied>', '<add>d</add>', '').left.map(x => x.why), ['lost letters', 'doubtful letters', 'supplied letters', 'a correction in the manuscript', 'no text']);
	assert.equal(t('abc').lines[0].points, '0,0 9,0 9,9 0,9');
});
test('letters and accents are counted apart', () => {
	assert.deepEqual(T3ED.readingErrors('λογος', 'λόγος'), { letters: 5, wrong: 0, marks: 1, marksWrong: 1 });
	assert.deepEqual(T3ED.readingErrors('ὁ λὸγοσ', 'ὁ λόγος'), { letters: 6, wrong: 1, marks: 2, marksWrong: 1 });
	assert.deepEqual(T3ED.readingErrors('', 'αβ'), { letters: 2, wrong: 2, marks: 0, marksWrong: 0 }); assert.equal(T3ED.readingErrors('αxβ', 'αβ').wrong, 1);
	assert.deepEqual(T3ED.readingErrors('xβ', 'άβό'), { letters: 3, wrong: 2, marks: 2, marksWrong: 2 }); assert.deepEqual(T3ED.readingErrors('β', 'άβ'), { letters: 2, wrong: 1, marks: 1, marksWrong: 1 });
});
test('the lines held back are never taught', () => {
	const p = (image, n) => ({ image, lines: Array.from({ length: n }, (_, i) => ({ id: image + i })) }), key = x => x.line.id;
	for (const h of [T3ED.holdOut([p('a', 30)]), T3ED.holdOut([p('a', 30), p('b', 30), p('c', 30)]), T3ED.holdOut([p('a', 30), p('b', 30)], ['a'])]) {
		const all = [...h.train, ...h.dev, ...h.test].map(key); assert.equal(new Set(all).size, all.length); assert.ok(h.dev.length > 1 && h.test.length > 3);
	}
	assert.equal(T3ED.holdOut([p('a', 30), p('b', 30), p('c', 30)]).how, 'c'); assert.throws(() => T3ED.holdOut([p('a', 9)], ['z']), /not among the corrected pages: z/);
});

// a python that answers as kraken_read.py and kraken_train.py do: a trained model reads y where the first one reads x
const FAKE = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),a=process.argv.slice(2);if(a[0]==='-c')process.exit(0);
if(/kraken_train/.test(a[0])){const d=a[1],j=JSON.parse(fs.readFileSync(path.join(d,'job.json')));fs.cpSync(d,process.env.FAKE_KEEP,{recursive:true});
if(j.epochs===13){console.error('Training failed: CUDA out of memory');process.exit(1)}
fs.writeFileSync(path.join(d,'best.safetensors'),j.epochs===7?'x':'better');fs.writeFileSync(path.join(d,'result.json'),JSON.stringify({version:'7.3',device:'cpu',seconds:5,unicode:'NFC',stopped:''}));process.exit(0)}
const [,what,img,out]=a,o=k=>a[a.indexOf(k)+1];
const L=[];for(let i=0;i<24;i++)L.push({b:[[300,150+30*i],[700,150+30*i]],p:[[300,130+30*i],[700,130+30*i],[700,158+30*i],[300,158+30*i]]});for(let i=0;i<30;i++)L.push({b:[[50,140+24*i],[240,140+24*i]],p:[[50,130+24*i],[240,130+24*i],[240,145+24*i]]});
if(what==='segment'){fs.writeFileSync(out,JSON.stringify({version:'7.3',size:[1000,1000],lines:L}));process.exit(0)}
const good=fs.readFileSync(o('--model'),'utf8')==='better',w=JSON.parse(fs.readFileSync(o('--lines')));
fs.writeFileSync(out,JSON.stringify({version:'7.3',lines:w.map(l=>{const n=Math.round((l.b[0][1]-150)/30),note=n<2;return{id:l.id,chars:[...(note?'qq':(process.env.FAKE_WORD||'line')+' '+String.fromCharCode(97+n)+' of te'+(good?'y':'x')+'t')].map((c,i)=>[c,note?.2:.9,l.b[0][0]+i*20,l.b[0][0]+i*20+18])}})}));
`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// a page as a language model gives it: no places on the image, two columns, a note with its own line, a sign and a rubric
const modelText = (n, word = 'text') => `<pb n="${n}"/><note place="top"><lb n="1"/>a note</note><ab><cb n="1"/>\n` + Array.from({ length: 12 }, (_, i) => `<lb n="${i + 1}"/>${i === 2 ? '<hi rend="red">line</hi>' : 'line'} ${'abcdefghijkl'[i]} of ${word}${i === 4 ? '<g type="dash"/>' : ''}`).join('\n') + `\n<cb n="2"/>\n` + Array.from({ length: 12 }, (_, i) => `<lb n="${i + 1}"/>line ${'mnopqrstuvwx'[i]} of ${word}`).join('\n') + '</ab>';
const twoColumns = (a = 12, b = 12) => ({ width: 1000, height: 1000, columns: [[100, 450, a], [550, 900, b]].map(([x0, x1, n]) => ({ box: [x0, 100, x1, 900], lines: Array.from({ length: n }, (_, i) => [x0, 100 + 40 * i, x1, 130 + 40 * i]) })) });
const untold = () => { const p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Latin' }); T3ED.addMaterial(p, { kind: 'images', label: 'I', images: ['7', '8'].map(n => ({ name: `p${n}.jpg`, url: 'data:image/png;base64,AA==' })) }); return p; };

test('a page with no places of its own takes them from Line boxes, column by column, or says why not', () => {
	const p = untold(), w = `<div type="edition">${modelText(7)}</div>`, why = () => { const r = T3ED.tiePages(p, w, ''); assert.equal(r.pages.length, 0); assert.equal(r.untied[0].image, 'p7.jpg'); return r.untied[0].why; };
	assert.match(why(), /not marked in Line boxes/);
	p.lineBoxes = { 'R1/p7.jpg': { ...twoColumns(), asked: true } }; assert.match(why(), /nobody has looked at them/);
	p.lineBoxes['R1/p7.jpg'] = twoColumns(13, 11); assert.match(why(), /12 \+ 12 lines and Line boxes 13 \+ 11/, 'the same total is not enough');
	p.lineBoxes['R1/p7.jpg'] = twoColumns(); const r = T3ED.tiePages(p, w, ''), g = r.pages[0];
	assert.deepEqual([r.untied.length, g.image, g.lines.length], [0, 'p7.jpg', 24]); assert.equal(g.lines[0].text, 'line a of text'); assert.deepEqual(g.lines[12].box, [550, 100, 900, 130]); assert.equal(g.lines[12].text, 'line m of text');
	assert.ok(g.lines.every(l => l.baseline && l.points)); assert.equal(T3ED.untie(r.work), w, 'nothing of this stays in the text');
	const two = T3ED.tiePages(p, w.replace('</div>', modelText(7) + '</div>'), ''); assert.equal(two.pages.length, 0); assert.match(two.untied[0].why, /two pages of the text/);
	assert.match(T3ED.tiePages(p, w.replace('pb n="7"', 'pb n="40"'), '').untied[0].why, /no page image/);
});
test('Kraken is given whole numbers: it passes over a line with decimals and says nothing', () => {
	const s = { image: 'i.png', id: 'i', width: 100, height: 100, lines: [{ id: 'a', text: 'x', box: [1.4, 2.6, 90.5, 20.2], points: '1.4,2.6 90.5,2.6 90.5,20.2', baseline: '1.4,15.7 90.5,16.2' }, { id: 'b', text: 'y', box: [1.4, 30.6, 90.5, 50.2] }] }, x = T3ED.pageXMLOf(s, 'd');
	assert.doesNotMatch(x, /points="[^"]*\./); assert.match(x, /<Baseline points="1,16 91,16"/); assert.equal((x.match(/<Coords/g) || []).length, 3);
});
test('a correction in a line with markup keeps the markup, or is held', () => {
	const p = untold(); p.lineBoxes = { 'R1/p7.jpg': twoColumns() };
	const r = T3ED.tiePages(p, `<div>${modelText(7)}</div>`, ''), L = r.pages[0].lines, t = T3ED.takeLines(r.work, [{ id: L[2].id, read: L[2].text, corrected: 'line c of teyt' }, { id: L[4].id, read: L[4].text, corrected: 'lime e of text' }]);
	assert.deepEqual(t.held, []); const x = T3ED.untie(t.xml); assert.match(x, /<hi rend="red">line<\/hi> c of teyt/); assert.match(x, /lime e of text<g type="dash"\/>/); assert.match(x, /<note place="top"><lb n="1"\/>a note<\/note>/);
	assert.deepEqual(T3ED.trainingLines(r.pages[0]).left.map(l => l.line), [5], 'a sign that is only named is not taught');
});
test('a page read by a language model: refused, corrected, taught, and Kraken reads the next', { skip: process.platform === 'win32' && 'needs a script that runs by its first line' }, async () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3any-')), d = path.join(base, 'p'), py = path.join(base, 'python'), keep = path.join(base, 'keep'), first = path.join(base, 'first.safetensors'), file = path.join(d, 'project.json'), env = { ...process.env, XDG_DATA_HOME: base, THREAD3_KRAKEN: '', THREAD3_KRAKEN_MODELS: '', FAKE_KEEP: keep };
	const cli = async (...a) => { try { const r = await promisify(execFile)('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { env, timeout: 60000 }); return { ok: true, out: r.stdout + r.stderr }; } catch (e) { return { ok: false, out: (e.stdout || '') + (e.stderr || '') }; } };
	const fine = async (...a) => { const r = await cli(...a); assert.ok(r.ok, r.out); return r.out; }, P = () => JSON.parse(fs.readFileSync(file, 'utf8')), put = f => { const p = P(); f(p); fs.writeFileSync(file, JSON.stringify(p)); }, W2 = () => { const t = P().phases.transcribe; return (t.status === 'approved' ? t.approved : t.cycles.at(-1).curated).WORK; };
	try {
		fs.writeFileSync(py, FAKE, { mode: 0o755 }); fs.writeFileSync(first, 'x'); await fine('new', d, '--witness', 'W', '--section', 'S');
		put(p => { p.item.language = 'Latin'; T3ED.addMaterial(p, { kind: 'images', label: 'I', images: ['7', '8'].map(n => ({ name: `p${n}.jpg`, url: 'data:image/png;base64,' + PNG.toString('base64') })) });
			Object.assign(p.phases.transcribe, { status: 'approved', approved: { STATUS: 'done', WORK: `<div type="edition">${modelText(7)}</div>` } }); p.lineBoxes = { 'R1/p7.jpg': twoColumns(12, 11) }; });
		assert.match((await cli('kraken-sheet', d)).out, /Page 7: the text has 12 \+ 12 lines and Line boxes 12 \+ 11/); put(p => { p.lineBoxes['R1/p7.jpg'] = twoColumns(); });
		assert.match(await fine('kraken-sheet', d), /24 lines of p7\.jpg/); const data = JSON.parse(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(d, 'correct-p7.html'), 'utf8'))[1]);
		assert.equal(data.lines.length, 24); const back = path.join(base, 'c.json'), train = ['kraken-train', d, '--python', py, '--from', first, '--name', 'one'];
		assert.match((await cli(...train)).out, /no page has been corrected yet/);
		const send = o => fs.writeFileSync(back, JSON.stringify({ thread3: 'corrected lines', project: data.project, page: data.page, boxes: data.boxes, lines: data.lines.map((l, i) => ({ id: l.id, read: l.read, corrected: l.read.replace('text', 'teyt'), unsure: i === 6 })), ...o }));
		send({ matched: false }); assert.match((await cli('kraken-sheet', d, '--take', back)).out, /do not say that every line stands under its own image/); assert.doesNotMatch(W2(), /teyt/); send({ matched: true });
		assert.match(await fine('kraken-sheet', d, '--take', back), /24 of 24 lines changed/); assert.doesNotMatch(W2(), /tied-|facs=/); assert.equal((W2().match(/of teyt/g) || []).length, 24); assert.match(W2(), /<hi rend="red">line<\/hi> c of teyt/);
		await fine('approve', d, 'transcribe'); const was = P();
		put(p => { p.phases.transcribe.approved.WORK = p.phases.transcribe.approved.WORK.replace('line x of teyt', 'line z of teyt'); }); assert.match(await fine(...train, '--dry-run'), /1 with a change made since the page was corrected/); fs.writeFileSync(file, JSON.stringify(was));
		put(p => { p.lineBoxes['R1/p7.jpg'].columns.forEach(c => c.lines.forEach(l => { l[1] += 40; l[3] += 40; })); }); assert.match((await cli(...train)).out, /p7\.jpg was corrected, but it is not used: its line boxes have changed/); fs.writeFileSync(file, JSON.stringify(was));
		assert.match(await fine(...train), /Kept as one/); assert.match(fs.readFileSync(path.join(keep, 'train-0.xml'), 'utf8'), /<Unicode>line \w of teyt/);
		assert.match(await fine('kraken', d, '--add', '--one-column', '--no-check', '--python', py, '--model', 'one'), /R1\/p8\.jpg/);
		const p = P(), all = T3ED.tiePages(p, W2(), LAY(p)); assert.deepEqual(all.pages.map(g => [g.image, !!g.tied]), [['p7.jpg', true], ['p8.jpg', false]]); assert.match(W2(), /<pb n="8"/); assert.deepEqual(all.pages.map(g => g.lines.filter(l => /of teyt/.test(l.text)).length), [24, 22]);
		assert.match((await cli('kraken', d, '--add', '--python', py, '--model', 'one')).out, /every page image here has been read/);
	} finally { fs.rmSync(base, { recursive: true, force: true }); }
});
test('the loop: fetch, read, correct, train, and read the next page with the new model', { skip: process.platform === 'win32' && 'needs a script that runs by its first line' }, async () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3tr-')), d = path.join(base, 'p'), py = path.join(base, 'python'), keep = path.join(base, 'keep'), asked = [];
	const srv = http.createServer((q, r) => {
		asked.push([q.url, q.headers['user-agent']]);
		const at = `http://127.0.0.1:${srv.address().port}`;
		if (q.url === '/manifest') { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ '@context': 'http://iiif.io/api/presentation/2/context.json', '@type': 'sc:Manifest', label: 'Codex', attribution: 'The Library', sequences: [{ canvases: ['95', '96', '97', '98'].map(n => ({ '@id': `${at}/c/${n}`, label: n, images: [{ resource: { '@id': `${at}/${n}/full/full/0/default.jpg`, service: { '@id': `${at}/${n}`, '@context': 'http://iiif.io/api/image/2/context.json' } } }] })) }] })); return; }
		if (q.url.startsWith('/98')) { r.statusCode = 403; r.end(); return; }
		if (/^\/\d+\/full\/full\//.test(q.url)) { r.statusCode = 400; r.end(); return; }
		r.setHeader('content-type', 'image/png'); r.end(PNG);
	});
	await new Promise(k => srv.listen(0, '127.0.0.1', k));
	const M = `http://127.0.0.1:${srv.address().port}/manifest`, env = { ...process.env, XDG_DATA_HOME: base, THREAD3_KRAKEN: '', THREAD3_KRAKEN_MODELS: '', FAKE_KEEP: keep };
	const cli = async (...a) => { try { const r = await promisify(execFile)('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { env, timeout: 60000 }); return { ok: true, out: r.stdout + r.stderr }; } catch (e) { return { ok: false, code: e.code, out: (e.stdout || '') + (e.stderr || '') }; } };
	const fine = async (...a) => { const r = await cli(...a); assert.ok(r.ok, r.out); return r.out; }, P = () => JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8'));
	const text = () => { const p = P(), t = p.phases.transcribe; return T3ED.pageLines((t.status === 'approved' ? t.approved : t.cycles.at(-1).curated).WORK, LAY(p)); };
	try {
		fs.writeFileSync(py, FAKE, { mode: 0o755 }); fs.writeFileSync(path.join(base, 'first.safetensors'), 'x');
		await fine('new', d, '--witness', 'W', '--section', 'S');
		assert.match(await fine('iiif-pages', d, '--manifest', M, '--list'), /Codex: 4 images\n95, 96, 97, 98/); assert.equal(P().materials.length, 0);
		assert.match(await fine('iiif-pages', d, '--manifest', M, '--pages', '95'), /Added R1: 1 page image \(95\.jpg\)/);
		assert.deepEqual(asked.filter(a => /default/.test(a[0])).map(a => a[0]), ['/95/full/full/0/default.jpg', '/95/full/max/0/default.jpg'], 'the largest first'); assert.ok(asked.every(a => a[1] === 'THREAD3'));
		assert.match(P().materials[0].provenance, /The Library[\s\S]*\/c\/95/);
		assert.match((await cli('iiif-pages', d, '--manifest', M, '--pages', '95')).out, /already in R1/);
		const no = asked.length, refused = await cli('iiif-pages', d, '--manifest', M, '--pages', '98'); assert.match(refused.out, /refused the image \(403\)\. Nothing was added/); assert.equal(asked.length - no, 2, 'a refusal is not asked again'); assert.equal(P().materials.length, 1);

		const read = ['kraken', d, '--language', 'Latin', '--python', py, '--no-check', '--one-column', '--model'], first = path.join(base, 'first.safetensors');
		assert.match(await fine(...read, first), /22 lines of main text; 2 rows above and 0 rows below kept apart/);
		assert.equal(text()[0].lines.filter(l => /of text/.test(l.text)).length, 22);
		const train = ['kraken-train', d, '--python', py, '--from', first, '--name'];
		assert.match((await cli(...train, 'one')).out, /no page has been corrected yet/, 'an unread page is not taught');
		assert.match((await cli('kraken', d, '--add', '--python', py, '--model', first)).out, /every page image here has been read/);

		await fine('kraken-sheet', d);
		const html = fs.readFileSync(path.join(d, 'correct-95.html'), 'utf8'), data = JSON.parse(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(html)[1]);
		assert.equal((html.match(/<canvas/g) || []).length, data.lines.length); assert.doesNotMatch(html, /<(?:script|link)[^>]+(?:src|href)=/); assert.match(html, /src="data:image\/png/);
		const back = path.join(base, 'c.json'), send = o => fs.writeFileSync(back, JSON.stringify({ thread3: 'corrected lines', project: data.project, page: data.page, lines: data.lines.map((l, i) => ({ id: l.id, read: l.read, corrected: l.read.replace('text', 'teyt'), unsure: i === 6 })), ...o }));
		send({ project: 'other' }); assert.match((await cli('kraken-sheet', d, '--take', back)).out, /another project/);
		send({}); assert.match(await fine('kraken-sheet', d, '--take', back), /95\.jpg corrected[\s\S]*22 of 22 lines changed|95\.jpg corrected[\s\S]*lines changed\. 1 line marked unsure/);
		assert.equal(text()[0].lines.filter(l => /of teyt/.test(l.text)).length, 22); assert.notEqual(P().phases.transcribe.status, 'approved', 'the editor approves');

		assert.match((await cli(...train, 'one', '--epochs', '13')).out, /CUDA out of memory/); assert.ok(!fs.existsSync(path.join(base, 'kraken-models', 'one')));
		const same = await cli(...train, 'one', '--epochs', '7'); assert.equal(same.code, 2); assert.match(same.out, /no better, so it was not kept/); assert.ok(!fs.existsSync(path.join(base, 'kraken-models', 'one')));
		const said = await fine(...train, 'one'); assert.match(said, /1 with the unsure mark[\s\S]*Kept as one/); assert.match(said, /one: 0 of \d+ letters wrong/);
		const taught = ['train-0.xml', 'dev-0.xml'].map(f => fs.readFileSync(path.join(keep, f), 'utf8')).join(''), rec = JSON.parse(fs.readFileSync(path.join(base, 'kraken-models/one/thread3.json'), 'utf8'));
		assert.equal((taught.match(/<TextLine/g) || []).length, rec.lines.train + rec.lines.dev); assert.match(taught, /imageFilename="img-0\.png"/); assert.match(taught, /<Unicode>line \w of teyt/); assert.ok(rec.lines.test > 1); assert.equal(rec.after.wrong, 0); assert.ok(rec.before.wrong > 0);
		assert.match((await cli(...train, 'one')).out, /already a model one/); assert.match((await cli(...train, '../x')).out, /give --name/); assert.match((await cli(...train, 'two', '--on', '-oProxy')).out, /--on takes/);

		await fine('approve', d, 'transcribe'); const before = text()[0];
		env.FAKE_WORD = 'verse';
		await fine('iiif-pages', d, '--manifest', M, '--pages', '96');
		await fine('kraken', d, '--add', '--one-column', '--no-check', '--python', py, '--model', 'one');
		assert.deepEqual(text().map(g => g.image), ['95.jpg', '96.jpg']); assert.deepEqual(text()[0].lines.map(l => l.text), before.lines.map(l => l.text), 'the corrected page is as it was');
		assert.equal(text()[1].lines.filter(l => /of teyt/.test(l.text)).length, 22); await fine('approve', d, 'transcribe'); assert.equal(P().phases.transcribe.status, 'approved'); assert.equal(T3ED.isStale(P(), 'transcribe'), false);
		assert.match(await fine('kraken-sheet', d), /correct-96\.html/); assert.deepEqual(Object.keys(P().linesChecked), ['95.jpg']);

		// the third page has its text area drawn in the browser
		await fine('iiif-pages', d, '--manifest', M, '--pages', '97'); env.FAKE_WORD = 'third';
		const put = f => { const p = P(); f(p); fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify(p)); }, third = ['kraken', d, '--add', '--no-check', '--python', py, '--model', 'one'], area = { box: [290, 195, 710, 500], lines: [], drawn: true };
		put(p => { p.lineBoxes = { 'R3/97.jpg': { width: 1000, height: 1000, columns: [area], asked: true } }; }); const kept = JSON.stringify(P());
		assert.match(await fine(...third), /a model's and nobody has moved them/); fs.writeFileSync(path.join(d, 'project.json'), kept); put(p => { delete p.lineBoxes['R3/97.jpg'].asked; });
		assert.match(await fine(...third), /R3\/97\.jpg: 1 column, 10 lines, found in the text area drawn there/); assert.equal(text()[2].lines.length, 10);
		// and its lines set by hand afterwards
		put(p => { p.lineBoxes['R3/97.jpg'].columns = [{ box: area.box, lines: Array.from({ length: 10 }, (_, i) => [300, 187 + 30 * i, 700, 217 + 30 * i]) }]; });
		assert.match(await fine('kraken-sheet', d, '--page', '97'), /97\.jpg: the lines are cut as set in Line boxes/); assert.match(fs.readFileSync(path.join(d, 'correct-97.html'), 'utf8'), /300,187 700,187 700,217 300,217/);
		put(p => { p.lineBoxes['R3/97.jpg'].columns[0].lines.pop(); }); assert.match(await fine('kraken-sheet', d, '--page', '97'), /the text has 10 lines and Line boxes 9/);
	} finally { srv.closeAllConnections(); srv.close(); fs.rmSync(base, { recursive: true, force: true }); }
});
