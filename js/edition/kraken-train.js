/*
	edition/kraken-train.js - teaching Kraken a hand from the pages an editor has corrected, one page at a time: read a page,
	correct it, train, and read the next one with the new model. Kraken itself runs in cli/commands-kraken-train.mjs.
	Part of T3ED (thread3-edition.js).

	pickCanvases(canvases, spec)  -> the canvases of parseIIIFManifest asked for by label: '95-97, 101r'. Throws on a label
	                                 that is not there
	columnRows(lines, w, h, { rtl, area }) -> the written lines of a page with one main column and notes around it, as [{ b, p }],
	                                 from the pieces Kraken finds; null when no such column is seen. Rows of notes above and
	                                 below are still among them: mainBlock finds those once the page is read. With area, a box
	                                 the editor drew round one column of text, only what is in it counts, and it is never null
	boxRows(record, w, h, { rtl, lines }) -> the columns the editor set in Line boxes (project.lineBoxes[key]), in reading
	                                 order, as { columns: [[{ b, p }]], lines, areas }: a column with lines as they were set,
	                                 one that is only a text area from Kraken's lines in it. null when nothing was set by hand.
	                                 lines, those Kraken finds, tell how far under the middle of a box its letters stand
	placeByBoxes(page, record)    -> the page of pageLines with each line where Line boxes has it, or null when the two do not
	                                 have the same lines
	mainBlock(rows)               -> [first, last], the rows that are the main text. rows are { b, chars }. Notes in a smaller hand
	                                 are read at another density or less surely, so no known text is needed
	addPages(work, more, last)    -> the pages of one TEI text put after those of another, numbered on from last, or from the
	                                 highest page number of work
	pageLines(work, layout)       -> [{ page, image, width, height, lines }] with each line's id, text, raw markup, box, points,
	                                 baseline; layout gives the places when the text itself has none
	tiePages(project, work, layout) -> { work, pages, untied }: the pages of pageLines, and with them those whose lines have no
	                                 place of their own, as when a language model read them, placed by Line boxes column by
	                                 column. Their lines have ids in this work alone. untied: [{ image, key, page, lines, why }]
	untie(work)                   -> the work without those ids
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
	function cutTo(b, x0, x1) {
		var lo = Math.max(b[0][0], x0), hi = Math.min(b[b.length - 1][0], x1);
		return hi > lo ? [[lo, yAt(b, lo)]].concat(b.filter(function(q) { return q[0] > lo && q[0] < hi; }), [[hi, yAt(b, hi)]]) : null;
	}
	function columnRows(lines, w, h, opts) {
		var rtl = !!(opts && opts.rtl), box = opts && opts.area, flip = function(q) { return rtl ? [w - q[0], q[1]] : q; };
		var all = lines.map(function(l) { return l.b.map(flip).sort(function(a, b) { return a[0] - b[0]; }); }).filter(function(b) { return b.length > 1 && b[b.length - 1][0] - b[0][0] > w * .005; });
		var x1 = function(b) { return b[b.length - 1][0]; }, wide = function(b) { return x1(b) - b[0][0]; }, y = function(b) { return mean(b.map(function(q) { return q[1]; })); };
		var fit = function(q) { q = flip(q); return [Math.round(Math.min(w - 1, Math.max(0, q[0])) * 10) / 10, Math.round(Math.min(h - 1, Math.max(0, q[1])) * 10) / 10]; };
		// the main column: the start most of the long lines share
		var long = all.filter(function(b) { return wide(b) > .28 * w && wide(b) < .9 * w && y(b) > .08 * h && y(b) < .93 * h; }), near = w * .025;
		if (box) {
			box = rtl ? [w - box[2], box[1], w - box[0], box[3]] : box;
			all = all.map(function(b) { return cutTo(b, box[0], box[2]); }).filter(function(b) { return b && y(b) > box[1] && y(b) < box[3]; });
			long = all.filter(function(b) { return wide(b) > .5 * (box[2] - box[0]); });
		}
		if (long.length < (box ? 3 : 8)) return box ? loose() : null;
		var same = function(q) { return long.filter(function(b) { return Math.abs(b[0][0] - q[0][0]) < near; }).length; };
		var best = long.reduce(function(a, b) { return same(b) > same(a) ? b : a; }), good = long.filter(function(b) { return Math.abs(b[0][0] - best[0][0]) < near * 1.25; });
		if (good.length < (box ? 3 : 8)) return box ? loose() : null;
		var L = median(good.map(function(b) { return b[0][0]; })), R = median(good.map(x1)), slope = median(good.map(function(b) { return (b[b.length - 1][1] - b[0][1]) / wide(b); }));
		var level = function(b) { return mean(b.map(function(q) { return q[1] - slope * (q[0] - L); })); };
		var steps = good.map(level).sort(function(a, b) { return a - b; }).map(function(v, i, a) { return i ? v - a[i - 1] : 0; }).filter(function(d) { return d > .008 * h && d < .08 * h; }), pitch = median(steps);
		if (steps.length < (box ? 2 : 5)) return box ? loose() : null;
		// each piece cut to the column, so that a line run on into a note loses the note
		var out = w * .02, over = w * .05, parts = [];
		all.forEach(function(b) {
			var c = b[0][0] > R - out ? null : cutTo(b, L - out, R + over);
			if (c && wide(c) >= w * .016) parts.push(c);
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
			if (cover < (box ? .2 : .45) && (cover < .08 || first > L + near)) return;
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
		return full.map(function(r) { return strip(r.b, pitch); });
		function strip(row, pitch) {
			// tall enough for accents over the letters
			var p = row.map(function(q) { return [q[0], q[1] - pitch * .95]; }).concat(row.slice().reverse().map(function(q) { return [q[0], q[1] + pitch * .36]; }));
			return { b: row.map(fit).sort(function(a, b) { return a[0] - b[0]; }), p: p.map(fit) };
		}
		// too few lines in a text area to tell their spacing: each as it was found
		function loose() {
			var s = all.slice().sort(function(a, b) { return y(a) - y(b); }), gaps = s.slice(1).map(function(b, i) { return y(b) - y(s[i]); }).filter(function(d) { return d > .008 * h; });
			return s.map(function(b) { return strip(b, Math.min(gaps.length ? median(gaps) : h * .03, h * .05)); });
		}
	}
	function boxRows(rec, w, h, opts) {
		var rtl = !!(opts && opts.rtl), found = opts && opts.lines || [], kx = w / (rec && rec.width || w), ky = h / (rec && rec.height || h), sum = { columns: [], lines: 0, areas: 0 };
		if (!rec || rec.asked) return null;
		// a line's course is the middle of its strip; Kraken's baseline runs under the letters
		var cols = (rec.columns || []).filter(function(c) { return c.lines && c.lines.length || c.drawn; }).map(function(c) {
			return { box: [c.box[0] * kx, c.box[1] * ky, c.box[2] * kx, c.box[3] * ky], drawn: c.drawn, lines: (c.lines || []).map(function(l) {
				var m = l[4] && l[4].mid && l[4].mid.length > 1 ? l[4].mid : [[l[0], (l[1] + l[3]) / 2], [l[2], (l[1] + l[3]) / 2]];
				return { mid: m.map(function(q) { return [q[0] * kx, q[1] * ky]; }), half: (l[4] && l[4].half || (l[3] - l[1]) / 2) * ky };
			}) };
		}).sort(function(a, b) { return (a.box[0] - b.box[0]) * (rtl ? -1 : 1); });
		if (!cols.length) return null;
		var down = [];
		cols.forEach(function(c) { c.lines.forEach(function(l) {
			found.forEach(function(f) {
				var x0 = Math.max(f.b[0][0], l.mid[0][0]), x1 = Math.min(f.b[f.b.length - 1][0], l.mid[l.mid.length - 1][0]), x = (x0 + x1) / 2;
				if (x1 - x0 < .3 * (l.mid[l.mid.length - 1][0] - l.mid[0][0])) return;
				var d = (yAt(f.b, x) - yAt(l.mid, x)) / l.half;
				if (d > -.2 && d < .8) down.push(d);
			});
		}); });
		var dy = down.length > 2 ? Math.min(.6, Math.max(0, median(down))) : .3, fit = function(q) { return [Math.round(Math.min(w - 1, Math.max(0, q[0])) * 10) / 10, Math.round(Math.min(h - 1, Math.max(0, q[1])) * 10) / 10]; };
		cols.forEach(function(c) {
			if (!c.lines.length) { sum.areas++; sum.columns.push(columnRows(found, w, h, { rtl: rtl, area: c.box })); return; }
			sum.lines += c.lines.length;
			sum.columns.push(c.lines.slice().sort(function(a, b) { return mean(a.mid.map(function(q) { return q[1]; })) - mean(b.mid.map(function(q) { return q[1]; })); }).map(function(l) {
				var at = function(k) { return function(q) { return fit([q[0], q[1] + k * l.half]); }; };
				return { b: l.mid.map(at(dy)), p: l.mid.map(at(-1)).concat(l.mid.slice().reverse().map(at(1))) };
			}));
		});
		return sum;
	}
	function placeByBoxes(page, rec) {
		var pts = function(s) { return s.split(' ').map(function(q) { return q.split(',').map(Number); }); }, str = function(p) { return p.map(function(q) { return q.join(','); }).join(' '); };
		if (!rec || (rec.columns || []).some(function(c) { return !c.lines || !c.lines.length; })) return null;
		var r = boxRows(rec, page.width, page.height, { lines: page.lines.filter(function(l) { return l.baseline; }).map(function(l) { return { b: pts(l.baseline) }; }) }), rows = r ? [].concat.apply([], r.columns) : [], left = rows.slice();
		if (!rows.length || rows.length !== page.lines.length) return null;
		// each line of the text must have one box, and that box no other
		var got = page.lines.map(function(l) {
			var x = (l.box[0] + l.box[2]) / 2, y = l.baseline ? yAt(pts(l.baseline), x) : (l.box[1] + l.box[3]) / 2, best = null;
			left.forEach(function(q) { if (x < q.b[0][0] || x > q.b[q.b.length - 1][0]) return; var d = Math.abs(yAt(q.b, x) - y), high = q.p[q.p.length - 1][1] - q.p[0][1]; if (d < high * .5 && (!best || d < best.d)) best = { q: q, d: d }; });
			if (best) left.splice(left.indexOf(best.q), 1);
			return best && best.q;
		});
		return got.every(Boolean) ? Object.assign({}, page, { placed: true, lines: page.lines.map(function(l, i) { return Object.assign({}, l, { points: str(got[i].p), baseline: str(got[i].b) }); }) }) : null;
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

	function lastPage(work) {
		var last = 0;
		work.replace(/\bpage-(\d+)\b/g, function(m, n) { last = Math.max(last, +n); return m; });
		(work.match(/<pb\b[^>]*\bn="\d+"/g) || []).forEach(function(t) { last = Math.max(last, +/\bn="(\d+)"/.exec(t)[1]); });
		return last;
	}
	function addPages(work, more, last) {
		if (last == null) last = lastPage(work);
		more = more.replace(/<[^>]+>/g, function(t) { return t.replace(/\bpage-(\d+)(?=[-"\s])/g, function(m, n) { return 'page-' + (+n + last); }).replace(/^(<pb\b[^>]*\bn=")(\d+)"/, function(m, a, n) { return a + (+n + last) + '"'; }); });
		var part = function(xml, name) { var m = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*)</' + name + '>').exec(xml); return m && m[1]; };
		var put = function(xml, name, text) { var i = xml.lastIndexOf('</' + name + '>'); return xml.slice(0, i) + text + xml.slice(i); }, done = 0;
		['facsimile', 'body'].forEach(function(name) {
			var a = part(work, name), b = part(more, name);
			// a layout a language model wrote has no places on the image yet
			if (name === 'facsimile' && a == null && b != null && !/<lb\b/.test(work)) { work = work.replace(/\s+$/, '') + '\n<facsimile>\n' + b.trim() + '\n</facsimile>'; done++; return; }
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
		// a note or a running head can hold line breaks of its own: those are not lines of the text
		work = work.replace(/<(note|fw)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/\1>/g, '');
		return layoutPagesOf(fac + work).map(function(s, i) { return { page: i + 1, image: s.image, width: s.width, height: s.height, lines: s.lines }; });
	}
	function tiePages(project, work, layout) {
		var known = pageLines(work, layout), have = {}, lb = project.lineBoxes || {}, keys = [], untied = [], sur = '', list = [], cur = null, k = -1;
		known.forEach(function(g) { g.lines.forEach(function(l) { have[l.id] = 1; }); });
		(project.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (im.url) keys.push(m.id + '/' + im.name); }); });
		var start = function(t) { cur = { k: ++k, tag: t, n: (/\bn="([^"]*)"/.exec(t) || [])[1] || '', cols: [], fresh: true, own: false, placed: false }; list.push(cur); };
		work = work.replace(/<facsimile\b[\s\S]*?<\/facsimile>|<(note|fw)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<(pb|cb|lb)\b[^>]*>/g, function(t, a, name) {
			if (name === 'pb') start(t);
			else if (name === 'cb') { if (cur) cur.fresh = true; }
			else if (name === 'lb') {
				if (!cur) start('');
				var f = /\bfacs="#?([^"]*)"/.exec(t);
				if (f) { cur.own = true; if (have[f[1]]) cur.placed = true; return t; }
				if (cur.fresh) { cur.cols.push([]); cur.fresh = false; }
				var c = cur.cols[cur.cols.length - 1], id = 'tied-' + (cur.k + 1) + '-' + cur.cols.length + '-' + (c.length + 1);
				c.push(id);
				return t.replace(/\s*(\/?)>$/, ' facs="#' + id + '"$1>');
			}
			return t;
		});
		// a page with places of its own stays as it was read
		list = list.filter(function(g) { return !g.placed && (g.own || g.cols.length); });
		list.forEach(function(g) {
			var facs = (/\bfacs="([^"]*)"/.exec(g.tag) || [])[1] || '', named = keys.filter(function(q) { return q === facs || q.split('/').pop() === facs; }), of = E.imageOfPage(project, g.n);
			g.can = named.concat(of && named.indexOf(of) < 0 ? [of] : []); g.key = g.can.filter(function(q) { return lb[q]; })[0] || g.can[0];
		});
		list.forEach(function(g) {
			var key = g.key, name = key ? key.slice(key.indexOf('/') + 1) : '', rec = lb[key], n = g.cols.map(function(c) { return c.length; }), total = n.reduce(function(s, x) { return s + x; }, 0);
			var no = function(why) { untied.push({ image: name, key: key || '', keys: g.can, page: g.n, lines: total, why: why }); };
			if (g.own) return no('its lines point to places that are not in Layout');
			if (!key) return no('no page image goes with it');
			if (list.some(function(q) { return q !== g && q.key === key; }) || known.some(function(q) { return q.image === name; })) return no('two pages of the text go with this image');
			if (!rec || !E.lineCount(rec)) return no('its lines are not marked in Line boxes');
			if (rec.asked) return no('its line boxes are a model\u2019s, and nobody has looked at them: open Line boxes, set right what is wrong, and save');
			var box = rec.columns.map(function(c) { return (c.lines || []).length; });
			if (box.join() !== n.join()) return no('the text has ' + n.join(' + ') + ' lines and Line boxes ' + box.join(' + '));
			sur += '<surface xml:id="tied-' + (g.k + 1) + '" ulx="0" uly="0" lrx="' + rec.width + '" lry="' + rec.height + '"><graphic url="' + esc(name) + '"/>';
			rec.columns.forEach(function(c, i) {
				boxRows({ width: rec.width, height: rec.height, columns: [c] }, rec.width, rec.height).columns[0].forEach(function(r, j) {
					var str = function(p) { return p.map(function(q) { return q.join(','); }).join(' '); }, xs = r.p.map(function(q) { return q[0]; }), ys = r.p.map(function(q) { return q[1]; });
					sur += '<zone xml:id="' + g.cols[i][j] + '" ulx="' + Math.min.apply(null, xs) + '" uly="' + Math.min.apply(null, ys) + '" lrx="' + Math.max.apply(null, xs) + '" lry="' + Math.max.apply(null, ys) + '" points="' + str(r.p) + '"><zone type="baseline" points="' + str(r.b) + '"/></zone>';
				});
			});
			sur += '</surface>';
		});
		var got = sur ? pageLines(work.replace(/<facsimile\b[\s\S]*?<\/facsimile>/g, ''), '<facsimile>' + sur + '</facsimile>') : [];
		got.forEach(function(g) { var q = list.filter(function(x) { return x.cols[0] && x.cols[0][0] === g.lines[0].id; })[0]; g.key = q.key; g.keys = q.can; g.tied = true; });
		var at = function(g) { return work.indexOf('facs="#' + g.lines[0].id + '"'); };
		return { work: work, untied: untied, pages: known.concat(got).sort(function(a, b) { return at(a) - at(b); }).map(function(g, i) { g.page = i + 1; return g; }) };
	}
	function untie(work) { return work.replace(/\s+facs="#tied-\d+-\d+-\d+"/g, ''); }
	var LEFT = [[/<gap\b/, 'lost letters'], [/<(unclear|damage)\b/, 'doubtful letters'], [/<supplied\b/, 'supplied letters'], [/<(add|del|subst|surplus)\b/, 'a correction in the manuscript'], [/<space\b/, 'a space mark'], [/<g\b[^>]*\/>/, 'a sign that is named, not written out'], [/\brend="dropcap"/, 'a large initial apart from its line']];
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
		var changes = [], held = [], gone = [], want = {}, later = [];
		lines.forEach(function(l) { want[l.id] = l; });
		var xml = work.replace(/(<lb\b[^>]*\bfacs="#([^"]+)"[^>]*>)((?:<(?:note|fw)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/(?:note|fw)>|[\s\S])*?)(?=\s*(?:<lb\b|<pb\b|<cb\b|<\/ab>|<\/p>|<\/div>|<\/body>|$))/g, function(all, lb, id, raw) {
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
			if (!bare) { later.push({ id: id, was: was, text: text }); return all; }
			raw.replace(/\bfacs="#([^"]+)"/g, function(m, w) { gone.push(w); return m; });
			changes.push({ id: id, was: was, text: text });
			return lb + esc(text);
		});
		// a line with markup: the words and letters that stay keep theirs
		later.forEach(function(c) {
			var at = xml.search(new RegExp('<lb\\b[^>]*\\bfacs="#' + c.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"')), from = xml.indexOf('>', at) + 1, l = E.settleLines(xml).filter(function(x) { return x.start === from; })[0];
			var same = l && l.words.map(function(w) { return w.text; }).join(' ').normalize('NFC') === c.was.normalize('NFC'), r = same && c.text ? E.correctLine(xml, l, c.text) : null;
			if (!r || r.error) { held.push({ id: c.id, text: c.text, why: 'the change falls on other markup: make it in the browser' }); return; }
			xml = r.xml; gone = gone.concat(r.zones); changes.push({ id: c.id, was: c.was, text: c.text });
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

	E.pickCanvases = pickCanvases; E.columnRows = columnRows; E.mainBlock = mainBlock; E.boxRows = boxRows; E.placeByBoxes = placeByBoxes; E.addPages = addPages; E.lastPage = lastPage; E.pageLines = pageLines; E.tiePages = tiePages; E.untie = untie;
	E.trainingLines = trainingLines; E.takeLines = takeLines; E.readingErrors = readingErrors; E.asWritten = plain; E.readingUnits = units; E.holdOut = holdOut;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
