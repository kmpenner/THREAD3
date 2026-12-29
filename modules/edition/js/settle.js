/*
	Settle readings (Reread): one card for each doubtful place, with a window on
	the page image at that place, the readings proposed, a box for another, and
	"Can't tell". Whose reading is whose is not said until the editor has
	chosen. The places come from T3ED.settlePlaces (js/edition/settle.js).
	To find a line on the image the editor marks four points once a page.
*/
var Settle = (function() {
	var last = [], focusNext = false, looking = {}, marking = null;   // marking: { page, line, key, points }
	function cyc() { return view === 'reread' ? lastCycle(view) : null; }
	function blind(c) { var t = String(c.independent || ''); return t ? T3ED.parseBlocks(t).WORK || t : ''; }
	function find(c) { return T3ED.settlePlaces(P, c.curated.WORK || '', T3ED.approvedWork(P, 'transcribe') || '', blind(c)); }
	function where(p) { return (p.page ? 'p. ' + p.page + ', ' : '') + 'l. ' + p.line; }
	function lang() { return (/\sxml:lang="([\w-]+)"/.exec(cyc().curated.WORK || '') || [])[1] || ''; }
	function urlOf(key) {
		var url = '';
		(P.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (m.id + '/' + im.name === key) url = im.url; }); });
		return url;
	}
	// how far the line falls by the place, in shares of the height for one of the width
	function fall(spot) {
		var m = spot.mid, i = 1;
		if (!m) return 0;
		while (i < m.length - 1 && m[i][0] < spot.x) i++;
		var a = m[Math.max(0, i - 2)], b = m[Math.min(m.length - 1, i + 1)];
		return (b[1] - a[1]) / ((b[0] - a[0]) || 1);
	}
	// a window on the page, a line about 60 pixels high; the place is worked out, so it is approximate
	function windowHTML(spot, cls) {
		return '<div class="st-win ' + cls + '" data-x="' + spot.x + '" data-y="' + spot.y + '" data-pitch="' + spot.pitch + '" data-fall="' + fall(spot) + '" tabindex="0" role="group" aria-label="The page image at this place; scroll to see more"><div class="st-in"><img src="' + esc(urlOf(spot.key)) + '" alt=""/>'
			+ '<i class="st-mark" style="left:' + (100 * (spot.x - spot.w / 2)).toFixed(2) + '%;width:' + (100 * spot.w).toFixed(2) + '%;top:' + (100 * (spot.y - spot.pitch / 2)).toFixed(2) + '%;height:' + (100 * spot.pitch).toFixed(2) + '%"></i></div></div>';
	}
	// the place enlarged, then the clear words most like it and clear examples of the letters in question
	function examplesHTML(p, spot) {
		if (!spot) return '';
		var work = cyc().curated.WORK, find = function(x) { x.spot = T3ED.settleSpot(P, work, x.page, x.line, x.at); return x; }, seen = function(x) { return x.spot; };
		var words = T3ED.settleAlike(work, p, 3).map(find).filter(seen), ex = T3ED.settleExamples(work, T3ED.settleDiffer(p), p).map(find).filter(seen);
		return '<details class="st-ex"><summary class="hint">Enlarge and compare</summary>' + windowHTML(spot, 'st-near')
			+ (words.length ? '<p class="u-m0 hint">Words like it on other lines, as they are read now:</p><div class="st-exs st-words">' + words.map(function(x) {
				return '<div><p class="u-m0 hint"><bdi class="st-letter">' + esc(x.word) + '</bdi> ' + esc(where(x)) + '</p>' + windowHTML(x.spot, 'st-near') + '</div>';
			}).join('') + '</div>' : '')
			+ (ex.length ? '<p class="u-m0 hint">The letters in question on other lines:</p><div class="st-exs">' + ex.map(function(x) {
				return '<div><p class="u-m0 hint"><bdi class="st-letter">' + esc(x.letter) + '</bdi> in “<bdi>' + esc(x.word) + '</bdi>”, ' + esc(where(x)) + '</p>' + windowHTML(x.spot, 'st-small') + '</div>';
			}).join('') + '</div>' : '') + '</details>';
	}
	// what the model read when the editor asked it to look closer
	var SURE = { yes: 'It is sure.', fairly: 'It is fairly sure.', no: 'It is not sure.' };
	function lookHTML(p) {
		var k = (P.looks || {})[p.key];
		if (looking[p.key]) return '<p class="u-m0 hint st-look" role="status">Looking closer…</p>';
		if (!k) return '';
		return '<p class="u-m0 st-look" role="status"><b>Closer look:</b> <bdi>' + esc(k.reading) + '</bdi>. ' + esc(k.why) + ' <span class="hint">' + (SURE[k.sure] || '') + ' It can be wrong: check the strokes yourself.</span></p>';
	}
	function cardHTML(p, i) {
		var spot = T3ED.settleSpot(P, cyc().curated.WORK, p.page, p.line, p.at), l = lang();
		return '<li class="st-card" data-st="' + i + '"><div><strong>' + esc(where(p)) + '</strong> <span class="hint">' + (p.readings.length > 1 ? 'the readings differ' : 'marked unclear') + (p.readings.length > 1 && p.unclear ? '; marked unclear' : '') + '</span></div>'
			+ (spot ? windowHTML(spot, 'st-big') : '')
			+ '<div class="st-pick">' + p.readings.map(function(r, k) { return '<button type="button" data-st-pick="' + k + '"><bdi' + (l ? ' lang="' + esc(l) + '"' : '') + '>' + esc(r.text) + '</bdi></button>'; }).join('')
			+ '<span class="st-own"><input type="text" dir="auto" aria-label="Another reading for ' + esc(where(p)) + '" placeholder="Another reading" title="Put lost letters you are sure of in square brackets: corpu[s]"/><button type="button" data-st-own>Use it</button></span>'
			+ '<button type="button" data-st-unsure title="Leave the text as it is, marked unclear">Can’t tell</button>'
			+ (spot && !aiOff() ? '<button type="button" data-st-look' + (looking[p.key] ? ' disabled' : '') + ' title="Send enlarged crops of this place, and of words like it, to the model, and ask what it reads and why. One call.">Ask for a closer look</button>' : '') + '</div>'
			+ lookHTML(p) + examplesHTML(p, spot) + '</li>';
	}
	function doneHTML(k) {
		var d = P.settled[k];
		return '<li><strong>' + esc(where(d)) + '</strong> <bdi>' + esc(d.choice) + '</bdi> <span class="hint">' + (d.unsure ? 'marked unclear' : 'your reading') + ' · '
			+ d.readings.map(function(r) { return '<bdi>' + esc(r.text) + '</bdi>: ' + esc(r.from.join(', ')); }).join(' · ') + '</span> <button type="button" class="link" data-st-undo="' + esc(k) + '">Undo</button></li>';
	}
	var STEPS = ['the start of the first line', 'the end of the first line', 'the start of the last line', 'the end of the last line'];
	function images() { var out = []; (P.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (im.url) out.push(m.id + '/' + im.name); }); }); return out; }
	function markHTML(bare, set) {
		var ims = images();
		if (!ims.length) return '<p class="u-m0">This project has no page image, so the places are shown without one.</p>';
		if (marking) return '<div class="st-marking"><p class="u-m0" id="stStep"><b>Click ' + STEPS[marking.points.length] + '</b> of the text' + (marking.name ? ' on ' + esc(marking.name) : '') + ' (' + (marking.points.length + 1) + ' of 4). The start is where the writing begins: on the right in Hebrew, Syriac and Arabic.</p>'
			+ (ims.length > 1 ? '<label>Image <select id="stImg">' + ims.map(function(k) { return '<option' + (k === marking.key ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join('') + '</select></label> ' : '')
			+ '<button type="button" id="stMarkAgain">Start again</button> <button type="button" id="stMarkStop">Cancel</button>'
			+ '<div class="st-page" id="stPage"><img src="' + esc(urlOf(marking.key)) + '" alt="The page"/>' + marking.points.map(function(p, i) { return '<b style="left:' + 100 * p[0] + '%;top:' + 100 * p[1] + '%">' + (i + 1) + '</b>'; }).join('') + '</div></div>';
		var btn = function(o, again) { return Object.keys(o).map(function(k) { var p = o[k], c = String(p.line).split('.'), name = [p.page ? 'p. ' + p.page : '', c.length > 1 ? 'column ' + c[0] : ''].filter(Boolean).join(', '); return '<button type="button"' + (again ? ' class="link"' : '') + ' data-st-mark="' + esc(k) + '" data-page="' + esc(p.page || '') + '" data-line="' + esc(p.line) + '" data-name="' + esc(name) + '">' + (again ? 'Mark the lines again' : 'Mark the lines') + (name ? ' of ' + esc(name) : '') + '</button>'; }).join(' '); };
		return (Object.keys(bare).length ? '<p class="u-m0">To show the image at each place, THREAD3 needs to know where the lines are. It takes four clicks. ' + btn(bare) + '</p>' : '')
			+ (Object.keys(set).length ? '<p class="u-m0 hint">The frame on the image is approximate. If it is on the wrong line: ' + btn(set, true) + '</p>' : '');
	}
	function panelHTML(s, c) {
		if (s !== 'reread' || !c || !c.curated || !c.curated.WORK) return '';
		var r = find(c), done = Object.keys(P.settled || {}), bare = {}, set = {};
		r.places.forEach(function(p) { (T3ED.settleSpot(P, c.curated.WORK, p.page, p.line, p.at) ? set : bare)[T3ED.linePointsKey(p.page, p.line)] = p; });
		last = r.places;
		if (marking && marking.id !== P.id) marking = null;
		if (!r.places.length && !done.length) return '';
		return '<div class="block" id="settle"><div class="block-head"><h3>Settle readings <span class="hint">(' + r.places.length + ' open' + (done.length ? ', ' + done.length + ' settled' : '') + ')</span></h3></div>'
			+ '<p class="u-m0 hint">Places where the readings differ in their letters, or that are marked unclear. Choose what the image shows. Your choice goes into the text and is noted in DECISIONS as yours. Differences in points, punctuation and abbreviation marks are not listed. Put lost letters you are sure of in square brackets, as in corpu[s]. Two readings can agree and both be wrong, so this list does not replace reading the page.</p>'
			+ markHTML(bare, set)
			+ (r.skipped.length ? '<p class="u-m0 hint">Too unlike to compare: line' + (r.skipped.length > 1 ? 's ' : ' ') + esc(r.skipped.join(', ')) + '. Read ' + (r.skipped.length > 1 ? 'them' : 'it') + ' against the image yourself.</p>' : '')
			+ (r.places.length ? '<ol class="st-list">' + r.places.map(cardHTML).join('') + '</ol>' : '<p class="u-m0">Every listed place is settled.</p>')
			+ (done.length ? '<details class="fold" data-fold="settled"' + (unfolded.settled ? ' open' : '') + '><summary class="hint">Settled (' + done.length + ')</summary><ul class="st-done">' + done.map(doneHTML).join('') + '</ul></details>' : '') + '</div>';
	}
	// size each window's page to its line height, and scroll it to the place
	function centre(root) {
		$(root || '#settle').find('.st-win').each(function() {
			var el = this, img = el.querySelector('img'), go = function() {
				if (!img.naturalWidth || !el.clientWidth) return;
				var h = Math.min((el.classList.contains('st-small') ? 44 : el.classList.contains('st-near') ? 120 : 60) / +el.getAttribute('data-pitch'), 3 * img.naturalHeight);
				img.style.height = h + 'px'; img.style.width = h * img.naturalWidth / img.naturalHeight + 'px';
				// the page is turned about the place, so that a sloping line lies level under the frame
				var turn = -Math.atan(+el.getAttribute('data-fall') * img.naturalHeight / img.naturalWidth);
				if (turn) { img.style.transformOrigin = 100 * el.getAttribute('data-x') + '% ' + 100 * el.getAttribute('data-y') + '%'; img.style.transform = 'rotate(' + turn + 'rad)'; }
				el.scrollLeft = +el.getAttribute('data-x') * img.clientWidth - el.clientWidth / 2;
				el.scrollTop = +el.getAttribute('data-y') * h - el.clientHeight / 2;
			};
			if (img.complete) go(); else img.addEventListener('load', go, { once: true });
		});
		if (focusNext) {
			focusNext = false;
			var b = document.querySelector('#settle [data-st-pick]') || document.querySelector('#settle summary');
			if (b) { b.focus({ preventScroll: true }); (b.closest('.st-card') || b).scrollIntoView({ block: 'center' }); }
		}
	}
	// draw one card again, keeping what was typed and opened in it
	function redrawCard(key) {
		var c = cyc(), i = last.map(function(p) { return p.key; }).indexOf(key), el = document.querySelector('.st-card[data-st="' + i + '"]');
		if (!c || i < 0 || !el) return;
		last[i] = find(c).places.filter(function(p) { return p.key === key; })[0] || last[i];
		var typed = el.querySelector('.st-own input').value, was = el.querySelector('.st-ex'), open = was && was.open, neu = $(cardHTML(last[i], i))[0];
		el.replaceWith(neu);
		neu.querySelector('.st-own input').value = typed;
		if (open) neu.querySelector('.st-ex').open = true;
		centre(neu);
	}
	function look(el) {
		var c = cyc(), p = last[+$(el).closest('[data-st]').attr('data-st')], project = P;
		if (!c || !p || looking[p.key]) return;
		if (!T3LLM.ready()) { T3.toast('No model is set up: add a key on the start screen.'); return; }
		// asked again: it does not see what it said before
		p = Object.assign({}, p, { readings: p.readings.filter(function(r) { return r.from.join() !== 'closer look'; }) });
		var crops = T3ED.settleCrops(P, c.curated.WORK, p), files = {}, set = modelFor('reread');
		crops.forEach(function(x) { (files[x.key] = files[x.key] || []).push(x); });
		looking[p.key] = true; redrawCard(p.key);
		Promise.all(Object.keys(files).map(function(k) {
			return T3ENH.cut(urlOf(k), files[k].map(function(x) { return x.box; })).then(function(urls) { files[k].forEach(function(x, i) { x.url = urls[i]; }); });
		})).then(function() { return T3LLM.complete(T3ED.lookPrompt(project, p, crops), { settings: set }); }).then(function(r) {
			var k = T3ED.readLook(r.text);
			if (!k) throw new Error('The reply gave no reading. Ask again, or try another model.');
			k.model = r.model || ''; T3ED.setLook(project, p, k);
			if (P === project) save(); else return Store.put(project);
		}).catch(function(e) { T3.toast('No closer look: ' + T3ED.plainError(e), 7000); }).then(function() {
			delete looking[p.key];
			if (P === project) redrawCard(p.key);
		});
	}
	function after(c) { c.checks = T3ED.freshChecks(P, view, c); save(); focusNext = true; render(); centre(); }
	function choose(el, choice) {
		var c = cyc(), p = last[+$(el).closest('[data-st]').attr('data-st')];
		if (!c || !p) return;
		// the text may have been edited since the cards were drawn
		var now = find(c).places.filter(function(x) { return x.key === p.key; })[0];
		if (!now) { T3.toast('The text of that line has changed. The list is redrawn.'); render(); centre(); return; }
		var err = T3ED.settle(P, c.curated, now, choice);
		if (err) { T3.toast(err, 6000); return; }
		after(c);
	}
	$(document).on('click', '[data-st-pick]', function() { choose(this, last[+$(this).closest('[data-st]').attr('data-st')].readings[+this.getAttribute('data-st-pick')].text); });
	$(document).on('click', '[data-st-own]', function() { choose(this, $(this).prev('input').val()); });
	$(document).on('keydown', '.st-own input', function(e) { if (e.key === 'Enter') { e.preventDefault(); choose(this, this.value); } });
	$(document).on('click', '[data-st-look]', function() { look(this); });
	$(document).on('click', '[data-st-unsure]', function() { choose(this, null); });
	$(document).on('click', '[data-st-undo]', function() {
		var c = cyc(); if (!c) return;
		if (!T3ED.unsettle(P, c.curated, this.getAttribute('data-st-undo'))) T3.toast('That line has changed since, so its text is left as it is.', 5000);
		after(c);
	});
	function redraw() { render(); centre(); var e = document.getElementById(marking ? 'stStep' : 'settle'); if (e) e.scrollIntoView({ block: 'start' }); }
	$(document).on('click', '[data-st-mark]', function() {
		var page = this.getAttribute('data-page');
		marking = { id: P.id, at: this.getAttribute('data-st-mark'), name: this.getAttribute('data-name'), key: T3ED.imageOfPage(P, page) || images()[0], points: [] };
		redraw();
	});
	$(document).on('change', '#stImg', function() { marking.key = this.value; marking.points = []; redraw(); });
	$(document).on('click', '#stMarkAgain', function() { marking.points = []; redraw(); });
	$(document).on('click', '#stMarkStop', function() { marking = null; redraw(); });
	$(document).on('click', '#stPage', function(e) {
		if (!marking) return;
		var r = this.querySelector('img').getBoundingClientRect();
		marking.points.push([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
		var i = marking.points.length, p = marking.points[i - 1];
		if (i < 4) {
			$('<b/>').text(i).css({ left: 100 * p[0] + '%', top: 100 * p[1] + '%' }).appendTo(this);
			$('#stStep b').text('Click ' + STEPS[i]); $('#stStep').html($('#stStep').html().replace(/\(\d of 4\)/, '(' + (i + 1) + ' of 4)'));
			return;
		}
		P.linePoints = P.linePoints || {};
		P.linePoints[marking.at] = { key: marking.key, points: marking.points };
		marking = null; save(); redraw();
	});
	document.addEventListener('toggle', function(e) { if (e.target.matches && e.target.matches('.st-ex') && e.target.open) centre(e.target); }, true);
	// the page is redrawn from many places: centre the strips whenever a new panel appears
	new MutationObserver(function() { var el = document.getElementById('settle'); if (el && !el._centred) { el._centred = true; centre(); } }).observe(document.documentElement, { childList: true, subtree: true });
	return { panelHTML: panelHTML };
})();
