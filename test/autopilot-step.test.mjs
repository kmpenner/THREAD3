/*
	Autopilot one step at a time (js/edition/autopilot-step.js) against the
	page's runAutopilot: the same stub replies give the same decisions, log and
	project. And the CLI's autopilot commands over a project directory.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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
const S = 'assemble';
function loopProject() {
	const P = T3ED.upgrade(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8')));
	P.phases.publish.status = 'skipped';
	const good = Object.assign({}, P.phases[S].approved);
	delete P.phases[S].approved; P.phases[S].status = 'open';
	return { P, good };
}
const text = blocks => Object.keys(blocks).map(k => '=== ' + k + ' ===\n' + blocks[k]).join('\n\n');
const BAD = good => Object.assign({}, good, { WORK: '<TEI><teiHeader><unclosed></teiHeader></TEI>' });

/*
	A scenario: replies (blocks per draft), a request the first draft makes,
	and whether it can be filled. Run by the page and by the step functions.
*/
function scenario(o) {
	const { P, good } = loopProject(), replies = o.replies(good);
	let n = 0;
	const draftOnce = (s, guidance) => {
		const c = T3ED.startCycle(P, s, guidance);
		T3ED.receiveDraft(P, s, c, text(replies[Math.min(n, replies.length - 1)]), { model: 'stub/model' });
		if (o.request && !n) P.requests.push({ id: 'Q98', stage: s, need: 'folio 2r', why: '', status: 'open' });
		n++;
	};
	const material = { kind: 'image', label: 'f. 2r', images: [{ name: '2r', url: 'https://iiif.example/2r.jpg' }], provenance: 'https://iiif.example/manifest' };
	return { P, draftOnce, material, drafts: () => n };
}
async function byPage(o) {
	const x = scenario(o);
	const run = await T3ED.runAutopilot(x.P, { draft: (s, g) => { x.draftOnce(s, g); return Promise.resolve(); }, from: S, redrafts: o.redrafts, model: 'stub/model',
		fill: () => Promise.resolve(o.fillable ? { source: 'https://iiif.example/manifest', material: x.material } : null) });
	return { P: x.P, drafts: x.drafts(), stopped: run.stoppedAt };
}
function byStep(o) {
	const x = scenario(o);
	T3ED.autopilotStart(x.P, { from: S, redrafts: o.redrafts, model: 'stub/model', harness: 'test' });
	let a, guard = 0;
	while ((a = T3ED.autopilotNext(x.P)).do !== 'stop' && guard++ < 20) {
		if (a.do === 'draft') { x.draftOnce(a.stage, a.guidance); T3ED.autopilotApplyDraft(x.P); }
		else if (a.do === 'fill') {
			if (o.fillable) T3ED.addMaterial(x.P, Object.assign({ request: 'Q98', foundBy: 'agent' }, x.material));
			T3ED.autopilotApplyFill(x.P, {});
		}
		else throw new Error('unexpected ' + a.do);
	}
	return { P: x.P, drafts: x.drafts(), stopped: x.P.autopilotRuns[x.P.autopilotRuns.length - 1].stoppedAt, action: a };
}
// what both must agree on
const decisions = r => ({
	drafts: r.drafts, stopped: r.stopped,
	statuses: T3ED.STAGES.map(s => r.P.phases[s].status + (r.P.phases[s].approvedBy ? '/' + r.P.phases[s].approvedBy : '')),
	log: r.P.autopilotLog.map(e => ({ phase: e.phase, attempt: e.attempt, outcome: e.outcome, codes: e.errors.map(c => c.code), guidance: e.guidance })),
	requests: r.P.requests.map(q => q.id + ':' + q.status),
	guidance: r.P.phases[S].cycles.map(c => c.guidance || ''),
	unreviewed: T3ED.isUnreviewed(r.P)
});

const SCENARIOS = {
	'a redraft fixes the errors': { replies: g => [BAD(g), g] },
	'the redraft limit is reached': { replies: g => [BAD(g)], redrafts: 2 },
	'an unfillable request is declined': { replies: g => [g], request: true },
	'a filled request redrafts once': { replies: g => [g], request: true, fillable: true }
};
for (const [name, o] of Object.entries(SCENARIOS)) {
	test('parity: ' + name, async () => {
		const page = await byPage(o), step = byStep(o);
		assert.deepEqual(decisions(step), decisions(page));
	});
}

test('the step run drops to interactive at the redraft limit, and then hands out nothing', () => {
	const r = byStep({ replies: g => [BAD(g)], redrafts: 1 });
	assert.equal(r.action.mode, 'interactive');
	assert.match(r.action.why, /after 1 redrafts/);
	assert.equal(r.P.autopilot.mode, 'interactive');
	assert.equal(r.P.autopilot.by, 'autopilot');
	assert.equal(T3ED.autopilotNext(r.P).do, 'stop');
	assert.throws(() => T3ED.autopilotApplyDraft(r.P), /not on Autopilot/);
});

