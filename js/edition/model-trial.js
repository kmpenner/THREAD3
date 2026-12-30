/*
	edition/model-trial.js - which model reads this witness best: the readings of a few pages the editor has corrected are
	scored against the corrected text. The readings are made in cli/commands-model-trial.mjs.
	Part of T3ED (thread3-edition.js).

	trialReading(reply)           -> the text of a model's reply as it stands on the page, without notes and running heads
	trialScore(read, lines)       -> { letters, wrong, added, marks, marksWrong, byLine }: a whole page as it was read, against
	                                 its corrected lines { text, counted }. wrong takes in the letters added. Lines that are not
	                                 counted only hold their place. Capitals, forms of sigma, punctuation, spaces and line ends are not compared
	trialCost(price, use)         -> dollars, from OpenRouter's prices and { input, output, images }; null when no price is known
	trialSurer(a, b)              -> how often, of 2000 draws of the same lines, a has fewer wrong letters than b: .5 is a toss-up
*/
(function(E) {
	'use strict';
	var late = function(n) { return function() { return E[n].apply(null, arguments); }; }, parseBlocks = late('parseBlocks'), foldLookalikes = late('foldLookalikes');

	function trialReading(reply) {
		var w = parseBlocks(String(reply || '')).WORK || (String(reply || '').match(/<div\b[\s\S]*<\/div>/) || [reply])[0];
		return E.asWritten(String(w || '').replace(/^\s*```\w*|```\s*$/g, '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(teiHeader|facsimile|note|fw)\b(?:[^>]*[^\/>])?>[\s\S]*?<\/\1>/g, ' '));
	}
	function letters(s) {
		return E.readingUnits(foldLookalikes(s)).map(function(u) { var c = u.c.toLowerCase(); return { c: c === '\u03c2' || c === '\u03f2' ? '\u03c3' : c, m: u.m }; });
	}
	function trialScore(read, lines) {
		var a = letters(read), b = [], by = lines.map(function() { return { letters: 0, wrong: 0, added: 0, marks: 0, marksWrong: 0 }; }), sum = { letters: 0, wrong: 0, added: 0, marks: 0, marksWrong: 0 };
		lines.forEach(function(l, i) { letters(l.text).forEach(function(u) { b.push({ c: u.c, m: u.m, line: i }); by[i].letters++; by[i].marks += u.m.length; }); });
		// a reading that repeats itself without end is all wrong past this point
		var most = b.length * 3 + 500, over = Math.max(0, a.length - most);
		a = a.slice(0, most);
		var n = a.length, m = b.length, w = m + 1, way = new Uint8Array((n + 1) * w), prev = new Uint32Array(w), cur = new Uint32Array(w), i, j, t;
		for (j = 1; j <= m; j++) { prev[j] = j; way[j] = 2; }
		for (i = 1; i <= n; i++) {
			cur[0] = i; way[i * w] = 1;
			for (j = 1; j <= m; j++) {
				var d = prev[j - 1] + (a[i - 1].c === b[j - 1].c ? 0 : 1), up = prev[j] + 1, left = cur[j - 1] + 1;
				if (d <= up && d <= left) { cur[j] = d; } else if (up <= left) { cur[j] = up; way[i * w + j] = 1; } else { cur[j] = left; way[i * w + j] = 2; }
			}
			t = prev; prev = cur; cur = t;
		}
		// a letter that is not on the page goes with the line it stands in; beside a line that is not counted, it may belong there
		var extra = function(j, k) {
			var x = j ? b[j - 1].line : null, y = j < m ? b[j].line : null;
			if ([x, y].some(function(q) { return q != null && !lines[q].counted; })) return;
			var at = by[x != null ? x : y];
			if (at) { at.wrong += k; at.added += k; }
		};
		if (over) extra(m, over);
		for (i = n, j = m; i || j;) {
			var go = way[i * w + j];
			if (go === 1) { i--; extra(j, 1); continue; }
			j--;
			var l = by[b[j].line], y = b[j].m;
			if (go === 2) { l.wrong++; l.marksWrong += y.length; continue; }
			i--;
			// the accents of a letter that was not read are not read either
			if (a[i].c !== b[j].c) { l.wrong++; l.marksWrong += y.length; continue; }
			var x = a[i].m;
			l.marksWrong += Math.max(y.filter(function(q) { return x.indexOf(q) < 0; }).length, x.filter(function(q) { return y.indexOf(q) < 0; }).length);
		}
		by = by.filter(function(q, i) { return lines[i].counted; });
		by.forEach(function(q) { Object.keys(sum).forEach(function(k) { sum[k] += q[k]; }); });
		return Object.assign(sum, { byLine: by });
	}
	function trialCost(price, use) {
		if (!price || !(+price.prompt >= 0) || !(+price.completion >= 0)) return null;
		return +price.prompt * use.input + +price.completion * use.output + (+price.image || 0) * (use.images || 0) + (+price.request || 0);
	}
	function trialSurer(a, b) {
		var d = a.map(function(x, i) { return b[i].wrong - x.wrong; }), seed = 20261229, won = 0, N = 2000;
		for (var k = 0; k < N; k++) {
			var s = 0;
			for (var i = 0; i < d.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; s += d[Math.floor(seed / 4294967296 * d.length)]; }
			won += s > 0 ? 1 : s === 0 ? .5 : 0;
		}
		return won / N;
	}

	E.trialReading = trialReading; E.trialScore = trialScore; E.trialCost = trialCost; E.trialSurer = trialSurer;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
