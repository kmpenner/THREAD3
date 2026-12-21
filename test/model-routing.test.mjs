/*
	Model routing: task classes and tiers, resolution
	precedence, the tier ladder and one-shot escalation, recall_only warnings,
	and family-aware second readers. No model calls: stubs only.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));

const codes = cs => cs.map(c => c.code);
const TIERS = { cheap: 'c/model', middle: 'm/model', top: 't/model', vision: 'v/model', visionTop: 'vt/model', second: 'google/gemini-x' };

test('modelFor precedence: per-phase, then tier, then global', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.tiers = Object.assign({}, TIERS);
	p.models = { plan: 'p/model' };
	assert.deepEqual(T3ED.modelFor(p, 'plan', 'g/model'), { model: 'p/model', tier: 'middle', cls: 'reasoning', source: 'phase' });
	assert.deepEqual(T3ED.modelFor(p, 'normalize', 'g/model'), { model: 'c/model', tier: 'cheap', cls: 'light', source: 'tier' });
	assert.deepEqual(T3ED.modelFor(p, 'commentary', 'g/model'), { model: 't/model', tier: 'top', cls: 'scholarly', source: 'tier' });
	assert.deepEqual(T3ED.modelFor(p, 'transcribe', 'g/model'), { model: 'v/model', tier: 'vision', cls: 'vision', source: 'tier' });
	assert.equal(T3ED.phaseModel(p, 'plan'), 'p/model');
	p.models = { reread: 'r/model' };
	assert.equal(T3ED.phaseModel(p, 'independent'), 'r/model', 'independent falls back to the reread choice');
});

test('an old project without tiers resolves exactly as before', () => {
	const p = T3ED.newProject({ witness: 'W' });
	assert.equal(T3ED.phaseModel(p, 'plan'), '');
	assert.deepEqual(T3ED.modelFor(p, 'plan', 'g/model'), { model: 'g/model', tier: 'middle', cls: 'reasoning', source: 'global' });
	assert.deepEqual(T3ED.tierLadder(p, 'transcribe'), []);
});

test('entities is light only with authority candidates supplied', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.tiers = Object.assign({}, TIERS);
	assert.equal(T3ED.taskClass(p, 'entities'), 'reasoning');
	assert.equal(T3ED.modelFor(p, 'entities', '').model, 'm/model');
	p.materials.push({ id: 'R1', label: 'Authority candidates for names' });
	assert.equal(T3ED.taskClass(p, 'entities'), 'light');
	assert.equal(T3ED.modelFor(p, 'entities', '').model, 'c/model');
});

test('the ladder is built from the tiers', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.tiers = Object.assign({}, TIERS);
	assert.deepEqual(T3ED.tierLadder(p, 'transcribe'), ['v/model', 'vt/model']);
	assert.deepEqual(T3ED.tierLadder(p, 'collate'), ['m/model', 't/model']);
	assert.deepEqual(T3ED.tierLadder(p, 'odd'), ['c/model', 'm/model']);
	assert.deepEqual(T3ED.nextTierModel(p, 'commentary'), null, 'no tier above top');
});

test('family parsing: direct ids and routers keep host and maker', () => {
	assert.deepEqual(T3ED.familyInfo('anthropic/claude-fable-5.2'), { host: 'anthropic', maker: 'anthropic' });
	assert.deepEqual(T3ED.familyInfo('openrouter/anthropic/claude-fable-5.2'), { host: 'openrouter', maker: 'anthropic' });
	assert.deepEqual(T3ED.familyInfo('openrouter/meta-llama/llama-3.3-70b'), { host: 'openrouter', maker: 'meta' });
	assert.equal(T3ED.family('google/gemini-4-argon'), 'google');
	assert.equal(T3ED.family('cerebras/inkling-2-small'), 'cerebras');
	assert.equal(T3ED.family(''), '');
});

test('second reader swaps to tiers.second, else flags same family', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.models = { transcribe: 'anthropic/claude-a', reread: 'anthropic/claude-b' };
	let r = T3ED.secondReaderModel(p, 'independent', 'anthropic/claude-a');
	assert.equal(r.sameFamily, true);
	p.tiers = { second: 'google/gemini-x' };
	r = T3ED.secondReaderModel(p, 'independent', 'anthropic/claude-a');
	assert.equal(r.swapped, true);
	assert.equal(r.model, 'google/gemini-x');
	r = T3ED.secondReaderModel(p, 'independent', 'google/gemini-y');
	assert.equal(r.swapped, false);
	assert.equal(r.sameFamily, undefined);
});

test('recall_only fires without supplied evidence, not with it', () => {
	const p = T3ED.newProject({ witness: 'W' });
	const has = (stage, work) => codes(T3ED.check(p, stage, { WORK: work, STATUS: 'done' })).includes('recall_only');
	assert.ok(has('catalogue', '<msDesc/>'), 'catalogue without materials');
	p.materials.push({ id: 'R1', text: 'catalogue record text' });
	assert.ok(!has('catalogue', '<msDesc/>'), 'catalogue with a record supplied');
	assert.ok(has('apparatus', '<div type="apparatus"/>'), 'apparatus without collation or baseline');
	p.baseline = { witnesses: [{ id: 'A' }, { id: 'B' }] };
	assert.ok(!has('apparatus', '<div type="apparatus"/>'), 'apparatus with a two-witness baseline');
	assert.ok(has('parallels', '<div type="parallels"/>'), 'parallels without a corpus');
	p.materials.push({ id: 'R2', label: 'Tesserae parallels corpus' });
	assert.ok(!has('parallels', '<div type="parallels"/>'), 'parallels with a corpus supplied');
	assert.ok(T3ED.checkAxis('recall_only') === 'fidelity');
});

test('same_family_reader warns for the blind reading and for Review', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.models = { transcribe: 'anthropic/claude-a', reread: 'anthropic/claude-b' };
	const cs = T3ED.check(p, 'reread', { WORK: '<div type="edition" subtype="diplomatic"><ab n="1">x</ab></div>', STATUS: 'done' });
	assert.ok(codes(cs).includes('same_family_reader'));
	p.tiers = { second: 'google/gemini-x' };
	assert.ok(!codes(T3ED.check(p, 'reread', { WORK: '<div type="edition" subtype="diplomatic"><ab n="1">x</ab></div>', STATUS: 'done' })).includes('same_family_reader'), 'tiers.second resolves it');
	const q = T3ED.newProject({ witness: 'W' });
	q.phases.assemble.status = 'approved';
	q.phases.assemble.approved = { WORK: '<TEI/>', model: 'anthropic/claude-a' };
	q.models = { review: 'anthropic/claude-b' };
	const rs = T3ED.check(q, 'review', { WORK: '<div type="review"></div>', STATUS: 'done' });
	assert.ok(codes(rs).includes('same_family_reader'));
});

test('redrafts exhausted: Autopilot retries once on the next tier', async () => {
	const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));
	const U = T3ED.upgrade(P) || P;
	U.phases.publish.status = 'skipped';
	U.tiers = { cheap: 'cheap/model', middle: 'mid/model' };
	const S = 'assemble', good = Object.assign({}, U.phases[S].approved);
	delete U.phases[S].approved; U.phases[S].status = 'open';
	const bad = Object.assign({}, good, { WORK: '<TEI><teiHeader><unclosed></teiHeader></TEI>' });
	const draft = (s, guidance) => {
		const c = T3ED.startCycle(U, s, guidance);
		T3ED.receiveDraft(U, s, c, Object.keys(bad).map(k => '=== ' + k + ' ===\n' + bad[k]).join('\n\n'), { model: 'stub/model', usage: { cost: 0.01 } });
		return Promise.resolve();
	};
	const run = await T3ED.runAutopilot(U, { draft, model: 'cheap/model', redrafts: 1, from: S });
	const esc = U.autopilotLog.filter(x => x.kind === 'escalation');
	assert.equal(esc.length, 1);
	assert.equal(esc[0].model, 'mid/model');
	assert.equal(run.phases.find(x => x.stage === S).escalated.to, 'mid/model');
	assert.equal(U.models[S], 'mid/model', 'the escalated model is recorded as the phase model');
	assert.equal(run.stoppedAt, S, 'still gives up after the one retry');
});
