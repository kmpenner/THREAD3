/*
	Tests for js/edition/autopilot.js: machine approval,
	the unreviewed publication, and the loop with a stub model.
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
// the upgraded sample: every phase approved, Publish still open; it is set aside (skipped) so Assemble is the last phase
const sample = () => {
	const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));
	const U = T3ED.upgrade(P) || P;
	U.phases.publish.status = 'skipped';
	return U;
};
const S = 'assemble';

// put the approved blocks of a phase back as a fresh draft, as a stub model would return them
function redraftAs(P, s, blocks) {
	const ph = P.phases[s];
	delete ph.approved; ph.status = 'open';
	const text = Object.keys(blocks).map(k => '=== ' + k + ' ===\n' + blocks[k]).join('\n\n');
	const c = T3ED.startCycle(P, s, '');
	T3ED.receiveDraft(P, s, c, text, { model: 'stub/model', usage: { cost: 0.01, total_tokens: 10 } });
}

test('machine approval marks the phase and a human approval clears it', () => {
	const P = sample();
	const b = Object.assign({}, P.phases[S].approved);
	redraftAs(P, S, b);
	T3ED.machineApprove(P, S, 'stub/model');
	assert.equal(P.phases[S].status, 'approved');
	assert.equal(P.phases[S].approvedBy, 'autopilot');
	assert.ok(T3ED.isMachineApproved(P, S));
	assert.ok(T3ED.isUnreviewed(P));
	assert.ok(T3ED.approvedWork(P, S) !== null, 'downstream sees machine-approved work');
	T3ED.approve(P, S);
	assert.equal(P.phases[S].approvedBy, undefined);
	assert.equal(T3ED.isUnreviewed(P), false);
});

test('a publication with a machine-approved phase is marked unreviewed', () => {
	const P = sample();
	assert.doesNotMatch(T3ED.publication(P).xml, /unreviewed/);
	redraftAs(P, S, Object.assign({}, P.phases[S].approved));
	T3ED.machineApprove(P, S, 'stub/model');
	const x = T3ED.publication(P).xml;
	assert.match(x, /<revisionDesc[^>]*status="unreviewed"/);
	assert.match(x, /Produced by Autopilot with stub\/model on \d{4}-\d\d-\d\d; not reviewed by an editor\./);
	assert.match(x, /<respStmt xml:id="autopilot">.*stub\/model/);
	assert.match(x, /<change[^>]*n="assemble"[^>]*who="#autopilot"/);
	new DOMParser().parseFromString(x.replace(/^<\?xml[^>]*>\s*/, ''), 'application/xml');
	T3ED.approve(P, S);
	assert.doesNotMatch(T3ED.publication(P).xml, /unreviewed|respStmt xml:id="autopilot"/);
});

test('redraft guidance, excerpt and outcome', () => {
	const checks = [{ level: 'error', code: 'xml', msg: 'Not well-formed', line: 3 }, { level: 'warning', code: 'w', msg: 'meh' }];
	const g = T3ED.redraftGuidance(checks);
	assert.match(g, /\[xml\] Not well-formed \(line 3\)/);
	assert.doesNotMatch(g, /meh/);
	const ex = T3ED.autopilotExcerpt(Array.from({ length: 20 }, (_, i) => 'line' + (i + 1)).join('\n'), checks);
	assert.match(ex, /^1: line1\n2: line2\n3: line3\n4: line4\n5: line5$/);
	assert.ok(T3ED.autopilotExcerpt('x'.repeat(5000), []).length <= 2001);
	const e = { errors: [{ code: 'xml' }] };
	assert.equal(T3ED.autopilotOutcome(e, []), 'fixed');
	assert.equal(T3ED.autopilotOutcome(e, [{ level: 'error', code: 'xml' }]), 'persisted');
	assert.equal(T3ED.autopilotOutcome(e, [{ level: 'error', code: 'other' }]), 'new errors');
});

// a project with only the last phase left: the stub returns bad then good drafts
function loopProject() {
	const P = sample();
	const good = Object.assign({}, P.phases[S].approved);
	delete P.phases[S].approved; P.phases[S].status = 'open';
	return { P, good };
}
function stubDraft(P, replies) {
	let n = 0;
	return (s, guidance) => {
		const blocks = replies[Math.min(n++, replies.length - 1)];
		const c = T3ED.startCycle(P, s, guidance);
		T3ED.receiveDraft(P, s, c, Object.keys(blocks).map(k => '=== ' + k + ' ===\n' + blocks[k]).join('\n\n'), { model: 'stub/model', usage: { cost: 0.01 } });
		return Promise.resolve();
	};
}

