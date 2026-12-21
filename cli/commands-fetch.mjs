/*
	cli/commands-fetch.mjs - material-producing commands: external witnesses, tables, harvests, suggestions, benchmarks.
	Part of the THREAD3 CLI (thread3.mjs entry); handlers moved verbatim
	from thread3.mjs in the Phase A modularization.
*/
import { fs, path, vm, crypto, createInterface, ROOT, scripts, T3ED, load, save } from './lib.mjs';

export const fetchCommands = {
	// a Dead Sea Scrolls witness from a local copy of ETCBC/dss (Text-Fabric, CC BY-NC 4.0: read here, never shipped)
	dss(dir, o) {
		const tfDir = o.tf, scroll = o.scroll, passage = o.passage;
		if (!tfDir || !(scroll || passage)) throw new Error('give --tf DIR (an ETCBC/dss tf/<version> folder) and --scroll ACRONYM (e.g. 4Q175) or --passage "Isa 1:16-20"');
		if (typeof T3TOOLS === 'undefined' || !T3TOOLS.dssWitness) for (const f of scripts(['thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
		const F = {};
		for (const k of ['otype', 'oslots', 'scroll', 'fragment', 'line', 'glyph', 'after', 'type', 'rec', 'unc', 'cor', 'rem', 'vac'].concat(passage ? ['book', 'chapter', 'verse'] : [])) {
			const f = path.join(tfDir, k + '.tf');
			if (!fs.existsSync(f)) throw new Error(`${f} is missing: --tf must be a folder of ETCBC/dss .tf files`);
			F[k] = T3TOOLS.parseTF(fs.readFileSync(f, 'utf8'));
		}
		const meta = F.otype.meta, version = path.basename(path.resolve(tfDir));
		const credit = `ETCBC/dss ${version}, Text-Fabric, from Martin G. Abegg Jr.'s transcriptions (${meta.createdBy || 'Abegg, Bowley and Cook'}); converted by ${meta.convertedBy || 'Jacobs, Naaijer and Roorda'}. ${meta.license || 'CC BY-NC 4.0'}.`;
		// every scroll that preserves the passage, one comparison witness each, verse by verse
		if (passage) {
			const found = T3TOOLS.dssPassage(F, passage, { scrolls: scroll ? [].concat(scroll) : null });
			if (!found.length) { console.log(`No scroll in ETCBC/dss ${version} preserves ${passage}.`); return; }
			const p = load(dir);
			for (const w of found) {
				const m = T3ED.addMaterial(p, { kind: 'text', label: `${w.scroll}, ${passage} (ETCBC/dss ${version})`, provenance: credit, text: w.xml, request: o.request || null });
				console.log(`Added ${m.id}: ${w.scroll}, verse(s) ${w.verses.join(' ')}`);
			}
			save(dir, p);
			console.log(`${found.length} scroll(s). The data are CC BY-NC 4.0: keep the attribution in any edition built on them.`);
			return;
		}
		const frags = o.fragment ? [].concat(o.fragment).flatMap(x => String(x).split(',')) : null;
		let r;
		try { r = T3TOOLS.dssWitness(F, scroll, { fragments: frags }); }
		catch (e) {
			const near = T3TOOLS.dssScrolls(F).filter(s => s.toLowerCase().includes(String(scroll).toLowerCase().replace(/^\d*q/, ''))).slice(0, 12);
			throw new Error(e.message + (near.length ? ' Scrolls with a similar name: ' + near.join(', ') : ''));
		}
		const p = load(dir);
		const m = T3ED.addMaterial(p, { kind: 'text', label: o.label || `${scroll}${frags ? ' frg. ' + frags.join(', ') : ''} (ETCBC/dss ${version})`,
			provenance: credit,
			text: r.xml, request: o.request || null });
		save(dir, p);
		console.log(`Added ${m.id}: ${scroll}, ${r.lines} line(s), ${r.signs} sign(s). The data are CC BY-NC 4.0: keep the attribution in any edition built on them.`);
	},

	// a Dead Sea Scroll from Scripta Qumranica Electronica's public API (CC BY-SA 4.0), as a text material
	async sqe(dir, o) {
		if (!o.scroll) throw new Error('give --scroll NAME (e.g. 4Q175) [--fragment "col. 1"]');
		const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); };
		const hit = T3TOOLS.sqeFind(await get(T3TOOLS.sqeEditionsURL()), o.scroll);
		if (!hit.id) throw new Error(`SQE has no public edition ${o.scroll}.` + (hit.near.length ? ' Similar: ' + hit.near.join(', ') : ''));
		const frags = o.fragment ? [].concat(o.fragment) : null;
		const r = T3TOOLS.sqeWitness(await get(T3TOOLS.sqeTextURL(hit.id)), { fragments: frags });
		const p = load(dir);
		const m = T3ED.addMaterial(p, { kind: 'text', label: o.label || `${r.name}${frags ? ' ' + frags.join(', ') : ''} (SQE)`,
			provenance: `Scripta Qumranica Electronica, edition ${hit.id} (${T3TOOLS.sqeTextURL(hit.id)}), read ${new Date().toISOString().slice(0, 10)}. ${r.licence}`, text: r.xml, request: o.request || null });
		save(dir, p);
		console.log(`Added ${m.id}: ${r.name}, ${r.lines} line(s), ${r.signs} sign(s)${r.variants ? `, ${r.variants} sign(s) with alternative readings (the first followed)` : ''}. ${/BY-SA|ShareAlike/.test(r.licence) ? 'Licence CC BY-SA 4.0: credit the SQE editors.' : ''}`);
	},

	// the edition's words as a Text-Fabric dataset (for the ETCBC / Text-Fabric community: A = use(...) on the folder)
	tf(dir, o) {
		const p = load(dir), pub = T3ED.publication(p);
		const files = T3TOOLS.tfExport(pub.xml, { title: (p.item && (p.item.witness + ' — ' + p.item.section)) || '', license: o.license || '' });
		if (!files) throw new Error('The edition has no <w> words to export: Text-Fabric needs word tokens (Annotate or Transcribe with <w>).');
		const out = path.resolve(o.out || path.join(dir, 'tf'));
		fs.mkdirSync(out, { recursive: true });
		for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(out, name), data);
		console.log(`Wrote ${Object.keys(files).length} Text-Fabric features to ${out}: ${Object.keys(files).join(', ')}`);
	},

	// a IIIF Presentation 3 manifest from a one-file-per-document TOML declaration (the dse-as/i3f shape)
	iiif(dir, o) {
		if (!o.toml) throw new Error('give --toml FILE (mf_id/mf_lang/mf_label + [mf_data] info.json URLs)');
		const mf = T3ED.iiifManifestFromToml(fs.readFileSync(o.toml, 'utf8'), { id: o.id, baseUrl: o['base-url'], width: o.width, height: o.height });
		if (!mf) throw new Error('no [mf_data] image URLs in the TOML file');
		const out = path.resolve(o.out || path.join(dir, 'manifest.json'));
		fs.mkdirSync(path.dirname(out), { recursive: true });
		fs.writeFileSync(out, JSON.stringify(mf, null, 2) + '\n');
		console.log(`Wrote ${mf.items.length} canvas manifest to ${out}`);
	},

	// a tabular file (CSV/TSV) as a TEI <table> material (the Chandra-tables lesson)
	table(dir, o) {
		if (!o.file) throw new Error('give --file FILE (.csv or .tsv)');
		const p = load(dir);
		const xml = T3TOOLS.csvToTable(fs.readFileSync(o.file, 'utf8'), { delimiter: o.delimiter, head: o.head !== 'false' });
		if (!xml) throw new Error('no rows in the table file');
		const m = T3ED.addMaterial(p, { kind: 'text', label: o.label || path.basename(o.file), provenance: o.provenance || `Table from ${path.basename(o.file)}, read ${new Date().toISOString().slice(0, 10)}${o.preprocess ? `; preprocessing: ${o.preprocess}` : ''}.`, text: xml, request: o.request || null });
		save(dir, p);
		console.log(`Added ${m.id}: ${xml.split('\n').length - 2} row(s) as a TEI table.`);
	},

	// harvest OAI-PMH records as a text material (--file reads a saved response, for offline work)
	async oai(dir, o) {
		const limit = +(o.pages || 5);
		let xml = '', pages = 0, token = '';
		const records = [];
		const escX = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		do {
			if (o.file) { xml = fs.readFileSync(o.file, 'utf8'); }
			else {
				if (!o.url) throw new Error('give --url ENDPOINT (or --file FILE with a saved OAI-PMH response)');
				const u = new URL(o.url);
				if (token) u.searchParams.set('resumptionToken', token);
				else { u.searchParams.set('verb', 'ListRecords'); u.searchParams.set('metadataPrefix', o.prefix || 'oai_dc'); if (o.set) u.searchParams.set('set', o.set); }
				const r = await fetch(u);
				if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
				xml = await r.text();
			}
			const got = T3TOOLS.parseOAIPMH(xml);
			got.forEach(x => records.push(x));
			token = got.resumptionToken || '';
			pages++;
		} while (token && pages < limit && !o.file);
		const p = load(dir);
		const text = '<listBibl>\n' + records.map((r, i) =>
			`<bibl xml:id="oai${i + 1}"><title>${escX((r.title || []).join('; '))}</title>${r.creator.length ? `<author>${escX(r.creator.join('; '))}</author>` : ''}${r.date.length ? `<date>${escX(r.date.join('; '))}</date>` : ''}<idno type="oai">${escX(r.id)}</idno>${r.rights.length ? `<note type="rights">${escX(r.rights.join('; '))}</note>` : ''}</bibl>`).join('\n') + '\n</listBibl>';
		const m = T3ED.addMaterial(p, { kind: 'text', label: o.label || `OAI-PMH harvest`, provenance: `OAI-PMH${o.url ? ' from ' + o.url : ' (saved response ' + path.basename(o.file) + ')'}${o.set ? ', set ' + o.set : ''}, ${pages} page(s), read ${new Date().toISOString().slice(0, 10)}.`, text, request: o.request || null });
		save(dir, p);
		console.log(`Added ${m.id}: ${records.length} record(s) from ${pages} OAI-PMH page(s)${token ? ' (more available; raise --pages)' : ''}.`);
	},

	// candidate mentions from an external NER pass (GLiNER etc.): cluster them for Entities
	ner(dir, o) {
		if (!o.file) throw new Error('give --file FILE (JSON array of {text|name, type?, context?, ref?})');
		const mentions = JSON.parse(fs.readFileSync(o.file, 'utf8'));
		const clusters = T3TOOLS.clusterMentions(mentions);
		const p = load(dir);
		p.entityCandidates = clusters;
		save(dir, p);
		console.log(`${mentions.length} mention(s) → ${clusters.length} candidate cluster(s) stored for Entities:`);
		clusters.slice(0, 20).forEach(c => console.log(`  ${c.forms.join(' / ')} (${c.count})`));
	},

	// person-attribute suggestions by consensus/dissent (the gendertagger lesson)
	attributes(dir, o) {
		if (!o.file) throw new Error('give --file FILE (JSON array of {person, attribute, value, method, source?, date?})');
		const suggestions = JSON.parse(fs.readFileSync(o.file, 'utf8'));
		const p = load(dir);
		p.entityAttributes = p.entityAttributes || {};
		const grouped = {};
		for (const s of suggestions) { if (!s.person) continue; (grouped[s.person] = grouped[s.person] || []).push(s); }
		for (const [person, list] of Object.entries(grouped)) p.entityAttributes[person] = T3TOOLS.attributeSuggestions(list);
		save(dir, p);
		for (const [person, attrs] of Object.entries(p.entityAttributes)) {
			for (const [attr, r] of Object.entries(attrs))
				console.log(`${person} ${attr}: ${r.dissent ? 'DISSENT ' + r.values.map(v => `${v.value} (${v.methods.map(m => m.method).join(', ')})`).join(' vs ') : `consensus ${r.verdict} (${r.values[0].methods.map(m => m.method + (m.source ? ' via ' + m.source : '')).join(', ')})`}`);
		}
		if (o.accept) {
			const m = /^([^:]+):(\w+)=(.+)$/.exec(o.accept);
			if (!m) throw new Error('--accept NAME:ATTRIBUTE=VALUE');
			const tei = T3TOOLS.applyAttributes(`<person><persName>${m[1]}</persName></person>`, [{ attribute: m[2], value: m[3] }]);
			console.log(`Accepted suggestion as TEI (apply it in Entities): ${tei}`);
		}
	},

	// a fixed-scan benchmark for transcription/preprocessing variants (the table-cage lesson):
	// CER/WER of each hypothesis against the gold (approved Transcribe by default), best first
	bench(dir, o) {
		let gold = '', goldLabel = 'approved Transcribe';
		if (o.gold) { gold = fs.readFileSync(o.gold, 'utf8'); goldLabel = path.basename(o.gold); }
		else {
			const p = load(dir);
			gold = T3ED.approvedWork(p, 'transcribe') || '';
			if (!gold) throw new Error('no approved Transcribe to use as gold; give --gold FILE');
		}
		const hyps = [].concat(o.hyp || []);
		if (!hyps.length) throw new Error('give --hyp LABEL=FILE for each hypothesis (repeatable)');
		const strip = s => String(s || '').replace(/<[^>]+>/g, ' ');
		const rows = hyps.map(h => {
			const eq = h.indexOf('=');
			const label = eq > 0 ? h.slice(0, eq) : path.basename(h);
			const file = eq > 0 ? h.slice(eq + 1) : h;
			const sc = T3ED.draftScore(strip(fs.readFileSync(file, 'utf8')), strip(gold));
			return { label, file: path.basename(file), cer: sc ? sc.cer : null, wer: sc ? sc.wer : null, chars: sc ? sc.chars : 0, words: sc ? sc.words : 0 };
		}).sort((a, b) => (a.cer ?? 9) - (b.cer ?? 9));
		const pc = x => x == null ? '–' : (x * 100).toFixed(2) + '%';
		console.log(`Benchmark against ${goldLabel}${o.preprocess ? ` (preprocessing: ${[].concat(o.preprocess).join('; ')})` : ''}:`);
		rows.forEach(r => console.log(`  ${r.label.padEnd(24)} CER ${pc(r.cer).padStart(8)}  WER ${pc(r.wer).padStart(8)}  (${r.chars} gold chars, ${r.file})`));
		if (o.out) {
			const report = { gold: goldLabel, at: new Date().toISOString(), preprocessing: [].concat(o.preprocess || []), rows };
			fs.writeFileSync(path.resolve(o.out), JSON.stringify(report, null, 2) + '\n');
			console.log(`Wrote ${o.out}`);
		}
	},

	// re-score stored cycles against the approved text (no model calls): drafts as
	// stored (blocks.WORK) can be re-scored after the scoring rules change, e.g. the
	// look-alike fold in draftScore, without paying for another draft
	rescore(dir, o) {
		const stage = o.stage || 'transcribe';
		if ((T3ED.STAGES || []).indexOf(stage) < 0) throw new Error(`unknown stage: ${stage} (give --stage STAGE)`);
		const p = load(dir);
		const gold = T3ED.approvedWork(p, stage) || '';
		if (!gold) throw new Error(`no approved ${stage} to score against; approve ${stage} first`);
		const cycles = (((p.phases || {})[stage] || {}).cycles || []).filter(c => c && c.blocks && c.blocks.WORK);
		if (!cycles.length) throw new Error(`no stored ${stage} cycles with a WORK block to rescore`);
		const pc = x => x == null ? '–' : (x * 100).toFixed(2) + '%';
		const rows = cycles.map((c, i) => {
			const sc = T3ED.draftScore(c.blocks.WORK, gold);
			return { cycle: c.n != null ? c.n : i + 1, model: c.model || '', cer: sc ? sc.cer : null, wer: sc ? sc.wer : null, chars: sc ? sc.chars : 0, words: sc ? sc.words : 0 };
		});
		console.log(`Rescore of stored ${stage} cycles against approved ${stage} (${rows.length} cycle(s), no model calls):`);
		rows.forEach(r => console.log(`  cycle ${r.cycle}${r.model ? ` (${r.model})` : ''} CER ${pc(r.cer).padStart(8)}  WER ${pc(r.wer).padStart(8)}  (${r.chars} gold chars)`));
		if (o.out) {
			const report = { stage, gold: `approved ${stage}`, at: new Date().toISOString(), rows };
			fs.writeFileSync(path.resolve(o.out), JSON.stringify(report, null, 2) + '\n');
			console.log(`Wrote ${o.out}`);
		}
	},

	// catalogue records from an external TEI <msDesc> file (Digital Bodleian, Beta maṣāḥǝft, vHMML …) as text materials
	msdesc(dir, o) {
		if (!o.file || !fs.existsSync(o.file)) throw new Error('give --file FILE.tei.xml (a TEI document holding <msDesc> records)');
		if (typeof T3TOOLS === 'undefined' || !T3TOOLS.readMsDesc) for (const f of scripts(['thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
		const recs = T3TOOLS.readMsDesc(fs.readFileSync(path.resolve(o.file), 'utf8'));
		if (!recs.length) throw new Error(`No <msDesc> records in ${o.file}.`);
		const p = load(dir);
		const label = o.label || ('msDesc: ' + recs.map(r => r.shelfmark || r.title || r.id || '?').join('; '));
		const m = T3ED.addMaterial(p, { kind: 'text', label, provenance: o.provenance || `Parsed from ${path.basename(o.file)} by THREAD3`, text: recs.map(r => r.xml).join('\n'), request: o.request || null });
		save(dir, p);
		console.log(`Added ${m.id}: ${recs.length} msDesc record(s) — ${label}.`);
	},

	// G2: ask Wikidata whether each item the Entities draft links to exists, as "Look up Wikidata links" does in the browser
	async links(dir) {
		const p = load(dir), c = p.phases.entities.cycles.at(-1), work = (c && c.curated && c.curated.WORK) || T3ED.approvedWork(p, 'entities');
		if (!work) throw new Error('Entities has no draft yet');
		const q = T3TOOLS.checkEntities(work).wikidata;
		if (!q.length) { console.log('No Wikidata links to look up.'); return; }
		const l = await T3TOOLS.wikidataLabels(q, fetch);
		p.tools = p.tools || {}; p.tools.wikidata = Object.assign(p.tools.wikidata || {}, l);
		save(dir, p);
		for (const x of q) console.log(`  ${x}: ${l[x] || 'NO SUCH ITEM'}`);
	},

	// fetch one passage by reference from a DTS 1.0 server (TEI to stdout or --out)
	async dts(dir, o) {
		const [endpoint, ref] = o._ || [];
		if (!endpoint || !ref) throw new Error('usage: dts DIR ENDPOINT REF [--collection ID] [--out FILE]');
		const r = await T3TOOLS.dtsFetch(endpoint, ref, { collection: o.collection, fetch });
		if (o.out) { fs.writeFileSync(path.resolve(o.out), r.text); console.log(`wrote ${r.text.length} chars from ${r.resource} (${ref})`); }
		else process.stdout.write(r.text.endsWith('\n') ? r.text : r.text + '\n');
	},

	// MiDRASH (ERC Synergy): cache the viewer's open static JSON locally, then find a work's copies.
	// No licence is stated for the index files yet, so the cache and the
	// materials made from it stay local and say so. The backend API is never called here, and no
	// Origin header is ever spoofed; fetches send an honest THREAD3 User-Agent.
	async midrash(dir, o) {
		if (typeof T3TOOLS === 'undefined' || !T3TOOLS.midrashWorks) for (const f of scripts(['thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
		const UA = { 'User-Agent': 'THREAD3 (scholarly edition workbench)' };
		const sub = o._[0];
		if (sub === 'index') {
			const from = o.from || (T3TOOLS.MIDRASH_VIEWER + '/data');
			const files = [];
			for (const f of T3TOOLS.MIDRASH_INDEX_FILES) {
				const dest = path.join(dir, f.name);
				fs.mkdirSync(path.dirname(dest), { recursive: true });
				if (/^https?:/.test(from)) {
					const url = from.replace(/\/$/, '') + '/' + f.name;
					const r = await fetch(url, { headers: UA });
					if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
					fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
				} else {
					const src = path.join(path.resolve(from), f.name);
					if (!fs.existsSync(src)) { if (f.name.indexOf('refs/') === 0) { console.log(`skip ${f.name}: not in ${from}`); continue; } throw new Error(`${src} is missing: --from DIR needs library.json and works/index.json`); }
					fs.copyFileSync(src, dest);
				}
				files.push(f.name);
			}
			fs.writeFileSync(path.join(dir, 'cache.json'), JSON.stringify({ fetchedAt: new Date().toISOString(), source: from, files }, null, 2) + '\n');
			try { console.log(`library.json: ${T3TOOLS.libraryList(JSON.parse(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'))).length} manuscripts`); } catch (e) {}
			console.log(`Cached ${files.length} MiDRASH index file(s) in ${dir} (source ${from}). No licence is stated for these files yet: keep the cache local.`);
			return;
		}
		if (sub === 'works') {
			if (!o.query) throw new Error('give --query TITLE (Hebrew or transliterated)');
			const cacheDir = path.resolve(o.cache || path.join(ROOT, 'data/third-party/midrash/cache'));
			let works, lib;
			try { works = JSON.parse(fs.readFileSync(path.join(cacheDir, 'works/index.json'), 'utf8')); lib = JSON.parse(fs.readFileSync(path.join(cacheDir, 'library.json'), 'utf8')); }
			catch (e) { throw new Error(`no MiDRASH index cache in ${cacheDir}: run \`thread3 midrash ${cacheDir} index --from <dir|url>\` first (${e.message})`); }
			const p = load(dir);
			const hits = T3TOOLS.midrashWorks(works, lib, o.query);
			const today = new Date().toISOString().slice(0, 10);
			const prov = `MiDRASH works index (mssearch.midrash.eu), cache ${cacheDir}; no licence stated yet (Gate 0): keep local, do not redistribute.`;
			const m = T3ED.addMaterial(p, { kind: 'text', label: `Known copies (MiDRASH works index, generated ${today})`, provenance: prov, text: T3TOOLS.midrashCopiesTable(hits, today) });
			console.log(`Added ${m.id}: ${hits.length} work(s), ${hits.reduce((n, h) => n + h.copies.length, 0)} copies for "${o.query}".`);
			if (o.add) {
				const byShelf = {}, allCopies = {};
				T3TOOLS.libraryList(lib).forEach(e => { if (e.shelfmark) byShelf[e.shelfmark] = e; });
				hits.forEach(h => h.copies.forEach(c => { allCopies[c.shelfmark] = c; }));
				for (const shelf of String(o.add).split(',').map(s => s.trim()).filter(Boolean)) {
					const copy = allCopies[shelf];
					if (!copy) throw new Error(`${shelf} is not among the copies found for "${o.query}"`);
					let metadata = null;
					if (copy.ktivUrl) { try { const r = await fetch(copy.ktivUrl, { headers: UA }); if (r.ok) metadata = await r.json(); } catch (e) {} }
					const w = T3TOOLS.midrashWitness(copy, byShelf[shelf] || {}, metadata);
					const wm = T3ED.addMaterial(p, { kind: 'text', label: `${shelf} (MiDRASH witness)`,
						provenance: `MiDRASH index + KTIV record ${copy.ktivUrl || '(not fetched)'}; IIIF manifest ${w.manifestUrl}. No licence stated by MiDRASH yet (Gate 0): keep local. Siglum ${w.siglum}.`,
						text: w.msDesc, manifest: w.manifestUrl ? { url: w.manifestUrl, label: shelf, metadata: [] } : undefined });
					console.log(`Added ${wm.id}: witness ${shelf} (${w.siglum})`);
				}
			}
			save(dir, p);
			return;
		}
		if (sub === 'geniza') {
			if (!o.file || !o.id) throw new Error('give --file DUMP.txt and --id <NLI 99 system number>');
			const txt = fs.readFileSync(path.resolve(o.file), 'utf8');
			const lines = T3TOOLS.midrashGeniza(txt, o.id);
			if (!lines.length) throw new Error(`no fragment with NLI id ${o.id} in ${o.file}`);
			const p = load(dir);
			const m = T3ED.addMaterial(p, { kind: 'text', label: `${o.id} (MiDRASH Geniza machine reading)`,
				provenance: `MiDRASH Geniza dump (kraken 5.3.1, Zenodo 17734473, CC BY 4.0), fragment ${o.id}, read ${new Date().toISOString().slice(0, 10)}.`,
				text: T3TOOLS.midrashGenizaPage(txt, o.id),
				machineReading: { model: 'Geniza dump (kraken 5.3.1)', lines, pageId: String(o.id) } });
			save(dir, p);
			console.log(`Added ${m.id}: ${lines.length} line(s) for ${o.id}.`);
			return;
		}
		if (sub === 'page') {
			const [shelf, folio] = o._.slice(1);
			if (!shelf || (!folio && !o.file)) throw new Error('usage: midrash DIR page SHELF FOLIO [--file saved.json] [--api]');
			let json;
			if (o.file) json = JSON.parse(fs.readFileSync(path.resolve(o.file), 'utf8'));
			else {
				if (!(o.api || process.env.THREAD3_MIDRASH_API)) throw new Error('the MiDRASH API is used only with --api (settings.midrashApi), after Gate 0 permission from the MiDRASH project. File-based import (saved JSON, PAGE XML, Geniza dump) needs no permission: use --file.');
				await new Promise(r => setTimeout(r, 1000));
				const url = T3TOOLS.MIDRASH_API + '/viewer/transcription?shelf=' + encodeURIComponent(shelf) + '&canvas_id=' + encodeURIComponent(folio);
				const r = await fetch(url, { headers: UA });
				if (!r.ok) throw new Error(`MiDRASH API HTTP ${r.status} for ${shelf} ${folio} (expected until Gate 0 permission is granted; file-based import always works)`);
				json = await r.json();
				const cacheDir = path.join(dir, '.thread3', 'midrash-cache');
				fs.mkdirSync(cacheDir, { recursive: true });
				fs.writeFileSync(path.join(cacheDir, (shelf + '-' + folio).replace(/[^A-Za-z0-9_-]/g, '-') + '.json'), JSON.stringify(json, null, 2) + '\n');
			}
			const lines = T3TOOLS.midrashLines(json);
			const p = load(dir);
			const m = T3ED.addMaterial(p, { kind: 'text', label: `${shelf} ${folio || ''} (MiDRASH machine reading)`.trim(),
				provenance: `MiDRASH machine transcription ${json.source || ''} for ${shelf}${folio ? ' ' + folio : ''}, read ${new Date().toISOString().slice(0, 10)}. No licence stated for the viewer API yet (Gate 0): keep local.`,
				text: T3TOOLS.midrashPage(json),
				machineReading: { model: json.source || 'MiDRASH HTR', lines: lines.map(l => l.text), pageId: folio ? String(folio) : undefined } });
			save(dir, p);
			console.log(`Added ${m.id}: ${lines.length} line(s) for ${shelf}${folio ? ' ' + folio : ''}.`);
			return;
		}
		throw new Error('midrash subcommand: index | works | page | geniza');
	},
};
