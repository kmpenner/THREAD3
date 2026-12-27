/*
	edition/closer.js - a closer look at one doubtful place of a Reread (see
	settle.js): the word enlarged, the words most like it that are clear on
	other lines, and the letters in question elsewhere in the same hand. The
	editor sees these crops; on request a model is shown the same ones and
	says what it reads, why, and how sure it is. It only proposes: its reading
	becomes one more choice on the card.

	project.looks = { place key: { reading, why, sure, model, at } }

	settleAlike(work, place, max)      -> [{ page, line, word, at }], the clear words elsewhere most like the readings
	settleCrops(project, work, place)  -> [{ kind, key, label, box }] or []: what to cut from which image. box is
	                                      [x0, y0, x1, y1] in shares of the image; kind is line, word, alike or letter.
	                                      Where the line's course is known the box has a fifth member, [[x, dy], ...]:
	                                      how far the writing stands below the middle of the box at x, so that
	                                      T3ENH.cut can bring it out level
	lookPrompt(project, place, pics)   -> the prompt; pics are the crops with a url each
	readLook(text)                     -> { reading, why, sure } or null
	setLook(project, place, look)      -> stores it
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	'use strict';
	function clamp(v) { return Math.max(0, Math.min(1, v)); }
	// 1 for the same letters, 0 for none in common
	function likeness(a, b) {
		var x = Array.from(a), y = Array.from(b), row = y.map(function(_, j) { return j + 1; }), i, j;
		if (!x.length || !y.length) return 0;
		for (i = 0; i < x.length; i++) {
			var diag = i, left = i + 1;
			for (j = 0; j < y.length; j++) {
				var v = Math.min(left + 1, row[j] + 1, diag + (x[i] === y[j] ? 0 : 1));
				diag = row[j]; row[j] = left = v;
			}
		}
		return 1 - row[y.length - 1] / Math.max(x.length, y.length);
	}
	function settleAlike(work, place, max) {
		var want = place.readings.map(function(r) { return E.settleLetters(r.text); }).filter(function(t) { return Array.from(t).length > 2; }), found = [];
		E.settleLines(work).forEach(function(l) {
			if (l.n === place.line && l.page === place.page) return;
			var total = l.words.reduce(function(t, w) { return t + w.text.length + 1; }, 0), at = 0;
			l.words.forEach(function(w) {
				var t = E.settleLetters(w.text), s = w.unclear || !t ? 0 : Math.max.apply(null, [0].concat(want.map(function(x) { return likeness(x, t); })));
				if (s >= .55) found.push({ score: s, near: l.page === place.page, letters: t, page: l.page, line: l.n, word: w.text, at: [at / total, (at + w.text.length) / total] });
				at += w.text.length + 1;
			});
		});
		// the same page first among equals: the same pen and ink
		found.sort(function(a, b) { return b.score - a.score || b.near - a.near; });
		var seen = {};
		return found.filter(function(f) { seen[f.letters] = (seen[f.letters] || 0) + 1; return seen[f.letters] < 3; }).slice(0, max || 3).map(function(f) { return { page: f.page, line: f.line, word: f.word, at: f.at }; });
	}
	// the letters that not every reading has
	function settleDiffer(place) {
		var sets = place.readings.map(function(r) { return Array.from(new Set(Array.from(r.text.normalize('NFC')).filter(function(ch) { return /\p{L}/u.test(ch); }))); }), out = [];
		sets.forEach(function(s) { s.forEach(function(ch) { if (out.indexOf(ch) < 0 && !sets.every(function(t) { return t.indexOf(ch) >= 0; })) out.push(ch); }); });
		return out;
	}
	function settleCrops(project, work, place) {
		var out = [];
		var add = function(kind, label, page, line, at, up) {
			var s = E.settleSpot(project, work, page, line, at);
			if (!s) return;
			// where a word stands in its line is worked out from the letters before it, so leave room on both sides
			var whole = E.settleSpot(project, work, page, line, [0, 1]), side = kind === 'line' ? whole.w * .02 : Math.max(whole.w * .12, s.w * .5);
			var box = [clamp(s.x - s.w / 2 - side), s.y - s.pitch * up, clamp(s.x + s.w / 2 + side), s.y + s.pitch * up];
			// a level crop may reach over the page's edge at one end and not at the other, so only a plain one is held inside it
			if (s.mid) box.push(s.mid.map(function(p) { return [p[0], p[1] - s.y]; })); else { box[1] = clamp(box[1]); box[3] = clamp(box[3]); }
			out.push({ kind: kind, key: s.key, label: label, box: box });
		};
		add('line', 'The line, between the lines above and below it', place.page, place.line, [0, 1], 1.5);
		if (!out.length) return out;
		add('word', 'The place in question, enlarged', place.page, place.line, place.at, .85);
		settleAlike(work, place, 3).forEach(function(w) { add('alike', 'For comparison, elsewhere in this hand: ' + w.word, w.page, w.line, w.at, .85); });
		E.settleExamples(work, settleDiffer(place).slice(0, 4), place).forEach(function(x) { add('letter', 'For comparison: the letter ' + x.letter + ', in ' + x.word, x.page, x.line, x.at, .85); });
		return out;
	}
	function lookPrompt(project, place, pics) {
		var lang = project && project.item && project.item.language || '', signs = E.signNote ? E.signNote(project) : '', parts = [];
		pics.forEach(function(p) { parts.push({ type: 'text', text: '[' + p.label + ']' }, { type: 'image_url', image_url: { url: p.url } }); });
		var text = 'One place in this line' + (lang ? ' (' + lang + ')' : '') + ' is doubtful. The line has been read as:\n\n' + place.lineText + '\n\nAt the doubtful place these readings have been proposed, in no order; all of them may be wrong:\n'
			+ place.readings.map(function(r) { return '- ' + r.text; }).join('\n') + '\n\nThe crops are cut by estimate, so find the place first; the crop may show part of the words beside it.\n\n'
			+ 'Look at the strokes before the word. Count them where letters are made of short upright strokes (as i, u, n and m are), and say how many you see. Compare each doubtful letter with the same letter in the comparison crops; the words written over those crops are readings too, and are not certain. '
			+ 'Then write what the scribe wrote, as written: keep the spelling and the abbreviation marks, do not expand or correct. Sense and grammar do not decide it when the strokes do; say so if you use them. Put letters that are covered or lost, but that you can supply, in square brackets, as in corpu[s]. If a letter stays open between two readings, say which two.';
		if (signs) text = signs + '\n\n# The place\n\n' + text;
		parts.push({ type: 'text', text: text + '\n\nReply with these four lines and nothing else:\nSTROKES: what you see, letter by letter\nREADING: the reading of the doubtful place alone\nWHY: one sentence for the editor\nSURE: yes, fairly or no' });
		return { system: 'You read one doubtful word on a manuscript image, stroke by stroke, as written.', parts: parts };
	}
	function readLook(text) {
		var get = function(k) { var m = new RegExp('^[\\s*]*' + k + '[\\s*]*:[\\s*]*(.+?)[\\s*]*$', 'im').exec(String(text || '')); return m ? m[1].trim() : ''; };
		var r = get('READING').normalize('NFC').replace(/^[“"'‘`](.+)[”"'’`]$/, '$1').replace(/\s+/g, ' ').trim(), s = get('SURE').toLowerCase();
		return r ? { reading: r, why: get('WHY'), strokes: get('STROKES'), sure: /^yes/.test(s) ? 'yes' : /^fairly/.test(s) ? 'fairly' : 'no' } : null;
	}
	function setLook(project, place, look) {
		project.looks = project.looks || {};
		project.looks[place.key] = Object.assign({}, look, { at: new Date().toISOString() });
	}

	E.settleLikeness = likeness; E.settleAlike = settleAlike; E.settleDiffer = settleDiffer; E.settleCrops = settleCrops;
	E.lookPrompt = lookPrompt; E.readLook = readLook; E.setLook = setLook;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
