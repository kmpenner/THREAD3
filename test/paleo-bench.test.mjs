/*
	Paleo-bench improvements: look-alike folding in scoring, the reread
	smoothing rate, script profiles in prompts, reference-as-checkable,
	the rescore CLI, and the draft-vote core.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { DOMParser } from '@xmldom/xmldom';
import { ROOT, scripts } from './scripts.mjs';

globalThis.DOMParser = DOMParser;
globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED: E, T3TOOLS: T } = globalThis;

/* ---- (1) foldLookalikes ---- */

test('foldLookalikes converts Latin/Cyrillic look-alikes only inside predominantly Greek words', () => {
	assert.equal(E.foldLookalikes('λoγος'), 'λογος');          // Latin o (λ, o, γ, ο, ς)
	assert.equal(E.foldLookalikes('Θеός'), 'Θεός');               // Cyrillic е
	assert.equal(E.foldLookalikes('λόγos'), 'λόγος');          // Latin s, word-final -> ς
	assert.equal(E.foldLookalikes('λογos'), 'λογος');          // Latin s after Greek ο
	assert.equal(E.foldLookalikes('hello world'), 'hello world'); // plain Latin: untouched
	assert.equal(E.foldLookalikes('αa'), 'αa');                  // a tie is not predominantly Greek
	assert.equal(E.foldLookalikes('λoγos'), 'λoγos');          // 2 Greek vs 3 Latin letters: untouched
	assert.equal(E.foldLookalikes('ἐν ἀρχῇ ἦν ὁ λόγος'), 'ἐν ἀρχῇ ἦν ὁ λόγος');
});

test('draftScore folds look-alikes: a Latin-letter slip scores CER/WER 0, a real misreading does not', () => {
	const s = E.draftScore('<ab>ο λογos και φως</ab>', '<ab>ο λογος και φως</ab>');
	assert.equal(s.cer, 0);
	assert.equal(s.wer, 0);
	const bad = E.draftScore('<ab>ο λογου και φως</ab>', '<ab>ο λογος και φως</ab>');
	assert.ok(bad.cer > 0);
});

/* ---- (1)+(2) compareReadings kind/CER and smoothingRate ---- */

test('compareReadings classifies look-alike-only differences as smoothing (B) with CER 0; smoothingRate counts them', () => {
	const first = '<ab><lb n="1"/>ο λογος <lb n="2"/>και φως <lb n="3"/>εν αρχη</ab>';
	const second = '<ab><lb n="1"/>ο λογos <lb n="2"/>και ζωη <lb n="3"/>εν αρχη</ab>';
	const cmp = T.compareReadings(first, second);
	assert.deepEqual(cmp.rows.map(r => r.n + ':' + r.kind), ['1:B', '2:A'], JSON.stringify(cmp.rows));
	assert.equal(cmp.rows[0].cer, 0);
	assert.equal(T.smoothingRate(cmp), 0.5);
	assert.equal(T.smoothingRate({ rows: [{ kind: 'B' }, { kind: 'A' }, { kind: 'B' }, { kind: 'D' }] }), 0.5);
	assert.equal(T.smoothingRate({ rows: [] }), 0);
	assert.equal(T.smoothingRate(null), 0);
});

/* ---- (6) voteCorrections + wordZoneId ---- */

test('voteCorrections keeps only 2-of-3 corrections and names the changes', () => {
	const words = [{ id: 'w1', text: 'λογος' }, { id: 'w2', text: 'και' }, { id: 'w3', text: 'φως' }, { id: 'w4', text: 'εν' }];
	const checks = [
		{ w1: 'λογος', w2: 'και', w3: 'φωσ', w4: 'εν' },
		{ w1: 'λογος', w2: 'και', w3: 'φωσ', w4: 'ενι' },
		{ w1: 'λογου', w2: 'και', w4: 'ενι' }
	];
	const r = T.voteCorrections(words, checks);
	assert.deepEqual(r.words.map(w => w.id + '=' + w.text), ['w1=λογος', 'w2=και', 'w3=φωσ', 'w4=ενι']);
	assert.deepEqual(r.changes, [
		{ id: 'w3', from: 'φως', to: 'φωσ', votes: 2 },
		{ id: 'w4', from: 'εν', to: 'ενι', votes: 2 }
	]);
	// a lone ballot and a split vote leave the word as drafted; inputs are not mutated
	assert.equal(words[2].text, 'φως');
	const split = T.voteCorrections([{ id: 'a', text: 'x' }], [{ a: 'y' }, { a: 'z' }, { a: 'x' }]);
	assert.deepEqual(split.changes, []);
	assert.equal(split.words[0].text, 'x');
});

