/* Guided Edition: the curation editors. Plain global script; load order matters (see index.html). */
// blocks most editors need only to look into: folded until opened (and kept open across redraws)
var FOLDED = ['WORK', 'NOTES', 'PLAN CHANGES'];
var FOLD_HINT = { WORK: 'the draft itself, to read or edit; the checks above are run on it', NOTES: 'the model’s notes, passed to later phases', 'PLAN CHANGES': 'changes the model proposes to the plan' };
var unfolded = {};
// <details> toggle does not bubble, so listen in the capture phase
document.addEventListener('toggle', function(e) {
	if (e.target && e.target.matches && e.target.matches('details.fold')) {
		unfolded[e.target.getAttribute('data-fold')] = e.target.open;
	}
}, true);
$(document).on('click', '.block-head [data-m]', function() {
	var b = $(this).closest('.block').data('block');
	if (b && view) unfolded[view + ':' + b] = true;
});
// sigla, critical signs and diacritics to put in at the Source cursor
function signsPalHTML() {
	return '<details class="signs-pal fold" data-fold="signs"' + (unfolded.signs ? ' open' : '') + '><summary class="u-pointer hint">Signs: sigla, critical signs and diacritics to insert at the cursor</summary>'
		+ T3TEI.signsHTML(T3ED.signPalette(P), true) + '</details>';
}
$(document).on('mousedown', '.signs-pal button[data-sign]', function(e) { e.preventDefault(); });
$(document).on('click', '.signs-pal button[data-sign]', function() {
	var ta = $(this).closest('.block').find('textarea.code')[0];
	if (!ta) return;
	var a = ta.selectionStart, z = ta.selectionEnd;
	ta.setRangeText(this.getAttribute('data-sign'), a, z, 'end');
	ta.focus();
	$(ta).trigger('input');
});
$(document).on('click', 'button[data-tidy]', function() {
	var ta = $(this).closest('.block').find('textarea.code')[0];
	if (!ta) return;
	var v = T3ED.prettyXML(ta.value);
	if (v === ta.value) { T3.toast('Already tidy.'); return; }
	ta.value = v;
	$(ta).trigger('input');
});
function curatePanel(s, c) {
	T3ED.freshChecks(P, s, c);   // re-run if the draft or an earlier phase changed since they last ran
	var blocks = T3ED.mainBlocks(s).concat(['NOTES']).filter(function(b, i, a) { return a.indexOf(b) === i; });
	// every block the phase needs gets an editor, so one the reply left out can be written here instead of redrafted
	// the identification grid is long: the rules (standards, notes) it sits beside come first
	var shown = blocks.filter(function(b) { return b !== 'IDENTIFICATION'; }).concat(blocks.indexOf('IDENTIFICATION') >= 0 ? ['IDENTIFICATION'] : []);
	var extra = Object.keys(c.curated).filter(function(k) { return blocks.indexOf(k) < 0 && ['REQUESTS', 'STATUS'].indexOf(k) < 0 && !((k === 'GLOSSES' || k === 'SENSES') && s === 'annotate'); });
	var html = '<div class="panel"><h2><span class="who h">you</span> Curate the draft<span class="sp"></span>'
		+ '<span class="hint">' + (c.self ? 'Written by ' + esc(c.by || 'the editor') : esc(c.model || 'pasted')) + (c.self && c.startedFrom && c.startedFrom !== 'empty' ? ' · from ' + esc(c.startedFrom) : '') + (c.ms ? ' · ' + (c.ms / 1000).toFixed(0) + ' s' : '')
		+ (c.usage && c.usage.cost ? ' · $' + (+c.usage.cost).toFixed(4) : '') + ' · ' + esc(statusWords(T3ED.status(c.curated))) + '</span></h2>'
		+ (c.beforeReopen ? '<p class="hint stale-banner" style="border-left:3px solid var(--t3-gold);padding-left:.5rem">This draft is from before you reopened the phase on ' + esc(c.beforeReopen.slice(0, 10)) + '. It does not reflect changes made since; redraft, or edit it here.</p>' : '')
		+ projectAim()
		+ cycleChanges(s, c)
		+ '<div id="checks">' + checksHTML(c.checks) + '</div>';
	shown.concat(extra).forEach(function(b) {
		var isCode = b === 'WORK' || b === 'IDENTIFICATION' || b === 'BRIEFS' || b === 'PLAN CHANGES' || b === 'DECISIONS' && /^\s*</.test(c.curated[b] || '');
		var eds = editorsFor(s, b);
		var canEd = eds.length > 0;
		var md_ = blockMode[b] || (eds.length ? eds[0][0] : isCode && b !== 'PLAN CHANGES' ? 'read' : 'edit');
		if (!eds.some(function(x) { return x[0] === md_; }) && md_ !== 'read' && md_ !== 'edit') md_ = 'read';
		var absent = c.curated[b] == null || c.curated[b] === '';
		if (absent && !blockMode[b]) md_ = 'edit';
		var fold = FOLDED.indexOf(b) >= 0;
		// a short WORK is the whole deliverable (a catalogue entry, a layout): shown, not folded away
		var openFold = unfolded[s + ':' + b] || absent || b === 'WORK' && String(c.curated.WORK || '').length < 8000 && unfolded[s + ':' + b] !== false;
		html += (fold ? '<details class="block fold" data-fold="' + esc(s + ':' + b) + '"' + (openFold ? ' open' : '') + '><summary class="u-pointer"><strong>' + esc(b) + '</strong> <span class="hint">' + esc(b === 'WORK' ? workSummary(s, c.curated.WORK) || FOLD_HINT[b] : FOLD_HINT[b]) + '</span>' + (c.curated[b] !== c.blocks[b] ? ' <span class="edited">edited by you</span>' : '') + '</summary>' : '')
			+ '<div class="block" data-block="' + esc(b) + '"><div class="block-head"><h3>' + esc(b) + (b === 'DECISIONS' ? ' <span class="hint">(proposed by the model; they stand only once you approve)</span>' : b === 'WORK' ? ' <span class="hint">(the text the checks validate)</span>' : b === 'NOTES' ? ' <span class="hint">(passed to later phases; the checks read it only for line counts and for fields it explains)</span>' : '') + '</h3>'
			+ (c.curated[b] !== c.blocks[b] ? '<span class="edited">edited by you</span>' : '') + '<span class="sp"></span>'
			+ '<span class="seg">' + eds.map(function(x) { return '<button data-m="' + x[0] + '" class="' + (md_ === x[0] ? 'on' : '') + '" title="' + x[2] + '">' + x[1] + '</button>'; }).join('') + '<button data-m="read" class="' + (md_ === 'read' ? 'on' : '') + '" title="' + (md_ === 'edit' ? 'Keep your edits to ' + esc(b) + ' and show it' : 'Show ' + esc(b) + ' as text') + '">' + (md_ === 'edit' ? 'Save ' + esc(b) : 'Read') + '</button><button data-m="edit" class="' + (md_ === 'edit' ? 'on' : '') + '" title="Edit the underlying source">' + (canEd ? 'Source' : 'Edit') + '</button></span>' + (md_ === 'edit' && isCode && /^\s*</.test(c.curated[b] || '') ? ' <button class="tidy" data-tidy="' + esc(b) + '" title="Indent the XML by nesting depth. Only whitespace between structural elements changes; the text does not.">Tidy</button>' : '') + '</div>'
			+ (absent && b !== 'NOTES' ? '<p class="u-m0 hint missing-block">The reply has no ' + esc(b) + ' block. Write it here' + (T3ED.BLOCK_SHAPES[b] ? ' (' + esc(T3ED.BLOCK_SHAPES[b].describe) + ')' : '') + ', or redraft.</p>' : '')
			+ (md_ === 'tei' ? teiPaneHTML(s)
				: ['coll', 'reg', 'ident', 'briefs'].indexOf(md_) >= 0 ? (md_ === 'ident' ? identAllHTML(c.curated[b]) : '') + '<div class="cx-host" data-kind="' + md_ + '" data-block="' + esc(b) + '"></div>'
				: md_ === 'read'
				? '<div class="preview">' + (renderBlock(b, c.curated[b] || '') || '<p class="err">Cannot display ' + esc(b) + ': it is not well-formed' + xmlErrNote(c, b) + '. Press Source to fix it.</p>') + '</div>'
				: (b === 'WORK' && typeof T3TEI !== 'undefined' ? signsPalHTML() : '') + '<textarea class="code" spellcheck="false" style="' + (isCode ? '' : 'white-space:pre-wrap;font-family:var(--t3-font);min-height:140px') + '">' + esc(c.curated[b] || '') + '</textarea>')
			+ '</div>' + (fold ? '</details>' : '');
	});
	if (c.independent) html += '<details class="block"><summary class="u-pointer hint">The blind independent reading used for this reread</summary><div class="preview">' + (renderTEI((T3ED.parseBlocks(c.independent).WORK || '')) || esc(c.independent)) + '</div></details>';
	// open requests are listed, with Supply and Decline, in the approval sheet below
	if (s === 'reread' && P.phases.transcribe.status === 'approved')
		html += '<p class="hint">If this reread shows the approved transcription is wrong at source, fix it there: <button id="reopenTranscribe" class="link">Reopen Transcribe</button> (this phase and later ones are then out of date until re-approved).</p>';
	if (s === 'annotate') html += Interlinear.panelHTML() + Senses.panelHTML();
	html += DraftCheck.panelHTML(s, c);
	html += Settle.panelHTML(s, c);
	html += samplePanel(s, c);
	html += lowConfPanel(s, c);
	html += UnknownWords.panelHTML(s, c);
	if (!aiOff()) html += Signs.panelHTML(s);
	if (typeof Boxes !== 'undefined') html += Boxes.panelHTML(s);
	if (!aiOff()) html += '<details class="block fold" data-fold="' + esc(s) + ':guidance"' + (unfolded[s + ':guidance'] || c.feedback ? ' open' : '') + '><summary class="u-pointer"><strong><label for="feedback">Ask the model for changes</label></strong> <span class="hint">optional; written instructions sent with a redraft, if fixing the draft by hand is more work</span></summary>'
		+ (byPage(s) ? '<p class="hint u-m0">Drafted one image at a time (' + byPage(s).length + ' calls): this text goes to each call, so write it for one page.</p>' : '')
		+ '<textarea class="feedback" id="feedback" placeholder="What should the model change? It sees its draft, your edits and this text. ' + esc(guidancePlaceholder(s).replace(/^Optional\. /, '')) + '">' + esc(c.feedback || '') + '</textarea></details>';
	html += '<div id="approvalSheet">' + sheetHTML(s, c) + '</div></div>';
	return html;
}

