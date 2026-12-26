/*
	edition/strips.js - a page image cut into its columns, each column into
	pieces small enough that the model sees them at full size. A model shrinks
	a large image before reading it, so a whole page, or a whole tall column,
	loses the abbreviation marks. Transcribe, Reread and the independent
	reading get the pieces after the page they come from.

	planStrips(boxes, opts)        -> [{ col, part, parts, box, scale, numbers: [{ n, y }] }], in reading order
	stripTargets(project, prompt)  -> [{ at, key, id, file, cols, lines, boxes }]: the page images in a prompt to cut
	insertStrips(prompt, cut)      -> the prompt with the pieces after their pages; cut is { key: [{ plan, url }] }

	Pieces of a column share one line, so none is lost at the cut. Numbers are
	drawn beside the lines only when they can be trusted: the editor set the
	line boxes, or the lines found from the ink are as many as Layout counted.
	project.strips = false turns the pieces off. No DOM: who cuts the image
	(the page's canvas, the CLI's ImageMagick) is up to the caller.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	'use strict';
	var SIDE = 1600, MANY = 24, WIDE = 1000;
	function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

	/*
		boxes is { width, height, columns: [{ box, lines }] }, as findBoxes gives
		it. opts: { lines: written lines Layout counted in each column, trusted:
		the editor set these boxes, rtl }.
	*/
	function planStrips(boxes, opts) {
		opts = opts || {};
		var W = boxes.width, H = boxes.height, want = opts.lines || [], cols = (boxes.columns || []).map(function(c, i) { return { c: c, i: i }; });
		cols = cols.filter(function(x) { return x.c.box && x.c.box[2] > x.c.box[0] && x.c.box[3] > x.c.box[1]; });
		if (opts.rtl) cols.reverse();
		var out = [];
		cols.forEach(function(x, at) {
			var b = x.c.box, L = x.c.lines || [], n = L.length, numbered = n > 0 && (!!opts.trusted || n === want[at]);
			var pitch = n > 1 ? (L[n - 1][1] - L[0][1]) / (n - 1) : (b[3] - b[1]) / 20, pad = pitch * .35;
			var side = Math.max(6, Math.round((b[2] - b[0]) * .025)), x0 = clamp(Math.floor(b[0] - side), 0, W), x1 = clamp(Math.ceil(b[2] + side), 0, W);
			var top = n ? Math.min(b[1], L[0][1]) : b[1], bottom = n ? Math.max(b[3], L[n - 1][3]) : b[3];
			// a small scan is enlarged, up to twice, so its marks are not lost beside a larger page
			var scale = clamp(WIDE / (x1 - x0), 1, 2), parts = Math.max(Math.ceil((bottom - top + 2 * pad) * scale / (SIDE * 1.05)), n > MANY ? 2 : 1);
			if (n && parts > n) parts = n;
			for (var p = 0; p < parts; p++) {
				var y0, y1, from = 0, to = 0;
				if (n) {
					from = Math.max(0, Math.round(n * p / parts) - (p ? 1 : 0)); to = Math.round(n * (p + 1) / parts);
					y0 = p ? L[from][1] : top; y1 = p === parts - 1 ? bottom : Math.max.apply(null, L.slice(from, to).map(function(l) { return l[3]; }));
				} else {
					var h = (bottom - top) / parts, lap = p ? h * .06 : 0;
					y0 = top + h * p - lap; y1 = top + h * (p + 1);
				}
				y0 = clamp(Math.floor(y0 - pad), 0, H); y1 = clamp(Math.ceil(y1 + pad), 0, H);
				out.push({ col: at + 1, cols: cols.length, part: p + 1, parts: parts, box: [x0, y0, x1, y1], scale: scale,
					numbers: !numbered ? [] : L.slice(from, to).map(function(l, k) { return { n: from + k + 1, y: Math.round((E.lineYAt(l, l[0]) - y0) * scale) }; }) });
			}
		});
		return out;
	}

	// the page images in a prompt that should be followed by their columns
	function stripTargets(project, prompt) {
		if (!project || project.strips === false) return [];
		var out = [], recs = [], lay = project.phases && project.phases.layout;
		(lay && lay.cycles || []).forEach(function(c) { if (c.record) recs = E.parseLayoutRecord(c.record); });
		// a page's record does not name its image: the records follow the page images in order, so they are
		// matched only when there are as many; otherwise their counts serve only if every page has the same
		var not = recs.filter(function(q) { return !q.page && q.image; }), paged = recs.filter(function(q) { return q.page; });
		function isNot(file) { return not.some(function(q) { return q.image.indexOf(file) >= 0; }); }
		var files = E.pages(project, 'transcribe').filter(function(g) { return !isNot(g.file); }).map(function(g) { return g.id + '/' + g.file; });
		var same = paged.length && paged.every(function(q) { return q.counts.join() === paged[0].counts.join(); }) ? paged[0].counts : [];
		function countsOf(key) { var k = files.indexOf(key); return files.length === paged.length && k >= 0 ? paged[k].counts : same; }
		prompt.parts.forEach(function(x, i) {
			var m = x.type === 'image_url' && i && prompt.parts[i - 1].type === 'text' && /^\[([^\/\]]+)\/([^\]]+)\]$/.exec(prompt.parts[i - 1].text);
			if (!m || !(project.materials || []).some(function(y) { return y.id === m[1] && (y.images || []).some(function(im) { return im.name === m[2]; }); })) return;
			var key = m[1] + '/' + m[2], lb = E.boxesFor(project, m[1], m[2]);
			// line crops the editor chose to send do the same work; a contact sheet or margin crop is no page
			if (lb && lb.sendCrops && lb.crops && lb.crops.length || isNot(m[2])) return;
			out.push({ at: i, key: key, id: m[1], file: m[2], cols: E.layoutColumns(project, { id: m[1], file: m[2] }), lines: countsOf(key),
				boxes: lb && lb.columns && lb.columns.length ? { width: lb.width, height: lb.height, columns: lb.columns } : null });
		});
		return out;
	}

	function stripCaption(s) {
		var col = s.cols > 1 ? 'column ' + s.col + ' of ' + s.cols : 'the text', part = s.parts > 1 ? ', part ' + s.part + ' of ' + s.parts + ' (from the top)' : '';
		return '[' + col + part + (s.numbers.length ? ', lines ' + s.numbers[0].n + ' to ' + s.numbers[s.numbers.length - 1].n : '') + ']';
	}
	function insertStrips(prompt, cut) {
		var parts = [];
		prompt.parts.forEach(function(x, i) {
			parts.push(x);
			var m = x.type === 'image_url' && i && /^\[([^\]]+)\]$/.exec(prompt.parts[i - 1].text || ''), s = m && cut[m[1]];
			if (!s || !s.length) return;
			var num = s.filter(function(q) { return q.plan.numbers.length; }).length;
			parts.push({ type: 'text', text: 'The same page follows, cut into its columns at full resolution, in reading order'
				+ (s.some(function(q) { return q.plan.parts > 1; }) ? '; the parts of a column share one line, which is written once' : '')
				+ '. Read from these pieces, line by line, and use the whole page to place them and for anything outside the columns (a note in the margin, a running head).'
				+ (num ? ' A red number in the white margin of a piece is the number of the written line beside it, counted down the column: use it for <lb n>. THREAD3 added it; it is not part of the manuscript.' : '')
				+ (num < s.length ? ' Where a piece has no numbers, count the lines yourself.' : '') });
			s.forEach(function(q) { parts.push({ type: 'text', text: stripCaption(q.plan) }, { type: 'image_url', image_url: { url: q.url } }); });
		});
		return Object.assign({}, prompt, { parts: parts });
	}

	E.planStrips = planStrips; E.stripTargets = stripTargets; E.insertStrips = insertStrips;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
