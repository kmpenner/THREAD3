// The unknown-word check: words of a Syriac transcription that a supplied list does not have. It informs the editor and never reaches a model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { scripts, ROOT } from './scripts.mjs';

globalThis.window = globalThis; globalThis.DOMParser = DOMParser; globalThis.XMLSerializer = XMLSerializer;
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED } = globalThis;

// two errors of the first trial page and their right forms, among words from it; the counts are made up
const LIST = '# name: Trial list\n# licence: CC0\nܢܘܗܪܐ\t900\nܕܢܘܗܪܐ\t311\nܢܘܗܪܝ\t40\nܡܘܫܐ\t800\nܐܠܗܐ\t5000\nܛܘܪܐ\t70\nܫܡܝ\t2\n';
const WORK = '<div type="edition" xml:lang="syr"><pb n="1"/><ab>\n<lb n="1"/>ܡܘܼܫܹܐ ܠܛܘܼܪܵܐ ܕܫܘܼܗܪܵܐ\n<lb n="2"/>ܐܲܠܵܗܵܐ ܫܘܗܪܝ ܢܡܝ</ab></div>';
const words = (p, x) => T3ED.unknownWords(p, x).unknown.map(w => [w.line, w.word, w.similar.map(s => s.word).join()]);
const listed = () => { const p = {}; T3ED.setWordList(p, LIST); return p; };

test('unknown words are found by their letters, with similar known words that are common enough', () => {
	const p = listed(), r = T3ED.unknownWords(p, WORK);
	assert.equal(r.total, 6);
	// ܠܛܘܪܐ is known without its prefix; ܢܡܝ is one letter from ܫܡܝ, which the list has only twice
	assert.deepEqual(words(p, WORK), [['1', 'ܕܫܘܗܪܐ', 'ܕܢܘܗܪܐ'], ['2', 'ܫܘܗܪܝ', 'ܢܘܗܪܝ'], ['2', 'ܢܡܝ', '']]);
	for (const w of r.unknown) assert.equal(WORK.slice(w.start, w.end), w.raw);
	assert.equal(r.unknown[0].raw, 'ܕܫܘܼܗܪܵܐ');
	p.wordList.pairs = 'ܕܪ';
	assert.equal(words(p, WORK)[0][2], '', 'only the letters this hand confuses are exchanged');
	assert.equal(T3ED.unknownWords({}, WORK), null);
});

test('words are read across markup and line breaks; notes and other hands of the editor are not', () => {
	const t = x => T3ED.textWords(x).map(w => w.word + (w.marked ? '*' : '') + (w.line ? '@' + w.line : '')).join(' ');
	assert.equal(t('<ab><lb n="1"/>ܢܘ<lb n="2" break="no"/>ܗܪܐ ܡܘ<hi>ܫܐ</hi><lb n="3"/>ܐܠܗܐ</ab>'), 'ܢܘܗܪܐ@1 ܡܘܫܐ@2 ܐܠܗܐ@3');
	assert.equal(t('<ab>ܡܘܫܐ<note>ܢܘܗܪܐ <hi>ܐ</hi></note> <choice><sic>ܐܠܗ</sic><corr>ܐܠܗܐ</corr></choice><!-- ܐ --></ab>'), 'ܡܘܫܐ ܐܠܗ');
	assert.equal(t('<ab><unclear>ܡܘ</unclear>ܫܐ ܐܠ<gap reason="lost"/> <gap reason="lost"/>ܗܐ ܢܘܗܪܐ <supplied reason="lost">ܐ ܒ</supplied></ab>'), 'ܡܘܫܐ* ܐܠ* ܗܐ* ܢܘܗܪܐ ܐ* ܒ*');
	assert.equal(t('<ab><w>ܐܠܗܐ</w><w>ܡܘܫܐ</w></ab><ab>ܢܘܗܪܐ. ܐܘ: λόγος</ab>'), 'ܐܠܗܐ ܡܘܫܐ ܢܘܗܪܐ ܐܘ');
	// the same word twice on a line has two places, so one can be ticked without the other
	const ks = T3ED.textWords('<ab><lb n="1"/>ܐܠܗܐ ܐܠܗܐ</ab>').map(w => w.key);
	assert.notEqual(ks[0], ks[1]);
});