/*
	The approval sheet beside the button (T3ED.approvalSheet): errors that
	block, warnings and open requests to tick off, and the button's state
	saying why it cannot be pressed yet.
*/
	/*
		One-click answers to a check, keyed by check code: each entry says when
		it applies and which buttons it offers. The handlers live in events.js
		under the same ids. Add a fix here, not as a conditional in sheetHTML.
	*/
	var SHEET_ACTIONS = [
		{ when: function(w, s, P) { return (s === 'layout' || s === 'catalogue') && /^(line_measure|odd_|msdesc_fields|schema)/.test(w.code) && P.phases.odd && P.phases.odd.status === 'approved'; },
			buttons: [['reopenSchema', 'Reopen Schema', 'Reopen Schema to allow the markup this phase needs; later phases go out of date until re-approved']] },
		{ when: function(w) { return w.code === 'bare_text'; },
			buttons: [['wrapBare', 'Wrap in <p>', 'Wrap each run of loose text in <p>, in the draft below; the checks run again']] },
		{ when: function(w) { return w.code === 'leiden_shorthand' || w.code === 'bracket_gap'; },
			buttons: [['leidenToTei', 'Convert to TEI', 'Turn the Leiden sigla ([ ] 〚 〛 ( ) { } < > underdots, vac.) and bracketed remarks into TEI, in the draft below; the checks run again']] },
		{ when: function(w) { return w.code === 'line_count'; },
			buttons: [['lcExplain', 'Transcription is right…', 'The transcription is right: say why, in NOTES'],
				['lcRedraft', 'Layout is right: redraft', 'Ask the model to match Layout'],
				['lcLayout', 'Reopen Layout', 'Layout miscounted: reopen it and correct the counts']] },
		{ when: function(w) { return w.code === 'odd_modules'; },
			buttons: [['fixOddModules', 'Move them for me', 'Move each element to its own TEI module, in the draft below; the checks run again']] },
		{ when: function(w) { return w.code === 'single_witness'; },
			buttons: [['skipOneWitness', 'Only one witness: skip Collate and Apparatus', 'Collate and Apparatus are switched off; reopen them if you add a witness']] }
	];
	function sheetActions(w, s, P) {
		var b = [];
		SHEET_ACTIONS.forEach(function(a) { if (a.when(w, s, P)) b = b.concat(a.buttons); });
		if (aiOff()) b = b.filter(function(x) { return x[0] !== 'lcRedraft'; });
		return b.length ? ' <span class="acts">' + b.map(function(x) { return '<button id="' + x[0] + '" title="' + esc(x[2]) + '">' + esc(x[1]) + '</button>'; }).join('') + '</span>' : '';
	}
