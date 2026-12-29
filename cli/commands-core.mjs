/*
	cli/commands-core.mjs - project lifecycle and the editor workflow (prepare/ingest/approve/curate).
	Part of the THREAD3 CLI (thread3.mjs entry); handlers moved verbatim
	from thread3.mjs in the Phase A modularization.
*/
import { fs, path, vm, crypto, createInterface, ROOT, scripts, T3ED, projectFile, writeFolder, writeManaged, load, save, stageOf, MIME, prepareStage, ingestStage, reportDraft } from './lib.mjs';

export const coreCommands = {
	new(dir, o) {
		if (fs.existsSync(projectFile(dir)) || fs.existsSync(path.join(dir, 'thread3.json'))) throw new Error(`${dir} already holds a project`);
		if (!o.witness || !o.section) throw new Error('give --witness and --section');
		fs.mkdirSync(dir, { recursive: true });
		const p = T3ED.newProject({ title: o.title, witness: o.witness, section: o.section, scope: o.scope,
			target_language: o.language, notes: o.notes });
		if (o.folder) { writeFolder(dir, p); writeManaged(dir, ['AGENTS.md', 'CLAUDE.md']); } else save(dir, p);
		console.log(`Project ${p.id} made in ${dir}${o.folder ? ' as a project folder' : ''}. Next: prepare ${dir} orient`);
	},

	material(dir, o) {
		const p = load(dir);
		const images = [].concat(o.image || []).map(f => ({ name: path.basename(f),
			url: `data:${MIME[path.extname(f).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(f).toString('base64')}` }));
		const text = o.text ? fs.readFileSync(o.text, 'utf8') : '';
		if (!text && !images.length) throw new Error('give --text FILE and/or --image FILE');
		// --same-page R1: another image of a page already added (a sharper scan, a UV image), not a page to draft of its own (Armenicus trial, 2026-12)
		const same = o['same-page'] || null;
		if (same && !p.materials.some(x => x.id === same)) throw new Error(`--same-page ${same}: no such material`);
		const m = T3ED.addMaterial(p, { kind: images.length ? 'images' : 'text', label: o.label || '', provenance: (o.provenance || '') + (o.preprocess ? ` Preprocessing recorded: ${o.preprocess}.` : ''),
			text, images, request: o.request || null, foundBy: o['found-by'] || null, sameSheetAs: same });
		save(dir, p);
		for (const g of T3ED.repeatedImages(p.materials.flatMap(x => x.images || [])).filter(g => images.some(i => g.includes(i.name)))) console.log(`Look at ${g.join(', ')}: they are the same picture.`);
		console.log(`Added ${m.id}${m.request ? ` (answers ${m.request})` : ''}.`);
	},

	/*
		The editor's word list for the unknown-word check. A model or agent must
		not see what --show prints: a reading must come from the image.
	*/
	wordlist(dir, o) {
		const p = load(dir);
		if (o.file) {
			const r = T3ED.setWordList(p, fs.readFileSync(o.file, 'utf8'), { name: o.name, source: o.source, licence: o.licence, date: o.date });
			if (!r.words) throw new Error(r.problems.join(' '));
			console.log(`Word list set: ${p.wordList.name || 'unnamed'}, ${r.words} forms. ${r.problems.join(' ')}`.trim());
		}
		if (o.remove) { delete p.wordList; console.log('Word list removed.'); }
		if (o.pairs) {
			if (!p.wordList) throw new Error('add a list first, with --file FILE');
			p.wordList.pairs = T3ED.wordPairs(o.pairs).join(' ');
			console.log(`Similar letters: ${p.wordList.pairs}`);
		}
		if (o.file || o.remove || o.pairs) save(dir, p);
		if (o.show) {
			const stage = stageOf(o.show === true ? 'transcribe' : o.show), ph = p.phases[stage], c = ph.cycles[ph.cycles.length - 1];
			const xml = (ph.status === 'approved' && ph.approved && ph.approved.WORK) || (c && c.curated && c.curated.WORK);
			if (!xml) throw new Error(`no text in ${stage}`);
			const r = T3ED.unknownWords(p, xml);
			if (!r) throw new Error('this project has no word list; add one with --file FILE');
			console.log(`${r.unknown.length} of ${r.total} words are in no text of the list (${r.marked} already marked as doubtful, supplied or abbreviated are left out).`);
			for (const w of r.unknown) console.log(`  ${w.page ? `p. ${w.page} ` : ''}l. ${w.line || '?'}  ${w.raw}${w.similar.length ? '  similar: ' + w.similar.map(s => `${s.word} (${s.count})`).join(', ') : ''}${w.checked ? '  [checked]' : ''}`);
		} else if (!o.file && !o.remove && !o.pairs) console.log(p.wordList ? `Word list: ${p.wordList.name || 'unnamed'}, ${p.wordList.words} forms. Similar letters: ${p.wordList.pairs}` : 'This project has no word list.');
	},

	/*
		The manuscript's sign list, which every page's prompt then carries. The
		editor settles it; --propose only prints a first list from the text so far.
	*/
	signs(dir, o) {
		const p = load(dir);
		if (o.propose) {
			const stage = o.propose === true ? ['reread', 'transcribe'].find(s => p.phases[s].cycles.some(c => c.curated && c.curated.WORK)) : stageOf(o.propose);
			const ph = stage && p.phases[stage], c = ph && ph.cycles[ph.cycles.length - 1];
			const xml = ph && ((ph.status === 'approved' && ph.approved && ph.approved.WORK) || (c && c.curated && c.curated.WORK));
			if (!xml) throw new Error('no transcription yet: transcribe a page or two first');
			const r = T3ED.proposeSignList(xml);
			console.log(r.text || 'The text has no special letters or marks.');
			if (r.choices.length) console.log(`\nWritten in two ways so far; choose one:\n${r.choices.map(x => '- ' + x.text).join('\n')}`);
			return;
		}
		// --glyphs: the signs the TEI header describes; alone it prints them, with "list" it fills them from the sign list
		if (o.glyphs) {
			if (o.glyphs !== true) {
				T3ED.setGlyphs(p, o.glyphs === 'none' ? [] : o.glyphs === 'list' ? T3ED.glyphsFromSigns(p.signList ? p.signList.text : '') : T3ED.readGlyphLines(fs.readFileSync(o.glyphs, 'utf8')));
				save(dir, p);
			}
			console.log(p.glyphs ? T3ED.glyphLines(p.glyphs.list) : 'The TEI describes no signs.');
			const out = p.glyphs ? T3ED.glyphsLacking(p) : [];
			if (out.length) console.log(`The approved Schema leaves out ${out.map(n => `<${n}>`).join(', ')}, so the TEI will not have them.`);
			return;
		}
		if (o.file || o.remove) {
			T3ED.setSignList(p, o.remove ? '' : fs.readFileSync(o.file, 'utf8'));
			save(dir, p);
			console.log(p.signList ? `Sign list set: ${p.signList.text.split('\n').filter(l => /^\s*-/.test(l)).length} signs. It goes to every later draft of Transcribe and Reread.` : 'Sign list removed.');
		} else console.log(p.signList ? p.signList.text : 'This project has no sign list.');
	},

	prepare(dir, o) {
		const p = load(dir), stage = stageOf(o._[0]);
		prepareStage(dir, p, stage, o.guidance || '', false);
		save(dir, p);
	},

	ingest(dir, o) {
		const p = load(dir), stage = stageOf(o._[0]);
		const cyc = ingestStage(dir, p, stage);
		save(dir, p);
		if (cyc) {
			reportDraft(cyc, stage);
			const errs = (cyc.checks || []).filter(c => c.level === 'error');
			if (o.strict && errs.length) throw new Error(`${stage} failed --strict with ${errs.length} error(s)`);
			console.log('The editor reviews it, then: approve, or return with --feedback');
		}
	},

	// the editor's commands
	approve(dir, o) {
		const p = load(dir), stage = stageOf(o._[0]);
		T3ED.approve(p, stage);
		T3ED.advance(p);
		save(dir, p);
		console.log(`${stage} approved. Current stage: ${p.current}`);
	},

	// the editor's correction of one block of the draft; the reply stays as the model wrote it
	curate(dir, o) {
		const p = load(dir), stage = stageOf(o._[0]), block = o._[1], ph = p.phases[stage];
		const cyc = ph.cycles[ph.cycles.length - 1];
		if (!cyc || !cyc.response) throw new Error(`no draft of ${stage} to correct`);
		if (!block || !o.file) throw new Error('give the block name and --file FILE with its corrected text');
		cyc.curated[block] = fs.readFileSync(o.file, 'utf8').trim();
		cyc.checks = T3ED.check(p, stage, cyc.curated);
		save(dir, p);
		console.log(`${block} corrected.`);
		for (const c of cyc.checks) console.log(`  ${c.level}: ${c.msg}`);
	},

	reopen(dir, o) {
		const p = load(dir), stage = stageOf(o._[0]);
		T3ED.reopen(p, stage, o.why || '');
		save(dir, p);
		console.log(`${stage} reopened; later approved stages are marked stale.`);
	},

	return(dir, o) {
		const p = load(dir), stage = stageOf(o._[0]), ph = p.phases[stage];
		const cyc = ph.cycles[ph.cycles.length - 1];
		if (!cyc || !cyc.response) throw new Error(`no draft of ${stage} to return`);
		if (!o.feedback) throw new Error('give --feedback "what to change"');
		cyc.feedback = o.feedback;
		save(dir, p);
		console.log(`Returned. Next: prepare ${dir} ${stage}`);
	},

	status(dir) {
		const p = load(dir);
		console.log(`${p.item.witness} — ${p.item.section}\nCurrent stage: ${p.current}`);
		for (const s of T3ED.STAGES) {
			const ph = p.phases[s], c = ph.cycles[ph.cycles.length - 1];
			console.log(`  ${s.padEnd(11)} ${ph.status}${c ? `, cycle ${c.n}${c.response ? (c.feedback ? ' returned' : ' drafted') : ' prepared'}` : ''}`);
		}
		const open = p.requests.filter(r => r.status === 'open');
		if (open.length) console.log(`Open requests:\n${open.map(r => `  ${r.id}: ${r.need}`).join('\n')}`);
		// Exscriptor lesson #9d: compute the next step from project state
		const cur = p.current, ph = p.phases[cur], last = ph && ph.cycles[ph.cycles.length - 1];
		let next = 'done';
		if (ph && ph.status !== 'approved' && ph.status !== 'skipped') {
			const openForStage = open.filter(r => r.stage === cur || (r.also || []).includes(cur));
			if (openForStage.length) next = `material ${dir} --request ${openForStage[0].id} --text FILE`;
			else if (!last || last.feedback) next = `prepare ${dir} ${cur}`;
			else if (!last.response) next = `ingest ${dir} ${cur}`;
			else next = `approve ${dir} ${cur}`;
		}
		console.log(`Next: ${next}`);
	}
};
