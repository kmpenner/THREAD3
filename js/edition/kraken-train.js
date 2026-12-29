/*
	edition/kraken-train.js - teaching Kraken a hand from the pages an editor has corrected, one page at a time: read a page,
	correct it, train, and read the next one with the new model. Kraken itself runs in cli/commands-kraken-train.mjs.
	Part of T3ED (thread3-edition.js).

	pickCanvases(canvases, spec)  -> the canvases of parseIIIFManifest asked for by label: '95-97, 101r'. Throws on a label
	                                 that is not there
	columnRows(lines, w, h, { rtl }) -> the written lines of a page with one main column and notes around it, as [{ b, p }],
	                                 from the pieces Kraken finds; null when no such column is seen. Rows of notes above and
	                                 below are still among them: mainBlock finds those once the page is read
	mainBlock(rows)               -> [first, last], the rows that are the main text. rows are { b, chars }. Notes in a smaller hand
	                                 are read at another density or less surely, so no known text is needed
	addPages(work, more)          -> the pages of one TEI text put after those of another, numbered on
	pageLines(work, layout)       -> [{ page, image, width, height, lines }] with each line's id, text, raw markup, box, points,
	                                 baseline; layout gives the places when the text itself has none
	trainingLines(page, { skip }) -> { lines, left }: only what is visible on the page is taught. A line with lost, doubtful,
	                                 supplied or altered letters is left out, with why; of a <choice> the page's own side stays
	takeLines(work, lines)        -> { xml, changes, held }: corrected lines { id, read, corrected, unsure } put into the text
	readingErrors(read, truth)    -> { letters, wrong, marks, marksWrong }: letters apart from accents and other marks
	holdOut(pages, test)          -> { train, dev, test, how }, lists of { page, line }: test lines are never taught
*/
(function(E) {
	'use strict';
	var late = function(n) { return function() { return E[n].apply(null, arguments); }; }, layoutPagesOf = late('layoutPagesOf');
	function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function median(a) { a = a.slice().sort(function(x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; }
	function mean(a) { return a.reduce(function(s, x) { return s + x; }, 0) / (a.length || 1); }

	function pickCanvases(canvases, spec) {
		var out = [], at = function(label) {
			label = label.trim();
			for (var i = 0; i < canvases.length; i++) if (String(canvases[i].label).trim() === label) return i;
			throw new Error('the manifest has no page labelled "' + label + '". List its labels with --list');
		}, has = function(l) { return canvases.some(function(c) { return String(c.label).trim() === l; }); };
		String(spec).split(',').map(function(s) { return s.trim(); }).filter(Boolean).forEach(function(s) {
			var m = /^(.+?)\s*[-–]\s*(.+)$/.exec(s), i, n;
			if (has(s) || !m) { out.push(at(s)); return; }
			// numbered pages go by number, so that a second image of a page, labelled apart, is not taken with it
			if (/^\d+$/.test(m[1]) && /^\d+$/.test(m[2])) {
				if (+m[2] < +m[1]) throw new Error('the pages ' + s + ' run backwards');
				for (n = +m[1]; n <= +m[2]; n++) out.push(at(String(n)));
				return;
			}
			var a = at(m[1]), b = at(m[2]);
			if (b < a) throw new Error('the pages ' + s + ' run backwards');
			for (i = a; i <= b; i++) out.push(i);
		});
		return out.filter(function(i, k) { return out.indexOf(i) === k; }).map(function(i) { return canvases[i]; });
	}

	function yAt(b, x) {
		if (x <= b[0][0]) return b[0][1];
		for (var i = 1; i < b.length; i++) if (x <= b[i][0]) return b[i - 1][1] + (b[i][1] - b[i - 1][1]) * (x - b[i - 1][0]) / ((b[i][0] - b[i - 1][0]) || 1);
		return b[b.length - 1][1];
	}
	function columnRows(lines, w, h, opts) {
		var rtl = !!(opts && opts.rtl), flip = function(q) { return rtl ? [w - q[0], q[1]] : q; };
		var all = lines.map(function(l) { return l.b.map(flip).sort(function(a, b) { return a[0] - b[0]; }); }).filter(function(b) { return b.length > 1 && b[b.length - 1][0] - b[0][0] > w * .005; });
		var x1 = function(b) { return b[b.length - 1][0]; }, wide = function(b) { return x1(b) - b[0][0]; }, y = function(b) { return mean(b.map(function(q) { return q[1]; })); };
		// the main column: the start most of the long lines share
		var long = all.filter(function(b) { return wide(b) > .28 * w && wide(b) < .9 * w && y(b) > .08 * h && y(b) < .93 * h; }), near = w * .025;
		if (long.length < 8) return null;
		var same = function(q) { return long.filter(function(b) { return Math.abs(b[0][0] - q[0][0]) < near; }).length; };
		var best = long.reduce(function(a, b) { return same(b) > same(a) ? b : a; }), good = long.filter(function(b) { return Math.abs(b[0][0] - best[0][0]) < near * 1.25; });
		if (good.length < 8) return null;
		var L = median(good.map(function(b) { return b[0][0]; })), R = median(good.map(x1)), slope = median(good.map(function(b) { return (b[b.length - 1][1] - b[0][1]) / wide(b); }));
		var level = function(b) { return mean(b.map(function(q) { return q[1] - slope * (q[0] - L); })); };
		var steps = good.map(level).sort(function(a, b) { return a - b; }).map(function(v, i, a) { return i ? v - a[i - 1] : 0; }).filter(function(d) { return d > .008 * h && d < .08 * h; }), pitch = median(steps);
		if (steps.length < 5) return null;
		// each piece cut to the column, so that a line run on into a note loses the note
		var out = w * .02, over = w * .05, parts = [];
		all.forEach(function(b) {
			var lo = Math.max(b[0][0], L - out), hi = Math.min(x1(b), R + over);
			if (hi - lo < w * .016 || b[0][0] > R - out) return;
			parts.push([[lo, yAt(b, lo)]].concat(b.filter(function(q) { return q[0] > lo && q[0] < hi; }), [[hi, yAt(b, hi)]]));
		});
		parts.sort(function(a, b) { return level(a) - level(b); });
		var groups = [];
		parts.forEach(function(b) {
			var g = groups[groups.length - 1];
			if (g && level(b) - mean(g.map(level)) < pitch * .45) g.push(b); else groups.push([b]);
		});
		var rows = [];
		groups.forEach(function(g) {
			var cover = g.reduce(function(s, b) { return s + wide(b); }, 0) / (R - L), first = Math.min.apply(null, g.map(function(b) { return b[0][0]; }));
			// a short row is a line only where lines begin
			if (cover < .45 && (cover < .08 || first > L + near)) return;
			var main = g.reduce(function(a, b) { return wide(b) > wide(a) ? b : a; }), mid = median(main.map(function(q) { return q[1] - slope * (q[0] - L); })), row = [];
			[].concat.apply([], g).sort(function(a, b) { return a[0] - b[0]; }).forEach(function(q) {
				if (Math.abs(q[1] - slope * (q[0] - L) - mid) < pitch * .3 && (!row.length || q[0] > row[row.length - 1][0] + w * .0025)) row.push(q);
			});
			if (row.length > 1) rows.push({ y: level(row), b: row });
		});
		// where the spacing shows that a line was missed, one is drawn between its neighbours
		var full = [];
		rows.forEach(function(r, i) {
			var a = rows[i - 1], k = a ? (r.y - a.y) / pitch : 0, n = Math.round(k);
			if (n >= 2 && n <= 4 && Math.abs(k - n) < .4) for (var j = 1; j < n; j++) {
				var s = Math.min(a.b[0][0], r.b[0][0]), e = Math.max(x1(a.b), x1(r.b)), b = [];
				for (var t = 0; t <= 10; t++) { var x = s + (e - s) * t / 10; b.push([x, yAt(a.b, x) * (1 - j / n) + yAt(r.b, x) * j / n]); }
				full.push({ b: b });
			}
			full.push(r);
		});
		var fit = function(q) { q = flip(q); return [Math.round(Math.min(w - 1, Math.max(0, q[0])) * 10) / 10, Math.round(Math.min(h - 1, Math.max(0, q[1])) * 10) / 10]; };
		return full.map(function(r) {
			// tall enough for accents over the letters
			var p = r.b.map(function(q) { return [q[0], q[1] - pitch * .95]; }).concat(r.b.slice().reverse().map(function(q) { return [q[0], q[1] + pitch * .36]; }));
			return { b: r.b.map(fit).sort(function(a, b) { return a[0] - b[0]; }), p: p.map(fit) };
		});
	}
	function mainBlock(rows) {
		if (!rows.length) return [0, -1];
		// each row beside the page's typical one: how close together its letters stand, and how surely they are read. A model
		// that does not know the hand reads the notes too, but too many letters in a line, or less surely
		var of = rows.map(function(r) {
			var c = (r.chars || []).filter(function(c) { return /\p{L}/u.test(c[0]); });
			return { n: c.length / Math.max(1, r.b[r.b.length - 1][0] - r.b[0][0]), sure: mean(c.map(function(x) { return x[1]; })) };
		}), top = of.filter(function(r) { return r.n; }).sort(function(a, b) { return b.sure - a.sure; }).slice(0, Math.ceil(rows.length / 2));
		if (!top.length) return [0, rows.length - 1];
		var n0 = median(top.map(function(r) { return r.n; })), c0 = median(top.map(function(r) { return r.sure; })), t = .62, best = [0, 0, rows.length - 1], sum = 0, from = 0;
		var v = of.map(function(r) { return r.n ? Math.min(r.n / n0, n0 / r.n, 1) * Math.max(0, Math.min(1, 1 - (c0 - r.sure) * 3)) : 0; });
		v.forEach(function(x, i) {
			sum += x - t;
			if (sum <= 0) { sum = 0; from = i + 1; } else if (sum > best[0]) best = [sum, from, i];
		});
		return [best[1], best[2]];
	}

	function addPages(work, more) {
		var last = 0;
		work.replace(/\bpage-(\d+)\b/g, function(m, n) { last = Math.max(last, +n); return m; });
		(work.match(/<pb\b[^>]*\bn="\d+"/g) || []).forEach(function(t) { last = Math.max(last, +/\bn="(\d+)"/.exec(t)[1]); });
		more = more.replace(/<[^>]+>/g, function(t) { return t.replace(/\bpage-(\d+)(?=[-"\s])/g, function(m, n) { return 'page-' + (+n + last); }).replace(/^(<pb\b[^>]*\bn=")(\d+)"/, function(m, a, n) { return a + (+n + last) + '"'; }); });
		var part = function(xml, name) { var m = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*)</' + name + '>').exec(xml); return m && m[1]; };
		var put = function(xml, name, text) { var i = xml.lastIndexOf('</' + name + '>'); return xml.slice(0, i) + text + xml.slice(i); }, done = 0;
		['facsimile', 'body'].forEach(function(name) {
			var a = part(work, name), b = part(more, name);
			if (a == null !== (b == null)) throw new Error('the new pages do not have the form of the text that is there (' + name + '), so they were not added');
			if (b != null) { work = put(work, name, '\n' + b.trim() + '\n'); done++; }
		});
		if (done) return work;
		// a transcription is one edition division: the new pages go inside it
		var inner = /^\s*<div\b[^>]*>([\s\S]*)<\/div>\s*$/.exec(more);
		return inner && /^\s*<div\b[\s\S]*<\/div>\s*$/.test(work) ? put(work, 'div', '\n' + inner[1].trim() + '\n') : work.replace(/\s+$/, '') + '\n' + more.trim();
	}

	function pageLines(work, layout) {
		var fac = /<surface\b/.test(work) ? '' : (String(layout || '').match(/<facsimile\b[\s\S]*<\/facsimile>/) || [''])[0];
		return layoutPagesOf(fac + work).map(function(s, i) { return { page: i + 1, image: s.image, width: s.width, height: s.height, lines: s.lines }; });
	}
	var LEFT = [[/<gap\b/, 'lost letters'], [/<(unclear|damage)\b/, 'doubtful letters'], [/<supplied\b/, 'supplied letters'], [/<(add|del|subst|surplus)\b/, 'a correction in the manuscript'], [/<space\b/, 'a space mark'], [/\brend="dropcap"/, 'a large initial apart from its line']];
	function plain(raw) {
		return raw.replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<(reg|corr|expan|ex)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<(reg|corr|expan|ex)\b[^>]*\/>/g, '').replace(/<[^>]+>/g, '')
			.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, function(m, n) { return String.fromCodePoint(parseInt(n, 16)); }).replace(/&#(\d+);/g, function(m, n) { return String.fromCodePoint(+n); }).replace(/&amp;/g, '&')
			.replace(/\s+/g, ' ').trim();
	}
	function trainingLines(page, opts) {
		var skip = opts && opts.skip || [], lines = [], left = [];
		page.lines.forEach(function(l, i) {
			var text = plain(l.raw), why = skip.indexOf(l.id) >= 0 ? 'the unsure mark' : (LEFT.filter(function(r) { return r[0].test(l.raw); })[0] || [])[1];
			if (!why && !text) why = 'no text';
			if (!why && !l.baseline) why = 'no baseline on the image';
			if (why) left.push({ line: i + 1, id: l.id, why: why }); else lines.push(Object.assign({}, l, { text: text, points: l.points || [[0, 1], [2, 1], [2, 3], [0, 3]].map(function(k) { return l.box[k[0]] + ',' + l.box[k[1]]; }).join(' ') }));
		});
		return { lines: lines, left: left };
	}
	function takeLines(work, lines) {
		var changes = [], held = [], gone = [], want = {};
		lines.forEach(function(l) { want[l.id] = l; });
		var xml = work.replace(/(<lb\b[^>]*\bfacs="#([^"]+)"[^>]*>)([\s\S]*?)(?=\s*(?:<lb\b|<pb\b|<\/ab>|<\/p>|<\/div>|<\/body>|$))/g, function(all, lb, id, raw) {
			var l = want[id];
			if (!l) return all;
			delete want[id];
			var was = plain(raw), text = String(l.corrected == null ? '' : l.corrected).normalize('NFC').replace(/\s+/g, ' ').trim(), bare = !/<(?!\/?w\b)/.test(raw);
			if (was.normalize('NFC') !== String(l.read).normalize('NFC').replace(/\s+/g, ' ').trim()) { if (text !== was.normalize('NFC')) held.push({ id: id, text: text, why: 'the text has changed since the sheet was made' }); return all; }
			if (text === was.normalize('NFC')) {
				if (l.unsure) return all;
				// looked at and right: the machine's doubt is settled
				raw.replace(/<w\b[^>]*\scert="low"[^>]*>/g, function(t) { gone.push((/\bfacs="#([^"]+)"/.exec(t) || [])[1]); return t; });
				return lb + raw.replace(/(<w\b[^>]*?)\scert="low"/g, '$1');
			}
			if (!bare) { held.push({ id: id, text: text, why: 'the line has markup: change it in the browser' }); return all; }
			raw.replace(/\bfacs="#([^"]+)"/g, function(m, w) { gone.push(w); return m; });
			changes.push({ id: id, was: was, text: text });
			return lb + esc(text);
		});
		Object.keys(want).forEach(function(id) { held.push({ id: id, text: want[id].corrected, why: 'the line is not in the text' }); });
		xml = xml.replace(/\n?<certainty\b[^>]*\btarget="#([^"]+)"[^>]*\/>/g, function(t, id) { return gone.indexOf(id) >= 0 ? '' : t; });
		return { xml: xml, changes: changes, held: held };
	}

	function units(s) {
		var out = [];
		Array.from(String(s).normalize('NFD')).forEach(function(c) {
			if (/\p{M}/u.test(c)) { if (out.length) out[out.length - 1].m.push(c); } else if (/[\p{L}\p{N}]/u.test(c)) out.push({ c: c, m: [] });
		});
		return out;
	}
	function readingErrors(read, truth) {
		var a = units(read), b = units(truth), n = a.length, m = b.length, d = [], i, j, marks = b.reduce(function(s, x) { return s + x.m.length; }, 0), bad = 0;
		for (i = 0; i <= n; i++) { d.push([i]); for (j = 1; j <= m; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1].c === b[j - 1].c ? 0 : 1)) : j; }
		for (i = n, j = m; i && j;) {
			if (d[i][j] === d[i - 1][j - 1] + (a[i - 1].c === b[j - 1].c ? 0 : 1)) {
				i--; j--;
				// the accents of a letter that was not read are not read either
				if (a[i].c !== b[j].c) { bad += b[j].m.length; continue; }
				var x = a[i].m, y = b[j].m, lost = y.filter(function(q) { return x.indexOf(q) < 0; }).length, more = x.filter(function(q) { return y.indexOf(q) < 0; }).length;
				bad += Math.max(lost, more);
			} else if (d[i][j] === d[i - 1][j] + 1) i--; else bad += b[--j].m.length;
		}
		while (j) bad += b[--j].m.length;
		return { letters: m, wrong: d[n][m], marks: marks, marksWrong: bad };
	}
	function holdOut(pages, test) {
		var all = [], out = { train: [], dev: [], test: [], how: '' };
		pages.forEach(function(p) { p.lines.forEach(function(l) { all.push({ page: p, line: l }); }); });
		var kept = test && test.length ? pages.filter(function(p) { return test.indexOf(p.image) >= 0; }) : pages.length > 2 ? pages.slice(-1) : null;
		if (test && test.length && kept.length < test.length) throw new Error('not among the corrected pages: ' + test.filter(function(t) { return !pages.some(function(p) { return p.image === t; }); }).join(', '));
		if (kept) { out.test = all.filter(function(x) { return kept.indexOf(x.page) >= 0; }); out.how = kept.map(function(p) { return p.image; }).join(', '); } else {
			out.test = all.filter(function(x, i) { return i % 6 === 3; }); out.how = 'every sixth line';
		}
		all.filter(function(x) { return out.test.indexOf(x) < 0; }).forEach(function(x, i) { (i % 10 === 5 ? out.dev : out.train).push(x); });
		return out;
	}

	E.pickCanvases = pickCanvases; E.columnRows = columnRows; E.mainBlock = mainBlock; E.addPages = addPages; E.pageLines = pageLines;
	E.trainingLines = trainingLines; E.takeLines = takeLines; E.readingErrors = readingErrors; E.holdOut = holdOut;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