function sheetHTML(s, c) {
	var sh = T3ED.approvalSheet(P, s, c.checks, c.acks);
	var h = '';
	if (sh.blocking.length || sh.warnings.length) {
		var todo = sh.blocking.length + sh.unacked;
		h += '<details class="block approval-sheet fold" data-fold="' + esc(s) + ':sheet"' + (todo || unfolded[s + ':sheet'] ? ' open' : '') + '><summary class="u-pointer"><strong>Before you approve</strong> <span class="hint">' + (todo ? todo + ' to resolve' : 'all ' + sh.warnings.length + ' issue(s) accepted or deferred') + '</span></summary>';
		if (sh.blocking.length) h += '<p class="u-m0 hint">Must be fixed (edit the draft or redraft):</p><ul class="checks">'
			+ sh.blocking.map(function(b) { return '<li class="error">' + msgHTML(b.msg) + gotoHTML(b.at) + fixHTML(b.fix) + (b.repaired != null ? ' <button class="repair" data-block="' + esc(b.block) + '">Repair shape</button><pre class="repair-preview">' + esc(b.repaired) + '</pre>' : '') + '</li>'; }).join('') + '</ul>';
		if (sh.warnings.length) h += '<p class="u-m0 hint">Needs your decision (' + sh.unacked + ' open, ' + (sh.warnings.length - sh.unacked) + ' deferred): tick a box to accept the issue as it stands or defer it. A ticked issue is recorded as deferred with this phase, not as resolved.' + (sh.unacked ? ' First: ' + esc(firstLine(sh.warnings.filter(function(w) { return !w.acked; })[0].msg)) : '') + '</p><ul class="checks acks">'
			+ sh.warnings.map(function(w) {
				return '<li class="warn" data-ackkey="' + esc(w.key) + '"><label><input type="checkbox" class="ack" aria-label="Accept or defer" title="Accept or defer" data-key="' + esc(w.key) + '"' + (w.acked ? ' checked' : '') + '> ' + msgHTML(w.msg)
					+ (w.req ? reqWhy(w.req) + ' <span class="hint">(tick to go on without it; the request stays open for later phases)</span>' : '') + '</label>'
					+ (w.req ? ' <span class="acts"><button data-fulfil="' + esc(w.req) + '" aria-label="Supply ' + esc(w.req) + '">Supply ' + esc(w.req) + '…</button><button data-decline="' + esc(w.req) + '" aria-label="Decline ' + esc(w.req) + '" title="The claim it supports stays flagged as unverified">Decline ' + esc(w.req) + '…</button></span>' : '')
					+ gotoHTML(w.at) + fixHTML(w.fix) + sheetActions(w, s, P) + '</li>';
			}).join('') + '</ul>';
		// requests the editor cannot meet tend to come in runs (one per page): answer them together
		var openReqs = sh.warnings.filter(function(w) { return w.req && !w.acked; });
		if (openReqs.length > 1 || sh.unacked > 1) h += '<p class="acts">'
			+ (openReqs.length > 1 ? '<button id="declineAll" data-reqs="' + esc(openReqs.map(function(w) { return w.req; }).join(' ')) + '" title="Decline every open request with one reason">Decline all ' + openReqs.length + ' requests…</button>' : '')
			+ (sh.unacked > 1 ? '<button id="deferAll" title="Tick every open issue below as accepted or deferred in one go. Each is still recorded as deferred with this phase, not resolved">Defer all ' + sh.unacked + ' issues</button>' : '')
			+ '</p>';
		h += '</details>';
	}
	var why = sh.blocking.length ? sh.blocking.length + ' error(s) to fix'
		: sh.unacked ? sh.unacked + ' open issue(s) to tick or resolve, first: ' + firstLine(sh.warnings.filter(function(w) { return !w.acked; })[0].msg) : '';
	var first = sh.blocking.length ? '' : sh.unacked ? sh.warnings.filter(function(w) { return !w.acked; })[0].key : '';
	return h + '<div class="actions">' + (aiOff() ? '' : '<button id="redraft" title="Ask the model for a new draft. It sees this draft, your edits to it, and anything under “Ask the model for changes”">Redraft</button>' + redraftCost(c)) + '<span class="sp"></span>'
		+ (why ? '<a href="#" class="hint" id="approveWhy"' + (first ? ' data-first="' + esc(first) + '"' : '') + ' title="Show it">' + esc(why) + '</a>' : '')
		+ (s !== 'orient' && s !== 'plan' && s !== 'assemble' ? '<button id="skipPhase">Skip this phase</button>' : '')
		+ '<button class="primary" id="approve"' + (sh.ready ? '' : ' aria-disabled="true" style="opacity:.65" title="' + esc(why) + '"') + '>Approve and continue →</button></div>';
}
// a redraft costs about what the last draft did: say so beside the button
function redraftCost(c) {
	var u = c && c.usage;
	if (!u) return '';
	var tok = function(u) { return +u.total_tokens || ((+u.prompt_tokens || 0) + (+u.completion_tokens || 0)); }, t = tok(u);
	// each redraft carries the last draft: when that has swollen, say so and offer to start clean
	var first = (P.phases[view].cycles || []).filter(function(x) { return x.usage; })[0], grown = first && first !== c && t > 2.5 * tok(first.usage);
	var flagged = flaggedPageIndices(view, c);
	return ' <span class="hint" id="redraftCost">about ' + (u.cost != null ? money(+u.cost) + ', ' : '') + kTok(t) + ' tokens (as the last draft)'
		+ (grown ? ', ' + Math.round(t / tok(first.usage)) + '× the first draft, because each redraft sends the last draft back' : '') + '</span>'
		+ (flagged.length ? ' <button class="link" id="redraftFlagged" data-pages="' + flagged.join(',') + '" title="Redraft only the ' + flagged.length + ' page(s) flagged by checks, keeping the rest unchanged">Redraft ' + flagged.length + ' flagged page' + (flagged.length > 1 ? 's' : '') + ' only</button>' : '')
		+ (grown || P.phases[view].cycles.length > 1 ? ' <button class="link" id="redraftFresh" title="Draft again from the materials and your guidance, without sending the last draft">Redraft from scratch</button>' : '');
}
// 0-based indices into byPage(s) for pages named in errors/warnings, when per-page replies are kept
function flaggedPageIndices(s, c) {
	var pg = typeof byPage === 'function' ? byPage(s) : null;
	if (!pg || !c || !c.pageReplies || c.pageReplies.length !== pg.length) return [];
	var labels = {};
	(c.checks || []).forEach(function(k) {
		if (k.level !== 'error' && k.level !== 'warn') return;
		(k.at || []).forEach(function(a) {
			var m = /pb[^>]*n="([^"]+)"|n="([^"]+)"/.exec(a.find || '');
			if (m) labels[(m[1] || m[2]).toLowerCase()] = 1;
			var ml = /^(?:page\s+|p\.?\s*|fol\.?\s*)?(\d+[rv]?)/i.exec(a.label || '');
			if (ml) labels[ml[1].toLowerCase()] = 1;
		});
		if (k.code === 'page_all_gap' || k.code === 'line_count' || k.code === 'dup_page') {
			String(k.msg || '').replace(/\b(\d+[rv]?)\b/gi, function(_, x) { labels[x.toLowerCase()] = 1; });
		}
	});
	var keys = Object.keys(labels);
	if (!keys.length) return [];
	var out = [];
	c.pageReplies.forEach(function(rep, i) {
		var pbs = (String(rep).match(/<pb\b[^>]*\bn="([^"]+)"/g) || []).map(function(x) { return (/n="([^"]+)"/.exec(x)[1]).toLowerCase(); });
		if (pbs.some(function(p) { return labels[p]; })) out.push(i);
	});
	return out.length < pg.length ? out : [];
}
function statusWords(st) {
	return { done: 'model says: done', need_materials: 'model says: needs materials you have not supplied', not_applicable: 'model says: does not apply here' }[st] || 'model gave no status';
}
function refreshSheet(s) {
	var c = lastCycle(s);
	if (c && view === s && $('#approvalSheet').length) $('#approvalSheet').html(sheetHTML(s, c));
}

