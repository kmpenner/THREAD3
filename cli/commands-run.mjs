/*
	cli/commands-run.mjs - running/exporting: MCP server, Autopilot, PDF reading edition, OPM project, display rules.
	Part of the THREAD3 CLI (thread3.mjs entry); handlers moved verbatim
	from thread3.mjs in the Phase A modularization.
*/
import { fs, path, vm, crypto, createInterface, ROOT, scripts, T3ED, tierOf, skill, isFolder, load, save, stageOf, taskDir, writeTask, readTask, prepareStage, ingestStage, validatePhase, reportDraft } from './lib.mjs';

const STAGE = { type: 'object', properties: { stage: { type: 'string', description: 'A phase id from list_phases, such as transcribe or translate' } }, required: ['stage'] }, NONE = { type: 'object', properties: {} };
const MCP_TOOLS = [
	{ name: 'get_capabilities', description: 'The project, its phases and their status, and what this server can and cannot do.', inputSchema: NONE },
	{ name: 'list_phases', description: 'The phases of the edition, each with its status.', inputSchema: NONE },
	{ name: 'read_phase', description: 'The approved work of one phase, or its latest draft when none is approved.', inputSchema: STAGE },
	{ name: 'run_checks', description: 'The automatic checks on the work of one phase.', inputSchema: STAGE },
	{ name: 'export_phase', description: 'The work of one phase as text.', inputSchema: STAGE },
	{ name: 'search_entities', description: 'The persons, places and groups tagged in the edition whose name contains the query; all of them without one.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Part of a name as the text spells it' } } } },
	{ name: 'coverage', description: 'What the assembled edition holds, what it lacks, which parts no editor has checked, and how to cite it. Call this before drawing conclusions from the edition, above all from finding nothing.', inputSchema: NONE },
	{ name: 'search_text', description: 'Find passages in the text, translation, marginal notes and lemmas of the assembled edition, or read a passage by its reference. Accents and vowel points are ignored. Quote from what it returns, give the ref, and say so when its status is unreviewed.', inputSchema: { type: 'object', properties: {
		query: { type: 'string', description: 'Words, all of which must occur. "a phrase" in quotation marks for whole words in order, -word to leave out passages with a word, * for any letters' },
		name: { type: 'string', description: 'A person, place or group by any of its spellings, or its id: finds every passage where the editors tagged it, however it is spelled there, and lists the spellings' },
		passage: { type: 'string', description: 'A reference or range, such as Isa.1.17 or 1.17-1.19, to read or to search within' },
		match: { type: 'string', enum: ['contains', 'starts', 'ends', 'exact'], description: 'How a word outside quotation marks matches; contains by default' },
		any: { type: 'boolean', description: 'Find passages with any of the words rather than all' },
		limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Passages to return; 20 by default' },
		offset: { type: 'integer', minimum: 0, description: 'Where to start; use next from the last result' } } } }
];

