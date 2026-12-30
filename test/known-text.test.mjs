// a transcription that exists already, given to the lines of the pages by a rough reading, in any script
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
globalThis.window = globalThis;
globalThis.window = globalThis; globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-tools', 'thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED } = globalThis, ROOT = path.resolve(import.meta.dirname, '..');

// the same numbers every time
const dice = seed => () => { let t = seed += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const book = (letters, words, seed) => { const d = dice(seed), a = [...letters]; return Array.from({ length: words }, () => Array.from({ length: 2 + Math.floor(d() * 7) }, () => a[Math.floor(d() * d() * a.length)]).join('')); };
const GREEK = 'αεοιντσυρκπλμηωδγθχβφξζψ', HEBREW = 'יוהלאמרתבנשכדעחקפגסטצז';
// lines of six words, read with every third letter or so wrong
const spoil = (s, letters, seed) => { const d = dice(seed), a = [...letters]; return [...s].map(c => c === ' ' || d() > .3 ? c : d() < .2 ? '' : a[Math.floor(d() * a.length)]).join(''); };
const linesOf = (words, from, n) => Array.from({ length: n }, (_, i) => words.slice(from + 6 * i, from + 6 * i + 6).join(' '));
const read = (lines, letters, seed = 7) => lines.map((t, i) => ({ id: 'l' + i, text: spoil(t, letters, seed + i) }));

test('the known text is taken as it stands on the page', () => {
	const k = T3ED.knownText('<?xml version="1.0"?><TEI><teiHeader><title>no</title></teiHeader><text><body><ab n="1"><note>no</note><fw>HEAD</fw><w>ab</w><w>cd</w><lb/><w>ef<lb break="no"/>gh</w> <choice><abbr>dns</abbr><expan>dominus</expan></choice></ab></body></text></TEI>');
	assert.equal(k.replace(/\ue001/g, '|'), 'ab cd | ef|gh dns');
	assert.equal(T3ED.knownText('<ab><w><hi rend="overline">κς</hi></w></ab>'), 'κ̅ς̅', 'a line over the letters is on the page');
	assert.equal(T3ED.knownText('<ab><w>ab</w><pc>,</pc><w>cd</w></ab>'), 'ab, cd');
	const v = T3ED.knownText('<ab>a <app><rdg type="corr">new</rdg><rdg type="orig" hand="1">old</rdg></app> <supplied>lost</supplied> b<gap/></ab>');
	assert.match(v, /old/); assert.doesNotMatch(v, /new|lost/); assert.equal((v.match(/\ue000/g) || []).length, 3);
	assert.equal(T3ED.knownText('1:1 In the [beginning] 2 was'), 'In the \ue000 was');
});
test('each line gets its stretch, wherever the page stands and whatever the script', () => {
	for (const [name, letters] of [['Greek', GREEK], ['Hebrew', HEBREW]]) {
		const w = book(letters, 3000, 5), L = linesOf(w, 1500, 24), r = T3ED.matchKnown(read(L, letters), w.join(' '));
		assert.equal(r.fits, true, name);
		const bare = s => s.replace(/ /g, ''), near = r.lines.filter((l, i) => l.text && Math.abs(bare(l.text).length - bare(L[i]).length) < 4 && (bare(L[i]).includes(bare(l.text).slice(3, -3)))).length;
		assert.ok(near >= 23, `${name}: ${near} of 24 in their place`);
		assert.equal(r.lines.filter((l, i) => l.text && !l.why && l.text !== L[i]).length, 0, `${name}: what is not called doubtful is right`);
	}
});
test('line breaks of the known text settle where a line ends, but only when they are those of this page', () => {
	const w = book(GREEK, 1200, 9), L = linesOf(w, 600, 20), cut = n => w.map((x, i) => (i && i % n === 0 ? '<lb/>' : '') + `<w>${x}</w>`).join('');
	const same = T3ED.matchKnown(read(L, GREEK), T3ED.knownText(`<ab>${cut(6)}</ab>`)); assert.deepEqual(same.lines.map(l => l.text), L); assert.ok(same.lines.filter(l => !l.why).length >= 18);
	const top = linesOf(w, 0, 20), alone = (a, b) => T3ED.knownText(`<ab><lb/>${w.slice(a, b).map((x, i) => (i && i % 6 === 0 ? '<lb/>' : '') + `<w>${x}</w>`).join('')}</ab>`);
	assert.deepEqual(T3ED.matchKnown(read(top, GREEK), alone(0, 1200)).lines.map(l => l.text), top, 'a page at the very beginning of the text'); assert.deepEqual(T3ED.matchKnown(read(L, GREEK), alone(600, 720)).lines.map(l => l.text), L, 'a text of this page alone');
	const other = T3ED.matchKnown(read(L, GREEK), T3ED.knownText(`<ab>${cut(7)}</ab>`)), none = T3ED.matchKnown(read(L, GREEK), w.join(' ')); assert.deepEqual(other.lines.map(l => [l.text, l.why]), none.lines.map(l => [l.text, l.why]));
});
test('another text is refused, and so is a reading too short to tell', () => {
	const w = book(GREEK, 3000, 5), L = linesOf(book(GREEK, 3000, 77), 1500, 24);
	assert.equal(T3ED.matchKnown(read(L, GREEK), w.join(' ')).fits, false); assert.equal(T3ED.matchKnown([{ id: 'a', text: 'και' }], w.join(' ')).fits, false);
	assert.equal(T3ED.matchKnown([], 'abc').fits, false); assert.equal(T3ED.matchKnown([{ id: 'a', text: 'abc' }], '').fits, false);
	assert.equal(T3ED.matchKnown(read(linesOf(w, 0, 20), GREEK), w.slice(0, 120).join(' ')).fits, true, 'a text of the page alone will do');
});
test('a line that is not in the text, a line Kraken missed, and lost letters', () => {
	const w = book(GREEK, 1500, 11), L = linesOf(w, 700, 20), given = read(L, GREEK);
	given.splice(10, 1); given.splice(5, 0, { id: 'note', text: linesOf(book(GREEK, 50, 99), 0, 1)[0] });
	const k = w.slice(); k[700 + 6 * 15 + 2] += '\ue000';
	const r = T3ED.matchKnown(given, k.join(' ')), by = id => r.lines.find(l => l.id === id);
	assert.equal(r.fits, true); assert.ok(!by('note').text || by('note').why, 'the note is not passed off as text');
	assert.ok(by('l12').text.includes(w[700 + 6 * 12 + 2])); assert.ok(by('l9').text.includes(w[700 + 6 * 9 + 2])); assert.match(by('l15').why, /lost, doubtful or corrected/); assert.doesNotMatch(by('l15').text, /[\ue000\ue001]/);
	assert.equal(T3ED.matchKnown(read(['λογος και θεος ην προς αρχη'.repeat(3)], GREEK), 'λόγος καὶ θεός ἦν πρὸς ἀρχή '.repeat(3), { marks: false }).lines[0].text.normalize('NFD').match(/\p{M}/u), null, 'accents can be left out');
});
test('a note or running head with no attributes is not a line of the text', () => {
	const w = '<div><pb n="1" facs="#page-1"/><fw><lb facs="#a"/>HEAD</fw><note>x</note><ab><lb facs="#b"/>text<note>n</note></ab></div>', z = id => `<zone xml:id="${id}" ulx="0" uly="0" lrx="9" lry="9"/>`;
	assert.deepEqual(T3ED.pageLines(w, `<facsimile><surface xml:id="page-1" ulx="0" uly="0" lrx="9" lry="99"><graphic url="1.png"/>${z('a')}${z('b')}</surface></facsimile>`)[0].lines.map(l => l.text), ['text']);
});
test('kraken-match: matched is not checked, until the editor has compared the lines', () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3match-')), d = path.join(base, 'p'), file = path.join(d, 'project.json'), P = () => JSON.parse(fs.readFileSync(file, 'utf8'));
	const cli = (...a) => { const r = spawnSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8', timeout: 60000, env: { ...process.env, XDG_DATA_HOME: base } }); return { code: r.status, out: r.stdout + r.stderr }; };
	try {
		const w = book(GREEK, 1200, 21), L = linesOf(w, 600, 20), rough = read(L, GREEK), p = T3ED.newProject({ witness: 'W', section: 'S', language: 'Greek' });
		T3ED.addMaterial(p, { kind: 'images', label: 'I', images: [{ name: 'p1.png', url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }] });
		T3ED.importTEI(p, T3ED.krakenPAGE([{ image: 'p1.png', w: 1000, h: 1000, columns: [rough.map((l, i) => ({ b: [[100, 80 + 40 * i], [900, 80 + 40 * i]], p: [[100, 60 + 40 * i], [900, 60 + 40 * i], [900, 90 + 40 * i], [100, 90 + 40 * i]], x0: 100, x1: 900, y: 80 + 40 * i, chars: [...l.text].map((c, k) => [c, .9, 100 + 10 * k, 109 + 10 * k]) }))] }]), { file: 'Kraken' });
		cli('new', d, '--witness', 'W', '--section', 'S'); fs.writeFileSync(file, JSON.stringify(p));
		const k = w.map((x, i) => (i % 6 ? '' : '<lb/>') + `<w>${x}</w>`); k[600 + 6 * 4 + 1] = '<w><unclear>' + w[625] + '</unclear></w>';
		const good = path.join(base, 'known.xml'), wrong = path.join(base, 'wrong.txt'), before = fs.readFileSync(file, 'utf8'), first = T3ED.pageLines(p.phases.transcribe.approved.WORK, p.phases.layout.approved.WORK)[0].lines.map(l => l.text);
		fs.writeFileSync(good, `<TEI><text><body><ab>${k.join('')}</ab></body></text></TEI>`); fs.writeFileSync(wrong, book(GREEK, 1200, 400).join(' '));
		let r = cli('kraken-match', d, '--text', good); assert.equal(r.code, 1); assert.match(r.out, /diplomatic/);
		r = cli('kraken-match', d, '--text', wrong, '--diplomatic'); assert.equal(r.code, 2); assert.match(r.out, /NOT MATCHED/);
		r = cli('kraken-match', d, '--text', good, '--show'); assert.equal(r.code, 0, r.out); assert.ok(r.out.includes(L[3])); assert.equal(fs.readFileSync(file, 'utf8'), before, 'none of these changed anything');
		r = cli('kraken-match', d, '--text', good, '--diplomatic'); assert.equal(r.code, 0, r.out); assert.match(r.out, /19 of 20 lines matched[\s\S]*line 5: kept as read, lost, doubtful/);
		let q = P(), c = q.phases.transcribe.cycles.at(-1).curated; assert.notEqual(q.phases.transcribe.status, 'approved'); assert.match(c.NOTES, /matched by a rough reading and not checked/); assert.equal(T3ED.checkXML(c.WORK), null);
		const now = T3ED.pageLines(c.WORK, q.phases.layout.approved.WORK)[0].lines; assert.deepEqual(now.map(l => l.text), L.map((t, i) => i === 4 ? first[4] : t)); assert.equal((now[3].raw.match(/<w cert="low">/g) || []).length, 6, 'every word says it is not checked');
		r = cli('kraken-train', d, '--name', 'x'); assert.match(r.out, /no page has been corrected yet/);
		assert.equal(cli('kraken-match', d, '--text', good, '--diplomatic').code, 0); assert.equal(P().linesMatched['p1.png'].was[now[3].id], first[3], 'matched twice, the first reading is still on record');
		r = cli('kraken-sheet', d); assert.equal(r.code, 0, r.out); const html = fs.readFileSync(path.join(d, 'correct-p1.html'), 'utf8'), data = JSON.parse(/id="data">([\s\S]*?)<\/script>/.exec(html)[1]);
		assert.match(html, /come from known\.xml, not from a reading/); assert.match(html, /id="same"/); assert.match(html, /id="k4"/); assert.equal(data.lines[4].known, L[4]);
		const back = path.join(base, 'c.json'), say = m => fs.writeFileSync(back, JSON.stringify({ thread3: 'corrected lines', project: data.project, page: data.page, matched: m, lines: data.lines.map((l, i) => ({ id: l.id, read: l.read, corrected: i === 4 ? l.known : l.read, unsure: i === 6 })) }));
		say(undefined); r = cli('kraken-sheet', d, '--take', back); assert.equal(r.code, 1); assert.match(r.out, /do not say that you compared them/);
		say(true); r = cli('kraken-sheet', d, '--take', back); assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, /had 0 of/, 'the score is of the first reading, not of the known text');
		q = P(); const done = q.linesChecked['p1.png'], after = T3ED.pageLines(q.phases.transcribe.cycles.at(-1).curated.WORK, q.phases.layout.approved.WORK)[0].lines;
		assert.deepEqual(after.map(l => l.text), L); assert.equal(done.was[now[3].id], first[3]); assert.doesNotMatch(after[3].raw, /cert=/); assert.match(after[6].raw, /cert="low"/, 'an unsure line stays doubtful');
		r = cli('kraken-match', d, '--text', good, '--diplomatic'); assert.match(r.out, /left as it is, because you have corrected it/); assert.equal(r.code, 0);
	} finally { fs.rmSync(base, { recursive: true, force: true }); }
});
