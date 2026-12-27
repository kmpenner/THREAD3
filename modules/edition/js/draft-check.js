/*
	Check an imported draft line by line (Transcribe and Reread): the model is
	shown each line of the image, cut level, beside the recogniser's reading,
	and returns only the lines it would change. They become a new draft, with
	each changed line listed beside its image, to keep or put back.
	The logic is in js/edition/draft-check.js.
*/
var DraftCheck = (function() {
	var running = null, pics = {};   // running: { id, stage, done, of, ctl }; pics: crops already cut, by project, image and box
	function urlOf(key) {
		var url = '';
		(P.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (m.id + '/' + im.name === key) url = im.url; }); });
		return url;
	}
	function workOf(s) { var ph = P.phases[s], c = lastCycle(s); return (ph.status === 'approved' ? ph.approved && ph.approved.WORK : c && c.curated && c.curated.WORK) || ''; }
	function where(d) { return (d.page ? 'p. ' + esc(d.page) + ', ' : '') + 'l. ' + esc(d.line); }
	function picId(d) { return P.id + '|' + d.key + '|' + JSON.stringify(d.box); }
	function rowHTML(d, k, held) {
		var lang = (/\sxml:lang="([\w-]+)"/.exec(workOf(view)) || [])[1] || '', now = lineNow(d);
		return '<li class="st-card"><strong>' + where(d) + '</strong><div class="dc-pic"><img data-dc-pic="' + (held ? 'h' : 'c') + k + '" alt="Line ' + esc(d.line) + ' of the image"' + (pics[picId(d)] ? ' src="' + pics[picId(d)] + '"' : '') + '></div>'
			+ '<p class="u-m0"><span class="hint">Before:</span> <bdi lang="' + esc(lang) + '">' + marks(d.was, d.text, 'del') + '</bdi></p><p class="u-m0"><span class="hint">' + (held ? 'Proposed' : 'After') + ':</span> <bdi lang="' + esc(lang) + '">' + marks(d.text, d.was, 'ins') + '</bdi></p>'
			+ (held ? '<p class="u-m0 hint">Not changed: ' + esc(d.why) + '.</p>' : d.undone ? '<p class="u-m0 hint">Put back as it was.</p>' : now === d.after ? '<button type="button" data-dc-undo="' + k + '">Put the old reading back</button>' : '<p class="u-m0 hint">You have edited this line since.</p>') + '</li>';
	}
	function lineNow(d) {
		var w = workOf(view), l = T3ED.checkPages && d.after && w.indexOf(d.after) >= 0;
		return l ? d.after : '';
	}
	// the words of a that b lacks, marked
	function marks(a, b, tag) {
		var have = b.split(' ');
		return a.split(' ').map(function(w) { var i = have.indexOf(w); if (i >= 0) { have.splice(i, 1); return esc(w); } return '<' + tag + '>' + esc(w) + '</' + tag + '>'; }).join(' ');
	}
	function resultHTML(c) {
		var d = c && c.draftCheck;
		if (!d) return '';
		var left = d.changes.filter(function(x) { return !x.undone; }).length;
		return '<div class="block" id="draftCheckList"><div class="block-head"><h3>Changed lines <span class="hint">(' + left + ' of ' + d.lines + ' lines)</span></h3></div>'
			+ '<p class="u-m0 hint">' + esc((d.model || 'The model').split('/').pop()) + ' compared each line with the image and changed these. It can be wrong: compare each with the picture, and put back what the image does not bear out. Errors it missed are not listed.'
			+ (d.unplaced ? ' ' + d.unplaced + ' line' + (d.unplaced > 1 ? 's were' : ' was') + ' not checked, because their place on the image is not known.' : '') + '</p>'
			+ '<ol class="st-list">' + d.changes.map(function(x, k) { return rowHTML(x, k); }).join('') + '</ol>'
			+ (d.held.length ? '<p class="u-m0"><strong>Proposed, but not made (' + d.held.length + ')</strong></p><ol class="st-list">' + d.held.map(function(x, k) { return rowHTML(x, k, true); }).join('') + '</ol>' : '') + '</div>';
	}
	function panelHTML(s, c) {
		if (s !== 'transcribe' && s !== 'reread') return '';
		var out = c ? resultHTML(c) : '', work = workOf(s);
		if (aiOff() || !work || !/<lb\b/.test(work)) return out;
		var r = T3ED.checkPages(P, work), n = r.pages.reduce(function(t, p) { return t + p.lines.length; }, 0), me = running && running.id === P.id && running.stage === s;
		if (!n) return out;
		return out + '<div class="' + (c ? 'block' : 'panel') + '" id="draftCheck"><p class="u-m0"><strong>Check this text line by line</strong> <span class="hint">' + n + ' line' + (n > 1 ? 's' : '') + ', ' + r.pages.length + ' call' + (r.pages.length > 1 ? 's' : '') + '</span></p>'
			+ '<p class="hint u-m0">For a text imported from Kraken, eScriptorium or Transkribus. The model sees each line of the image beside its text and corrects only what was misread. The result is a new draft: you see every changed line beside its image before you approve it.'
			+ (r.unplaced.length ? ' ' + r.unplaced.length + ' line' + (r.unplaced.length > 1 ? 's have' : ' has') + ' no known place on the image and will not be checked.' : '') + '</p><div class="actions">'
			+ (me ? '<span role="status">Checking: ' + running.done + ' of ' + running.of + ' pages done</span> <button type="button" id="draftCheckStop">Stop</button>'
				: T3LLM.ready() ? '<button type="button" id="draftCheckGo">Check with ' + esc(modelName(s).split('/').pop()) + '</button>' : '<a href="#" data-tab="model">Connect a model to check it</a>') + '</div></div>';
	}
	function run() {
		if (running) { T3.toast('A line-by-line check is already running.'); return; }
		var project = P, s = view, work = workOf(s), pages = T3ED.checkPages(P, work).pages, set = modelFor(s), out = new Array(pages.length), next = 0, failed = null, total = { usage: null, model: '' }, t0 = Date.now();
		var ctl = new AbortController(), me = running = { id: P.id, stage: s, done: 0, of: pages.length, ctl: ctl };
		var srcs = pages.map(function(p) { return urlOf(p.key); });
		render();
		function one() {
			if (next >= pages.length || failed) return Promise.resolve();
			var i = next++, pg = pages[i];
			return T3ENH.sheets(srcs[i], pg.lines).then(function(urls) { return T3LLM.complete(T3ED.draftCheckPrompt(project, pg, urls), { settings: set, signal: ctl.signal }); }).then(function(r) {
				T3ED.readDraftCheck(r.text, pg.lines);
				out[i] = { page: pg.page, key: pg.key, text: r.text }; total.model = r.model || total.model; me.done++;
				if (r.usage) { total.usage = total.usage || {}; Object.keys(r.usage).forEach(function(k) { if (typeof r.usage[k] === 'number') total.usage[k] = (total.usage[k] || 0) + r.usage[k]; }); }
				if (P === project && view === s) render();
			}).catch(function(e) { failed = failed || e; }).then(one);
		}
		Promise.all([one(), one(), one(), one()]).then(function() {
			if (failed) throw failed;
			var now = project.phases[s], c = now.cycles[now.cycles.length - 1];
			if (((now.status === 'approved' ? now.approved && now.approved.WORK : c && c.curated && c.curated.WORK) || '') !== work) throw new Error('the text was changed while it was being checked, so nothing was done');
			var made = T3ED.recordDraftCheck(project, s, out, { model: total.model || set.model || T3LLM.settings().model, usage: total.usage, ms: Date.now() - t0 });
			T3.toast(made ? 'Checked: ' + made.draftCheck.changes.length + ' lines changed. Go through them before you approve.' : 'Checked: the model found nothing to change.', 6000);
			if (made) { if (P === project) save(); else return Store.put(project); }
		}).catch(function(e) { T3.toast(ctl.signal.aborted ? 'Stopped. The text is as it was.' : 'No check made: ' + T3ED.plainError(e), 7000); }).then(function() {
			running = null;
			if (P === project) { render(); draw(); }
		});
	}
	// cut the crops of the listed lines, one load of each page image
	function draw() {
		var c = P && lastCycle(view), d = c && c.draftCheck, by = {}, pid = P && P.id;
		if (!d || !document.getElementById('draftCheckList')) return;
		$('#draftCheckList [data-dc-pic]').each(function() {
			var a = this.getAttribute('data-dc-pic'), x = (a[0] === 'h' ? d.held : d.changes)[+a.slice(1)];
			if (x && !pics[picId(x)]) (by[x.key] = by[x.key] || []).push({ el: this, box: x.box, id: picId(x) });
		});
		Object.keys(by).forEach(function(k) {
			T3ENH.cut(urlOf(k), by[k].map(function(x) { return x.box; })).then(function(urls) {
				by[k].forEach(function(x, i) { pics[x.id] = urls[i]; });
				if (P && P.id === pid) $('#draftCheckList [data-dc-pic]').each(function() { var a = this.getAttribute('data-dc-pic'), y = (a[0] === 'h' ? d.held : d.changes)[+a.slice(1)]; if (y && pics[picId(y)]) this.src = pics[picId(y)]; });
			}, function() {});
		});
	}
	$(document).on('click', '#draftCheckGo', run);
	$(document).on('click', '#draftCheckStop', function() { if (running) running.ctl.abort(); });
	$(document).on('click', '[data-dc-undo]', function() {
		var c = lastCycle(view);
		if (!T3ED.undoDraftChange(c, +this.getAttribute('data-dc-undo'))) { T3.toast('That line has changed since, so it is left as it is.'); return; }
		c.checks = T3ED.freshChecks(P, view, c); save(); render();
	});
	new MutationObserver(function() { var el = document.getElementById('draftCheckList'); if (el && !el._drawn) { el._drawn = true; draw(); } }).observe(document.documentElement, { childList: true, subtree: true });
	return { panelHTML: panelHTML };
})();
