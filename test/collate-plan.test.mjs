import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { scripts } from './scripts.mjs';
vm.runInThisContext(fs.readFileSync(new URL('../data/schema/tei-spec.js', import.meta.url), 'utf8').replace('var T3SPEC_DATA', 'globalThis.T3SPEC_DATA'));
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const E = T3ED;

function proj() {
	const p = { phases: {}, briefs: {}, notes: [], materials: [{ id: 'R1', kind: 'image', images: [{ name: 'a.jpg' }] }] };
	E.STAGES.forEach(s => { p.phases[s] = { status: 'pending', cycles: [] }; });
	E.STAGES.slice(0, E.STAGES.indexOf('reread') + 1).forEach(s => { p.phases[s] = { status: 'approved', cycles: [{}], approved: { WORK: '<div/>' }, approvedAt: 'x' }; });
	return p;
}

test('one witness: collate and apparatus are skipped', () => {
	const p = proj();
	p.briefs.normalize = { applicable: false, reason: 'No transcription exists: Q1 was declined' };
	E.advance(p);
	assert.equal(p.phases.collate.status, 'pending');   // advance stops at the first phase to do
	p.phases.normalize.status = 'skipped'; p.phases.normalize.skippedBy = 'plan';
	['annotate', 'entities'].forEach(s => { p.phases[s].status = 'approved'; });
	E.advance(p);
	assert.equal(p.phases.collate.status, 'skipped');
	assert.equal(p.phases.apparatus.status, 'skipped');
	assert.equal(E.singleWitness({ baseline: { witnesses: [{ id: 'a' }, { id: 'b' }] } }), false);
});

test('plan skips for want of a text come back after reread', () => {
	const p = proj();
	p.phases.normalize = { status: 'skipped', cycles: [], skipReason: 'No transcription exists: Q1–Q5 were declined', approvedAt: 'y' };
	p.briefs.normalize = { applicable: false, reason: 'No transcription exists: Q1–Q5 were declined' };
	p.phases.parallels = { status: 'skipped', cycles: [], skipReason: 'No delivered sources', skippedBy: 'plan' };
	assert.deepEqual(E.reviveTextSkips(p, 'reread'), ['normalize']);
	assert.equal(p.phases.normalize.status, 'pending');
	assert.equal(p.briefs.normalize.applicable, undefined);
	assert.equal(p.phases.parallels.status, 'skipped');
});

test('after reread: no transcription and no page images in the inputs', () => {
	const p = proj();
	const inp = E.inputsFor(p, 'collate');
	assert.ok(inp.stages.includes('reread'));
	assert.ok(!inp.stages.includes('transcribe'));
	assert.deepEqual(inp.materials, [{ id: 'R1', files: [] }]);
	assert.equal(E.inputsFor(p, 'reread').materials[0].files, null);
});

test('reopening a phase the plan switched off resets its brief', () => {
	const p = proj();
	p.phases.translate = { status: 'skipped', cycles: [], skipReason: 'No reader needs it', skippedBy: 'plan' };
	p.briefs.translate = { applicable: false, reason: 'No reader needs it' };
	E.reopen(p, 'translate');
	assert.equal(p.phases.translate.status, 'active');
	assert.equal(p.briefs.translate.applicable, undefined);
	assert.match(p.briefs.translate.goal, /editor reopened/);
	p.briefs.normalize = { goal: 'keep me' };
	E.reopen(p, 'normalize');
	assert.deepEqual(p.briefs.normalize, { goal: 'keep me' });
});

test('normalize warns on abbreviations without an expansion', () => {
	const p = proj();
	const work = '<div type="edition" subtype="normalized" xml:lang="la"><ab n="1"><choice><abbr>c<am>ũ</am></abbr><expan>cum</expan></choice> <abbr>innũ</abbr> <choice><abbr>oculor\'</abbr></choice></ab></div>';
	const w = E.check(p, 'normalize', { WORK: work, STATUS: 'done' }).filter(c => c.code === 'unexpanded');
	assert.equal(w.length, 1);
	assert.match(w[0].msg, /^2 abbreviation/);
});

