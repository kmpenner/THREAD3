/*
	publish/coverage.js - what an edition holds, what it lacks, and who has checked it. Part of T3PUB.

	For a reader's own AI assistant (the llms.txt convention, and the coverage
	and search tools of Zurich's archivquellen.ch): the site writes no answers,
	it tells the assistant what is there, what is not, what no editor has
	checked, and how to cite. Everything is read from the published TEI, so it
	is true of an edition however it was made.
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var settingsOf = late('settingsOf'), searchIndex = late('searchIndex'), witnessesOf = late('witnessesOf'), tagEnd = late('tagEnd'), plain = late('plain');
	function attr(tag, n) { return P.unesc((new RegExp('\\s' + n + '="([^"]*)"').exec(tag) || [])[1] || ''); }
	function many(n, one, more) { return n + ' ' + (n === 1 ? one : more || one + 's'); }

	// the divs of one type, nested ones included in their parent
	function divs(xml, type) {
		var re = new RegExp('<div\\b[^>]*\\stype="' + type + '"[^>]*>', 'g'), out = [], m;
		while ((m = re.exec(xml))) { var end = tagEnd(xml, m.index, 'div'); out.push(xml.slice(m.index, end)); re.lastIndex = end; }
		return out;
	}

	/*
		Who checked each part. THREAD3 writes a <change n="phase" type="kind">
		for every approval; the last one for a phase counts. A part made in
		several phases is only as good as the least checked of them. Only the
		kinds named here count: the header has other records too (the summaries),
		and nothing unfamiliar may pass for an approval.
	*/
	var KIND = { 'machine-approved': 'unreviewed', draft: 'unreviewed', editor: 'approved', 'model-draft': 'approved', 'model-draft-edited': 'approved', pasted: 'approved' };
	var CHECKED = { unreviewed: 'machine draft that no editor has checked', approved: 'approved by an editor', unknown: 'not recorded' };
	function statusOf(xml) {
		var last = {}, desc = (/<revisionDesc\b(?:[^>]*\/>|[\s\S]*?<\/revisionDesc>)/.exec(xml) || [''])[0], all = /^<revisionDesc\b[^>]*\sstatus="unreviewed"/.test(desc);
		(desc.match(/<change\b[^>]*>/g) || []).forEach(function(c) { var k = KIND[attr(c, 'type')]; if (k && attr(c, 'n')) last[attr(c, 'n')] = k; });
		return { whole: all, review: last.review, of: function(phases) {
			var s = phases.map(function(p) { return last[p]; }).filter(Boolean);
			return s.indexOf('unreviewed') >= 0 ? 'unreviewed' : s.length ? 'approved' : all ? 'unreviewed' : 'unknown';
		} };
	}

	// the parts of an edition: what each is called, the phases that make it, and how to see in the TEI that it is there
	var PARTS = {
		text: ['text', ['transcribe', 'reread', 'normalize'], function(b) { return divs(b, 'edition').length || /<(?:ab|p|l)\b/.test(b); }],
		transcription: ['transcription', ['transcribe', 'reread'], function(b) { return divs(b, 'edition').some(function(d) { return /^<div\b[^>]*\ssubtype="diplomatic"/.test(d); }); }],
		translation: ['translation', ['translate'], function(b) { return divs(b, 'translation').some(plain); }],
		lemmas: ['lemmas and grammar', ['annotate'], function(b) { return /<w\b[^>]*\s(?:lemma|msd)="[^"]/.test(b); }],
		names: ['names', ['entities'], function(b) { return /<(?:persName|placeName|orgName)\b/.test(b); }],
		variants: ['variant readings', ['collate', 'constitute', 'apparatus'], function(b) { return /<app\b/.test(b); }],
		parallels: ['parallels', ['parallels'], function(b) { return divs(b, 'parallels').some(plain); }],
		commentary: ['commentary', ['commentary'], function(b) { return divs(b, 'commentary').some(plain); }]
	};
	function overall(statuses, whole) {
		var un = statuses.filter(function(s) { return s === 'unreviewed'; }).length;
		return un && un === statuses.length ? 'unreviewed' : un || whole ? 'partly reviewed' : statuses.indexOf('approved') >= 0 ? 'approved' : 'unknown';
	}
	function listed(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

	/*
		The review record every output shares: { status, parts: { text: 'unreviewed', … } },
		with head and say, the words for a reader, when some of it is unchecked.
	*/
	function reviewOf(xml) {
		xml = String(xml || '');
		var who = statusOf(xml), body = xml.slice(Math.max(0, xml.indexOf('<text'))), parts = {}, keys = Object.keys(PARTS).filter(function(k) { return PARTS[k][2](body); });
		keys.forEach(function(k) { parts[k] = who.of(PARTS[k][1]); });
		var named = function(s) { return keys.filter(function(k) { return parts[k] === s; }).map(function(k) { return PARTS[k][0]; }); }, un = named('unreviewed'), ok = named('approved');
		var out = { status: keys.length ? overall(keys.map(function(k) { return parts[k]; }), who.whole) : who.whole ? 'unreviewed' : 'unknown', parts: parts };
		if (out.status === 'unreviewed') { out.head = 'Unreviewed machine edition:'; out.say = un.length > 1 ? 'no editor has checked any of its parts (' + listed(un) + ').' : 'no editor has checked this text.'; }
		else if (un.length) { out.head = 'Partly reviewed edition:'; out.say = 'no editor has checked the machine draft of these parts: ' + listed(un) + '.' + (ok.length ? ' An editor approved these: ' + listed(ok) + '.' : ''); }
		else if (out.status === 'partly reviewed') { out.head = 'Partly reviewed edition:'; out.say = 'an editor approved each part, but not every step of making the edition.'; }
		return out;
	}
	// the record as data, without the words
	function reviewData(xml) { var r = reviewOf(xml); return { status: r.status, parts: r.parts }; }
	// one plain sentence for a file with no page around it, or ''
	function reviewNote(xml) { var r = reviewOf(xml); return r.head ? r.head + ' ' + r.say : ''; }
	// data-unchecked lets what is made from the page (the search) know what is unchecked
	function reviewBanner(xml) {
		var r = reviewOf(xml);
		return r.head ? '<div class="t3-unreviewed" role="note" data-unchecked="' + Object.keys(r.parts).filter(function(k) { return r.parts[k] === 'unreviewed'; }).join(' ') + '" style="background:#fef3c7;color:#713f12;border:1px solid #f59e0b;padding:.5rem .8rem;margin:0 0 1rem;font:14px/1.4 sans-serif"><b>' + P.esc(r.head) + '</b> ' + P.esc(r.say) + '</div>\n' : '';
	}

	// the names to cite: the settings, else the TEI's own editors and authors
	function editorsOf(xml, st) {
		var own = String(st.editor || '').split(/\s*;\s*|\s+(?:and|&)\s+/).map(function(s) { return s.trim(); }).filter(Boolean);
		if (own.length) return own;
		var stmt = (/<titleStmt>[\s\S]*?<\/titleStmt>/.exec(xml) || [''])[0], named = (stmt.match(/<editor\b[^>]*>[\s\S]*?<\/editor>/g) || []).map(plain).filter(Boolean);
		if (named.length) return named;
		// <respStmt><resp>Editor</resp><name>…</name>, but not a program
		(stmt.match(/<respStmt\b[\s\S]*?<\/respStmt>/g) || []).forEach(function(r) {
			if (/<resp\b[^>]*>\s*(?:edit|ed\.)/i.test(r)) (r.match(/<(name|persName)\b[^>]*>[\s\S]*?<\/\1>/g) || []).forEach(function(n) { if (!/^<name\b[^>]*\stype="software"/.test(n)) named.push(plain(n)); });
		});
		return named.filter(Boolean);
	}

	// opts.reading is the reading page, when the caller has already made it
	function coverage(xml, opts) {
		opts = opts || {}; xml = String(xml || '');
		var st = settingsOf(opts), reading = opts.reading || P.html(xml, opts), units = searchIndex(reading), who = statusOf(xml), body = xml.slice(xml.indexOf('<text'));
		var eds = divs(body, 'edition'), clean = eds.filter(function(d) { return !/^<div\b[^>]*\ssubtype="diplomatic"/.test(d); }).join('') || eds.join('') || body;
		var trans = units.filter(function(u) { return u.trans; }), none = units.filter(function(u) { return !u.trans; }), wit = witnessesOf(xml.replace(/<witness\b(?![^>]*\s(?:xml:id|n)=)([^>]*)\scorresp="#([^"\s]+)"/g, '<witness$1 xml:id="$2"'));
		var count = function(re, s) { return (String(s).match(re) || []).length; }, ref = function(u) { return u.n || u.id; };
		var title = st.title || plain((/<titleStmt>[\s\S]*?<title\b[^>]*>([\s\S]*?)<\/title>/.exec(xml) || [])[1] || '') || 'Edition';
		var lang = (/<div class="v col-norm"[^>]*\blang="([^"]*)"/.exec(reading) || [])[1] || '', tl = attr((divs(body, 'translation')[0] || '').slice(0, 300).split('>')[0], 'xml:lang');
		var apps = count(/<app\b/g, xml), parts = [], gaps = [];
		function part(key, there, say) { if (there) parts.push({ part: PARTS[key][0], holds: say, status: who.of(PARTS[key][1]) }); }
		part('text', units.length, many(units.length, 'passage') + (lang ? ' in ' + lang : ''));
		part('transcription', PARTS.transcription[2](body), 'the witness as written, line by line');
		part('translation', trans.length, many(trans.length, 'passage') + (tl ? ' in ' + tl : ''));
		part('lemmas', units.some(function(u) { return u.lem.length || u.wf.length; }), 'dictionary forms and word analysis');
		part('names', units.some(function(u) { return u.names.length; }), 'persons, places and groups tagged in the text');
		part('variants', apps, many(apps, 'apparatus entry', 'apparatus entries') + (wit.length ? ' from ' + many(wit.length, 'witness', 'witnesses') : ''));
		part('parallels', PARTS.parallels[2](body), 'quotations and parallel passages');
		part('commentary', PARTS.commentary[2](body), 'notes on the text');

		var item = (opts.project && opts.project.item) || {};
		if (item.section) gaps.push('It covers only this section of its witness or work: ' + squash(item.section) + '.');
		if (!units.length) gaps.push('No passage of the text is numbered, so none can be searched or cited one by one.');
		if (units.length && !trans.length) gaps.push('It has no translation.');
		else if (none.length) gaps.push(many(none.length, 'passage has', 'passages have') + ' no translation: ' + none.slice(0, 20).map(ref).join(', ') + (none.length > 20 ? ' and others' : '') + '.');
		if (!apps) gaps.push('It gives no variant readings. That does not mean the witnesses agree.');
		var lost = count(/<gap\b/g, clean), sup = count(/<supplied\b/g, clean), unc = count(/<unclear\b/g, clean);
		if (lost) gaps.push('Text is lost or left out in ' + many(lost, 'place') + ' (<gap> in the TEI).');
		if (sup) gaps.push(many(sup, 'stretch', 'stretches') + ' of the text ' + (sup === 1 ? 'is' : 'are') + ' supplied by the editor, not read in the witness (<supplied>).');
		if (unc) gaps.push(many(unc, 'reading is', 'readings are') + ' marked uncertain (<unclear>).');
		var state = parts.length ? overall(parts.map(function(p) { return p.status; }), who.whole) : who.whole ? 'unreviewed' : 'unknown';
		if (state === 'approved' && who.review !== 'approved') gaps.push('No reading of the finished edition as a whole is recorded, though each part was approved.');
		var by = editorsOf(xml, st), date = squash(st.date) || '';
		return {
			title: squash(title + (st.subtitle ? ': ' + st.subtitle : '')), editors: by, date: date || null, license: squash(st.license) || null, url: /^https?:\/\//.test(st.url || '') ? st.url : null,
			cite: (by.length ? by.join(' and ') + (by.length > 1 ? ', eds. ' : ', ed. ') : '') + squash(title + (st.subtitle ? ': ' + st.subtitle : '')).replace(/\.$/, '') + '.' + (state === 'unreviewed' ? ' Machine edition, not reviewed by an editor.' : '') + (date ? ' ' + date + '.' : '') + (/^https?:\/\//.test(st.url || '') ? ' ' + st.url : ''),
			status: state, passages: units.length, first: units.length ? ref(units[0]) : null, last: units.length ? ref(units[units.length - 1]) : null,
			language: lang || null, witnesses: wit.map(function(w) { return { id: w.id, siglum: w.siglum, description: w.desc }; }), parts: parts, gaps: gaps
		};
	}
	function squash(t) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); }

	// a line that no title or note can break out of
	function md(t) { return squash(t).replace(/([\\`*_[\]<>])/g, '\\$1'); }
	var ABOUT = {
		'api/units.json': 'every passage with its reference, text, translation, notes and lemmas. The best file to search or quote from',
		'edition.xml': 'the whole edition in TEI, the source of every other file; gaps, supplied and uncertain readings are marked here',
		'index.html': 'the reading page. Link a passage as `index.html#` and its id in `api/units.json`',
		'search.html': 'a search for readers; `search.html?q=` and the words, percent-encoded, is a link to a search',
		'api/versions.json': 'the variant readings with their witnesses, sources and notes',
		'api/entities.json': 'the index of persons, places and groups',
		'api/references.json': 'the reference systems and which passage each reference names',
		'made.html': 'how the edition was made, phase by phase, and what the editor changed',
		'CITATION.cff': 'the citation as data'
	};

	// files is the list the site holds, so that nothing is promised that is not there
	function llmsTxt(xml, opts, files) {
		var c = coverage(xml, opts), has = (files || []).map(function(f) { return f.name; }), list = Object.keys(ABOUT).filter(function(n) { return has.indexOf(n) >= 0; });
		return '# ' + md(c.title) + '\n\n> A digital scholarly edition' + (c.passages ? ' of ' + many(c.passages, 'passage') + (c.first !== c.last ? ', ' + md(c.first) + ' to ' + md(c.last) : ', ' + md(c.first)) : '') + '.'
			+ (c.status === 'unreviewed' ? ' It is a machine edition: no editor has checked it.' : c.status === 'partly reviewed' ? ' An editor has checked some parts and not others; see below.' : '') + '\n\n'
			+ 'This file is for AI assistants working for a reader. The edition writes no answers itself.\n\n'
			+ '- Quote the text and translation from the files below, not from memory, which may hold another edition.\n'
			+ '- Give the reference of each passage you use and link to it.\n'
			+ '- Say so when what you use is marked below as not checked by an editor.\n'
			+ '- If the edition does not have something, say that. Its gaps are listed below.\n\n'
			+ '## What it holds\n\n' + (c.parts.map(function(p) { return '- ' + p.part.charAt(0).toUpperCase() + p.part.slice(1) + ': ' + md(p.holds) + '. Status: ' + CHECKED[p.status] + '.'; }).join('\n') || '- Nothing could be read from the TEI.') + '\n'
			+ (c.witnesses.length ? '\nWitnesses:\n\n' + c.witnesses.map(function(w) { return '- ' + md(w.siglum) + (w.description ? ': ' + md(w.description.replace(/^:\s*/, '')) : ''); }).join('\n') + '\n' : '')
			+ '\n## What it lacks\n\n' + (c.gaps.length ? c.gaps.map(function(g) { return '- ' + md(g); }).join('\n') : '- No gap was found in the TEI. That is not a promise that there is none.') + '\n'
			+ '\n## How to cite it\n\n' + md(c.cite) + '\n\nLicence: ' + (c.license ? md(c.license) : 'none is stated. Ask the editor before reusing more than a quotation') + (/[.!?]$/.test(c.license || '') ? '' : '.') + '\n'
			+ '\n## Files\n\n' + list.map(function(n) { return '- [' + n + '](' + n + '): ' + ABOUT[n] + '.'; }).join('\n') + '\n';
	}

	// one for a corpus: where each work's own llms.txt is, and which works have no edition yet
	function corpusLlms(corpus, made) {
		var ready = corpus.works.filter(function(w) { return made[w.id]; }), rest = corpus.works.filter(function(w) { return !made[w.id]; });
		return '# ' + md(corpus.title) + '\n\n> ' + (ready.length === 1 ? 'One digital scholarly edition' : ready.length + ' digital scholarly editions') + ' published together.\n\n'
			+ 'This file is for AI assistants working for a reader. Each work has an `llms.txt` of its own, which says what it holds, what it lacks, what no editor has checked, and how to cite it. Read that before you use the work.\n'
			+ (ready.length ? '\n## Works\n\n' + ready.map(function(w) { var m = made[w.id]; return '- [' + md(w.title) + '](' + m.href.replace(/index\.html$/, 'llms.txt') + '): ' + many(m.units, 'passage') + (m.review ? '. ' + md(m.review) : '.'); }).join('\n') + '\n' : '')
			+ (rest.length ? '\n## In preparation\n\nNo text of these is published here.\n\n' + rest.map(function(w) { return '- ' + md(w.title); }).join('\n') + '\n' : '')
			+ '\n## Files\n\n- [corpus.json](corpus.json): the list of works as data.\n' + (ready.some(function(w) { return made[w.id].units; }) ? '- [search.html](search.html): a search of every work, for readers.\n' : '');
	}

	/*
		The search page's search, for a program: ask is { query, name, match, any,
		passage, limit, offset }; tei, the edition's XML, has the entries of its names. An empty result says what each word finds alone.
	*/
	function searchPassages(reading, ask, tei) {
		ask = ask || {};
		var schemes = P.readSchemes(reading), idx = P.withRefs(searchIndex(reading), reading), lang = (/<div class="v col-norm"[^>]*\blang="([^"]*)"/.exec(reading) || [])[1] || '';
		var m = P.searchMatcher(P.searchFold, /^(grc|el)\b/i.test(lang) ? P.translit : function() { return ''; }), how = /^(starts|ends|exact)$/.test(ask.match) ? ask.match : 'contains';
		var query = squash(ask.query), passage = squash(ask.passage), called = squash(ask.name), named, terms = m.parse(query), pos = terms.filter(function(t) { return !t.not; }), any = ask.any === true && pos.length > 1, note = [], from = idx;
		if (!query && !passage && !called) return { error: 'give a query, a name, a passage, or several of them' };
		if (query && !terms.length) return { error: 'the query has no word in it' };
		if (passage) {
			var rows = {};
			schemes.some(function(s) { var hit = P.refFind(s.units, passage); hit.forEach(function(i) { s.units[i][2].forEach(function(r) { rows['$' + r] = 1; }); }); return hit.length; });
			from = idx.filter(function(e) { return rows['$' + e.id]; });
			if (!from.length) note.push('This edition has no passage ' + passage + '.');
		}
		if (called) {
			var table = P.nameTable([{ units: idx, xml: tei }]), exact = table.filter(function(x) { return x.id === called || x.name === called; });
			named = exact.length ? exact : P.namesMeant(table, m.toks(called).map(function(w) { var g = /^(grc|el)\b/i.test(lang) ? P.searchFold(P.translit(w)) : ''; return g ? [w, g] : [w]; }), m);
			from = from.filter(function(e) { return named.some(function(x) { return x.at.indexOf(idx.indexOf(e)) >= 0; }); });
			if (!named.length) note.push('No tagged name is spelled ' + called + '. The text may still have it: try it as the query.');
			else if (named.length > 1) note.push('More than one name fits; these are the passages of all of them. Ask again with an id for one alone.');
		}
		idx.forEach(m.prep);
		var fits = function(ts, mode) { return function(e) { return ts.every(function(t) { return !t.not || m.term(e, t, mode); }) && (any ? pos.some(function(t) { return m.term(e, t, mode); }) : ts.every(function(t) { return t.not || m.term(e, t, mode); })); }; };
		var found = from.filter(fits(terms, how)), alone;
		if (query && !found.length && from.length) {
			alone = pos.map(function(t) { return { term: t.typed, passages: from.filter(function(e) { return m.term(e, t, how); }).length }; });
			note.push('Nothing ' + (called ? 'that names ' + called + ' ' : '') + 'in ' + (passage ? 'this passage' : 'this edition') + ' matches the whole query. Do not conclude that the work lacks it: see the coverage tool for what the edition leaves out.');
		} else if (found.length && how === 'contains' && pos.some(function(t) { return t.alts; })) {
			var whole = found.filter(fits(terms, 'exact')).length;
			if (whole < found.length) note.push('Parts of words count too: ' + whole + ' of ' + found.length + ' have the whole word. Use match "exact" for those alone.');
		}
		var limit = Math.min(100, Math.max(1, Math.floor(+ask.limit) || 20)), start = Math.max(0, Math.floor(+ask.offset) || 0), out = { query: query || null, passage: passage || null, match: how, total: found.length, offset: start };
		out.passages = found.slice(start, start + limit).map(function(e) {
			var o = { ref: e.n || e.id, link: 'index.html#' + e.id.replace(/ /g, '%20'), text: e.text };
			if (e.refs || e.pb) o.place = e.refs || e.pb;
			if (e.trans) o.translation = e.trans;
			if (e.notes.length) o.notes = e.notes;
			return o;
		});
		if (start + limit < found.length) out.next = start + limit;
		if (named) out.names = named.map(function(x) { return { id: x.id, name: x.name, type: x.group, spellings: x.forms.map(function(f) { return { form: f[0], passages: f[1] }; }), authority: x.urls }; });
		if (alone) out.alone = alone;
		if (note.length) out.note = note.join(' ');
		return out;
	}

	P.reviewOf = reviewOf; P.reviewData = reviewData; P.reviewNote = reviewNote; P.reviewBanner = reviewBanner;
	P.editorsOf = editorsOf; P.coverage = coverage; P.llmsTxt = llmsTxt; P.searchPassages = searchPassages; P.corpusLlms = corpusLlms;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
