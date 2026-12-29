/* Guided Edition: TEI validation, ink lines, correction rates and review panels. Plain global script; load order matters (see index.html). Split from checks.js (Phase B); baseline/tools in baseline.js, collate exports in collate-ui.js. */
function validatePhase(s) {
	var w = curWork(s), proj = P, job;
	if (!w || NO_TEI.indexOf(s) >= 0) return Promise.resolve(null);
	var doc;
	if (s === 'assemble') { try { doc = T3ED.addGlyphs(T3ED.splice(w, P), P); } catch (e) { doc = w; } }
	else doc = T3ED.phaseTEI(P, s, w);
	var baseKey = s === 'assemble' ? T3TOOLS.docKey(doc) : T3TOOLS.docKey(w) + T3ED.PHASE_TEI_VERSION, key = baseKey;
	var old = s === 'assemble' ? P.validation : (P.validations || {})[s];
	// the edition's own schema (tei_all narrowed to the approved ODD) for phases after Odd; its key joins the cache key
	var signs = s === 'assemble' ? '' : T3ED.glyphKey(P);   // a phase's key is its own text, without the signs the TEI adds
	if (teiRng) { key = baseKey + T3TOOLS.schemaFor(teiRng, P, s).key + signs; if (old && old.key === key) return Promise.resolve(old); }
	if (validating[s] && validating[s].project === proj.id && validating[s].key.indexOf(baseKey) === 0) return validating[s].p;
	var finished = function() { if (validating[s] === job) delete validating[s]; };
	var p = (xmllint ? Promise.resolve(xmllint) : import('../../../js/lib/xmllint/index-browser.mjs').then(function(m) { return (xmllint = m); }))
	.then(function() { return teiRng || fetch('../../data/schema/tei_all.rng').then(function(r) { return r.text(); }).then(function(t) { return (teiRng = t); }); })
	.then(function() {
		var schema = T3TOOLS.schemaFor(teiRng, proj, s);
		key = baseKey + schema.key + signs;
		if (old && old.key === key) return old;
		return T3TOOLS.validateWith(xmllint.validateXML, schema, doc, proj);
	})
	.then(function(v) {
		finished();
		if (v === old) return v;
		v.at = new Date().toISOString(); v.key = key;
		// line numbers refer to the wrapper TEI document; each is traced back to the draft's own line by its text
		if (s !== 'assemble') T3TOOLS.workLines(v.errors, doc, w);
		// the editor may have opened another project meanwhile: this result is not about that one
		if (!P || P.id !== proj.id) return v;
		if (s === 'assemble') P.validation = v; else (P.validations = P.validations || {})[s] = v;
		save();
		if (view === s) { refreshChecks(s); $('#toolsNote').html(T3TOOLS.note(P, s, curWork(s))); }
		return v;
	}, function(e) { finished(); throw e; });
	job = validating[s] = { key: key, project: proj.id, p: p };
	return p;
}
/*
	Count the lines of writing on each page image from the ink alone
	(thread3-lines.js), once per image. The count goes to the model as
	evidence and is checked against its line count.
*/
var inkRunning = false;
function ensureInkLines() {
	if (!P || inkRunning || !window.T3LINES) return;
	var proj = P;
	proj.inkLines = proj.inkLines || {};
	var todo = [];
	proj.materials.forEach(function(m) { (m.images || []).forEach(function(im) {
		var k = m.id + '/' + im.name;
		var had = proj.inkLines[k];
		// a count made by an older rule is made again, unless the editor has set it aside
		if (im.url && (!had || (had.rule !== T3LINES.RULE && !had.rejected))) todo.push({ k: k, m: m, im: im });
	}); });
	if (!todo.length) return;
	inkRunning = true;
	(function next() {
		var t = todo.shift();
		if (!t) {
			inkRunning = false;
			if (!P || P.id !== proj.id) return;
			if (P !== proj) P.inkLines = Object.assign({}, proj.inkLines, P.inkLines);   // the same project, loaded again since
			save();
			recheck();
			if (view && view === P.current) {
				var c = lastCycle(view);
				if (c && c.curated && c.curated.WORK && $('#checks').length) $('#checks').html(checksHTML(c.checks));
			}
			if (view && mode(view) === 'guide' && typeof updatePromptPreview === 'function') updatePromptPreview();
			if (sideTab === 'materials' && !matForm && typeof renderSide === 'function') renderSide();
			return;
		}
		T3LINES.measure(t.im.url).then(function(r) {
			proj.inkLines[t.k] = { page: T3ED.inkPage(t.m, t.im), rule: T3LINES.RULE, lines: r.lines, spacing: Math.round(r.spacing / r.scale), confidence: r.confidence, at: new Date().toISOString() };
		}).catch(function(e) {
			proj.inkLines[t.k] = { page: T3ED.inkPage(t.m, t.im), rule: T3LINES.RULE, lines: 0, error: e.message, at: new Date().toISOString() };
		}).then(next);
	})();
}
// rerun the checks of the open phase on its curated work; a finished edition has no open phase
function recheck() {
	var s = P.current, c = s && P.phases[s] ? lastCycle(s) : null;
	if (c && c.curated && c.curated.WORK) c.checks = T3ED.check(P, s, c.curated);
}
$(document).on('click', '[data-inkreject]', function() {
	var e = P.inkLines[$(this).data('inkreject')];
	e.rejected = !e.rejected; recheck(); save(); render();
});
function inkBadge(m, im) {
	var e = P.inkLines && P.inkLines[m.id + '/' + im.name];
	if (!e) return '';
	if (e.error) return '<div class="hint">Lines from the ink: could not read the image.</div>';
	return '<div class="hint" title="Counted from the dark rows in the image by an automatic rule, not from the transcription. A low count usually means the rule merged lines.">' + esc(e.page) + ': ' + (e.rejected ? '<s>' + e.lines + '</s> (set aside)' : '<b>' + e.lines + '</b>')
		+ ' <button class="x" style="width:auto;padding:0 .4rem" data-inkreject="' + esc(m.id + '/' + im.name) + '" title="The rule has misread this page: do not give its count to the model or check against it">'
		+ (e.rejected ? 'Use this count again' : 'Ignore this count') + '</button></div>';
}
// run in the background whenever the work on screen has changed
var autoValTimer = null;
function autoValidate(s) {
	// Skip automatic background RELAX NG validation on keystroke; xmllint-wasm runs on demand or at Approve.
	return;
}
$(document).on('click', '#validateTEI', function() {
	var s = $(this).data('stage') || 'assemble';
	if (!curWork(s)) { T3.toast(s === 'assemble' ? 'Nothing assembled yet.' : 'No WORK to validate yet.'); return; }
	$('#validateMsg').text(' Validating… (some seconds)');
	validatePhase(s).then(function(v) {
		$('#validateMsg').text(v.valid ? ' Valid.' : ' ' + v.errors.length + ' error(s); see the checks.');
	}).catch(function(e) { $('#validateMsg').text(' Could not validate: ' + e.message); });
});

