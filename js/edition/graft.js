/*
	edition/graft.js - put each line and word of a transcription on the page
	image, though the model that read it gave no positions. Part of T3ED.

	After ocrgraft (IamSmokeY/ocrgraft, Apache-2.0; the method re-written
	here, no code copied): a cheap locator (Tesseract in the browser, or the
	curator's line boxes) finds where the writing is and reads it badly; the
	transcription reads it well and has no boxes. Matching the two gives the
	good text the locator's boxes.

	1. Lines: transcription lines are tied to located lines in order, by how
	   alike their letters are (a monotone alignment that may skip either
	   side), so a misread or merged line costs one line, not the page.
	2. Words: inside a tied line, words take the locator's own word boxes
	   where the two readings agree; the rest are cut from the line box in
	   proportion to their letters (est: true, an estimate).
	3. Leftovers are reported: a transcribed line with no ink found for it
	   may be invented or misplaced (unplaced); located ink with no
	   transcribed line may have been skipped (unread).

	No DOM; runs under node.
*/
(function(E) {
	'use strict';
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var unent = late('unent');

	var LINE_LIKE = 0.3;   // least likeness for a located line to be taken as a transcribed one
	var WORD_LIKE = 0.5;   // least likeness for a located word's box to be given to a transcribed word
	var UNREAD_LETTERS = 4; // a located line with fewer letters than this is noise, not a skipped line

	// letters only, without accents, breathings or case: the two readings differ in all of these
	function fold(s) {
		return String(s || '').normalize('NFD').replace(/[̀-ͯ҃-҉֑-ׇؐ-ًؚ-ٟܰ-݊]/g, '')
			.toLowerCase().replace(/ς/g, 'σ').replace(/ϲ/g, 'σ').replace(/[^\p{L}\p{N}]+/gu, '');
	}
	function lev(a, b) {
		if (a === b) return 0;
		if (!a.length) return b.length;
		if (!b.length) return a.length;
		var prev = new Array(b.length + 1), cur = new Array(b.length + 1), i, j;
		for (j = 0; j <= b.length; j++) prev[j] = j;
		for (i = 1; i <= a.length; i++) {
			cur[0] = i;
			for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1));
			var t = prev; prev = cur; cur = t;
		}
		return prev[b.length];
	}
	// 0..1, on folded letters
	function likeness(a, b) {
		a = fold(a); b = fold(b);
		if (!a.length || !b.length) return 0;
		return 1 - lev(a, b) / Math.max(a.length, b.length);
	}

	/*
		Monotone alignment of two lists by a score matrix: the pairs that
		maximise the summed score, each pair at least min, either side may
		skip. Returns [[i, j], ...] in order.
	*/
	function alignPairs(n, m, score, min) {
		var D = [], B = [], i, j;
		for (i = 0; i <= n; i++) { D.push(new Float64Array(m + 1)); B.push(new Uint8Array(m + 1)); }
		for (i = 1; i <= n; i++) B[i][0] = 1;
		for (j = 1; j <= m; j++) B[0][j] = 2;
		for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
			var best = D[i - 1][j], how = 1;
			if (D[i][j - 1] > best) { best = D[i][j - 1]; how = 2; }
			var s = score(i - 1, j - 1);
			if (s >= min && D[i - 1][j - 1] + s > best) { best = D[i - 1][j - 1] + s; how = 3; }
			D[i][j] = best; B[i][j] = how;
		}
		var out = [];
		i = n; j = m;
		while (i > 0 || j > 0) {
			var h = B[i][j];
			if (h === 3) { out.push([i - 1, j - 1]); i--; j--; }
			else if (h === 1) i--;
			else j--;
		}
		return out.reverse();
	}

	function round(b) { return b.map(Math.round); }
	// words cut from a line box in proportion to their letters (a space counts as one)
	function cutLine(words, box) {
		var total = words.reduce(function(t, w) { return t + Math.max(1, w.length); }, 0) + Math.max(0, words.length - 1);
		var per = (box[2] - box[0]) / Math.max(1, total), x = box[0];
		return words.map(function(w) {
			var b = [x, box[1], x + Math.max(1, w.length) * per, box[3]];
			x = b[2] + per;
			return round(b);
		});
	}
	function boxOf(list) {
		return [Math.min.apply(0, list.map(function(b) { return b[0]; })), Math.min.apply(0, list.map(function(b) { return b[1]; })),
			Math.max.apply(0, list.map(function(b) { return b[2]; })), Math.max.apply(0, list.map(function(b) { return b[3]; }))];
	}

	/*
		Words of one transcribed line on its located line. Where the locator
		gave words with boxes, words that read alike take those boxes; runs of
		words between them are cut from the space between the sure boxes.
	*/
	function placeWords(text, loc) {
		var words = String(text || '').split(/\s+/).filter(Boolean);
		if (!words.length) return [];
		var lw = (loc.words || []).filter(function(w) { return w && w.box && fold(w.text); });
		var boxes = new Array(words.length), est = new Array(words.length);
		if (lw.length) {
			alignPairs(words.length, lw.length, function(i, j) { return likeness(words[i], lw[j].text); }, WORD_LIKE)
				.forEach(function(p) { boxes[p[0]] = round(lw[p[1]].box); est[p[0]] = false; });
		}
		// fill each run of unboxed words from the gap between its boxed neighbours
		var i = 0;
		while (i < words.length) {
			if (boxes[i]) { i++; continue; }
			var j = i;
			while (j < words.length && !boxes[j]) j++;
			var left = i ? boxes[i - 1][2] : loc.box[0], right = j < words.length ? boxes[j][0] : loc.box[2];
			if (right - left < 2) { left = i ? boxes[i - 1][2] : loc.box[0]; right = Math.max(left + 2 * (j - i), right); }
			var cut = cutLine(words.slice(i, j), [left, loc.box[1], right, loc.box[3]]);
			for (var k = i; k < j; k++) { boxes[k] = cut[k - i]; est[k] = true; }
			i = j;
		}
		return words.map(function(w, k) { return { text: w, box: boxes[k], est: !!est[k] }; });
	}

	/*
		lines: the transcription's lines, strings or { n, text }.
		located: [{ text?, box: [x0,y0,x1,y1], words?: [{ text, box }] }],
		in reading order. Without any located text, lines are tied by order
		(as many lines as boxes, else nothing is tied).
		Returns { lines: [{ n, text, box, like, words: [{ text, box, est }] } | unplaced],
		unplaced: [n], unread: [located index], placed, estimated, words }.
	*/
	function graftWords(lines, located, opts) {
		opts = opts || {};
		lines = (lines || []).map(function(l, i) { return typeof l === 'string' ? { n: String(i + 1), text: l } : { n: String(l.n == null ? i + 1 : l.n), text: String(l.text || '') }; });
		located = (located || []).filter(function(l) { return l && l.box && l.box.length === 4; });
		var read = located.some(function(l) { return fold(l.text).length; });
		var pairs;
		if (read) pairs = alignPairs(lines.length, located.length, function(i, j) { return likeness(lines[i].text, located[j].text); }, opts.lineLike == null ? LINE_LIKE : opts.lineLike);
		else pairs = lines.length === located.length ? lines.map(function(l, i) { return [i, i]; }) : [];
		var tied = {}, used = {};
		pairs.forEach(function(p) { tied[p[0]] = p[1]; used[p[1]] = true; });
		var out = { lines: [], unplaced: [], unread: [], placed: 0, estimated: 0, words: 0 };
		lines.forEach(function(l, i) {
			if (tied[i] == null) { out.unplaced.push(l.n); out.lines.push({ n: l.n, text: l.text, box: null, like: 0, words: [] }); return; }
			var loc = located[tied[i]], ws = placeWords(l.text, loc);
			ws.forEach(function(w) { out.words++; if (w.est) out.estimated++; else out.placed++; });
			out.lines.push({ n: l.n, text: l.text, box: round(loc.box), like: read ? +likeness(l.text, loc.text).toFixed(2) : null, located: tied[i], words: ws });
		});
		located.forEach(function(l, j) { if (!used[j] && fold(l.text).length >= UNREAD_LETTERS) out.unread.push(j); });
		return out;
	}

	/*
		The lines of a transcription as the page shows them: split at <lb/>,
		marginal and interlinear matter (<note>, <fw>, an <add> placed above
		or below, <figDesc>) left out since it is not on the line, other tags
		dropped without a space (they sit inside words in scriptio continua).
		With page, only the lines after the <pb> whose n or facs names it.
	*/
	function transcriptionLines(work, page) {
		var s = String(work || '');
		if (page != null && /<pb\b/.test(s)) {
			var want = String(page).toLowerCase(), parts = s.split(/(?=<pb\b)/), hit = null;
			parts.forEach(function(p) {
				var m = /^<pb\b([^>]*)>/.exec(p);
				if (!m || hit) return;
				var n = (/\bn="([^"]*)"/.exec(m[1]) || [])[1], f = (/\bfacs="([^"]*)"/.exec(m[1]) || [])[1];
				if ((n && n.toLowerCase() === want) || (f && (f.toLowerCase() === want || f.toLowerCase().split('/').pop() === want.split('/').pop()))) hit = p;
			});
			if (hit) s = hit;
		}
		s = s.replace(/<(note|fw|figDesc)\b[^>]*\/>/g, '').replace(/<(note|fw|figDesc)\b[\s\S]*?<\/\1>/g, '')
			.replace(/<add\b[^>]*\bplace="(?:above|below|top|bottom|margin[^"]*)"[^>]*>[\s\S]*?<\/add>/g, '');
		s = E.oneForm(s, true);	// the line as the witness has it
		var out = [];
		s.split(/<lb\b/).slice(1).forEach(function(seg) {
			var head = /^([^>]*)>/.exec(seg);
			if (!head) return;
			var n = (/\bn="([^"]*)"/.exec(head[1]) || [])[1];
			var text = unent(seg.slice(head[0].length).replace(/<pb\b[\s\S]*$/, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
			out.push({ n: n || String(out.length + 1), text: text });
		});
		return out;
	}

	/*
		Located lines from an OCR result (lines with box and
		words) or from a page's line boxes (no text: tied by order).
	*/
	function locatedFromBoxes(pageBoxes) {
		var out = [];
		(pageBoxes && pageBoxes.columns || []).forEach(function(c) { c.lines.forEach(function(b) { out.push({ text: '', box: b.slice(0, 4) }); }); });
		return out;
	}

	/*
		A page's line-box record (as lines.js stores it) rebuilt from a graft:
		one box per transcription line, in the transcription's order, so line
		k's box is <lb n="k">'s. A line left unplaced gets a box between its
		placed neighbours, marked as a guess. Word boxes go in words, keyed by
		"<column>.<line>".
	*/
	function graftRecord(g, size) {
		var lines = g.lines, boxes = lines.map(function(l) { return l.box && l.box.slice(); }), guessed = [];
		var placed = boxes.map(function(b, i) { return b ? i : -1; }).filter(function(i) { return i >= 0; });
		if (!placed.length) return null;
		var h = placed.map(function(i) { return boxes[i][3] - boxes[i][1]; }).sort(function(a, b) { return a - b; })[Math.floor(placed.length / 2)];
		boxes.forEach(function(b, i) {
			if (b) return;
			var prev = placed.filter(function(k) { return k < i; }).pop(), next = placed.filter(function(k) { return k > i; })[0];
			var a = prev != null ? boxes[prev] : null, z = next != null ? boxes[next] : null, ref = a || z;
			var span = a && z ? next - prev : 0, step = span ? (z[1] - a[1]) / span : h * 1.2;
			var y = a ? a[1] + step * (i - prev) : z[1] - step * (next - i);
			boxes[i] = round([ref[0], Math.max(0, y), ref[2], Math.min(size.height, y + h)]);
			guessed.push(lines[i].n);
		});
		var words = {};
		lines.forEach(function(l, i) { if (l.words.length) words['1.' + (i + 1)] = l.words.map(function(w) { return { t: w.text, b: w.box, est: w.est || undefined }; }); });
		return { width: size.width, height: size.height, columns: [{ box: boxOf(boxes), lines: boxes }], words: words,
			graft: { unplaced: g.unplaced, guessed: guessed, unread: g.unread.length, placed: g.placed, estimated: g.estimated, lineNumbers: lines.map(function(l) { return l.n; }) } };
	}

	/*
		A model stuck in a loop ends its reply with the same thing over and
		over. ocrgraft's guard: the tail repeats one chunk at least 20 times
		and runs to at least 200 characters. Returns { chunk, times, from }
		(the offset where the repeats start, after the first), or null.
	*/
	function runawayRepeat(text, opts) {
		opts = opts || {};
		var s = String(text || '').replace(/\s+$/, ''), minTimes = opts.times || 20, minLen = opts.length || 200;
		if (s.length < minLen) return null;
		for (var k = 1; k <= 200 && k * minTimes <= s.length; k++) {
			var chunk = s.slice(s.length - k), t = 1, at = s.length - k;
			while (at - k >= 0 && s.slice(at - k, at) === chunk) { t++; at -= k; }
			if (t >= minTimes && t * k >= minLen && /\S/.test(chunk)) return { chunk: chunk, times: t, from: at + k };
		}
		return null;
	}

	E.graftWords = graftWords; E.graftLikeness = likeness; E.transcriptionLines = transcriptionLines; E.locatedFromBoxes = locatedFromBoxes; E.graftRecord = graftRecord; E.runawayRepeat = runawayRepeat;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