export const runCommands = {
	// MCP over this project (Westphal's bbaw-dse-mcp contract shape): stdio JSON-RPC, read-only,
	// every result provenance-stamped, failures returned as envelopes rather than thrown.
	async mcp(dir, o) {
		let p = null, loadErr = '';
		try { p = load(dir); } catch (e) { loadErr = e.message; }
		const prov = extra => ({ project: p ? (p.item && (p.item.title || p.item.witness)) || p.id : null, projectDir: dir, at: new Date().toISOString(), ...(loadErr ? { loadError: loadErr } : {}), ...(extra || {}) });
		const caps = () => ({ server: 'thread3', version: '0.3.1', project: p ? { id: p.id, title: (p.item && (p.item.title || p.item.witness)) || null } : null,
			stages: p ? T3ED.STAGES.map(s => { const ph = p.phases[s]; return { id: s, status: ph ? ph.status : 'unknown' }; }) : [],
			tools: MCP_TOOLS.map(x => x.name),
			limits: { network: false, writes: false, approval: 'edits need the editor; this server only reads approved and drafted work' } });
		const toolResult = (payload) => ({ content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload, _meta: { provenance: prov() } });
		const workOf = stage => {
			if (!p) return '';
			const ph = p.phases[stage];
			if (!ph) return '';
			if (ph.status === 'approved' && ph.approved) {
				if (ph.approved.WORK) return ph.approved.WORK;
				// stages without a WORK block (orient, plan…): their blocks joined
				return Object.entries(ph.approved).map(([k, v]) => `=== ${k.toUpperCase()} ===\n${v}`).join('\n\n');
			}
			const c = ph.cycles && ph.cycles[ph.cycles.length - 1];
			if (!c || !c.curated) return '';
			if (c.curated.WORK) return c.curated.WORK;
			return Object.entries(c.curated).map(([k, v]) => `=== ${k.toUpperCase()} ===\n${v}`).join('\n\n');
		};
		// the assembled edition as the website would publish it, made once and only when asked for
		let made;
		const edition = () => {
			if (made) return made;
			if (typeof T3PUB === 'undefined') for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
			const pub = T3ED.publication(p);
			if (!pub) return null;
			const opts = { DOMParser, settings: pub.settings, project: p, index: T3ED.nameIndex(p) };
			opts.reading = T3PUB.html(pub.xml, opts);
			return (made = { tei: pub.xml, reading: opts.reading, coverage: T3PUB.coverage(pub.xml, opts) });
		};
		const call = (name, args) => {
			args = args || {};
			if (!p && name !== 'get_capabilities') return { error: 'no project could be loaded: ' + loadErr, tool: name };
			switch (name) {
				case 'get_capabilities': return caps();
				case 'list_phases': return { phases: caps().stages };
				case 'read_phase': {
					const stage = args.stage;
					if (!stage || !p.phases[stage]) return { error: `unknown stage ${stage || ''}`, tool: name };
					const ph = p.phases[stage];
					return { stage, status: ph.status, approved: ph.status === 'approved', work: workOf(stage) };
				}
				case 'run_checks': {
					const stage = args.stage;
					const work = workOf(stage);
					if (!work) return { error: `no work to check in ${stage || '?'}`, tool: name };
					return { stage, checks: T3ED.checksForModel(T3ED.check(p, stage, { WORK: work })) };
				}
				case 'export_phase': {
					const stage = args.stage;
					const work = workOf(stage);
					if (!work) return { error: `no approved work to export for ${stage || '?'}`, tool: name };
					return { stage, format: 'text', work };
				}
				case 'search_entities': {
					const q = String(args.query || '').toLowerCase();
					const ents = T3TOOLS.entities(T3ED.approvedWork(p, 'entities') || workOf('entities'));
					return { query: args.query || '', matches: ents.filter(e => !q || e.text.toLowerCase().includes(q)) };
				}
				case 'coverage': case 'search_text': {
					const ed = edition();
					if (!ed) return { error: 'Assemble has no approved edition yet; read the phases one by one with read_phase', tool: name };
					if (name === 'coverage') return ed.coverage;
					const found = T3PUB.searchPassages(ed.reading, args, ed.tei);
					if (found.error) return { ...found, tool: name };
					const status = {};
					for (const x of ed.coverage.parts) if (/^(text|translation)$/.test(x.part) || (found.names && x.part === 'names')) status[x.part] = x.status;
					return { ...found, status, cite: ed.coverage.cite };
				}
				default: return { error: `unknown tool ${name}`, tool: name };
			}
		};
		const rl = createInterface({ input: process.stdin });
		for await (const line of rl) {
			if (!line.trim()) continue;
			let msg;
			try { msg = JSON.parse(line); } catch (e) { continue; }
			const reply = obj => process.stdout.write(JSON.stringify(obj) + '\n');
			if (msg.id === undefined || msg.id === null) continue; // notification
			if (msg.method === 'initialize') reply({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'thread3', version: '0.3.1' }, _meta: { provenance: prov() } } });
			else if (msg.method === 'ping') reply({ jsonrpc: '2.0', id: msg.id, result: {} });
			else if (msg.method === 'tools/list') reply({ jsonrpc: '2.0', id: msg.id, result: { tools: MCP_TOOLS, _meta: { provenance: prov() } } });
			else if (msg.method === 'tools/call') reply({ jsonrpc: '2.0', id: msg.id, result: toolResult(call(msg.params && msg.params.name, (msg.params && msg.params.arguments) || {})) });
			else reply({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found: ' + msg.method } });
		}
	},

	async autopilot(dir, o) {
		const sub = o._[0], p = load(dir);
		const pilotDir = st => path.join(dir, isFolder(dir) ? '.thread3/tasks' : 'tasks', `${st}-pilot`);
		if (sub === 'start') {
			const run = T3ED.autopilotStart(p, { from: o.from ? stageOf(o.from) : undefined, redrafts: o.redrafts, by: o.by || 'editor', why: o.why || 'started',
				harness: o.harness || '', model: o.model || '' });
			save(dir, p);
			console.log(`Autopilot run ${run.id} started${o.from ? ` from ${o.from}` : ''}. Next: autopilot ${dir} next`);
			return;
		}
		if (sub === 'stop') {
			if (p.autopilot && p.autopilot.mode === 'autopilot') T3ED.autopilotSwitch(p, 'interactive', o.by || 'editor', o.why || 'Stopped by the editor.');
			if (p.autopilot) p.autopilot.step = null;
			save(dir, p);
			console.log('Interactive mode: the agent does one stage at a time and waits for the editor.');
			return;
		}
		if (sub === 'status') {
			const st = T3ED.autopilotStatus(p);
			console.log(`Mode: ${st.mode}${st.why ? ` (${st.by || ''}: ${st.why})` : ''}`);
			if (st.step) console.log(`Waiting for: ${st.step.do} of ${st.step.stage}${st.attempt ? `, redraft ${st.attempt} of ${st.redrafts}` : ''}`);
			if (st.run) for (const r of st.run.phases) console.log(`  ${r.stage.padEnd(11)} ${r.rechecked ? 'kept (still passes its checks after the earlier change)' : r.kept && r.skipped ? 'kept (skipped by the editor)' : r.kept ? 'kept (approved by the editor)' + (r.faults && r.faults.length ? `; now fails: ${r.faults.join(', ')}` : '') : r.skipped ? 'skipped' : r.approved ? `machine-approved after ${r.drafts} draft(s)` : `${r.drafts} draft(s)`}`);
			const found = T3ED.autopilotFound(p);
			if (found.length) { console.log('Materials found by machine, for the editor to check:'); for (const m of found) console.log(`  ${m.id}${m.request ? ` for ${m.request}` : ''}: ${m.foundBy}${m.provenance ? `, ${m.provenance}` : ''}`); }
			return;
		}
		if (sub === 'ingest') {
			const step = p.autopilot && p.autopilot.step;
			if (!step) throw new Error('Autopilot is waiting for nothing; run: autopilot DIR next');
			if (step.do === 'pilot') {
				const { reply, run } = readTask(pilotDir(step.stage));
				T3ED.autopilotApplyPilot(p, { text: reply, model: `${run.model} (${run.harness})` });
			} else if (step.do === 'draft') {
				const cyc = ingestStage(dir, p, step.stage);
				if (!cyc) { save(dir, p); return; }
				// report the checks after the TEI P5 validation, which clears Assemble's and Publish's "not yet validated"
				await T3ED.autopilotApplyDraft(p, s => validatePhase(p, s).catch(() => null));
				const ph = p.phases[step.stage];
				reportDraft(ph.cycles[ph.cycles.length - 1] || cyc, step.stage);
			} else if (step.do === 'fill') {
				const declined = {};
				for (const d of [].concat(o.decline || [])) { const m = /^(\w+)=(.*)$/s.exec(String(d)); if (m) declined[m[1]] = m[2]; }
				T3ED.autopilotApplyFill(p, { declined });
			}
			save(dir, p);
			console.log(`Recorded. Next: autopilot ${dir} next`);
			return;
		}
		if (sub !== 'next') throw new Error('autopilot start|next|ingest|status|stop');
		const a = T3ED.autopilotNext(p);
		if (a.stage && a.do !== 'stop') Object.assign(a, tierOf(p, a.stage));
		if (a.do === 'stop') {
			save(dir, p);
			console.log(`STOP (${a.mode}): ${a.why}`);
			if (!a.done && a.stage) {
				const ph = p.phases[a.stage], cyc = ph && ph.cycles[ph.cycles.length - 1];
				if (cyc && cyc.checks) for (const c of cyc.checks.filter(c => c.level === 'error')) console.log(`  error: ${c.msg}`);
			}
			console.log(`ACTION ${JSON.stringify(a)}`);
			return;
		}
		if (a.do === 'pilot') {
			const td = pilotDir(a.stage);
			if (!fs.existsSync(path.join(td, 'packet.json')))
				writeTask(td, T3ED.buildPrompt(p, a.stage, skill(), { page: T3ED.autopilotPilotPage(p, a) }), { project: p.id, stage: a.stage, pilot: a.page, made: new Date().toISOString() }, p);
			console.log(`Pilot page ${a.page.id}/${a.page.file} of ${a.stage}: task in ${td}. Write reply.md and run.json there, then: autopilot ${dir} ingest`);
		} else if (a.do === 'draft') {
			const ph = p.phases[a.stage], last = ph.cycles[ph.cycles.length - 1];
			if (a.cycle && last && last.n === a.cycle && !last.response) console.log(`${a.stage} cycle ${a.cycle} is prepared in ${taskDir(dir, a.stage, a.cycle)}.`);
			else a.cycle = prepareStage(dir, p, a.stage, a.guidance, !a.previous, true).n;
			if (a.guidance) console.log(`Guidance for this draft:\n${a.guidance}`);
			console.log(`When the replies are written: autopilot ${dir} ingest`);
		} else if (a.do === 'fill') {
			console.log(`Open requests from ${a.stage}:`);
			for (const r of a.requests) console.log(`  ${r.id}: ${r.need}`);
			console.log(`Add what you can find from the allowed sources: material ${dir} --request Qn --provenance SOURCE --found-by agent [--text F | --image F]. Then: autopilot ${dir} ingest [--decline Qn="why"]`);
		}
		save(dir, p);
		console.log(`ACTION ${JSON.stringify(a)}`);
	},

	// the reading edition from the approved stages: HTML always, PDF through a headless Chrome or Chromium
	async pdf(dir, o) {
		const p = load(dir);
		if (typeof T3PUB === 'undefined') for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
		const open = T3ED.STAGES.filter(s => s !== 'publish' && !(p.phases[s] && /^(approved|skipped)$/.test(p.phases[s].status)));
		if (open.length) console.log(`note: not yet approved, so not in the edition: ${open.join(', ')}`);
		const out = path.resolve(o.out || path.join(dir, 'edition.pdf'));
		const html = out.replace(/\.(pdf|html?)$/i, '') + '.html';
		const pub = T3ED.publication(p);
		if (!pub) throw new Error('Assemble has no approved edition yet');
		fs.writeFileSync(html, T3PUB.html(pub.xml, { DOMParser, settings: pub.settings, date: new Date().toISOString().slice(0, 10), images: T3PUB.imagesOf(p), pageImages: T3PUB.pageImagesOf(p),
			style: p.pubStyle, design: p.pubDesign, look: p.look, medium: o.medium || 'print', suggestTo: p.suggestTo, index: T3ED.nameIndex(p) }));
		console.log(`HTML: ${html}`);
		if (/\.html?$/i.test(out)) return;
		const { spawnSync } = await import('node:child_process');
		const tries = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
		for (const c of tries) {
			const r = spawnSync(c, ['--headless=new', '--no-pdf-header-footer', '--print-to-pdf=' + out, 'file://' + html], { stdio: 'ignore', timeout: 120000 });
			if (!r.error && fs.existsSync(out)) { console.log(`PDF: ${out}`); return; }
		}
		throw new Error(`no Chrome or Chromium found to print ${html}; set CHROME to one, or open the HTML in a browser and Save as PDF`);
	},

	// the approved edition as a project folder for e-editiones' Open Processing Model (opm)
	opm(dir, o) {
		if (typeof T3PUB === 'undefined') for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
		const files = T3ED.opmProject(load(dir));
		if (!files) throw new Error('Assemble has no approved edition yet');
		const out = path.resolve(o._?.[0] || path.join(dir, 'opm'));
		for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), text); }
		console.log(`opm project: ${out}\nThen: cd ${out} && opm transform data/edition.xml -t epub -o edition.epub   (pip install open-processing-model; see its README)`);
	},

	// each element the approved edition uses, and how the reading edition and the opm export show it
	rules(dir) {
		if (typeof T3PUB === 'undefined') for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
		const files = T3ED.opmProject(load(dir));
		if (!files) throw new Error('Assemble has no approved edition yet');
		process.stdout.write(files['display-rules.md'] || 'The publish scripts are not loaded.\n');
	},
};
