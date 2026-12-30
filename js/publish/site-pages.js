/*
	publish/site-pages.js - generated reading-site pages: provenance, names/indexes, viewer, units, versions, lexicon, insights, review queue. Part of T3PUB (thread3-publish.js).
	Split from site.js in the Phase A modularization: function blocks moved
	verbatim; cross-part calls go through late().
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), settingsOf = late('settingsOf'), styleSheet = late('styleSheet'),
		oddDocument = late('oddDocument'), html = late('html'), readMsd = late('readMsd');
	var posOf = late('posOf'), slotStore = late('slotStore'), site = late('site');
	// "How this edition was made": the <change> records in the edition's revisionDesc, as a page
	function madePage(xml, opts) {
		var rd = /<revisionDesc\b[\s\S]*?<\/revisionDesc>/.exec(xml || '');
		if (!rd) return null;
		var esc = function(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }, rows = [], m, re = /<change\b([^>]*)>([\s\S]*?)<\/change>/g;
		var LABEL = { editor: 'written by a person', 'model-draft': 'model draft, approved as drafted', 'model-draft-edited': 'model draft, edited by a person', 'provenance-summary': 'phase summary', 'machine-approved': 'model draft, machine-approved, not reviewed', pasted: 'pasted reply, approved by a person' };
		var kinds = {};
		while ((m = re.exec(rd[0]))) {
			var when = (/\bwhen="([^"]*)"/.exec(m[1]) || [])[1] || '', kind = (/\btype="([^"]*)"/.exec(m[1]) || [])[1] || '';
			if (kind) kinds[kind] = (kinds[kind] || 0) + 1;
			rows.push('<tr' + (kind === 'machine-approved' ? ' class="mach"' : '') + '><td>' + esc(when) + '</td><td>' + (kind ? '<span class="k k-' + esc(kind) + '">' + esc(LABEL[kind] || kind) + '</span> ' : '') + m[2].replace(/<[^>]+>/g, '') + '</td></tr>');
		}
		if (!rows.length) return null;
		var st = settingsOf(opts);
		// no change drafted by a model (THREAD3's own aligner is an algorithm) or pasted from one: the editor wrote it all
		var noModel = !/drafted by (?!THREAD3 )|pasted by hand|machine-approved/.test(rd[0]);
		var how = noModel ? 'Every phase was written by the editor, without a language model, then checked automatically and approved.'
			: kinds['machine-approved'] ? 'A language model drafted the phases, THREAD3 checked each draft automatically, and ' + (Object.keys(kinds).length === 1 ? 'every phase was approved by the machine (Autopilot): no person has reviewed this text.' : 'some phases were approved by the machine (Autopilot) without a person reviewing them; they are marked below.')
			: 'Each phase was drafted (by a language model or by the editor), checked automatically, corrected and approved by the editor.';
		var tally = Object.keys(kinds).map(function(k) { return kinds[k] + ' ' + esc(LABEL[k] || k); }).join(' · ');
		// with the project: which models, the editor's guidance, and how far each first draft was from the approved text
		var detail = '';
		var R = null;
		try { R = opts && opts.project && opts.project.phases && typeof T3ED !== 'undefined' && T3ED.report ? T3ED.report(opts.project) : null; } catch (e) { R = null; }
		if (R) {
			if ((R.randomCheck || []).length) detail += '<h2>Random check of the transcription</h2><p>' + R.randomCheck.map(esc).join(' ') + '</p>\n';
			var pc = function(x) { return (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%'; };
			var dr = R.phases.filter(function(p) { return p.drafts; }).map(function(p) {
				var f = p.scores && p.scores[0];
				return '<tr><td>' + esc(p.label) + '</td><td>' + esc(p.models.join(', ') || 'the editor') + '</td><td>' + p.drafts + '</td><td>' + (p.sentBack.length || '') + '</td><td>' + (f ? pc(f.cer) + ' / ' + pc(f.wer) : '') + '</td></tr>';
			}).join('\n');
			if (dr) detail += '<h2>Phase by phase</h2><p>Who drafted each phase, how many drafts it took, how many were sent back with the editor’s feedback, and how far the first draft’s text was from the approved text (character / word error rate; markup and notes left out).'
				+ (kinds['machine-approved'] ? ' Where the machine approved, an error rate of 0% means only that nothing changed after the draft, not that it is right.' : '') + '</p>'
				+ '<table><thead><tr><td>Phase</td><td>Drafted by</td><td>Drafts</td><td>Sent back</td><td>First draft CER / WER</td></tr></thead><tbody>' + dr + '</tbody></table>\n';
		}
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>How this edition was made</title>'
			+ '<style>body{font:16px/1.5 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse;width:100%;margin:0 0 1.5rem}td{border-bottom:1px solid #ddd;padding:.3rem .4rem;vertical-align:top}td:first-child{white-space:nowrap;color:#555}thead td{font:600 .8rem sans-serif;color:#555}.k{font:.75rem sans-serif;border:1px solid #999;border-radius:3px;padding:0 .3rem;white-space:nowrap}.k-machine-approved{border-color:#d97706;color:#b45309}tr.mach td{background:#fffbeb}@media (prefers-color-scheme:dark){body{background:#1b1a18;color:#e6e2da}a{color:#e08f7c}td{border-color:#44403a}tr.mach td{background:#3a2e14}}</style></head><body>\n'
			+ '<nav><a href="index.html">Reading edition</a> · How this edition was made · <a href="edition.xml">TEI source</a></nav>\n'
			+ '<h1>How this edition was made</h1><p>' + esc(st.title || 'This edition') + ' was prepared phase by phase in THREAD3. ' + how + '</p>' + (tally ? '<p>Approved steps: ' + tally + '.</p>' : '') + '\n'
			+ detail + '<h2>Each approved step</h2><p>As recorded in the TEI header (<code>revisionDesc</code>), each <code>&lt;change&gt;</code> typed by who made it.</p>\n'
			+ '<table><tbody>' + rows.join('\n') + '</tbody></table>\n</body></html>\n';
	}


	// index of names and subjects, from T3ED.nameIndex (passed as opts.index)
	// table is the search page's names, when there is one: each name in it links to a search for all its spellings
	function namesPage(index, opts, table) {
		if (!index || !index.length) return null;
		var esc = function(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
		var st = settingsOf(opts), groups = {}, order = [];
		index.forEach(function(e) { if (!groups[e.type]) { groups[e.type] = []; order.push(e.type); } groups[e.type].push(e); });
		var heads = { person: 'People', place: 'Places', org: 'Organizations', object: 'Objects' };
		var body = order.map(function(t) {
			return '<h2>' + esc(heads[t] || t) + '</h2><ul>' + groups[t].map(function(e) {
				var auth = [].concat(e.authority || []).filter(function(u) { return /^https?:/.test(u); }).map(function(u) { return ' <a href="' + esc(u) + '">↗</a>'; }).join('');
				var forms = (e.forms || []).filter(function(f) { return f !== e.name; });
				return '<li id="' + esc(e.id) + '"><b>' + esc(e.name) + '</b>' + auth + (forms.length ? ' <i>(' + forms.map(esc).join(', ') + ')</i>' : '') + ((e.pages || []).length ? ': ' + e.pages.map(esc).join(', ') : '')
					+ (table || []).filter(function(x) { return x.ref && x.id === e.id; }).slice(0, 1).map(function(x) { return ' · <a href="search.html?name=' + esc(encodeURIComponent(e.id)) + '">' + x.at.length + (x.at.length === 1 ? ' passage' : ' passages') + '</a>'; }).join('') + '</li>';
			}).join('\n') + '</ul>';
		}).join('\n');
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Index of names</title>'
			+ '<style>body{font:16px/1.5 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem}li{margin:.2rem 0}</style></head><body>\n'
			+ '<nav><a href="index.html">Reading edition</a> · Index of names</nav>\n<h1>Index of names</h1><p>' + esc(st.title || 'This edition') + ': each name, its spellings in the text, and the pages where it occurs.</p>\n' + body + '\n</body></html>\n';
	}


	/*
		Back-matter indexes, from the approved
		phases: an index locorum of the passages Parallels and Commentary
		cite (<ref cRef>), in canonical book order, each with the places in
		this edition that cite it; and an index verborum of every lemma
		Annotate gave, with its forms and the units it occurs in. The index
		of names is names.html. SETTINGS.indexes, when given, chooses which
		to publish ("locorum", "verborum").

	*/
	function indexLocorum(project) { return typeof T3ED !== 'undefined' && T3ED.indexLocorum ? T3ED.indexLocorum(project) : []; }


	function indexVerborum(project) { return typeof T3ED !== 'undefined' && T3ED.indexVerborum ? T3ED.indexVerborum(project) : []; }


	function indexesPage(project, opts, names) {
		var st = settingsOf(opts), want = Array.isArray(st.indexes) ? st.indexes : ['locorum', 'verborum'];
		var loc = want.indexOf('locorum') >= 0 ? indexLocorum(project) : [], verb = want.indexOf('verborum') >= 0 ? indexVerborum(project) : [];
		if (!loc.length && !verb.length) return null;
		var esc = function(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
		var LABEL = { parallels: 'parallels', commentary: 'commentary' };
		var body = '';
		if (loc.length) body += '<h2 id="locorum">Index of passages cited</h2><ul>' + loc.map(function(e) {
			return '<li><b>' + esc(e.cRef) + '</b>: ' + e.places.map(function(p) { return (p.target ? esc(p.target) + ' ' : '') + '<small>(' + LABEL[p.stage] + (p.kind && P.PARALLEL_KINDS[p.kind] ? ': ' + P.PARALLEL_KINDS[p.kind].toLowerCase() : '') + ')</small>'; }).join('; ') + '</li>';
		}).join('\n') + '</ul>\n';
		if (verb.length) body += '<h2 id="verborum">Index of words</h2><ul>' + verb.map(function(e) {
			var forms = e.forms.filter(function(f) { return f !== e.lemma; });
			return '<li><b>' + esc(e.lemma) + '</b>' + (forms.length ? ' <i>(' + forms.map(esc).join(', ') + ')</i>' : '') + ' ×' + e.count + (e.refs.length ? ': ' + e.refs.map(esc).join(', ') : '') + '</li>';
		}).join('\n') + '</ul>\n';
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Indexes</title>'
			+ '<style>body{font:16px/1.5 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem}li{margin:.2rem 0}</style></head><body>\n'
			+ '<nav><a href="index.html">Reading edition</a> · Indexes' + (names ? ' · <a href="names.html">Index of names</a>' : '') + '</nav>\n<h1>Indexes</h1><p>' + esc(st.title || 'This edition')
			+ (loc.length ? ': <a href="#locorum">passages cited</a> (' + loc.length + ')' : '') + (verb.length ? (loc.length ? ', ' : ': ') + '<a href="#verborum">words</a> (' + verb.length + ' lemmata)' : '') + '.</p>\n'
			+ body + '</body></html>\n';
	}


	// the side-by-side viewer (facsimile, text, translation), from the RELS 398 template passed as opts.viewer;
	// its settings point at files in the site, and OpenSeadragon is bundled, so the page makes no third-party calls
	function viewerPage(xml, opts) {
		if (!opts || !opts.viewer) return null;
		var cfg = { view: 'diplomatic', source: 'edition.xml' };
		var g = /<graphic\b[^>]*\burl="([^"]+)"/.exec(xml), url = g ? ((opts.images || {})[g[1]] || g[1]) : '';
		if (/^https?:/.test(url)) {
			var iiif = url.match(/^(.*)\/full\/[^/]+\/0\/default\.(jpg|png)$/);
			if (iiif) cfg.iiif = iiif[1] + '/info.json'; else cfg.image = url;
		}
		return opts.viewer
			.replace(/(<script id="edition-config" type="application\/json">)[\s\S]*?(<\/script>)/, function(m, a, b) { return a + '\n' + JSON.stringify(cfg, null, 2) + '\n' + b; })
			.replace(/<script src="https:\/\/[^"]*openseadragon[^"]*"/, '<script src="openseadragon.min.js"');
	}


	/*
		A browser of the variation units (the Apparatus Explorer lesson,
		from the Greek New Testament apparatus browsers): every <app> as a
		row with its unit, lemma and readings by witness, a filter for the
		units where a chosen witness departs from the lemma, and a filter
		by reading type. Built from edition.xml; needs no server.

	*/
	function unitsPage(xml, opts) {
		opts = opts || {};
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		if (!DP || !/<app\b/.test(String(xml || ''))) return null;
		var all = P.all;
		var root = new DP().parseFromString(xml, 'application/xml').documentElement, units = [], sigla = [], types = [];
		all(root, 'app').forEach(function(a, i) {
			var e = P.appEntry(a), lem = e.r.filter(function(r) { return r.lem; })[0], u = { n: e.n || String(i + 1), lem: lem ? lem.h : '', lemWit: lem ? lem.w.join(' ') : '', lemMore: lem ? P.appSourcesHTML(lem.s) + P.appNotesHTML(lem.notes) : '', rdgs: [], notes: P.appNotesHTML(e.notes) };
			e.r.filter(function(r) { return !r.lem; }).forEach(function(r) {
				var w = r.w.join(' '), t = r.t;
				u.rdgs.push({ text: r.h, wit: w, type: t, src: P.appSourcesHTML(r.s), notes: P.appNotesHTML(r.notes) });
				w.split(' ').filter(Boolean).forEach(function(x) { if (sigla.indexOf(x) < 0) sigla.push(x); });
				if (t && types.indexOf(t) < 0) types.push(t);
			});
			if (u.rdgs.length) units.push(u);
		});
		if (!units.length) return null;
		var st = settingsOf(opts), title = st.title || opts.title || 'Edition';
		var rows = units.map(function(u, i) {
			var ws = u.rdgs.map(function(r) { return r.wit; }).join(' '), ts = u.rdgs.map(function(r) { return r.type; }).filter(Boolean).join(' ');
			return '<tr data-w=" ' + esc(ws) + ' " data-t=" ' + esc(ts) + ' "><td>' + esc(u.n) + '</td><td>' + (u.lem || '<i>om.</i>') + (u.lemWit ? ' <span class="wit">' + esc(u.lemWit) + '</span>' : '') + u.lemMore + '</td><td>'
				+ u.rdgs.map(function(r) { return (r.text || '<i>om.</i>') + (r.wit ? ' <span class="wit">' + esc(r.wit) + '</span>' : '') + r.src + (r.type ? ' <span class="type">(' + esc(r.type) + ')</span>' : '') + r.notes; }).join('; ') + u.notes + '</td></tr>';
		}).join('\n');
		var opt = function(v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; };
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Variation units: ' + esc(title) + '</title>'
			+ '<style>body{font-family:Georgia,serif;max-width:60rem;margin:1rem auto;padding:0 16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:.3rem;text-align:left;vertical-align:top}.wit{color:#555;font-size:.85em}.type{color:#777;font-size:.85em}tr[hidden]{display:none}label{margin-right:1rem}</style></head><body>'
			+ '<h1>Variation units</h1><p><a href="index.html">' + esc(title) + '</a>. ' + units.length + ' units, ' + sigla.length + ' witnesses.</p>'
			+ '<p><label>Where witness <select id="wit"><option value="">any</option>' + sigla.map(opt).join('') + '</select> departs from the lemma</label>'
			+ (types.length ? '<label>Reading type <select id="typ"><option value="">any</option>' + types.map(opt).join('') + '</select></label>' : '') + ' <span id="count" aria-live="polite"></span></p>'
			+ '<table><thead><tr><th>Unit</th><th>Lemma</th><th>Readings</th></tr></thead><tbody id="units">\n' + rows + '\n</tbody></table>'
			+ '<script>(function(){var w=document.getElementById("wit"),t=document.getElementById("typ"),c=document.getElementById("count"),rs=[].slice.call(document.querySelectorAll("#units tr"));'
			+ 'function go(){var a=w.value,b=t?t.value:"",k=0;rs.forEach(function(r){var on=(!a||r.dataset.w.indexOf(" "+a+" ")>=0)&&(!b||r.dataset.t.indexOf(" "+b+" ")>=0);r.hidden=!on;if(on)k++;});c.textContent=k+" of "+rs.length+" units";}'
			+ 'w.addEventListener("change",go);if(t)t.addEventListener("change",go);go();})();</script></body></html>';
	}

	/*
		A versions page (Humboldt v3's two families): a comparative table of every
		variation unit, and a pure per-version reading view — the text as that
		version prints it, with no variant markup. “Versions” here are the
		edition's witnesses treated as successive versions.

	*/
	function versionsPage(xml, opts) {
		opts = opts || {};
		var slot = slotStore(xml, opts);
		if (!slot) return null;
		var data = JSON.parse(slot), st = settingsOf(opts), title = st.title || 'Edition';
		var escH = function(t) { return esc(t); };
		var rows = data.segments.map(function(sg) {
			var vars = sg.variants.map(function(v) { return (v.text ? escH(v.text) : '<i>om.</i>') + ' <span class="wit">' + escH(v.wit.concat(v.source || []).join(' ')) + '</span>' + (v.type ? ' <span class="type">(' + escH(v.type) + ')</span>' : ''); }).join('; ');
			return '<tr><td>' + escH(sg.n) + '</td><td>' + escH(sg.lemma.text || '—') + ' <span class="wit">' + escH(sg.lemma.wit.concat(sg.lemma.source || []).join(' ')) + '</span></td><td>' + vars + '</td></tr>';
		}).join('\n');
		var pure = data.witnesses.map(function(w) {
			var parts = data.segments.map(function(sg) {
				var v = sg.variants.filter(function(x) { return x.wit.indexOf(w) >= 0; })[0];
				if (v) return '<span class="seg">' + escH(v.text) + '</span>';
				if (sg.lemma.wit.indexOf(w) >= 0 || (!sg.lemma.wit.length && !sg.lemma.source)) return '<span class="seg">' + escH(sg.lemma.text) + '</span>';
				return '<span class="seg lac" title="not in this version">·</span>';
			}).join(' ');
			return '<section class="pure" data-ver="' + escH(w) + '" hidden><h2>' + escH(w) + '</h2><p>' + parts + '</p></section>';
		}).join('\n');
		var chip = function(v, label) { return '<button type="button" data-ver="' + escH(v) + '">' + escH(label) + '</button>'; };
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Versions: ' + esc(title) + '</title>'
			+ '<style>body{font-family:Georgia,serif;max-width:60rem;margin:1rem auto;padding:0 16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:.3rem;text-align:left;vertical-align:top}.wit{color:#555;font-size:.85em}.type{color:#777;font-size:.85em}.seg.lac{color:#999}button{margin-right:.4rem}</style></head><body>'
			+ '<h1>Versions</h1><p><a href="index.html">' + esc(title) + '</a>. ' + data.segments.length + ' variation units across ' + data.witnesses.length + ' versions.</p>'
			+ '<p><button type="button" data-ver="">All versions (comparative)</button>' + data.witnesses.map(function(w) { return chip(w, w + ' alone'); }).join('') + '</p>'
			+ '<div id="comp"><table><thead><tr><th>Unit</th><th>Base reading</th><th>Other versions</th></tr></thead><tbody>\n' + rows + '\n</tbody></table></div>\n'
			+ pure + '\n<script>(function(){var bs=[].slice.call(document.querySelectorAll("button[data-ver]")),comp=document.getElementById("comp"),secs=[].slice.call(document.querySelectorAll("section.pure"));'
			+ 'bs.forEach(function(b){b.addEventListener("click",function(){var v=b.dataset.ver;comp.hidden=!!v;secs.forEach(function(s){s.hidden=s.dataset.ver!==v;});});});})();</script></body></html>';
	}



	/* ===== Phase 1 (hexapla-inspired): Lexicon, Insights, Review Queue pages ===== */


