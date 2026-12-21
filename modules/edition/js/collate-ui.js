/* Guided Edition: collate panel exports (stemma/graph/heat map) and authority search. Plain global script; load order matters (see index.html). Split from checks.js (Phase B). */
function collLang() { return /latin/i.test((P.item && P.item.language) || '') ? 'lat' : 'grc'; }
function collWork() { var w = curWork(view === 'apparatus' ? 'apparatus' : 'collate'); if (!w || !/<app\b/.test(w)) { T3.toast('No variant units (<app>) yet.'); return ''; } return w; }
$(document).on('click', '#dlOpenCbgm', function() {
	var w = collWork(); if (!w) return;
	download('collation-open-cbgm.xml', T3TOOLS.openCbgmExport(w, { title: P.item && (P.item.title || P.item.witness), lang: collLang() }), 'application/xml');
});
$(document).on('click', '#dlTeiphy', function() {
	var w = collWork(); if (!w) return;
	download('collation-teiphy.xml', T3TOOLS.teiphyExport(w, { title: P.item && (P.item.title || P.item.witness), lang: collLang() }), 'application/xml');
});
$(document).on('click', '#dlLocalStemma', function() {
	var w = collWork(); if (!w) return;
	var dot = T3TOOLS.localStemmaDOT(w);
	if (!dot) { T3.toast('No variant units (<app>) to draw yet.'); return; }
	download('local-stemma.dot', dot, 'text/vnd.graphviz');
});
$(document).on('click', '#dlRubrics', function() {
	var docs = [], bw = (P.baseline && P.baseline.witnesses) || [];
	if (bw.length) docs = bw.filter(function(x) { return x.xml && !x.of; }).map(function(x) { return { siglum: x.label || x.id, xml: x.xml }; });
	else { var t = curWork('apparatus') || curWork('collate') || T3ED.approvedWork(P, 'transcribe') || T3ED.approvedWork(P, 'reread') || ''; if (t) docs = [{ siglum: 'this', xml: t }]; }
	var rep = T3TOOLS.collateRubrics(docs);
	if (!rep.rows.length) { T3.toast('No rubrics (<hi rend="rubric"> or <rubric>) found in these texts.'); return; }
	$('#collStatsOut').html(rep.html + '<div class="actions"><button id="dlRubricsCsv">Download as CSV</button></div>').data('rubriccsv', rep.csv);
});
$(document).on('click', '#dlRubricsCsv', function() { download('rubrics.csv', $('#collStatsOut').data('rubriccsv') || '', 'text/csv'); });
$(document).on('click', '#dlItsee', function() {
	var w = collWork(); if (!w) return;
	var r = T3TOOLS.itseeExport(w, P.baseline, { book: P.baseline && P.baseline.book, title: P.item && (P.item.title || P.item.witness) });
	download('collation-itsee.xml', r.xml, 'application/xml');
	if (r.unplaced.length) T3.toast('Left out, the lemma not found in the base text: ' + r.unplaced.join(', ') + '.');
	else if (r.guessed.length) T3.toast('Placed by guess (additions with no aligned unit): ' + r.guessed.join(', ') + '.');
});
$(document).on('click', '#dlCollUnits', function() {
	if (!P.baseline || !P.baseline.units) { T3.toast('No aligned witnesses yet.'); return; }
	var u = T3TOOLS.collationUnits(P.baseline, { book: P.baseline.book });
	download('collation-units.json', JSON.stringify(u, null, 1), 'application/json');
});
$(document).on('click', '#impItsee', function() { $('#impItseeFile').val('').trigger('click'); });
$(document).on('change', '#impItseeFile', function() {
	var f = this.files[0];
	if (!f) return;
	f.text().then(function(t) {
		var r;
		try { r = T3TOOLS.readITSEE(t); } catch (e) { T3.toast(e.message); return; }
		var c = T3ED.startCycle(P, 'collate', '');
		T3ED.receiveDraft(P, 'collate', c, '=== WORK ===\n' + r.xml + '\n=== STATUS ===\ndone\n', { model: 'ITSEE import (deterministic)', ms: 0 });
		T3.toast('Imported ' + r.apps + ' unit(s) in ' + r.units + ' verse(s), ' + r.witnesses.length + ' witnesses, from ' + f.name + ': review the draft before approving.');
		save(); render();
	});
});
$(document).on('click', '#dlAlignCsv', function() {
	var w = collWork(); if (!w) return;
	download('alignment.csv', T3TOOLS.alignmentCSV(w), 'text/csv');
});
$(document).on('click', '#dlWitTokens', function() {
	var w = collWork(); if (!w) return;
	download('witness-tokens.json', JSON.stringify(T3TOOLS.witnessTokens(w, { context: P.baseline && P.baseline.book || '' }), null, 1), 'application/json');
});
$(document).on('click', '#showFrequency', function() {
	var w = collWork(); if (!w) return;
	var ids = T3TOOLS.checkApparatus(w).declared;
	var f = T3TOOLS.wordFrequency(ids.map(function(id) { return { label: id, text: T3TOOLS.reconstructWitness(w, id) }; }), { fold: $('#freqFold').prop('checked') });
	$('#collStatsOut').html('<p class="hint">Each witness read through the collation. <label><input type="checkbox" id="freqFold"' + ($('#freqFold').prop('checked') ? ' checked' : '') + '> Ignore accents</label></p>' + f.html + '<div class="actions"><button id="dlFrequencyCsv">Download as CSV</button></div>').data('freqcsv', f.csv);
});
$(document).on('change', '#freqFold', function() { $('#showFrequency').trigger('click'); });
$(document).on('click', '#dlFrequencyCsv', function() { download('word-frequencies.csv', $('#collStatsOut').data('freqcsv'), 'text/csv'); });
$(document).on('click', '#showAgreement', function() {
	var w = collWork(); if (!w) return;
	var a = T3TOOLS.witnessAgreement(w);
	$('#collStatsOut').html(a.html + '<div class="actions"><button id="dlAgreementCsv">Download as CSV</button></div>').data('csv', a.csv);
});
$(document).on('click', '#dlAgreementCsv', function() { download('witness-agreement.csv', $('#collStatsOut').data('csv') || '', 'text/csv'); });
$(document).on('click', '#showHeatmap', function() {
	var w = collWork(); if (!w) return;
	$('#collStatsOut').html(T3TOOLS.variationHeatmap(w));
});
$(document).on('click', '#runReconstruct', function() {
	var id = $('#reconstructWit').val(), w = curWork(view);
	if (!id || !w) return;
	var txt = T3TOOLS.reconstructWitness(w, id);
	$('#reconstructOut').text(txt ? '[' + id + '] ' + txt : 'No text reconstructed for ' + id + '.');
});
$(document).on('click', '#teiSearchGo', function() {
	var q = $('#teiSearchInput').val().trim(), md = $('#teiSearchMode').val(), w = curWork(view);
	if (!q || !w) { $('#teiSearchOut').text(''); return; }
	try {
		var all = $('#teiSearchAll').prop('checked');
		var hits = all ? T3ED.findTags(P, q, md) : T3ED.searchTEI(w, q, md);
		if (!hits.length) { $('#teiSearchOut').text('No matches.'); return; }
		$('#teiSearchOut').html(hits.length + ' match(es): ' + hits.slice(0, all ? 40 : 12).map(function(h) {
			return '<a href="#" class="teiHit" data-find="' + esc(h.match.slice(0, 40)) + '"' + (all ? ' data-stage="' + h.stage + '"' : '') + '>' + (all ? esc(h.label) + (h.page ? ' ' + esc(h.page) : '') + ' ' : '') + 'L' + h.line + ': <code>' + esc(h.match.slice(0, 50)) + '</code></a>';
		}).join(' · '));
	} catch (e) { $('#teiSearchOut').text('Search error: ' + e.message); }
});
$(document).on('click', '.teiHit', function(e) {
	e.preventDefault();
	var find = $(this).data('find') + '', st = $(this).data('stage');
	// a hit in another phase: open that phase first, then select the hit there
	if (st && st !== view) { view = st; blockMode = { WORK: 'edit' }; if (location.hash.slice(1) !== st) history.replaceState(null, '', '#' + st); render(); window.scrollTo(0, 0); }
	if (blockMode.WORK !== 'edit') { blockMode.WORK = 'edit'; renderMain(); }
	var ta = $('.block[data-block="WORK"] textarea.code')[0];
	if (!ta) return;
	var i = ta.value.indexOf(find);
	if (i >= 0) { ta.focus(); ta.setSelectionRange(i, i + find.length); }
});
// double-click in the reading view: open the block's source with that element's start tag selected
$(document).on('dblclick', '.block[data-block] .preview [data-src]', function(e) {
	var b = $(this).closest('.block[data-block]').data('block') + '', c = lastCycle(view);
	if (b === 'WORK' && view === 'assemble') return; // the view shows the spliced edition, not this block's own text
	var text = c && c.curated ? c.curated[b] : null, hit = text != null && srcTagAt(text, +$(e.target).closest('[data-src]').attr('data-src'));
	if (!hit) return;
	e.preventDefault(); e.stopPropagation();
	if (window.getSelection) window.getSelection().removeAllRanges();
	blockMode[b] = 'edit'; renderMain();
	var ta = $('.block[data-block="' + b + '"] textarea.code')[0];
	if (!ta) return;
	var end = text.indexOf('>', hit.at); ta.focus(); ta.setSelectionRange(hit.at, end > 0 ? end + 1 : hit.at + hit.len);
	var line = text.slice(0, hit.at).split('\n').length, lh = parseFloat(getComputedStyle(ta).lineHeight) || 18;
	ta.scrollTop = Math.max(0, (line - 4) * lh);
});
$(document).on('click', '#checkWikidata', function() {
	var q = T3TOOLS.checkEntities(curWork('entities')).wikidata;
	if (!q.length) { T3.toast('No Wikidata links to look up. Local ids (#…) and other authorities are checked for form only.'); return; }
	T3TOOLS.wikidataLabels(q, fetch.bind(window)).then(function(l) {
		P.tools = P.tools || {}; P.tools.wikidata = Object.assign(P.tools.wikidata || {}, l);
		save(); refreshChecks('entities');
		T3.toast(q.map(function(x) { return x + ': ' + (l[x] || 'missing'); }).join('; '));
	}).catch(function(e) { T3.toast('Wikidata: ' + e.message); });
});
// G3: the same prompt to a second model; the editor resolves the differences
$(document).on('click', '#secondOpinion', function() {
	var s = view, c = lastCycle(s);
	if (!c || !c.curated || !c.curated.WORK) return;
	var prompt = T3ED.buildPrompt(P, s, SKILL, { guidance: c.guidance || '' }), est = T3ED.estimate(prompt), cur = T3LLM.settings().model;
	T3.prompt('Second model (the current one is ' + cur + '). This sends about ' + est.tokens.toLocaleString() + ' input tokens' + (est.images ? ', ' + est.images + ' image(s)' : '') + ' once more.', { title: 'Second opinion', okLabel: 'Draft', defaultValue: P.secondModel || '' }).then(function(model) {
		if (!model || !(model = model.trim())) return;
		P.secondModel = model; save();
		var $b = $('#secondOpinion').prop('disabled', true).text('Drafting with ' + model + '…');
		T3LLM.complete(prompt, { settings: { model: model } }).then(function(r) {
			$b.prop('disabled', false).text('Second opinion from another model…');
			var other = T3ED.parseBlocks(r.text).WORK || r.text, mine = c.curated.WORK;
			c.second = { model: r.model || model, WORK: other, usage: r.usage || null, at: new Date().toISOString() };
			save();
			var d = T3ED.diffLines(mine, other), keep = d.lines.map(function(l, i) { return l.op !== 'same' ? i : -1; }).filter(function(i) { return i >= 0; });
			var body = !d.changed ? '<p>The two versions agree.</p>' : '<p><span class="del">−</span> current text only (' + d.removed + ' lines) · <span class="add">+</span> ' + esc(c.second.model) + ' only (' + d.added + ' lines). Edit the current text where the second reading is better, or take the second version whole.</p><pre class="repo-diff" style="max-height:55vh">'
				+ d.lines.map(function(l, i) { return keep.some(function(k) { return Math.abs(k - i) <= 2; }) ? '<span class="' + l.op + '">' + (l.op === 'add' ? '+ ' : l.op === 'del' ? '− ' : '  ') + esc(l.text) + '</span>' : null; })
					.filter(function(x, i, a) { return x !== null || (i && a[i - 1] !== null); }).map(function(x) { return x === null ? '<span class="gap">⋯</span>' : x; }).join('\n') + '</pre>'
				+ (d.changed ? '<div class="actions"><button type="button" id="takeSecond">Use the second version</button></div>' : '');
			T3.modal('Second opinion: ' + c.second.model, body);
		}).catch(function(e) { $b.prop('disabled', false).text('Second opinion from another model…'); T3.toast('Second model: ' + T3ED.plainError(e)); });
	});
});
$(document).on('click', '#takeSecond', function() {
	var c = lastCycle(view);
	if (!c || !c.second) return;
	c.second.replaced = c.curated.WORK; c.curated.WORK = c.second.WORK; c.checks = T3ED.check(P, view, c.curated);
	save(); renderMain(); $(this).closest('dialog, .t3-modal, [role=dialog]').find('button.primary').first().click();
	T3.toast('Took the version from ' + c.second.model + '. Your previous text is saved with this cycle.');
});

