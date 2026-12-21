/*
	js/edition/drafter.js: a draft as jobs, the same for the page and the
	CLI. Reread with images reads each page blind first; the page's reading
	adjudicates it; the replies join into one draft. The CLI writes one task
	folder per job and records the draft when every job is in.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT } from './scripts.mjs';
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const skill = { common: '', stages: Object.fromEntries(T3ED.STAGES.map(s => [s, s])) };
const reply = (n, w) => `=== WORK ===\n<div type="edition" subtype="diplomatic"><pb n="${n}"/><lb n="1"/>${w}</div>\n=== REQUESTS ===\n[]\n=== STATUS ===\ndone`;
function twoPages() {
	const p = T3ED.newProject({ witness: 'W', section: 'pp. 1–2' });
	T3ED.addMaterial(p, { kind: 'image', label: 'pages', images: [{ name: 'p1.png', url: 'data:image/png;base64,iVBORw0KGgo=' }, { name: 'p2.png', url: 'data:image/png;base64,iVBORw0KGgo=' }] });
	return p;
}

test('a page-by-page draft is one job per page; Reread reads each blind first', () => {
	const p = twoPages();
	assert.deepEqual(T3ED.planDraft(p, 'transcribe').jobs.map(j => j.key), ['p1', 'p2']);
	const plan = T3ED.planDraft(p, 'reread');
	assert.deepEqual(plan.jobs.map(j => j.key + ':' + (j.dependsOn || '')), ['p1-blind:', 'p1:p1-blind', 'p2-blind:', 'p2:p2-blind']);
	assert.deepEqual(T3ED.readyJobs(plan, {}).map(j => j.key), ['p1-blind', 'p2-blind']);
	assert.throws(() => T3ED.draftPrompt(p, 'reread', skill, plan.jobs[1], {}, {}), /waits for p1-blind/);
	const replies = { 'p1-blind': reply(1, 'blindA'), 'p2-blind': reply(2, 'blindB') };
	const pr = T3ED.promptToText(T3ED.draftPrompt(p, 'reread', skill, plan.jobs[1], {}, replies));
	assert.match(pr, /blindA/);
	assert.doesNotMatch(pr, /blindB/);
	assert.throws(() => T3ED.finishDraft(plan, replies), /missing for p1, p2/);
	Object.assign(replies, { p1: reply(1, 'αβ'), p2: reply(2, 'γδ') });
	const fin = T3ED.finishDraft(plan, replies);
	assert.match(T3ED.parseBlocks(fin.text).WORK, /αβ[\s\S]*γδ/);
	assert.match(fin.independent, /blindA[\s\S]*blindB/);
	assert.equal(fin.pageReplies.length, 2);
});

test('a kept page gets no job and its reply is joined in its place', () => {
	const p = twoPages(), keep = [reply(1, 'kept'), null];
	const plan = T3ED.planDraft(p, 'transcribe', { keep });
	assert.deepEqual(plan.jobs.map(j => j.key), ['p2']);
	assert.match(T3ED.finishDraft(plan, { p2: reply(2, 'new') }, keep).text, /kept[\s\S]*new/);
});

test('the CLI writes a task per job, then the jobs that waited, then records the draft', () => {
	fs.mkdirSync(path.join(ROOT, 'scratch'), { recursive: true });
	const dir = fs.mkdtempSync(path.join(ROOT, 'scratch', 'cli-drafter-'));
	try {
		fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(twoPages()));
		const run = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8', stdio: 'pipe' });
		const td = path.join(dir, 'tasks', 'reread-1');
		const answer = (k, text) => { fs.writeFileSync(path.join(td, k, 'reply.md'), text); fs.writeFileSync(path.join(td, k, 'run.json'), '{"harness":"test","model":"m"}'); };
		assert.match(run('prepare', dir, 'reread'), /4 jobs[\s\S]*p1-blind[\s\S]*p2-blind/);
		assert.ok(!fs.existsSync(path.join(td, 'p1')));
		// the same prompt the page would send
		const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
		const plan = T3ED.planDraft(p, 'reread');
		assert.match(fs.readFileSync(path.join(td, 'p1-blind', 'prompt.md'), 'utf8'), new RegExp(T3ED.draftPrompt(p, 'reread', skill, plan.jobs[0]).system.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
		answer('p1-blind', reply(1, 'blindA'));
		assert.match(run('ingest', dir, 'reread'), /1 of 4 jobs in[\s\S]*p1\n[\s\S]*p2 \(waits for p2-blind\)/);
		assert.match(fs.readFileSync(path.join(td, 'p1', 'prompt.md'), 'utf8'), /blindA/);
		answer('p2-blind', reply(2, 'blindB')); run('ingest', dir, 'reread');
		answer('p1', reply(1, 'αβ')); answer('p2', reply(2, 'γδ'));
		assert.match(run('ingest', dir, 'reread'), /Draft of reread \(cycle 1\) recorded/);
		const c = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).phases.reread.cycles[0];
		assert.match(c.blocks.WORK, /αβ[\s\S]*γδ/);
		assert.match(c.independent, /blindA[\s\S]*blindB/);
		assert.equal(c.pages, 2);
		assert.equal(c.jobReplies, undefined);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