test('phaseModel: per-phase override, independent falls back to reread', async () => {
	const T = E;
	const p = {};
	assert.equal(T.phaseModel(p, 'transcribe'), '');
	T.setPhaseModel(p, 'reread', ' google/gemini-3.8-flash ');
	assert.equal(T.phaseModel(p, 'reread'), 'google/gemini-3.8-flash');
	assert.equal(T.phaseModel(p, 'independent'), 'google/gemini-3.8-flash');
	T.setPhaseModel(p, 'transcribe', 'THREAD3 key: api.example.com');
	assert.equal(T.phaseModel(p, 'transcribe'), '');
	p.models.transcribe = 'THREAD3 key: x';
	assert.equal(T.phaseModel(p, 'transcribe'), '');
	T.setPhaseModel(p, 'reread', '');
	assert.equal(T.phaseModel(p, 'reread'), '');
});

test('tokenCap reads the output limit a provider refused', () => {
	const src = fs.readFileSync(new URL('../js/thread3-llm.js', import.meta.url), 'utf8');
	const ctx = { window: {}, location: { origin: '' }, sessionStorage: { getItem() { return null; }, setItem() {} }, localStorage: { getItem() { return null; }, setItem() {} }, console };
	ctx.window = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
	const L = ctx.T3LLM;
	assert.equal(L.tokenCap('Unable to submit request because it has a maxOutputTokens value of 128000 but the supported range is from 1 (inclusive) to 65537 (exclusive).'), 65536);
	assert.equal(L.tokenCap('max_tokens: 128000 > 64000, which is the maximum allowed number of output tokens'), 64000);
	assert.equal(L.tokenCap('max_tokens must be at most 64000'), 64000);
	assert.equal(L.tokenCap('HTTP 400: `max_tokens` must be less than or equal to `16384`, the maximum value for `max_tokens` is less than the `context_window` for this model'), 16384);
	assert.equal(L.partText([{ type: 'text', text: 'ab' }, { type: 'reasoning', text: 'x' }, 'c']), 'abc');
	assert.equal(L.partText({ type: 'text', text: 'q' }) + L.partText(null) + L.partText('r'), 'qr');
	assert.equal(L.tokenCap('quota exceeded'), 0);
	// a used-up quota, as opposed to a brief rate limit
	const now = Date.parse('2026-12-03T12:00:00Z');
	assert.equal(L.quotaWait('Rate limit, slow down', 429, 5, now), null);
	assert.equal(L.quotaWait('Bad request', 400, 0, now), null);
	assert.deepEqual({ ...L.quotaWait('You exceeded your current quota. Please try again in 4m30s.', 429, 0, now) }, { waitMs: 270000 });
	assert.deepEqual({ ...L.quotaWait('Daily limit reached; resets at 2026-12-04T00:00:00Z', 429, 0, now) }, { waitMs: 12 * 3600e3 });
	assert.deepEqual({ ...L.quotaWait('Too many requests', 429, 600, now) }, { waitMs: 600000 });
	assert.deepEqual({ ...L.quotaWait('Insufficient credits', 402, 0, now) }, { waitMs: null });
	assert.deepEqual({ ...L.quotaWait('The provider reported: quota exhausted for this plan', undefined, 0, now) }, { waitMs: null });
});

test('transcribe and reread are flagged for expanding or correcting', () => {
	const p = proj();
	const bad = '<div type="edition"><ab n="1"><choice><abbr>q<am>̄</am></abbr><expan>que</expan></choice> d<ex>omin</ex>us <reg>et</reg></ab></div>';
	const good = '<div type="edition"><ab n="1"><abbr>q<am>̄</am></abbr> ⁊ <unclear>x</unclear></ab></div>';
	['transcribe', 'reread'].forEach(s => {
		assert.ok(E.check(p, s, { WORK: bad, STATUS: 'done' }).some(c => c.code === 'interpreted'), s);
		assert.ok(!E.check(p, s, { WORK: good, STATUS: 'done' }).some(c => c.code === 'interpreted'), s);
	});
	assert.ok(!E.check(p, 'normalize', { WORK: bad, STATUS: 'done' }).some(c => c.code === 'interpreted'));
});
