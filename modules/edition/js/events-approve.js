/* Guided Edition: approving, re-approving, skipping and reopening phases, and the one-click fixes the approval sheet offers. Plain global script, loaded after events.js (see index.html). */
$(document).on('click', '#approveWhy', function(e) {
	e.preventDefault();
	var k = $(this).data('first'), $t = k ? $('#approvalSheet li[data-ackkey="' + k + '"]') : $('#approvalSheet .approval-sheet');
	$t.closest('details').prop('open', true);
	if ($t.length) { $t[0].scrollIntoView({ block: 'center' }); $t.addClass('flash'); setTimeout(function() { $t.removeClass('flash'); }, 1500); }
});
$(document).on('change', '#approvalSheet input.ack', function() {
	var c = lastCycle(view), k = $(this).data('key');
	c.acks = c.acks || {};
	if (this.checked) c.acks[k] = new Date().toISOString(); else delete c.acks[k];
	save(); refreshSheet(view);
	if (c.checks) $('#checks').html(checksHTML(c.checks));
});
// tick every open decision in one go (each tick used to re-render the sheet, so a run of issues meant a hunt per box)
$(document).on('click', '#deferAll', function() {
	var c = lastCycle(view);
	if (!c) return;
	var sh = T3ED.approvalSheet(P, view, c.checks, c.acks), now = new Date().toISOString(), n = 0;
	c.acks = c.acks || {};
	sh.warnings.filter(function(w) { return !w.acked; }).forEach(function(w) { c.acks[w.key] = now; n++; });
	save(); refreshSheet(view);
	if (c.checks) $('#checks').html(checksHTML(c.checks));
	if (n) T3.toast('All ' + n + ' open issue(s) recorded as deferred with this phase.');
});
// apply a deterministic shape repair (core.js readBlock) the curator has seen
$(document).on('click', '#approvalSheet button.repair', function() {
	var s = view, c = lastCycle(s), b = $(this).data('block'), r = T3ED.readBlock(b, c.curated[b]);
	if (r.repaired == null) return;
	c.curated[b] = r.repaired;
	c.checks = T3ED.check(P, s, c.curated);
	save(); renderMain();
	T3.toast(b + ' repaired to the expected shape; it shows as edited by you.');
});
$(document).on('click', '#approve', function() {
	var s = view, proj = P, $b = $(this), label = $b.text();
	// the validator is the gatekeeper: an invalid phase is caught here, not at Assemble
	$b.prop('disabled', true).text('Checking…');
	validatePhase(s).catch(function() { return null; }).then(function(v) {
		if (P !== proj) return;   // another project is open now: this approval was not meant for it
		$b.text(label);
		refreshSheet(s);   // validation may have added a check
		var c = lastCycle(s), sh = T3ED.approvalSheet(P, s, c && c.checks, c && c.acks);
		if (!sh.ready) { T3.toast('Not approved: ' + $('#approveWhy').text() + ' (see “Before you approve”).', 4000); return; }
		approveNow(s);
	});
});
function approveNow(s) {
	try {
		var next = T3ED.approve(P, s);
		save();
		goNext(s, next, info(s).label + ' approved.');
	} catch (e) { T3.toast(e.message, 4000); }
}
// after an approval: the first phase still due, earlier ones included, since an out-of-date phase is not done
function goNext(s, next, said) {
	var i = T3ED.STAGES.indexOf(s), j = next ? T3ED.STAGES.indexOf(next) : -1;
	T3.toast(said + (!next ? ' The edition is complete.'
		: j > i ? ' On to ' + info(next).label + '.'
		: ' ' + info(next).label + (T3ED.isStale(P, next) ? ' is out of date: re-approve or reopen it first.' : ' still needs approval.')), 5000);
	var go = next || s;
	if (location.hash.slice(1) === go) { view = go; render(); } else location.hash = go;
}
$(document).on('click', '#editSection', function() {
	var v = window.prompt('The section this edition covers (for example: two leaves, pp. 1-2):', P.item.section || '');
	if (v == null || !v.trim() || v.trim() === P.item.section) return;
	P.item.section = v.trim(); save(); render();
	T3.toast('Section changed. Orient and later phases were drafted with the old wording; re-run Orient if it matters.');
});
// re-approve every out-of-date phase as it stands, earliest first; stop at the first refusal
$(document).on('click', '#reapproveAll', function() {
	var done = [], left = T3ED.progress(P).stale || [];
	for (var i = 0; i < left.length; i++) {
		try { T3ED.reapprove(P, left[i]); done.push(info(left[i]).label); }
		catch (e) { save(); render(); T3.toast((done.length ? 'Re-approved ' + done.join(', ') + '. ' : '') + info(left[i]).label + ' not re-approved: ' + e.message, 7000); location.hash = left[i]; return; }
	}
	save(); render(); T3.toast('Re-approved ' + (done.join(', ') || 'nothing') + ' as they stand.' + (T3ED.isUnreviewed(P) ? ' Machine-approved phases still need an editor to read them.' : ''), 5000);
});
$(document).on('click', '#reapprove', function() {
	var s = view, proj = P, $b = $(this), label = $b.text();
	// as with Approve, the validator runs first; the editor has this one phase open, so it counts as reviewed
	$b.prop('disabled', true).text('Checking…');
	validatePhase(s).catch(function() { return null; }).then(function() {
		if (P !== proj) return;
		$b.prop('disabled', false).text(label);
		try { var next = T3ED.reapprove(P, s, { reviewed: true }); save(); goNext(s, next, info(s).label + ' approved as it stands.'); }
		catch (e) { T3.toast(e.message, 5000); }
	});
});