function pct(r) { return (Math.round(r * 1000) / 10) + '%'; }
// how much the editor corrected the model, recorded when the phase was approved
function changePanel(c) {
	if (!c || !c.change || c.self) return '';
	var pg = c.change.pages ? Object.keys(c.change.pages) : [];
	return '<div class="panel"><h2>Corrections <span class="who h">' + pct(c.change.all) + ' changed by hand</span></h2>'
		+ '<p class="u-m0 hint">The share of words and tags you typed into the model’s last draft: hand edits only. Changes the model made on your guidance in a redraft are not counted; the cycles above show those'
		+ (c.model ? ' (' + esc(c.model) + ')' : '') + '.</p>'
		+ (pg.length > 1 ? '<p class="hint">' + pg.map(function(p) { return esc(p) + ': ' + pct(c.change.pages[p]); }).join(' · ') + '</p>' : '') + '</div>';
}
// a page-by-page draft: corrections so far, the pages checked, and what they say about the rest
function samplePanel(s, c) {
	if (T3ED.PAGE_STAGES.indexOf(s) < 0 || !c.curated.WORK || c.blocks.WORK == null) return '';
	var rates = T3ED.changeByPage(c.blocks.WORK, c.curated.WORK), pgs = Object.keys(rates);
	if (pgs.length < 2) return '';
	c.checkedPages = c.checkedPages || {};
	var adv = T3ED.sampleAdvice(rates, c.checkedPages);
	return '<div class="block"><div class="block-head"><h3>Pages</h3></div>'
		+ '<p class="u-m0 hint">Tick a page once you have checked it closely against the image. The share of the draft you changed is shown for each.</p>'
		+ '<div class="u-wraprow">' + pgs.map(function(p) {
			return '<label class="u-nowrap"><input type="checkbox" data-checkpage="' + esc(p) + '"' + (c.checkedPages[p] ? ' checked' : '') + '> ' + esc(p) + ' <span class="hint">' + pct(rates[p]) + '</span></label>';
		}).join('') + '</div>'
		+ (adv ? '<p class="' + (adv.level === 'close' ? 'err' : 'hint') + '" style="margin:0">' + esc(adv.msg) + '</p>' : '') + '</div>';
}
$(document).on('change', '[data-checkpage]', function() {
	var c = lastCycle(view); c.checkedPages = c.checkedPages || {};
	c.checkedPages[$(this).attr('data-checkpage')] = this.checked;
	save(); render();
});

/*
	Reread's doubtful words: what the OCR/HTR read least surely, worst first.
	Clicking one pans the page image to the word's own zone (the import keeps
	one per word), so the reading can be settled against the ink rather than
	against the model's confidence alone.
*/
function lowConfPanel(s, c) {
	if (T3ED.PAGE_STAGES.indexOf(s) < 0 || !c || !c.curated) return '';
	var all = T3ED.lowConfidence(c.curated.WORK || '');
	if (!all.length) return '';
	var low = T3ED.LOW_CONF || 0.7, show = all.slice(0, 30), rest = all.slice(30);
	var chip = function(w) {
		var pctd = w.degree != null ? Math.round(w.degree * 100) + '%' : 'low';
		return '<button class="wordchip" data-wordzone="' + esc(w.zone || '') + '"' + (w.zone ? '' : ' disabled')
			+ ' title="Line ' + esc(w.line || '?') + ', read at ' + pctd + (w.zone ? ' — click to see the word on the page image' : '') + '">'
			+ esc(w.word) + ' <span class="hint">' + pctd + ' · line ' + esc(w.line || '?') + '</span></button>';
	};
	return '<div class="block" id="lowconf"><div class="block-head"><h3>Doubtful words <span class="hint">(' + all.length + ')</span></h3><span class="sp"></span>'
		+ '<span class="hint">read below ' + Math.round(low * 100) + '% confidence by the OCR/HTR; worst first</span></div>'
		+ '<p class="u-m0 hint">Settle each against the image before approving. The text marks them too; clicking one here pans the page to the word.</p>'
		+ '<div class="u-wraprow">' + show.map(chip).join('') + '</div>'
		+ (rest.length ? '<details><summary class="hint">the other ' + rest.length + '</summary><div class="u-wraprow">' + rest.map(chip).join('') + '</div></details>' : '') + '</div>';
}