// D1/G2/D2: authority candidates. Only the searched name leaves the browser, and only on this click.
function projectAuthorities() {
	if (!P.authorities) P.authorities = (T3ED.nameIndex(P) || []).map(function(e) { return { id: e.id, type: e.type, name: e.name, forms: e.forms || [], uri: [].concat(e.authority || [])[0] || '#' + e.id }; });
	return P.authorities;
}
var authState = null;
function authResultsHTML() {
	if (!authState) return '';
	var c = authState.candidates;
	return '<div class="panel u-mt0"><b>Candidates for “' + esc(authState.name) + '”</b>'
		+ (authState.errors.length ? ' <span class="hint">(' + esc(authState.errors.join('; ')) + ')</span>' : '')
		+ (c.length ? '<ol>' + c.map(function(x, i) { return '<li' + (authState.pick === i ? ' class="ok"' : '') + '>[' + esc(x.source) + '] <b>' + esc(x.label) + '</b> ' + esc(x.description || '') + ' <a href="' + esc(x.uri) + '" target="_blank" rel="noopener">' + esc(x.uri) + '</a> <button type="button" class="authUse" data-i="' + i + '">Use</button></li>'; }).join('') + '</ol>' : '<p>No candidates found.</p>')
		+ '<div class="actions">' + (c.length && !aiOff() && T3LLM.ready() ? '<button type="button" id="authAsk" title="Sends the name, its line and these candidates. The model may only choose one of them or answer none.">Let the model choose</button>' : '')
		+ '<button type="button" id="authGeo">GeoNames username…</button><button type="button" id="authClose">Close</button></div></div>';
}
function showAuth() { $('#authResults').html(authResultsHTML()); }
$(document).on('click', '#findAuthority', function() {
	var ta = $('.block[data-block="WORK"] textarea.code')[0], sel = ta ? ta.value.slice(ta.selectionStart, ta.selectionEnd).replace(/<[^>]*>/g, '').trim() : '';
	var ctx = '';
	if (ta && sel) { var a = ta.value.lastIndexOf('\n', ta.selectionStart) + 1, b = ta.value.indexOf('\n', ta.selectionEnd); ctx = ta.value.slice(a, b < 0 ? undefined : b).replace(/<[^>]*>/g, '').trim().slice(0, 300); }
	(sel ? Promise.resolve(sel) : T3.prompt('Name to look up:', { title: 'Find authority', okLabel: 'Search' })).then(function(name) {
		if (!name) return;
		var user = ''; try { user = localStorage.getItem('thread3.geonamesUser') || ''; } catch (e) {}
		$('#authResults').html('<p class="hint">Searching for “' + esc(name) + '”…</p>');
		T3TOOLS.authorityCandidates(name, { local: projectAuthorities(), geonamesUser: user }, fetch.bind(window)).then(function(r) {
			authState = { name: name, context: ctx, candidates: r.candidates, errors: r.errors, pick: null }; showAuth();
		});
	});
});
$(document).on('click', '#authClose', function() { authState = null; showAuth(); });
$(document).on('click', '#authGeo', function() {
	var cur = ''; try { cur = localStorage.getItem('thread3.geonamesUser') || ''; } catch (e) {}
	T3.prompt('Your free GeoNames username (kept in this browser only):', { title: 'GeoNames', defaultValue: cur }).then(function(u) {
		if (u === null) return; try { localStorage.setItem('thread3.geonamesUser', u.trim()); } catch (e) {}
		T3.toast(u.trim() ? 'GeoNames will be searched next time.' : 'GeoNames is off.');
	});
});
$(document).on('click', '#authAsk', function() {
	var st = authState, $b = $(this).prop('disabled', true).text('Asking…');
	T3LLM.complete({ parts: [{ type: 'text', text: T3TOOLS.authorityPickPrompt(st.name, st.context, st.candidates) }] }, { settings: { maxTokens: 64 } }).then(function(r) {
		var c = T3TOOLS.authorityPick(r.text, st.candidates);
		st.pick = c ? st.candidates.indexOf(c) : null; showAuth();
		T3.toast(c ? 'The model chose ' + c.label + ' (' + c.uri + '). Check it, then click Use.' : 'The model found no matching candidate.');
	}).catch(function(e) { $b.prop('disabled', false).text('Let the model choose'); T3.toast('Model: ' + T3ED.plainError(e)); });
});
$(document).on('click', '.authUse', function() {
	var c = authState.candidates[+$(this).data('i')], name = authState.name;
	var slug = (c.source === 'project' ? c.id : '') || name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'e' + Date.now();
	T3.prompt('xml:id in the project authority file:', { title: 'Use ' + c.label, defaultValue: slug, okLabel: 'Add' }).then(function(id) {
		if (!id) return;
		var type = c.source === 'geonames' ? 'place' : (projectAuthorities().filter(function(e) { return e.id === id; })[0] || {}).type || 'person';
		T3TOOLS.addAuthority(projectAuthorities(), { id: id, type: type, name: c.source === 'project' ? c.label : name, forms: [name], uri: c.uri });
		if (c.uri && c.uri.charAt(0) !== '#') { P.tools = P.tools || {}; (P.tools.verifiedRefs = P.tools.verifiedRefs || {})[c.uri] = 'chosen from ' + c.source + ' candidates'; }
		save();
		if (navigator.clipboard) navigator.clipboard.writeText(c.uri).catch(function() {});
		T3.toast('Added #' + id + ' → ' + c.uri + ' (copied). Tag the name with ref="#' + id + '".');
	});
});
$(document).on('click', '#authorityFile', function() { download('authorities.xml', T3TOOLS.authorityTEI(projectAuthorities()), 'application/xml'); });
$(document).on('click', '#indexCSV', function() { download('names-index.csv', T3ED.nameIndexCSV(P), 'text/csv'); });
$(document).on('click', '#indexTEI', function() { download('names-index.xml', T3ED.nameIndexTEI(P), 'application/xml'); });
$(document).on('click', '#syncWordAttrs', function() {
	var ann = T3ED.approvedWork(P, 'annotate'), c = lastCycle('entities');
	if (!ann) { T3.toast('No approved Annotate phase to sync from.'); return; }
	if (!c || !c.curated || !c.curated.WORK) { T3.toast('Reopen or draft Entities first to sync attributes.'); return; }
	var r = T3ED.syncWordAttrs(ann, c.curated.WORK);
	if (!r.updated) { T3.toast('All matching <w> tokens are already up to date with Annotate.'); return; }
	c.curated.WORK = r.xml;
	c.checks = T3ED.check(P, 'entities', c.curated);
	save(); renderMain();
	T3.toast('Updated @lemma/@pos/@msd on ' + r.updated + ' <w> token(s) from Annotate.');
});
$(document).on('click', '#linkRefs', function() {
	var c = lastCycle(view);
	if (!c || !c.curated || !c.curated.WORK) { T3.toast('Reopen or draft this phase first to link references.'); return; }
	var r = T3TOOLS.linkReferences(c.curated.WORK);
	if (!r.linked) { T3.toast('No unlinked passage citations found.'); return; }
	c.curated.WORK = r.xml;
	c.checks = T3ED.check(P, view, c.curated);
	save(); renderMain();
	T3.toast('Linked ' + r.linked + ' passage reference(s) as <ref cRef>.');
});
$(document).on('click', '#impTessResults', function() { $('#impTessFile').val('').click(); });
$(document).on('change', '#impTessFile', function() {
	var f = this.files && this.files[0];
	if (!f) return;
	var fr = new FileReader();
	fr.onload = function() {
		try {
			var hits = T3TOOLS.parseTesseraeResults(fr.result);
			if (!hits.length) { T3.toast('No Tesserae parallel rows found in ' + f.name + '.'); return; }
			var text = T3TOOLS.formatTesseraeMaterial(hits, f.name);
			var m = T3ED.addMaterial(P, { kind: 'text', label: 'Tesserae results (' + f.name + ')', provenance: 'Imported Tesserae v6 result file: ' + f.name, text: text });
			if (P.tools) delete P.tools.reuse;
			save(); render();
			T3.toast(m.id + ' added with ' + hits.length + ' Tesserae hit(s).');
		} catch (e) { T3.toast('Could not parse Tesserae results: ' + e.message); }
	};
	fr.readAsText(f);
});
$(document).on('click', '#queryTessApi', function() {
	var tess = T3ED.tessExport(P);
	if (!tess) { T3.toast('Needs an approved Normalize (or Reread) phase first.'); return; }
	T3.prompt('Tesserae v6 API base URL (CORS-enabled proxy):', {
		title: 'Query Tesserae v6 API',
		defaultValue: P.tesseraeUrl || 'https://steep-forest-cd1c.kmpenner.workers.dev',
		okLabel: 'Query'
	}).then(function(url) {
	if (!url || !url.trim()) return;
	P.tesseraeUrl = url.trim().replace(/\/+$/, '');
	save();
	T3.toast('Querying Tesserae v6…');
	var lang = (P.item && P.item.language) || '';
	T3TOOLS.queryTesserae(P.tesseraeUrl, tess, { language: lang }, fetch.bind(window)).then(function(hits) {
		if (!hits.length) { T3.toast('Tesserae returned 0 hits.'); return; }
		var m = T3ED.addMaterial(P, { kind: 'text', label: 'Tesserae v6 API results', provenance: P.tesseraeUrl, text: T3TOOLS.formatTesseraeMaterial(hits, P.tesseraeUrl) });
		if (P.tools) delete P.tools.reuse;
		save(); render();
		T3.toast(m.id + ' added with ' + hits.length + ' Tesserae hit(s).');
	}).catch(function(e) { T3.toast('Tesserae API: ' + e.message); });
	});
});
var xmllint = null, teiRng = null, validating = {};
var NO_TEI = ['orient', 'plan'];
// validate a phase's current WORK against TEI P5; resolves the result, or null if there is nothing to check