test('errors trigger a logged redraft; the fixed draft is machine-approved', async () => {
	const { P, good } = loopProject();
	const bad = Object.assign({}, good, { WORK: '<TEI><teiHeader><unclosed></teiHeader></TEI>' });
	const draft = stubDraft(P, [bad, good]);
	const run = await T3ED.runAutopilot(P, { draft, model: 'stub/model', from: S });
	assert.equal(run.stoppedAt, null, run.reason);
	assert.ok(T3ED.isMachineApproved(P, S));
	assert.equal(P.autopilotLog.length, 1);
	const e = P.autopilotLog[0];
	assert.equal(e.phase, S); assert.equal(e.attempt, 1); assert.equal(e.run, run.id);
	assert.ok(e.errors.length && e.errors[0].code !== undefined);
	assert.match(e.guidance, /Fix these problems/);
	assert.equal(e.outcome, 'fixed');
	const rep = T3ED.autopilotReport(P);
	assert.equal(rep.summary[0].phase, S);
	assert.equal(rep.summary[0].fixRate, 1);
	assert.equal(T3ED.autopilotJSONL(P.autopilotLog).trim().split('\n').length, 1);
});

test('hitting the redraft cap stops without approving', async () => {
	const { P, good } = loopProject();
	const bad = Object.assign({}, good, { WORK: '<TEI><teiHeader><unclosed></teiHeader></TEI>' });
	const run = await T3ED.runAutopilot(P, { draft: stubDraft(P, [bad]), redrafts: 2, from: S });
	assert.equal(run.stoppedAt, S);
	assert.match(run.reason, /after 2 redrafts/);
	assert.notEqual(P.phases[S].status, 'approved');
	assert.equal(P.autopilotLog.length, 3);
	assert.equal(P.autopilotLog[2].outcome, 'gave_up');
});

test('human-approved phases are kept, and an unfillable request is declined', async () => {
	const { P, good } = loopProject();
	const calls = [];
	const draft = (s, g) => {
		calls.push(s);
		const r = stubDraft(P, [good])(s, g);
		P.requests.push({ id: 'Q99', stage: s, need: 'a better scan', why: '', status: 'open' });
		return r;
	};
	const run = await T3ED.runAutopilot(P, { draft, fill: () => Promise.resolve({ blocked: true, source: 'example.org' }) });
	assert.deepEqual(calls, ['assemble'], 'only the open phase is drafted');
	assert.ok(run.phases.filter(p => p.kept).length > 5);
	const q = P.requests.find(r => r.id === 'Q99');
	assert.equal(q.status, 'declined');
	assert.equal(q.reply, T3ED.AUTOPILOT_DECLINE);
	assert.equal(run.phases.find(p => p.stage === S).declined[0].blocked, true);
});

test('a filled request adds the material and redrafts once', async () => {
	const { P, good } = loopProject();
	let n = 0;
	const draft = (s, g) => {
		const r = stubDraft(P, [good])(s, g);
		if (!n++) P.requests.push({ id: 'Q98', stage: s, need: 'folio 2r', why: '', status: 'open' });
		return r;
	};
	const run = await T3ED.runAutopilot(P, { draft, from: S,
		fill: () => Promise.resolve({ source: 'https://iiif.example/manifest', material: { kind: 'image', label: 'f. 2r', images: [{ name: '2r', url: 'https://iiif.example/2r.jpg' }] } }) });
	assert.equal(n, 2, 'one redraft after filling');
	const q = P.requests.find(r => r.id === 'Q98');
	assert.equal(q.status, 'fulfilled');
	assert.ok(T3ED.inputsFor(P, S).materials.some(m => m.id === q.material), 'the supplied material reaches the redraft');
	assert.match(q.reply, /Supplied by Autopilot from https:\/\/iiif\.example/);
	assert.equal(P.materials.find(m => m.id === q.material).label, 'f. 2r');
	assert.ok(T3ED.isMachineApproved(P, S));
	assert.equal(run.phases.find(p => p.stage === S).filled.length, 1);
});

test('the spending cap stops the run before drafting', async () => {
	const { P, good } = loopProject();
	const run = await T3ED.runAutopilot(P, { draft: stubDraft(P, [good]), cap: 0, from: S });
	assert.match(run.reason, /Spending cap/);
	assert.equal(P.phases[S].cycles.filter(c => c.model === 'stub/model').length, 0);
});

