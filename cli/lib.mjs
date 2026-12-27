/*
	cli/lib.mjs - shared loading and helpers for the THREAD3 CLI commands
	(cli/thread3.mjs is the entry point; commands-*.mjs hold the handlers).
	Split from thread3.mjs in the Phase A modularization, verbatim moves.
*/
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
import { createInterface } from 'node:readline';
import { ROOT, scripts } from '../test/scripts.mjs';
import { cutStrips } from './strips.mjs';

globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } })
			.parseFromString(src, type);
	}
};
globalThis.window = globalThis;
for (const f of scripts(['vmr-collate', 'thread3-baseline', 'thread3-tools', 'thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED } = globalThis;
// the stage's effort tier and, from the editor's own git-ignored .thread3/models.json, the model each harness maps it to
function tierOf(p, stage) {
	const effort = T3ED.effortOf(p, stage);
	let map = {};
	try { map = JSON.parse(fs.readFileSync(path.join(ROOT, '.thread3/models.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw new Error(`.thread3/models.json: ${e.message}`); }
	const models = {};
	for (const [h, tiers] of Object.entries(map)) if (h[0] !== '_' && tiers && tiers[effort]) models[h] = tiers[effort];
	return { effort, models };
}
function tierLine(t) {
	const m = Object.entries(t.models).map(([h, x]) => `${h}: ${x}`).join('; ');
	return `Effort: ${t.effort}. ${m ? `Model for this tier: ${m}.` : 'No model mapped for this tier: draft with the session\'s model.'}`;
}
const skill = () => T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const projectFile = dir => path.join(dir, 'project.json');
const isFolder = dir => fs.existsSync(path.join(dir, 'thread3.json')) && !fs.existsSync(projectFile(dir));
const TEXT = /\.(xml|md|json|txt|csv)$/i;
// the folder's files THREAD3 reads: what its manifest names, and phases/
function readFolder(dir) {
	const meta = JSON.parse(fs.readFileSync(path.join(dir, 'thread3.json'), 'utf8')), files = { 'thread3.json': JSON.stringify(meta) };
	const names = new Set(Object.keys(meta.files || {}));
	if (fs.existsSync(path.join(dir, 'phases'))) for (const f of fs.readdirSync(path.join(dir, 'phases'))) names.add('phases/' + f);
	for (const n of names) {
		const f = path.join(dir, n);
		if (!fs.existsSync(f)) continue;
		files[n] = TEXT.test(n) ? fs.readFileSync(f, 'utf8') : new Uint8Array(fs.readFileSync(f));
	}
	files['thread3.json'] = fs.readFileSync(path.join(dir, 'thread3.json'), 'utf8');
	return files;
}
function writeFolder(dir, p) {
	const files = T3ED.toFolder(p);
	for (const [n, data] of Object.entries(files)) {
		const f = path.join(dir, n);
		if (fs.existsSync(f) && Buffer.compare(fs.readFileSync(f), Buffer.from(typeof data === 'string' ? data : data)) === 0) continue;
		fs.mkdirSync(path.dirname(f), { recursive: true });
		fs.writeFileSync(f, typeof data === 'string' ? data : Buffer.from(data));
	}
}
/*
	Files THREAD3 writes beside a project for people and tools (AGENTS.md, CLAUDE.md,
	the GitHub workflow). .thread3/written.json records the hash of what was written,
	so an update replaces a file nobody touched and, for one someone edited, writes
	FILE.new beside it instead of overwriting their work.
*/
const LEDGER = '.thread3/written.json';
const managed = () => ({
	'AGENTS.md': T3ED.folderAgents(),
	'CLAUDE.md': 'See AGENTS.md: notes for an agent working in this THREAD3 project folder.\n',
	'.github/workflows/thread3-check.yml': T3ED.folderWorkflow(),
});
function writeManaged(dir, names) {
	const lf = path.join(dir, LEDGER), ledger = fs.existsSync(lf) ? JSON.parse(fs.readFileSync(lf, 'utf8')) : {}, all = managed(), out = [];
	for (const n of names || Object.keys(all)) {
		const f = path.join(dir, n), want = all[n], h = sha(want);
		let how;
		if (!fs.existsSync(f)) how = 'written';
		else {
			const have = sha(fs.readFileSync(f));
			if (have === h) how = 'unchanged';
			else if (ledger[n] === have) how = 'updated';
			else how = 'kept';
		}
		if (how === 'kept') {
			if (!fs.existsSync(f + '.new') || sha(fs.readFileSync(f + '.new')) !== h) fs.writeFileSync(f + '.new', want);
			out.push({ name: n, how });
			continue;
		}
		if (how !== 'unchanged') { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, want); }
		if (fs.existsSync(f + '.new')) fs.rmSync(f + '.new');
		ledger[n] = h; out.push({ name: n, how });
	}
	fs.mkdirSync(path.dirname(lf), { recursive: true });
	fs.writeFileSync(lf, JSON.stringify(ledger, null, 1) + '\n');
	return out;
}
const reportManaged = r => r.forEach(x => console.log(`  ${x.name}: ${x.how === 'kept' ? `you changed it, so it is kept; THREAD3's version is ${x.name}.new` : x.how}`));
const pending = (dir, p) => T3ED.folderChanges(p, readFolder(dir));
function load(dir) {
	if (!isFolder(dir)) return T3ED.upgrade(JSON.parse(fs.readFileSync(projectFile(dir), 'utf8')));
	return T3ED.upgrade(T3ED.fromFolder(readFolder(dir)));
}
function save(dir, p) {
	p.updated = new Date().toISOString();
	if (!isFolder(dir)) { fs.writeFileSync(projectFile(dir), JSON.stringify(p, null, 1)); return; }
	const c = pending(dir, T3ED.fromFolder(readFolder(dir)));
	if (c.edits.length || c.invalid.length) throw new Error(`not saved: phases/ has edits not yet reviewed (${c.edits.concat(c.invalid).map(e => e.stage || e.path).join(', ')}). Run: check ${dir}`);
	writeFolder(dir, p);
}
function opts(args) {
	const o = { _: [] };
	for (let i = 0; i < args.length; i++) {
		const a = args[i];
		if (a.startsWith('--')) {
			const k = a.slice(2), v = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
			o[k] = o[k] === undefined ? v : [].concat(o[k], v);
		} else o._.push(a);
	}
	return o;
}
function stageOf(s) {
	if (!T3ED.STAGES.includes(s)) throw new Error(`no stage "${s}"; stages: ${T3ED.STAGES.join(', ')}`);
	return s;
}
const taskDir = (dir, stage, n) => path.join(dir, isFolder(dir) ? '.thread3/tasks' : 'tasks', `${stage}-${n}`);
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.webp': 'image/webp' };

// the guidance and earlier draft a cycle is drafted with, the same as the page gives the drafter
function draftOpts(p, stage, cyc) {
	const cycles = p.phases[stage].cycles, prev = cyc.fresh ? null : cycles[cycles.indexOf(cyc) - 1];
	return { guidance: cyc.guidance, previous: prev && prev.response ? { response: prev.response, feedback: prev.feedback, at: prev.drafted,
		curated: prev.curated, curatedChanged: T3ED.curatedChanged(prev) } : null };
}
// one task folder: prompt.md, its images, and packet.json with their hashes
function writeTask(td, prompt, packet, p) {
	// Transcribe and Reread read the page's columns at full resolution, as in the browser
	if (p && T3ED.PAGE_STAGES.includes(packet.stage) && packet.stage !== 'layout') prompt = cutStrips(T3ED, p, prompt);
	if (p) Object.defineProperty(packet, '_p', { value: p, enumerable: false });
	fs.mkdirSync(path.join(td, 'images'), { recursive: true });
	const files = {};
	const body = prompt.parts.map(x => {
		if (x.type === 'text') return x.text;
		const m = /^data:([^;]+);base64,(.*)$/.exec(x.image_url.url);
		if (!m) return `[image: ${x.image_url.url}]`;
		const ext = Object.keys(MIME).find(k => MIME[k] === m[1]) || '.bin';
		const name = `images/${Object.keys(files).length + 1}${ext}`;
		const buf = Buffer.from(m[2], 'base64');
		fs.writeFileSync(path.join(td, name), buf);
		files[name] = sha(buf);
		return `[image: ${name}]`;
	}).join('\n\n');
	const text = `# System\n\n${prompt.system}\n\n# Task\n\n${body}\n`;
	fs.writeFileSync(path.join(td, 'prompt.md'), text);
	files['prompt.md'] = sha(text);
	fs.writeFileSync(path.join(td, 'packet.json'), JSON.stringify(Object.assign(packet, packet.stage && packet._p ? tierOf(packet._p, packet.stage) : {}, { files }), null, 1));
}
// a task's reply, after checking its files were not changed
function readTask(td) {
	const packet = JSON.parse(fs.readFileSync(path.join(td, 'packet.json'), 'utf8'));
	const changed = Object.entries(packet.files).filter(([f, h]) => !fs.existsSync(path.join(td, f)) || sha(fs.readFileSync(path.join(td, f))) !== h);
	if (changed.length) throw new Error(`rejected: the task was changed (${changed.map(c => c[0]).join(', ')})`);
	if (!fs.existsSync(path.join(td, 'reply.md'))) throw new Error(`no reply.md in ${td}: the agent writes its draft there first`);
	const reply = fs.readFileSync(path.join(td, 'reply.md'), 'utf8');
	const run = fs.existsSync(path.join(td, 'run.json')) ? JSON.parse(fs.readFileSync(path.join(td, 'run.json'), 'utf8')) : {};
	if (!run.harness || !run.model) throw new Error(`run.json in ${td} must name the harness and the model`);
	return { reply, run };
}
// writes the jobs that can run now and have no folder yet; returns the keys of all that can run now
function writeJobs(p, stage, cyc, plan, td) {
	const ready = T3ED.readyJobs(plan, cyc.jobReplies);
	for (const j of ready) {
		const jd = path.join(td, j.key);
		if (fs.existsSync(path.join(jd, 'packet.json'))) continue;
		writeTask(jd, T3ED.draftPrompt(p, stage, skill(), j, draftOpts(p, stage, cyc), cyc.jobReplies),
			{ project: p.id, stage, cycle: cyc.n, job: j.key, kind: j.kind, made: new Date().toISOString() }, p);
	}
	return ready.map(j => j.key);
}

// a new cycle of STAGE and its task folder(s); fresh: drafted without the cycle before (Autopilot's first draft)
function prepareStage(dir, p, stage, guidance, fresh, autopilot) {
	const ph = p.phases[stage];
	// Autopilot redrafts a stale or machine-approved stage, as the page's does; an editor's approval it keeps
	if (ph.status === 'approved' && !(autopilot && !T3ED.autopilotRules.humanApproved(p, stage))) throw new Error(`${stage} is approved; the editor must reopen it first`);
	const cyc = T3ED.startCycle(p, stage, guidance || '');
	if (fresh) cyc.fresh = true;
	const plan = T3ED.planDraft(p, stage, draftOpts(p, stage, cyc));
	const td = taskDir(dir, stage, cyc.n);
	if (plan.jobs.length === 1) {
		writeTask(td, T3ED.draftPrompt(p, stage, skill(), plan.jobs[0], draftOpts(p, stage, cyc)), { project: p.id, stage, cycle: cyc.n, made: cyc.started }, p);
		console.log(tierLine(tierOf(p, stage)));
		console.log(`Task ready: ${td}\nThe agent writes reply.md and run.json there, then ingests it.`);
		return cyc;
	}
	cyc.jobReplies = {};
	const ready = writeJobs(p, stage, cyc, plan, td);
	console.log(`${plan.jobs.length} jobs for ${stage}${plan.pages ? ` (${plan.pages.length} pages${plan.blind ? ', each read blind first' : ''})` : ''}. Ready now, in ${td}:`);
	for (const k of ready) console.log(`  ${k}`);
	console.log(tierLine(tierOf(p, stage)));
	console.log('Each job is independent of the others ready with it: run them at once if you can. In each folder the agent writes reply.md and run.json, then ingests them.');
	return cyc;
}
// the replies in the task folder(s) of STAGE's newest cycle; returns the cycle once its draft is recorded, else null (jobs still to do)
function ingestStage(dir, p, stage) {
	const ph = p.phases[stage], cyc = ph.cycles[ph.cycles.length - 1];
	if (!cyc) throw new Error(`no task prepared for ${stage}`);
	if (cyc.response) throw new Error(`${stage} cycle ${cyc.n} already has a draft; prepare a new cycle`);
	const td = taskDir(dir, stage, cyc.n);
	let reply, run, extra = {};
	if (!cyc.jobReplies) ({ reply, run } = readTask(td));
	else {
		const plan = T3ED.planDraft(p, stage, draftOpts(p, stage, cyc));
		const rejected = [];
		for (const j of plan.jobs) {
			const jd = path.join(td, j.key);
			if (cyc.jobReplies[j.key] != null || !fs.existsSync(path.join(jd, 'reply.md'))) continue;
			const r = readTask(jd);
			const wb = T3ED.parseBlocks(r.reply).WORK;
			if (wb && !NO_TEI.includes(stage)) {
				const err = T3ED.checkXML(wb);
				if (err) { rejected.push({ key: j.key, err }); continue; }
			}
			cyc.jobReplies[j.key] = r.reply;
			(cyc.jobRuns = cyc.jobRuns || {})[j.key] = r.run;
		}
		if (rejected.length) {
			console.log(`Rejected ${rejected.length} job(s) with malformed XML in WORK (fix reply.md in those folders and ingest again):`);
			for (const r of rejected) console.log(`  ${r.key}: ${r.err}`);
		}
		const open = plan.jobs.filter(j => cyc.jobReplies[j.key] == null);
		if (open.length) {
			const ready = writeJobs(p, stage, cyc, plan, td);
			console.log(`${plan.jobs.length - open.length} of ${plan.jobs.length} jobs in. Still to do, in ${td}:`);
			for (const j of open) console.log(`  ${j.key}${ready.includes(j.key) ? '' : ` (waits for ${j.dependsOn})`}`);
			console.log('Then ingest again.');
			return null;
		}
		const fin = T3ED.finishDraft(plan, cyc.jobReplies);
		reply = fin.text;
		const runs = Object.values(cyc.jobRuns || {});
		run = { harness: [...new Set(runs.map(r => r.harness))].join(', '), model: [...new Set(runs.map(r => r.model))].join(', '), jobs: cyc.jobRuns };
		extra = fin;
	}
	T3ED.receiveDraft(p, stage, cyc, reply, { model: `${run.model} (${run.harness})` });
	cyc.run = run;
	if (extra.pageReplies) { cyc.pageReplies = extra.pageReplies; cyc.pages = extra.pageReplies.length; }
	if (extra.independent) cyc.independent = extra.independent;
	delete cyc.jobReplies; delete cyc.jobRuns;
	return cyc;
}
// the page's TEI P5 validation (modules/edition/js/checks.js validatePhase): Approve waits for it in Assemble and Publish
const NO_TEI = ['orient', 'plan'];
let teiRng = null;
async function validatePhase(p, s) {
	const ph = p.phases[s], cyc = ph.cycles[ph.cycles.length - 1], w = cyc && cyc.curated && cyc.curated.WORK;
	if (!w || NO_TEI.includes(s)) return null;
	let doc;
	if (s === 'assemble') { try { doc = T3ED.addGlyphs(T3ED.splice(w, p), p); } catch (e) { doc = w; } }
	else doc = T3ED.phaseTEI(p, s, w);
	teiRng = teiRng || fs.readFileSync(path.join(ROOT, 'data/schema/tei_all.rng'), 'utf8');
	const schema = T3TOOLS.schemaFor(teiRng, p, s);
	const key = (s === 'assemble' ? T3TOOLS.docKey(doc) : T3TOOLS.docKey(w) + T3ED.PHASE_TEI_VERSION) + schema.key + (s === 'assemble' ? '' : T3ED.glyphKey(p));
	const old = s === 'assemble' ? p.validation : (p.validations || {})[s];
	if (old && old.key === key) return old;
	const { validateXML } = await import('xmllint-wasm');
	const v = await T3TOOLS.validateWith(validateXML, schema, doc, p);
	v.at = new Date().toISOString(); v.key = key;
	if (s !== 'assemble') T3TOOLS.workLines(v.errors, doc, w);
	if (s === 'assemble') p.validation = v; else (p.validations = p.validations || {})[s] = v;
	return v;
}
function reportDraft(cyc, stage) {
	const blocks = Object.keys(cyc.blocks);
	console.log(`Draft of ${stage} (cycle ${cyc.n}) recorded: ${blocks.join(', ') || 'no blocks'}. STATUS: ${T3ED.status(cyc.blocks) || '(none)'}`);
	// ingest is run by the drafting agent: notes meant for the editor alone are not printed (wordlist DIR --show)
	const told = T3ED.checksForModel(cyc.checks);
	for (const c of told) console.log(`  ${c.level}: ${c.msg}`);
	if (!told.length) console.log('  no warnings');
}

export { fs, path, vm, crypto, createInterface, ROOT, scripts, T3ED, tierOf, tierLine, skill, sha, projectFile, isFolder, TEXT, readFolder, writeFolder, LEDGER, managed, writeManaged, reportManaged, pending, load, save, opts, stageOf, taskDir, MIME, draftOpts, writeTask, readTask, writeJobs, prepareStage, ingestStage, NO_TEI, teiRng, validatePhase, reportDraft };