// the human's editor for a TEI draft: the text with its markup, the page beside it
var IMAGE_STAGES = ['layout', 'transcribe', 'reread', 'normalize'];
function pageImages() {
	var out = [];
	(P.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (im.url) out.push(im); }); });
	return out;
}
function approvedText(st) {
	var a = P.phases[st] && P.phases[st].approved;
	return a && a.WORK;
}
function teiPaneHTML(s) {
	var side = '';
	if (IMAGE_STAGES.indexOf(s) >= 0 && pageImages().length) {
		var ims = pageImages();
		side = '<div class="t3x-side"><div class="t3x-side-head">' + (ims.length > 1 ? '<select id="t3xImg">' + ims.map(function(im, i) { return '<option value="' + i + '">' + esc(im.name || 'image ' + (i + 1)) + '</option>'; }).join('') + '</select>' : esc(ims[0].name || 'Page image'))
			+ ' <label class="hint" title="Greyscale, a contrast stretch and deskewing: rules on the pixels, which add nothing the page does not hold"><input type="checkbox" id="t3xEnh"' + (enhanceView ? ' checked' : '') + '> Enhance</label>'
			+ ' <label class="hint" title="Off by default: a cleaner image of a well-known page is easier to recognise, and a model that recognises a page recites the printed edition instead of reading it"><input type="checkbox" id="t3xEnhModel"' + (P.enhanceForModel ? ' checked' : '') + '> and send it to the model</label>'
			+ ' <label class="hint" title="A magnifying lens under the pointer"><input type="checkbox" id="t3xLens"> Lens</label>'
			+ '<span id="t3xEnhNote" class="hint"></span></div><div id="t3xOSD" class="t3x-osd"></div></div>';
	} else if (s === 'translate' && (T3ED.alignedSource(P) || approvedText('normalize'))) {
		var al = T3ED.alignedSource(P);
		side = '<div class="t3x-side"><div class="t3x-side-head">' + (al ? 'The text, word by word (click a word or a rendering to see its counterpart)' : 'Approved normalized text') + '</div><div class="preview t3x-src">' + (renderTEI(al || approvedText('normalize')) || '') + '</div>'
			+ (al && typeof T3ALIGN !== 'undefined' ? linkBarHTML() : '') + '</div>';
	}
	var splitPct = '';
	try { splitPct = localStorage.getItem('t3-ui-split') || ''; } catch (e) {}
	var styleAttr = splitPct ? ' style="--t3x-split:' + esc(splitPct) + '"' : '';
	var resizer = side ? '<div class="t3x-resizer" role="separator" aria-orientation="vertical" title="Drag to resize; double-click to reset"></div>' : '';
	var hostDir = s !== 'translate' && P && P.item && P.item.language && T3ED.textDir(P.item.language) === 'rtl' ? ' dir="rtl"' : '';
	return '<div class="t3x-wrap' + (side ? ' split has-resizer' : '') + '"' + styleAttr + '><div class="t3x-host" id="t3xHost"' + hostDir + '></div>' + resizer + side + '</div>';
}
// the visual editors offered for a phase's output, the first the default
function editorsFor(s, b) {
	if (b === 'IDENTIFICATION') return /^\s*\{/.test(lastCycle(s).curated[b] || '') ? [['ident', 'Identification', 'Curate each claim, its confidence and whether it needs verification']] : [];
	if (b === 'BRIEFS') return /^\s*\{/.test(lastCycle(s).curated[b] || '') ? [['briefs', 'Phase briefs', 'Edit every later phase’s goal, inputs, conventions, traps and checks']] : [];
	if (b !== 'WORK' || !/^\s*</.test(lastCycle(s).curated[b] || '') || typeof T3TEI === 'undefined') return [];
	var markup = ['tei', 'Markup', 'Correct the text and its markup'];
	if (s === 'collate' || s === 'apparatus') return [['coll', 'Collation', 'Variant units and witnesses: move support, regularise, merge and split'], markup];
	if (s === 'normalize') return [['reg', 'Regularization', 'Every regularisation, expansion and correction, by form'], ['tei', 'Editor', 'Correct the text and its markup, beside the page image']];
	return [['tei', 'Editor', IMAGE_STAGES.indexOf(s) >= 0 ? 'Correct the text and its markup, beside the page image' : 'Correct the text and its markup']];
}
var osd = null, osdState = { url: null, bounds: null }, enhanceView = false, enhanced = {}, t3xEditor = null;
// "mark all checked": claims flagged verify, with a count; ticked ones record that the curator checked them
function identAllHTML(json) {
	var n = T3ED.unverifiedClaims(json).length;
	return n ? '<div class="actions"><button id="identAll" title="Records, on each claim still flagged verify, that you checked it against the source (checked_by: curator and the date). It changes no values and adds no claims.">Record all ' + n + ' as checked by me</button></div>' : '';
}
$(document).on('click', '#identAll', function() {
	var c = lastCycle(view);
	try { var o = JSON.parse(c.curated.IDENTIFICATION || '{}'); } catch (e) { T3.toast('IDENTIFICATION is not valid JSON: fix it in Source first.'); return; }
	var n = 0, at = new Date().toISOString().slice(0, 10), names = [];
	Object.keys(o).forEach(function(k) { var v = o[k]; if (v && typeof v === 'object' && v.verify) { v.verify = false; v.checked_by = 'curator ' + at; n++; names.push(k.replace(/_/g, ' ')); } });
	c.curated.IDENTIFICATION = JSON.stringify(o, null, 2);
	c.checks = T3ED.check(P, view, c.curated);
	save(); render();
	T3.toast(n + ' claim(s) recorded as checked by you: ' + names.join(', ') + '. No other claim was changed.', 5000);
});
function editorInput(c, b, value) {
	c.curated[b] = value;
	clearTimeout(checkTimer);
	checkTimer = setTimeout(function() {
		c.checks = T3ED.check(P, view, c.curated);
		$('#checks').html(checksHTML(c.checks));
		refreshSheet(view);
		save();
	}, 350);
}
function mountEditors() {
	t3xEditor = null;
	if (!P || !document.querySelector('.cx-host, #t3xHost')) return;
	var cc = lastCycle(view);
	if (!cc) return;
	document.querySelectorAll('.cx-host').forEach(function(cx) {
		var kind = cx.dataset.kind, block = cx.dataset.block || 'WORK';
		try {
			var opts = {
				onChange: function(value) { editorInput(cc, block, value); }
			};
			if (kind === 'ident' || kind === 'briefs') opts.json = cc.curated[block] || '{}';
			else opts.xml = cc.curated[block] || '';
			if (kind === 'coll') T3COLL.mount(cx, opts);
			else if (kind === 'reg') T3REG.mount(cx, opts);
			else if (kind === 'ident') T3IDENT.mount(cx, opts);
			else if (kind === 'briefs') T3BRIEFS.mount(cx, Object.assign(opts, { stages: T3ED.STAGES, info: T3ED.INFO }));
		} catch (e) {
			cx.innerHTML = '<p class="err">The draft cannot be opened in this editor (' + esc(e.message) + '). Fix it in Source.</p>';
		}
	});
	var host = document.getElementById('t3xHost');
	if (!host) return;
	var c = lastCycle(view);
	try {
		t3xEditor = T3TEI.mount(host, { xml: c.curated.WORK || '', tools: T3TEI.toolsFor(view), signs: T3ED.signPalette(P),
			allowed: T3ED.specReady() ? function(t) { return T3ED.specAllowed(t, P); } : null,
			spec: T3ED.specReady() ? { element: T3ED.specElement, attributes: function(t) { return T3ED.specAttributes(t, P); }, children: function(t) { return T3ED.childrenAllowed(t, P); } } : null, onChange: function(xml) {
			c.curated.WORK = xml;
			clearTimeout(checkTimer);
			checkTimer = setTimeout(function() { c.checks = T3ED.check(P, view, c.curated); $('#checks').html(checksHTML(c.checks)); refreshSheet(view); UnknownWords.draw(); save(); autoValidate(view); }, 350);
		} });
	} catch (e) { t3xEditor = null; host.innerHTML = '<p class="err">The draft is not well-formed TEI (' + esc(e.message) + '). Fix it in Source.</p>'; }
	var el = document.getElementById('t3xOSD');
	if (el && typeof OpenSeadragon !== 'undefined') {
		var ims = pageImages();
		var mount = function(url, rawUrl) {
			var key = rawUrl || url;
			var savedBounds = null;
			if (osd) {
				try {
					if (osdState.url === key && osd.viewport) savedBounds = osd.viewport.getBounds(true);
				} catch (e) {}
				osd.destroy(); osd = null;
			}
			if (!savedBounds && osdState.url === key && osdState.bounds) savedBounds = osdState.bounds;
			if (osdState.url !== key) savedBounds = null;
			osdState.url = key;
			osdState.bounds = savedBounds;
			osd = OpenSeadragon({ element: el, prefixUrl: '../../js/lib/openseadragon/images/', showNavigator: true, gestureSettingsMouse: { clickToZoom: false },
				tileSources: { type: 'image', url: url } });
			osd.addHandler('animation-finish', function() {
				try { if (osd && osd.viewport) osdState.bounds = osd.viewport.getBounds(true); } catch (e) {}
			});
			if (savedBounds) {
				var fit = function() { try { if (osd && osd.viewport) osd.viewport.fitBounds(savedBounds, true); } catch (e) {} };
				// older OpenSeadragon builds have no addOnceHandler
				if (typeof osd.addOnceHandler === 'function') osd.addOnceHandler('open', fit);
				else { var once = function() { osd.removeHandler('open', once); fit(); }; osd.addHandler('open', once); }
			}
		};
		var open = function(i) {
			var u = ims[i].url;
			el.style.filter = '';
			$('#t3xEnhNote').text('');
			if (!enhanceView || typeof T3ENH === 'undefined') return mount(u, u);
			if (enhanced[u]) { $('#t3xEnhNote').text(enhanced[u].angle ? ' levelled ' + enhanced[u].angle + '°' : ''); return mount(enhanced[u].dataURL, u); }
			$('#t3xEnhNote').text(' enhancing…');
			T3ENH.url(u).then(function(r) {
				enhanced[u] = r;
				if (ims[cur] && ims[cur].url === u) { $('#t3xEnhNote').text(r.angle ? ' levelled ' + r.angle + '°' : ''); mount(r.dataURL, u); }
			}).catch(function() {
				// the server does not allow the pixels to be read: greyscale and contrast in the display only
				$('#t3xEnhNote').text(' (greyscale and contrast only: the server does not allow deskewing)');
				el.style.filter = 'grayscale(1) contrast(1.6)';
				mount(u, u);
			});
		};
		$('#t3xEnh').on('change', function() { enhanceView = this.checked; open(cur); });
		// E1: a 3x lens drawn from the viewer's canvas (display only; no pixels are read)
		var lens = document.createElement('canvas');
		lens.width = lens.height = 180; lens.className = 't3x-lens';
		lens.style.cssText = 'position:absolute;pointer-events:none;border-radius:50%;border:2px solid #333;box-shadow:0 2px 8px rgba(0,0,0,.4);display:none;z-index:10';
		el.style.position = el.style.position || 'relative';
		el.appendChild(lens);
		$(el).on('mousemove.lens', function(ev) {
			if (!$('#t3xLens').prop('checked')) { lens.style.display = 'none'; return; }
			var src = el.querySelector('.openseadragon-canvas canvas');
			if (!src) return;
			var r = src.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
			var sx = src.width / r.width, sy = src.height / r.height, w = 60;
			var g = lens.getContext('2d');
			g.fillStyle = '#fff'; g.fillRect(0, 0, 180, 180);
			try { g.drawImage(src, (x - w / 2) * sx, (y - w / 2) * sy, w * sx, w * sy, 0, 0, 180, 180); } catch (e) { return; }
			var er = el.getBoundingClientRect();
			lens.style.left = (ev.clientX - er.left - 90) + 'px'; lens.style.top = (ev.clientY - er.top - 90) + 'px';
			lens.style.display = 'block';
		}).on('mouseleave.lens', function() { lens.style.display = 'none'; });
		$('#t3xEnhModel').on('change', function() { P.enhanceForModel = this.checked; save(); });
		var cur = 0;
		var show = function(i) { if (i === cur || i < 0 || i >= ims.length) return; cur = i; $('#t3xImg').val(String(i)); open(i); };
		open(0);
		$('#t3xImg').on('change', function() { cur = +this.value; open(cur); });
		// the image follows the text: the page whose <pb/> last precedes the caret
		$(host).on('click keyup', function() {
			var sel = window.getSelection(), at = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
			if (!at || !host.contains(at)) return;
			var pbs = host.querySelectorAll('[data-t="pb"]'), k = -1;
			for (var j = 0; j < pbs.length; j++) if (pbs[j] === at || (pbs[j].compareDocumentPosition(at) & 4)) k = j;
			if (k < 0) return;
			var a = {}; try { a = JSON.parse(pbs[k].dataset.a || '{}'); } catch (e) {}
			var f = (a.facs || '').replace(/^#/, ''), m = -1;
			if (f) ims.forEach(function(im, x) { if (m < 0 && (im.name === f || im.url === f || (im.name && f.indexOf(im.name) >= 0))) m = x; });
			show(m >= 0 ? m : Math.min(k, ims.length - 1));
		});
	}
}
function enhanceCurate() {
	if (!P || !view || mode(view) !== 'curate') return;
	var s = view, ph = P.phases[s], c = lastCycle(s);
	if (!c) return;

	// 1. Diff mode button & line-by-line diff view on modified blocks
	$('#main .block[data-block]').each(function() {
		var $blk = $(this), b = $blk.data('block');
		var changed = (c.curated[b] || '') !== (c.blocks[b] || '');
		var $seg = $blk.find('.block-head .seg');
		if (changed && !$seg.find('button[data-m="diff"]').length) {
			$seg.append('<button data-m="diff" class="' + (blockMode[b] === 'diff' ? 'on' : '') + '" title="Compare the model’s draft with your curated text (Alt+D)">Diff</button>');
		}
		if (blockMode[b] === 'diff') {
			$seg.find('button').removeClass('on');
			$seg.find('button[data-m="diff"]').addClass('on');
			var d = T3ED.diffLines(c.blocks[b] || '', c.curated[b] || '');
			var diffHTML = '<div class="diff-view">' + d.lines.map(function(l) {
				var pfx = l.op === 'add' ? '+ ' : l.op === 'del' ? '− ' : '  ';
				return '<div class="dl ' + l.op + '">' + esc(pfx + l.text) + '</div>';
			}).join('') + '</div>';
			$blk.children('.preview, textarea.code, .t3x-wrap, .cx-host').replaceWith(diffHTML);
		}
	});

	// 2. Pinned Conventions & Standards strip right above the WORK block
	var br = P.briefs && P.briefs[s];
	var conv = br && br.conventions ? (typeof br.conventions === 'string' ? br.conventions : JSON.stringify(br.conventions)) : '';
	var traps = br && Array.isArray(br.traps) && br.traps.length ? br.traps : [];
	if ((conv || traps.length || P.standards) && !$('#main .conv-bar').length) {
		var cbody = '<div class="conv-body">'
			+ (conv ? '<div><b>Phase conventions:</b><p>' + esc(conv) + '</p></div>' : '')
			+ (traps.length ? '<div><b>Watch for:</b><ul>' + traps.map(function(t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' : '')
			+ (P.standards ? '<div class="u-full"><b>Project standards:</b> ' + md(P.standards) + '</div>' : '')
			+ '</div>';
		$('#main .block[data-block="WORK"]').before('<details class="conv-bar"><summary>Pinned conventions &amp; standards for ' + esc(info(s).label) + '</summary>' + cbody + '</details>');
	}

	// 3. Needs Review status banner & button in curate actions
	var $acts = $('#approve').closest('.actions');
	if ($acts.length && !$('#toggleReview').length) {
		$('<button id="toggleReview" title="Flag this phase for a second pair of eyes before final approval">' + (ph.needsReview ? '⚑ Clear review flag' : '⚑ Flag for review') + '</button>').insertBefore('#approve');
	}
	if (ph.needsReview && !$('#main .rev-bar').length) {
		$('#checks').before('<div class="rev-bar"><span><b>⚑ Flagged for review:</b> ' + esc(ph.needsReview) + '</span></div>');
	}

	// 4. Facsimile zone attributes on line chips for click-to-pan in OpenSeadragon
	var fz = T3ED.facsimileZones(P);
	if (fz.zones.length) {
		$('#main .tei .ln, #main .t3x-chip[data-tag="lb"]').each(function() {
			var n = ($(this).text() || '').replace(/[^\d]/g, '');
			if (n && (fz.byId['zone-line-' + n] || fz.byLine[n])) $(this).attr('data-zone', n).attr('title', 'Line ' + n + ' — click to focus on page image');
		});
	}
	// 5. The edition preview (preview-pane.js)
	if (typeof pvMount === 'function') { pvPhaseChanged(); pvMount(); }
}


// a long message (a list of every allowed element) shows its head, the rest on request
function msgHTML(m) {
	m = String(m || '');
	var cut = m.search(/ The schema allows only: /);
	if (cut < 0 && m.length > 420) cut = m.lastIndexOf(' ', 360);
	return cut < 0 ? esc(m) : esc(m.slice(0, cut)) + ' <details class="more"><summary class="hint">' + (/^ The schema allows only/.test(m.slice(cut)) ? 'show the allowed elements' : 'more') + '</summary>' + esc(m.slice(cut)) + '</details>';
}
// a check's one-click fix: a regular expression replaced in WORK (events-approve.js)
function reqWhy(id) {
	var r = P.requests.filter(function(x) { return x.id === id; })[0];
	return r && r.why ? ' <span class="hint">Why: ' + esc(r.why) + '</span>' : '';
}
function fixHTML(f) {
	return f ? ' <button class="quickfix" data-re="' + esc(f.re) + '" data-to="' + esc(f.to) + '">' + esc(f.label) + '</button>' : '';
}
function gotoHTML(at) {
	return at && at.length ? '<span class="goto">' + at.map(function(a) { return '<a href="#" data-find="' + esc(a.find) + '" title="Show in the source">' + esc(a.label) + '</a>'; }).join('') + '</span>' : '';
}
function checksHTML(cs) {
	if (!cs || !cs.length) return '<ul class="checks"><li class="ok">No automatic checks apply here.' + (view === 'plan' ? ' The plan is checked later: Schema checks that the elements it names are allowed, and each phase’s draft is checked against its brief when that phase runs.' : '') + '</li></ul>';
	function li(x) {
		var ax = x.level !== 'ok' && T3ED.checkAxis(x.code), axl = ax && T3ED.AXES.filter(function(a) { return a[0] === ax; })[0][1];
		return '<li class="' + x.level + '"' + (ax ? ' data-axis="' + ax + '"' : '') + '>' + (axl ? '<span class="type" title="Kind of safeguard (Strutz 2026)">' + esc(axl) + '</span> ' : '') + esc(x.msg)
			+ gotoHTML(x.at)
			+ '</li>';
	}
	// three groups, so what blocks approval is not lost among what passed
	var groups = [['error', 'Blocks approval'], ['warn', 'Needs your decision'], ['ok', 'Passed']];
	// a ticked warning is deferred, not open: the heading counts both
	var cyc = T3ED.STAGES.indexOf(view) >= 0 && P.phases[view] ? lastCycle(view) : null, acks = (cyc && cyc.acks) || {};
	// in Curate the approval sheet lists what blocks and what needs a decision, once; here only a count and what passed
	if (cyc && cyc.curated && !cyc.manualStep) {
		var ne = cs.filter(function(x) { return x.level === 'error'; }).length, nw = cs.filter(function(x) { return x.level === 'warn'; }).length;
		groups = groups.filter(function(g) { return g[0] === 'ok'; });
		var lead = ne || nw ? '<p class="hint checks-lead">' + [ne ? ne + ' to fix' : '', nw ? nw + ' to decide' : ''].filter(Boolean).join(', ') + ': listed under <a href="#approvalSheet" class="toSheet">Before you approve</a>, below.</p>' : '';
		return lead + groups.map(function(g) { var xs = cs.filter(function(x) { return x.level === 'ok'; }); return xs.length ? '<details class="checks-ok"><summary class="hint">' + g[1] + ' (' + xs.length + ')</summary><ul class="checks">' + xs.map(li).join('') + '</ul></details>' : ''; }).join('');
	}
	return groups.map(function(g) {
		var xs = cs.filter(function(x) { return x.level === g[0]; });
		if (!xs.length) return '';
		if (g[0] === 'warn') {
			var def = xs.filter(function(x) { return acks[T3ED.ackKey(x.code, x.msg)]; }).length;
			return '<h4 class="checks-head">' + g[1] + ' (' + (xs.length - def) + ' open' + (def ? ', ' + def + ' deferred' : '') + ')</h4><ul class="checks">' + xs.map(li).join('') + '</ul>';
		}
		var list = '<ul class="checks">' + xs.map(li).join('') + '</ul>';
		return g[0] === 'ok' ? '<details class="checks-ok"><summary class="hint">' + g[1] + ' (' + xs.length + ')</summary>' + list + '</details>'
			: '<h4 class="checks-head">' + g[1] + ' (' + xs.length + ')</h4>' + list;
	}).join('');
}
// what WORK holds, in a line, for the folded summary
function workSummary(s, w) {
	w = String(w || '');
	if (!w) return '';
	var n = function(re) { return (w.match(re) || []).length; }, bits = [];
	if (s === 'odd') {
		bits.push(n(/<moduleRef\b/g) + ' modules');
		if (n(/<elementSpec\b/g)) bits.push(n(/<elementSpec\b/g) + ' element specs');
		if (n(/<rendition\b/g)) bits.push(n(/<rendition\b/g) + ' renditions');
	} else {
		if (n(/<pb\b/g)) bits.push(n(/<pb\b/g) + ' pages');
		var lbs = n(/<lb\b/g);
		if (lbs) {
			var lines = w.split(/<lb\b[^>]*\/?>/).slice(1);
			var gapOnly = lines.filter(function(l) {
				var t = l.replace(/<gap\b[^>]*\/?>|<[^>]+>/g, '').replace(/\s+/g, '');
				return !t && /<gap\b/.test(l);
			}).length;
			var pctText = Math.round(((lbs - gapOnly) / lbs) * 100);
			bits.push(lbs + ' lines' + (gapOnly ? ' (' + pctText + '% text, ' + gapOnly + ' gap-only)' : ''));
		}
		if (n(/<app\b/g)) bits.push(n(/<app\b/g) + ' entries');
		if (n(/<note\b/g)) bits.push(n(/<note\b/g) + ' notes');
	}
	bits.push(Math.round(w.length / 100) / 10 + 'k characters');
	return 'the draft: ' + bits.join(', ') + '; the checks run on it';
}
function firstLine(m) { m = String(m || ''); return m.length > 90 ? m.slice(0, 87) + '...' : m; }
function xmlErrNote(c, b) {
	var x = (c.checks || []).filter(function(k) { return k.code === 'xml' && k.level === 'error'; })[0];
	return b === 'WORK' && x ? ' (' + esc(x.msg.replace(/^WORK is not well-formed XML:\s*/, '')) + ')' : '';
}

function reqHTML(r) {
	return '<div class="req"><div class="top"><b>' + esc(r.id) + '</b><span class="hint">' + esc(r.kind || '') + ' · asked at ' + esc(r.stage) + '</span>'
		+ '<span class="st ' + esc(r.status) + '">' + esc(r.status) + (r.material ? ' → ' + esc(r.material) : '') + '</span></div>'
		+ '<div>' + esc(r.need) + '</div>' + (r.why ? '<div class="why">Why: ' + esc(r.why) + '</div>' : '')
		+ (r.form ? '<div class="why">Form: ' + esc(r.form) + '</div>' : '')
		+ (r.fallback ? '<div class="why">Would accept: ' + esc(r.fallback) + '</div>' : '')
		+ (r.reply ? '<div class="why">Your reply: ' + esc(r.reply) + '</div>' : '')
		+ (r.status === 'open' ? '<div class="why">Closes when: you supply ' + esc(r.form || 'a material (file, pasted text, or a link or URL)') + ' for it, or decline it.</div><div class="acts">' + '<button data-fulfil="' + esc(r.id) + '" aria-label="Supply ' + esc(r.id) + '">Supply ' + esc(r.id) + '…</button><button data-decline="' + esc(r.id) + '" aria-label="Decline ' + esc(r.id) + '" title="The claim it supports stays flagged as unverified">Decline ' + esc(r.id) + '…</button>' + '</div>' : '')
		+ (r.status === 'declined' ? '<div class="acts"><button data-reopen="' + esc(r.id) + '" aria-label="Reopen ' + esc(r.id) + '" title="Make it open again, so you can supply it">Reopen ' + esc(r.id) + '</button></div>' : '')
		+ '</div>';
}

// what the editor said they want, beside the draft, so the draft can be checked against it
function projectAim() {
	var d = P.item.description || P.item.notes;
	return d ? '<p class="hint aim"><b>Your project, for every phase:</b> ' + esc(d.slice(0, 400)) + '</p>' : '';
}

// what this draft changed since the previous cycle of the phase
function cycleChanges(s, c) {
	var cs = P.phases[s].cycles, i = cs.indexOf(c), prev = null;
	for (var j = i - 1; j >= 0; j--) if (cs[j].curated) { prev = cs[j]; break; }
	if (!prev) return '';
	var d = T3ED.blockChanges(prev.curated, c.curated);
	if (!d.length) return '<p class="hint changes">This draft is the same as cycle ' + (j + 1) + ' in every block.</p>';
	return '<details class="changes"><summary class="hint">Changed since cycle ' + (j + 1) + ': ' + esc(d.map(function(x) { return x.block + ' (' + x.summary + ')'; }).join('; ')) + '</summary>'
		+ d.map(function(x) { return x.lines.length ? '<p class="hint"><b>' + esc(x.block) + '</b></p><ul>' + x.lines.slice(0, 30).map(function(l) { return '<li class="' + (l[0] === '+' ? 'ok' : 'warn') + '">' + esc(l) + '</li>'; }).join('') + '</ul>' : ''; }).join('') + '</details>';
}

function phaseSpend(s) {
	var p = T3ED.spend(P).byPhase[s];
	return 'drafts' + (p.calls ? ': ' + kTok(p.tokens) + ' tokens' + (p.cost ? ', ' + money(p.cost) : '') : '');
}

// Before a draft: the prompt's rough size and, from this project's own
// history, a rough price.
function estimateNote(prompt) {
	var e = T3ED.estimate(prompt), sp = T3ED.spend(P);
	var rate = sp.priced ? sp.cost / sp.priced : 0;
	return 'This prompt is roughly ' + kTok(e.tokens) + ' tokens' + (e.images ? ' (' + e.images + ' image' + (e.images > 1 ? 's' : '') + ')' : '')
		+ (rate ? ', about ' + money(e.tokens * rate) + ' to send at this project’s rate so far, before the reply' : '') + '.'
		+ inputsNote(view);
}
// which materials and approved phases the next prompt carries, so the curator can check before drafting
function inputsNote(s) {
	if (!P || !s) return '';
	var inp = T3ED.inputsFor(P, s);
	var mats = inp.materials.map(function(x) { var m = P.materials.filter(function(y) { return y.id === x.id; })[0]; return x.id + (m && m.label ? ' (' + m.label + ')' : ''); });
	var left = P.materials.filter(function(m) { return !inp.materials.some(function(x) { return x.id === m.id; }); }).map(function(m) { return m.id; });
	return ' It includes ' + (mats.length ? mats.join(', ') : 'no materials')
		+ (inp.stages.length ? ' and the approved ' + inp.stages.map(function(x) { return info(x).label; }).join(', ') : '') + '.'
		+ (left.length ? ' Not included: ' + left.join(', ') + ' (name them in this phase’s brief Inputs to include them).' : '');
}

function updatePromptPreview() {
	var g = $('#guidance').val();
	try {
		var opts = { guidance: g };
		var c = lastCycle(view);
		if (c && c.redrafted) opts.previous = previousFor(c);
		var pg = byPage(view);
		if (pg) opts.page = pg[0];
		var pr = T3ED.buildPrompt(P, view, SKILL, opts);
		$('#promptPreview').text(T3ED.promptToText(pr));
		$('#estimate').text(estimateNote(pr) + (pg ? ' That is for page 1; each of the ' + pg.length + ' pages is a reply like it.' : ''));
	} catch (e) { $('#promptPreview').text(e.message); }
}

function previousFor(c) {
	return { response: c.response, feedback: c.feedback, checks: (c.checks || []).filter(function(x) { return x.level === 'error' || x.level === 'warn'; }), curated: c.curated, curatedChanged: T3ED.curatedChanged(c), at: c.drafted || c.started || '' };
}

// word alignment: a word of the text and the translation's rendering of it light up together
function alignHighlight(el) {
	$('.al-hi').removeClass('al-hi');
	if (!el) return;
	var ids = el.getAttribute('data-id') ? [el.getAttribute('data-id')] : (el.getAttribute('data-corresp') || '').split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).filter(Boolean);
	$(el).addClass('al-hi');
	ids.forEach(function(id) {
		$('[data-id]').filter(function() { return this.getAttribute('data-id') === id; }).addClass('al-hi');
		$('[data-corresp]').filter(function() { return (' ' + this.getAttribute('data-corresp') + ' ').indexOf(' #' + id + ' ') >= 0; }).addClass('al-hi');
	});
}
$(document).on('mouseenter', '.preview .al', function() { alignHighlight(this); });
$(document).on('click', '.preview .al', function() { alignHighlight(this); });

/*
	Linking by clicking (Translate): pick words of the text above and words or
	segs of the translation below, then Link (Enter) or Unlink (Delete). The
	picks stay until one of those, Esc or Clear; the buttons are live only
	when the picks make sense (T3ALIGN.canLink / canUnlink).
*/
var alPicks = { src: {}, tr: {} };
function linkBarHTML() {
	return '<div class="t3x-side-head">Link the translation <label class="hint"><input type="checkbox" id="alEdit"' + (alEditOn ? ' checked' : '') + '> Edit links</label>'
		+ ' <button id="alLink" disabled title="Link the picked words (Enter)">Link</button> <button id="alUnlink" disabled title="Remove the picked words’ links (Delete)">Unlink</button> <button id="alClear" title="Clear the picks (Esc)">Clear</button>'
		+ ' <span id="alInfo" class="hint"></span></div><div class="preview t3x-tr" id="alTr">' + alTrHTML() + '</div>';
}
var alEditOn = false;
function alWork() { return lastCycle(view).curated.WORK || ''; }
function alTrHTML() {
	var xml = alWork(), us = T3ALIGN.units(xml), out = '', prev = 0;
	us.forEach(function(u) {
		if (/<(ab|p|l|head)\b/.test(xml.slice(prev, u.at)) && out) out += '<br>';
		out += (u.kind === 'seg' ? '<span class="al t3x-u seg" data-corresp="' + esc(u.ids.map(function(i) { return '#' + i; }).join(' ')) + '"' : '<span class="t3x-u"')
			+ ' data-at="' + u.at + '">' + esc(u.text) + '</span> ';
		prev = u.end;
	});
	return out || '<p class="hint">No translation yet.</p>';
}
function alState() {
	var ids = Object.keys(alPicks.src), ats = Object.keys(alPicks.tr).map(Number), xml = alWork();
	var canL = T3ALIGN.canLink(xml, ids, ats), canU = T3ALIGN.canUnlink(xml, ids, ats);
	$('#alLink').prop('disabled', !alEditOn || !canL);
	$('#alUnlink').prop('disabled', !alEditOn || !canU);
	$('#alInfo').text(alEditOn ? ids.length + ' word(s) of the text, ' + ats.length + ' of the translation picked' : '');
	$('.t3x-src [data-id]').each(function() { $(this).toggleClass('al-pick', !!alPicks.src[this.getAttribute('data-id')]); });
	$('#alTr .t3x-u').each(function() { $(this).toggleClass('al-pick', !!alPicks.tr[this.getAttribute('data-at')]); });
	return { ids: ids, ats: ats, xml: xml, canL: canL, canU: canU };
}
function alApply(fn) {
	var st = alState(), c = lastCycle(view);
	c.curated.WORK = fn(st.xml, st.ids, st.ats);
	alPicks = { src: {}, tr: {} };
	c.checks = T3ED.check(P, view, c.curated);
	save();
	if (t3xEditor && $('#alTr').length) {
		try {
			t3xEditor.set(c.curated.WORK);
		} catch (e) {
			render();
			return;
		}
		$('#alTr').html(alTrHTML());
		$('#checks').html(checksHTML(c.checks));
		$('.al-hi').removeClass('al-hi');
		var $head = $('.block[data-block="WORK"] .block-head');
		var isEdited = c.curated.WORK !== c.blocks.WORK;
		if (isEdited && !$head.find('.edited').length) $head.children('h3').after('<span class="edited">edited by you</span>');
		else if (!isEdited) $head.find('.edited').remove();
		enhanceCurate();
		alState();
		autoValidate(view);
		return;
	}
	render();
}
$(document).on('change', '#alEdit', function() { alEditOn = this.checked; alPicks = { src: {}, tr: {} }; $('.al-hi').removeClass('al-hi'); alState(); });
$(document).on('click', '.t3x-src [data-id]', function(e) {
	if (!alEditOn) return;
	e.stopImmediatePropagation();
	var id = this.getAttribute('data-id');
	if (alPicks.src[id]) delete alPicks.src[id]; else alPicks.src[id] = true;
	alState();
});
$(document).on('click', '#alTr .t3x-u', function(e) {
	if (!alEditOn) return;
	e.stopImmediatePropagation();
	var at = this.getAttribute('data-at');
	if (alPicks.tr[at]) delete alPicks.tr[at]; else alPicks.tr[at] = true;
	alState();
});
$(document).on('click', '#alLink', function() { if (alState().canL) alApply(T3ALIGN.link); });
$(document).on('click', '#alUnlink', function() { if (alState().canU) alApply(T3ALIGN.unlink); });
$(document).on('click', '#alClear', function() { alPicks = { src: {}, tr: {} }; alState(); });
$(document).on('keydown', function(e) {
	if (!alEditOn || !$('#alTr').length || $(e.target).is('input, textarea, select, [contenteditable]')) return;
	if (e.key === 'Enter' && alState().canL) { e.preventDefault(); alApply(T3ALIGN.link); }
	else if ((e.key === 'Delete' || e.key === 'Backspace') && alState().canU) { e.preventDefault(); alApply(T3ALIGN.unlink); }
	else if (e.key === 'Escape') { alPicks = { src: {}, tr: {} }; alState(); }
});