test('the sample assembles cleanly, and a sameAs with two URIs is an error', () => {
	const P = sample();
	const errs = (s, b) => T3ED.check(P, s, b).filter(c => c.level === 'error');
	const ent = Object.assign({}, P.phases.entities.approved);
	assert.doesNotMatch(ent.WORK, /sameAs="[^"\s]+\s+[^"]/);
	ent.WORK = ent.WORK.replace(/sameAs="([^"]+)"/, 'sameAs="$1 https://example.org/x"');
	assert.ok(errs('entities', ent).some(c => c.code === 'sameas_multi'));
});

// a draft call that fails with a used-up quota the first time, as draft.js records it
function quotaThenGood(P, good, resetInMs, fails = 1) {
	const ok = stubDraft(P, [good]);
	let n = 0;
	return (s, g) => {
		if (n++ < fails) { P.phases[s].lastFailure = { error: 'The model call failed. quota used up', quota: { resetAt: resetInMs == null ? null : new Date(Date.now() + resetInMs).toISOString() } }; return Promise.resolve(); }
		return ok(s, g);
	};
}

test('a quota that resets soon is waited out and the call made again', async () => {
	const { P, good } = loopProject();
	const states = [];
	const run = await T3ED.runAutopilot(P, { draft: quotaThenGood(P, good, 1000), from: S, sleep: () => Promise.resolve(),
		progress: (s, st) => states.push(st) });
	assert.equal(run.stoppedAt, null, run.reason);
	assert.ok(T3ED.isMachineApproved(P, S));
	assert.ok(states.includes('paused'));
	const q = P.autopilotLog.filter(e => e.kind === 'quota');
	assert.equal(q.length, 1); assert.equal(q[0].outcome, 'waited');
	assert.equal(run.phases[0].pauses.length, 1);
	assert.ok(T3ED.autopilotReport(P).summary.some(r => r.code === 'quota'));
});

test('a quota naming no reset is tried again after 1, 2 and 4 minutes', async () => {
	const { P, good } = loopProject();
	const slept = [];
	const run = await T3ED.runAutopilot(P, { draft: quotaThenGood(P, good, null, 2), from: S, sleep: ms => { slept.push(ms); return Promise.resolve(); } });
	assert.equal(run.stoppedAt, null, run.reason);
	assert.deepEqual(P.autopilotLog.filter(e => e.kind === 'quota').map(e => e.outcome), ['waited (no reset named)', 'waited (no reset named)']);
	assert.equal(slept.reduce((a, b) => a + b, 0), 60000 + 5000 + 120000 + 5000);
});

