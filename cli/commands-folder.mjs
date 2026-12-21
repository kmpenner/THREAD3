/*
	cli/commands-folder.mjs - readable project folders: write, check edits, accept, update managed files.
	Part of the THREAD3 CLI (thread3.mjs entry); handlers moved verbatim
	from thread3.mjs in the Phase A modularization.
*/
import { fs, path, vm, crypto, createInterface, ROOT, scripts, T3ED, isFolder, readFolder, writeFolder, managed, writeManaged, reportManaged, pending, load, stageOf } from './lib.mjs';

export const folderCommands = {
	// the project folder (for a repo): write it from project.json, review a person's edits, take one in
	folder(dir, o) {
		if (isFolder(dir)) throw new Error(`${dir} is already a project folder`);
		const p = load(dir), out = path.resolve(o._[0] || dir);
		if (out !== dir && fs.existsSync(path.join(out, 'thread3.json'))) throw new Error(`${out} already holds a project`);
		writeFolder(out, p); writeManaged(out, ['AGENTS.md', 'CLAUDE.md']);
		console.log(`Project written as readable files in ${out}.${out === dir ? ' project.json is kept; remove it to work on the folder.' : ''}`);
	},

	check(dir, o) {
		if (!isFolder(dir)) throw new Error(`${dir} is not a project folder (no thread3.json)`);
		const p = T3ED.fromFolder(readFolder(dir)), c = pending(dir, p);
		let bad = c.invalid.length + c.tampered.length;
		for (const e of c.edits) {
			console.log(`edit: ${e.stage} (${e.paths.join(', ')})`);
			for (const x of T3ED.check(p, e.stage, e.blocks) || []) { console.log(`  ${x.level}: ${x.msg || x.message}`); if (x.level === 'error') bad++; }
		}
		for (const x of c.invalid) console.log(`invalid: ${x.path}: ${x.error}`);
		for (const x of c.tampered) console.log(`changed but not editable: ${x}`);
		if (!c.edits.length && !bad) console.log('No changes: the folder matches what THREAD3 last wrote.');
		else if (c.edits.length) console.log(`The editor accepts an edit with: accept ${dir} STAGE --by NAME`);
		if (bad && o.strict !== false) process.exitCode = 1;
	},

	accept(dir, o) {
		if (!isFolder(dir)) throw new Error(`${dir} is not a project folder`);
		const stage = stageOf(o._[0]), p = T3ED.fromFolder(readFolder(dir)), c = pending(dir, p);
		const ed = c.edits.filter(e => e.stage === stage);
		if (!ed.length) throw new Error(`no edit to ${stage} in phases/`);
		if (!o.by) throw new Error('give --by NAME, who made the edit');
		T3ED.applyFolderEdits(p, { edits: ed }, { by: o.by, force: o.force ? [stage] : null });
		p.updated = new Date().toISOString();
		writeFolder(dir, p);
		console.log(`${stage}: the edit by ${o.by} is a new cycle; the phase is reopened for approval.`);
	},

	// bring AGENTS.md, CLAUDE.md and the workflow (if there is one) up to date, keeping any a person changed
	update(dir) {
		if (!isFolder(dir)) throw new Error(`${dir} is not a project folder`);
		const names = Object.keys(managed()).filter(n => !n.startsWith('.github') || fs.existsSync(path.join(dir, n)));
		console.log('Files THREAD3 writes beside the project:'); reportManaged(writeManaged(dir, names));
	},

	workflow(dir) {
		const r = writeManaged(dir, ['.github/workflows/thread3-check.yml'])[0];
		if (r.how === 'kept') { reportManaged([r]); return; }
		console.log(`${r.how === 'unchanged' ? 'Up to date' : 'Wrote'}: ${r.name}: on each push GitHub checks phases/ and warns about edits to history/ or thread3.json. Commit it with a token or login allowed to change workflows.`);
	},

	/*
		Autopilot by an agent, one step at a time. The
		run's state is in the project, so another session picks it up.
	*/
};
