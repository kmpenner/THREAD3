/*
	edition/blind-check.js - how many mistakes are left in the approved text: lines drawn at random are read from the
	image by someone who does not see the text, and the editor settles the differences. The pages for the reader and
	the editor are made in cli/commands-blind-check.mjs. Part of T3ED (thread3-edition.js).

	blindLines(project)           -> { stage, lines, left }: the lines that can be drawn, { key, id, image, at, line, text, points },
	                                 from the approved Reread or Transcribe. left counts those that cannot
	blindDraw(lines, n, seed)     -> n of them, always the same for the same seed and lines
	blindCompare(text, read, marks) -> { letters, wrong, marks, marksWrong }: capitals, forms of sigma, punctuation and
	                                 spaces are not compared, nor accents when marks is false
	blindSwap(seed, key)          -> whether the edition's reading stands second when the editor settles the line
	blindRest(lines, drawn)       -> a mark of what the other lines say, to tell later whether they have changed
	blindRange(k, n)              -> [low, high], the share of all lines likely to be wrong when k of n are (Wilson, 95%)
	blindReport(project)          -> the last finished check in numbers, or null
	blindSays(report)             -> the same in sentences, for the site and the report
*/
(function(E) {
	'use strict';
	var ORDER = ['reread', 'transcribe'];
	// a number from 0 to 1 that depends on every character
	function hash(s) {
		var a = 0xdeadbeef, b = 0x41c6ce57;
		for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 2654435761); b = Math.imul(b ^ s.charCodeAt(i), 1597334677); }
		a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
		return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
	}
	function blindLines(project) {
		var stage = ORDER.filter(function(s) { var ph = project.phases[s]; return ph && ph.status === 'approved' && ph.approved && ph.approved.WORK; })[0];
		if (!stage) return { stage: null, lines: [], left: 0 };
		var lay = project.phases.layout || {}, all = E.tiePages(project, project.phases[stage].approved.WORK, lay.status === 'approved' && lay.approved && lay.approved.WORK || ''), lines = [], left = 0;
		all.untied.forEach(function(g) { left += g.lines && g.lines.length || +g.lines || 0; });
		all.pages.forEach(function(g) {
			// letters that are hard to read are part of what the edition says
			var t = E.trainingLines({ lines: g.lines.map(function(l) { return Object.assign({}, l, { raw: l.raw.replace(/<\/?(?:unclear|space)\b[^>]*>/g, '') }); }) }), no = {};
			g.lines.forEach(function(l, i) { no[l.id] = i + 1; });
			left += t.left.filter(function(l) { return l.why !== 'no text'; }).length;
			t.lines.forEach(function(l) {
				if (E.readingUnits(l.text).length) lines.push({ key: g.image + '#' + l.id, id: l.id, image: g.image, at: g.key || '', line: no[l.id], text: l.text, points: l.points, width: g.width, height: g.height });
			});
		});
		return { stage: stage, lines: lines, left: left };
	}
	function blindDraw(lines, n, seed) {
		return lines.map(function(l) { return { l: l, h: hash(seed + '|' + l.key) }; }).sort(function(a, b) { return a.h - b.h || (a.l.key < b.l.key ? -1 : 1); }).slice(0, n).map(function(x) { return x.l; });
	}
	function blindSwap(seed, key) { return hash(seed + '|side|' + key) < .5; }
	function blindCompare(text, read, marks) {
		var s = E.trialScore(read, [{ text: text, counted: true }]);
		return { letters: s.letters, wrong: s.wrong, marks: marks === false ? 0 : s.marks, marksWrong: marks === false ? 0 : s.marksWrong };
	}
	function blindRange(k, n) {
		if (!n) return [0, 1];
		var z = 1.96, p = k / n, d = 1 + z * z / n, mid = (p + z * z / (2 * n)) / d, w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
		return [k ? Math.max(0, mid - w) : 0, k < n ? Math.min(1, mid + w) : 1];
	}
	// what the lines that were not drawn say, to tell later whether they have changed
	function restOf(lines, drawn) {
		var not = {};
		drawn.forEach(function(l) { not[l.key] = true; });
		return String(hash(lines.filter(function(l) { return !not[l.key]; }).map(function(l) { return l.key + '=' + l.text; }).join('\n')));
	}
	function blindReport(project) {
		var all = project.blindChecks || [], done = all.filter(function(c) { return c.done && !c.dropped; }), c = done[done.length - 1];
		if (!c) return null;
		var now = {}, pop = blindLines(project), r = { at: c.done, of: c.of, left: c.left, drawn: c.lines.length, read: 0, unread: 0, open: 0, bad: 0, letters: 0, wrong: 0, marks: 0, marksWrong: 0, withMarks: c.marks !== false, corrected: 0, reader: c.reader, dropped: all.filter(function(x) { return x.dropped; }).map(function(x) { return x.dropped.why; }), earlier: done.length - 1, mistakes: [] };
		pop.lines.forEach(function(l) { now[l.key] = l.text; });
		c.lines.forEach(function(l) {
			if (l.unread) { r.unread++; return; }
			if (l.open) { r.open++; return; }
			var e = blindCompare(l.text, l.truth, c.marks);
			r.read++; r.letters += e.letters; r.wrong += e.wrong; r.marks += e.marks; r.marksWrong += e.marksWrong;
			if (!e.wrong && !e.marksWrong) return;
			var n = now[l.key] === undefined ? null : blindCompare(now[l.key], l.truth, c.marks), right = !!n && !n.wrong && !n.marksWrong;
			r.bad++; if (right) r.corrected++;
			r.mistakes.push({ image: l.image, line: l.line, was: l.text, truth: l.truth, corrected: right });
		});
		// a line nobody could judge is likelier than others to be wrong, so it counts as a possible mistake
		var n = r.drawn, most = r.bad + r.unread + r.open;
		r.range = n >= r.of ? (most > r.bad ? [r.bad / n, most / n] : null) : [blindRange(r.bad, n)[0], blindRange(most, n)[1]];
		r.changed = restOf(pop.lines, c.lines) !== c.rest;
		return r;
	}
	function pc(x) { x *= 100; return (x && x < .1 ? '<0.1' : x && x < 9.95 ? x.toFixed(1).replace(/\.0$/, '') : String(Math.round(x))) + '%'; }
	function many(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }
	function blindSays(r) {
		if (!r) return [];
		var who = r.reader || {}, name = String(who.name || '').trim() || 'a second reader', out = [], no = [];
		if (r.unread) no.push(many(r.unread, 'line') + ' the reader could not read');
		if (r.open) no.push(many(r.open, 'line') + ' the editor could not settle');
		out.push(many(r.drawn, 'line') + ' of the ' + r.of + ' that could be drawn ' + (r.drawn === 1 ? 'was' : 'were') + ' chosen at random and read from the image by ' + name + ', ' + (who.kind === 'model' ? 'a language model, which was not shown the text.' : who.kind === 'own' ? 'who had worked on this text before, but did not see it while reading.' : 'who had not worked on this text and did not see it.') + ' The editor settled the differences.');
		if (!r.read) out.push('None of these lines could be judged, so there is no figure.');
		else {
			out.push('Mistakes were found in ' + r.bad + ' of ' + many(r.drawn, 'line') + ' (' + pc(r.bad / r.drawn) + ').' + (no.length ? ' Undecided: ' + no.join(', and ') + '.' : '') + (r.range ? ' Judging by this sample' + (no.length ? ', and counting the undecided lines as possible mistakes' : '') + ', between ' + pc(r.range[0]) + ' and ' + pc(r.range[1]) + ' of the lines in the text had one.' : ''));
			out.push((no.length ? 'In the ' + many(r.read, 'line') + ' that could be judged, letters wrong' : 'Letters wrong') + ': ' + r.wrong + ' of ' + r.letters + ' (' + pc(r.wrong / (r.letters || 1)) + '). ' + (!r.withMarks ? 'Accents were not checked.' : r.marks || r.marksWrong ? 'Accents and marks wrong: ' + r.marksWrong + (r.marks ? ' of ' + r.marks + ' (' + pc(r.marksWrong / r.marks) + ')' : '') + '.' : '') + ' Capitals, punctuation and word division were not compared.');
			if (r.bad) out.push(r.corrected === r.bad ? 'The mistakes found have since been corrected.' : (r.corrected ? r.corrected + ' of these ' + r.bad + ' lines have' : r.bad === 1 ? 'That line has not' : 'These lines have not') + ' since been corrected' + (r.corrected ? '; the others still stand.' : '.'));
		}
		out.push('A mistake that both readers made would not be found.' + (r.left ? ' ' + many(r.left, 'line') + ' could not be drawn, for having lost, supplied or altered letters or no known place on the image.' : ''));
		if (r.changed) out.push('Other lines of the text have been changed since this check.');
		if (r.dropped.length) out.push(many(r.dropped.length, 'earlier draw') + ' ' + (r.dropped.length === 1 ? 'was' : 'were') + ' given up: ' + r.dropped.join('; ') + '.');
		if (r.earlier) out.push('This is the latest of ' + (r.earlier + 1) + ' such checks.');
		return out.map(function(s) { return s.replace(/\s+/g, ' ').trim(); });
	}

	E.blindLines = blindLines; E.blindDraw = blindDraw; E.blindCompare = blindCompare; E.blindSwap = blindSwap; E.blindRest = restOf; E.blindRange = blindRange; E.blindReport = blindReport; E.blindSays = blindSays;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