test('a quota with no near reset pauses the run at that phase', async () => {
	const { P, good } = loopProject();
	const run = await T3ED.runAutopilot(P, { draft: quotaThenGood(P, good, null, 99), from: S, sleep: () => Promise.resolve() });
	assert.equal(run.stoppedAt, S);
	assert.match(run.reason, /^Paused: the model's quota is used up\. .*resume/i);
	assert.deepEqual(run.paused, { stage: S, resetAt: null });
	assert.notEqual(P.phases[S].status, 'approved');
	assert.equal(P.autopilotLog.filter(e => e.kind === 'quota').pop().outcome, 'paused');
	const run2 = await T3ED.runAutopilot(P, { draft: quotaThenGood(P, good, 3 * 3600e3), from: S, sleep: () => Promise.resolve() });
	assert.match(run2.reason, /until /);
});

test('pilot gate: valid TEI is not enough when most lines are unclear', () => {
	const P = sample();
	const page = (body) => '=== WORK ===\n<div type="edition"><ab n="1"><pb n="2r"/>' + body + '</ab></div>\n=== STATUS ===\ndone';
	const good = T3ED.pilotGate(P, 'transcribe', page('<lb n="1"/>in principio <lb n="2"/>erat <unclear>uer</unclear>bum <lb n="3"/>et uerbum'));
	assert.equal(good.ok, true, good.reasons.join('; '));
	const murky = T3ED.pilotGate(P, 'transcribe', page('<lb n="1"/><unclear>xx</unclear> <lb n="2"/><gap reason="illegible"/> <lb n="3"/>erat'));
	assert.equal(murky.ok, false);
	assert.match(murky.reasons.join(), /67% of lines/);
	assert.equal(T3ED.pilotGate(P, 'transcribe', page('<lb n="1"/><abbr>q<am>̄</am></abbr>')).ok, true);
	assert.equal(T3ED.pilotGate(P, 'transcribe', '=== WORK ===\n<div><ab><lb n="1"/>a</div>').ok, false);
});

test('the ladder drafts a pilot page, climbs on failure and sets the phase model', async () => {
	const P = sample();
	P.phases.transcribe.status = 'open'; delete P.phases.transcribe.approvedBy;
	const parts = globalThis.T3ED_PARTS, pages0 = parts.pages;
	parts.pages = (p, s) => s === 'transcribe' ? [1, 2, 3].map(i => ({ id: 'R1', file: i + '.jpg', index: i, total: 3 })) : [];
	try {
		const tried = [];
		const run = await T3ED.runAutopilot(P, {
			model: 'base', from: 'transcribe', cap: 5, ladder: ['cheap', 'mid', 'top'],
			pilot: (s, m, pg) => { tried.push(m + ':' + pg.file); return { cost: 0.01, text: m === 'cheap' ? '=== WORK ===\n<div><ab><lb n="1"/><gap reason="illegible"/></ab></div>' : '=== WORK ===\n<div type="edition"><ab n="1"><lb n="1"/>et uerbum</ab></div>' }; },
			draft: () => Promise.reject(new Error('stop here'))
		});
		assert.deepEqual(tried, ['cheap:2.jpg', 'mid:2.jpg']);
		const rec = run.phases.find(r => r.stage === 'transcribe');
		assert.equal(rec.pilot.model, 'mid');
		assert.equal(T3ED.phaseModel(P, 'transcribe'), 'mid');
		assert.ok(run.spent >= 0.02);
		assert.deepEqual(T3ED.autopilotReport(P).log.filter(e => e.kind === 'pilot').map(e => e.outcome), ['failed', 'chosen']);
	} finally { parts.pages = pages0; }
});

test('the ladder refuses a full draft the pilot page says would pass the cap', async () => {
	const P = sample();
	P.phases.transcribe.status = 'open'; delete P.phases.transcribe.approvedBy;
	const parts = globalThis.T3ED_PARTS, pages0 = parts.pages;
	parts.pages = (p, s) => s === 'transcribe' ? Array.from({ length: 13 }, (_, i) => ({ id: 'R1', file: i + '.jpg', index: i + 1, total: 13 })) : [];
	try {
		let drafted = false;
		const run = await T3ED.runAutopilot(P, {
			model: 'base', from: 'transcribe', cap: 5, ladder: ['cheap', 'dear'],
			pilot: (s, m) => ({ cost: m === 'dear' ? 1.2 : 0.01, text: m === 'cheap' ? '' : '=== WORK ===\n<div type="edition"><ab n="1"><lb n="1"/>et uerbum</ab></div>' }),
			draft: () => { drafted = true; return Promise.resolve(); }
		});
		assert.equal(drafted, false);
		assert.equal(run.stoppedAt, 'transcribe');
		assert.match(run.reason, /all 13 pages with dear would cost about \$15\.60/);
	} finally { parts.pages = pages0; }
});

test('no credits on the pilot page pauses the run rather than failing the model', async () => {
	const P = sample();
	P.phases.transcribe.status = 'open'; delete P.phases.transcribe.approvedBy;
	const parts = globalThis.T3ED_PARTS, pages0 = parts.pages;
	parts.pages = (p, s) => s === 'transcribe' ? [1, 2, 3].map(i => ({ id: 'R1', file: i + '.jpg' })) : [];
	try {
		const tried = [];
		const run = await T3ED.runAutopilot(P, { from: 'transcribe', ladder: ['a', 'b'], pilot: (s, m) => { tried.push(m); return Promise.reject(new Error('Insufficient credits. Add more')); }, draft: () => Promise.resolve() });
		assert.deepEqual(tried, ['a']);
		assert.equal(run.paused.stage, 'transcribe');
		assert.match(run.reason, /^Paused on the pilot page/);
	} finally { parts.pages = pages0; }
});

test('an old project\'s filled requests count as fulfilled', () => {
	const p = { phases: {}, briefs: {}, notes: [], materials: [], requests: [{ id: 'Q1', status: 'filled', material: 'R2', stage: 'transcribe' }] };
	T3ED.STAGES.forEach(s => { p.phases[s] = { status: 'pending', cycles: [] }; });
	T3ED.upgrade(p);
	assert.equal(p.requests[0].status, 'fulfilled');
});
