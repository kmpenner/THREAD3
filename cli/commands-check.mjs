/*
	cli/commands-check.mjs - an imported draft (Kraken, eScriptorium, Transkribus) checked line by line by an agent:
	import takes the file in, linecheck writes a task for each page, and linecheck --ingest makes the new draft.
*/
import { fs, path, T3ED, load, save, stageOf, taskDir, writeTask, readTask } from './lib.mjs';
import { lineSheets } from './line-sheets.mjs';

export const imageOf = (p, key) => { for (const m of p.materials || []) for (const im of m.images || []) if (`${m.id}/${im.name}` === key) return im.url; };
export async function bytes(url) {
	const m = /^data:[^;]+;base64,(.*)$/.exec(url || '');
	if (m) return Buffer.from(m[1], 'base64');
	const r = await fetch(url, { headers: { 'User-Agent': 'THREAD3' } });
	if (!r.ok) throw new Error(`the page image could not be fetched (${r.status})`);
	return Buffer.from(await r.arrayBuffer());
}
export const textOf = (p, stage) => {
	const ph = p.phases[stage], c = ph.cycles[ph.cycles.length - 1];
	return (ph.status === 'approved' ? ph.approved && ph.approved.WORK : c && c.curated && c.curated.WORK) || '';
};

export const checkCommands = {
	import(dir, o) {
		if (!o.file) throw new Error('give --file FILE: TEI, or a PAGE, ALTO or hOCR layout file');
		const p = load(dir);
		if (o.language) p.item.language = String(o.language);
		const r = T3ED.importTEI(p, fs.readFileSync(o.file, 'utf8'), { file: path.basename(o.file) });
		save(dir, p);
		console.log(`Imported ${r.stages.join(', ')} from ${path.basename(o.file)}.`);
	},

	async linecheck(dir, o) {
		const p = load(dir), stage = stageOf(o._[0] || 'transcribe');
		if (stage !== 'transcribe' && stage !== 'reread') throw new Error('linecheck is for transcribe or reread');
		const work = textOf(p, stage), n = p.phases[stage].cycles.length + 1, td = path.join(path.dirname(taskDir(dir, stage, n)), `linecheck-${stage}-${n}`);
		if (!work) throw new Error(`there is no text in ${stage} to check`);
		const { pages, unplaced } = T3ED.checkPages(p, work);
		if (!pages.length) throw new Error('no line of this text has a known place on an image: import it with its layout (import DIR --file), or set line boxes in the browser');
		const folder = i => path.join(td, `page-${i + 1}`);
		if (o.ingest) {
			if (!fs.existsSync(td)) throw new Error(`no line check is prepared for the text as it stands; run: linecheck ${dir} ${stage}`);
			const runs = [], out = pages.map((pg, i) => {
				const { reply, run } = readTask(folder(i));
				runs.push(run);
				return { page: pg.page, key: pg.key, text: reply };
			});
			if (fs.readFileSync(path.join(td, 'text.xml'), 'utf8') !== work) throw new Error('the text has changed since this check was prepared; nothing was done');
			const c = T3ED.recordDraftCheck(p, stage, out, { model: [...new Set(runs.map(r => `${r.model} (${r.harness})`))].join(', ') });
			if (!c) { console.log('Checked: nothing to change.'); return; }
			save(dir, p);
			console.log(`Checked: ${c.draftCheck.changes.length} of ${c.draftCheck.lines} lines changed, in cycle ${c.n} of ${stage}.`);
			for (const d of c.draftCheck.changes) console.log(`  ${d.page ? d.page + '.' : ''}${d.line}  ${d.was}\n  ${' '.repeat(String(d.page ? d.page + '.' : '').length + String(d.line).length)}  ${d.text}`);
			for (const d of c.draftCheck.held) console.log(`  not changed, ${d.page ? d.page + '.' : ''}${d.line}: ${d.why}`);
			console.log(`The editor compares each with the image (the browser shows them side by side), then: approve ${dir} ${stage}`);
			return;
		}
		if (fs.existsSync(td)) throw new Error(`this check is already prepared in ${td}`);
		const made = [];
		for (const pg of pages) made.push(T3ED.draftCheckPrompt(p, pg, lineSheets(T3ED, await bytes(imageOf(p, pg.key)), pg.lines)));
		made.forEach((prompt, i) => writeTask(folder(i), prompt, { project: p.id, check: stage, page: pages[i].page, made: new Date().toISOString() }));
		fs.writeFileSync(path.join(td, 'text.xml'), work);
		console.log(`${pages.length} page task${pages.length > 1 ? 's' : ''}, ${pages.reduce((t, x) => t + x.lines.length, 0)} lines, in ${td}.${unplaced.length ? ` ${unplaced.length} lines have no known place on the image and are left out.` : ''}`);
		console.log(`In each page folder the agent writes reply.md and run.json. Then: linecheck ${dir} ${stage} --ingest`);
	}
};
