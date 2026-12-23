/* Guided Edition: collation baseline and phase tools panel. Plain global script; load order matters (see index.html). Split from checks.js (Phase B). */
/* Guided Edition: baseline, tools, TEI validation, ink lines, correction rates. Plain global script; load order matters (see index.html). */
var baselineBusy = null;
function ensureBaseline() {
	if (!P || view !== 'collate' || typeof T3BASE === 'undefined') return Promise.resolve();
	var key = baselineKey();
	if (P.baseline && P.baseline.key === key) return Promise.resolve(P.baseline);
	if (baselineBusy) return baselineBusy;
	baselineBusy = T3BASE.compute(P, window.VMRV11N).then(function(b) {
		baselineBusy = null;
		if (!b) return null;
		b.key = key;
		P.baseline = b;
		var c = lastCycle('collate');
		if (c && c.curated && c.curated.WORK) { c.checks = T3ED.check(P, 'collate', c.curated); $('#checks').html(checksHTML(c.checks)); }
		$('#baselineNote').html(baselineNote());
		if (b.book && !$('#libBook').val()) $('#libBook').val(b.book);
		save();
		return b;
	}).catch(function(e) { baselineBusy = null; console.warn('baseline', e); });
	return baselineBusy;
}
function baselineNote() {
	var b = P && P.baseline;
	if (!b) return '';
	var o = b.witnesses.slice(1).filter(function(w) { return !w.of; }).map(function(w) { return esc(w.label); });
	return o.length
		? 'Deterministic alignment against ' + o.join(', ') + ': ' + b.apps.length + ' variation unit(s). The model is given it, and its draft is checked against it.'
		: 'No other witness of this text is in THREAD3 yet, so there is no deterministic alignment. Add one to the library below, or supply one as a material with TEI &lt;ab n&gt;.'
		+ (P.phases.collate.cycles.length ? '' : ' <button class="primary" id="skipOneWitness" title="Collate and Apparatus are switched off; reopen them if you add a witness">Only one witness: skip Collate and Apparatus</button>');
}

