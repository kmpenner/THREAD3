/*
	edition/known-text.js - a transcription that exists already, laid against a rough reading of the pages line by line, so
	that each line gets its stretch of it. The commands are in cli/commands-kraken-match.mjs.
	Part of T3ED (thread3-edition.js).

	knownText(source)             -> the text of a TEI file, or of a plain one without its verse numbers, as it stands on the page.
	                                 U+E000 stands wherever the source has lost, doubtful, supplied or corrected
	                                 letters, and U+E001 where it begins a new line
	matchKnown(lines, known, { marks }) -> { lines: [{ id, text, like, why }], from, to, like, chance, fits }: lines are { id, text }
	                                 as they were read. text is null for a line with no place in the known text. why says what
	                                 a person must look at. like is the share of letters read alike, and chance what the same
	                                 reading back to front reaches; fits is false when the two are too close. With marks false
	                                 the accents of the known text are left out
*/
(function(E) {
	'use strict';
	var HOLE = '\ue000', BREAK = '\ue001', SAME = { '\u03c2': '\u03c3', '\u03f2': '\u03c3', '\u017f': 's', v: 'u', j: 'i', '\u05da': '\u05db', '\u05dd': '\u05de', '\u05df': '\u05e0', '\u05e3': '\u05e4', '\u05e5': '\u05e6' };
	// what a line that is not in the known text costs for each letter: less than a chance likeness, more than a bad reading
	var SKIP = .68, JUMP = 5, STEP = .25, SURE = 1.5;

	function knownText(source) {
		var s = String(source || '').replace(/^\ufeff/, '');
		if (!/<(TEI|text|body|div|ab|p)\b[^>]*>/.test(s)) return s.replace(/\[[^\]]*\]/g, HOLE).replace(/\b\d+(?:[:.,]\d+)*\b[.:]?/g, ' ').replace(/\s+/g, ' ').trim();
		s = s.replace(/<!DOCTYPE[\s\S]*?\]>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, '').replace(/&(?!amp;|lt;|gt;|quot;|apos;|#)\w+;/g, '').replace(/<(teiHeader|facsimile|note|fw)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/\1>/g, ' ');
		// of several readings, the one of the first hand
		s = s.replace(/<app\b[^>]*>([\s\S]*?)<\/app>/g, function(t, a) {
			var r = a.match(/<(lem|rdg)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/\1>|<(?:lem|rdg)\b[^>]*\/>/g) || [];
			return HOLE + (r.filter(function(x) { return /^<rdg\b[^>]*\btype="orig"/.test(x); })[0] || r[0] || '').replace(/^<[^>]*>|<\/(lem|rdg)>$/g, '');
		});
		// a line drawn over the letters, as over the sacred names, is visible on the page
		s = s.replace(/<hi\b[^>]*\brend="[^"]*overline[^"]*"[^>]*>([^<]*)<\/hi>/g, function(t, a) { return a.normalize('NFD').replace(/\p{L}\p{M}*/gu, '$&\u0305').normalize('NFC'); });
		s = s.replace(/<(supplied|add|surplus)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/\1>/g, HOLE).replace(/<(gap|unclear|damage|del|subst|space|supplied)\b[^>]*>/g, HOLE).replace(/<\/(?:w|pc)>\s*(<(?:lb|cb|pb)\b[^>]*>\s*)*(?=<(?:w|app|ab|seg)\b|\ue000)/g, '$& ').replace(/<\/(ab|p|l|lg|head|div)>/g, '$& ');
		// a word broken over two lines is whole again
		s = s.replace(/[-\u2010]?\s*<(lb|cb|pb)\b[^>]*\bbreak="no"[^>]*>\s*/g, BREAK).replace(/<(lb|cb|pb)\b[^>]*>/g, ' ' + BREAK);
		return E.asWritten(s);
	}
	// the letters of a text, each with the place where it starts
	function lettersOf(s) {
		var out = [], at = 0;
		Array.from(s).forEach(function(ch) {
			var c = Array.from(ch.normalize('NFD').toLowerCase())[0];
			if (/[\p{L}\p{N}]/u.test(c)) out.push({ c: SAME[c] || c, at: at });
			at += ch.length;
		});
		return out;
	}
	// where in the known text the page seems to stand: stretches that share the most rare runs of four letters
	function places(read, known, size) {
		var where = {}, bin = Math.max(100, Math.round(size / 2)), sum = {}, i, k;
		for (i = 0; i + 4 <= known.length; i++) { k = known.slice(i, i + 4); (where[k] = where[k] || []).push(i); }
		for (i = 0; i + 4 <= read.length; i++) {
			var hit = where[read.slice(i, i + 4)];
			if (hit) hit.forEach(function(j) { var b = Math.floor((j - i + size) / bin); sum[b] = (sum[b] || 0) + 1 / hit.length; });
		}
		var of = function(b) { return (sum[b] || 0) + (sum[b + 1] || 0); }, all = Object.keys(sum).map(Number).sort(function(a, b) { return of(b) - of(a); }), out = [];
		all.forEach(function(b) { if (out.length < 3 && out.every(function(q) { return Math.abs(q - b) > 1; })) out.push(b); });
		return out.map(function(b) { return b * bin - size; });
	}
	/*
		The cheapest way to lay the lines, one after another, along part of the text: F[k][j] is the cost of the first k lines
		when they end at letter j. A line may be passed over, and text between two lines that Kraken missed may be jumped.
	*/
	function lay(lines, text, keep) {
		var m = text.length, w = m + 1, F = [new Float32Array(w)], ways = [], jumps = [], j;
		lines.forEach(function(a, k) {
			var start = F[k].slice(), from = null;
			if (k) {
				from = new Int32Array(w).fill(-1);
				var best = Infinity, at = -1;
				for (j = 0; j <= m; j++) {
					var c = best + JUMP + STEP * (j - at);
					if (F[k][j] < best + STEP * (j - at)) { best = F[k][j]; at = j; }
					if (c < start[j]) { start[j] = c; from[j] = at === j ? from[j] : at; }
				}
			}
			var prev = start.slice(), cur = new Float32Array(w), way = keep ? new Uint8Array((a.length + 1) * w) : null, n = a.length;
			for (j = 1; j <= m; j++) if (prev[j - 1] + 1 < prev[j]) { prev[j] = prev[j - 1] + 1; if (way) way[j] = 2; }
			for (var i = 1; i <= n; i++) {
				cur[0] = prev[0] + 1; if (way) way[i * w] = 1;
				for (j = 1; j <= m; j++) {
					var d = prev[j - 1] + (a[i - 1] === text[j - 1] ? 0 : 1), up = prev[j] + 1, left = cur[j - 1] + 1, q = 0;
					if (up < d) { d = up; q = 1; } if (left < d) { d = left; q = 2; }
					cur[j] = d; if (way && q) way[i * w + j] = q;
				}
				var t = prev; prev = cur; cur = t;
			}
			// passing the line over
			for (j = 0; j <= m; j++) if (F[k][j] + SKIP * n < prev[j]) { prev[j] = F[k][j] + SKIP * n; if (way) way[n * w + j] = 3; }
			F.push(prev.slice()); ways.push(way); jumps.push(from);
		});
		return { F: F, ways: ways, jumps: jumps };
	}
	function least(a) { var b = 0; for (var i = 1; i < a.length; i++) if (a[i] < a[b]) b = i; return b; }
	function matchKnown(lines, known, opts) {
		var all = lettersOf(known), text = all.map(function(q) { return q.c; }).join(''), read = lines.map(function(l) { return lettersOf(E.foldLookalikes(String(l.text || '').normalize('NFC'))).map(function(q) { return q.c; }).join(''); });
		var size = read.join('').length, none = { lines: lines.map(function(l) { return { id: l.id, text: null, like: 0, why: 'no place in the known text' }; }), from: 0, to: 0, like: 0, chance: 0, fits: false };
		if (!size || !text.length) return none;
		var find = function(rows) {
			var got = null;
			places(rows.join(''), text, size).forEach(function(at) {
				var a = Math.max(0, Math.round(at - size * .5)), b = Math.min(text.length, Math.round(at + size * 2.2));
				if (b <= a) return;
				var f = lay(rows, text.slice(a, b)).F, end = f[f.length - 1], cost = end[least(end)];
				if (!got || cost < got.cost) got = { a: a, b: b, cost: cost };
			});
			return got;
		};
		var hit = find(read), back = find(read.map(function(r) { return Array.from(r).reverse().join(''); }).reverse());
		if (!hit) return none;
		var part = text.slice(hit.a, hit.b), g = lay(read, part, true), n = read.length, w = part.length + 1, turned = lay(read.slice().reverse().map(function(r) { return Array.from(r).reverse().join(''); }), Array.from(part).reverse().join('')).F;
		var cuts = [], j = least(g.F[n]);
		for (var k = n - 1; k >= 0; k--) {
			var i = read[k].length, to = j, way = g.ways[k];
			if (way[i * w + j] === 3) { cuts[k] = null; continue; }
			while (i > 0) { var q = way[i * w + j]; if (q !== 2) i--; if (q !== 1) j--; }
			while (way[j] === 2) j--;
			cuts[k] = [j, to];
			if (g.jumps[k] && g.jumps[k][j] >= 0) j = g.jumps[k][j];
		}
		var at = function(x) { return x < 0 ? 0 : x < all.length ? all[x].at : known.length; }, sum = 0, len = 0, doubt = [], gapAt = function(x) { return known.slice(at(hit.a + x - 1), at(hit.a + x)); }, newLine = function(x) { return gapAt(x).indexOf(BREAK) >= 0; };
		// the line breaks of the known text are those of this page if most of the lines end at one, or a letter or two from it
		var ends = cuts.filter(Boolean).map(function(c) { return c[1]; }), theirs = function(x) { return [0, -1, 1, -2, 2].map(function(d) { return x + d; }).filter(newLine)[0]; }, own = ends.length > 2 && ends.filter(function(x) { return theirs(x) !== undefined; }).length >= ends.length * .7;
		// where two lines meet, ends a letter or two away can fit as well: then the end of a word is taken, if only one is there
		for (k = 1; k < n; k++) if (cuts[k - 1] && cuts[k] && cuts[k - 1][1] === cuts[k][0]) {
			var here = cuts[k][0], v = function(x) { return x <= cuts[k - 1][0] || x >= cuts[k][1] ? Infinity : g.F[k][x] + turned[n - k][w - 1 - x]; }, cost = v(here), can = [here], word;
			for (var x = here - 4; x <= here + 4; x++) if (x !== here && v(x) < cost + SURE) can.push(x);
			word = can.filter(function(x) { return own ? newLine(x) : v(x) < cost + .5 && /\s/.test(gapAt(x)); });
			if (word.length === 1) cuts[k - 1][1] = cuts[k][0] = word[0];
			doubt[k] = own ? word.length !== 1 : can.length > 1;
		}
		// the first and the last line of the page have no neighbour to share a doubt with
		[0, n].forEach(function(k) {
			var c = cuts[k ? n - 1 : 0], e = k ? 1 : 0, to = c && own ? theirs(c[e]) : undefined;
			if (to !== undefined && (e ? to > c[0] : to < c[1])) { c[e] = to; doubt[k] = false; }
		});
		var out = lines.map(function(l, k) {
			var c = cuts[k];
			if (!c || c[1] <= c[0]) return { id: l.id, text: null, like: 0, why: 'no place in the known text' };
			var a = part.slice(c[0], c[1]), most = Math.max(a.length, read[k].length), like = 1 - apart(read[k], a) / most, raw = known.slice(at(hit.a + c[0]), at(hit.a + c[1])), why = '';
			sum += like * most; len += most;
			if (raw.indexOf(HOLE) >= 0) why = 'lost, doubtful or corrected letters in the known text';
			else if (like < .4) why = 'little likeness to the reading';
			else if (doubt[k] !== false || doubt[k + 1] !== false) why = 'where it begins or ends is not certain';
			raw = raw.split(HOLE).join('').split(BREAK).join('').replace(/\s+/g, ' ').trim();
			if (opts && opts.marks === false) raw = raw.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
			return { id: l.id, text: raw.normalize('NFC'), like: like, why: why, from: hit.a + c[0], to: hit.a + c[1] };
		});
		var placed = out.filter(function(l) { return l.text; }), gain = 1 - hit.cost / size, chance = back ? 1 - back.cost / size : 0;
		return { lines: out, from: placed.length ? placed[0].from : 0, to: placed.length ? placed[placed.length - 1].to : 0, like: len ? sum / len : 0, gain: gain, chance: chance, fits: placed.length > 0 && gain - chance > .06 };
	}
	function apart(a, b) {
		var p = [], c, i, j;
		for (j = 0; j <= b.length; j++) p[j] = j;
		for (i = 1; i <= a.length; i++) { c = [i]; for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
		return p[b.length];
	}

	E.knownText = knownText; E.matchKnown = matchKnown;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