// Bilingual lexicon page
function lexiconPage(project, opts) {
	var lex = T3ED.bilingualLexicon ? T3ED.bilingualLexicon(project) : { entries: [], totalAligned: 0 };
	if (!lex.entries.length) return null;
	var st = settingsOf(opts), title = st.title || 'Edition';
	var rows = lex.entries.map(function(e) {
		return '<tr><td>' + esc(e.lemma) + '</td><td>' + esc(e.pos) + '</td><td>' + e.count + '</td><td>' + e.targets.map(function(t) { return esc(t.form) + ' (' + t.count + ')' + (t.units && t.units.length ? ' <small>' + t.units.map(esc).join(', ') + '</small>' : ''); }).join(', ') + '</td></tr>';
	}).join('\n');
	return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bilingual Lexicon · ' + esc(title) + '</title>'
		+ '<style>body{font:16px/1.5 Georgia,serif;max-width:60rem;margin:1rem auto;padding:0 16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:.3rem;text-align:left}input{width:100%;padding:.3rem;font:inherit;margin-bottom:1rem}mark{background:#fde68a}nav{font:14px sans-serif;margin-bottom:1rem}</style></head><body>'
		+ '<nav><a href="index.html">Reading edition</a> · Bilingual Lexicon</nav>'
		+ '<h1>Bilingual Lexicon</h1><p>' + esc(title) + ': ' + lex.entries.length + ' lemma entries, ' + lex.totalAligned + ' aligned tokens.</p>'
		+ '<input type="search" id="lexFilter" placeholder="Filter by lemma, POS, or target form…" aria-label="Filter lexicon">'
		+ '<table><thead><tr><th>Lemma</th><th>POS</th><th>Count</th><th>Target forms (count)</th></tr></thead><tbody id="lexRows">' + rows + '</tbody></table>'
		+ '<script>(function(){var f=document.getElementById("lexFilter"),rs=[].slice.call(document.querySelectorAll("#lexRows tr"));'
		+ 'f.addEventListener("input",function(){var q=f.value.toLowerCase();rs.forEach(function(r){r.hidden=!!q&&r.textContent.toLowerCase().indexOf(q)<0;});});})();</script>'
		+ '</body></html>\n';
}


