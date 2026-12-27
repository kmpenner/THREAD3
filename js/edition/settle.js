/*
	edition/settle.js - the doubtful places of a Reread, for the editor to
	settle one by one against the image: where the transcription, the blind
	reading and the present text differ in their letters, and where the text
	is marked unclear. Part of T3ED (thread3-edition.js).

	Differences in points, accents, punctuation and abbreviation marks are left
	out: they are many, and they do not change the letters read.
	Two readings that agree can both be wrong; such a place is not found here.

	project.settled = { key: { page, line, choice, unsure, was, readings, before, after, note, at } }

	settlePlaces(project, work, first, blind) -> { places, skipped }
	  place  { key, page, line, text, readings: [{ text, from: [...] }], unclear, start, end, at: [from, to] }
	         start/end are offsets in work; at is the place in the line, 0 to 1, in reading order
	  skipped  lines whose readings are too unlike to compare
	settleText(work, place, choice, project)  -> { xml } or { error }; choice null marks the place unclear, and
	         letters in square brackets, as in corpu[s], are put in <supplied>: lost, but certain
	settle(project, blocks, place, choice) -> '' or an error; edits blocks.WORK and blocks.DECISIONS, and records it
	unsettle(project, blocks, key)   -> true when the text could be put back as it was
	settleSpot(project, work, page, line, at) -> { key, x, y, w, pitch } or null: where on which image, as
	         shares of its width (x, w) and height (y, pitch). From project.lineBoxes when the page has
	         as many boxes as lines, else from project.linePoints[page|column] = { key, points }, four
	         points [x, y] the editor marks: start and end of the first line, start and end of the last
	lineCounts(project, key, work) -> { text, found, same } or null: the lines in each column of the text on that
	         image, and the line boxes there. work is the approved transcription unless given
	settleExamples(work, letters, place) -> [{ letter, page, line, word, at }], from words not marked unclear
*/
(function(E) {
	'use strict';
	var TAG = /<!--[\s\S]*?-->|<[^>]*>/g;
	function unesc(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
	function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
	// letters and numbers alone; the divine name written with two or three yods is one word
	function letters(s) {
		var t = String(s || '').normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/ς/g, 'σ').replace(/ſ/g, 's');
		return /^י{2,3}$/.test(t) ? 'יי' : t;
	}
	function pageOf(v) { return String(v || '').toLowerCase().replace(/^(ff?|fol|folio|pp?|page)\.?\s*/, '').replace(/\s+/g, ''); }

	/*
		The lines of a transcription: [{ page, n, start, end, words }], each
		word { text, start, end, unclear, chars: [{ ch, start, end }] } with
		offsets in the XML. Notes are not text of the witness.
	*/
	function lines(xml) {
		var s = String(xml || ''), out = [], cur = null, word = null, page = '', col = '', note = 0, unclear = 0, pos = 0, m;
		var shut = function() { word = null; };
		var text = function(from, to) {
			if (note || !cur) return;
			var re = /&[^;\s]+;|[\s\S]/gu, t = s.slice(from, to), c;
			while ((c = re.exec(t))) {
				var ch = c[0].length > 1 && c[0][0] === '&' ? unesc(c[0]) : c[0];
				if (/\s/.test(ch)) { shut(); continue; }
				if (!word) { word = { text: '', start: from + c.index, end: 0, unclear: false, chars: [] }; cur.words.push(word); }
				word.text += ch; word.end = from + c.index + c[0].length;
				if (unclear) word.unclear = true;
				word.chars.push({ ch: ch, start: from + c.index, end: word.end });
			}
		};
		TAG.lastIndex = 0;
		while ((m = TAG.exec(s))) {
			text(pos, m.index); pos = m.index + m[0].length;
			var t = /^<(\/?)([\w:]+)([^>]*?)(\/?)>$/.exec(m[0]);
			if (!t) continue;
			var name = t[2], open = !t[1] && !t[4], nm = /\sn="([^"]*)"/.exec(t[3]), n = nm ? nm[1].trim() : '';
			if (name === 'note') note = Math.max(0, note + (t[1] ? -1 : open ? 1 : 0));
			if (note) continue;
			if (name === 'unclear') unclear = Math.max(0, unclear + (t[1] ? -1 : open ? 1 : 0));
			if (/^(pb|cb|lb|ab|p|l|div)$/.test(name)) { shut(); if (cur && cur.end == null && name !== 'lb') cur.end = m.index; }
			if (name === 'pb') { page = n || page; col = ''; cur = null; }
			else if (name === 'cb') { col = n || String(+col + 1); cur = null; }
			else if (name === 'lb') {
				if (cur && cur.end == null) cur.end = m.index;
				var num = (n || String((+(out.length && out[out.length - 1].num) || 0) + 1)).split('.').pop();
				cur = { page: page, num: num, n: (col && col !== '1' && col !== 'a' ? col + '.' : '') + num, start: pos, end: null, words: [] };
				out.push(cur);
			}
		}
		text(pos, s.length);
		if (cur && cur.end == null) cur.end = s.length;
		return out;
	}

	// two lists of words aligned: runs [aFrom, aTo, bFrom, bTo, same], in order
	function align(a, b) {
		var x = a.map(function(w) { return letters(w.text); }), y = b.map(function(w) { return letters(w.text); }), L = [], i, j;
		for (i = x.length; i >= 0; i--) { L[i] = []; for (j = y.length; j >= 0; j--) L[i][j] = i === x.length || j === y.length ? 0 : x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]); }
		var out = [];
		var push = function(a1, b1, same) {
			var p = out[out.length - 1];
			if (p && !same && !p[4]) { p[1] = a1; p[3] = b1; } else out.push([i, a1, j, b1, same]);
		};
		i = j = 0;
		while (i < x.length || j < y.length) {
			if (i < x.length && j < y.length && x[i] === y[j]) { push(i + 1, j + 1, true); i++; j++; }
			else if (j >= y.length || (i < x.length && L[i + 1][j] >= L[i][j + 1])) { push(i + 1, j, false); i++; }
			else { push(i, j + 1, false); j++; }
		}
		return { runs: out, alike: x.length + y.length ? 2 * L[0][0] / (x.length + y.length) : 1 };
	}
	// split a differing run word by word where both sides have as many words
	function split(runs) {
		var out = [];
		runs.forEach(function(r) {
			var n = r[1] - r[0];
			if (n > 1 && n === r[3] - r[2]) for (var k = 0; k < n; k++) out.push([r[0] + k, r[0] + k + 1, r[2] + k, r[2] + k + 1, r[4]]);
			else out.push(r);
		});
		return out;
	}
	function joined(ws) { return ws.map(function(w) { return w.text; }).join(' '); }

	function settlePlaces(project, work, first, blind) {
		var places = [], skipped = [], seen = {};
		var W = lines(work), others = [['transcription', lines(first)], ['blind reading', lines(blind)]];
		var multi = function(L) { var p = {}; L.forEach(function(l) { p[l.page] = 1; }); return Object.keys(p).length > 1; };
		var many = multi(W);
		W.forEach(function(l) {
			if (!l.words.length) return;
			var cmp = [];
			others.forEach(function(o) {
				var m = o[1].filter(function(x) { return x.n === l.n && (pageOf(x.page) === pageOf(l.page) || (!many && !multi(o[1]))); })[0];
				if (!m || !m.words.length) return;
				var al = align(l.words, m.words);
				// words may differ while most letters agree, as in badly divided text
				var a = letters(joined(l.words)), b = letters(joined(m.words));
				if (a === b) return cmp.push({ from: o[0], words: m.words, runs: null });
				if (al.alike < 0.34) { if (skipped.indexOf(l) < 0) skipped.push(l); return; }
				cmp.push({ from: o[0], words: m.words, runs: split(al.runs) });
			});
			// where any reading differs in its letters, or the text is unclear
			var spans = [];
			cmp.forEach(function(c) {
				(c.runs || []).forEach(function(r) {
					if (r[4] || letters(joined(l.words.slice(r[0], r[1]))) === letters(joined(c.words.slice(r[2], r[3])))) return;
					// a word only the other reading has: shown with the word beside it
					var s = r[0], e = r[1];
					if (s === e) { if (s > 0) s--; else e++; }
					spans.push([s, Math.min(e, l.words.length)]);
				});
			});
			l.words.forEach(function(w, i) { if (w.unclear) spans.push([i, i + 1]); });
			spans.sort(function(a, b) { return a[0] - b[0] || a[1] - b[1]; });
			var merged = [];
			spans.forEach(function(s) { var p = merged[merged.length - 1]; if (p && s[0] < p[1]) p[1] = Math.max(p[1], s[1]); else merged.push(s.slice()); });
			var total = l.words.reduce(function(t, w) { return t + w.text.length + 1; }, 0);
			merged.forEach(function(s) {
				var ws = l.words.slice(s[0], s[1]), text = joined(ws), readings = [];
				var offer = function(t, from) {
					if (!letters(t)) return;
					var r = readings.filter(function(x) { return letters(x.text) === letters(t) && x.text.split(' ').length === t.split(' ').length; })[0];
					if (r) r.from.push(from); else readings.push({ text: t, from: [from] });
				};
				offer(text, 'present text');
				cmp.forEach(function(c) {
					if (!c.runs) return offer(text, c.from);
					var b0 = null, b1 = 0;
					c.runs.forEach(function(r) {
						if (r[4]) { for (var k = r[0]; k < r[1]; k++) if (k >= s[0] && k < s[1]) { var at = r[2] + k - r[0]; if (b0 == null) b0 = at; b1 = at + 1; } }
						else if (r[0] === r[1] ? r[0] >= s[0] && r[0] <= s[1] && l.words.length : r[0] < s[1] && r[1] > s[0]) { if (b0 == null) b0 = r[2]; b1 = Math.max(b1, r[3]); }
					});
					if (b0 != null) offer(joined(c.words.slice(b0, b1)), c.from);
				});
				var unclear = ws.some(function(w) { return w.unclear; });
				if (readings.length < 2 && !unclear) return;
				// the order gives nothing away about which reading is whose
				readings.sort(function(a, b) { return a.text < b.text ? -1 : a.text > b.text ? 1 : 0; });
				var before = l.words.slice(0, s[0]).reduce(function(t, w) { return t + w.text.length + 1; }, 0);
				var key = [pageOf(l.page), l.n, s[0], readings.map(function(r) { return letters(r.text); }).join('/')].join('|');
				if (seen[key]) return;
				seen[key] = 1;
				places.push({ key: key, page: l.page, line: l.n, lineText: joined(l.words), text: text, readings: readings, unclear: unclear,
					start: ws[0].start, end: ws[ws.length - 1].end, lineStart: l.start, lineEnd: l.end, chars: ws.reduce(function(t, w, i) { return t.concat(i ? [{ ch: ' ', start: ws[i - 1].end, end: w.start }] : [], w.chars); }, []),
					at: [before / total, (before + text.length) / total] });
			});
		});
		// a place settled earlier may still differ from a reading: found by its line and the words it began at
		var done = project && project.settled || {};
		var open = places.filter(function(p) {
			return !Object.keys(done).some(function(k) { var d = done[k]; return pageOf(d.page) === pageOf(p.page) && d.line === p.line && letters(d.choice) === letters(p.text) && (k === p.key || d.word === +p.key.split('|')[2]); });
		});
		// what a closer look read there (closer.js) is one more choice; the key stays as it was
		open.forEach(function(p) {
			var k = (project && project.looks || {})[p.key];
			if (!k || !letters(k.reading)) return;
			var r = p.readings.filter(function(x) { return x.text === k.reading; })[0];
			if (r) r.from.push('closer look'); else p.readings.push({ text: k.reading, from: ['closer look'] });
		});
		return { places: open, skipped: skipped.map(function(l) { return (l.page ? l.page + '.' : '') + l.n; }) };
	}

	function balanced(s) {
		var st = [], ok = true;
		s.replace(TAG, function(t) {
			var m = /^<(\/?)([\w:]+)[^>]*?(\/?)>$/.exec(t);
			if (!m || m[3]) return '';
			if (m[1]) { if (st.pop() !== m[2]) ok = false; } else st.push(m[2]);
			return '';
		});
		return ok && !st.length;
	}
	var MARKED = 'This place has other markup inside it, so it cannot be changed here. Correct it in Source or Editor.';
	// take in the tags that stand against the place on both sides, a pair at a time
	function widen(xml, a, z) {
		for (;;) {
			var l = /<([\w:]+)[^>\/]*>$/.exec(xml.slice(0, a)), r = /^<\/([\w:]+)>/.exec(xml.slice(z));
			if (l && r && l[1] === r[1]) { a -= l[0].length; z += r[0].length; continue; }
			// one side only, when that is what closes a tag opened or shut inside the place
			var inner = xml.slice(a, z);
			if (!balanced(inner)) {
				if (r && balanced(inner + r[0])) return [a, z + r[0].length];
				if (l && balanced(l[0] + inner)) return [a - l[0].length, z];
			}
			return [a, z];
		}
	}
	// the reason the edition's schema allows for lost text
	function lostReason(project) {
		var a = project && E.specAttributes ? (E.specAttributes('supplied', project) || {}).reason : null, v = a && a.closed && a.values || [];
		return !v.length ? 'lost' : ['lost', 'damaged', 'damage', 'illegible'].filter(function(x) { return v.indexOf(x) >= 0; })[0] || v[0];
	}
	function settleText(work, place, choice, project) {
		var xml = String(work || ''), chars = place.chars, a = place.start, z = place.end;
		if (choice == null) {
			if (place.unclear) return { xml: xml };
			var w = widen(xml, a, z), in_ = xml.slice(w[0], w[1]);
			if (!balanced(in_)) return { error: MARKED };
			return { xml: xml.slice(0, w[0]) + '<unclear>' + in_ + '</unclear>' + xml.slice(w[1]) };
		}
		var want = Array.from(String(choice).normalize('NFC').replace(/\s+/g, ' ').trim());
		if (!want.length) return { error: 'Write the reading first.' };
		var had = chars.some(function(c) { return /[\[\]]/.test(c.ch); }), lost = !had && /[\[\]]/.test(want.join(''));
		if (lost && /[\[\]]/.test(want.join('').replace(/\[[\p{L}\p{M}\p{N}]+\]/gu, ''))) return { error: 'Put only the lost letters in square brackets, as in corpu[s].' };
		var have = chars.map(function(c) { return c.ch; }), i = 0, j = 0;
		while (i < want.length && i < have.length && want[i] === have[i]) i++;
		while (j < want.length - i && j < have.length - i && want[want.length - 1 - j] === have[have.length - 1 - j]) j++;
		if (i < have.length - j || i < want.length - j) {
			// only the letters that change are replaced, so markup round the others stays
			var from = i < have.length - j ? chars[i].start : i ? chars[i - 1].end : a, to = i < have.length - j ? chars[have.length - 1 - j].end : from;
			var old = xml.slice(from, to);
			if (/<(?!\/?unclear\b)/.test(old)) return { error: MARKED };
			// an unclear tag inside the change is kept, empty of letters, so that the tags still pair; it is taken off below
			var tags = (old.match(TAG) || []).join(''), put = esc(want.slice(i, want.length - j).join('')).replace(/\[([^\[\]]+)\]/g, lost ? '<supplied reason="' + lostReason(project) + '">$1</supplied>' : '$&') + tags;
			xml = xml.slice(0, from) + put + xml.slice(to);
			z += put.length - old.length;
		}
		// the editor is sure of it: no longer unclear
		var g = widen(xml, a, z), part = xml.slice(g[0], g[1]);
		if (/<\/?unclear\b/.test(part)) {
			if (!balanced(part)) return { error: MARKED };
			xml = xml.slice(0, g[0]) + part.replace(/<\/?unclear\b[^>]*>/g, '') + xml.slice(g[1]);
		}
		return { xml: xml };
	}
	function lineOf(xml, page, n) { return lines(xml).filter(function(l) { return l.n === n && pageOf(l.page) === pageOf(page); })[0]; }

	function settle(project, blocks, place, choice) {
		var r = settleText(blocks.WORK, place, choice, project);
		if (r.error) return r.error;
		var before = blocks.WORK.slice(place.lineStart, place.lineEnd), said = choice == null ? place.text : String(choice).normalize('NFC').replace(/\s+/g, ' ').trim();
		blocks.WORK = r.xml;
		var now = lineOf(r.xml, place.page, place.line), others = place.readings.map(function(x) { return x.text; }).filter(function(t) { return t !== said; });
		var note = '- line ' + place.line + (place.page ? ' (page ' + place.page + ')' : '') + ': ' + (choice == null ? 'the editor could not decide “' + said + '” from the image; it is marked unclear' : 'the editor read “' + said + '” on the image')
			+ (others.length ? ' (also proposed: ' + others.map(function(t) { return '“' + t + '”'; }).join(', ') + ')' : '') + '.';
		blocks.DECISIONS = String(blocks.DECISIONS || '').replace(/\s+$/, '') + (blocks.DECISIONS ? '\n' : '') + note;
		project.settled = project.settled || {};
		project.settled[place.key] = { page: place.page, line: place.line, word: +place.key.split('|')[2], choice: said, unsure: choice == null, was: place.text, readings: place.readings, before: before, after: now ? r.xml.slice(now.start, now.end) : '', note: note, at: new Date().toISOString() };
		return '';
	}
	function unsettle(project, blocks, key) {
		var d = project.settled && project.settled[key];
		if (!d) return false;
		var l = lineOf(blocks.WORK, d.page, d.line), back = !!l && blocks.WORK.slice(l.start, l.end) === d.after;
		if (back) blocks.WORK = blocks.WORK.slice(0, l.start) + d.before + blocks.WORK.slice(l.end);
		blocks.DECISIONS = String(blocks.DECISIONS || '').split('\n').filter(function(x) { return x !== d.note; }).join('\n');
		delete project.settled[key];
		return back;
	}

	function colOf(n) { var a = String(n).split('.'); return a.length > 1 ? a[0] : '1'; }
	function pointsKey(page, line) { return pageOf(page) + '|' + colOf(line); }
	// the image of a page: named after it, or the only one there is
	function imageKeys(project) {
		var out = [];
		(project.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (im.url) out.push(m.id + '/' + im.name); }); });
		return out;
	}
	function imageOf(project, page) {
		var keys = imageKeys(project), lb = project.lineBoxes || {}, want = pageOf(page);
		if (keys.length < 2) return keys[0] || '';
		return keys.filter(function(k) {
			if (!want) return false;
			if (lb[k] && lb[k].page != null && pageOf(lb[k].page) === want) return true;
			var f = pageOf(k.split('/').pop().replace(/\.[a-z]+$/i, ''));
			return f === want || new RegExp('(^|[^0-9a-z])0*' + want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$').test(f);
		})[0] || '';
	}
	function settleSpot(project, work, page, line, at) {
		var col = colOf(line), all = lines(work).filter(function(l) { return pageOf(l.page) === pageOf(page) && colOf(l.n) === col; });
		var i = all.map(function(l) { return l.n; }).indexOf(line), N = all.length;
		if (i < 0) return null;
		var mid = (at[0] + at[1]) / 2, len = Math.max(.02, at[1] - at[0]), set = (project.linePoints || {})[pointsKey(page, line)];
		if (set && imageKeys(project).indexOf(set.key) >= 0) {
			var p = set.points, t = N > 1 ? i / (N - 1) : 0, mix = function(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
			var s = mix(p[0], p[2], t), e = mix(p[1], p[3], t), c = mix(s, e, mid);
			return { key: set.key, x: c[0], y: c[1], w: Math.abs(e[0] - s[0]) * len, pitch: N > 1 ? Math.abs(p[2][1] - p[0][1]) / (N - 1) : .03, mid: s[0] === e[0] ? null : s[0] < e[0] ? [s, e] : [e, s] };
		}
		var key = imageOf(project, page), lb = (project.lineBoxes || {})[key], c0 = lb && lb.columns && lb.columns[/^\d+$/.test(col) ? col - 1 : col.toLowerCase().charCodeAt(0) - 97];
		// boxes that do not match the text line for line would show the wrong line
		if (!c0 || c0.lines.length !== N) return null;
		var b = c0.lines[i], rtl = /[\u0590-\u08ff]/.test(joined(all[i].words));
		var x = b[0] + (b[2] - b[0]) * (rtl ? 1 - mid : mid);
		return { key: key, x: x / lb.width, y: E.lineYAt(b, x) / lb.height, w: (b[2] - b[0]) * len / lb.width, pitch: (b[4] ? 2 * b[4].half : b[3] - b[1]) / lb.height,
			mid: b[4] && b[4].mid && b[4].mid.length > 1 ? b[4].mid.map(function(p) { return [p[0] / lb.width, p[1] / lb.height]; }) : null };
	}
	function lineCounts(project, key, work) {
		var lb = (project && project.lineBoxes || {})[key], tr = project && project.phases && project.phases.transcribe, cols = [], names = [];
		if (work == null) work = tr && tr.approved && tr.approved.WORK || '';
		if (!lb || !lb.columns || !work) return null;
		lines(work).forEach(function(l) {
			if (imageOf(project, l.page) !== key) return;
			var c = pointsKey(l.page, l.n), i = names.indexOf(c);
			if (i < 0) { i = names.push(c) - 1; cols.push(0); }
			cols[i]++;
		});
		if (!cols.length) return null;
		var found = lb.columns.map(function(c) { return c.lines.length; });
		return { text: cols, found: found, same: cols.join() === found.join() };
	}
	function settleExamples(work, want, place) {
		var out = [], L = lines(work);
		want.forEach(function(letter) {
			var got = 0;
			L.forEach(function(l) {
				var total = l.words.reduce(function(t, w) { return t + w.text.length + 1; }, 0), at = 0;
				l.words.forEach(function(w) {
					var i = w.text.indexOf(letter);
					if (got < 2 && i >= 0 && !w.unclear && !(l.n === place.line && l.page === place.page) && !out.some(function(o) { return o.letter === letter && o.line === l.n && o.page === l.page; })) {
						got++; out.push({ letter: letter, page: l.page, line: l.n, word: w.text, at: [(at + i) / total, (at + i + 1) / total] });
					}
					at += w.text.length + 1;
				});
			});
		});
		return out;
	}

	E.lineCounts = lineCounts; E.settleSpot = settleSpot; E.settleExamples = settleExamples; E.imageOfPage = imageOf; E.linePointsKey = pointsKey;
	E.settleLines = lines; E.settleLetters = letters;
	E.settlePlaces = settlePlaces; E.settleText = settleText; E.settle = settle; E.unsettle = unsettle;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
