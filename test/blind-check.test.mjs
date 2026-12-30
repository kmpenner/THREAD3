// lines drawn at random and read again by someone who is not shown the text: the draw, the figures, and what each page gives away
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
globalThis.window = globalThis; globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-tools', 'thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED, T3PUB } = globalThis, ROOT = path.resolve(import.meta.dirname, '..');
const NUM = 'alpha beta gamma delta epsilon zeta theta kappa lambda sigma'.split(' '), said = (g, i) => `line ${NUM[i % 10]} ${NUM[Math.floor(i / 10)]} of page ${NUM[g]}`;
// two pages of thirty lines, one with lost letters
function project(url) {
	const p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Latin' });
	T3ED.addMaterial(p, { kind: 'images', label: 'I', images: [0, 1].map(g => ({ name: `p${g}.png`, url })) });
	T3ED.importTEI(p, T3ED.krakenPAGE([0, 1].map(g => ({ image: `p${g}.png`, w: 1000, h: 1000, columns: [Array.from({ length: 30 }, (_, i) => ({ b: [[100, 80 + 30 * i], [900, 80 + 30 * i]], p: [[100, 60 + 30 * i], [900, 60 + 30 * i], [900, 88 + 30 * i], [100, 88 + 30 * i]], x0: 100, x1: 900, y: 80 + 30 * i, chars: [...said(g, i)].map((c, k) => [c, .9, 100 + 10 * k, 109 + 10 * k]) }))] }))), { file: 'Kraken' });
	const ap = p.phases.transcribe.approved; ap.WORK = ap.WORK.replace(/(<lb\b[^>]*facs="#page-1-line-3"[^>]*>)/, '$1<gap reason="lost"/> ');
	return p;
}
const change = (p, from, to) => { const a = p.phases.transcribe.approved, ws = from.split(' '), re = new RegExp(ws.map(w => `(<w\\b[^>]*>)${w}(</w>)`).join('\\s*')); assert.match(a.WORK, re); let k = 0; const tw = to.split(' '); a.WORK = a.WORK.replace(re, m => m.replace(/>([^<>]*[a-z][^<>]*)<\/w>/g, () => `>${tw[k++]}</w>`)); };