test('wordZoneId returns the facs zid of the indexed <w> word, or null', () => {
	const raw = '<w facs="#z1">ο</w> <w facs="#z2" cert="low">λογος</w> και';
	assert.equal(T.wordZoneId(raw, 0), 'z1');
	assert.equal(T.wordZoneId(raw, 1), 'z2');
	assert.equal(T.wordZoneId(raw, 2), null);
	assert.equal(T.wordZoneId('plain words only', 0), null);
});

/* ---- (3) script profiles ---- */

const projWith = (language) => {
	const p = E.newProject({ witness: 'w', section: 's', language });
	return p;
};

test('scriptProfile gives the hand\u2019s characteristic spellings, keyed by language/rootLang', () => {
	const grc = E.scriptProfile(projWith('Greek'));
	assert.match(grc, /# Script profile \(Greek\)/);
	assert.match(grc, /Itacism/);
	assert.match(grc, /ο and ω/);
	assert.match(grc, /ει\/ι/);
	assert.match(grc, /Keep apparent errors as written/);
	assert.match(grc, /checker/);

	const lat = E.scriptProfile(projWith('Latin'));
	assert.match(lat, /superscript/);
	assert.ok(lat.includes('ꝑ') && lat.includes('ꝓ') && lat.includes('p\u0304'), 'ꝑ/ꝓ/p̄ named');
	assert.ok(lat.includes('æ') && lat.includes('ę'), 'æ/ę named');
	assert.ok(lat.includes('ſ'), 'long s named');

	const hbo = E.scriptProfile(projWith('Hebrew'));
	assert.match(hbo, /Final forms/);
	assert.match(hbo, /Vav and yod/);
	assert.match(hbo, /plene/);

	assert.match(E.scriptProfile(projWith('Coptic')), /supralinear/);
	assert.match(E.scriptProfile(projWith("Ge'ez")), /fidäl/);
	assert.match(E.scriptProfile(projWith("Ge'ez")), /seven orders/);
	assert.equal(E.scriptProfile(projWith('Sanskrit')), '');

	// rootLang of the approved Transcribe wins over the item's stated language
	const p = projWith('Greek');
	p.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<div xml:lang="lat"><ab>x</ab></div>' } };
	assert.match(E.scriptProfile(p), /# Script profile \(Latin\)/);

	// identification language is the last resort
	const q = projWith('');
	q.identification = JSON.stringify({ language: { value: 'Hebrew' } });
	assert.match(E.scriptProfile(q), /# Script profile \(Hebrew\)/);
});

test('buildPrompt injects the script profile into Transcribe and Reread only', () => {
	const p = projWith('Greek');
	const skill = { common: '', stages: { transcribe: 't', reread: 'r', normalize: 'n' } };
	const txt = (stage) => E.promptToText(E.buildPrompt(p, stage, skill, {}));
	assert.match(txt('transcribe'), /# Script profile \(Greek\)[\s\S]*Itacism/);
	assert.match(txt('reread'), /# Script profile \(Greek\)/);
	assert.doesNotMatch(txt('normalize'), /# Script profile/);
});

/* ---- (2)+(4)+(6) reread checks: smoothing rate, reference_checkable, wz ---- */

const F1 = '<ab><lb n="1"/><w facs="#z1">ο</w> <w facs="#z2">λογος</w> <lb n="2"/><w facs="#z3">και</w> <w facs="#z4">φως</w></ab>';
const S2 = '<ab><lb n="1"/>ο λογos <lb n="2"/>και ζωη</ab>';
const rereadProject = (indep) => {
	const p = projWith('Greek');
	p.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: F1 } };
	p.phases.reread.cycles = [{ independent: '=== WORK ===\n' + indep + '\n', model: 'blind-model-x' }];
	return p;
};

test('reread checks: smoothing rate with the cycle model, reference_checkable against the image, wz jumps', () => {
	const p = rereadProject(S2);
	const ch = E.check(p, 'reread', { WORK: F1, DECISIONS: 'line 2: the image reads ζωή.', STATUS: 'done' });
	const adj = ch.find(c => c.code === 'adjudicated');
	assert.ok(adj, JSON.stringify(ch.map(c => c.code)));
	assert.match(adj.msg, /Smoothing rate: 1 of 2 differing line\(s\) are smoothing \(kind B, 50%\)/);
	assert.match(adj.msg, /blind-model-x/);

	const ref = ch.find(c => c.code === 'reference_checkable');
	assert.ok(ref, JSON.stringify(ch.map(c => c.code)));
	assert.equal(ref.level, 'warn');
	assert.match(ref.msg, /blind reading differs from the approved Transcribe on 1 line\(s\): line 2 \(reading\)/);
	assert.match(ref.msg, /check the IMAGE/);
	assert.match(ref.msg, /not the reference transcription/);
	assert.equal(ref.at[0].find, 'n="2"');
	assert.equal(ref.at[0].wz, 'z4');
	assert.equal(E.checkAxis('reference_checkable'), 'fidelity');

	// with nothing discussed, unadjudicated carries the rate and model too
	const open = E.check(p, 'reread', { WORK: F1, DECISIONS: '', STATUS: 'done' });
	const un = open.find(c => c.code === 'unadjudicated');
	assert.ok(un, JSON.stringify(open.map(c => c.code)));
	assert.match(un.msg, /Smoothing rate: 1 of 2/);
	assert.match(un.msg, /blind-model-x/);
	assert.equal(un.at[0].wz, 'z4');
});

test('reference_checkable does not fire when the blind reading differs only by smoothing', () => {
	const onlySmoothing = '<ab><lb n="1"/>ο λογos <lb n="2"/>και φως</ab>';
	const p = rereadProject(onlySmoothing);
	const codes = E.check(p, 'reread', { WORK: F1, DECISIONS: '', STATUS: 'done' }).map(c => c.code);
	assert.ok(!codes.includes('reference_checkable'), codes.join(','));
});

test('HTR check jumps carry the word zone (wz) of the HTR line', () => {
	const htrW = '<div><ab><lb n="1"/><w facs="#h1">λόγος</w> <w facs="#h2">ἀρχῇ</w></ab></div>';
	const vlmW = '<div><ab><lb n="1"/>λογος αρχη</ab></div>';
	const p = projWith('Greek');
	p.phases.transcribe.cycles = [
		{ n: 1, model: 'Kraken PAGE import', blocks: { WORK: htrW } },
		{ n: 2, model: 'gpt-test', blocks: { WORK: vlmW }, curated: { WORK: vlmW } }
	];
	p.phases.transcribe.status = 'approved';
	p.phases.transcribe.approved = { WORK: vlmW };
	const over = E.check(p, 'reread', { WORK: vlmW, STATUS: 'done' }).find(c => c.code === 'overnormalized');
	assert.ok(over, 'overnormalized fired');
	assert.equal(over.at[0].wz, 'h1');
});

/* ---- (5) CLI rescore ---- */

const CLI = path.join(ROOT, 'cli/thread3.mjs');
const run = (...a) => execFileSync('node', [CLI, ...a], { encoding: 'utf8', stdio: 'pipe' });

test('CLI rescore re-scores stored cycles against the approved text, with --stage and --out', () => {
	fs.mkdirSync(path.join(ROOT, 'scratch'), { recursive: true });
	const dir = fs.mkdtempSync(path.join(ROOT, 'scratch', 'paleo-'));
	try {
		run('new', dir, '--witness', 'Codex X', '--section', 'p. 1');
		const file = path.join(dir, 'project.json');
		const p = JSON.parse(fs.readFileSync(file, 'utf8'));
		p.phases.transcribe.status = 'approved';
		p.phases.transcribe.approved = { WORK: '<ab><lb n="1"/>ο λογος και φως</ab>' };
		p.phases.transcribe.cycles = [
			{ n: 1, model: 'm1', blocks: { WORK: '<ab><lb n="1"/>ο λογos και φως</ab>' } },
			{ n: 2, model: 'm2', blocks: { WORK: '<ab><lb n="1"/>ο λογου και φως</ab>' } },
			{ n: 3, model: 'm3', blocks: {} }
		];
		fs.writeFileSync(file, JSON.stringify(p));

		const out = run('rescore', dir, '--out', path.join(dir, 'rescore.json'));
		assert.match(out, /cycle 1 \(m1\) CER\s+0\.00%/);
		assert.match(out, /cycle 2 \(m2\) CER\s+\d/);
		const report = JSON.parse(fs.readFileSync(path.join(dir, 'rescore.json'), 'utf8'));
		assert.equal(report.stage, 'transcribe');
		assert.equal(report.rows.length, 2, 'the cycle with no WORK block is skipped');
		assert.equal(report.rows[0].cer, 0, 'look-alike-only draft scores 0 after the fold');
		assert.ok(report.rows[1].cer > 0);

		const noApproved = spawnSync('node', [CLI, 'rescore', dir, '--stage', 'normalize'], { encoding: 'utf8' });
		assert.equal(noApproved.status, 1);
		assert.match(noApproved.stderr, /no approved normalize/);
		const bogus = spawnSync('node', [CLI, 'rescore', dir, '--stage', 'bogus'], { encoding: 'utf8' });
		assert.equal(bogus.status, 1);
		assert.match(bogus.stderr, /unknown stage: bogus/);

		assert.match(run(), /rescore DIR/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
