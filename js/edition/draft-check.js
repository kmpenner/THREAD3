/*
	edition/draft-check.js - an imported draft (Kraken, eScriptorium,
	Transkribus ...) checked line by line. The model sees each line of the
	image, cut level and numbered, beside what the recogniser read, and
	returns only the lines it would change. In the IDG trial (2026-12) this
	made fewer errors than either the recogniser or the model alone on four
	pages of five. The result is a new draft for the editor to go through:
	nothing is approved here. Part of T3ED (thread3-edition.js).

	checkPages(project, work)      -> { pages: [{ page, key, lines }], unplaced }: the lines whose place on an image is
	                                  known, from the zones of an imported layout file, else from the line boxes.
	                                  line { i, page, n, text, marked, box }: i is its number in the task, marked has
	                                  doubtful words in ⟦ ⟧, box is as T3ENH.cut takes it (closer.js). unplaced lists the rest
	checkSheets(lines, w, h)       -> [{ w, h, rows: [{ i, box, x, y, w, h, k }] }]: how to lay the crops on numbered
	                                  sheets, for an image w by h; k is the enlargement
	draftCheckPrompt(project, page, urls) -> the prompt for one page; urls are its sheets
	readDraftCheck(text, lines)    -> [{ i, text }], the lines the reply changes; throws when it is not in the form asked
	correctLines(work, page, replies) -> { xml, changes, held }: words that stay keep their markup. held are lines not
	                                  changed, with why
	recordDraftCheck(project, stage, results, meta) -> the new cycle, or null when nothing changed; results are
	                                  [{ page, text }]. The cycle's draftCheck is { model, lines, unplaced, changes, held }
	undoDraftChange(cycle, k)      -> true when change k could be put back
*/
(function(E) {
	'use strict';
	var late = function(n) { return function() { return E[n].apply(null, arguments); }; };
	var attr = late('attr'), approvedWork = late('approvedWork');
	function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
	function nums(s) { return String(s || '').trim().split(/\s+/).map(function(p) { return p.split(',').map(Number); }).filter(function(p) { return p.length === 2 && isFinite(p[0]) && isFinite(p[1]); }); }
	function share(a, q) { return a.length ? a.slice().sort(function(x, y) { return x - y; })[Math.min(a.length - 1, Math.floor(a.length * q))] : 0; }
	function along(mid, x) {
		if (x <= mid[0][0]) return mid[0][1];
		for (var i = 1; i < mid.length; i++) if (x <= mid[i][0]) return mid[i - 1][1] + (mid[i][1] - mid[i - 1][1]) * (x - mid[i - 1][0]) / ((mid[i][0] - mid[i - 1][0]) || 1);
		return mid[mid.length - 1][1];
	}

	/*
		The part of the image that shows one line: along its baseline, as high
		as most of its outline (one tall letter does not make the crop tall),
		and a little over. w, h: the size the coordinates are in.
	*/
	function cropBox(b, base, pts, w, h) {
		var side = w * .01, x0 = Math.max(0, b[0] - side), x1 = Math.min(w, b[2] + side), mid = null, up, dn;
		base = base.slice().sort(function(p, q) { return p[0] - q[0]; }).filter(function(p, i, a) { return !i || p[0] > a[i - 1][0]; });
		if (base.length > 1) {
			mid = base;
			var off = pts.map(function(p) { return p[1] - along(mid, p[0]); }), above = off.filter(function(o) { return o < 0; }), below = off.filter(function(o) { return o > 0; });
			up = above.length ? share(above, .2) : 0; dn = below.length ? share(below, .8) : 0;
			if (dn - up < 4) { mid = null; }
		}
		if (!mid) return [x0 / w, Math.max(0, b[1] - (b[3] - b[1]) * .06) / h, x1 / w, Math.min(h, b[3] + (b[3] - b[1]) * .06) / h];
		var m = (dn - up) * .12 + h * .001, ref = along(mid, (x0 + x1) / 2);
		return [x0 / w, (ref + up - m) / h, x1 / w, (ref + dn + m) / h, mid.map(function(p) { return [p[0] / w, (p[1] - ref) / h]; })];
	}
	// the line zones of an imported facsimile, by id, with their surface
	function zones(project) {
		var out = {}, s = -1;
		String(approvedWork(project, 'layout') || '').replace(/<surface\b([^>]*)>([\s\S]*?)<\/surface>/g, function(m, a, body) {
			var w = +attr(a, 'lrx'), h = +attr(a, 'lry'); s++;
			if (!(w > 0 && h > 0)) return m;
			var pic = attr((/<graphic\b[^>]*>/.exec(body) || [''])[0], 'url') || '';
			// words and baselines stand inside their line's zone
			body.replace(/<zone\b([^>]*[^>\/])>((?:<zone\b[^>]*\/>|\s)*)<\/zone>|<zone\b([^>]*)\/>/g, function(z, open, kids, alone) {
				var t = open || alone, id = attr(t, 'xml:id'), b = ['ulx', 'uly', 'lrx', 'lry'].map(function(k) { return attr(t, k) == null ? NaN : +attr(t, k); });
				if (!id || b.some(isNaN)) return z;
				var base = /<zone\b[^>]*type="baseline"[^>]*>/.exec(kids || '');
				out[id] = { surface: s, pic: pic, box: cropBox(b, base ? nums(attr(base[0], 'points')) : [], attr(t, 'points') ? nums(attr(t, 'points')) : [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], w, h) };
				return z;
			});
			return m;
		});
		out.surfaces = s + 1;
		return out;
	}
	function boxOfLine(project, work, l) {
		if (!(project.lineBoxes && Object.keys(project.lineBoxes).length)) return null;
		var s = E.settleSpot(project, work, l.page, l.n, [0, 1]);
		// the four clicks (linePoints) are too rough to read a line from
		if (!s || (project.linePoints || {})[E.linePointsKey(l.page, l.n)]) return null;
		var up = s.pitch * .56, b = [Math.max(0, s.x - s.w / 2 - .01), s.y - up, Math.min(1, s.x + s.w / 2 + .01), s.y + up];
		if (s.mid) b.push(s.mid.map(function(p) { return [p[0], p[1] - s.y]; }));
		return { key: s.key, box: b };
	}
	function tagAround(work, w) {
		var i = work.lastIndexOf('<w', w.start - 1);
		return i >= 0 && /[\s>]/.test(work[i + 2] || '') && work.lastIndexOf('</w>', w.start - 1) < i ? work.slice(i, work.indexOf('>', i) + 1) : '';
	}
	function checkPages(project, work) {
		var Z = zones(project), keys = [], pages = [], unplaced = [], byKey = {};
		(project.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (im.url) keys.push(m.id + '/' + im.name); }); });
		var lbs = {};
		String(work || '').replace(/<lb\b[^>]*>/g, function(t, at) { lbs[at + t.length] = attr(t, 'facs'); return t; });
		var all = E.settleLines(work), times = {};
		all.forEach(function(l) { times[l.page + '|' + l.n] = (times[l.page + '|' + l.n] || 0) + 1; });
		all.forEach(function(l) {
			if (!l.words.length) return;
			// two lines of a page with one number cannot be told apart in a reply
			if (times[l.page + '|' + l.n] > 1) { unplaced.push({ page: l.page, n: l.n }); return; }
			var z = Z[String(lbs[l.start] || '').replace(/^#/, '')], spot = null;
			if (z) {
				// the page's own image, else the image in the same place among them when there are as many as pages
				var key = E.imageOfPage(project, l.page) || (keys.length === Z.surfaces ? keys[z.surface] : '');
				if (keys.length > 1 && keys.length === Z.surfaces) key = keys[z.surface];
				var named = z.pic ? keys.filter(function(k) { return k.slice(k.indexOf('/') + 1) === z.pic; }) : [];
				if (named.length === 1) key = named[0];
				if (key) spot = { key: key, box: z.box };
			} else spot = boxOfLine(project, work, l);
			if (!spot) { unplaced.push({ page: l.page, n: l.n }); return; }
			var id = l.page + '|' + spot.key, pg = byKey[id];
			if (!pg) { pg = byKey[id] = { page: l.page, key: spot.key, lines: [] }; pages.push(pg); }
			pg.lines.push({ i: pg.lines.length + 1, page: l.page, n: l.n, box: spot.box, text: l.words.map(function(w) { return w.text; }).join(' '),
				marked: l.words.map(function(w) { return w.unclear || /\scert="low"/.test(tagAround(work, w)) ? '⟦' + w.text + '⟧' : w.text; }).join(' ') });
		});
		return { pages: pages, unplaced: unplaced };
	}

	// a line about 110 pixels high, no crop wider than 2000 and no sheet much higher than 1500: a model shrinks what is larger
	function checkSheets(lines, w, h) {
		var LEFT = 70, GAP = 8, hs = lines.map(function(l) { return (l.box[3] - l.box[1]) * h; }), wide = Math.max.apply(null, [1].concat(lines.map(function(l) { return (l.box[2] - l.box[0]) * w; })));
		var k = Math.min(3, 110 / Math.max(1, share(hs, .5)), 2000 / wide), out = [], cur = null;
		lines.forEach(function(l, j) {
			var rw = Math.max(1, Math.round((l.box[2] - l.box[0]) * w * k)), rh = Math.max(1, Math.round(hs[j] * k));
			if (!cur || cur.h + rh > 1500 && cur.rows.length) { cur = { w: 0, h: 0, rows: [] }; out.push(cur); }
			cur.rows.push({ i: l.i, box: l.box, x: LEFT, y: cur.h, w: rw, h: rh, k: k });
			cur.h += rh + GAP; cur.w = Math.max(cur.w, rw + LEFT);
		});
		return out;
	}

	function draftCheckPrompt(project, page, urls) {
		var lang = project && project.item && project.item.language || '', signs = E.signNote ? E.signNote(project) : '', rtl = E.textDir(lang) === 'rtl' || !lang && page.lines.some(function(l) { return /[\u0590-\u08ff]/.test(l.text); }), any = page.lines.some(function(l) { return l.marked !== l.text; });
		var t = 'A text-recognition program has read a page of a manuscript' + (lang || rtl ? ' (' + [lang, rtl ? 'written right to left' : ''].filter(Boolean).join(', ') + ')' : '') + '. Below are its lines: first as images, each with its line number in red at the left, then as the program\'s draft.'
			+ (any ? ' Words it was unsure of are in ⟦ ⟧.' : '') + ' An image may show the edges of the lines above and below: read only the middle line.\n\n'
			+ 'Check every word letter by letter against the image, and correct what the program misread. Transcribe what the scribe wrote, including the scribe\'s own errors and unusual spellings; do not expand, normalize or complete from memory of the text. '
			+ 'Keep the draft\'s way of writing abbreviation marks, punctuation and letter forms, and do not change a word only for these' + (signs ? ', unless the sign list above says otherwise' : '') + '. If you cannot settle a letter, leave the draft as it is.\n\n'
			+ 'Return only the lines that need a change, one per line, as: number, a tab, the whole corrected line without ⟦ ⟧. No comments. If nothing needs changing, return NONE.';
		return { system: 'You check a machine transcription against the manuscript image, letter by letter, as written.', parts: [{ type: 'text', text: (signs ? signs + '\n\n# The page\n\n' : '') + t }]
			.concat(urls.map(function(u) { return { type: 'image_url', image_url: { url: u } }; }))
			.concat([{ type: 'text', text: 'The draft:\n' + page.lines.map(function(l) { return l.i + '\t' + l.marked; }).join('\n') }]) };
	}
	function readDraftCheck(text, lines) {
		var out = {}, said = false;
		String(text || '').split('\n').forEach(function(r) {
			if (/^[\s*`]*NONE[\s.*`]*$/i.test(r)) { said = true; return; }
			var m = /^\s*(\d+)\s*(?:\t|[|:.]\s|\s{2,}|\s)\s*(\S.*)$/.exec(r), i = m && +m[1];
			if (!m || !lines.some(function(l) { return l.i === i; })) return;
			said = true;
			var t = m[2].replace(/[⟦⟧]/g, '').normalize('NFC').replace(/\s+/g, ' ').trim(), was = lines.filter(function(l) { return l.i === i; })[0].text;
			if (t && t !== was.normalize('NFC')) out[i] = t; else delete out[i];
		});
		if (!said) throw new Error('The reply is not a list of numbered lines, nor NONE. Ask again, or try another model.');
		return Object.keys(out).map(function(i) { return { i: +i, text: out[i] }; });
	}

	// words aligned exactly: the runs that differ, [aFrom, aTo, bFrom, bTo]
	function differ(a, b) {
		var L = [], i, j, out = [], s = null;
		for (i = a.length; i >= 0; i--) { L[i] = []; for (j = b.length; j >= 0; j--) L[i][j] = i === a.length || j === b.length ? 0 : a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]); }
		i = j = 0;
		while (i < a.length || j < b.length) {
			if (i < a.length && j < b.length && a[i] === b[j]) { if (s) { out.push([s[0], i, s[1], j]); s = null; } i++; j++; continue; }
			s = s || [i, j];
			if (j >= b.length || i < a.length && L[i + 1][j] >= L[i][j + 1]) i++; else j++;
		}
		if (s) out.push([s[0], i, s[1], j]);
		return out;
	}
	var MARKED = 'it has other markup where the change falls: correct it in Source or Editor';
	// new letters for a word with markup inside it: the letters that stay keep theirs. null where a change falls on a tag
	function correctWord(xml, w, text) {
		var old = [], now = text.match(/\P{M}\p{M}*|\p{M}+/gu) || [], bad = false;
		w.chars.forEach(function(c) {
			var p = old[old.length - 1];
			if (p && /^\p{M}/u.test(c.ch)) { p.ch += c.ch; p.end = c.end; } else old.push({ ch: c.ch, start: c.start, end: c.end });
		});
		differ(old.map(function(c) { return c.ch.normalize('NFC'); }), now).reverse().forEach(function(r) {
			var a = r[1] > r[0] ? old[r[0]].start : r[0] ? old[r[0] - 1].end : w.start, z = r[1] > r[0] ? old[r[1] - 1].end : r[0] < old.length ? old[r[0]].start : w.end;
			// whether a letter added beside a tag belongs inside it is for the editor to say
			if (/</.test(xml.slice(a, z)) || a === z && (xml[a] === '<' || xml[a - 1] === '>')) { bad = true; return; }
			xml = xml.slice(0, a) + esc(now.slice(r[2], r[3]).join('')) + xml.slice(z);
		});
		return bad ? null : xml;
	}
	// one line of the text (E.settleLines) with new words: { xml, zones: ids of the words whose reading changed } or { error }
	function correctLine(xml, l, text) {
		var old = l.words.map(function(w) { return w.text.normalize('NFC'); }), now = text.split(' '), ids = [], bad = false;
		var take = function(a, z) {   // the whole <w> elements round a stretch of words
			var o = /<w\b[^>]*>$/.exec(xml.slice(l.start, a)), c = /^<\/w>/.exec(xml.slice(z));
			return [o ? a - o[0].length : a, c ? z + 4 : z];
		};
		var note = function(t) { var f = t && attr(t, 'facs'); if (f) ids.push(f); };
		differ(old, now).reverse().forEach(function(r) {
			var words = l.words.slice(r[0], r[1]), put = now.slice(r[2], r[3]);
			if (words.length && words.length === put.length) {
				for (var k = words.length - 1; k >= 0; k--) {
					var w = words[k], tag = tagAround(xml, w), at = tag ? xml.lastIndexOf(tag, w.start) : -1;
					if (/</.test(xml.slice(w.start, w.end))) {
						var inside = correctWord(xml, w, put[k]);
						if (inside == null) { bad = true; return; }
						xml = inside; continue;
					}
					xml = xml.slice(0, w.start) + esc(put[k]) + xml.slice(w.end);
					// how sure the recogniser was of the old reading says nothing of the new one
					if (/\scert="low"/.test(tag)) { note(tag); xml = xml.slice(0, at) + tag.replace(/\scert="low"/, '') + xml.slice(at + tag.length); }
				}
				return;
			}
			if (!words.length) {
				var b = l.words[r[0] - 1], n = l.words[r[0]], p;
				if (b) { p = take(b.start, b.end)[1]; if (/^<\//.test(xml.slice(p))) { bad = true; return; } xml = xml.slice(0, p) + ' ' + esc(put.join(' ')) + xml.slice(p); }
				else if (n) { p = take(n.start, n.end)[0]; if (/>$/.test(xml.slice(l.start, p))) { bad = true; return; } xml = xml.slice(0, p) + esc(put.join(' ')) + ' ' + xml.slice(p); }
				else bad = true;
				return;
			}
			var s = take(words[0].start, words[words.length - 1].end), part = xml.slice(s[0], s[1]);
			if (/<(?!\/?w\b)/.test(part) || (part.match(/<w\b/g) || []).length !== (part.match(/<\/w>/g) || []).length) { bad = true; return; }
			(part.match(/<w\b[^>]*>/g) || []).forEach(note);
			if (!put.length) { if (/\s/.test(xml[s[1]] || '')) s[1]++; else if (/[ \t]/.test(xml[s[0] - 1] || '')) s[0]--; }
			xml = xml.slice(0, s[0]) + esc(put.join(' ')) + xml.slice(s[1]);
		});
		return bad ? { error: MARKED } : { xml: xml, zones: ids };
	}
	function dropCertainty(xml, ids) {
		return ids.length ? xml.replace(/\n?<certainty\b[^>]*\/>/g, function(t) { return ids.indexOf(attr(t, 'target')) >= 0 ? '' : t; }) : xml;
	}
	function lineOf(work, page, n) { return E.settleLines(work).filter(function(l) { return l.page === page && l.n === n; })[0]; }
	function correctLines(work, page, replies) {
		var changes = [], held = [], xml = work, ids = [];
		replies.forEach(function(r) {
			var d = page.lines.filter(function(l) { return l.i === r.i; })[0];
			if (!d) return;
			var hold = function(why) { held.push({ page: d.page, line: d.n, key: page.key, box: d.box, was: d.text, text: r.text, why: why }); };
			var own = E.settleLetters(r.text), like = E.settleLikeness(own, E.settleLetters(d.text));
			// a reply that slipped a line would write one line's text over another's
			var slipped = page.lines.filter(function(l) { return l !== d && Math.abs(l.i - d.i) < 4 && E.settleLikeness(own, E.settleLetters(l.text)) > like + .2; })[0];
			if (slipped) return hold('it reads like line ' + slipped.n + ', so the reply may have slipped a line');
			var l = lineOf(xml, d.page, d.n), c = l && correctLine(xml, l, r.text);
			if (!c || c.error) return hold(c ? c.error : 'the line is no longer there');
			var before = xml.slice(l.start, l.end), after = lineOf(c.xml, d.page, d.n);
			xml = c.xml; ids = ids.concat(c.zones);
			changes.push({ page: d.page, line: d.n, key: page.key, box: d.box, was: d.text, text: r.text, before: before, after: xml.slice(after.start, after.end) });
		});
		return { xml: dropCertainty(xml, ids), changes: changes, held: held };
	}

	function recordDraftCheck(project, stage, results, meta) {
		var ph = project.phases[stage], last = ph.cycles[ph.cycles.length - 1], blocks = Object.assign({}, ph.status === 'approved' ? ph.approved : last && last.curated);
		if (!blocks.WORK) throw new Error('There is no text to check in this phase.');
		var P0 = checkPages(project, blocks.WORK), all = { changes: [], held: [] }, xml = blocks.WORK, n = 0;
		results.forEach(function(r) {
			var pg = P0.pages.filter(function(p) { return p.page === r.page && (r.key == null || r.key === p.key); })[0];
			if (!pg) throw new Error('Page ' + r.page + ' is no longer in the text.');
			var c = correctLines(xml, pg, readDraftCheck(r.text, pg.lines));
			xml = c.xml; n += pg.lines.length; all.changes = all.changes.concat(c.changes); all.held = all.held.concat(c.held);
		});
		if (!all.changes.length && !all.held.length) return null;
		var err = E.checkXML(xml);
		if (err) throw new Error('The corrected text is not well-formed: ' + err);
		if (ph.status === 'approved') E.reopen(project, stage, 'Line-by-line check of the draft');
		blocks.WORK = xml;
		blocks.NOTES = (blocks.NOTES ? blocks.NOTES.replace(/\s+$/, '') + '\n' : '') + 'Checked line by line against the image by ' + (meta && meta.model || 'a model') + ': ' + all.changes.length + ' of ' + n + ' lines changed.';
		blocks.STATUS = blocks.STATUS || 'done';
		var c = E.startCycle(project, stage, 'Line-by-line check of the draft against the image');
		E.receiveDraft(project, stage, c, E.blocksToText(blocks), meta);
		c.draftCheck = { model: meta && meta.model || '', lines: n, unplaced: P0.unplaced.length, changes: all.changes, held: all.held };
		return c;
	}
	function undoDraftChange(cycle, k) {
		var d = cycle && cycle.draftCheck && cycle.draftCheck.changes[k], work = cycle && cycle.curated.WORK, l = d && !d.undone && lineOf(work, d.page, d.line);
		if (!l || work.slice(l.start, l.end) !== d.after) return false;
		cycle.curated.WORK = work.slice(0, l.start) + d.before + work.slice(l.end);
		d.undone = true;
		return true;
	}

	E.checkPages = checkPages; E.checkSheets = checkSheets; E.draftCheckPrompt = draftCheckPrompt; E.readDraftCheck = readDraftCheck;
	E.correctLine = correctLine; E.dropCertainty = dropCertainty; E.correctLines = correctLines; E.recordDraftCheck = recordDraftCheck; E.undoDraftChange = undoDraftChange;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