test('the draw is the same for the same seed, does not lean to a page, and leaves out what cannot be judged', () => {
	const p = project('data:image/png;base64,AA=='), b = T3ED.blindLines(p); assert.deepEqual([b.stage, b.lines.length, b.left], ['transcribe', 59, 1]);
	const d = s => T3ED.blindDraw(b.lines, 20, s).map(l => l.key); assert.deepEqual(d('x'), d('x')); assert.notDeepEqual(d('x'), d('y')); assert.equal(new Set(d('x')).size, 20);
	assert.deepEqual(T3ED.blindDraw(b.lines.slice().reverse(), 20, 'x').map(l => l.key), d('x'), 'whatever order the lines come in');
	const n = {}; for (let s = 0; s < 1500; s++) for (const k of d('s' + s)) n[k] = (n[k] || 0) + 1;
	const v = Object.values(n), want = 1500 * 20 / 59; assert.equal(v.length, 59); assert.ok(v.every(x => Math.abs(x - want) < 90), 'each line is drawn about as often as any other: ' + Math.min(...v) + '-' + Math.max(...v));
	assert.ok(T3ED.blindDraw(b.lines, 500, 'x').length === 59);
	const half = b.lines.filter(l => T3ED.blindSwap('x', l.key)).length; assert.ok(half > 15 && half < 45, 'the sides change');
	p.phases.transcribe.status = 'draft'; assert.equal(T3ED.blindLines(p).stage, null, 'only an approved text');
});
test('the range is wide for few lines, and never pretends that none found means none left', () => {
	const r = (k, n) => T3ED.blindRange(k, n).map(x => +x.toFixed(3));
	assert.deepEqual(r(3, 60), [.017, .137]); assert.deepEqual(r(0, 60), [0, .06]); assert.deepEqual(r(60, 60), [.94, 1]); assert.deepEqual(r(0, 0), [0, 1]);
	assert.deepEqual(T3ED.blindCompare('Λόγος, ϲοφος', 'λογοσ σοφος', true), { letters: 10, wrong: 0, marks: 1, marksWrong: 1 }); assert.equal(T3ED.blindCompare('λόγος', 'λογος', false).marksWrong, 0);
});
const RED = spawnSync('magick', ['-size', '100x100', 'xc:white', 'png:-']).stdout, can = process.platform !== 'win32' && RED && RED.length;
test('from the draw to the website', { skip: !can && 'needs ImageMagick' }, () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3blind-')), d = path.join(base, 'p'), file = path.join(d, 'project.json'), P = () => JSON.parse(fs.readFileSync(file, 'utf8')), put = q => fs.writeFileSync(file, JSON.stringify(q)), back = path.join(base, 'b.json');
	const cli = (...a) => { const r = spawnSync('node', [path.join(ROOT, 'cli/thread3.mjs'), 'blind-check', d, ...a], { encoding: 'utf8', timeout: 60000 }); return { code: r.status, out: r.stdout + r.stderr }; }, fine = (...a) => { const r = cli(...a); assert.equal(r.code, 0, r.out); return r.out; }, no = (re, ...a) => { const was = fs.readFileSync(file, 'utf8'), r = cli(...a); assert.equal(r.code, 1, r.out); assert.match(r.out, re); assert.equal(fs.readFileSync(file, 'utf8'), was); };
	const send = (step, lines, more) => { const p = P(), c = p.blindChecks.at(-1); fs.writeFileSync(back, JSON.stringify({ thread3: 'blind ' + step, project: p.id, seed: c.seed, lines, ...more })); };
	try {
		spawnSync('node', [path.join(ROOT, 'cli/thread3.mjs'), 'new', d, '--witness', 'W', '--section', 'S']); put(project('data:image/png;base64,' + RED.toString('base64')));
		no(/from 10 to 1000/, '--draw', '3'); assert.match(fine(), /No random check has been made/);
		assert.match(fine('--draw', '20'), /Drawn: 20 of 59 lines[\s\S]*1 line could not be drawn/);
		let c = P().blindChecks[0]; const html = fs.readFileSync(path.join(d, `blind-read-${c.seed}.html`), 'utf8').replace(/base64,[^"]+/g, '');
		assert.equal((html.match(/<img /g) || []).length, 20); for (const w of NUM) assert.ok(!html.includes(w), 'the reader is not given the text: ' + w);
		no(/drawn already/, '--draw', '20'); assert.match(fine('--draw', '20', '--drop', 'the images were too small.'), /Drawn: 20/);
		c = P().blindChecks[1]; assert.equal(P().blindChecks[0].dropped.why, 'the images were too small');
		const right = c.lines.map(l => ({ key: l.key, text: l.text })), who = { reader: { name: 'A. Reader', kind: 'other' } };
		send('read', right.slice(1), who); no(/1 line not read yet/, '--read', back); send('read', right, {}); no(/does not say who/, '--read', back); send('read', right, { ...who, seed: 'zz' }); no(/another draw/, '--read', back); no(/has not read/, '--settle', back);
		// the edition is wrong in 0 and 5, the reader in 1, both in 2; 3 cannot be read and 4 cannot be settled
		const wrong = s => s.replace('line', 'lime'), read = right.map((l, i) => i === 3 ? { key: l.key, unread: true, text: '' } : { key: l.key, text: [0, 1, 2, 4, 5].includes(i) ? wrong(l.text) : l.text.toUpperCase() });
		send('read', read, who); assert.match(fine('--read', back), /differ on 5 lines/);
		const settle = fs.readFileSync(path.join(d, `blind-settle-${c.seed}.html`), 'utf8').replace(/base64,[^"]+/g, ''); assert.equal((settle.match(/<img /g) || []).length, 5); assert.doesNotMatch(settle, /A\. Reader|swap/);
		no(/in already/, '--read', back);
		const at = i => T3ED.blindSwap(c.seed, c.lines[i].key), ed = i => at(i) ? 'b' : 'a', other = i => at(i) ? 'a' : 'b', done = [0, 1, 2, 4, 5].map(i => ({ key: c.lines[i].key, pick: i === 0 || i === 5 ? other(i) : i === 1 ? ed(i) : i === 2 ? 'other' : 'open', text: i === 2 ? c.lines[2].text.replace('line', 'like') : '' }));
		send('settle', done.map((l, i) => i === 2 ? { ...l, text: ' ' } : l)); no(/1 line not settled/, '--settle', back);
		send('settle', done); const out = fine('--settle', back);
		assert.match(out, /20 lines of the 59 that could be drawn were chosen at random and read from the image by A\. Reader, who had not worked on this text/); assert.match(out, /Mistakes were found in 3 of 20 lines \(15%\)[^\n]*possible mistakes, between 5\.2% and 47%/); assert.match(out, /In the 18 lines that could be judged, letters wrong: 3 of /); assert.match(out, /These lines have not since been corrected/); assert.match(out, /1 line the reader could not read, and 1 line the editor could not settle/); assert.match(out, /1 earlier draw was given up: the images were too small\./); assert.ok(out.includes(`edition: ${c.lines[0].text}`));
		let p = P(), r = T3ED.blindReport(p); assert.deepEqual([r.read, r.bad, r.wrong, r.corrected, r.changed], [18, 3, 3, 0, false]); assert.deepEqual(T3ED.blindDraw(T3ED.blindLines(p).lines, 20, c.seed).map(l => l.key), c.lines.map(l => l.key), 'anyone can draw it again');
		// the figure stands when the mistakes are corrected, and says so; and says when the rest was changed
		change(p, c.lines[0].text, wrong(c.lines[0].text)); r = T3ED.blindReport(p); assert.deepEqual([r.bad, r.corrected, r.changed], [3, 1, false]); assert.match(T3ED.blindSays(r).join(' '), /1 of these 3 lines have since been corrected; the others still stand/);
		const rest = T3ED.blindLines(p).lines.find(l => !c.lines.some(x => x.key === l.key)); change(p, rest.text, wrong(rest.text)); assert.match(T3ED.blindSays(T3ED.blindReport(p)).join(' '), /Other lines of the text have been changed since/);
		const rd = '<TEI><revisionDesc><change when="2026-01-01" type="editor">x</change></revisionDesc></TEI>', made = T3PUB.madePage(rd, { project: p }); assert.match(made, /<h2>Random check of the transcription<\/h2><p>20 lines of the 59/); assert.match(T3PUB.report(T3ED.report(p), {}), /Mistakes were found in 3 of 20 lines/);
		p.blindChecks = undefined; assert.doesNotMatch(T3PUB.madePage(rd, { project: p }), /Random check/);
		assert.match(fine(), /Mistakes were found/);
	} finally { fs.rmSync(base, { recursive: true, force: true }); }
});
