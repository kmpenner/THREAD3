/*
	edition/kraken.js - what THREAD3 does around Kraken, without Kraken itself:
	which model suits a language, how the lines it finds are put in reading
	order, and how its reading becomes a PAGE file that importTEI takes in.
	cli/commands-kraken.mjs runs Kraken between the two. Part of T3ED
	(thread3-edition.js).

	KRAKEN_MODELS                 -> [{ name, file, doi, title, langs, note, lines, print }], the models THREAD3 suggests. None
	                                 is bundled. lines names the model that finds lines for the same books (its own entry
	                                 has finds: 'lines'); print names the model for printed books in that language
	krakenModel(language)         -> the one suggested for a language
	arrangeLines(lines, w, h, { rtl }) -> { columns, outside, split, initials, apart }: lines are { b: baseline, p: outline, t: type },
	                                 points in pixels. columns are in reading order, each with its lines from the top.
	                                 A line run across two columns is cut in two (split counts them). outside are the
	                                 lines that do not belong to the text block: folio numbers, notes, a library's footer.
	                                 initials are large initials found apart from their lines. apart is what a finder that
	                                 knows line types lets us keep out of the text, [{ role, lines }]: apparatus, margin,
	                                 header, footer
	krakenPAGE(pages)             -> PAGE XML; pages are [{ image, w, h, columns, apart }], each line with chars, a list of
	                                 [character, confidence, x0, x1] in reading order. A word is as sure as its least
	                                 sure letter. On a page with an apparatus, the verse numbers beside the text become
	                                 marginal notes
*/
(function(E) {
	'use strict';
	function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function median(a) { a = a.slice().sort(function(x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; }

	var KRAKEN_MODELS = [
		{ name: 'ppocr', file: 'medium.safetensors', doi: '10.5281/zenodo.21788410', title: 'PP-OCRv6 (medium)', langs: /hebrew|aramaic|yiddish|^(he|heb|hbo|arc|yi|yid|jpa)\b/i, note: 'many scripts, print and handwriting' },
		{ name: 'biblia', file: 'BiblIA_01.mlmodel', doi: '10.5281/zenodo.5468286', title: 'BiblIA: medieval Hebrew manuscripts', note: 'medieval Hebrew hands' },
		{ name: 'catmus', file: 'catmus-medieval-1.6.0.mlmodel', doi: '10.5281/zenodo.21488839', title: 'CATMuS Medieval 1.6', langs: /latin|french|occitan|castilian|spanish|catalan|italian|^(la|lat|fr|fro|frm|oc|pro|es|osp|ca|it)\b/i, note: 'medieval Latin and Romance; round and long s are not told apart' },
		{ name: 'greekNFC', file: 'greek_minuscule_s9-12_NFC.mlmodel', doi: '10.5281/zenodo.15838142', title: 'Greek minuscule, 9th to 12th century', langs: /greek|^(grc|el|gre|gkm)\b/i, note: 'minuscule only: expect a poor reading of majuscule', print: 'greekPrint' },
		{ name: 'ethiopic', file: 'pp-ocrv6-ethiopic.safetensors', doi: '10.5281/zenodo.22757232', title: 'PP-OCRv6 Ethiopic', langs: /ethiopic|ge.?ez|amharic|tigrinya|^(gez|am|amh|ti|tir)\b/i, note: 'Ethiopic manuscripts and print' },
		{ name: 'greekPrint', file: 'CLLG - 3.safetensors', doi: '10.5281/zenodo.23999544', title: 'CLLG Polytonic Greek 3', note: 'printed editions, with ligatures, and Latin in the same line; not for manuscripts', lines: 'greekPrintLines' },
		{ name: 'greekPrintLines', file: 'cllg-combined.safetensors', doi: '10.5281/zenodo.24077353', title: 'CLLG Ancient Greek printed edition segmentation', note: 'finds the lines of printed Greek editions; its part for page regions needs the dfine-kraken add-on, and is left out without it', finds: 'lines' }
	];
	function krakenModel(language) {
		var l = String(language || '').trim();
		return KRAKEN_MODELS.filter(function(m) { return m.langs && m.langs.test(l); })[0] || KRAKEN_MODELS[0];
	}

	// the part of an outline on one side of x = at
	function clip(p, at, left) {
		var out = [], ok = function(q) { return left ? q[0] <= at : q[0] >= at; };
		p.forEach(function(a, i) {
			var b = p[(i + 1) % p.length];
			if (ok(a)) out.push(a);
			if (ok(a) !== ok(b)) out.push([at, a[1] + (b[1] - a[1]) * (at - a[0]) / (b[0] - a[0])]);
		});
		return out;
	}
	function yAt(b, x) {
		if (x <= b[0][0]) return b[0][1];
		for (var i = 1; i < b.length; i++) if (x <= b[i][0]) return b[i - 1][1] + (b[i][1] - b[i - 1][1]) * (x - b[i - 1][0]) / ((b[i][0] - b[i - 1][0]) || 1);
		return b[b.length - 1][1];
	}
	function make(b, p) {
		b = b.slice().sort(function(q, r) { return q[0] - r[0]; });
		return { b: b, p: p, x0: b[0][0], x1: b[b.length - 1][0], w: b[b.length - 1][0] - b[0][0], y: yAt(b, (b[0][0] + b[b.length - 1][0]) / 2) };
	}
	function overlap(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0); }

	/*
		The text columns, as spans of x: where many lines stand one below
		another. A marginal note or folio number has too few lines to make a
		column, and neither does a line that crosses the gutter fill it.
	*/
	function spans(all, w) {
		var N = 400, cover = new Array(N + 1).fill(0), top, out = [], open = null, i;
		all.forEach(function(l) { for (var k = Math.max(0, Math.ceil(l.x0 / w * N)); k <= Math.min(N, Math.floor(l.x1 / w * N)); k++) cover[k]++; });
		top = Math.max.apply(null, cover);
		for (i = 0; i <= N + 1; i++) {
			if (i <= N && cover[i] > Math.max(0, top * .12)) { if (open == null) open = i; } else if (open != null) { out.push([open / N * w, (i - 1) / N * w]); open = null; }
		}
		var count = function(s) { return all.filter(function(l) { return overlap(l.x0, l.x1, s[0], s[1]) > .4 * (s[1] - s[0]); }).length; }, n = out.map(count), most = Math.max.apply(null, n);
		var widest = Math.max.apply(null, out.map(function(s) { return s[1] - s[0]; }));
		return out.filter(function(s, k) { return n[k] >= most * .25 && s[1] - s[0] > widest * .25; });
	}

	function once(lines) {
		// a finder that sorts lines by type can find one line twice, as two types: the longer stays
		var twice = function(a, b) {
			var x0 = a.b[0][0], x1 = a.b[a.b.length - 1][0], mid = (x0 + x1) / 2, ys = b.p.map(function(q) { return q[1]; }), len = b.b[b.b.length - 1][0] - b.b[0][0];
			return a !== b && a.t !== b.t && (x1 - x0 < len || (x1 - x0 === len && lines.indexOf(a) > lines.indexOf(b)))
				&& overlap(x0, x1, b.b[0][0], b.b[b.b.length - 1][0]) > .8 * (x1 - x0)
				&& Math.abs(yAt(a.b, mid) - yAt(b.b, mid)) < .3 * (Math.max.apply(null, ys) - Math.min.apply(null, ys));
		};
		return lines.filter(function(a) { return !lines.some(function(b) { return twice(a, b); }); });
	}
	function arrangeLines(lines, w, h, opts) {
		lines = once(lines);
		var is = function(re) { return function(l) { return re.test(l.t || ''); }; }, note = is(/margin/i), app = is(/apparat/i);
		var apart = [], put = function(role, ls) { if (ls.length) apart.push({ role: role, lines: ls.map(function(l) { return { b: l.b, p: l.p }; }) }); };
		var mid = function(l) { return yAt(l.b, (l.b[0][0] + l.b[l.b.length - 1][0]) / 2); }, wide = function(l) { return l.b[l.b.length - 1][0] - l.b[0][0]; };
		put('margin', lines.filter(note).sort(function(a, b) { return mid(a) - mid(b); }));
		var rest = lines.filter(function(l) { return !note(l); }).sort(function(a, b) { return mid(a) - mid(b); }), cut = 0, best = Infinity, all = 0;
		// the apparatus stands below the text: cut where the fewest words lie on the wrong side by their type
		var cost = rest.reduce(function(n, l) { all += wide(l); return n + (app(l) ? 0 : wide(l)); }, 0);
		for (var i = 0; i <= rest.length; i++) {
			if (cost < best) { best = cost; cut = i; }
			if (i < rest.length) cost += (app(rest[i]) ? 1 : -1) * wide(rest[i]);
		}
		if (!rest.some(app) || !cut || cut === rest.length || best > all * .2) return Object.assign(textLines(rest, w, h, opts), { apart: apart });
		// a short line of another type under the last of the apparatus is the foot of the page
		var last = rest.length;
		while (last > cut + 1 && !app(rest[last - 1]) && wide(rest[last - 1]) < w * .5) last--;
		put('footer', rest.slice(last));
		var text = rest.slice(0, cut), foot = textLines(rest.slice(cut, last), w, h, Object.assign({}, opts, { keepAll: true }));
		// a printed page's top row, short pieces far apart (a title and a number), is its running head
		var tall = median(text.map(function(l) { var ys = l.p.map(function(q) { return q[1]; }); return Math.max.apply(null, ys) - Math.min.apply(null, ys); }));
		var top = text.filter(function(l) { return mid(l) - mid(text[0]) < tall * .5; }).sort(function(a, b) { return a.b[0][0] - b.b[0][0]; });
		if (top.length > 1 && top.length < text.length && top.every(function(l, k) { return wide(l) < w * .5 && (!k || l.b[0][0] - top[k - 1].b[top[k - 1].b.length - 1][0] > w * .12); })) {
			text = text.filter(function(l) { return top.indexOf(l) < 0; });
			put('header', top);
		}
		var out = textLines(text, w, h, opts), notes = [].concat.apply([], foot.columns), end = notes.length ? Math.max.apply(null, notes.map(mid)) : h;
		put('header', out.outside.filter(function(l) { return mid(l) < mid(text[0]) + tall; }));
		put('margin', out.outside.filter(function(l) { return mid(l) >= mid(text[0]) + tall; }).concat(foot.outside.filter(function(l) { return mid(l) <= end; })));
		put('apparatus', notes);
		put('footer', foot.outside.filter(function(l) { return mid(l) > end; }));
		return Object.assign(out, { outside: [], apart: apart });
	}
	function textLines(lines, w, h, opts) {
		var rtl = !!(opts && opts.rtl), split = 0, initials = [], outside = [];
		var all = lines.map(function(l) { return make(l.b, l.p); }).filter(function(l) { return l.w > w * .004; });
		if (!all.length) return { columns: [], outside: [], split: 0, initials: [] };
		var cols = spans(all, w).map(function(s) { return { s: s, lines: [] }; });
		var into = function(l, c) { return overlap(l.x0, l.x1, c.s[0], c.s[1]); };
		// where each column's own lines lie, to tell a line run together from a heading over both columns
		cols.forEach(function(c) { c.own = all.filter(function(l) { return into(l, c) > .6 * l.w && into(l, c) > .4 * (c.s[1] - c.s[0]); }).map(function(l) { return l.y; }); });
		for (var i = 0; i + 1 < cols.length; i++) {
			var L = cols[i], R = cols[i + 1], cut = (L.s[1] + R.s[0]) / 2, next = [];
			all.forEach(function(l) {
				var amid = [L, R].every(function(c) { return c.own.some(function(y) { return y < l.y; }) && c.own.some(function(y) { return y > l.y; }); });
				if (!amid || into(l, L) < .15 * (L.s[1] - L.s[0]) || into(l, R) < .15 * (R.s[1] - R.s[0])) { next.push(l); return; }
				var y = yAt(l.b, cut);
				next.push(make(l.b.filter(function(q) { return q[0] < cut; }).concat([[cut, y]]), clip(l.p, cut, true)), make([[cut, y]].concat(l.b.filter(function(q) { return q[0] > cut; })), clip(l.p, cut, false)));
				split++;
			});
			all = next;
		}
		all.forEach(function(l) {
			var best = cols.slice().sort(function(a, b) { return into(l, b) - into(l, a); })[0];
			if (best && into(l, best) > .5 * Math.min(l.w, best.s[1] - best.s[0])) best.lines.push(l); else outside.push(l);
		});
		cols.forEach(function(c) {
			var wide = c.s[1] - c.s[0], mid = (c.s[0] + c.s[1]) / 2, full = c.lines.filter(function(l) { return l.w > wide * .6; });
			var slope = median(full.map(function(l) { return (l.b[l.b.length - 1][1] - l.b[0][1]) / l.w; }));
			c.lines.forEach(function(l) { l.level = l.y + slope * (mid - (l.x0 + l.x1) / 2); });
			c.lines.sort(function(a, b) { return a.level - b.level; });
			var steps = full.map(function(l) { return l.level; }).sort(function(a, b) { return a - b; }).map(function(y, k, a) { return k ? y - a[k - 1] : 0; }).filter(function(d) { return d > 4; }), pitch = median(steps) || h;
			// a mark no wider than a letter or so at the start of a line is its large initial, which Kraken reads badly
			// and as a line of its own; anything wider is the line's first word
			c.lines = c.lines.filter(function(l) {
				var start = rtl ? l.x1 > c.s[1] - wide * .15 : l.x0 < c.s[0] + wide * .15;
				if (opts && opts.keepAll || l.w > Math.min(wide * .12, pitch * 1.6) || !start || !c.lines.some(function(m) { return m !== l && m.w > wide * .3 && Math.abs(m.level - l.level) < pitch * .6; })) return true;
				initials.push(l); return false;
			});
			// the pieces of one line stand side by side at one height: they go by place, not by a pixel's difference in height
			var rows = [];
			c.lines.forEach(function(l) {
				var row = rows[rows.length - 1];
				if (row && l.level - row[0].level < pitch * .4 && row.every(function(m) { return overlap(l.x0, l.x1, m.x0, m.x1) < .2 * Math.min(l.w, m.w); })) row.push(l);
				else rows.push([l]);
			});
			c.lines = [].concat.apply([], rows.map(function(row) { return row.sort(function(a, b) { return rtl ? b.x1 - a.x1 : a.x0 - b.x0; }); }));
			// a few lines far below or above the rest are not the text: a folio number, a catchword, the library's footer
			var groups = [];
			c.lines.forEach(function(l, k) { if (!k || l.level - c.lines[k - 1].level > pitch * 4) groups.push([]); groups[groups.length - 1].push(l); });
			var most = Math.max.apply(null, groups.map(function(g) { return g.length; }).concat(0));
			c.lines = [];
			groups.forEach(function(g) { if (g.length >= most * .25) c.lines = c.lines.concat(g); else outside = outside.concat(g); });
		});
		cols = cols.filter(function(c) { return c.lines.length; });
		if (rtl) cols.reverse();
		var bare = function(l) { return { b: l.b, p: l.p }; };
		return { columns: cols.map(function(c) { return c.lines.map(bare); }), outside: outside.map(bare), split: split, initials: initials.map(bare) };
	}

	function points(a) { return a.map(function(q) { return Math.max(0, Math.round(q[0])) + ',' + Math.max(0, Math.round(q[1])); }).join(' '); }
	function wordsOf(l) {
		var out = [], cur = null;
		(l.chars || []).forEach(function(c) {
			if (/\s/.test(c[0])) { cur = null; return; }
			if (!cur) out.push(cur = { text: '', conf: 1, x0: Infinity, x1: -Infinity });
			cur.text += c[0]; cur.conf = Math.min(cur.conf, c[1]); cur.x0 = Math.min(cur.x0, c[2], c[3]); cur.x1 = Math.max(cur.x1, c[2], c[3]);
		});
		return out;
	}
	/*
		Verse numbers printed beside the text are read as part of the line. In
		print every full line ends at the same edge, so a short word at a line's
		end that starts beyond the last long word of all the lines around it is
		not text. The same holds at the start.
	*/
	function sideNumbers(col) {
		var words = col.map(function(l) {
			var out = [], cur = null;
			(l.chars || []).forEach(function(c, i) {
				if (/\s/.test(c[0])) { cur = null; return; }
				if (!cur) out.push(cur = { i: i, n: 0, letters: 0, x0: Infinity, x1: -Infinity });
				cur.n++; if (/[\p{L}]/u.test(c[0])) cur.letters++; cur.x0 = Math.min(cur.x0, c[2], c[3]); cur.x1 = Math.max(cur.x1, c[2], c[3]);
			});
			return out;
		}), notes = [];
		var texts = col.map(function(l, k) {
			var near = [].concat.apply([], words.slice(Math.max(0, k - 4), k + 5)).filter(function(a) { return a.letters > 3; });
			if (near.length < 6 || words[k].length < 2) return l;
			var lo = Math.min.apply(null, near.map(function(a) { return a.x0; })), hi = Math.max.apply(null, near.map(function(a) { return a.x1; }));
			var off = words[k].filter(function(a, j, all) { return (j === 0 || j === all.length - 1) && a.n < 4 && (a.x0 > hi || a.x1 < lo); });
			if (!off.length) return l;
			var chars = l.chars.slice(), box = l.p, line = l.b;
			off.forEach(function(a) {
				var right = a.x0 > hi, at = right ? (hi + a.x0) / 2 : (lo + a.x1) / 2, y = yAt(line, at);
				var side = function(b, left) { return left ? b.filter(function(q) { return q[0] < at; }).concat([[at, y]]) : [[at, y]].concat(b.filter(function(q) { return q[0] > at; })); };
				notes.push({ b: side(line, !right), p: clip(box, at, !right), chars: l.chars.slice(a.i, a.i + a.n) });
				line = side(line, right); box = clip(box, at, right);
				for (var i = a.i; i < a.i + a.n; i++) chars[i] = null;
			});
			return Object.assign({}, l, { b: line, p: box, chars: chars.filter(Boolean) });
		});
		return { lines: texts, notes: notes };
	}
	var ZONE = { apparatus: 'ApparatusZone', margin: 'MarginTextZone', header: 'RunningTitleZone', footer: 'FooterZone', pageNum: 'NumberingZone' };
	function zonesOf(pg) {
		var apart = pg.apart || [], app = apart.some(function(a) { return a.role === 'apparatus'; });
		var body = pg.columns.map(function(c) { return app ? sideNumbers(c) : { lines: c, notes: [] }; });
		var text = function(l) { return wordsOf(l).map(function(w) { return w.text; }).join(''); }, num = function(l) { return /^\p{N}{1,4}$/u.test(text(l)); };
		// one page number a page: with one at the foot, a number at the head is a chapter or verse
		var footed = apart.some(function(a) { return a.role === 'footer' && a.lines.some(num); }), out = [], late = [];
		apart.concat([{ role: 'margin', lines: [].concat.apply([], body.map(function(c) { return c.notes; })) }]).forEach(function(a) {
			if (!a.lines.length) return;
			if (a.role === 'apparatus' || a.role === 'margin') { (a.role === 'margin' ? out : late).push(a); return; }
			a.lines.forEach(function(l) { (a.role === 'header' ? out : late).push({ role: num(l) && (a.role === 'footer' || !footed) ? 'pageNum' : a.role, lines: [l] }); });
		});
		return out.concat(body.map(function(c) { return { lines: c.lines }; }), late);
	}
	function krakenPAGE(pages) {
		return '<?xml version="1.0" encoding="UTF-8"?>\n<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15">\n' + pages.map(function(pg, n) {
			return '<Page imageFilename="' + esc(pg.image) + '" imageWidth="' + pg.w + '" imageHeight="' + pg.h + '">\n' + zonesOf(pg).map(function(z, c) {
				var col = z.lines, id = 'p' + (n + 1) + 'c' + (c + 1), all = [].concat.apply([], col.map(function(l) { return l.p; })), xs = all.map(function(q) { return q[0]; }), ys = all.map(function(q) { return q[1]; });
				var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
				return '<TextRegion id="' + id + '"' + (z.role ? ' custom="structure {type:' + ZONE[z.role] + ';}"' : '') + '><Coords points="' + points([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) + '"/>\n' + col.map(function(l, k) {
					var words = wordsOf(l);
					return '<TextLine id="' + id + 'l' + (k + 1) + '"><Coords points="' + points(l.p) + '"/><Baseline points="' + points(l.b) + '"/>' + words.map(function(w) {
						var part = clip(clip(l.p, w.x1, true), w.x0, false).map(function(q) { return q[1]; }), t = Math.min.apply(null, part), b = Math.max.apply(null, part);
						return '<Word>' + (part.length && w.x1 > w.x0 ? '<Coords points="' + points([[w.x0, t], [w.x1, t], [w.x1, b], [w.x0, b]]) + '"/>' : '') + '<TextEquiv conf="' + w.conf.toFixed(3) + '"><Unicode>' + esc(w.text) + '</Unicode></TextEquiv></Word>';
					}).join('') + '<TextEquiv><Unicode>' + esc(words.map(function(w) { return w.text; }).join(' ')) + '</Unicode></TextEquiv></TextLine>';
				}).join('\n') + '\n</TextRegion>';
			}).join('\n') + '\n</Page>';
		}).join('\n') + '\n</PcGts>\n';
	}

	E.KRAKEN_MODELS = KRAKEN_MODELS;
	E.krakenModel = krakenModel;
	E.arrangeLines = arrangeLines;
	E.krakenPAGE = krakenPAGE;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