$(document).on('click', '#skipPhase', function() {
	T3.prompt('Why skip ' + info(view).label + '? (recorded in the project)', {
		title: 'Skip phase',
		defaultValue: 'Not applicable to this witness',
		okLabel: 'Skip phase'
	}).then(function(why) {
		if (why === null) return;
		var both = oneWitnessCollate(view);
		T3ED.skip(P, view, why);
		if (both && P.phases.apparatus.status !== 'approved') T3ED.skip(P, 'apparatus', why + ' (one witness: no apparatus)');
		save(); location.hash = P.current || 'assemble'; render();
	});
});
// the same one-line fix every time, so do it in one click
$(document).on('click', '#fixOddModules', function() {
	var c = lastCycle(view), fixed = T3ED.fixOddModules(c.curated.WORK || '');
	if (fixed === c.curated.WORK) { T3.toast('Nothing THREAD3 can move by rule.'); return; }
	c.curated.WORK = fixed;
	c.checks = T3ED.check(P, view, c.curated);
	save(); render();
	T3.toast('Moved each element to its own module. Check the draft and approve.');
});
$(document).on('click', '.quickfix', function(e) {
	e.preventDefault();
	var c = lastCycle(view), w = c.curated.WORK || '', fixed = w.replace(new RegExp($(this).attr('data-re'), 'g'), $(this).attr('data-to'));
	if (fixed === w) { T3.toast('Nothing to change: the draft no longer has it.'); return; }
	c.curated.WORK = fixed;
	c.checks = T3ED.check(P, view, c.curated);
	save(); render(); autoValidate(view);
	T3.toast('Done: ' + $(this).text() + '. The checks ran again.');
});
$(document).on('click', '#declineAll', function() {
	var ids = String($(this).attr('data-reqs')).split(/\s+/);
	T3.prompt('Tell the model why (it sees your reply). Declines ' + ids.join(', ') + '.', {
		title: 'Decline ' + ids.length + ' requests', placeholder: 'e.g. These are the best images available; work from what you have.', okLabel: 'Decline all', defaultValue: declineReason
	}).then(function(why) {
		if (why == null) return;
		declineReason = why;
		ids.forEach(function(id) { declineRequest(id, why); });
		save(); render(); renderSide();
		T3.toast('Declined ' + ids.join(', ') + '. The model sees your reply in its next draft.');
	});
});
$(document).on('click', '#wrapBare', function() {
	var c = lastCycle(view);
	var fixed = T3ED.wrapBareText(c.curated.WORK || '');
	if (fixed === c.curated.WORK) { T3.toast('Nothing to wrap: move the text into the child element it belongs to.'); return; }
	c.curated.WORK = fixed;
	c.checks = T3ED.check(P, view, c.curated);
	save(); render();
	T3.toast('Wrapped the loose text in <p>. Check the draft and approve.');
});
// the Leiden sigla of a printed edition, turned into TEI in the draft (T3ED.leidenToTEI)
$(document).on('click', '#leidenToTei', function() {
	var c = lastCycle(view);
	var fixed = T3ED.leidenToTEI(c.curated.WORK || '');
	if (fixed === c.curated.WORK) { T3.toast('Nothing to convert: mark the passage by hand with <gap>, <supplied> or <unclear>.'); return; }
	c.curated.WORK = fixed;
	c.checks = T3ED.check(P, view, c.curated);
	save(); render();
	T3.toast('Converted the Leiden sigla to TEI. Check the draft and approve.');
});
$(document).on('click', '#lcExplain', function() {
	var c = lastCycle(view);
	T3.prompt('Why does the line count differ from Layout? This goes into NOTES, where later phases and the edition see it.', {
		title: 'Line count', placeholder: 'e.g. Layout missed the page number "2)" at the head of leaf 2; it is a line of its own.', okLabel: 'Add to NOTES'
	}).then(function(why) {
		if (!why || !why.trim()) return;
		c.curated.NOTES = (c.curated.NOTES ? c.curated.NOTES.replace(/\s+$/, '') + '\n' : '') + 'Line count: ' + why.trim();
		c.checks = T3ED.check(P, view, c.curated);
		save(); render();
		T3.toast('Added to NOTES. The line-count warning is settled.');
	});
});
$(document).on('click', '#lcRedraft', function() {
	var w = (lastCycle(view).checks || []).filter(function(x) { return x.code === 'line_count'; })[0];
	$('#feedback').closest('details').prop('open', true);
	$('#feedback').val((($('#feedback').val() || '') + '\n' + (w ? w.msg.split('. Lines')[0] : 'Line count differs from Layout')
		+ '. Layout is right: match its line count exactly, one <lb/> per line on the page, without merging or splitting lines.').trim()).focus();
	T3.toast('Guidance written. Press Redraft when ready.');
});
$(document).on('click', '#lcLayout', function() {
	location.hash = 'layout'; view = 'layout'; render(); $('#reopen').trigger('click');
});
$(document).on('click', '#reopenTranscribe', function() {
	location.hash = 'transcribe'; view = 'transcribe'; render(); $('#reopen').trigger('click');
});
$(document).on('click', '#reopenSchema', function() {
	view = 'odd'; render(); $('#reopen').trigger('click');
});
$(document).on('click', '#reopen', function() {
	var down = T3ED.downstream(P, view);
	T3.confirm('Reopen ' + info(view).label + '? '
		+ (down.length ? down.length + ' approved phase' + (down.length > 1 ? 's keep their' : ' keeps its') + ' work but will be marked out of date until you re-approve '
			+ (down.length > 1 ? 'each' : 'it') + ': ' + phaseList(down) + '.'
			+ ' Assemble draws on all of them, so it too must be approved again before you publish.'
			: 'No later phase has been approved yet, so nothing else is affected.')
		+ ' Your earlier draft is kept; you start again from Guide, and no draft runs until you ask for one.', {
		title: 'Reopen phase',
		okLabel: 'Reopen'
	}).then(function(ok) {
		if (!ok) return;
		T3ED.reopen(P, view);
		// start again from Guide; the old draft stays one click away and is labelled as from before the reopen
		var c = lastCycle(view);
		if (c && c.response) { c.redrafted = true; c.wentBack = true; c.beforeReopen = new Date().toISOString(); }
		// carry the last guidance/feedback into the reopened Guide so the editor does not have to retype it
		if (!P.phases[view].draftGuidance) {
			var cs = P.phases[view].cycles || [];
			for (var k = cs.length - 1; k >= 0; k--) {
				var g = (cs[k].feedback || cs[k].guidance || '').trim();
				if (g) { P.phases[view].draftGuidance = g; break; }
			}
		}
		save(); render();
	});
});
$(document).on('click', '#dlEdition', function() {
	var xml = T3ED.edition(P);
	var a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
	a.download = (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '.xml';
	a.click();
});
