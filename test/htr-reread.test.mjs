import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKILL = T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));

const HTR = '<div type="edition"><ab><lb n="1"/>λόγος ἀρχῇ <lb n="2"/>ἐν <unclear>ἀρχῇ</unclear> ἦν <lb n="3"/>καὶ φῶς <lb n="4"/>ὁ λόγος</ab></div>';
const VLM = '<div type="edition"><ab><lb n="1"/>λογος αρχη <lb n="2"/>ἐν ἀρχῇ ἦν <lb n="3"/>καὶ ζωὴ <lb n="4"/>ὁ λόγος</ab></div>';

function htrProject() {
	const p = T3ED.newProject({ witness: 'Test', section: 'Jn 1', language: 'Greek' });
	const htrW = '<div type="edition"><ab><lb n="1"/><zone type="word" xml:id="z1"/>λόγος ἀρχῇ <lb n="2"/>ἐν <unclear>ἀρχῇ</unclear> ἦν</ab></div>';
	const vlmW = '<div type="edition"><ab><lb n="1"/>λογος αρχη <lb n="2"/>ἐν ἀρχῇ ἦν</ab></div>';
	p.phases.transcribe.cycles = [
		{ n: 1, model: 'Kraken PAGE import', blocks: { WORK: htrW } },
		{ n: 2, model: 'gpt-test', blocks: { WORK: vlmW }, curated: { WORK: vlmW } }
	];
	p.phases.transcribe.status = 'approved';
	p.phases.transcribe.approved = { WORK: vlmW };
	return p;
}

describe('Phase 6: HTR vs model disagreement in Reread', function() {
	it('htrDisagreements classifies over-normalization, guesses at damage, and genuine readings', function() {
		const d = T.htrDisagreements(HTR, VLM);
		assert.deepEqual(d.rows.map(r => r.n + ':' + r.kind), ['1:overnormalized', '2:guess', '3:reading']);
		assert.deepEqual(d.counts, { overnormalized: 1, guess: 1, reading: 1, layout: 0, spacing: 0 });
		// line 2 spells the same in both: the HTR marks it unclear, the model reads it fluently — still a guess
		const guess = d.rows.find(r => r.kind === 'guess');
		assert.equal(guess.htr, guess.vlm);
	});

	it('a low-confidence HTR word the model reads fluently is also a guess', function() {
		const htr = '<div><ab><lb n="1"/>καὶ <w cert="low">θεός</w></ab></div>';
		const vlm = '<div><ab><lb n="1"/>καὶ θεός</ab></div>';
		const d = T.htrDisagreements(htr, vlm);
		assert.deepEqual(d.rows.map(r => r.kind), ['guess']);
	});

	it('htrTextOf finds the layout-import cycle and ignores model-only cycles', function() {
		assert.match(T.htrTextOf(htrProject()), /<zone type="word"/);
		const plain = T3ED.newProject({ witness: 'x', section: 'y', language: 'Greek' });
		plain.phases.transcribe.cycles = [{ n: 1, model: 'gpt-test', blocks: { WORK: VLM } }];
		assert.equal(T.htrTextOf(plain), '');
	});

	it('the reread prompt and guide note surface HTR disagreements', function() {
		const txt = T3ED.promptToText(T3ED.buildPrompt(htrProject(), 'reread', SKILL, {}));
		assert.match(txt, /HTR transcription vs model reading/);
		assert.match(txt, /line 1 \[over-normalized\]/);
		assert.match(txt, /line 2 \[possible guess\]/);
		assert.match(txt, /normalization belongs to the Normalize stage/);
		assert.match(T.note(htrProject(), 'reread', ''), /Against the HTR transcription: 1 over-normalized line\(s\), 1 possible guess/);
	});

	it('the reread check warns overnormalized and htr_guess on the fidelity axis', function() {
		const p = htrProject();
		const got = T3ED.check(p, 'reread', { WORK: p.phases.transcribe.approved.WORK, STATUS: 'done' });
		const codes = got.map(k => k.code);
		assert.ok(codes.includes('overnormalized') && codes.includes('htr_guess'), codes.join(','));
		assert.match(got.find(k => k.code === 'overnormalized').msg, /line 1/);
		assert.equal(T3ED.checkAxis('overnormalized'), 'fidelity');
		assert.equal(T3ED.checkAxis('htr_guess'), 'fidelity');
		// without an HTR cycle, neither warning fires
		const plain = T3ED.newProject({ witness: 'x', section: 'Jn 1', language: 'Greek' });
		plain.phases.transcribe.cycles = [{ n: 1, model: 'gpt-test', blocks: { WORK: VLM }, curated: { WORK: VLM } }];
		plain.phases.transcribe.status = 'approved';
		plain.phases.transcribe.approved = { WORK: VLM };
		const clean = T3ED.check(plain, 'reread', { WORK: VLM, STATUS: 'done' });
		assert.ok(!clean.some(k => k.code === 'overnormalized' || k.code === 'htr_guess'), clean.map(k => k.code).join(','));
	});
});
