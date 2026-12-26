/* Guided Edition: the draft step: editing the blocks, guidance, drafting, copy-paste replies, redraft. Plain global script, loaded after events.js (see index.html). */
var checkTimer = null;
$(document).on('input', '.block textarea.code', function() {
	var b = $(this).closest('.block').data('block'), c = lastCycle(view);
	c.curated[b] = this.value;
	clearTimeout(checkTimer);
	var ta = this;
	checkTimer = setTimeout(function() {
		c.checks = T3ED.check(P, view, c.curated);
		$('#checks').html(checksHTML(c.checks));
		refreshSheet(view);
		UnknownWords.draw();
		$(ta).toggleClass('bad', c.checks.some(function(x) { return x.level === 'error' && x.code === 'xml'; }));
		save();
	}, 350);
});
$(document).on('click', '.block-head .seg button', function() {
	blockMode[$(this).closest('.block').data('block')] = $(this).data('m');
	renderMain();
});
$(document).on('input', '#guidance', function() { P.phases[view].draftGuidance = this.value; updatePromptPreview(); });
$(document).on('change', '#byPage', function() { P.phases[view].byPage = this.checked; save(); updatePromptPreview(); });
$(document).on('input', '#feedback', function() { lastCycle(view).feedback = this.value; save(); });