/*
	The deterministic tools (thread3-tools.js), shown in each phase as a
	"Tools" panel: rule ledger, collation settings, validation, exports.
*/
var toolsBusy = {};
function ensureTools() {
	if (!P || !view || typeof T3TOOLS === 'undefined' || toolsBusy[view]) return;
	var s = view;
	if (s === 'parallels' && P.tools && P.tools.reuse) return;
	if (['annotate', 'entities', 'parallels', 'reread'].indexOf(s) < 0) return;
	if (s === 'reread' && P.tools && P.tools.forms) return;
	toolsBusy[s] = T3TOOLS.prepare(P, s, { projects: projects }).then(function() {
		toolsBusy[s] = null;
		refreshChecks(s);
		$('#toolsNote').html(T3TOOLS.note(P, s, curWork(s)));
	}).catch(function(e) { toolsBusy[s] = null; console.warn('tools', e); });
}
function refreshChecks(s) {
	var c = lastCycle(s);
	if (c && c.curated && c.curated.WORK) { c.checks = T3ED.check(P, s, c.curated); $('#checks').html(checksHTML(c.checks)); refreshSheet(s); }
}
var IGNORABLE = [['orthographic', 'orthographic (spelling, movable nu, itacism)'], ['transposition', 'transpositions'], ['lacuna', 'lacunae']];
function toolsPanel(s) {
	if (typeof T3TOOLS === 'undefined') return '';
	var n = T3TOOLS.note(P, s, curWork(s)), h = '';
	if (s === 'normalize') {
		var rules = P.rules || [];
		h += '<table class="rules" style="width:100%;font-size:.85rem"><tr><th></th><th>Find (regex, one word)</th><th>Replace</th><th>Note</th><th></th></tr>'
			+ rules.map(function(r, i) {
				return '<tr data-i="' + i + '"><td><input type="checkbox" class="ruleOn"' + (r.on !== false ? ' checked' : '') + '></td><td><code>' + esc(r.find) + '</code></td><td>' + esc(r.replace) + '</td><td class="hint">' + esc(r.note || '') + '</td><td><button class="ruleDel" title="Remove">×</button></td></tr>';
			}).join('')
			+ '<tr><td></td><td><input id="ruleFind" placeholder="^ει$"></td><td><input id="ruleRepl"></td><td><input id="ruleNote"></td><td><button id="ruleAdd">Add</button></td></tr></table>'
			+ '<div class="actions"><button id="learnRules">Learn rules from this text</button></div>';
	}
	if (s === 'collate') {
		var ig = (P.collationSettings || {}).ignore || [];
		h += '<p class="hint">Leave out of the alignment (the discounted list): '
			+ IGNORABLE.map(function(t) { return '<label class="u-mr8"><input type="checkbox" class="ignoreType" value="' + t[0] + '"' + (ig.indexOf(t[0]) >= 0 ? ' checked' : '') + '> ' + t[1] + '</label>'; }).join('')
			+ '</p><p class="hint"><label class="u-mr8" title="Needleman–Wunsch aligns each verse whole; anchored (Dekker, as in CollateX) first fixes words found once in every witness and aligns only the stretches between them, which keeps transpositions from pulling the alignment apart; graph then realigns each witness against all the others and makes a substitution one column">Alignment <select id="collAlgorithm"><option value="">Needleman–Wunsch</option><option value="dekker"' + ((P.collationSettings || {}).algorithm === 'dekker' ? ' selected' : '') + '>Anchored (Dekker)</option><option value="graph"' + ((P.collationSettings || {}).algorithm === 'graph' ? ' selected' : '') + '>Graph (anchored, refined; order-independent)</option></select></label>'
			+ '<label title="Lemma matching also aligns different forms of one word (from the Annotate phase\'s @lemma), recorded as a lemma match">Match <select id="collMatch"><option value="">Same or regularized word</option><option value="lemma"' + ((P.collationSettings || {}).match === 'lemma' ? ' selected' : '') + '>Also same lemma</option></select></label>'
			+ '</p><p class="hint">Rules in the normalization ledger are applied before comparing: readings they make equal count as orthographic.</p>'
			+ '<p class="hint"><label title="Spelling variants to treat as the same word when collating (formal variants), as from=to pairs, e.g. ſ=s, v=u. Applied only in collation, never to the text.">Spelling variants (collation only): <input id="collVariantDict" size="42" placeholder="ſ=s; v=u" value="' + esc(((P.collationSettings || {}).variantDict || []).map(function(e) { return e.from + '=' + e.to; }).join('; ')) + '"></label></p>'
			+ '<div class="actions">' + (curWork('collate') ? '<button id="dlPtaTei" title="Export the collation as PTA / EpiDoc TEI P5 XML with parallel-segmentation variantEncoding">Export PTA / EpiDoc TEI</button>' : '')
			+ '<button id="impItsee" title="Bring in a collation from the ITSEE collation editor or Apatosaurus (their classic TEI: one &lt;ab&gt; a verse, &lt;app from to&gt;, readings by siglum) as a draft of this phase">Import ITSEE / Apatosaurus collation…</button><input type="file" id="impItseeFile" accept=".xml,.tei,application/xml" hidden>'
			+ (P.baseline && P.baseline.units ? '<button id="dlCollUnits" title="Each witness\'s verses as tokens (indexed 2, 4, 6 …), the collation units the Standalone Collation Editor reads and transcribEdit writes">Collation units for the Standalone Collation Editor (JSON)</button>' : '')
			+ '</div>';
	}
	if (s === 'annotate') h += '<div class="actions"><button id="dlConllu">Download CoNLL-U</button><button id="dlAgldt" title="Treebank XML (AGLDT) for Arethusa, with lemma and postag filled and the syntax left to annotate">Download treebank for Arethusa</button><button id="dlFlashPro" title="A Flash! Pro deck of the words in this passage: the form on the front, lemma and parsing on the back, bundled by verse and part of speech. Open it in Flash! Pro with Load deck file.">Flash! Pro deck</button></div>';
	if (s === 'apparatus' && curWork('apparatus')) h += '<div class="actions"><button id="dlPtaTei" title="Export the apparatus as PTA / EpiDoc TEI P5 XML with parallel-segmentation variantEncoding">Export PTA / EpiDoc TEI</button></div>';
	if ((s === 'collate' || s === 'apparatus') && curWork(s)) {
		var wids = T3TOOLS.checkApparatus(curWork(s)).declared;
		var rubricRe = /rend="rubric"|<rubric[\s>]/;
		var hasRubrics = rubricRe.test(curWork(s)) || ((P.baseline || {}).witnesses || []).some(function(x) { return x.xml && rubricRe.test(x.xml); });
		h += foldGroup('collExports', 'Exports and statistics', '<div class="actions">'
			+ '<button id="dlOpenCbgm" title="The collation in the TEI form open-cbgm reads: readings a, b, c cited by siglum, the lemma as witness A, lacunose witnesses not cited, and a starting local stemma in each unit">Export for open-cbgm</button>'
			+ '<button id="dlTeiphy" title="The collation as TEI for teiphy: witnesses by xml:id, each reading typed with its variant transition (orthographic, omission, addition, transposition, substantive …), lacunae in witDetail, and a typed local-stemma graph per unit">Export for teiphy</button>'
			+ '<button id="dlLocalStemma" title="Every unit\'s local stemma as one Graphviz .dot digraph (a cluster per unit): readings a, b, c as nodes, split readings filled, arcs labelled with their variant transition">Local stemma (.dot)</button>'
			+ (hasRubrics ? '<button id="dlRubrics" title="Rubrics (chapter headings, lection titles) compared across the witnesses, aligned by their place in the text">Rubric report</button>' : '')
			+ '<button id="dlItsee" title="The collation in the classic TEI of the ITSEE collation editor, which Apatosaurus imports: the base text in each verse, each unit placed by word position, readings a, b, c cited by siglum">Export for the ITSEE editor / Apatosaurus</button>'
			+ '<button id="dlAlignCsv" title="One column per witness, one row per variation unit, for Stemmaweb or a spreadsheet. An empty cell is an omission; #LACUNA# marks a lacunose witness.">Alignment table (CSV)</button>'
			+ '<button id="dlWitTokens" title="Each witness as tokenized JSON, the input of the ITSEE Collation Editor (as Criticus and transcribEdit save it).">Witness tokens (JSON)</button>'
			+ '<button id="showAgreement" title="How often each pair of witnesses agrees, over the units where both are extant">Witness agreement</button>'
			+ '<button id="showFrequency" title="How often each word occurs in each witness\'s text, reconstructed from the collation (the table Stylo, Lexos and Voyant start from)">Word frequencies</button>'
			+ '<button id="showHeatmap" title="The text with each unit shaded by how many witnesses read otherwise">Variation heat map</button>'
			+ '</div><div id="collStatsOut"></div>');
		if (wids.length) h += '<div class="actions"><label class="hint">Reconstruct witness: <select id="reconstructWit">' + wids.map(function(id) { return '<option value="' + esc(id) + '">' + esc(id) + '</option>'; }).join('') + '</select></label><button id="runReconstruct" title="Assemble the continuous reading text of this witness from the apparatus">Show text</button></div><div id="reconstructOut" class="hint" style="margin:.35rem 0;white-space:pre-wrap"></div>';
	}
	if (s === 'entities') h += '<div id="authResults"></div><div class="actions"><button id="checkWikidata" title="Asks Wikidata whether each linked item exists and shows its label. Local ids (#…) are checked for form only.">Look up Wikidata links</button><button id="findAuthority" title="Search the project authority file, Wikidata, GND (lobid) and GeoNames (with a username) for the selected name. Only the name is sent.">Find authority…</button></div>' + foldGroup('authIndex', 'Index and authority file', '<div class="actions"><button id="authorityFile" title="The project authority file as TEI listPerson/listPlace">Authority file</button><button id="indexCSV" title="The index of names: each entity, its authority link, its spellings and pages, as CSV">Index as CSV</button><button id="indexTEI" title="The index of names as TEI listPerson/listPlace">Index as TEI lists</button></div>') + '<div class="actions">'
		+ (T3ED.approvedWork(P, 'annotate') && curWork('entities') ? '<button id="syncWordAttrs" title="Copy @lemma, @pos and @msd from the approved Annotate phase onto matching <w xml:id> tokens here">Sync @lemma/@msd from Annotate</button>' : '') + '</div>';
	if (s === 'entities' && (P.entityCandidates || []).length) h += '<p class="hint">NER candidates from an external pass (clustered by name form; tag them in the work, clusters merge nothing by themselves): ' + P.entityCandidates.slice(0, 12).map(function(c) { return esc(c.forms.join(' / ')) + ' (' + c.count + ')'; }).join('; ') + '</p>';
	if (s === 'entities' && P.entityAttributes) h += Object.keys(P.entityAttributes).map(function(person) {
		return '<p class="hint">Attribute suggestions for ' + esc(person) + ': ' + Object.keys(P.entityAttributes[person]).map(function(a) {
			var r = P.entityAttributes[person][a];
			return esc(a) + ' — ' + (r.dissent ? 'dissent: ' + r.values.map(function(v) { return esc(v.value) + ' (' + v.methods.map(function(m) { return esc(m.method); }).join(', ') + ')'; }).join(' vs ') : 'consensus ' + esc(r.verdict || ''));
		}).join('; ') + '</p>';
	}).join('');
	if ((s === 'commentary' || s === 'parallels') && curWork(s) && T3TOOLS.linkReferences(curWork(s)).linked) h += '<div class="actions"><button id="linkRefs" title="Wrap passage citations (Isa 1:18, Gen 2.1–3, Genesis 1–4) in &lt;ref cRef="…"&gt;…&lt;/ref&gt;">Link passage references</button></div>';
	if (s === 'parallels') {
		h += parallelKindsHTML();
		var tessOk = /^(grc|el|greek|la|lat|latin|en|eng|english)$/i.test((P.item && P.item.language || '').trim());
		h += '<div class="actions"><button id="impTessResults" title="Import a Tesserae v6 CSV, TSV or JSON result export as grounded material for Parallels">Import Tesserae results…</button><input type="file" id="impTessFile" accept=".csv,.tsv,.json,text/csv,text/tab-separated-values,application/json" style="display:none"/><button id="queryTessApi"' + (tessOk ? ' title="Query a user-configured Tesserae v6 REST endpoint and add the hits as grounded material"' : ' disabled title="Tesserae v6 only indexes Greek, Latin, and English"') + '>Query Tesserae v6 API…</button></div>';
	}
	if (T3ED.PAGE_STAGES.indexOf(s) >= 0) h += pageGridHTML();
	if (curWork(s) && !aiOff() && typeof T3LLM !== 'undefined' && T3LLM.ready()) h += '<div class="actions"><button id="secondOpinion" title="Draft this phase again with another model, then see where it differs from your current text and take either version. The cost is shown first.">Second opinion from another model…</button></div>';
	if (['orient', 'plan', 'publish'].indexOf(s) < 0 && curWork(s)) {
		h += '<div class="actions"><button id="validateTEI" data-stage="' + s + '">Validate against TEI P5</button><span class="hint" id="validateMsg"></span></div>'
			+ '<div class="actions" style="flex-wrap:wrap"><input type="text" id="teiSearchInput" placeholder="Search WORK (regex or XPath, e.g. //rdg[@type=\'substantive\'])" style="flex:1;min-width:14rem"/>'
			+ '<select id="teiSearchMode"><option value="regex">Regex</option><option value="xpath">XPath</option></select>'
			+ '<label class="hint" title="Search every phase\u2019s text, not only this one (A1)"><input type="checkbox" id="teiSearchAll"/> all phases</label>'
			+ '<button id="teiSearchGo">Find</button></div><div id="teiSearchOut" class="hint" style="margin:.25rem 0"></div>';
	}
	if (!n && !h) return '';
	return '<div class="panel"><h2><span class="who h">rule</span> Tools</h2><p class="u-mt0 hint" id="toolsNote">' + n + '</p>' + h + '</div>';
}
// C1: the per-page status grid; click a cell to flag that page for review (or clear the flag)
function pageGridHTML() {
	var st = T3ED.pageStatus(P);
	if (!st.pages.length) return '';
	var mark = { approved: ['✓', 'approved'], drafted: ['•', 'drafted'], review: ['⚑', 'needs review'], '': ['', 'not started'] };
	return '<details class="page-grid"><summary class="hint">Pages: ' + st.count.approved + ' approved, ' + st.count.drafted + ' drafted, ' + st.count.review + ' flagged, ' + st.count[''] + ' not started</summary>'
		+ '<table class="page-grid"><thead><tr><th></th>' + st.pages.map(function(k) { return '<th>' + esc(k) + '</th>'; }).join('') + '</tr></thead><tbody>'
		+ st.stages.map(function(s) {
			return '<tr><th>' + esc(info(s).label) + '</th>' + st.pages.map(function(k) {
				var v = st.cells[s][k], note = ((P.phases[s] || {}).pageReview || {})[k];
				return '<td class="pg-' + (v || 'none') + '"><button class="link pageFlag" data-stage="' + s + '" data-page="' + esc(k) + '" title="' + esc(k + ', ' + info(s).label + ': ' + mark[v][1] + (note ? ' (' + note + ')' : '') + '. Click to ' + (v === 'review' ? 'clear the flag' : 'flag for review')) + '">' + (mark[v][0] || '·') + '</button></td>';
			}).join('') + '</tr>';
		}).join('') + '</tbody></table></details>';
}
$(document).on('click', '.pageFlag', function() {
	var s = $(this).data('stage'), k = $(this).data('page') + '', cur = ((P.phases[s] || {}).pageReview || {})[k];
	if (cur) { T3ED.flagPage(P, s, k); save(); renderMain(); return; }
	T3.prompt('Why does ' + k + ' (' + info(s).label + ') need review?', { title: 'Flag page for review', okLabel: 'Flag page' }).then(function(note) {
		if (note === null) return;
		T3ED.flagPage(P, s, k, note || 'flagged'); save(); renderMain();
	});
});
// each parallel with its kind, to classify by hand or correct what the model proposed
function parallelKindsHTML() {
	var w = curWork('parallels'), notes = w ? T3ED.parallelNotes(w) : [];
	if (!notes.length) return '';
	var c = lastCycle('parallels'), open = P.phases.parallels.status !== 'approved' && c && c.curated && c.curated.WORK, left = notes.filter(function(n) { return !n.kind; }).length;
	return '<details id="parKinds" style="margin:.8rem 0"' + (left ? ' open' : '') + '><summary><b>Kind of parallel</b> · ' + (left ? left + ' of ' + notes.length + ' to classify' : 'all ' + notes.length + ' classified') + '</summary>'
		+ '<p class="hint">' + T3ED.PARALLEL_TYPES.map(function(t) { return '<b>' + esc(t.label) + '</b> ' + esc(t.help); }).join('; ') + '.' + (open ? '' : ' Reopen the phase to change a kind.') + '</p>'
		+ notes.map(function(n) {
			return '<div class="par-kind"><select data-par-kind="' + n.i + '" aria-label="' + esc('Kind of parallel ' + (n.i + 1) + (n.target ? ', ' + n.target : '')) + '"' + (open ? '' : ' disabled') + '><option value="">Not classified</option>'
				+ T3ED.PARALLEL_TYPES.map(function(t) { return '<option value="' + t.id + '"' + (t.id === n.kind ? ' selected' : '') + '>' + esc(t.label) + '</option>'; }).join('') + '</select>'
				+ '<span><b>' + esc(n.target.replace(/#/g, '')) + '</b> ' + esc(n.text.length > 160 ? n.text.slice(0, 160).replace(/\s+\S*$/, '') + '…' : n.text) + '</span></div>';
		}).join('') + '</details>';
}
$(document).on('change', '[data-par-kind]', function() {
	var c = lastCycle('parallels'), i = +$(this).data('par-kind');
	if (P.phases.parallels.status === 'approved' || !c || !c.curated || !c.curated.WORK) return;
	c.curated.WORK = T3ED.setParallelType(c.curated.WORK, i, this.value);
	c.checks = T3ED.check(P, 'parallels', c.curated);
	save(); renderMain();
	$('#parKinds').prop('open', true).find('[data-par-kind="' + i + '"]').trigger('focus');
});
function curWork(s) {
	var c = lastCycle(s);
	return (c && c.curated && c.curated.WORK) || T3ED.approvedWork(P, s) || '';
}
function rulesChanged() { save(); refreshChecks('normalize'); renderMain(); }
$(document).on('change', '.ruleOn', function() { P.rules[$(this).closest('tr').data('i')].on = this.checked; rulesChanged(); });
$(document).on('click', '.ruleDel', function() { P.rules.splice($(this).closest('tr').data('i'), 1); rulesChanged(); });
$(document).on('click', '#ruleAdd', function() {
	var f = $('#ruleFind').val();
	try { new RegExp(f, 'u'); } catch (e) { T3.toast('Not a valid regular expression.'); return; }
	if (!f) return;
	P.rules = P.rules || [];
	P.rules.push({ id: 'r' + (P.rules.length + 1), find: f, replace: $('#ruleRepl').val(), note: $('#ruleNote').val(), on: true, source: 'editor' });
	rulesChanged();
});
$(document).on('click', '#learnRules', function() {
	var w = curWork('normalize');
	if (!w) { T3.toast('No normalized text yet.'); return; }
	var add = T3TOOLS.learnRules(w, P.rules);
	P.rules = (P.rules || []).concat(add);
	T3.toast(add.length + ' rule(s) learnt.');
	rulesChanged();
});
$(document).on('change', '#collAlgorithm, #collMatch', function() {
	P.collationSettings = $.extend({}, P.collationSettings, { algorithm: $('#collAlgorithm').val() || undefined, match: $('#collMatch').val() || undefined });
	save(); ensureBaseline();
});
$(document).on('change', '#collVariantDict', function() {
	P.collationSettings = $.extend({}, P.collationSettings, { variantDict: T3TOOLS.parseVariantDict($('#collVariantDict').val()) });
	save(); ensureBaseline();
});
$(document).on('change', '.ignoreType', function() {
	P.collationSettings = $.extend({}, P.collationSettings, { ignore: $('.ignoreType:checked').map(function() { return this.value; }).get() });
	save(); ensureBaseline();
});
$(document).on('click', '#draftApparatus', function() {
	var c = T3ED.startCycle(P, 'apparatus', $('#guidance').val());
	P.phases.apparatus.draftGuidance = '';
	T3ED.receiveDraft(P, 'apparatus', c, T3TOOLS.apparatusFromCollation(T3ED.approvedWork(P, 'collate')), { model: 'THREAD3 rules (deterministic)', ms: 0 });
	save(); render();
});
function download(name, text, type) {
	var a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
	a.download = name; a.click();
	setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
}
$(document).on('click', '#dlConllu', function() {
	var w = curWork('annotate');
	if (!w) { T3.toast('No annotation yet.'); return; }
	download('annotation.conllu', T3TOOLS.conllu(w));
});
$(document).on('click', '#dlAgldt', function() {
	var w = curWork('annotate');
	if (!w) { T3.toast('No annotation yet.'); return; }
	download('treebank.xml', T3TOOLS.agldt(w, (/xml:lang="([^"]+)"/.exec(w) || [])[1] || (/latin/i.test((P.item && P.item.language) || '') ? 'lat' : 'grc')), 'application/xml');
});
$(document).on('click', '#dlFlashPro', function() {
	var w = curWork('annotate');
	if (!w) { T3.toast('No annotation yet.'); return; }
	// glosses from the aligned translations, when there are any
	var glosses = {};
	try { (T3ED.equivalences(P) || []).forEach(function(e) {
		if (!e.lemma) return;
		var g = glosses[e.lemma] = glosses[e.lemma] || [];
		(e.renderings || []).forEach(function(r) { if (r.text && g.indexOf(r.text) < 0) g.push(r.text); });
	}); } catch (e) { glosses = {}; }
	var it = P.item || {}, title = [it.title || it.witness, it.section].filter(Boolean).join(', ');
	var lang = (/xml:lang="([^"]+)"/.exec(w) || [])[1] || (/latin/i.test(it.language || '') ? 'lat' : '');
	var deck = T3TOOLS.flashProDeck(w, { title: title, project: P.id || '', lang: lang, glosses: glosses });
	if (!deck.cards.length) { T3.toast('No lemmatized words to make cards from.'); return; }
	download(deck.id.replace(/^thread3_/, '') + '.flashpro.json', JSON.stringify(deck, null, 1), 'application/json');
	T3.toast(deck.cards.length + ' cards. In Flash! Pro, use Load deck file.');
});
$(document).on('click', '#dlPtaTei', function() {
	var w = curWork(view === 'apparatus' ? 'apparatus' : 'collate');
	var out = w ? T3TOOLS.ptaCollationExport(w, { title: P.item && (P.item.title || P.item.witness), lang: (/latin/i.test((P.item && P.item.language) || '') ? 'lat' : 'grc') }) : '';
	if (!out) { T3.toast('No variant units (<app>) to export yet.'); return; }
	download('collation-pta-epidoc.xml', out, 'application/xml');
});
