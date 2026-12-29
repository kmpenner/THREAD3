/*
	tools/reread.js - Reread: line comparison of two readings, and the adjudicated decisions.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	var KIND = { A: 'reading', B: 'smoothing', C: 'damage or doubt', D: 'layout', S: 'spacing only' };
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var attr = late('attr'), checks = late('checks'), decisions = late('decisions'), fold = late('fold'), lastCycle = late('lastCycle'), lev = late('lev'), prompt = late('prompt'), strip = late('strip'), stripNotes = late('stripNotes');

	// Latin/Cyrillic look-alikes inside Greek words fold away before comparison, so a
	// look-alike slip is smoothing (B), not a reading difference. foldLookalikes lives
	// in the edition part (T3ED), resolved at call time like T3ED.splice in phases.js;
	// without the edition loaded the comparison simply keeps its old fold.
	var _foldLookalikes = 'unset';
	function foldText(t) {
		if (_foldLookalikes === 'unset') {
			_foldLookalikes = null;
			if (typeof T3ED !== 'undefined' && T3ED.foldLookalikes) _foldLookalikes = T3ED.foldLookalikes;   // eslint-disable-line no-undef
			else if (typeof T3ED_PARTS !== 'undefined' && T3ED_PARTS.foldLookalikes) _foldLookalikes = T3ED_PARTS.foldLookalikes;   // eslint-disable-line no-undef
			else { try { var e = typeof require === 'function' ? require('../thread3-edition.js') : null; _foldLookalikes = (e && e.foldLookalikes) || null; } catch (err) {} }
		}
		return _foldLookalikes ? _foldLookalikes(t) : String(t == null ? '' : t);
	}
	function foldLike(t) { return fold(foldText(t)); }

	function linesOf(xml) {
		var out = [], cur = null, col = '', pg = '';
		stripNotes(xml).split(/(<lb\b[^>]*\/>|<cb\b[^>]*\/>|<pb\b[^>]*\/>)/).forEach(function(part) {
			var pb = part.match(/^<pb\b([^>]*)\/>$/);
			if (pb) { pg = String(attr(pb[1], 'n') || pg).toLowerCase().replace(/^(ff?|fol|folio|pp?|page)\.?\s*/, '').replace(/\s+/g, ''); col = ''; return; }
			var cb = part.match(/^<cb\b([^>]*)\/>$/);
			if (cb) { col = attr(cb[1], 'n') || String(+col + 1); return; }
			var lb = part.match(/^<lb\b([^>]*)\/>$/);
			if (lb) {
				// an unnumbered break continues the numbering; a number already used on the page continues that line
				var num = attr(lb[1], 'n') || String((cur && cur.pg === pg && +cur.num ? +cur.num : 0) + 1);
				// a full id ("162r.c1.1", "162v.a.1") counts by its own last number: the page and column come from <pb> and <cb>
				if (/\./.test(num)) num = num.split('.').pop();
				var n = (col && col !== '1' ? col + '.' : '') + num;
				var same = out.filter(function(l) { return l.pg === pg && l.n === n; })[0];
				if (same) { cur = same; return; }
				cur = { n: n, num: num, raw: '', pg: pg }; out.push(cur); return;
			}
			// text before the first break (a heading written outside the count) is a line of its own, so the sequences still align
			if (!cur && strip(part).trim()) { cur = { n: 'head', num: '0', raw: '', pg: pg }; out.push(cur); }
			if (cur) cur.raw += part;
		});
		return out.map(function(l) {
			var reading = l.raw.replace(/<choice>[\s\S]*?<abbr\b[^>]*>([\s\S]*?)<\/abbr>[\s\S]*?<\/choice>/g, '$1')
				.replace(/<supplied\b[\s\S]*?<\/supplied>/g, '').replace(/<(gap|metamark)\b[^>]*\/>|<metamark\b[\s\S]*?<\/metamark>/g, '');
			return { n: l.n, pg: l.pg, raw: l.raw, text: strip(reading).replace(/[\s·.:;,\-‐]+/g, ''), doubt: /<(unclear|gap|supplied|damage)\b/.test(l.raw) };
		});
	}

	/*
		The two transcriptions, line by line. Kinds of discrepancy (from the
		course's reconciliation week):
		  A  a reading differs: a letter or word read differently or left out
		  B  smoothing: the lines differ only in letterforms, accents or
		     abbreviation, as when one reading normalises what the other keeps
		  C  physical ambiguity: one side marks the place damaged, unclear or lost
		  D  layout: the line division differs, or a line is in only one reading
	*/
	// a reading that holds the text twice: drop the second copy of any repeated run of five or more lines,
	// before numbering, since a repeated number would otherwise fold the copy into the first line
	function dropRepeat(xml) {
		var parts = String(xml || '').split(/(?=<lb\b)/), key = parts.map(function(p) { return foldLike(strip(p.replace(/^<lb\b[^>]*\/>/, '').replace(/<\/?(ab|div|body|text|cb|pb)\b[^>]*>/g, ''))); });
		// the longest run, then the earliest first copy, then the earliest second copy; O(n²) by matching
		// run lengths, row i from row i + 1 (run[j] = how many lines from i and j agree)
		var n = key.length, ids = {}, k = key.map(function(x) { return ids[x] === undefined ? (ids[x] = Object.keys(ids).length) : ids[x]; });
		var full = new Int32Array(n + 1);   // first line at or after i with any text
		full[n] = n; for (var i = n - 1; i >= 0; --i) full[i] = key[i] ? i : full[i + 1];
		var next = new Int32Array(n + 1), run = new Int32Array(n + 1), best = { len: 4, i: 0, j: 0 };
		for (i = n - 1; i >= 0; --i) {
			for (var j = n - 1; j > i; --j) {
				run[j] = k[i] === k[j] ? next[j + 1] + 1 : 0;
				var len = Math.min(run[j], j - i);   // the copies may not overlap
				if (len >= 5 && full[i] < i + len && (len > best.len || (len === best.len && (i < best.i || (i === best.i && j < best.j))))) best = { len: len, i: i, j: j };
			}
			var t = next; next = run; run = t;
			run.fill(0);
		}
		if (best.len < 5) return { xml: xml, dropped: 0 };
		return { xml: parts.slice(0, best.j).concat(parts.slice(best.j + best.len)).join(''), dropped: best.len };
	}

	var _cmpCacheKey = '', _cmpCacheVal = null;
	function compareReadings(first, second) {
		var key = String(first || '').length + ':' + String(first || '').slice(0, 64) + '|' + String(second || '').length + ':' + String(second || '').slice(0, 64);
		if (key === _cmpCacheKey && _cmpCacheVal) return _cmpCacheVal;
		var once = dropRepeat(second), dropped = once.dropped;
		var a = linesOf(first), b = linesOf(once.xml);
		// line numbers restart on each page: match lines by page and number, and compare only the pages the second reading covers
		var paged = a.some(function(l) { return l.pg; }) && b.some(function(l) { return l.pg; });
		if (paged) {
			var bp = {};
			b.forEach(function(l) { bp[l.pg] = 1; });
			a = a.filter(function(l) { return bp[l.pg]; });
			var pages = {};
			a.concat(b).forEach(function(l) { pages[l.pg] = 1; });
			if (Object.keys(pages).length > 1) a.concat(b).forEach(function(l) { if (l.pg) l.n = l.pg + '.' + l.n; });
		}
		/*
			Lines are paired by aligning the two sequences on their text, not on
			their ids: one reading may number a heading as line 1 and the other
			leave it outside the count, or write "L1" for "1.L1". A line paired
			with nothing is a layout difference (D).
		*/
		a.forEach(function(l) { l.f = foldLike(l.text); l.lastN = String(l.n).split('.').pop(); });
		b.forEach(function(l) { l.f = foldLike(l.text); l.lastN = String(l.n).split('.').pop(); });
		var dist = function(x, y) {
			var fx = x.f, fy = y.f, mx = Math.max(1, fx.length, fy.length);
			var idPen = (x.n === y.n || x.lastN === y.lastN) ? 0 : 0.05;
			if (fx === fy) return idPen;
			if (Math.abs(fx.length - fy.length) / mx >= 0.65) return 1 + idPen;
			// fast character-bag overlap filter to avoid O(len^2) lev() on unrelated lines
			var seen = {}, hit = 0;
			for (var k = 0; k < fx.length; k++) seen[fx[k]] = 1;
			for (var k = 0; k < fy.length; k++) if (seen[fy[k]]) hit++;
			if (hit / mx < 0.35) return 1 + idPen;
			return lev(fx, fy) / mx + idPen;
		};
		var GAP = 0.5, M = a.length, N = b.length, D = [], P = [];
		var BAND = Math.max(30, Math.abs(M - N) + 20);
		for (var i = 0; i <= M; ++i) { D.push(new Float64Array(N + 1)); P.push(new Uint8Array(N + 1)); }
		for (i = 1; i <= M; ++i) { D[i][0] = i * GAP; P[i][0] = 1; }
		for (var j = 1; j <= N; ++j) { D[0][j] = j * GAP; P[0][j] = 2; }
		for (i = 1; i <= M; ++i) for (j = 1; j <= N; ++j) {
			var sub = Math.abs(i - j) > BAND ? 1 : Math.min(1, dist(a[i - 1], b[j - 1]));
			var m = D[i - 1][j - 1] + sub, u = D[i - 1][j] + GAP, l = D[i][j - 1] + GAP;
			if (m <= u && m <= l) { D[i][j] = m; P[i][j] = 0; } else if (u <= l) { D[i][j] = u; P[i][j] = 1; } else { D[i][j] = l; P[i][j] = 2; }
		}
		var pair = new Map(), onlyB = [];
		for (i = M, j = N; i > 0 || j > 0;) {
			var k = i && j ? P[i][j] : i ? 1 : 2;
			if (k === 0) { if (dist(a[i - 1], b[j - 1]) < 1) pair.set(a[i - 1], b[j - 1]); else onlyB.push(b[j - 1]); --i; --j; }
			else if (k === 1) --i; else { onlyB.push(b[--j]); }
		}
		var find = function(l) { return pair.get(l); };
		var rows = [];
		a.forEach(function(l) {
			var m = find(l);
			if (!m) { rows.push({ n: l.n, pg: l.pg, kind: 'D', a: l.text, b: '' }); return; }
			if (l.text === m.text) return;
			// word spacing or word-joining punctuation only ("Feb1367" / "Feb 13-67"): kind S, counted apart
			var squash = function(t) { return foldLike(t).replace(/[\s\-‐–—.,:;]+/g, ''); };
			// look-alike-only differences (a Latin o for ο in a Greek word) fold away here: smoothing (B), CER 0 on the line
			var kind = l.doubt || m.doubt ? 'C' : foldLike(l.text) === foldLike(m.text) ? 'B' : squash(l.text) === squash(m.text) ? 'S' : 'A';
			rows.push({ n: l.n, pg: l.pg, kind: kind, a: l.text, b: m.text, cer: lev(foldText(l.text), foldText(m.text)) / Math.max(1, l.text.length) });
		});
		onlyB.reverse().forEach(function(l) { rows.push({ n: l.n, kind: 'D', a: '', b: l.text }); });
		// a word carried over the line break differently: two lines that differ but agree joined
		for (var q = 0; q + 1 < a.length; ++q) {
			var x = a[q], y = a[q + 1], bx = find(x), by = find(y);
			if (bx && by && foldLike(x.text) !== foldLike(bx.text) && foldLike(x.text + y.text) === foldLike(bx.text + by.text))
				rows.forEach(function(r) { if (r.n === x.n || r.n === y.n) r.kind = 'D'; });
		}
		var joinA = a.map(function(l) { return l.text; }).join(''), joinB = b.map(function(l) { return l.text; }).join('');
		if (joinA === joinB) rows.forEach(function(r) { r.kind = 'D'; });
		// the rate counts letters read differently, not letterforms or accents
		var edits = Math.max(joinA.length, joinB.length) <= 2000
			? lev(foldLike(joinA), foldLike(joinB))
			: rows.reduce(function(s, r) {
				if (r.kind === 'D') return s + Math.max((r.a || '').length, (r.b || '').length);
				return s + Math.round((r.cer || 0) * Math.max(1, (r.a || '').length));
			}, 0);
		_cmpCacheKey = key;
		_cmpCacheVal = { cer: edits / Math.max(1, joinA.length, joinB.length), chars: joinA.length, edits: edits, lines: a.length, rows: rows, dropped: dropped };
		return _cmpCacheVal;
	}

	// share of the differing lines that differ only in smoothing (kind B: letterforms,
	// accents, abbreviation, look-alike letters) — the bench's smoothing rate for a
	// comparison. 0 when the readings differ on no line.
	function smoothingRate(cmp) {
		var rows = (cmp && cmp.rows) || [];
		if (!rows.length) return 0;
		return rows.filter(function(r) { return r.kind === 'B'; }).length / rows.length;
	}

	// line numbers DECISIONS discusses: "line 4", "lines 2–3", "l. 7", "lb n=\"9\""
	function discussed(decisions) {
		var set = {};
		String(decisions || '').replace(/(?:\blines?|\bll?\.|\blb\s+n=")\s*([\w.]*\d[\w.]*)(?:\s*[–—-]\s*(\d+))?/gi, function(m, a, b) {
			set[a] = 1;
			if (b && /^\d+$/.test(a)) for (var k = +a; k <= +b && k - a < 50; ++k) set[k] = 1;
			return m;
		});
		// a bare id opening a DECISIONS entry, as in "L1: ..." or "- R12 —": the form the reread prompt asks for
		String(decisions || '').replace(/^[ \t]*(?:[-*]\s*)?(?:\*\*)?((?:[A-Za-z]{1,2}\d*\.)?[LRSF]?\d+(?:\.[LRSF]?\d+)?)(?:\*\*)?\s*[:—–-]/gm, function(m, a) {
			set[a] = 1; set[a.split('.').pop()] = 1; return m;
		});
		return set;
	}
	function adjudicated(decisions, n) {
		var d = discussed(decisions);
		if (d[n] || d[String(n).split('.').pop()]) return true;
		// an id with letters in it (leaf2.l1) is unambiguous: named anywhere, in any phrasing, it is discussed
		return /[A-Za-z]/.test(n) && new RegExp('(^|[^\\w.])' + String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w])').test(String(decisions || ''));
	}

	function independentOf(project) {
		var c = lastCycle(project, 'reread');
		if (!c || !c.independent) return '';
		var m = String(c.independent).match(/=== WORK ===\n([\s\S]*?)(?:\n=== |$)/);
		return m ? m[1] : c.independent;
	}

	/*
		Draft-vote core: three checkers ballot a correction per word
		(words = [{ id, text }], checks = [{ wordId: correction }, ...]).
		A correction different from the draft text is kept only when at
		least two ballots agree on it (2-of-3); a lone ballot and a split
		vote leave the word as drafted. Pure: inputs are not mutated.
		Returns { words: corrected words, changes: [{ id, from, to, votes }] }.
	*/
	function voteCorrections(words, checks) {
		var list = Array.isArray(words) ? words : [], ballots = Array.isArray(checks) ? checks : [];
		var changes = [];
		var out = list.map(function(w) {
			var id = w && w.id, from = w && w.text != null ? String(w.text) : '';
			var tally = {}, order = [];
			ballots.forEach(function(c) {
				if (!c || id == null || !(id in c)) return;
				var v = c[id];
				if (v == null) return;
				v = String(v);
				if (!(v in tally)) { tally[v] = 0; order.push(v); }
				tally[v]++;
			});
			var best = null, bestVotes = 1;
			order.forEach(function(v) { if (tally[v] > bestVotes) { best = v; bestVotes = tally[v]; } });
			if (best != null && best !== from) {
				changes.push({ id: id, from: from, to: best, votes: bestVotes });
				return Object.assign({}, w, { text: best });
			}
			return Object.assign({}, w);
		});
		return { words: out, changes: changes };
	}

	/*
		The facsimile zone id of one word of a raw line: wordIndex counts the
		<w facs="#…"> words of the line in document order (0-based, the form
		layout imports write words with their boxes). Returns the zid without
		the leading #, or null when the line has no such word at that index.
		Carried as `wz` on reread/HTR check jumps so the editor can be taken
		to the word's own box on the image.
	*/
	function wordZoneId(rawLine, wordIndex) {
		var zones = [], m, re = /<w\b[^>]*\bfacs="#([^"]+)"/g, s = String(rawLine || '');
		while ((m = re.exec(s))) zones.push(m[1]);
		var i = +wordIndex;
		return (isNaN(i) || i < 0 || i >= zones.length) ? null : zones[i];
	}

	/*
		Blind line check: where the transcription and the blind reading differ
		on a reading (kinds A and C), a third read of the line's crop alone,
		shown neither candidate, says which side the ink supports. Readings
		shown a candidate keep it (the duel on P.Berl.Leihg. I 24; Exscriptor's
		tie-breaks kept the adjudicator's note 8 times in 11). Key: page|line.
	*/
	function lineKey(r) { return (r.pg || '') + '|' + r.n; }
	function lineCheckRows(first, indep, cap) {
		if (!first || !indep) return [];
		return compareReadings(first, indep).rows.filter(function(r) { return (r.kind === 'A' || r.kind === 'C') && r.a && r.b; }).slice(0, cap || 40);
	}
	// which reading the crop read stands nearer: 'a' (transcription), 'b' (blind reading), or '' (neither clearly)
	function sideOf(r, read) {
		var t = foldLike(String(read || '').replace(/\[\.*\]|[\s·.:;,\-‐]+/g, ''));
		if (!t) return '';
		var da = lev(foldLike(r.a), t), db = lev(foldLike(r.b), t);
		if (da === db) return '';
		return Math.abs(da - db) >= Math.max(1, Math.round(0.1 * t.length)) || Math.min(da, db) === 0 ? (da < db ? 'a' : 'b') : '';
	}
	function lineCheckNote(r, reads) {
		var read = reads && reads[lineKey(r)];
		if (read == null) return '';
		var side = sideOf(r, read);
		return ' | line crop read blind: ' + (read || '(nothing)') + (side === 'a' ? ' (nearer the transcription)' : side === 'b' ? ' (nearer the independent reading)' : '');
	}

	/* ==== the glue: checks, prompts, notes ================================ */

	X.linesOf = linesOf; X.dropRepeat = dropRepeat; X.compareReadings = compareReadings; X.smoothingRate = smoothingRate; X.voteCorrections = voteCorrections; X.wordZoneId = wordZoneId; X.discussed = discussed; X.adjudicated = adjudicated; X.independentOf = independentOf; X.htrTextOf = htrTextOf; X.htrDisagreements = htrDisagreements; X.lineKey = lineKey; X.lineCheckRows = lineCheckRows; X.sideOf = sideOf; X.lineCheckNote = lineCheckNote;

	/* ==== HTR vs model disagreement ====================
		When the witness was also transcribed by a specialist HTR engine
		(a layout import: PAGE/ALTO/hOCR with word zones and confidences),
		diffing it against the model transcription spotlights two failure
		modes a blind second model reading cannot: silent normalization
		(the model smooths accents, case, abbreviations or letterforms the
		HTR keeps diplomatic) and fluent guessing (the model reads straight
		through a place the HTR marks damaged or low-confidence).
	*/
	function cycleWork(c) {
		return (c && ((c.blocks && c.blocks.WORK) || (c.curated && c.curated.WORK))) || '';
	}
	// the text read by a specialist engine: the one imported into Transcribe
	// (its lines or words point to their place on the image), kept when another
	// was approved over it; else the newest cycle with word zones, or whose
	// model names the format or engine
	function htrTextOf(project) {
		var ph = (project.phases || {}).transcribe;
		if (!ph) return '';
		var im = typeof T3ED !== 'undefined' && T3ED.importedWork ? T3ED.importedWork(ph) : '';
		if (/<(w|lb)\b[^>]*\bfacs=/.test(im)) return im;
		var cycles = ph.cycles || [];
		for (var i = cycles.length - 1; i >= 0; --i) {
			var w = cycleWork(cycles[i]);
			if (w && (/<zone\b[^>]*\btype="word"/.test(w) || /PAGE|ALTO|hOCR|layout|Kraken|eScriptorium|Transkribus|Party/i.test(cycles[i].model || ''))) return w;
		}
		return '';
	}
	/*
		HTR transcription against model transcription, line by line (the
		compareReadings alignment), reclassified for the HTR case:
		overnormalized (the lines agree once accents/case are folded — the
		model normalized what the HTR kept), guess (the HTR line is damaged,
		unclear or low-confidence and the model line is fluent), reading
		(both confident, genuinely different), layout, spacing. Returns
		{ rows: [{ n, kind, htr, vlm, cer }], counts, cer }.
	*/
	function htrDisagreements(htrXml, vlmXml) {
		var cmp = compareReadings(htrXml, vlmXml);
		var index = function(xml) {
			var byN = {}, byText = {};
			linesOf(xml).forEach(function(l) {
				if (!(l.n in byN)) byN[l.n] = l;
				if (l.text && !(l.text in byText)) byText[l.text] = l;
			});
			return { byN: byN, byText: byText };
		};
		var hi = index(htrXml), vi = index(vlmXml);
		var find = function(idx, text, n) {
			return idx.byN[n] || idx.byN[String(n).split('.').pop()] || (text ? idx.byText[text] : null) || null;
		};
		var doubtOf = function(l) { return !!l && (l.doubt || /cert="low"/.test(l.raw || '')); };
		var counts = { overnormalized: 0, guess: 0, reading: 0, layout: 0, spacing: 0 };
		var rows = cmp.rows.map(function(r) {
			var hd = doubtOf(find(hi, r.a, r.n)), vd = doubtOf(find(vi, r.b, r.n));
			var kind;
			if (r.kind === 'D') kind = 'layout';
			else if (r.kind === 'S') kind = 'spacing';
			else if (hd && !vd) kind = 'guess';
			else if (r.kind === 'B' || foldLike(r.a) === foldLike(r.b)) kind = 'overnormalized';
			else kind = 'reading';
			counts[kind]++;
			return { n: r.n, kind: kind, htr: r.a, vlm: r.b, cer: r.cer || 0 };
		});
		// a line both readings spell the same produces no comparison row — but if the HTR
		// line is doubtful there and the model line is fluent, the agreement is still a guess
		var hLines = linesOf(htrXml), vLines = linesOf(vlmXml), vByKey = {}, order = {};
		// pages count only when both texts mark them
		var paged2 = hLines.some(function(l) { return l.pg; }) && vLines.some(function(l) { return l.pg; });
		var keyOf = function(l) { return (paged2 ? l.pg : '') + '|' + l.n; };
		vLines.forEach(function(l) { var k = keyOf(l); if (!(k in vByKey)) vByKey[k] = l; });
		hLines.forEach(function(l, i) { order[l.n] = i; order[l.pg + '.' + l.n] = i; });
		var seenN = {};
		rows.forEach(function(r) { seenN[r.n] = 1; });
		hLines.forEach(function(l) {
			var v = vByKey[keyOf(l)];
			if (!v || l.text !== v.text) return;
			var key = paged2 && l.pg ? l.pg + '.' + l.n : l.n;
			if (seenN[key] || seenN[l.n]) return;
			if (doubtOf(l) && !doubtOf(v)) {
				seenN[key] = 1;
				counts.guess++;
				rows.push({ n: key, kind: 'guess', htr: l.text, vlm: v.text, cer: 0 });
			}
		});
		rows.sort(function(x, y) { var ox = order[x.n] === undefined ? 9999 : order[x.n], oy = order[y.n] === undefined ? 9999 : order[y.n]; return ox - oy; });
		return { rows: rows, counts: counts, cer: cmp.cer, chars: cmp.chars };
	}

	var adjudicated = late('adjudicated'), approvedWork = late('approvedWork'), pct = late('pct');
	// this phase's checks, run by checks() in phases.js
	X.KIND = KIND;
	X.checksFor = X.checksFor || {};
	X.checksFor.reread = function(project, work, add, T, blocks) {
		// the facsimile zone of the first differing word of a line, when the line's
		// words carry boxes (layout imports): jump objects carry it as `wz`
		function wzFor(xmlA, xmlB, n) {
			var findLine = function(xml) {
				var ls = linesOf(xml || ''), i;
				for (i = 0; i < ls.length; i++) if (String(ls[i].n) === String(n) || String(ls[i].n).split('.').pop() === String(n).split('.').pop()) return ls[i];
				return null;
			};
			var la = findLine(xmlA), lb = findLine(xmlB);
			if (!la) return null;
			var wordsOf = function(l) { return l ? strip(l.raw).split(/\s+/).filter(Boolean) : []; };
			var aw = wordsOf(la), bw = wordsOf(lb), k = 0;
			while (k < aw.length && k < bw.length && aw[k] === bw[k]) k++;
			if (k >= Math.max(aw.length, bw.length)) k = 0;
			return wordZoneId(la.raw, k);
		}
		var first = approvedWork(project, 'transcribe'), indep = independentOf(project);
		if (first && indep) {
			var cmp = compareReadings(first, indep);
			if (cmp.dropped) add('warn', 'blind_repeated', 'The blind reading holds a run of ' + cmp.dropped + ' lines twice; the second copy was left out of the comparison.');
			if (cmp.chars >= 20 && cmp.cer >= 0.8) add('warn', 'blind_divergent', 'The blind reading and the transcription share almost no text (character error rate ' + pct(cmp.cer) + '). The model may not be able to read this script and may be inventing readings — check a few lines against the image before continuing.');
			// the bench's smoothing rate for this comparison, with the reread cycle's model when it is stored
			var cyc = lastCycle(project, 'reread'), modelNote = cyc && cyc.model ? ' The reread cycle’s model was ' + cyc.model + '.' : '';
			var bLines = cmp.rows.filter(function(r) { return r.kind === 'B'; }).length;
			var rateNote = cmp.rows.length ? ' Smoothing rate: ' + bLines + ' of ' + cmp.rows.length + ' differing line(s) are smoothing (kind B, ' + pct(smoothingRate(cmp)) + ').' + modelNote : modelNote;
			var spacing = cmp.rows.filter(function(r) { return r.kind === 'S'; });
			if (spacing.length) add('ok', 'spacing_only', spacing.length + ' line(s) differ only in word spacing or hyphens/punctuation between words: ' + spacing.slice(0, 8).map(function(r) { return r.n; }).join(', ') + '. They need no decision unless word division matters to the edition.');
			var open = cmp.rows.filter(function(r) { return r.kind !== 'B' && r.kind !== 'S' && !adjudicated(blocks.DECISIONS, r.n); });
			if (open.length) add('warn', 'unadjudicated', open.length + ' of ' + (cmp.rows.length - spacing.length) + ' line(s) where the two readings differ (other than in letterforms, accents or spacing) are not discussed in DECISIONS: '
				+ open.slice(0, 8).map(function(r) { return 'line ' + r.n + ' (' + KIND[r.kind] + ')'; }).join(', ') + '.'
				// say what was matched, so a wrong id in DECISIONS shows as one
				+ (function() { var k = Object.keys(discussed(blocks.DECISIONS)); return k.length ? ' DECISIONS names lines: ' + k.slice(0, 20).join(', ') + (k.length > 20 ? ' …' : '') + '. Refer to each line by the id shown here.' : ' DECISIONS names no line ids; refer to each line by the id shown here.'; })()
				+ ' Give one entry per line, starting with its id, e.g. “line ' + open[0].n + ': the image reads …”.' + rateNote,
				open.map(function(r) { return { label: 'line ' + r.n + (r.a ? ': “' + r.a.slice(0, 40) + '”' : ' (only in the blind reading)') + (r.b ? ' / blind: “' + r.b.slice(0, 40) + '”' : ' / not in the blind reading'), find: 'n="' + r.n.split('.').pop() + '"', wz: wzFor(first, indep, r.n) }; }));
			else add('ok', 'adjudicated', 'Every line where the two readings differ is discussed in DECISIONS ('
				+ cmp.rows.length + ' line(s); character error rate between them ' + pct(cmp.cer) + ').' + rateNote);
			// the approved Transcribe is itself a reading to be checked: where the blind
			// reading differs from it on a reading (not smoothing/spacing), the reference
			// does not settle the line — the image does, and DECISIONS must rest on it
			var substantive = cmp.rows.filter(function(r) { return ['A', 'C', 'D'].indexOf(r.kind) >= 0; });
			if (substantive.length) {
				var discussedN = substantive.filter(function(r) { return adjudicated(blocks.DECISIONS, r.n); }).length;
				add('warn', 'reference_checkable', 'The blind reading differs from the approved Transcribe on ' + substantive.length + ' line(s): '
					+ substantive.slice(0, 8).map(function(r) { return 'line ' + r.n + ' (' + KIND[r.kind] + ')'; }).join(', ') + (substantive.length > 8 ? ' …' : '') + '. '
					+ 'Treat the approved Transcribe as a checkable reading, not as the witness: for each differing line check the IMAGE (the facsimile) itself, not the reference transcription, and let DECISIONS say what the image shows'
					+ (discussedN ? ' — ' + discussedN + ' of these line(s) are already discussed in DECISIONS, which still needs to rest on the image rather than on the reference' : '')
					+ '.' + rateNote,
					substantive.slice(0, 12).map(function(r) { return { label: 'line ' + r.n + (r.a ? ': “' + r.a.slice(0, 40) + '”' : ' (only in the blind reading)') + (r.b ? ' / blind: “' + r.b.slice(0, 40) + '”' : ' / not in the blind reading'), find: 'n="' + r.n.split('.').pop() + '"', wz: wzFor(first, indep, r.n) }; }));
			}
			// the blind line check: a third read of each disputed line from its crop alone. Where it and
			// the blind reading agree against the transcription, two readers who never saw it outvote it,
			// so a reread that still keeps the transcription's words there has to show the image says so
			var reads = cyc && cyc.lineReads;
			if (reads && Object.keys(reads).length) {
				var fin = linesOf(work || blocks.WORK || ''), sides = { a: 0, b: 0, '': 0 }, kept = [];
				cmp.rows.forEach(function(r) {
					if (reads[lineKey(r)] == null) return;
					var sd = sideOf(r, reads[lineKey(r)]); sides[sd]++;
					var f = fin.filter(function(l) { return l.pg === r.pg && l.n === r.n; })[0];
					if (sd === 'b' && f && foldLike(f.text) === foldLike(r.a)) kept.push(r);
				});
				var nChecked = sides.a + sides.b + sides[''];
				add('ok', 'line_check', 'Line check: ' + nChecked + ' disputed line(s) were read again from their crops alone. The crop read stood nearer the transcription on ' + sides.a + ', nearer the blind reading on ' + sides.b + ', and settled neither on ' + sides[''] + '.');
				if (kept.length) add('warn', 'line_check_overruled', kept.length + ' line(s) keep the transcription\u2019s words although the blind reading and the blind crop read both stand against them: '
					+ kept.slice(0, 8).map(function(r) { return 'line ' + r.n + ' “' + r.a.slice(0, 30) + '” / crop “' + String(reads[lineKey(r)]).slice(0, 30) + '”'; }).join('; ')
					+ '. Two readers who never saw the transcription agree here; keep its words only where the image plainly shows them, and say so in DECISIONS.',
					kept.slice(0, 12).map(function(r) { return { label: 'line ' + r.n + ': “' + r.a.slice(0, 40) + '” / crop: “' + String(reads[lineKey(r)]).slice(0, 40) + '”', find: 'n="' + r.n.split('.').pop() + '"', wz: wzFor(first, indep, r.n) }; }));
			}
	}
	// forms no earlier approved transcription in this language has: likely misreadings to check on the image
	var forms = T && T.forms, nForms = forms ? Object.keys(forms).length : 0;
	if (nForms >= 300) {
		var seen = {}, unknown = [];
		X.wordsOf(strip(stripNotes(work))).forEach(function(w) {
			var f = fold(w);
			if (f.length < 3 || forms[f] || seen[f]) return;
			seen[f] = 1; unknown.push(w);
		});
		if (unknown.length) add('info', 'unknown_forms', unknown.length + ' word form(s) appear in none of the earlier approved transcriptions in this language (' + nForms + ' forms): '
			+ unknown.slice(0, 20).join(', ') + (unknown.length > 20 ? ' …' : '') + '. Most will be rare words or names; a misreading often looks like one. Check the doubtful ones on the image.',
			unknown.slice(0, 20).map(function(w) { return { label: w, find: w }; }));
	}
	// HTR transcription (layout import) against the model transcription: silent
	// normalization and fluent guesses at damaged places, neither of which the
	// blind second reading above can see
	var htrW = htrTextOf(project), vlmW = approvedWork(project, 'transcribe');
	if (htrW && vlmW && htrW !== vlmW) {
		var hd = htrDisagreements(htrW, vlmW);
		var over = hd.rows.filter(function(r) { return r.kind === 'overnormalized'; });
		var guess = hd.rows.filter(function(r) { return r.kind === 'guess'; });
		var jump = function(r) { return { label: 'line ' + r.n + ': HTR “' + String(r.htr || '').slice(0, 40) + '” / model “' + String(r.vlm || '').slice(0, 40) + '”', find: 'n="' + String(r.n).split('.').pop() + '"', wz: wzFor(htrW, vlmW, r.n) }; };
		if (over.length) add('warn', 'overnormalized', over.length + ' line(s) where the model reading normalizes what the HTR transcription keeps (accents, case, abbreviations or letterforms): '
			+ over.slice(0, 8).map(function(r) { return 'line ' + r.n + ' “' + r.htr.slice(0, 40) + '” → “' + r.vlm.slice(0, 40) + '”'; }).join('; ')
			+ '. Transcription keeps the diplomatic form; normalization belongs to the Normalize stage.', over.slice(0, 12).map(jump));
		if (guess.length) add('warn', 'htr_guess', guess.length + ' line(s) the model reads fluently where the HTR transcription marks damage or low confidence: '
			+ guess.slice(0, 8).map(function(r) { return 'line ' + r.n + ' HTR “' + r.htr.slice(0, 40) + '” / model “' + r.vlm.slice(0, 40) + '”'; }).join('; ')
			+ '. Mark such readings cert="low" or unclear rather than presenting a guess as text.', guess.slice(0, 12).map(jump));
		if (!over.length && !guess.length) add('ok', 'htr_checked', 'The HTR transcription and the model reading agree apart from genuine reading differences (character error rate ' + pct(hd.cer) + ').');
	}
};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