// Alignment insights page
function insightsPage(project, opts) {
	var ins = T3ED.alignmentInsights ? T3ED.alignmentInsights(project) : { posMatrix: {}, unalignedSource: [], unalignedTarget: [] };
	var mats = T3ED.alignmentMatrix ? T3ED.alignmentMatrix(project) : [];
	if (!Object.keys(ins.posMatrix).length && !ins.unalignedSource.length && !ins.unalignedTarget.length && !mats.length) return null;
	var st = settingsOf(opts), title = st.title || 'Edition';
	// merge the per-tag counts by coarse POS (posOf reads @pos, UD tags and AGLDT @msd)
	var merged = {};
	Object.keys(ins.posMatrix).forEach(function(tag) {
		var key = posOf(tag) || tag, m = ins.posMatrix[tag];
		var r = merged[key] = merged[key] || { '1:1': 0, '1:N': 0, 'N:1': 0, 'N:M': 0, '1:0': 0 };
		['1:1', '1:N', 'N:1', 'N:M', '1:0'].forEach(function(k) { r[k] += m[k] || 0; });
	});
	var posRows = Object.keys(merged).sort().map(function(p) {
		var m = merged[p];
		return '<tr><td>' + esc(p) + '</td><td>' + m['1:1'] + '</td><td>' + m['1:N'] + '</td><td>' + m['N:1'] + '</td><td>' + m['N:M'] + '</td><td>' + m['1:0'] + '</td></tr>';
	}).join('\n');
	var unalignedSrc = ins.unalignedSource.map(function(u) { return '<li><code>' + esc(u.id) + '</code> ' + esc(u.form) + (u.lemma ? ' [' + esc(u.lemma) + ']' : '') + (u.pos ? ' <small>' + esc(u.pos) + '</small>' : '') + ' <span class="vn">' + esc(u.unit) + '</span></li>'; }).join('\n');
	var unalignedTgt = ins.unalignedTarget.map(function(u) { return '<li>' + esc(u.form) + ' <span class="vn">' + esc(u.unit) + '</span></li>'; }).join('\n');
	var matrixHtml = mats.map(function(mt) {
		var hit = {};
		mt.links.forEach(function(l) { hit[l[0] + ',' + l[1]] = 1; });
		var head = '<tr><th></th>' + mt.target.map(function(t) { return '<th>' + esc(t) + '</th>'; }).join('') + '</tr>';
		var rows = mt.source.map(function(s, i) {
			return '<tr><th>' + esc(s) + '</th>' + mt.target.map(function(t, j) { return '<td' + (hit[i + ',' + j] ? ' class="hit">●' : '>') + '</td>'; }).join('') + '</tr>';
		}).join('\n');
		return '<details class="matrix"><summary><b>' + esc(mt.unit) + '</b>' + (mt.lang ? ' · ' + esc(mt.lang) : '') + ' — ' + mt.source.length + ' source × ' + mt.target.length + ' target words, ' + mt.links.length + ' links</summary>'
			+ '<table class="amatrix"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></details>';
	}).join('\n');
	return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Alignment Insights · ' + esc(title) + '</title>'
		+ '<style>body{font:16px/1.5 Georgia,serif;max-width:60rem;margin:1rem auto;padding:0 16px}table{border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:.3rem;text-align:left}nav{font:14px sans-serif;margin-bottom:1rem}h2{margin-top:2rem}ul{line-height:1.8}.vn{font:11px sans-serif;color:#888;margin-left:.5rem}details.matrix{margin:.8rem 0}details.matrix summary{cursor:pointer;font:14px sans-serif}table.amatrix{margin:.5rem 0;font-size:.85rem}table.amatrix td{text-align:center;min-width:1.6rem}table.amatrix td.hit{background:#dbeafe}table.amatrix th{background:#f8fafc}</style></head><body>'
		+ '<nav><a href="index.html">Reading edition</a> · Alignment Insights</nav>'
		+ '<h1>Alignment Insights</h1>'
		+ '<h2>POS Correspondence Matrix</h2><p>How source POS tags (from @pos or @msd) correspond to target tokens, per source word: 1:1, one source to many (1:N), many to one (N:1), many to many (N:M), or unrendered (1:0).</p>'
		+ '<table><thead><tr><th>Source POS</th><th>1:1</th><th>1:N</th><th>N:1</th><th>N:M</th><th>1:0</th></tr></thead><tbody>' + posRows + '</tbody></table>'
		+ '<h2>Unaligned Source Words (' + ins.unalignedSource.length + ')</h2>'
		+ '<ul>' + (unalignedSrc || '<li class="hint">All source words are aligned.</li>') + '</ul>'
		+ '<h2>Unaligned Target Words (' + ins.unalignedTarget.length + ')</h2>'
		+ '<ul>' + (unalignedTgt || '<li class="hint">All target words are aligned.</li>') + '</ul>'
		+ (matrixHtml ? '<h2>Alignment Matrices</h2><p>Per unit: source words (rows) × target words (columns); ● marks an alignment link (cartesian within a translation seg).</p>' + matrixHtml : '')
		+ '</body></html>\n';
}