test('a failed pilot page drops to interactive; a good one leads to the draft', () => {
	// the sample has one page; three stand-in pages give Transcribe a pilot page (the middle one)
	const E = globalThis.T3ED_PARTS, pages = E.pages;
	E.pages = (p, s) => s === 'transcribe' ? [1, 2, 3].map(n => ({ id: 'M1', file: n + '.jpg' })) : pages(p, s);
	try {
		const fresh = () => {
			const P = T3ED.upgrade(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8')));
			delete P.phases.transcribe.approved; P.phases.transcribe.status = 'open';
			T3ED.autopilotStart(P, { from: 'transcribe' });
			return { P };
		};
		let { P } = fresh();
		let a = T3ED.autopilotNext(P);
		assert.deepEqual([a.do, a.page.file], ['pilot', '2.jpg']);
		assert.equal(T3ED.autopilotPilotPage(P, a).file, '2.jpg');
		a = T3ED.autopilotApplyPilot(P, { text: '=== WORK ===\n', model: 'm' });
		assert.equal(a.do, 'stop');
		assert.match(a.why, /pilot page \(M1\/2\.jpg\) did not pass/);
		assert.equal(P.autopilot.mode, 'interactive');
		assert.equal(P.autopilotLog[0].outcome, 'failed');
		const f = fresh(); P = f.P;
		T3ED.autopilotNext(P);
		a = T3ED.autopilotApplyPilot(P, { text: '=== WORK ===\n<ab><lb n="1"/>λουσασθε καθαροι\n<lb n="2"/>γενεσθε αφελετε\n<lb n="3"/>τας πονηριας</ab>', model: 'good/model' });
		assert.deepEqual([a.do, a.stage, a.previous], ['draft', 'transcribe', false], JSON.stringify(P.autopilotLog));
		assert.equal(P.autopilotRuns.at(-1).phases.at(-1).pilot.model, 'good/model');
	} finally { E.pages = pages; }
});

test('cli: autopilot start, next, ingest approves; status reports it', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3ap-'));
	try {
		const P = T3ED.upgrade(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8')));
		P.phases.publish.status = 'skipped';
		const O = 'orient', good = Object.assign({}, P.phases[O].approved);
		delete P.phases[O].approved; P.phases[O].status = 'open';
		fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(P));
		const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });
		cli('autopilot', dir, 'start', '--from', O);
		let out = cli('autopilot', dir, 'next');
		const a = JSON.parse(/^ACTION (.*)$/m.exec(out)[1]);
		assert.equal(a.do, 'draft'); assert.equal(a.stage, O);
		const td = path.join(dir, 'tasks', `${O}-${a.cycle}`);
		assert.ok(fs.existsSync(path.join(td, 'prompt.md')));
		assert.match(cli('autopilot', dir, 'next'), /is prepared/, 'asking again does not make another cycle');
		fs.writeFileSync(path.join(td, 'reply.md'), text(good));
		fs.writeFileSync(path.join(td, 'run.json'), JSON.stringify({ harness: 'test', model: 'stub' }));
		cli('autopilot', dir, 'ingest');
		out = cli('autopilot', dir, 'next');
		assert.match(out, /ACTION \{"do":"fill"/, 'the draft asks for material: a fill action');
		cli('autopilot', dir, 'ingest', '--decline', 'Q1=not in an open source');
		out = cli('autopilot', dir, 'next');
		assert.match(out, /STOP \(interactive\): Autopilot finished/);
		const Q = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
		assert.equal(Q.phases[O].approvedBy, 'autopilot');
		assert.match(Q.requests.find(r => r.id === 'Q1').reply, /not in an open source/);
		assert.ok(Q.requests.filter(r => r.stage === O).every(r => r.status !== 'open'));
		assert.match(cli('autopilot', dir, 'status'), /orient\s+machine-approved after 1 draft/);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the run report lists materials a machine found, for the editor to check', () => {
	const p = { materials: [{ id: 'M1', kind: 'text' }, { id: 'M2', kind: 'text', request: 'Q1', foundBy: 'agent', provenance: 'https://e-codices.ch/x' }] };
	assert.deepEqual(T3ED.autopilotFound(p), [{ id: 'M2', request: 'Q1', foundBy: 'agent', provenance: 'https://e-codices.ch/x', label: 'text' }]);
});

test('cli: Autopilot keeps a later stage left stale by its start when only the validator has not run, and validates a redrafted Assemble', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3ap-'));
	try {
		const P = T3ED.upgrade(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8')));
		P.phases.publish.status = 'skipped';
		// with no stored tei_all result: tei_pending alone does not force the stale Assemble to be redrafted
		delete P.validation;
		const C = 'commentary', good = Object.assign({}, P.phases[C].approved);
		// the editor reopened Commentary, which leaves the approved Assemble stale
		T3ED.reopen(P, C);
		fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(P));
		const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });
		cli('autopilot', dir, 'start', '--from', C);
		const a = JSON.parse(/^ACTION (.*)$/m.exec(cli('autopilot', dir, 'next'))[1]);
		const td = path.join(dir, 'tasks', `${C}-${a.cycle}`);
		fs.writeFileSync(path.join(td, 'reply.md'), text(good));
		fs.writeFileSync(path.join(td, 'run.json'), JSON.stringify({ harness: 'test', model: 'stub' }));
		cli('autopilot', dir, 'ingest');
		assert.match(cli('autopilot', dir, 'next'), /Autopilot finished/);
		// reopened, Assemble is drafted
		cli('reopen', dir, 'assemble', '--why', 'test');
		cli('autopilot', dir, 'start', '--from', 'assemble');
		const b = JSON.parse(/^ACTION (.*)$/m.exec(cli('autopilot', dir, 'next'))[1]);
		assert.equal(b.do, 'draft'); assert.equal(b.stage, 'assemble');
		// the checks it prints come after the tei_all validation, so none says it is still to run
		const ad = path.join(dir, 'tasks', `assemble-${b.cycle}`);
		fs.writeFileSync(path.join(ad, 'reply.md'), text(P.phases.assemble.approved));
		fs.writeFileSync(path.join(ad, 'run.json'), JSON.stringify({ harness: 'test', model: 'stub' }));
		const out = cli('autopilot', dir, 'ingest');
		assert.doesNotMatch(out, /Not yet validated/);
		assert.match(cli('autopilot', dir, 'next'), /Autopilot finished/);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
