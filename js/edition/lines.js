/*
	edition/lines.js - column and line boxes on a page image (Layout), so
	Transcribe and Reread can read a crop of each written line beside the
	whole page (the line-by-line reading of Anagnostes and Paleo Bench).

	A page's boxes are stored on the project, keyed by "<material id>/<image
	name>":
	  project.lineBoxes[key] = { width, height, columns: [ { box, lines: [box] } ] }
	where a box is [x0, y0, x1, y1] in the image's own pixels, with a fifth
	member for a line that slopes or bends (line-follow.js). The curator draws
	or corrects them (modules/edition/js/boxes.js); findBoxes proposes them from
	the ink, and falls back on findColumns and findLines, which look level. In TEI they are flat <zone>s of one
	<surface> (a zone cannot contain a zone): a column zone, then its lines,
	each line's xml:id ending "line-<n>" so facsimileZones can pan to it.

	No DOM: findColumns/findLines take a grey array (0 = black, 255 = white),
	so they run under node.
*/
(function(E) {
	'use strict';

	function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
	function ink(gray, w, x, y, thr) { return gray[y * w + x] < thr ? 1 : 0; }
	// a threshold between the page's paper and its ink: the mean less a share of the spread
	function threshold(gray, w, h, box) {
		var s = 0, n = 0, x, y, step = Math.max(1, Math.floor((box[2] - box[0]) * (box[3] - box[1]) / 40000));
		for (y = box[1]; y < box[3]; y += step) for (x = box[0]; x < box[2]; x += step) { s += gray[y * w + x]; n++; }
		var mean = n ? s / n : 255, v = 0;
		for (y = box[1]; y < box[3]; y += step) for (x = box[0]; x < box[2]; x += step) v += Math.pow(gray[y * w + x] - mean, 2);
		var sd = n ? Math.sqrt(v / n) : 0;
		return mean - Math.max(20, 1.2 * sd);
	}
	function whole(w, h) { return [0, 0, w, h]; }
	function norm(box, w, h) {
		box = box || whole(w, h);
		return [clamp(Math.round(box[0]), 0, w), clamp(Math.round(box[1]), 0, h), clamp(Math.round(box[2]), 0, w), clamp(Math.round(box[3]), 0, h)];
	}
	// runs of a profile above a floor, gaps shorter than minGap closed, runs shorter than minRun dropped
	function runs(profile, floor, minGap, minRun) {
		var out = [], start = -1, i;
		for (i = 0; i <= profile.length; i++) {
			var on = i < profile.length && profile[i] > floor;
			if (on && start < 0) start = i;
			if (!on && start >= 0) { out.push([start, i]); start = -1; }
		}
		var merged = [];
		out.forEach(function(r) {
			var last = merged[merged.length - 1];
			if (last && r[0] - last[1] < minGap) last[1] = r[1];
			else merged.push(r.slice());
		});
		return merged.filter(function(r) { return r[1] - r[0] >= minRun; });
	}
	function smooth(p, k) {
		if (k < 1) return p;
		var out = new Array(p.length), s = 0, i;
		for (i = 0; i < p.length; i++) {
			s += p[i];
			if (i - 2 * k - 1 >= 0) s -= p[i - 2 * k - 1];
			out[Math.max(0, i - k)] = s / (2 * k + 1);
		}
		for (i = Math.max(0, p.length - k); i < p.length; i++) out[i] = out[i] == null ? p[i] : out[i];
		return out;
	}

	/*
		The text block's columns: the vertical ink profile, split at the n-1
		widest gaps between inked runs. n comes from Layout's record (columns:
		2); without it, every gap wider than 3% of the width splits.
	*/
	function findColumns(gray, w, h, n, box) {
		box = norm(box, w, h);
		var thr = threshold(gray, w, h, box), prof = [], x, y;
		for (x = box[0]; x < box[2]; x++) { var c = 0; for (y = box[1]; y < box[3]; y += 2) c += ink(gray, w, x, y, thr); prof.push(c); }
		var bw = box[2] - box[0], floor = Math.max(1, (box[3] - box[1]) / 2 * 0.01);
		var rs = runs(smooth(prof, 2), floor, Math.max(3, Math.round(bw * 0.01)), Math.max(4, Math.round(bw * 0.04)));
		// a strip of noise (a gutter shadow, the next leaf's edge) is no column: drop runs with little ink beside the strongest
		var mass = rs.map(function(r) { var t = 0; for (var i = r[0]; i < r[1]; i++) t += prof[i]; return t; }), top = Math.max.apply(null, mass.concat([0]));
		rs = rs.filter(function(r, i) { return mass[i] >= top * 0.2; });
		if (!rs.length) return [];
		var gaps = [];
		for (var i = 1; i < rs.length; i++) gaps.push({ at: i, size: rs[i][0] - rs[i - 1][1] });
		var cut = (n && n > 1 ? gaps.sort(function(a, b) { return b.size - a.size; }).slice(0, n - 1)
			: gaps.filter(function(g) { return g.size > bw * 0.03; })).map(function(g) { return g.at; }).sort(function(a, b) { return a - b; });
		var cols = [], from = 0;
		cut.concat([rs.length]).forEach(function(to) {
			cols.push([box[0] + rs[from][0], box[1], box[0] + rs[to - 1][1], box[3]]);
			from = to;
		});
		// each column's top and bottom: where its ink starts and stops
		return cols.map(function(c) {
			var ys = lineBands(gray, w, h, c, thr);
			return ys.length ? [c[0], ys[0][0], c[2], ys[ys.length - 1][1]] : c;
		});
	}
	function lineBands(gray, w, h, box, thr) {
		var prof = [], x, y;
		for (y = box[1]; y < box[3]; y++) { var c = 0; for (x = box[0]; x < box[2]; x++) c += ink(gray, w, x, y, thr); prof.push(c); }
		var bw = box[2] - box[0], sm = smooth(prof, 1);
		// the floor sits above the valleys between lines, where ascenders and descenders still leave some ink: a fifth of a full line's ink
		var sorted = sm.slice().sort(function(a, b) { return a - b; }), peak = sorted[Math.floor(sorted.length * 0.9)] || 0;
		var floor = Math.max(1, bw * 0.01, peak * 0.2);
		// the gap that ends a line is a fraction of a line's height: estimate it from the first pass
		var first = runs(sm, floor, 2, 2), hs = first.map(function(r) { return r[1] - r[0]; }).sort(function(a, b) { return a - b; });
		var med = hs.length ? hs[Math.floor(hs.length / 2)] : 10;
		return runs(sm, floor, Math.max(2, Math.round(med * 0.25)), Math.max(3, Math.round(med * 0.35)))
			.map(function(r) { return [box[1] + r[0], box[1] + r[1]]; });
	}
	/*
		The written lines in a column: the horizontal ink profile cut into
		bands; each band trimmed left and right to its ink, then grown by a
		quarter of the gap above and below so ascenders and descenders stay in.
	*/
	function findLines(gray, w, h, box) {
		box = norm(box, w, h);
		var thr = threshold(gray, w, h, box), bands = lineBands(gray, w, h, box, thr);
		return bands.map(function(b, i) {
			var x0 = box[2], x1 = box[0], x, y;
			for (y = b[0]; y < b[1]; y++) for (x = box[0]; x < box[2]; x++) if (ink(gray, w, x, y, thr)) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
			var up = i ? (b[0] - bands[i - 1][1]) / 2 : Math.round((b[1] - b[0]) * 0.25);
			var down = i < bands.length - 1 ? (bands[i + 1][0] - b[1]) / 2 : Math.round((b[1] - b[0]) * 0.25);
			return norm([x0 - 3, b[0] - up, x1 + 4, b[1] + down], w, h);
		}).filter(function(b) { return b[2] > b[0] && b[3] > b[1]; });
	}
	// a whole page proposed: columns (as many as Layout counted, or the areas the editor drew), then the lines in each, followed across the page
	function findBoxes(gray, w, h, n, areas) {
		var found = (areas && areas.length ? areas : E.textBlocks(gray, w, h, n)).map(function(c) { return { box: c, lines: E.followLines(gray, w, h, c) }; });
		if (areas && areas.length || found.some(function(c) { return c.lines.length; })) return { width: w, height: h, columns: found };
		var cols = findColumns(gray, w, h, n);
		if (!cols.length) cols = [whole(w, h)];
		return { width: w, height: h, columns: cols.map(function(c) { return { box: c, lines: findLines(gray, w, h, c) }; }) };
	}

	function idPart(s) { return String(s || 'p').replace(/[^\w.-]+/g, '_').replace(/^([^A-Za-z_])/, 'p$1'); }
	/*
		One page's boxes as a TEI <surface>: a zone per column, then a zone per
		line, numbered through the page as Transcribe numbers <lb n> (line 1 of
		column b follows the last line of column a only when numbering
		continues; here each column restarts, as the layout record counts).
	*/
	function boxesSurface(pageBoxes, opts) {
		opts = opts || {};
		var pid = idPart(opts.page || opts.key), x = E.xmlEsc || function(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
		var out = ['<surface' + (opts.page ? ' n="' + x(opts.page) + '"' : '') + ' ulx="0" uly="0" lrx="' + pageBoxes.width + '" lry="' + pageBoxes.height + '">'];
		if (opts.url) out.push('  <graphic url="' + x(opts.url) + '"/>');
		function attrs(b) { return ' ulx="' + Math.round(b[0]) + '" uly="' + Math.round(b[1]) + '" lrx="' + Math.round(b[2]) + '" lry="' + Math.round(b[3]) + '"'; }
		var many = pageBoxes.columns.length > 1;
		pageBoxes.columns.forEach(function(c, ci) {
			var cid = pid + '-col-' + (ci + 1);
			out.push('  <zone type="column" xml:id="' + cid + '" n="' + (ci + 1) + '"' + attrs(c.box) + '/>');
			c.lines.forEach(function(l, li) {
				out.push('  <zone type="line" xml:id="' + (many ? cid : pid) + '-line-' + (li + 1) + '" n="' + (li + 1) + '"' + (many ? ' corresp="#' + cid + '"' : '') + attrs(l) + (l[4] ? ' points="' + E.linePolygon(l).map(function(p) { return p.join(','); }).join(' ') + '"' : '') + '/>');
			});
		});
		out.push('</surface>');
		return out.join('\n');
	}
	function readBoxesSurface(xml) {
		var s = String(xml || ''), sm = /<surface\b([^>]*)>/.exec(s);
		if (!sm) return null;
		function num(a, k) { var m = new RegExp('\\b' + k + '="(-?\\d+(?:\\.\\d+)?)"').exec(a); return m ? +m[1] : null; }
		var res = { width: num(sm[1], 'lrx') || 0, height: num(sm[1], 'lry') || 0, columns: [] }, byId = {};
		s.replace(/<zone\b([^>]*)\/?>/g, function(m, a) {
			var type = (/\btype="([^"]+)"/.exec(a) || [])[1], id = (/\bxml:id="([^"]+)"/.exec(a) || [])[1];
			var b = [num(a, 'ulx'), num(a, 'uly'), num(a, 'lrx'), num(a, 'lry')];
			if (b.some(function(v) { return v == null; })) return m;
			if (type === 'column') { var col = { box: b, lines: [] }; res.columns.push(col); if (id) byId[id] = col; }
			else if (type === 'line') {
				var to = (/\bcorresp="#([^"]+)"/.exec(a) || [])[1], col2 = to && byId[to] || res.columns[res.columns.length - 1];
				if (!col2) { col2 = { box: b.slice(), lines: [] }; res.columns.push(col2); }
				var pts = (/\bpoints="([^"]*)"/.exec(a) || [])[1], bent = pts && E.polygonLine(pts.trim().split(/\s+/).map(function(p) { return p.split(',').map(Number); }));
				col2.lines.push(bent ? b.concat([bent[4]]) : b);
			}
			return m;
		});
		return res;
	}
	// every page with boxes, as one <facsimile> (assembly and the facsimile panner read it)
	function lineBoxesFacsimile(project) {
		var lb = project && project.lineBoxes || {}, keys = Object.keys(lb).filter(function(k) { return lb[k] && lb[k].columns && lb[k].columns.length; });
		if (!keys.length) return '';
		return '<facsimile>\n' + keys.map(function(k) { return boxesSurface(lb[k], { key: k, page: lb[k].page }).replace(/^/gm, '  '); }).join('\n') + '\n</facsimile>';
	}
	function lineCount(pageBoxes) {
		return (pageBoxes && pageBoxes.columns || []).reduce(function(a, c) { return a + c.lines.length; }, 0);
	}
	// the boxes for one page image, if the curator has set them
	function boxesFor(project, id, file) {
		var b = project && project.lineBoxes && project.lineBoxes[id + '/' + file];
		return b && lineCount(b) ? b : null;
	}

	// Asking a model for the boxes instead of the ink finder. Models give
	// box_2d as [ymin, xmin, ymax, xmax] on a 0-1000 grid (Gemini's habit);
	// their JSON is often malformed, so each box is read by pattern.
	function modelBoxesPrompt(n) {
		return 'This is a ' + (n > 1 ? n + '-column' : 'one-column') + ' manuscript page. Return a bounding box for every written line of the main text' + (n > 1 ? ', in every column' : '') + ' (not marginal notes, running titles, stamps or rulers).\n'
			+ 'Output JSON only: a list of objects {"col": n, "line": n, "box_2d": [ymin, xmin, ymax, xmax]}, coordinates normalized to 0-1000, lines numbered from 1 in each column, top to bottom.';
	}
	function parseModelBoxes(text, w, h) {
		var re = /\{[^{}]*?"box_2d"\s*:\s*\[([^\]]*)\][^{}]*\}?/g, m, cols = {};
		while ((m = re.exec(String(text || '')))) {
			var v = (m[1].match(/-?\d+(?:\.\d+)?/g) || []).map(Number), c = /"col"\D*?(\d+)/.exec(m[0]);
			if (v.length !== 4) continue;
			var b = [clamp(v[1], 0, 1000) * w / 1000, clamp(v[0], 0, 1000) * h / 1000, clamp(v[3], 0, 1000) * w / 1000, clamp(v[2], 0, 1000) * h / 1000].map(Math.round);
			if (b[2] <= b[0] || b[3] <= b[1]) continue;
			var k = c ? +c[1] : 1; (cols[k] = cols[k] || []).push(b);
		}
		var columns = Object.keys(cols).sort(function(a, b) { return a - b; }).map(function(k) {
			var ls = cols[k].sort(function(a, b) { return a[1] - b[1]; });
			return { box: [Math.min.apply(0, ls.map(function(b) { return b[0]; })), ls[0][1], Math.max.apply(0, ls.map(function(b) { return b[2]; })), Math.max.apply(0, ls.map(function(b) { return b[3]; }))], lines: ls };
		});
		return { width: w, height: h, columns: columns };
	}

	/*
		The crop of one written line, for the blind line check in Reread: pg is
		the <pb n> of the reading's page and n its line id ("7", or "2.7" for
		column 2). The page's boxes are the ones whose page or image name
		matches pg, or the only boxed page there is. Columns are numbered or
		lettered (a = 1). Returns the crop's data URL, or ''.
	*/
	function cropFor(project, pg, n) {
		var lb = project && project.lineBoxes || {}, keys = Object.keys(lb).filter(function(k) { return lb[k] && lb[k].crops && lb[k].crops.length; });
		if (!keys.length) return '';
		var norm = function(x) { return String(x == null ? '' : x).toLowerCase().replace(/^(ff?|fol|folio|pp?|page)\.?\s*/, '').replace(/\s+/g, ''); };
		var want = norm(pg), key = keys.length === 1 ? keys[0] : keys.filter(function(k) {
			if (!want) return false;
			if (lb[k].page != null && norm(lb[k].page) === want) return true;
			var file = norm(k.split('/').pop().replace(/\.[a-z]+$/i, ''));
			return file === want || new RegExp('(^|[^0-9a-z])0*' + want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$').test(file);
		})[0];
		// crops that do not match the text line for line would show another line
		var counts = E.lineCounts(project, key);
		if (!key || counts && !counts.same) return '';
		var parts = String(n).split('.'), num = +parts.pop(), c = parts.length ? parts[0] : '1';
		var col = /^\d+$/.test(c) ? +c : /^[a-z]$/i.test(c) ? c.toLowerCase().charCodeAt(0) - 96 : 1;
		var hit = lb[key].crops.filter(function(x) { return x.col === col && x.n === num; })[0];
		return hit ? hit.url : '';
	}
	// one line, read with nothing but its crop: no draft, no candidate readings
	function lineCheckPrompt(language, url) {
		return { system: 'You read one written line of a manuscript or papyrus image, letter by letter, as written.', parts: [
			{ type: 'image_url', image_url: { url: url } },
			{ type: 'text', text: 'Transcribe this one line' + (language ? ' (' + language + ')' : '') + ' exactly as written: keep the spelling, abbreviations and letterforms, do not complete or correct words, and write [.] for each letter you cannot read. Reply with the line alone, as plain text, no markup and no comments.' }
		] };
	}

	/*
		Exscriptor lesson #4: glyph reference for worn digits and numerals.
		Finds a certain instance of each candidate glyph on the same page
		(from approved lines without <unclear>/<damage>/<supplied>) that has a
		crop in project.lineBoxes, so a non-blind shape-match prompt can
		compare the disputed numeral against known glyphs of the same hand.
	*/
	function glyphRefs(project, pg, glyphs, work) {
		var xml = work || (project && project.phases && project.phases.transcribe && project.phases.transcribe.approved && project.phases.transcribe.approved.WORK) || '';
		var out = {}, list = Array.isArray(glyphs) ? glyphs : String(glyphs || '').split('');
		if (!xml || !list.length) return out;
		var curPg = '', curN = null, lines = [];
		String(xml).replace(/<note\b[\s\S]*?<\/note>/g, '').split(/(<pb\b[^>]*\/?>|<lb\b[^>]*\/?>)/).forEach(function(part) {
			var pb = /^<pb\b([^>]*)\/?>$/.exec(part);
			if (pb) { var pn = /\sn="([^"]*)"/.exec(pb[1]); curPg = pn ? pn[1].trim() : curPg; return; }
			var lb = /^<lb\b([^>]*)\/?>$/.exec(part);
			if (lb) { var ln = /\sn="([^"]*)"/.exec(lb[1]); curN = ln ? ln[1].trim() : null; if (curN) lines.push({ pg: curPg, n: curN, raw: '' }); return; }
			if (lines.length) lines[lines.length - 1].raw += part;
		});
		var normPg = function(x) { return String(x == null ? '' : x).toLowerCase().replace(/^(ff?|fol|folio|pp?|page)\.?\s*/, '').replace(/\s+/g, ''); };
		var wantPg = normPg(pg);
		lines.forEach(function(l) {
			if (wantPg && l.pg && normPg(l.pg) !== wantPg) return;
			if (/<(unclear|damage|supplied|gap)\b/.test(l.raw)) return;
			var plain = l.raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
			if (!plain) return;
			list.forEach(function(g) {
				if (!g || out[g]) return;
				if (plain.indexOf(g) < 0) return;
				var url = cropFor(project, pg || l.pg, l.n);
				if (url) out[g] = { glyph: g, line: l.n, text: plain, url: url };
			});
		});
		return out;
	}
	// Non-blind shape comparison: evidence for DECISIONS, never stored in blind lineReads.
	function glyphMatchPrompt(opts) {
		opts = opts || {};
		var parts = [];
		if (opts.disputedUrl) parts.push({ type: 'image_url', image_url: { url: opts.disputedUrl } });
		var refs = opts.refs || {}, keys = Object.keys(refs);
		keys.forEach(function(g) {
			if (refs[g] && refs[g].url) parts.push({ type: 'image_url', image_url: { url: refs[g].url } });
		});
		var desc = 'Image 1 is the disputed line' + (opts.disputedLine ? ' (line ' + opts.disputedLine + ')' : '')
			+ ' with candidate readings: ' + (opts.candidates || keys).join(' vs ') + '.\n';
		if (keys.length) {
			desc += 'Reference crops from certain lines of the same page:\n' + keys.map(function(g, i) {
				return '- Image ' + (i + 2) + ': certain "' + g + '" on line ' + refs[g].line + ' (' + refs[g].text + ')';
			}).join('\n') + '\n';
		}
		desc += 'Compare the letterform shape in Image 1 against the reference crop(s) above. State which candidate matches the ink best and why, in 1-2 sentences suitable for DECISIONS (this is a guided shape check, not a blind reading).';
		parts.push({ type: 'text', text: desc });
		return {
			blind: false,
			system: 'You compare worn manuscript or papyrus numerals/glyphs against certain reference instances from the same hand.',
			parts: parts
		};
	}

	/*
		Visual highlight marks on a page scan (Folio lesson #5), stored
		non-destructively beside project.lineBoxes[key] as:
		  marks: [{ id, x, y, w, h, kind: 'rect'|'circle', color, note }]
		so existing findLines/boxesFor callers are unaffected.
	*/
	function marksFor(project, key) {
		var entry = project && project.lineBoxes && project.lineBoxes[key];
		return (entry && Array.isArray(entry.marks)) ? entry.marks.slice() : [];
	}
	function addMark(project, key, mark) {
		if (!project) return null;
		project.lineBoxes = project.lineBoxes || {};
		var entry = project.lineBoxes[key] || { width: 0, height: 0, columns: [] };
		entry.marks = Array.isArray(entry.marks) ? entry.marks : [];
		var item = {
			id: mark && mark.id ? String(mark.id) : 'm' + (entry.marks.length + 1),
			x: Math.round(Number(mark && mark.x || 0)),
			y: Math.round(Number(mark && mark.y || 0)),
			w: Math.round(Number(mark && mark.w || 0)),
			h: Math.round(Number(mark && mark.h || 0)),
			kind: (mark && mark.kind === 'circle') ? 'circle' : 'rect',
			color: (mark && mark.color) ? String(mark.color) : '#f6d55c',
			note: (mark && mark.note) ? String(mark.note) : ''
		};
		entry.marks.push(item);
		project.lineBoxes[key] = entry;
		return item;
	}
	function clearMarks(project, key) {
		var entry = project && project.lineBoxes && project.lineBoxes[key];
		if (entry && Array.isArray(entry.marks)) entry.marks = [];
	}

	E.marksFor = marksFor; E.addMark = addMark; E.clearMarks = clearMarks;
	E.cropFor = cropFor; E.lineCheckPrompt = lineCheckPrompt;
	E.glyphRefs = glyphRefs; E.glyphMatchPrompt = glyphMatchPrompt;
	E.modelBoxesPrompt = modelBoxesPrompt; E.parseModelBoxes = parseModelBoxes;
	E.findColumns = findColumns; E.findLines = findLines; E.findBoxes = findBoxes; E.boxesSurface = boxesSurface; E.readBoxesSurface = readBoxesSurface;
	E.lineBoxesFacsimile = lineBoxesFacsimile; E.lineCount = lineCount; E.boxesFor = boxesFor;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
