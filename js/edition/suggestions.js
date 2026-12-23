/*
	edition/suggestions.js - what readers suggest on GitHub, read, applied and
	credited. Part of T3ED. The form that writes them is publish/suggest.js.

	readSuggestion(issue) -> { issue, url, login, name, kind: 'correction'|'information', about, place, layer, current, proposed, text, reason, when } or null
	ghSuggestions(gh) -> Promise<[suggestion]>   the open ones; no token for a public repo
	suggestionStages(project, s) -> [stage]      phases that hold the text meant, the one the edition uses first
	suggestionEdit(project, s, stage, proposed) -> { work, words } or { why }
	acceptSuggestion(project, s, { stage, proposed, byHand, at }) -> { stage } | { material } | { why }
	declineSuggestion(project, s)
	suggestionResp(project) -> <respStmt>s crediting the people whose suggestions were accepted

	project.contributions = [{ issue, repo, login, name, place, status: 'accepted'|'declined', stage?, material?, when }]
	project.suggestTo = 'owner/name': published pages invite suggestions there.

	An issue is anyone's text. It is only ever matched against, escaped into, or
	shown beside the edition, and nothing changes until the editor accepts it.
	suggestionEdit makes a change only where it can tell exactly which words are
	meant and no markup has to change; otherwise it says why, for a person to do.
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var STAGES = E.STAGES;
	var xmlEsc = late('xmlEsc'), attr = late('attr'), checkXML = late('checkXML'), reopen = late('reopen'), importPhase = late('importPhase'), addMaterial = late('addMaterial'), approvedWork = late('approvedWork'), ghCall = late('ghCall');
	var HEADS = ['Kind', 'Place', 'Text', 'Current reading', 'Proposed reading', 'Information', 'Reason', 'Credit as', 'Edition'];
	function squash(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

	function readSuggestion(issue) {
		if (!issue || issue.pull_request || !Number.isInteger(issue.number)) return null;
		var got = {}, at = null;
		String(issue.body || '').replace(/\r/g, '').split('\n').forEach(function(l) {
			var m = /^###\s+(.+?)\s*$/.exec(l);
			if (m && HEADS.indexOf(m[1]) >= 0 && got[m[1]] == null) { at = m[1]; got[at] = ''; } else if (at) got[at] += l + '\n';
		});
		function v(k) { var t = String(got[k] || '').trim().slice(0, 5000).normalize('NFC'); return t === '_No response_' ? '' : t; }
		var login = E.githubName((issue.user || {}).login), fix = !!(v('Current reading') && v('Proposed reading'));
		if (got.Kind == null || !(fix || v('Information'))) return null;
		return { issue: issue.number, repo: '', url: '', login: login, name: squash(v('Credit as')).slice(0, 120) || login || 'a reader', kind: fix ? 'correction' : 'information', about: squash(v('Kind')).slice(0, 80),
			place: squash(v('Place')).slice(0, 120), layer: /^transcription$/i.test(v('Text')) ? 'diplomatic' : /^translation$/i.test(v('Text')) ? 'translation' : 'text',
			current: squash(v('Current reading')), proposed: squash(v('Proposed reading')), text: v('Information'), reason: v('Reason'), when: String(issue.created_at || '').slice(0, 10) };
	}

	function ghSuggestions(gh) {
		var out = [];
		function pages(g, n) {
			return ghCall(g)('GET', '/issues?state=open&per_page=100&page=' + n).then(function(l) {
				(Array.isArray(l) ? l : []).forEach(function(i) {
					var s = readSuggestion(i);
					if (s) { s.repo = g.repo; s.url = 'https://github.com/' + g.repo + '/issues/' + s.issue; out.push(s); }
				});
				return Array.isArray(l) && l.length === 100 && n < 10 ? pages(g, n + 1) : out;
			});
		}
		return pages(gh, 1).catch(function(e) {
			if (e.status === 410) throw new Error('GitHub: issues are switched off for ' + gh.repo + '. Turn them on in the repository’s settings.');
			// a token made for publishing may not cover issues; a public repo's can be read without it
			if (!gh.token || (e.status !== 403 && e.status !== 404)) throw e;
			out = [];
			return pages(Object.assign({}, gh, { token: '' }), 1).catch(function(e2) {
				throw e2.status === 404 ? new Error('GitHub: the token cannot read this private repository’s issues. Give it Issues: read.') : e2;
			});
		});
	}

	/* ---- finding the words meant ----------------------------------------- */

	function shown(project, s) {
		var ph = project.phases[s] || {}, c = (ph.cycles || [])[(ph.cycles || []).length - 1];
		return ph.status === 'approved' && ph.approved ? ph.approved : ph.status === 'skipped' ? {} : (c && (c.curated || c.blocks)) || ph.approved || {};
	}
	function holds(work, layer) {
		var tags = String(work || '').match(/<div\b[^>]*>/g) || [];
		return tags.some(function(t) {
			var type = attr(t, 'type'), sub = attr(t, 'subtype');
			return layer === 'translation' ? type === 'translation' : type === 'edition' && (sub === 'diplomatic') === (layer === 'diplomatic');
		});
	}
	function suggestionStages(project, s) {
		var used = (String(approvedWork(project, 'assemble') || '').match(/<include\b[^>]*>/g) || []).map(function(t) { return attr(t, 'stage'); });
		var l = STAGES.slice(0, STAGES.indexOf('assemble') + 1).filter(function(st) { return holds(shown(project, st).WORK, s.layer); }).reverse();
		return l.filter(function(st) { return used.indexOf(st) >= 0; }).concat(l.filter(function(st) { return used.indexOf(st) < 0; }));
	}

	// where in WORK a verse, line or page is: [from, to] pairs. An element with that @n or @xml:id, or the text after a milestone up to the next like it
	function ranges(work, place, layer) {
		var out = [], re = /<([\w:]+)\b[^>]*>/g, m, lay = [], want = layer === 'translation' ? /type="translation"/ : /type="edition"/;
		function close(from, name) {
			var r = new RegExp('<(/?)' + name + '\\b[^>]*?(/?)>', 'g'), depth = 1, x;
			r.lastIndex = from;
			while ((x = r.exec(work))) { if (x[1]) depth--; else if (!x[2]) depth++; if (!depth) return x.index; }
			return work.length;
		}
		while ((m = re.exec(work))) {
			if (m[1] !== 'div' || !want.test(m[0]) || (layer !== 'translation' && (attr(m[0], 'subtype') === 'diplomatic') !== (layer === 'diplomatic'))) continue;
			var end = close(re.lastIndex, 'div');
			lay.push([re.lastIndex, end]); re.lastIndex = end;
		}
		if (!place) return lay;
		lay.forEach(function(a) {
			var r = /<([\w:]+)\b[^>]*>/g, x;
			r.lastIndex = a[0];
			while ((x = r.exec(work)) && x.index < a[1]) {
				if (attr(x[0], 'n') !== place && attr(x[0], 'xml:id') !== place) continue;
				var from = r.lastIndex, to;
				if (/\/>$/.test(x[0])) {
					var nx = new RegExp('<' + x[1] + '\\b[^>]*>', 'g'), y, unit = attr(x[0], 'unit');
					nx.lastIndex = from; to = a[1];
					while ((y = nx.exec(work)) && y.index < a[1]) if (attr(y[0], 'unit') === unit) { to = y.index; break; }
				} else to = close(from, x[1]);
				out.push([from, to]); r.lastIndex = Math.max(to, from);
			}
		});
		return out;
	}
	// the readable characters in those ranges, each with its place in WORK and the text node it is in
	function chars(work, rs, layer) {
		var out = [], node = 0, SKIP = layer === 'diplomatic' ? /^(expan|reg|corr)$/ : /^(abbr|orig|sic)$/;
		rs.forEach(function(r) {
			var re = /<!--[\s\S]*?-->|<[^>]*>|&#?\w+;|[\s\S]/g, stack = [], m;
			re.lastIndex = r[0]; node++;
			while (re.lastIndex < r[1] && (m = re.exec(work))) {
				var t = m[0];
				if (t[0] === '<' && t.length > 1) {
					node++;
					var n = (/^<\/?([\w:]+)/.exec(t) || [])[1];
					if (!n || /\/>$/.test(t)) continue;
					if (t[1] === '/') stack.pop();
					else stack.push({ n: n, skip: n === 'note' || n === 'bibl' || (SKIP.test(n) && stack.length > 0 && stack[stack.length - 1].n === 'choice') });
					continue;
				}
				if (stack.some(function(x) { return x.skip; })) continue;
				var ent = t.length > 1 ? { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }[t] || t : t;
				out.push({ c: /\s/.test(ent) ? ' ' : ent, at: m.index, to: m.index + t.length, node: node, w: stack.some(function(x) { return x.n === 'w'; }) });
			}
		});
		return out;
	}
	function wordsOf(cs) {
		var out = [], w = null;
		cs.forEach(function(x, i) { if (x.c === ' ') w = null; else if (w) { w.t += x.c; w.to = i + 1; } else out.push(w = { t: x.c, from: i, to: i + 1 }); });
		return out;
	}
	// runs of words that differ, as { at (index in a), old: [words], now: [words] }; an insertion or deletion takes in a neighbour, to have a place
	function changes(a, b) {
		var L = a.map(function() { return []; }).concat([[]]), i, j, out = [], op = null;
		for (i = a.length; i >= 0; i--) for (j = b.length; j >= 0; j--) L[i][j] = i === a.length || j === b.length ? 0 : a[i] === b[j] ? 1 + L[i + 1][j + 1] : Math.max(L[i + 1][j], L[i][j + 1]);
		i = j = 0;
		while (i < a.length || j < b.length) {
			if (i < a.length && j < b.length && a[i] === b[j]) { op = null; i++; j++; continue; }
			if (!op) out.push(op = { at: i, old: [], now: [] });
			if (j >= b.length || (i < a.length && L[i + 1][j] >= L[i][j + 1])) op.old.push(a[i++]); else op.now.push(b[j++]);
		}
		out.forEach(function(o) {
			if (o.old.length && o.now.length) return;
			if (o.old.length) { if (o.at > 0) { o.at--; o.old.unshift(a[o.at]); o.now = [a[o.at]]; } return; }
			if (o.at > 0) { o.at--; o.old = [a[o.at]]; o.now.unshift(a[o.at]); } else if (a.length) { o.old = [a[0]]; o.now.push(a[0]); }
		});
		return out;
	}
	function hits(list, phrase) {
		var out = [];
		for (var i = 0; i + phrase.length <= list.length; i++) if (phrase.every(function(p, k) { return list[i + k] === p; })) out.push(i);
		return out;
	}

	function suggestionEdit(project, s, stage, proposed) {
		var work = String(shown(project, stage).WORK || ''), cur = squash(s.current).split(' '), next = squash(proposed == null ? s.proposed : proposed).normalize('NFC');
		if (!work) return { why: 'this phase has no text' };
		if (!next) return { why: 'there is no proposed reading' };
		var rs = ranges(work, s.place, s.layer);
		if (!rs.length) return { why: '“' + s.place + '” was not found in this phase' };
		var cs = chars(work, rs, s.layer), ws = wordsOf(cs), texts = ws.map(function(w) { return w.t.normalize('NFC'); }), cuts = [], inWord = false, why = '';
		var ops = changes(cur, next.split(' '));
		if (!ops.length) return { why: 'the two readings are the same' };
		ops.forEach(function(o) {
			if (why) return;
			var here = hits(texts, o.old), there = hits(cur, o.old), q = '“' + o.old.join(' ') + '”';
			if (!here.length) { why = q + ' was not found there as plain text: it may have changed since, or be marked up'; return; }
			var k = here.length === 1 ? 0 : here.length === there.length ? there.indexOf(o.at) : -1;
			if (k < 0) { why = q + ' occurs more than once there'; return; }
			var a = ws[here[k]].from, b = ws[here[k] + o.old.length - 1].to, n = o.now.join(' ');
			while (a < b && n && cs[a].c === n[0]) { a++; n = n.slice(1); }
			while (b > a && n && cs[b - 1].c === n[n.length - 1]) { b--; n = n.slice(0, -1); }
			var from = a < b ? cs[a] : a > ws[here[k]].from ? cs[a - 1] : cs[a], last = a < b ? cs[b - 1] : from;
			if (a === b && !n) return;
			var alone = !n && !cs.some(function(x, i) { return x.node === from.node && (i < a || i >= b) && x.c !== ' '; });
			if (from.node !== last.node || alone || (from.w && / /.test(n))) { why = 'the change to ' + q + ' crosses markup'; return; }
			inWord = inWord || from.w;
			var ins = a < b ? from.at : a > ws[here[k]].from ? from.to : from.at;
			cuts.push({ from: ins, to: a < b ? last.to : ins, text: xmlEsc(n) });
		});
		if (why) return { why: why };
		cuts.sort(function(x, y) { return y.from - x.from; }).forEach(function(c) { work = work.slice(0, c.from) + c.text + work.slice(c.to); });
		var bad = checkXML(work);
		return bad ? { why: 'the result would not be well-formed' } : { work: work, words: inWord };
	}

	/* ---- the editor's decision ------------------------------------------- */

	function record(project, s, r) {
		project.contributions = (project.contributions || []).filter(function(c) { return !(c.issue === s.issue && c.repo === s.repo); })
			.concat([Object.assign({ issue: s.issue, repo: s.repo, login: s.login, name: s.name, place: s.place, when: new Date().toISOString() }, r)]);
	}
	function acceptSuggestion(project, s, opts) {
		opts = opts || {};
		var from = s.repo + ' issue ' + s.issue, at = opts.at || new Date().toISOString(), credit = s.name + (s.login && s.login !== s.name ? ' (@' + s.login + ')' : '');
		if (s.kind === 'information') {
			var m = addMaterial(project, { kind: 'text', label: 'From a reader: ' + (s.place || s.about), provenance: 'Suggested by ' + credit + ', ' + s.url + '. Not verified.', text: s.about + (s.place ? '\nPlace: ' + s.place : '') + '\n\n' + s.text + (s.reason ? '\n\nSource or reason: ' + s.reason : '') });
			record(project, s, { status: 'accepted', material: m.id });
			return { material: m.id };
		}
		var stage = opts.stage || suggestionStages(project, s)[0];
		if (!stage) return { why: 'no phase holds this text' };
		if (!opts.byHand) {
			var ed = suggestionEdit(project, s, stage, opts.proposed);
			if (ed.why) return ed;
			var blocks = Object.assign(JSON.parse(JSON.stringify(shown(project, stage))), { WORK: ed.work }), changed = opts.proposed != null && squash(opts.proposed) !== s.proposed;
			reopen(project, stage);
			importPhase(project, {
				thread3Phase: 1, at: at, by: credit, stage: stage, status: 'active', approved: null,
				note: 'Suggested on GitHub (' + from + '), ' + (s.place || 'no place given') + ': “' + s.current + '” → “' + (changed ? squash(opts.proposed) + '”, changed by the editor from “' + s.proposed : s.proposed) + '”' + (s.reason ? '. Reason: ' + s.reason : ''),
				cycle: { guidance: '', started: at, blocks: JSON.parse(JSON.stringify(blocks)), curated: blocks, source: 'suggestion', issue: s.issue }
			}, { mode: 'curate' });
		}
		record(project, s, { status: 'accepted', stage: stage });
		return { stage: stage };
	}
	function declineSuggestion(project, s) { record(project, s, { status: 'declined' }); }
	function suggestionDone(project, s) { return (project.contributions || []).filter(function(c) { return c.issue === s.issue && c.repo === s.repo; })[0] || null; }

	function suggestionResp(project) {
		var by = {};
		(Array.isArray(project.contributions) ? project.contributions : []).forEach(function(c) {
			if (!c || c.status !== 'accepted' || !c.name) return;
			var k = (c.proposal ? 'p ' : 's ') + (c.login || c.name), x = by[k] = by[k] || { what: c.proposal ? 'Contributions' : 'Suggestions', name: c.name, login: E.githubName(c.login), places: [] };
			if (c.place && x.places.indexOf(c.place) < 0) x.places.push(String(c.place));
		});
		return Object.keys(by).map(function(k) {
			var x = by[k];
			return '<respStmt><resp>' + x.what + ' accepted' + (x.places.length ? ' (' + xmlEsc(x.places.join(', ')) + ')' : '') + '</resp><name' + (x.login ? ' ref="https://github.com/' + x.login + '"' : '') + '>' + xmlEsc(x.name) + '</name></respStmt>';
		}).join('');
	}

	E.readSuggestion = readSuggestion; E.ghSuggestions = ghSuggestions; E.suggestionStages = suggestionStages; E.suggestionEdit = suggestionEdit;
	E.acceptSuggestion = acceptSuggestion; E.declineSuggestion = declineSuggestion; E.suggestionDone = suggestionDone; E.suggestionResp = suggestionResp;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