$(document).on('click', '#draftFresh', function() {
	if (busy[view]) { T3.toast('A draft of this phase is already running. Wait for it, or press Stop.'); return; }
	if (typeof T3LLM !== 'undefined' && T3LLM.ready && !T3LLM.ready()) { T3.toast('No model is set up: add a key on the start screen, or use copy-paste mode.'); return; }
	$(this).prop('disabled', true).text('Starting…');
	draft(view, $('#guidance').val(), null);
});
$(document).on('click', '#retryHigherLimit', function() {
	var lim = +$(this).data('limit') || 64000;
	var meta = P.phases[view] && P.phases[view].lastErrorMeta;
	P.phases[view].lastErrorMeta = null;
	T3LLM.save({ maxTokens: lim });
	$(this).prop('disabled', true).text('Retrying with ' + Math.round(lim / 1000) + 'k limit…');
	draft(view, meta ? meta.guidance : ($('#guidance').val() || ''), meta ? meta.previous : null, meta ? meta.onlyPages : null);
});
$(document).on('click', '#redraftFlagged', function() {
	var c = lastCycle(view), fb = $('#feedback').val() || '';
	var pages = String($(this).data('pages') || '').split(',').map(Number).filter(function(n) { return !isNaN(n); });
	if (!pages.length) return;
	c.feedback = fb; c.redrafted = true;
	$(this).prop('disabled', true).text('Redrafting ' + pages.length + ' page(s)…');
	draft(view, fb, previousFor(c), pages);
});
$(document).on('click', '#draft', function() {
	if (busy[view]) { T3.toast('A draft of this phase is already running. Wait for it, or press Stop.'); return; }
	if (typeof T3LLM !== 'undefined' && T3LLM.ready && !T3LLM.ready()) { T3.toast('No model is set up: add a key on the start screen, or use copy-paste mode.'); return; }
	$(this).prop('disabled', true).text('Starting draft…');
	var c = lastCycle(view);
	draft(view, $('#guidance').val(), c && c.redrafted ? previousFor(c) : null);
});
$(document).on('click', '#draftAlign', function() {
	ensureBaseline().then(function(b) {
		if (!b) { T3.toast('Nothing to align: approve a transcription first.'); return; }
		var c = T3ED.startCycle(P, 'collate', $('#guidance').val());
		P.phases.collate.draftGuidance = '';
		T3ED.receiveDraft(P, 'collate', c, T3BASE.response(b), { model: 'THREAD3 aligner (deterministic)', ms: 0 });
		save(); render();
		T3.toast('Aligned — over to you.');
	});
});
$(document).on('click', '#draftSelf', function() {
	var who = ''; try { who = localStorage.getItem('thread3-collab-by') || ''; } catch (e) {}
	var c = lastCycle(view);
	if (c && !c.redrafted && !c.response) P.phases[view].cycles.pop();   // an empty cycle left by a cancelled draft
	T3ED.selfDraft(P, view, { by: who || 'the editor' });
	save(); render();
	T3.toast('Over to you: type the work, then approve.');
});
$(document).on('click', '#draftManual', function() {
	var c = lastCycle(view);
	draftManual(view, $('#guidance').val(), c && c.redrafted ? previousFor(c) : null);
});
$(document).on('click', '#copyPrompt', function() {
	var t = lastCycle(view).prompt || ''; navigator.clipboard.writeText(t).then(function() { T3.toast('Prompt copied: ' + promptSize(t) + '.'); }, function() { T3.toast('Could not copy. Select the prompt and press Ctrl+C.'); });
});
$(document).on('click', '.copyPagePrompt', function() {
	navigator.clipboard.writeText(lastCycle(view).manualPages[+$(this).data('i')].prompt).then(function() { T3.toast('Prompt copied.'); });
});
// fill a reply box from the clipboard; where the browser refuses, the box is
// focused so Ctrl+V (⌘V) goes straight into it
$(document).on('click', '.pasteReply', function() {
	var box = $($(this).data('target'));
	function byHand() { box.focus(); T3.toast('Press Ctrl+V (⌘V on a Mac) to paste the reply.'); }
	if (!navigator.clipboard || !navigator.clipboard.readText) return byHand();
	navigator.clipboard.readText().then(function(t) {
		if (!t.trim()) return T3.toast('The clipboard is empty. Copy the reply in the chat first.');
		box.val(t).trigger('input'); T3.toast('Reply pasted.');
	}, byHand);
});
$(document).on('click', '#usePasted', function() {
	var c = lastCycle(view), t;
	if (c.manualPages) {
		var texts = $('.pastedPage').map(function() { return this.value; }).get();
		var bad = texts.map(function(x, i) { return /===\s*[A-Z]/.test(x) ? 0 : i + 1; }).filter(Boolean);
		if (bad.length) { T3.toast('No === BLOCK === headers in the reply for page ' + bad.join(', ') + '.'); return; }
		t = T3ED.mergePageReplies(texts, byPage(view));
		c.pages = texts.length;
	}
	else t = $('#pasted').val();
	if (!/===\s*[A-Z]/.test(t)) { T3.toast('That reply has no === BLOCK === headers.'); return; }
	if (c.manualStep === 'blind') {
		var dopts = { guidance: c.manualGuidance, previous: c.manualPrevious || null }, plan = T3ED.planDraft(P, view, dopts), replies = {};
		var blinds = plan.jobs.filter(function(j) { return j.kind === 'blind'; });
		blinds.forEach(function(j, i) { replies[j.key] = c.manualPages ? texts[i] : t; });
		c.independent = '=== WORK ===\n' + T3ED.mergeWork(blinds.map(function(j) { return T3ED.parseBlocks(replies[j.key]).WORK || replies[j.key]; }));
		var drafts = plan.jobs.filter(function(j) { return j.kind === 'draft'; });
		c.manualPages = drafts.map(function(j) {
			return { label: j.page ? j.page.id + '/' + j.page.file : 'all pages', prompt: T3ED.promptToText(T3ED.draftPrompt(P, view, SKILL, j, dopts, replies)) };
		});
		if (!plan.pages) { c.prompt = c.manualPages[0].prompt; delete c.manualPages; }
		else c.prompt = drafts.map(function(j) { return T3ED.jobPromptText(plan, j, T3ED.draftPrompt(P, view, SKILL, j, dopts, replies)); }).join('\n\n');
		c.manualStep = 'adjudicate';
		save(); render();
		return;
	}
	T3ED.receiveDraft(P, view, c, t, { model: 'pasted by hand' });
	save(); render();
});
$(document).on('click', '#cancelManual', function() {
	P.phases[view].cycles.pop();
	save(); render();
});
$(document).on('click', '#cancelDraft', function() { if (busy[view]) busy[view].abort(); });
$(document).on('click', '#redraftFresh', function() {
	var c = lastCycle(view), fb = $('#feedback').val() || '';
	c.feedback = fb; c.redrafted = true;
	$(this).prop('disabled', true).text('Starting…');
	if (T3LLM.ready() && !c.manual) draft(view, fb, null);
	else draftManual(view, fb, null);
});
$(document).on('click', '#redraft', function() {
	var c = lastCycle(view);
	c.feedback = $('#feedback').val();
	var hasErrors = (c.checks || []).some(function(k) { return k.level === 'error'; });
	if (!c.feedback.trim() && !T3ED.curatedChanged(c) && !hasErrors) { $('details.fold[data-fold$=":guidance"]').prop('open', true); $('#feedback').focus(); T3.toast('Say what the model should change, or edit the draft, first.'); return; }
	c.redrafted = true;
	$(this).prop('disabled', true).text('Starting the redraft…');
	// a redraft goes the way the draft came: a pasted cycle gets a new prompt and paste box, not a paid call
	if (T3LLM.ready() && !c.manual) draft(view, '', previousFor(c));
	else draftManual(view, '', previousFor(c));
});
