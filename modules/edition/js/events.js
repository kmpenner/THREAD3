/* Guided Edition: rendering, routing, review and keyboard shortcuts, and the workspace layout. Plain global script; load order matters (see index.html). The handlers for each screen are in events-draft.js, events-approve.js, events-side.js and events-start.js. */
function uiPref(key) {
	try { return localStorage.getItem(key); } catch (e) { return null; }
}
function setUiPref(key, val) {
	try {
		if (val == null) localStorage.removeItem(key);
		else localStorage.setItem(key, val);
	} catch (e) {}
}
function syncEdChrome() {
	var $ed = $('.ed');
	if (!P) { $ed.removeClass('no-rail no-side'); return; }
	var noRail = uiPref('t3-ui-rail') === '0';
	var noSide = uiPref('t3-ui-side') === '0';
	$ed.toggleClass('no-rail', noRail).toggleClass('no-side', noSide);
	$('#toggleRail').toggleClass('on', !noRail).attr('aria-pressed', String(!noRail));
	$('#toggleSide').toggleClass('on', !noSide).attr('aria-pressed', String(!noSide));
	$('#toggleFocus').toggleClass('on', noRail && noSide).attr('aria-pressed', String(noRail && noSide));
	var adv = !document.body.classList.contains('simple');
	$('#toggleSimple').toggleClass('on', adv).attr('aria-pressed', String(adv));
}

/* ===== render + routing ===== */
function render() {
	if (P && (!view || !P.phases[view])) view = P.current || 'assemble';
	renderRail(); renderMain(); renderSide();
	syncEdChrome();
	ensureBaseline();
	ensureTools();
}

function openProject(p) {
	P = p ? T3ED.upgrade(p) : p;
	try { sessionStorage.setItem(CUR, p ? p.id : ''); } catch (e) {}
	try { localStorage.setItem(CUR, p ? p.id : ''); } catch (e) {}
	view = p ? (location.hash.slice(1) in p.phases ? location.hash.slice(1) : p.current || 'assemble') : null;
	render();
}

$(window).on('hashchange', function() {
	var h = location.hash.slice(1);
	if (P && P.phases[h]) { if (typeof Autopilot !== 'undefined' && Autopilot.detach) Autopilot.detach(h); view = h; blockMode = {}; render(); window.scrollTo(0, 0); }
});