// Review queue page
function reviewQueuePage(project, opts) {
	var rq = T3ED.reviewQueue ? T3ED.reviewQueue(project) : [];
	if (!rq.length) return null;
	var st = settingsOf(opts), title = st.title || 'Edition';
	var rows = rq.map(function(x) {
		var certClass = x.cert === 'low' ? 'cert-low' : x.cert === 'medium' ? 'cert-medium' : '';
		return '<tr class="' + certClass + '" data-stage="' + esc(x.stage) + '" data-kind="' + esc(x.kind) + '"><td>' + esc(x.stage) + '</td><td>' + esc(x.kind) + '</td><td><span class="cert ' + certClass + '">' + esc(x.cert) + '</span></td><td>' + esc(x.unit || '—') + '</td><td>' + esc(x.id || '—') + '</td><td>' + esc(x.text) + '</td><td>' + esc(x.reason) + '</td></tr>';
	}).join('\n');
	return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review Queue · ' + esc(title) + '</title>'
		+ '<style>body{font:16px/1.5 Georgia,serif;max-width:80rem;margin:1rem auto;padding:0 16px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:.3rem;text-align:left;font-size:.9rem}nav{font:14px sans-serif;margin-bottom:1rem}select{font:inherit;padding:.3rem;margin-right:.5rem}.cert-low{background:#fde68a}.cert-medium{background:#dbeafe}.cert-high{background:#d1fae5}tr[hidden]{display:none}@media (max-width:600px){td,th{padding:.2rem;font-size:.8rem}}</style></head><body>'
		+ '<nav><a href="index.html">Reading edition</a> · Review Queue</nav>'
		+ '<h1>Review Queue</h1><p>' + esc(title) + ': ' + rq.length + ' low-confidence items for editor triage.</p>'
		+ '<div class="actions"><select id="rqStage"><option value="">All stages</option><option value="transcribe">Transcribe</option><option value="reread">Reread</option><option value="normalize">Normalize</option><option value="annotate">Annotate</option><option value="translate">Translate</option></select>'
		+ '<select id="rqKind"><option value="">All kinds</option><option value="reading">Reading</option><option value="parse">Parse</option><option value="alignment">Alignment</option></select>'
		+ '<span class="hint" id="rqCount"></span></div>'
		+ '<table><thead><tr><th>Stage</th><th>Kind</th><th>Confidence</th><th>Unit</th><th>ID</th><th>Text</th><th>Reason</th></tr></thead><tbody id="rqRows">' + rows + '</tbody></table>'
		+ '<script>(function(){var rs=[].slice.call(document.querySelectorAll("#rqRows tr")),s=document.getElementById("rqStage"),k=document.getElementById("rqKind"),c=document.getElementById("rqCount");function go(){var sv=s.value,kv=k.value,n=0;rs.forEach(function(r){var on=(!sv||r.dataset.stage===sv)&&(!kv||r.dataset.kind===kv);r.hidden=!on;if(on)n++;});c.textContent=n+" of "+rs.length+" items";}s.addEventListener("change",go);k.addEventListener("change",go);go();})();</script>'
		+ '</body></html>\n';
}

	P.viewerPage = viewerPage;
	P.madePage = madePage;
	P.namesPage = namesPage;
	P.indexLocorum = indexLocorum;
	P.indexVerborum = indexVerborum;
	P.indexesPage = indexesPage;
	P.lexiconPage = lexiconPage;
	P.insightsPage = insightsPage;
	P.reviewQueuePage = reviewQueuePage;
	P.unitsPage = unitsPage;
	P.versionsPage = versionsPage;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
