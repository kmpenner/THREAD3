/*
	publish/site-search.js - search index/page, transliteration and POS helpers. Part of T3PUB (thread3-publish.js).
	Split from site.js in the Phase A modularization: function blocks moved
	verbatim; cross-part calls go through late().
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), settingsOf = late('settingsOf'), styleSheet = late('styleSheet'),
		oddDocument = late('oddDocument'), html = late('html'), readMsd = late('readMsd');
	var site = late('site');
	/*
		Search without a server (the staticSearch idea): the index is built
		when the site is made, from the reading page's own rows, and sits in
		search.html as JSON, so the page needs no network at all. Matching
		ignores accents, breathings, vowel points and letter forms (ς ϲ σ,
		Hebrew final forms), as Symmachus does, so a reader can type without
		polytonic or pointed input.

	*/
	function fold(s) {
		return String(s || '').normalize('NFD')
			.replace(/[\u0300-\u036F\u0483-\u0489\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0730-\u074A\u1DC0-\u1DFF]/g, '')
			.toLowerCase().replace(/[ςϲ]/g, 'σ')
			.replace(/[ךםןףץ]/g, function(c) { return 'כמנפצ'.charAt('ךםןףץ'.indexOf(c)); })
			.replace(/[[\]⟨⟩]/g, '').replace(/\s+/g, ' ').trim();
	}


	// the end of the element (div or span) that opens at s[i], counting nested ones
	function tagEnd(s, i, tag) {
		var re = new RegExp('<' + (tag || 'div') + '\\b|</' + (tag || 'div') + '>', 'g'), depth = 0, m;
		re.lastIndex = i;
		while ((m = re.exec(s))) { if (m[0].charAt(1) === '/') { if (--depth === 0) return re.lastIndex; } else depth++; }
		return s.length;
	}


	function divEnd(s, i) { return tagEnd(s, i, 'div'); }


	function unesc(t) {
		return String(t).replace(/&#x([0-9a-f]+);/gi, function(m, h) { return String.fromCodePoint(parseInt(h, 16)); }).replace(/&#(\d+);/g, function(m, d) { return String.fromCodePoint(+d); })
			.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
	}


	function plain(s) { return unesc(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); }


	// a cell's reading text without its verse number or facsimile link, and its marginal notes apart
	function cellParts(body) {
		var s = body.replace(/<span class="vn">[\s\S]*?<\/span>/g, '').replace(/<a class="facs"[\s\S]*?<\/a>/g, ''), notes = [], i;
		while ((i = s.search(/<div\b/)) >= 0) {
			var e = divEnd(s, i), note = plain(s.slice(i, e).replace(/<span class="where">([\s\S]*?)<\/span>/, '$1:'));
			if (note) notes.push(note);
			s = s.slice(0, i) + ' ' + s.slice(e);
		}
		return { text: plain(s), notes: notes };
	}


	function cellText(body) { return cellParts(body).text; }


	// one entry per unit of the reading page: its anchor, number, page, text, translation and the lemmas of its words
	function searchIndex(page) {
		var senses = P.pageSenses(page), s = String(page || ''), out = [], pb = '', m, re = /<div class="(pbrow|v col-norm)"([^>]*)>/g;
		while ((m = re.exec(s))) {
			var end = divEnd(s, m.index), body = s.slice(m.index + m[0].length, end - 6);
			re.lastIndex = end;
			if (m[1] === 'pbrow') { pb = cellText(body); continue; }
			var id = (/\bid="([^"]*)"/.exec(m[2]) || [])[1];
			if (!id) continue;
			var n = (/<span class="vn">([\s\S]*?)<\/span>/.exec(body) || [])[1] || '', lem = [], seen = {}, w, wre = /<span class="w"[^>]*\bdata-lemma="([^"]*)"[^>]*>/g;
			while ((w = wre.exec(body))) {
				var close = tagEnd(body, w.index, 'span'), surface = cellText(body.slice(w.index + w[0].length, close - 7)), lemma = unesc(w[1]);
				if (lemma && lemma !== '_' && !seen[surface + '|' + lemma]) { seen[surface + '|' + lemma] = 1; lem.push([surface, lemma]); }
			}
			var sem = [], sw, sre = /<span class="w"[^>]*\bdata-sem="([^"]*)"[^>]*>/g;
			while ((sw = sre.exec(body))) {
				var form = cellText(body.slice(sw.index + sw[0].length, tagEnd(body, sw.index, 'span') - 7));
				unesc(sw[1]).split(' ').forEach(function(k) { var x = P.senseOf(senses, k); if (x && !sem.some(function(y) { return y.id === x.id && y.form === form; })) sem.push(Object.assign({ form: form }, x)); });
			}
			var pos = [], nm = [], ms, mre = /<span class="w"[^>]*\bdata-msd="([^"]*)"/g, nre = /<span class="(persName|placeName|orgName)"[^>]*>/g;
			while ((ms = mre.exec(body))) { var ps = posOf(unesc(ms[1])); if (ps && pos.indexOf(ps) < 0) pos.push(ps); }
			var wf = [], fre = /<span class="w"[^>]*\bdata-msd="([^"]*)"/g;
			while ((ms = fre.exec(body))) { var rm = readMsd(unesc(ms[1])), fs = rm && rm.features; if (fs && Object.keys(fs).length) { var fk = JSON.stringify(fs); if (!wf.some(function(x) { return JSON.stringify(x) === fk; })) wf.push(fs); } }
			while ((ms = nre.exec(body))) {
				var nt = cellText(body.slice(ms.index + ms[0].length, tagEnd(body, ms.index, 'span') - 7)), nk = ms[1] + '|' + nt;
				if (nt && !nm.some(function(x) { return x.join('|') === nk; })) nm.push([ms[1], nt]);
			}
			var main = cellParts(body), tr = { text: '', notes: [] };
			if (s.indexOf('<div class="v col-trans', end) === end) tr = cellParts(s.slice(s.indexOf('>', end) + 1, divEnd(s, end) - 6));
			out.push({ id: unesc(id), n: unesc(n), pb: pb, text: main.text, trans: tr.text, notes: main.notes.concat(tr.notes), lem: lem, pos: pos, names: nm, wf: wf });
			if (sem.length) out[out.length - 1].sem = sem;
		}
		return out;
	}
	/*
		Facets (the EFES and Pagefind lesson): a part of speech from each
		word's @msd, read from AGLDT/Perseus tags (n-s---mn-), Universal
		Dependencies features (POS=NOUN|Case=Nom, or a bare NOUN) or a plain
		word, and the persons, places and organizations named in the unit.
	*/
	var AGLDT = { n: 'noun', v: 'verb', t: 'verb', a: 'adjective', d: 'adverb', l: 'article', g: 'particle', c: 'conjunction', r: 'preposition', p: 'pronoun', m: 'numeral', i: 'interjection', e: 'interjection', u: 'punctuation' };
	var UPOS = { NOUN: 'noun', PROPN: 'proper noun', VERB: 'verb', AUX: 'verb', ADJ: 'adjective', ADV: 'adverb', DET: 'article', PART: 'particle', CCONJ: 'conjunction', SCONJ: 'conjunction', ADP: 'preposition', PRON: 'pronoun', NUM: 'numeral', INTJ: 'interjection', PUNCT: 'punctuation' };


	function posOf(msd) {
		var m = String(msd || '').trim();
		if (!m) return '';
		var u = /(?:^|[|;\s])(?:pos|upos)=([A-Za-z]+)/i.exec(m) || /^([A-Z]{3,5})\b/.exec(m);
		if (u && UPOS[u[1].toUpperCase()]) return UPOS[u[1].toUpperCase()];
		if (/^[a-z][-a-z0-9]{3,}$/.test(m) && AGLDT[m.charAt(0)]) return AGLDT[m.charAt(0)];
		var w = /^(noun|verb|adjective|adverb|article|particle|conjunction|preposition|pronoun|numeral|interjection)\b/i.exec(m);
		return w ? w[1].toLowerCase() : '';
	}

	/*
		Latin letters typed for Greek (the gntreader lesson): SBL transliteration
		(ē, ō, th, ph, ch, ps, rh, an initial h for the rough breathing) and the
		beta-code letters w (ω), q (θ), h (η, after a consonant or at the end).
		Returns '' for anything already Greek, so the raw term still matches
		English in the translation. Hebrew and Syriac are not transliterated.

	*/
	function translit(t) {
		var s = String(t || '').normalize('NFC').toLowerCase();
		if (!/^[a-zāēīōūȳ'-]+$/.test(s)) return '';
		s = s.replace(/ē/g, 'η').replace(/ō/g, 'ω').replace(/[āīūȳ]/g, function(c) { return 'αιυυ'.charAt('āīūȳ'.indexOf(c)); })
			.replace(/^h(?=[aeiouyηω])/, '').replace(/rh/g, 'ρ').replace(/th/g, 'θ').replace(/ph/g, 'φ').replace(/ch|kh/g, 'χ').replace(/ps/g, 'ψ').replace(/ng/g, 'γγ').replace(/nk/g, 'γκ');
		var M = { a: 'α', b: 'β', g: 'γ', d: 'δ', e: 'ε', z: 'ζ', h: 'η', i: 'ι', k: 'κ', l: 'λ', m: 'μ', n: 'ν', x: 'ξ', o: 'ο', p: 'π', r: 'ρ', s: 'σ', t: 'τ', u: 'υ', y: 'υ', f: 'φ', w: 'ω', q: 'θ', c: 'χ', v: 'β', "'": '', '-': '' };
		return s.replace(/[a-z'-]/g, function(c) { return M[c] != null ? M[c] : c; });
	}


	function searchPage(page, opts) {
		var idx = withRefs(searchIndex(page), page);
		if (!idx.length) return null;
		var st = settingsOf(opts), title = st.title || unesc((/<title>([\s\S]*?)<\/title>/.exec(page) || [])[1] || 'Edition');
		var lang = (/<div class="v col-norm"[^>]*\blang="([^"]*)"/.exec(page) || [])[1] || '';
		return searchHTML(idx, { title: title, lang: lang, greek: /^(grc|el)\b/i.test(lang), home: 'Reading edition', schemes: P.readSchemes(page) });
	}
	// each passage's place in the edition's other reference systems, to show with a result
	function withRefs(idx, page) {
		var schemes = P.readSchemes(page);
		idx.forEach(function(e) {
			var r = P.refsOfRow(schemes, e.id);
			if (Object.keys(r).length) e.refs = schemes.filter(function(s) { return r[s.id]; }).map(function(s) { return s.name + ' ' + r[s.id].replace(/_/g, ' '); }).join(' · ');
		});
		return idx;
	}

	// the page for an index; in a corpus each entry also has the work it is from, its page and its language
	function searchHTML(idx, o) {
		var title = o.title, lang = o.lang, greek = o.greek, data = JSON.stringify(idx).replace(/</g, '\\u003c');
		var works = idx.map(function(e) { return e.work; }).filter(function(w, i, a) { return w && a.indexOf(w) === i; });
		var schemes = o.schemes || [];
		var run = '(function() {\n' + (schemes.length ? P.refFind.toString() + '\n' : '') + 'var systems = ' + JSON.stringify(schemes).replace(/</g, '\\u003c') + ', place = document.getElementById("place");\n' + fold.toString() + '\n' + (greek ? translit.toString() + '\n' : 'function translit(t) { return ""; }\n')
			+ 'var idx = JSON.parse(document.getElementById("idx").textContent), q = document.getElementById("q"), hits = document.getElementById("hits"), count = document.getElementById("count");\n'
			+ 'idx.forEach(function(e) { e.lemOf = {}; e.lem.forEach(function(p) { e.lemOf[fold(p[0])] = (e.lemOf[fold(p[0])] || "") + " " + fold(p[1]); }); e.key = fold(e.text + " " + e.trans + " " + e.notes.join(" ") + " " + e.lem.map(function(p) { return p[1]; }).join(" ") + " " + (e.sem || []).map(function(x) { return [x.id, x.label].concat(x.domains.map(function(d) { return d.label; })).join(" "); }).join(" ")); e.words = e.key.split(/[\\s.,;:·;!?\\u0387\\u05c3]+/).filter(Boolean); });\n'
			+ 'var mode = document.getElementById("mode"), combine = document.getElementById("combine"), MORPH = ["Tense", "Voice", "Mood", "Case", "Number", "Gender", "Person"];\n'
			+ 'function fit(f, t) { if (t.indexOf("*") >= 0) { var re = new RegExp("^" + t.replace(/[.+?^${}()|[\\]\\\\]/g, "\\\\$&").replace(/\\*/g, ".*") + "$"); return re.test(f); } var md = mode ? mode.value : "contains"; return md === "starts" ? f.indexOf(t) === 0 : md === "ends" ? f.length >= t.length && f.lastIndexOf(t) === f.length - t.length : md === "exact" ? f === t : f.indexOf(t) >= 0; }\n'
			+ 'function inUnit(e, alts) { return alts.some(function(t) { return (t.indexOf("*") < 0 && (!mode || mode.value === "contains")) ? e.key.indexOf(t) >= 0 : e.words.some(function(w) { return fit(w, t); }); }); }\n'
			+ 'function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }\n'
			+ 'function mark(t, terms, e) { return String(t).split(/(\\s+)/).map(function(w) { var p = /[.,;:·;!?\\u0387\\u05c3]+$/.exec(w), core = p ? w.slice(0, p.index) : w, f = fold(core), l = e.lemOf[f] || ""; return f && terms.some(function(a) { return a.some(function(x) { return fit(f, x) || l.split(" ").some(function(y) { return y && fit(y, x); }); }); }) ? "<mark>" + esc(core) + "</mark>" + esc(p ? p[0] : "") : esc(w); }).join(""); }\n'
			+ 'var facets = document.getElementById("facets"), FN = { persName: "Persons", placeName: "Places", orgName: "Organizations" }, groups = {};\n'
			+ 'idx.forEach(function(e) { (e.pos || []).forEach(function(p) { ((groups["Part of speech"] ||= {})[p] ||= []).push(e); }); (e.names || []).forEach(function(n) { var g = (groups[FN[n[0]]] ||= {}); if ((g[n[1]] ||= []).indexOf(e) < 0) g[n[1]].push(e); }); (e.sem || []).forEach(function(x) { var put = function(g, y) { var v = sname(y); g = (groups[g] ||= {}); if ((g[v] ||= []).indexOf(e) < 0) g[v].push(e); }; x.domains.forEach(function(d) { put("Semantic domain", d); }); put("Sense", x); }); (e.wf || []).forEach(function(w) { MORPH.forEach(function(k) { if (w[k]) { var g = (groups[k] ||= {}); if ((g[w[k]] ||= []).indexOf(e) < 0) g[w[k]].push(e); } }); }); });\n'
			+ 'function sname(y) { return y.label && /\\d/.test(y.id) ? y.id + " " + y.label : y.label || y.id; }\n'
			+ 'facets.innerHTML = Object.keys(groups).map(function(g) { var many = Object.keys(groups[g]).length > 20; return "<fieldset><legend>" + esc(g) + "</legend>" + (many ? "<details><summary>" + Object.keys(groups[g]).length + " to choose from</summary>" : "") + Object.keys(groups[g]).sort(function(a, b) { return groups[g][b].length - groups[g][a].length || a.localeCompare(b); }).map(function(v) { return "<label><input type=\\"checkbox\\" data-g=\\"" + esc(g) + "\\" value=\\"" + esc(v) + "\\"> " + esc(v) + " <span class=\\"n\\">" + groups[g][v].length + "</span></label>"; }).join(" ") + (many ? "</details>" : "") + "</fieldset>"; }).join("");\n'
			+ 'facets.hidden = !Object.keys(groups).length; facets.addEventListener("change", run);\n'
			+ 'function toPlace() { if (!systems.length || !place) return; var t = q.value.trim(), li = !/\\d/.test(t) ? [] : systems.map(function(s) { var i = refFind(s.units, t); if (!i.length) return ""; var a = s.units[i[0]], b = s.units[i[i.length - 1]]; return "<a href=\\"index.html#ref=" + s.id + ":" + encodeURIComponent(a[0] + (a === b ? "" : "-" + b[0])) + "\\">" + esc(a[1] + (a === b ? "" : " – " + b[1])) + "</a> (" + esc(s.name) + ")"; }).filter(Boolean); place.innerHTML = li.length ? "Go to " + li.join(" or ") : ""; }\n'
			+ 'function run() {\n  toPlace();\n'
			+ '  var terms = q.value.split(/\\s+/).filter(Boolean).map(function(t) { var wild = t.indexOf("*") >= 0; var clean = function(x) { return wild ? x.split("*").map(fold).join("*") : fold(x); }; var a = [clean(t)], g = wild ? t.split("*").map(function(p) { return fold(translit(p)); }).join("*") : fold(translit(t)); if (g && g.replace(/\\*/g, "") && a.indexOf(g) < 0) a.push(g); return a.filter(function(x) { return x && x.replace(/\\*/g, ""); }); }).filter(function(a) { return a.length; }), checked = [].slice.call(facets.querySelectorAll("input:checked")), on = checked.filter(function(c) { return MORPH.indexOf(c.getAttribute("data-g")) < 0; }), mo = {};\n'
			+ '  checked.forEach(function(c) { var g = c.getAttribute("data-g"); if (MORPH.indexOf(g) >= 0) (mo[g] ||= []).push(c.value); });\n'
			+ '  var mk = Object.keys(mo), morphOk = function(e) { return !mk.length || (e.wf || []).some(function(w) { return mk.every(function(k) { return mo[k].indexOf(w[k]) >= 0; }); }); };\n'
			+ '  try { history.replaceState(null, "", terms.length ? "?q=" + encodeURIComponent(q.value) : location.pathname); } catch (e) {}\n'
			+ '  if (!terms.length && !checked.length) { hits.innerHTML = ""; count.textContent = ""; return; }\n'
			+ '  var any = combine && combine.value === "any";\n'
			+ '  var work = document.getElementById("work"); var found = idx.filter(function(e) { return (!work || !work.value || e.work === work.value) && (!terms.length || (any ? terms.some(function(a) { return inUnit(e, a); }) : terms.every(function(a) { return inUnit(e, a); }))) && morphOk(e) && on.every(function(c) { return ((groups[c.getAttribute("data-g")] || {})[c.value] || []).indexOf(e) >= 0; }); });\n'
			+ '  count.textContent = found.length + (found.length === 1 ? " passage" : " passages") + (found.length > 300 ? " (the first 300 shown)" : "");\n'
			+ '  hits.innerHTML = found.slice(0, 300).map(function(e) { return "<li><a href=\\"" + esc(e.href || "index.html") + "#" + esc(e.id).replace(/ /g, "%20") + "\\">" + (e.work ? esc(e.work) + ", " : "") + esc(e.n || e.id) + "</a>" + (e.refs || e.pb ? " <span class=\\"pb\\">" + esc(e.refs || e.pb) + "</span>" : "") + "<div class=\\"t\\"' + (lang ? ' lang=\\"' + esc(lang) + '\\"' : '') + '" + (e.lang ? " lang=\\"" + esc(e.lang) + "\\"" : "") + ">" + mark(e.text, terms, e) + "</div>" + (e.trans ? "<div class=\\"tr\\">" + mark(e.trans, terms, e) + "</div>" : "") + e.notes.filter(function(x) { var f = fold(x); return terms.some(function(a) { return a.some(function(t) { return f.indexOf(t) >= 0; }); }); }).map(function(x) { return "<div class=\\"nt\\">" + mark(x, terms, e) + "</div>"; }).join("") + "</li>"; }).join("");\n'
			+ '}\n'
			+ 'q.addEventListener("input", run); if (mode) mode.addEventListener("change", run); if (combine) combine.addEventListener("change", run); if (document.getElementById("work")) document.getElementById("work").addEventListener("change", run);\n'
			+ 'var m = /[?&]q=([^&]*)/.exec(location.search); if (m) { q.value = decodeURIComponent(m[1].replace(/\\+/g, " ")); run(); }\n'
			+ '})();';
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Search · ' + esc(title) + '</title>'
			+ '<style>body{font:16px/1.5 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem}input{font:inherit;width:100%;max-width:30rem;padding:.3rem .5rem}select{font:inherit;padding:.3rem}ol{padding-left:1.4rem}li{margin:.7rem 0}.pb{font:13px sans-serif;color:#666}.t{font-size:1.1em}.tr{color:#444}.nt{font-size:.9em;color:#555;border-left:2px solid #ddd;padding-left:.5rem;margin-top:.2rem}mark{background:#fde68a}fieldset{font:14px sans-serif;border:1px solid #ddd;margin:.6rem 0}fieldset label{display:inline-block;margin-right:.8rem}.n{color:#888}nav{font:14px sans-serif}</style></head><body>\n'
			+ '<nav><a href="index.html">' + esc(o.home) + '</a> · Search</nav>\n<h1>Search</h1>\n'
			+ '<p>Search the text, its translation, the marginal notes and the dictionary forms (lemmas) of the words' + (idx.some(function(e) { return e.sem; }) ? ', and the meanings given to them' : '') + '. ' + (schemes.length ? 'A reference (such as ' + schemes.map(function(s) { return '<code>' + esc((s.units.filter(function(u) { return u[2].length; })[0] || s.units[0])[0]) + '</code>'; }).join(' or ') + ') takes you to its passage. ' : '') + 'Accents, breathings, vowel points and letter forms are ignored; use <code>*</code> as a wildcard (e.g. <code>log*</code>).' + (greek ? ' Greek can be typed in Latin letters (logos, theos, psychē; beta code w and q work too).' : '') + ' Ticking several morphology boxes finds a passage with one word that has them all.</p>\n'
			+ '<form role="search" onsubmit="return false"><label for="q">Search ' + esc(title) + '</label><br><input id="q" type="search" autocomplete="off" spellcheck="false" autofocus> <select id="mode" aria-label="Match"><option value="contains">contains</option><option value="starts">starts with</option><option value="ends">ends with</option><option value="exact">whole word</option></select> <select id="combine" aria-label="Combine"><option value="all">all words</option><option value="any">any word</option></select>' + (works.length ? ' <select id="work" aria-label="Work"><option value="">all works</option>' + works.map(function(w) { return '<option>' + esc(w) + '</option>'; }).join('') + '</select>' : '') + '</form>\n'
			+ '<div id="facets" hidden></div>\n<p id="place" aria-live="polite"></p>\n<p id="count" aria-live="polite"></p>\n<ol id="hits"></ol>\n'
			+ '<script type="application/json" id="idx">' + data + '</script>\n<script>' + run + '</script>\n</body></html>\n';
	}

	P.posOf = posOf;
	P.translit = translit;
	P.searchIndex = searchIndex;
	P.searchPage = searchPage;
	P.searchHTML = searchHTML; P.withRefs = withRefs;
	P.searchFold = fold;
	P.unesc = unesc; P.plain = plain;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