$(document).on('click', '#toggleReview', function() {
	var ph = P.phases[view];
	if (ph.needsReview) {
		T3ED.markNeedsReview(P, view, '');
		save(); render();
		T3.toast('Review flag cleared.');
	} else {
		T3.prompt('Note for reviewer (why this phase needs a second look):', {
			title: 'Flag for review',
			defaultValue: 'Check uncertain readings against the facsimile',
			okLabel: 'Flag'
		}).then(function(note) {
			if (note === null) return;
			T3ED.markNeedsReview(P, view, note || 'Needs review');
			save(); render();
			T3.toast(info(view).label + ' flagged for review.');
		});
	}
});
function panOSDToLine(n) {
	if (!n || !osd || !osd.viewport) return;
	var fz = T3ED.facsimileZones(P);
	panOSDToZone(fz.byId['zone-line-' + n] || fz.byLine[n]);
}
// a facsimile zone by its xml:id: a line, or one word's own box inside it
function panOSDToZoneId(id) {
	if (!id || !osd || !osd.viewport) return;
	panOSDToZone(T3ED.facsimileZones(P).byId[String(id).replace(/^#/, '')]);
}
function panOSDToZone(z) {
	if (!z || !osd || !osd.viewport) return;
	var fz = T3ED.facsimileZones(P);
	var rx = z.ulx / fz.width, ry = z.uly / fz.height, rw = Math.max(0.05, (z.lrx - z.ulx) / fz.width), rh = Math.max(0.02, (z.lry - z.uly) / fz.height);
	// OpenSeadragon viewport coordinates use width=1.0 and aspect-scaled height
	var item = osd.world && osd.world.getItemAt(0);
	var aspect = item && item.getContentSize ? (item.getContentSize().y / item.getContentSize().x) : (fz.height / fz.width);
	var rect = new OpenSeadragon.Rect( Math.max(0, rx - 0.04), Math.max(0, ry * aspect - 0.02), Math.min(1, rw + 0.08), Math.min(aspect, (rh + 0.04) * aspect) );
	osd.viewport.fitBounds(rect);
}
$(document).on('click', '[data-wordzone]', function() {
	panOSDToZoneId($(this).attr('data-wordzone'));
});
$(document).on('click', '.tei .ln[data-zone], .t3x-chip[data-tag="lb"]', function() {
	var n = ($(this).attr('data-zone') || $(this).text() || '').replace(/[^\d]/g, '');
	panOSDToLine(n);
});
// Source-cursor -> facsimile sync (pdf-tei-editor style)
$(document).on('click keyup', '.block[data-block="WORK"] textarea.code', function() {
	if (!osd || !osd.viewport) return;
	var before = this.value.slice(0, this.selectionStart || 0);
	var lbs = before.match(/<lb\b[^>]*\bn="(\d+)"/g);
	if (!lbs || !lbs.length) return;
	var m = /n="(\d+)"/.exec(lbs[lbs.length - 1]);
	if (m) panOSDToLine(m[1]);
});
function showShortcutsModal() {
	var body = '<table class="t3-shortcuts">'
		+ '<tr><td><kbd>Alt</kbd>+<kbd>F</kbd></td><td>Toggle Focus mode (hide/show phase list and side panel)</td></tr>'
		+ '<tr><td><kbd>?</kbd></td><td>Open this keyboard shortcuts guide</td></tr>'
		+ '<tr><td><kbd>[</kbd> / <kbd>]</kbd></td><td>Previous / next phase</td></tr>'
		+ '<tr><td><kbd>Alt</kbd>+<kbd>N</kbd> / <kbd>Alt</kbd>+<kbd>P</kbd></td><td>Jump to next / previous check finding</td></tr>'
		+ '<tr><td><kbd>Alt</kbd>+<kbd>D</kbd></td><td>Toggle Diff view (while curating)</td></tr>'
		+ '<tr><td><kbd>Alt</kbd>+<kbd>E</kbd></td><td>Toggle Source editor (while curating)</td></tr>'
		+ '<tr><td><kbd>Enter</kbd> / <kbd>Delete</kbd> / <kbd>Esc</kbd></td><td>Link / unlink / clear word alignment picks (Translate, when Edit links is on)</td></tr>'
		+ '<tr><td><kbd>Ctrl</kbd>+<kbd>Space</kbd></td><td>Schema-aware TEI tag autocomplete (in Source editor)</td></tr>'
		+ '</table>'
		+ '<div class="actions" style="margin-top:.8rem">'
		+ '<a class="t3-btn" href="../../docs/MANUAL.md" target="_blank" rel="noopener">Open User Manual</a>'
		+ '<button type="button" id="copyDiag" title="Copy safe diagnostic JSON (no API keys) for bug reports">Copy diagnostic report</button>'
		+ '</div>';
	T3.modal('Help & keyboard shortcuts', body);
}
$(document).on('click', '#copyDiag', function() {
	var s = typeof T3LLM !== 'undefined' ? T3LLM.settings() : {};
	var report = {
		at: new Date().toISOString(),
		url: location.href,
		userAgent: navigator.userAgent,
		projects: (projects || []).length,
		openProject: P ? { id: P.id, title: P.item && P.item.title, current: P.current, view: view, materials: (P.materials || []).length } : null,
		model: { endpoint: s.endpoint || '', model: s.model || '', hasKey: !!s.key }
	};
	navigator.clipboard.writeText(JSON.stringify(report, null, 2)).then(function() { T3.toast('Diagnostic report copied (no API keys included).'); });
});

// Schema-aware TEI tag autocomplete in Source editor (Varians-style)
var EMPTY_TEI = { lb: 1, pb: 1, cb: 1, gb: 1, gap: 1, milestone: 1, ptr: 1, space: 1, anchor: 1 };
function allowedTagsForAC() {
	var odd = P && T3ED.approvedWork(P, 'odd');
	if (odd) {
		var r = T3ED.oddRules(odd);
		if (r && r.allowed && r.allowed.length) return r.allowed.slice().sort();
	}
	return Object.keys(T3ED.MODULE_OF || {}).sort();
}
function hideAC() { $('#teiAC').remove(); }
$(document).on('keydown', 'textarea.code', function(e) {
	if (e.key === 'Escape') { hideAC(); return; }
	if (e.ctrlKey && e.code === 'Space') {
		e.preventDefault();
		showAC(this);
	}
});
$(document).on('input', 'textarea.code', function() {
	var pos = this.selectionStart || 0, before = this.value.slice(Math.max(0, pos - 24), pos);
	if (/<([A-Za-z][A-Za-z0-9:_-]*)$/.test(before)) showAC(this);
	else hideAC();
});
function showAC(ta) {
	var pos = ta.selectionStart || 0, before = ta.value.slice(Math.max(0, pos - 24), pos);
	var m = /<([A-Za-z0-9:_-]*)$/.exec(before);
	var prefix = m ? m[1].toLowerCase() : '';
	var tags = allowedTagsForAC().filter(function(t) { return !prefix || t.toLowerCase().indexOf(prefix) === 0; }).slice(0, 12);
	hideAC();
	if (!tags.length) return;
	var $pop = $('<div id="teiAC" class="panel" style="position:relative;padding:.35rem .5rem;margin:.25rem 0;display:flex;flex-wrap:wrap;gap:.3rem;align-items:center"></div>');
	$pop.append('<span class="hint" style="font-size:.75rem">TEI tags:</span>');
	tags.forEach(function(tag) {
		$('<button type="button" style="font-family:var(--t3-mono);font-size:.78rem;padding:.15rem .4rem"></button>').text('<' + tag + (EMPTY_TEI[tag] ? '/>' : '>')).on('mousedown', function(ev) {
			ev.preventDefault();
			var p = ta.selectionStart || 0, b = ta.value.slice(0, p), a = ta.value.slice(p);
			var cut = m ? b.slice(0, b.length - m[0].length) : b;
			var ins = EMPTY_TEI[tag] ? '<' + tag + '/>' : '<' + tag + '></' + tag + '>';
			ta.value = cut + ins + a;
			var cur = cut.length + (EMPTY_TEI[tag] ? ins.length : tag.length + 2);
			ta.setSelectionRange(cur, cur);
			$(ta).trigger('input');
			hideAC();
		}).appendTo($pop);
	});
	$(ta).after($pop);
}
var checkJumpIdx = -1;
$(document).on('keydown', function(e) {
	if (!P) return;
	var inField = $(e.target).is('input, textarea, select, [contenteditable]');
	if (e.altKey && (e.key === 'f' || e.key === 'F')) {
		e.preventDefault();
		$('#toggleFocus').trigger('click');
		return;
	}
	if (!inField && !e.altKey && !e.ctrlKey && !e.metaKey && e.key === '?' && !$('dialog[open]').length) {
		e.preventDefault();
		showShortcutsModal();
		return;
	}
	if (e.altKey && (e.key === 'n' || e.key === 'N' || e.key === 'p' || e.key === 'P')) {
		var $links = $('#checks .goto a');
		if (!$links.length) return;
		e.preventDefault();
		checkJumpIdx = (checkJumpIdx + (e.key.toLowerCase() === 'n' ? 1 : $links.length - 1)) % $links.length;
		$links.eq(checkJumpIdx).trigger('click');
		return;
	}
	if (e.altKey && (e.key === 'd' || e.key === 'D') && mode(view) === 'curate') {
		e.preventDefault();
		blockMode.WORK = blockMode.WORK === 'diff' ? 'read' : 'diff';
		renderMain();
		return;
	}
	if (e.altKey && (e.key === 'e' || e.key === 'E') && mode(view) === 'curate') {
		e.preventDefault();
		blockMode.WORK = blockMode.WORK === 'edit' ? 'read' : 'edit';
		renderMain();
		return;
	}
	if (!inField && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === '[' || e.key === ']')) {
		var idx = T3ED.STAGES.indexOf(view);
		var nextIdx = idx + (e.key === ']' ? 1 : -1);
		if (nextIdx >= 0 && nextIdx < T3ED.STAGES.length) {
			e.preventDefault();
			location.hash = T3ED.STAGES[nextIdx];
		}
	}
});

/* ===== the cycle bar: return to an earlier step ===== */
$(document).on('click keydown', '.cycle .step.go', function(e) {
	if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
	var go = $(this).data('go'), m = mode(view), c = lastCycle(view);
	if (go === 'guide') {
		if (m === 'drafting') { if (busy[view]) busy[view].abort(); return; }
		if (m === 'manual') P.phases[view].cycles.pop();
		else if (m === 'curate') { c.feedback = $('#feedback').val() || c.feedback; c.redrafted = true; c.wentBack = true; }
	} else if (go === 'curate' && c) { c.redrafted = false; c.wentBack = false; }
	save(); render();
});

/* ===== workspace layout toggles, split resizer & dropzone ===== */
$(document).on('click', '#toggleRail', function() {
	setUiPref('t3-ui-rail', uiPref('t3-ui-rail') === '0' ? '1' : '0');
	syncEdChrome();
});
$(document).on('click', '#toggleSide', function() {
	setUiPref('t3-ui-side', uiPref('t3-ui-side') === '0' ? '1' : '0');
	syncEdChrome();
});
$(document).on('click', '#toggleFocus', function() {
	var focus = uiPref('t3-ui-rail') === '0' && uiPref('t3-ui-side') === '0';
	setUiPref('t3-ui-rail', focus ? '1' : '0');
	setUiPref('t3-ui-side', focus ? '1' : '0');
	syncEdChrome();
});
$(document).on('click', '#showShortcuts', showShortcutsModal);

$(document).on('mousedown', '.t3x-resizer', function(e) {
	e.preventDefault();
	var $res = $(this), $wrap = $res.closest('.t3x-wrap.split.has-resizer');
	if (!$wrap.length) return;
	var wrap = $wrap[0], pct = null;
	$res.addClass('drag');
	function onMove(ev) {
		var rect = wrap.getBoundingClientRect();
		if (!rect.width) return;
		pct = Math.max(25, Math.min(75, ((ev.clientX - rect.left) / rect.width) * 100));
		wrap.style.setProperty('--t3x-split', pct.toFixed(1) + '%');
	}
	function onUp() {
		$res.removeClass('drag');
		$(document).off('mousemove', onMove).off('mouseup', onUp);
		if (pct != null) setUiPref('t3-ui-split', pct.toFixed(1) + '%');
	}
	$(document).on('mousemove', onMove).on('mouseup', onUp);
});
$(document).on('dblclick', '.t3x-resizer', function() {
	var wrap = $(this).closest('.t3x-wrap.split.has-resizer')[0];
	if (wrap) wrap.style.removeProperty('--t3x-split');
	setUiPref('t3-ui-split', null);
});

$(document).on('click', '#teiDropZone', function() { $('#impTEIFile').click(); });
$(document).on('keydown', '#teiDropZone', function(e) {
	if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#impTEIFile').click(); }
});
$(document).on('dragenter dragover', '#teiDropZone', function(e) {
	e.preventDefault();
	$(this).addClass('over');
});
$(document).on('dragleave drop', '#teiDropZone', function(e) {
	e.preventDefault();
	$(this).removeClass('over');
});
$(document).on('drop', '#teiDropZone', function(e) {
	var dt = e.originalEvent && e.originalEvent.dataTransfer;
	var f = dt && dt.files && dt.files[0];
	if (f) handleTEIFile(f);
});

// phones: the phase list folds behind one button; choosing a phase folds it again
$(document).on('click', '#railToggle', function() {
	var open = !$('#rail').hasClass('open');
	$('#rail').toggleClass('open', open); $(this).attr('aria-expanded', String(open));
});
$(document).on('click', '#rail .phases a', function() { $('#rail').removeClass('open'); });

// Student mode: on unless the editor has chosen Advanced
(function() {
	var adv = false;
	try { adv = localStorage.getItem('t3-advanced') === '1'; } catch (e) {}
	document.body.classList.toggle('simple', !adv);
})();
$(document).on('click', '#toggleSimple', function() {
	var simple = document.body.classList.toggle('simple');
	try { localStorage.setItem('t3-advanced', simple ? '0' : '1'); } catch (e) {}
	syncEdChrome();
	T3.toast(simple ? 'Simple view: technical controls hidden.' : 'Advanced view: all controls shown.');
});