test('a list file keeps its description, merges pointed forms, and says what it could not read', () => {
	const r = T3ED.readWordList('\ufeff# name: N\n# license: L\nܡܘܼܫܹܐ\t2\r\nܡܘܫܐ\t3\nfoo\t1\n');
	assert.deepEqual([r.name, r.licence, r.words, r.problems.length], ['N', 'L', 1, 1]);
	assert.match(r.text, /^# name: N\n# licence: L\nܡܘܫܐ\t5\n$/);
	const p = {}; assert.match(T3ED.setWordList(p, 'nothing').problems[0], /No Syriac words/);
	assert.equal(p.wordList, undefined);
});

function project() {
	const p = T3ED.newProject({ title: 'T', witness: 'W', section: 'S' });
	T3ED.setWordList(p, LIST);
	const c = { n: 1, guidance: '', started: 'x', response: '=== WORK ===\n' + WORK, blocks: { WORK }, curated: { WORK }, feedback: 'Look at line 1 again.' };
	c.checks = T3ED.check(p, 'transcribe', c.curated);
	p.phases.transcribe.cycles = [c];
	return p;
}

test('the check counts, names no word, does not block, and is worked out again when the list or pairs change', () => {
	const p = project(), c = p.phases.transcribe.cycles[0], k = c.checks.find(x => x.code === 'unknown_word');
	assert.equal(k.level, 'info'); assert.match(k.msg, /^3 of 6 words/);
	assert.doesNotMatch(JSON.stringify(k), /[\u0710-\u072f]/);
	assert.equal(T3ED.checkAxis('unknown_word'), 'fidelity');
	const sheet = T3ED.approvalSheet(p, 'transcribe', c.checks, {});
	assert.ok(!JSON.stringify(sheet).includes('unknown_word'));
	const key = T3ED.checksKey(p, 'transcribe', c); p.wordList.pairs = 'ܕܪ';
	assert.notEqual(T3ED.checksKey(p, 'transcribe', c), key);
	T3ED.setWordList(p, LIST + 'ܢܡܝ\t1\n');
	assert.match(T3ED.freshChecks(p, 'transcribe', c).find(x => x.code === 'unknown_word').msg, /^2 of 6/);
	assert.equal(p.wordList.pairs, 'ܕܪ', 'a new list keeps the letter pairs');
	delete p.wordList;
	assert.ok(!T3ED.freshChecks(p, 'transcribe', c).some(x => x.code === 'unknown_word'));
});

test('no prompt, guidance or log carries the list, its suggestions or the check', () => {
	const p = project(), c = p.phases.transcribe.cycles[0], skill = T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));
	T3ED.addMaterial(p, { kind: 'text', label: 'Notes', text: 'A supplied text.' });
	const secret = /ܢܘܗܪܐ|ܢܘܗܪܝ|Trial list|unknown_word|word list/;
	// every check, the notes for the editor included, is offered to the redraft
	const other = { level: 'warn', code: 'spacing', msg: 'A spacing slip.' };
	const previous = { response: c.response, feedback: c.feedback, checks: c.checks.concat(other), curated: c.curated, curatedChanged: false };
	for (const s of ['transcribe', 'reread']) for (const prev of [null, previous]) {
		const q = JSON.stringify(T3ED.buildPrompt(p, s, skill, { guidance: '', previous: prev }));
		assert.doesNotMatch(q, secret, s);
		if (prev) assert.match(q, /A spacing slip/);
	}
	assert.doesNotMatch(JSON.stringify(T3ED.buildIndependentPrompt(p, skill)), secret);
	assert.doesNotMatch(T3ED.redraftGuidance(c.checks.concat({ level: 'error', code: 'xml', msg: 'broken' }), WORK), secret);
});

test('the list is stored apart: as a blob, and as wordlist.tsv in a project folder', () => {
	const p = project(), big = {}; for (let i = 0; i < 400; i++) big[[...String(i + 1000)].map(d => 'ܐܒܓܕܗܘܙܚܛܝ'[d]).join('')] = 1;
	T3ED.setWordList(p, T3ED.wordListText(big, { name: 'Big' }));
	const split = T3ED.blobsOut(p);
	assert.ok(split.project.wordList.url.$blob);
	assert.deepEqual(T3ED.blobsIn(split.project, split.blobs).wordList, p.wordList);
	const files = T3ED.toFolder(p);
	assert.match(new TextDecoder().decode(files['wordlist.tsv']), /^# name: Big\n/);
	assert.ok(!files['thread3.json'].includes('base64'));
	assert.deepEqual(T3ED.fromFolder(files).wordList, p.wordList);
	assert.deepEqual(T3ED.folderChanges(p, files).tampered, []);
});

test('command line: wordlist sets, shows and removes; ingest does not tell the drafting agent', () => {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3-words-')), dir = path.join(tmp, 'p'), run = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });
	try {
		fs.writeFileSync(path.join(tmp, 'l.tsv'), LIST); fs.mkdirSync(dir);
		const p = project(); delete p.wordList; p.phases.transcribe.cycles = [];
		fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p));
		assert.match(run('wordlist', dir), /no word list/);
		assert.match(run('wordlist', dir, '--file', path.join(tmp, 'l.tsv'), '--source', 'made up'), /Trial list, 7 forms/);
		assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'))).wordList.source, 'made up');
		run('prepare', dir, 'transcribe');
		const td = path.join(dir, 'tasks/transcribe-1');
		for (const f of fs.readdirSync(td, { recursive: true })) { const q = path.join(td, f); if (fs.statSync(q).isFile()) assert.doesNotMatch(fs.readFileSync(q, 'utf8'), /Trial list|ܢܘܗܪܐ/, f); }
		fs.writeFileSync(path.join(td, 'reply.md'), '=== WORK ===\n' + WORK + '\n=== NOTES ===\nNone.\n=== DECISIONS ===\nNone.\n=== STATUS ===\ncomplete\n');
		fs.writeFileSync(path.join(td, 'run.json'), JSON.stringify({ harness: 'test', model: 'test' }));
		const said = run('ingest', dir, 'transcribe');
		assert.match(said, /recorded/); assert.doesNotMatch(said, /word list/);
		const shown = run('wordlist', dir, '--show');
		assert.match(shown, /^3 of 6 words/); assert.match(shown, /l\. 1 .*similar: ܕܢܘܗܪܐ \(311\)/);
		run('wordlist', dir, '--remove');
		assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'))).wordList, undefined);
	} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
