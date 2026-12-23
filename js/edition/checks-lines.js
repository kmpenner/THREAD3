/*
	edition/checks-lines.js - the approval sheet, repeated runs, lines per
	page, ink and recall checks, and XML error context. Part of T3ED
	(thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES;   // constants, from parts loaded earlier

	/*
		The approval sheet: what stands between a cycle and approval, built
		from the same checks the curator sees. Errors block. Each warning, and
		each request the model left open for this phase, must be acknowledged
		by the curator; an acknowledgement is keyed to the warning's text, so a
		warning that changes asks again. approve() records what was
		acknowledged on the cycle, so the decision is part of the history.
	*/
	/*
		A run of 5 or more lines that occurs twice in the same WORK: the
		duplicated-edition failure, caught before line counts are compared.
		Lines are split at <lb/> and compared as plain, case-folded text.
	*/
	function repeatedRun(work, min) {
		min = min || 5;
		var plain = String(work).split(/<lb\b[^>]*\/?>/).slice(1).map(function(l) { return l.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); });
		var lines = plain.map(function(l) { return l.toLowerCase(); });
		var seen = {};
		for (var i = 0; i + min <= lines.length; i++) {
			var run = lines.slice(i, i + min);
			if (run.some(function(l) { return !l; })) continue;
			var k = run.join('\n');
			if (k in seen && seen[k] + min <= i) {
				var n = min;
				while (i + n < lines.length && lines[seen[k] + n] === lines[i + n] && seen[k] + n < i) n++;
				return { at: i, length: n, first: plain[i].split(' ').slice(0, 4).join(' ') };
			}
			if (!(k in seen)) seen[k] = i;
		}
		return null;
	}
	function ackKey(code, msg) {
		var h = 5381, t = code + '|' + msg;
		for (var i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) >>> 0;
		return code + ':' + h.toString(36);
	}
	function approvalSheet(project, stage, checks, acks) {
		acks = acks || {};
		var blocking = (checks || []).filter(function(c) { return c.level === 'error'; }).map(function(c) { var b = { code: c.code, msg: c.msg, at: c.at, fix: c.fix }; if (c.repaired != null) { b.block = c.block; b.repaired = c.repaired; } return b; });
		// an earlier phase out of date blocks this one: approve() refuses it, so the sheet says so before the click
		var upStale = STAGES.slice(0, STAGES.indexOf(stage)).filter(function(s) { return project.phases[s] && E.isStale(project, s); });
		if (upStale.length) blocking.push({ code: 'stale_upstream', msg: 'Out of date: ' + upStale.join(', ') + '. Re-approve ' + (upStale.length > 1 ? 'them' : 'it') + ' first (open the phase and use “Re-approve as it stands”, or reopen it); this phase rests on ' + (upStale.length > 1 ? 'them' : 'it') + '.' });
		var warnings = (checks || []).filter(function(c) { return c.level === 'warn'; }).map(function(c) { return { key: ackKey(c.code, c.msg), code: c.code, msg: c.msg, at: c.at, fix: c.fix }; });
		(project.requests || []).filter(function(r) { return (r.stage === stage || (r.also || []).indexOf(stage) >= 0) && r.status === 'open'; }).forEach(function(r) {
			var msg = 'Request ' + r.id + ' is still open: ' + r.need;
			warnings.push({ key: ackKey('request', msg), code: 'request', msg: msg, req: r.id });
		});
		warnings.forEach(function(w) { w.acked = !!acks[w.key]; });
		var unacked = warnings.filter(function(w) { return !w.acked; }).length;
		return { blocking: blocking, warnings: warnings, unacked: unacked, ready: !blocking.length && !unacked };
	}

	/*
		Markdown a chat model leaks into WORK: ** or __ emphasis and backticks (a single * is left alone: it can be a
		Hexaplaric asterisk). Checked on the text between tags only, so an
		attribute value or a comment cannot trigger it. Returns the words
		that carry it.
	*/
	function chatResidue(work) {
		if (!work || !/\*\*|__|`/.test(work)) return [];
		var text = String(work).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, ' ')
			.replace(/<[^>]*>/g, ' ');
		var hits = [], seen = {}, m, re = /\S*(?:\*\*|__|`)\S*/g;
		while ((m = re.exec(text))) { var w = m[0].trim(); if (!seen[w]) { seen[w] = 1; hits.push(w); } }
		return hits;
	}

	// lines per page, as Layout records them: <measure unit="lines" quantity="21" n="132r"/>
	// or, where the schema has no <measure>, as Layout's NOTES give them: "Line count: p. 1 = 13"
	function layoutLines(project) {
		var a = project.phases.layout && project.phases.layout.approved || {}, out = lineMeasures(a.WORK || ''), n = notesLineCounts(a.NOTES);
		Object.keys(n).forEach(function(k) { if (!(k in out)) out[k] = n[k]; });
		return out;
	}
	function notesLineCounts(t) {
		var out = {}, re = /line counts?:\s*(?:(?:ff?|fol|folio|pp?|page)\.?\s*)?([\w.-]+)\s*(?:=|:|has|-)\s*(\d+)/gi, m;
		while ((m = re.exec(String(t || '')))) out[pageKey(m[1])] = +m[2];
		return out;
	}
	function lineMeasures(w) {
		var out = {}, re = /<measure\b[^>]*>/g, m;
		while ((m = re.exec(w))) {
			var t = m[0], u = /\sunit="([^"]*)"/.exec(t), q = /\squantity="(\d+)"/.exec(t), n = /\sn="([^"]*)"/.exec(t);
			if (u && /^lines?$/.test(u[1]) && q && n) out[pageKey(n[1])] = +q[1];
		}
		return out;
	}

	// "f. 132r", "fol. 132r" and "132r" are one page
	function pageKey(n) { return String(n).toLowerCase().replace(/^(folio|fol|ff?|page|pp?)\.?\s*/, '').replace(/\s+/g, ''); }

	/*
		Lines counted from the ink by T3LINES (thread3-lines.js), kept in
		project.inkLines by image: { page, lines, spacing, confidence, at,
		rejected }. The editor can set a count aside (rejected) where the rule
		has misread the page; it is then neither given to the model nor checked.
	*/
	function inkPage(m, im) { return pageKey(m.images.length === 1 && m.label ? m.label : im.name.replace(/\.[a-z]+$/i, '')); }
	function inkCounts(project) {
		var o = {};
		Object.keys(project.inkLines || {}).forEach(function(k) {
			var e = project.inkLines[k];
			if (e && e.lines && !e.rejected) o[e.page] = e.lines;
		});
		return o;
	}
	// a disagreement the rule's error cannot explain
	function grossly(a, b) { return Math.abs(a - b) > Math.max(2, Math.round(0.15 * b)); }
	function inkNote(project, page) {
		var ink = inkCounts(project), keys = Object.keys(ink);
		if (page) {
			var m = project.materials.filter(function(x) { return x.id === page.id; })[0];
			var im = m && m.images.filter(function(x) { return x.name === page.file; })[0];
			keys = m && im ? keys.filter(function(k) { return k === inkPage(m, im); }) : [];
		}
		if (!keys.length) return '';
		return '# Lines counted from the ink (by THREAD3, without a model)\n\n'
			+ 'A rule that reads only the ink (a horizontal projection profile) counted '
			+ keys.map(function(k) { return ink[k] + ' lines of writing on ' + k; }).join(', ') + '. '
			+ 'It can miss a faint line or count a damaged edge, so count the lines yourself against the image. '
			+ 'If your count differs, say where and why in NOTES. Never add, drop or merge a line to match it.';
	}
	/*
		Text recalled from a printed edition rather than read from the page: a
		diplomatic transcription that agrees letter for letter with a printed
		text among the materials, line after line, has taken its spelling,
		expansions and word division from the edition. Flagged for the editor;
		a few matching lines are expected and are not reported.
	*/
	function recallNorm(t) { return String(t).toLowerCase().normalize('NFC').replace(/[^\p{L}]+/gu, ' ').trim(); }
	function recalled(project, work) {
		var refs = project.materials.filter(function(m) { return m.text && m.text.length > 200; });
		if (!refs.length) return [];
		var lines = String(work).split(/<lb\b[^>]*>/).slice(1).map(function(l) { return recallNorm(l.replace(/<pb\b[\s\S]*$/, '').replace(/<[^>]+>/g, '')); })
			.filter(function(l) { return l.length >= 12; });
		if (lines.length < 3) return [];
		return refs.map(function(m) {
			var ref = ' ' + recallNorm(m.text) + ' ', hit = lines.filter(function(l) { return ref.indexOf(' ' + l + ' ') >= 0; }).length;
			return { id: m.id, label: m.label || m.id, hit: hit, of: lines.length };
		}).filter(function(r) { return r.hit >= 3 && r.hit >= r.of * 0.5; });
	}
	function recallCheck(project, work, add) {
		recalled(project, work).forEach(function(r) {
			add('warn', 'recalled', r.hit + ' of ' + r.of + ' lines agree letter for letter with ' + r.id + ' (' + r.label + '), a printed text. '
				+ 'A transcription read from the page keeps its abbreviations, spellings and word division; check these lines against the image, not the edition.');
		});
	}
	function inkCheck(project, got, add) {
		var ink = inkCounts(project), gross = [], small = [];
		Object.keys(ink).forEach(function(pg) {
			if (!(pg in got) || got[pg] === ink[pg]) return;
			(grossly(got[pg], ink[pg]) ? gross : small).push(pg + ': ' + got[pg] + ' lines, the ink shows ' + ink[pg]);
		});
		var where = function(l) { return l.map(function(o) { var pg = o.split(':')[0]; return { label: pg, find: 'n="' + pg + '"' }; }); };
		// the rule can misread a page and counts notes written above and below the text, so the editor decides; Autopilot stops on it (STRICT)
		if (gross.length) add('warn', 'ink_lines_far', 'Line count far from the count made from the ink: ' + gross.join('; ')
			+ '. Lines dropped, merged or invented? Count them on the image. The ink count includes notes above and below the text; if it is wrong, tick to go on, or choose “Ignore this count” under the page in Materials.', where(gross));
		if (small.length) add('warn', 'ink_lines', 'Line count differs slightly from the count made from the ink: ' + small.join('; ')
			+ '. The ink count is approximate; check these pages against the image.', where(small));
		if (!gross.length && !small.length && Object.keys(ink).some(function(pg) { return pg in got; }))
			add('ok', 'ink_lines', 'Every page has the number of lines counted from the ink.');
	}

	// <lb/>s on each page of a transcription, by the <pb n>
	function linesByPage(xml) {
		// a margin or interlinear <note> has its own lines, not the column's (Armenicus trial, 2026-12)
		xml = String(xml).replace(/<note\b[\s\S]*?<\/note>/g, '');
		var out = {}, cur = null, re = /<(pb|lb)\b[^>]*>/g, m;
		while ((m = re.exec(xml))) {
			if (m[1] === 'pb') { var n = /\sn="([^"]*)"/.exec(m[0]); cur = n ? pageKey(n[1]) : null; if (cur && !(cur in out)) out[cur] = 0; }
			else if (cur) out[cur]++;
		}
		return out;
	}

	// columns on each page of a transcription: <cb/>s after each <pb n>
	function columnsByPage(xml) {
		var out = {}, cur = null, re = /<(pb|cb)\b[^>]*>/g, m;
		while ((m = re.exec(xml))) {
			if (m[1] === 'pb') { var n = /\sn="([^"]*)"/.exec(m[0]); cur = n ? pageKey(n[1]) : null; if (cur) out[cur] = 0; }
			else if (cur) out[cur]++;
		}
		return out;
	}

	// an element name one or two letters from an allowed one: a typo (<uncclear> for <unclear>)
	function nearName(e, names) {
		var best = null, bd = 3;
		(names || []).forEach(function(n) { var d = editDistance(e, n); if (d < bd && d <= (e.length > 5 ? 2 : 1)) { bd = d; best = n; } });
		return best;
	}
	function editDistance(a, b) {
		var d = [], i, j;
		for (i = 0; i <= a.length; i++) { d[i] = [i]; for (j = 1; j <= b.length; j++) d[i][j] = i ? Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : j; }
		return d[a.length][b.length];
	}
	/*
		A parser's "line 2 at column 3582" means nothing in a one-line draft: quote
		the text around the fault, link to it, and offer the fix for a misspelt tag
		(an opening and ending tag that differ by a letter or two).
	*/
	function xmlErrContext(work, err) {
		err = String(err).replace(/This page contains the following errors:\s*/, '').replace(/\s*Below is a rendering of the page.*$/s, '');
		var out = { msg: err }, mm = /tag mismatch: ([\w:.-]+) line \d+ and ([\w:.-]+)/.exec(err);
		if (mm) {
			var i = work.indexOf('<' + mm[1]);
			if (i >= 0) { out.msg += ' Near: “' + work.slice(Math.max(0, i - 20), i + 60).replace(/\s+/g, ' ') + '”.'; out.at = [{ label: '<' + mm[1] + '>', find: '<' + mm[1] }]; }
			if (editDistance(mm[1], mm[2]) <= 2) out.fix = { label: 'Replace <' + mm[1] + '> with <' + mm[2] + '>', re: '(</?)' + mm[1].replace(/\./g, '\\.') + '(?=[\\s/>])', to: '$1' + mm[2] };
		}
		return out;
	}

	/*
		Exscriptor lesson #5: prove that DECISIONS landed in WORK.
		Parses DECISIONS lines that name a line and a reading ("line 2: read X",
		"L2 — adopt X", "p. 3 line 2: read «X»") into { line, reading, raw }.
	*/
	function parseDecisions(text) {
		var out = [];
		String(text || '').split(/\r?\n/).forEach(function(raw) {
			var m = /(?:^|[\s;,(])(?:line|l\.?|lb)\s*([0-9]+(?:\.[0-9]+)?|[a-z]\.[0-9]+)\b[^:\n—–-]*[:—–-]\s*(?:read|adopt|keep|use|choose|chose|preferred|set\s+to)\s+["“«'`]?([^"”»'`\n;.(]+?)["”»'`]?(?:\s*(?:\(|;|\.(?:\s|$)|$))/i.exec(raw);
			if (!m) return;
			var reading = m[2].trim().replace(/[.,;:]+$/, '');
			if (reading.length >= 2) out.push({ line: m[1], reading: reading, raw: raw.trim() });
		});
		return out;
	}
	function normFold(s) {
		return String(s || '').replace(/<[^>]*>/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s·.:;,\-‐]+/g, ' ').trim();
	}
	function unlandedDecisions(work, decisionsText) {
		var decs = parseDecisions(decisionsText);
		if (!decs.length || !work) return [];
		var byLine = {}, cur = null;
		String(work).replace(/<note\b[\s\S]*?<\/note>/g, '').split(/(<lb\b[^>]*\/?>)/).forEach(function(part) {
			var lb = /^<lb\b([^>]*)\/?>$/.exec(part);
			if (lb) {
				var n = /\sn="([^"]*)"/.exec(lb[1]);
				cur = n ? n[1].trim() : null;
				if (cur && !(cur in byLine)) byLine[cur] = '';
				return;
			}
			if (cur != null) byLine[cur] += part;
		});
		var misses = [];
		decs.forEach(function(d) {
			var rawLine = byLine[d.line];
			if (rawLine == null) {
				var tail = d.line.split('.').pop();
				Object.keys(byLine).some(function(k) {
					if (k === tail || k.split('.').pop() === tail) { rawLine = byLine[k]; return true; }
					return false;
				});
			}
			if (rawLine == null) return;
			var want = normFold(d.reading), got = normFold(rawLine);
			if (want && got.indexOf(want) < 0 && got.replace(/\s+/g, '').indexOf(want.replace(/\s+/g, '')) < 0)
				misses.push({ line: d.line, reading: d.reading, actual: rawLine.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), raw: d.raw });
		});
		return misses;
	}

	/*
		Exscriptor lesson #9a: catchword or duplicated word at a page join.
		Splits WORK on <pb/> and flags when the last word of one page equals
		the first word of the next (ignoring tags, notes, punctuation and case).
	*/
	function pageJoinDuplicates(work) {
		if (!work || !/<pb\b/.test(work)) return [];
		var clean = String(work).replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<fw\b[\s\S]*?<\/fw>/g, '');
		var parts = clean.split(/(<pb\b[^>]*\/?>)/);
		var pages = [], cur = { n: 'start', text: '' };
		parts.forEach(function(p) {
			var pb = /^<pb\b([^>]*)\/?>$/.exec(p);
			if (pb) {
				if (cur.text.trim()) pages.push(cur);
				var n = /\sn="([^"]*)"/.exec(pb[1]);
				cur = { n: n ? n[1] : String(pages.length + 1), text: '' };
			} else cur.text += p;
		});
		if (cur.text.trim()) pages.push(cur);
		var hits = [];
		for (var i = 0; i + 1 < pages.length; i++) {
			var w1 = normFold(pages[i].text).split(/\s+/).filter(Boolean);
			var w2 = normFold(pages[i + 1].text).split(/\s+/).filter(Boolean);
			if (!w1.length || !w2.length) continue;
			var last = w1[w1.length - 1], first = w2[0];
			if (last.length >= 2 && last === first) hits.push({ from: pages[i].n, to: pages[i + 1].n, word: first });
		}
		return hits;
	}

	/*
		Exscriptor lesson #9b: cropped-edge fragments.
		Flags <supplied> restorations on lines whose box touches the left or
		right edge of the image (within 1.5% of image width), so the editor
		checks whether the cut is in the scan before restoring a word.
	*/
	function croppedEdgeFragments(project, work) {
		if (!project || !project.lineBoxes || !work || !/<supplied\b/.test(work)) return [];
		var edgeLines = {};
		Object.keys(project.lineBoxes).forEach(function(k) {
			var pb = project.lineBoxes[k];
			if (!pb || !pb.width || !pb.columns) return;
			var margin = Math.max(4, pb.width * 0.015);
			pb.columns.forEach(function(col) {
				(col.lines || []).forEach(function(b, idx) {
					if (b[0] <= margin || b[2] >= pb.width - margin) edgeLines[String(idx + 1)] = true;
				});
			});
		});
		if (!Object.keys(edgeLines).length) return [];
		var hits = [], cur = null;
		String(work).split(/(<lb\b[^>]*\/?>)/).forEach(function(part) {
			var lb = /^<lb\b([^>]*)\/?>$/.exec(part);
			if (lb) { var n = /\sn="([^"]*)"/.exec(lb[1]); cur = n ? n[1].split('.').pop() : null; return; }
			if (cur && edgeLines[cur] && /<supplied\b[^>]*>([\s\S]*?)<\/supplied>/.test(part)) {
				var m = /<supplied\b[^>]*>([\s\S]*?)<\/supplied>/.exec(part);
				hits.push({ line: cur, supplied: m[1].replace(/<[^>]*>/g, '').trim() });
			}
		});
		return hits;
	}

	E.parseDecisions = parseDecisions; E.unlandedDecisions = unlandedDecisions; E.pageJoinDuplicates = pageJoinDuplicates; E.croppedEdgeFragments = croppedEdgeFragments;
	E.nearName = nearName; E.xmlErrContext = xmlErrContext; E.columnsByPage = columnsByPage; E.chatResidue = chatResidue; E.approvalSheet = approvalSheet; E.ackKey = ackKey; E.repeatedRun = repeatedRun; E.layoutLines = layoutLines; E.lineMeasures = lineMeasures; E.pageKey = pageKey; E.inkPage = inkPage; E.inkCounts = inkCounts; E.grossly = grossly; E.inkNote = inkNote; E.recallNorm = recallNorm; E.recalled = recalled; E.recallCheck = recallCheck; E.inkCheck = inkCheck; E.linesByPage = linesByPage; E.notesLineCounts = notesLineCounts;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
