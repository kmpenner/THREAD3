/*
	tools/textfabric.js - Text-Fabric (TF) plain-text features read and
	written, and a Dead Sea Scrolls witness from the ETCBC/dss dataset
	(Abegg's transcriptions; Naaijer, Jacobs and Roorda's conversion).
	Part of T3TOOLS (thread3-tools.js). DOM-free.

	  parseTF        one .tf file -> { meta, kind: 'node'|'edge'|'config', get(n), nodes }
	  dssWitness     TF features of ETCBC/dss -> TEI for one scroll, line by line
	  dssScrolls     the scroll acronyms in the dataset
	  dssPassage     every scroll that preserves a passage (Isa 1:16-20), verse by verse
	  tfExport       an edition's <w> as a small TF dataset (otype, oslots, otext, features)

	The ETCBC/dss data are CC BY-NC 4.0: THREAD3 reads them where the
	editor has them and ships none.
*/
(function(X) {
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

	// "3", "3-7", "3,5-7" -> [3, 5, 6, 7]
	function spec(s) {
		var out = [];
		String(s).split(',').forEach(function(p) {
			var m = /^(\d+)(?:-(\d+))?$/.exec(p.trim());
			if (!m) return;
			for (var i = +m[1], e = m[2] ? +m[2] : +m[1]; i <= e; i++) out.push(i);
		});
		return out;
	}
	function unescTF(v) { return String(v).replace(/\\t/g, '\t').replace(/\\n/g, '\n').replace(/\\\\/g, '\\'); }

	/*
		A TF file: @ header lines, a blank line, then data. A data line is
		"value" (the node after the previous one), "spec<TAB>value", or for an
		edge feature "spec<TAB>spec2[<TAB>value]". Values are kept as strings
		(numbers when @valueType=int). For oslots, get(n) is the slot list.
	*/
	function parseTF(text) {
		var lines = String(text || '').split('\n'), meta = {}, i = 0, kind = 'node';
		for (; i < lines.length; i++) {
			var l = lines[i];
			if (!l.trim()) { i++; break; }
			if (l === '@node' || l === '@edge' || l === '@config') { kind = l.slice(1); continue; }
			var m = /^@([^=]+)(?:=(.*))?$/.exec(l);
			if (m) meta[m[1]] = m[2] == null ? true : m[2];
		}
		var isInt = meta.valueType === 'int', map = new Map(), prev = 0, slotsEdge = kind === 'edge' && !('edgeValues' in meta);
		for (; i < lines.length; i++) {
			var line = lines[i];
			if (line === '' && i === lines.length - 1) break;
			var parts = line.split('\t'), nodes, val;
			if (kind === 'edge') {
				nodes = parts.length > 1 ? spec(parts[0]) : [prev + 1];
				val = spec(parts.length > 1 ? parts[1] : parts[0]);
				if (!slotsEdge && parts.length > 2) val = { to: val, value: unescTF(parts[2]) };
			} else {
				nodes = parts.length > 1 ? spec(parts[0]) : [prev + 1];
				val = unescTF(parts.length > 1 ? parts.slice(1).join('\t') : parts[0]);
				if (isInt) val = +val;
			}
			nodes.forEach(function(n) { map.set(n, val); });
			prev = nodes[nodes.length - 1];
		}
		return { meta: meta, kind: kind, get: function(n) { return map.get(n); }, nodes: map };
	}

	// otype: "1-1430241<TAB>sign" ranges -> { types: [{ type, from, to }], typeOf(n), slotType }
	function readOtype(f) {
		var types = [];
		f.nodes.forEach(function(v, n) {
			var t = types[types.length - 1];
			if (t && t.type === v && t.to === n - 1) t.to = n; else types.push({ type: v, from: n, to: n });
		});
		return {
			types: types, slotType: types.length ? types[0].type : null,
			typeOf: function(n) { for (var i = 0; i < types.length; i++) if (n >= types[i].from && n <= types[i].to) return types[i].type; return null; },
			of: function(type) { return types.filter(function(t) { return t.type === type; }); }
		};
	}
	// a parsed TF file, or its text
	function tf(x) { return x && typeof x.get === 'function' ? x : parseTF(x || ''); }

	function dssScrolls(features) {
		var ot = readOtype(tf(features.otype)), sc = tf(features.scroll), out = [];
		ot.of('scroll').forEach(function(r) { for (var n = r.from; n <= r.to; n++) out.push(sc.get(n)); });
		return out.filter(Boolean);
	}

	/*
		One scroll of ETCBC/dss as TEI, one <ab n="fragment:line"> per line
		(the dataset's sections), signs in Unicode Hebrew (glyph):
		  rec           <supplied reason="lost">  (reconstructed by a modern editor)
		  unc 1-4       <unclear cert="high|medium|low|low">
		  rem           <del>                      (removed; @rend ancient/modern)
		  cor 1         <corr>   cor 2 <add>   cor 3 <add place="above">
		  vac           <space/>                   (uninscribed)
		  type missing  <gap reason="lost" extent="unknown"/>  (Abegg ε: a lost stretch)
		Words end where the sign's after is a space. features: the parsed
		files or their text, by name: otype, oslots, scroll, fragment, line,
		glyph, after, type, rec, unc, cor, rem, vac.
		-> { xml, lines, signs, scroll }
	*/
	function dssWitness(features, scroll, opts) {
		opts = opts || {};
		var F = {};
		['otype', 'oslots', 'scroll', 'fragment', 'line', 'glyph', 'after', 'type', 'rec', 'unc', 'cor', 'rem', 'vac'].forEach(function(k) { F[k] = tf(features[k]); });
		var ot = readOtype(F.otype), lineRange = ot.of('line')[0];
		if (!lineRange) throw new Error('No line nodes: is this the ETCBC/dss dataset (otype.tf)?');
		var frags = opts.fragments ? [].concat(opts.fragments).map(String) : null;
		var abs = [], nSigns = 0;
		for (var ln = lineRange.from; ln <= lineRange.to; ln++) {
			if (F.scroll.get(ln) !== scroll) continue;
			var fr = String(F.fragment.get(ln) == null ? '' : F.fragment.get(ln)), lab = String(F.line.get(ln) == null ? '' : F.line.get(ln));
			if (frags && frags.indexOf(fr) < 0) continue;
			var slots = F.oslots.get(ln) || [];
			abs.push('<ab n="' + esc(fr + ':' + lab) + '"><lb n="' + esc(lab) + '"/>' + signsTEI(F, slots) + '</ab>');
			nSigns += slots.length;
		}
		if (!abs.length) throw new Error('No lines for scroll ' + scroll + (frags ? ', fragment(s) ' + frags.join(', ') : '') + '.');
		var xml = '<div type="edition" xml:lang="hbo" n="' + esc(scroll) + '">\n' + abs.join('\n') + '\n</div>';
		return { xml: xml, lines: abs.length, signs: nSigns, scroll: scroll };
	}
	var CERT = { 1: 'high', 2: 'medium', 3: 'low', 4: 'low' };
	function signsTEI(F, slots) {
		// a space waits until the next sign: inside a run of reconstructed (or removed ...) words it stays in the one element
		var out = '', open = [], miss = 0, sp = false;
		function want(s) {
			var w = [];
			if (F.rem.get(s)) w.push(['del', ' rend="' + (F.rem.get(s) === 2 ? 'ancient' : 'modern') + '"']);
			var c = F.cor.get(s);
			if (c === 1) w.push(['corr', '']); else if (c === 2) w.push(['add', '']); else if (c === 3) w.push(['add', ' place="above"']);
			if (F.rec.get(s)) w.push(['supplied', ' reason="lost"']);
			var u = F.unc.get(s);
			if (u) w.push(['unclear', ' cert="' + CERT[u] + '"']);
			return w;
		}
		function same(a, b) { return a[0] === b[0] && a[1] === b[1]; }
		function closeTo(k) { while (open.length > k) out += '</' + open.pop()[0] + '>'; }
		function space() { if (sp && out) out += ' '; sp = false; }
		function flushGap() { if (miss) { space(); out += '<gap reason="lost" extent="unknown"/>'; miss = 0; } }   // Abegg's ε: a lost stretch of unstated length
		function standalone(x) { closeTo(0); flushGap(); space(); out += x; }
		slots.forEach(function(s) {
			var t = F.type.get(s), g = F.glyph.get(s) || '', a = F.after.get(s) || '';
			if (t === 'missing') { if (!miss) { closeTo(0); space(); } miss++; if (a) { flushGap(); sp = true; } return; }
			flushGap();
			if (F.vac.get(s) || t === 'vac') { standalone('<space/>'); sp = !!a; return; }
			if (t === 'empty' && !g.trim()) { if (a) sp = true; return; }
			// Abegg's markers: ׳ between morphemes, ╱ a terminator, + an addition mark; # and ? an illegible letter
			if (t === 'sep' || t === 'term' || t === 'add') { if (t === 'sep' && /\s/.test(g) || a) sp = true; return; }
			if (t === 'unc' && /^\s*[#?]\s*$/.test(g)) { standalone('<gap reason="illegible" quantity="1" unit="character"/>'); sp = !!(a || /\s$/.test(g)); return; }
			g = t === 'numr' ? '<num>' + esc(g) + '</num>' : t === 'foreign' ? '<foreign xml:lang="grc">' + esc(g) + '</foreign>' : esc(g);
			var w = want(s), k = 0;
			while (k < open.length && k < w.length && same(open[k], w[k])) k++;
			closeTo(k); space();
			for (; k < w.length; k++) { out += '<' + w[k][0] + w[k][1] + '>'; open.push(w[k]); }
			out += g;
			if (a) sp = true;
		});
		flushGap(); closeTo(0);
		return out;
	}

	/*
		Every scroll that preserves a passage of the Hebrew Bible, from the
		book/chapter/verse features ETCBC/dss gives the words of biblical
		scrolls. ref: "Isa 1:16-20", "Isa 1:16b–2:3", "Isa 1" (the dataset's
		book acronyms). One witness per scroll: <ab n="chapter:verse"> per
		verse it reaches, an <lb n="fragment:line"/> wherever a line of the
		scroll begins inside the verse, the signs as dssWitness writes them.
		features: as dssWitness, plus book, chapter, verse.
		-> [{ scroll, xml, verses: [...] }] in the dataset's scroll order
	*/
	function parseRef(ref) {
		var m = /^\s*([1-4]?\s?[A-Za-z]+)\s+(\d+)(?::(\d+)[a-z]?)?(?:\s*[-–]\s*(?:(\d+):)?(\d+)[a-z]?)?\s*$/.exec(String(ref || ''));
		if (!m) throw new Error('Give a passage as "Isa 1:16-20" or "Isa 1".');
		var c1 = +m[2], v1 = m[3] ? +m[3] : 0, c2, v2;
		if (m[5] == null) { c2 = c1; v2 = m[3] ? v1 : Infinity; }
		else if (m[4] != null) { c2 = +m[4]; v2 = +m[5]; }
		else if (m[3]) { c2 = c1; v2 = +m[5]; }
		else { c2 = +m[5]; v2 = Infinity; }   // "Isa 1-2": whole chapters
		return { book: m[1].replace(/\s/g, ''), from: [c1, v1], to: [c2, v2] };
	}
	var BOOK_ALIAS = { cant: 'song', qoh: 'eccl', canticles: 'song', qoheleth: 'eccl', psalm: 'ps', psalms: 'ps', pss: 'ps' };
	function resolveBook(want, have) {
		var w = String(want).replace(/\s/g, '').toLowerCase(), lc = have.map(function(h) { return h.toLowerCase(); });
		w = BOOK_ALIAS[w] || w;
		if (lc.indexOf(w) >= 0) return w;
		var m = lc.filter(function(h) { var a = h.length < w.length ? h : w, b = h.length < w.length ? w : h; return a.length >= 2 && b.indexOf(a) === 0 && /\D/.test(a); });
		return m.length === 1 ? m[0] : m.sort(function(a, b) { return b.length - a.length; })[0] || null;
	}
	function dssPassage(features, ref, opts) {
		opts = opts || {};
		var F = {};
		['otype', 'oslots', 'scroll', 'fragment', 'line', 'glyph', 'after', 'type', 'rec', 'unc', 'cor', 'rem', 'vac', 'book', 'chapter', 'verse'].forEach(function(k) { F[k] = tf(features[k]); });
		var r = parseRef(ref), ot = readOtype(F.otype), words = ot.of('word')[0], lines = ot.of('line')[0];
		if (!words || !lines) throw new Error('No word or line nodes: is this the ETCBC/dss dataset?');
		function inRange(c, v) { return (c > r.from[0] || c === r.from[0] && v >= r.from[1]) && (c < r.to[0] || c === r.to[0] && v <= r.to[1]); }
		// the dataset's own acronym (Is, Ex, Deut ...) for the book asked (Isa, Exod, Deuteronomy ...)
		var names = {};
		F.book.nodes.forEach(function(v) { names[String(v)] = 1; });
		var bookLc = resolveBook(r.book, Object.keys(names)), byScroll = {}, order = [];
		if (!bookLc) throw new Error('The dataset has no book ' + r.book + '.');
		// the line each slot is on (scroll is a feature of lines, not of words)
		var lineOf = new Int32Array(lines.from);
		for (var ln = lines.from; ln <= lines.to; ln++) (F.oslots.get(ln) || []).forEach(function(s) { lineOf[s] = ln; });
		for (var w = words.from; w <= words.to; w++) {
			var b = F.book.get(w);
			if (!b || String(b).toLowerCase() !== bookLc) continue;
			var c = +F.chapter.get(w), v = +F.verse.get(w);
			if (!inRange(c, v)) continue;
			var ws = F.oslots.get(w) || [], sc = ws.length ? F.scroll.get(lineOf[ws[0]]) : null;
			if (!sc) continue;
			if (opts.scrolls && opts.scrolls.indexOf(sc) < 0) continue;
			if (!byScroll[sc]) { byScroll[sc] = { verses: [], slots: {} }; order.push(sc); }
			var key = c + ':' + v, S = byScroll[sc];
			if (!S.slots[key]) { S.slots[key] = []; S.verses.push(key); }
			Array.prototype.push.apply(S.slots[key], F.oslots.get(w) || []);
		}
		if (!order.length) return [];
		return order.map(function(sc) {
			var S = byScroll[sc], abs = S.verses.map(function(key) {
				var slots = S.slots[key].slice().sort(function(a, b) { return a - b; }), parts = [], cur = [], curLine = null;
				// the word's own signs, plus the separators and gaps between them on the line
				slots.forEach(function(s) {
					var ln = lineOf[s];
					if (ln !== curLine) { if (cur.length) parts.push({ line: curLine, slots: cur }); cur = []; curLine = ln; }
					cur.push(s);
				});
				if (cur.length) parts.push({ line: curLine, slots: cur });
				return '<ab n="' + esc(key) + '">' + parts.map(function(p) {
					var lab = p.line ? String(F.fragment.get(p.line)) + ':' + String(F.line.get(p.line)) : '';
					return (lab ? '<lb n="' + esc(lab) + '"/>' : '') + signsTEI(F, p.slots);
				}).join(' ') + '</ab>';
			});
			return { scroll: sc, verses: S.verses, xml: '<div type="edition" xml:lang="hbo" n="' + esc(sc) + '">\n' + abs.join('\n') + '\n</div>' };
		});
	}

	/*
		An edition's words as a Text-Fabric dataset: slot type word, one
		node per <ab> (unit, with feature n), features text (the edition's form),
		orig (the manuscript's, where it differs), after, lemma, msd and cert
		where any word has them. -> { 'otype.tf': text, ... }
	*/
	function tfExport(xml, meta) {
		meta = meta || {};
		var head = '@writtenBy=THREAD3\n' + (meta.title ? '@description=' + meta.title.replace(/\n/g, ' ') + '\n' : '') + (meta.license ? '@license=' + meta.license + '\n' : '');
		var units = [], words = [];
		var re = /<ab\b([^>]*)>([\s\S]*?)<\/ab>/g, m;
		while ((m = re.exec(String(xml || '')))) {
			var n = (/\bn="([^"]*)"/.exec(m[1]) || [])[1] || String(units.length + 1), first = words.length + 1, wm, wre = /<w\b([^>]*)>([\s\S]*?)<\/w>/g;
			while ((wm = wre.exec(m[2]))) {
				var at = function(k) { var r = new RegExp('\\b' + k + '="([^"]*)"').exec(wm[1]); return r ? r[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : ''; };
				var form = function(ms) { return X.oneForm(wm[2], ms).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ''); }, ed = form(false), was = form(true);
				words.push({ text: ed, orig: was === ed ? '' : was, lemma: at('lemma'), msd: at('msd') || at('ana'), cert: at('cert') });
			}
			if (words.length >= first) units.push({ n: n, from: first, to: words.length });
		}
		if (!words.length) return null;
		var W = words.length, files = {};
		function tfLine(v) { return String(v).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n'); }
		files['otype.tf'] = '@node\n@valueType=str\n' + head + '\n1-' + W + '\tword\n' + (units.length ? (W + 1) + '-' + (W + units.length) + '\tunit\n' : '');
		files['oslots.tf'] = '@edge\n@valueType=str\n' + head + '\n' + units.map(function(u, i) { return (i ? '' : (W + 1) + '\t') + u.from + '-' + u.to; }).join('\n') + '\n';
		files['otext.tf'] = '@config\n' + head + '@fmt:text-orig-full={text}{after}\n' + (words.some(function(w) { return w.orig; }) ? '@fmt:text-manuscript-full={orig/text}{after}\n' : '') + '@sectionFeatures=n\n@sectionTypes=unit\n\n';
		function feature(name, desc, vals, startAt) {
			var rows = [], prev = 0;
			vals.forEach(function(v, i) { var node = startAt + i; if (v === '' || v == null) return; rows.push((node === prev + 1 ? '' : node + '\t') + tfLine(v)); prev = node; });
			if (rows.length) files[name + '.tf'] = '@node\n@description=' + desc + '\n@valueType=str\n' + head + '\n' + rows.join('\n') + '\n';
		}
		feature('text', 'the word as the edition reads it', words.map(function(w) { return w.text; }), 1);
		feature('orig', 'the word as the manuscript has it, where the edition expands, regularizes or corrects it', words.map(function(w) { return w.orig; }), 1);
		feature('after', 'space after the word', words.map(function() { return ' '; }), 1);
		feature('lemma', 'dictionary form (TEI @lemma)', words.map(function(w) { return w.lemma; }), 1);
		feature('msd', 'morphology (TEI @msd or @ana)', words.map(function(w) { return w.msd; }), 1);
		feature('cert', 'certainty of the reading (TEI @cert)', words.map(function(w) { return w.cert; }), 1);
		feature('n', 'unit number (TEI ab/@n)', units.map(function(u) { return u.n; }), W + 1);
		return files;
	}

		/* ==== passage references =========================
		Citations typed as plain text — "Isa 1:18", "Gen 2.1-3", "Genesis
		1-4" — detected, resolved against a compact book/chapter table, and
		wrappable as <ref cRef="Isa 1:18">…</ref>. Range semantics follow
		parseRef above (verse 0 = a whole chapter); resolution here checks
		chapter bounds only, never verse counts. Aliases follow the USFM
		book table in js/publish/site.js, plus full book names.
	*/
	var REF_BOOKS = {}, REF_ALIAS = {};
	('Gen 50 Genesis Gn,Exod 40 Exodus Ex,Lev 27 Leviticus Lv,Num 36 Numbers Nm,Deut 34 Deuteronomy Dt,Josh 24 Joshua Jos,Judg 21 Judges Jdg,Ruth 4 Ru,1Sam 31 1Samuel 1Sm,2Sam 24 2Samuel 2Sm,1Kgs 22 1Kings 1Kg,2Kgs 25 2Kings 2Kg,1Chr 29 1Chronicles 1Ch,2Chr 36 2Chronicles 2Ch,Ezra 10 Ezr,Neh 13 Nehemiah,Esth 10 Esther Est,Job 42 Jb,Ps 150 Psalm Psalms Pss,Prov 31 Proverbs Prv,Eccl 12 Ecclesiastes Qoh,Song 8 Canticles Cant,Isa 66 Isaiah Is,Jer 52 Jeremiah,Lam 5 Lamentations,Ezek 48 Ezekiel Ez,Dan 12 Daniel Dn,Hos 14 Hosea,Joel 3 Jl,Amos 9 Am,Obad 1 Obadiah Ob,Jonah 4 Jon,Mic 7 Micah,Nah 3 Nahum,Hab 3 Habakkuk,Zeph 3 Zephaniah,Hag 2 Haggai,Zech 14 Zechariah,Mal 4 Malachi,'
		+ 'Tob 14 Tobit,Jdt 16 Judith,Wis 19 Wisdom,Sir 51 Sirach Ecclesiasticus,Bar 6 Baruch,EpJer 1,1Macc 16 1Maccabees,2Macc 15 2Maccabees,3Macc 7 3Maccabees,'
		+ 'Matt 28 Matthew Mt,Mark 16 Mk,Luke 24 Lk,John 21 Jn,Acts 28 Ac,Rom 16 Romans,1Cor 16 1Corinthians,2Cor 13 2Corinthians,Gal 6 Galatians,Eph 6 Ephesians,Phil 4 Philippians,Col 4 Colossians,1Thess 5 1Thessalonians,2Thess 3 2Thessalonians,1Tim 6 1Timothy,2Tim 4 2Timothy,Titus 3 Tit,Phlm 1 Philemon,Heb 13 Hebrews,Jas 5 James,1Pet 5 1Peter,2Pet 3 2Peter,1John 5 1Joh,2John 1 2Joh,3John 1 3Joh,Jude 1,Rev 22 Revelation')
		.split(',').forEach(function(g) {
			var p = g.split(' ');
			var e = REF_BOOKS[p[0]] = { abbr: p[0], chapters: +p[1] };
			[p[0]].concat(p.slice(2)).forEach(function(a) { REF_ALIAS[a.replace(/\s/g, '').toLowerCase()] = e; });
		});
	REF_ALIAS['songofsongs'] = REF_BOOKS.Song;

	function scanReferences(text) {
		var re = /((?:[1-4]\s*)?[A-Z][A-Za-z]*)\.?\s+(\d{1,3})(?:\s*[.:]\s*(\d{1,3})(?:[a-z])?)?(?:\s*(?:-|–|—)\s*(?:(\d{1,3})\s*[.:]\s*)?(\d{1,3})(?:[a-z])?)?/g, out = [], m;
		while ((m = re.exec(String(text || '')))) {
			if (m.index > 0 && /[A-Za-z0-9]/.test(text.charAt(m.index - 1))) continue;
			var book = REF_ALIAS[m[1].replace(/\s/g, '').toLowerCase()];
			if (!book) continue;
			var chapter = +m[2], verse = m[3] ? +m[3] : 0, endChapter = chapter, endVerse = verse;
			if (m[5] != null) {
				if (m[4] != null) { endChapter = +m[4]; endVerse = +m[5]; }
				else if (m[3]) { endChapter = chapter; endVerse = +m[5]; }
				else { endChapter = +m[5]; endVerse = 0; }
			}
			var problem = '';
			if (chapter < 1 || chapter > book.chapters || endChapter > book.chapters) problem = 'chapter out of range (the book has ' + book.chapters + ')';
			else if (endChapter < chapter || (endChapter === chapter && endVerse && verse && endVerse < verse)) problem = 'end before start';
			var cRef = book.abbr + ' ' + chapter + (verse ? ':' + verse : '');
			if (m[5] != null) cRef += '-' + (!endVerse ? endChapter : (endChapter !== chapter ? endChapter + ':' + endVerse : endVerse));
			out.push({
				raw: m[0], index: m.index, book: book.abbr, chapter: chapter, verse: verse,
				endChapter: endChapter, endVerse: endVerse, cRef: cRef,
				resolved: !problem, problem: problem
			});
		}
		return out;
	}
	// every passage citation in plain text: [{ raw, book, chapter, verse,
	// endChapter, endVerse, cRef, resolved, problem }]; verse/endVerse 0
	// marks whole chapters, as in parseRef
	function findReferences(text) {
		return scanReferences(text).map(function(r) {
			var o = {};
			Object.keys(r).forEach(function(k) { if (k !== 'index') o[k] = r[k]; });
			return o;
		});
	}
	// the text of an XML string with tags dropped and <ref> contents left
	// out: the plain citations still waiting to be linked
	function refPlainOutsideRef(xml) {
		var depth = 0, out = [];
		String(xml || '').split(/(<[^>]+>)/g).forEach(function(seg) {
			if (/^<ref\b/.test(seg)) { if (!/\/>$/.test(seg)) depth++; return; }
			if (/^<\/ref\s*>/.test(seg)) { depth = Math.max(0, depth - 1); return; }
			if (/^</.test(seg)) return;
			if (!depth) out.push(seg);
		});
		return out.join(' ');
	}
	/*
		Wrap every unlinked passage citation in text nodes as
		<ref cRef="Isa 1:18">Isa 1:18</ref> (canonical abbreviation,
		chapter:verse; ranges as printed). Citations already inside a
		<ref>, and anything inside a tag, are left alone. Returns
		{ xml, linked }.
	*/
	function linkReferences(xml) {
		var linked = 0, depth = 0;
		var xml2 = String(xml || '').split(/(<[^>]+>)/g).map(function(seg) {
			if (/^<ref\b/.test(seg)) { if (!/\/>$/.test(seg)) depth++; return seg; }
			if (/^<\/ref\s*>/.test(seg)) { depth = Math.max(0, depth - 1); return seg; }
			if (/^</.test(seg) || depth || !seg) return seg;
			var refs = scanReferences(seg);
			if (!refs.length) return seg;
			var out = '', last = 0;
			refs.forEach(function(r) {
				out += seg.slice(last, r.index) + '<ref cRef="' + esc(r.cRef) + '">' + esc(r.raw) + '</ref>';
				last = r.index + r.raw.length;
				linked++;
			});
			return out + seg.slice(last);
		}).join('');
		return { xml: xml2, linked: linked };
	}

	// this phase's checks, run by checks() in phases.js: plain-text citations
	// want linking, and citations (linked or not) must resolve
	function refChecks(project, work, add, T, blocks) {
		var unlinked = findReferences(refPlainOutsideRef(work));
		if (unlinked.length) add('warn', 'unlinked_reference', unlinked.length + ' passage citation(s) typed as plain text, not <ref cRef>: '
			+ unlinked.slice(0, 8).map(function(r) { return r.raw; }).join('; ') + (unlinked.length > 8 ? ' …' : '')
			+ '. Link them as <ref cRef="' + unlinked[0].cRef + '">' + unlinked[0].raw + '</ref> (the Link passage references button does this).',
			unlinked.slice(0, 12).map(function(r) { return { label: r.raw, find: r.raw }; }));
		var bad = {}, badList = [];
		var noteBad = function(raw, problem) {
			var k = raw + '|' + problem;
			if (bad[k]) return;
			bad[k] = 1;
			badList.push({ raw: raw, problem: problem });
		};
		findReferences(String(work || '').replace(/<[^>]+>/g, ' ')).forEach(function(r) { if (!r.resolved) noteBad(r.raw, r.problem); });
		String(work || '').replace(/<ref\b[^>]*\bcRef="([^"]+)"/g, function(m, c) {
			var f = findReferences(c);
			if (!f.length) noteBad(c, 'unparseable cRef');
			else if (!f[0].resolved) noteBad(c, f[0].problem);
			return m;
		});
		if (badList.length) add('warn', 'unresolvable_reference', badList.length + ' reference(s) that cannot be resolved: '
			+ badList.slice(0, 8).map(function(r) { return r.raw + ' (' + r.problem + ')'; }).join('; ') + '.',
			badList.slice(0, 12).map(function(r) { return { label: r.raw, find: r.raw }; }));
	}
	X.checksFor = X.checksFor || {};
	X.checksFor.commentary = refChecks;
	X.checksFor.parallels = refChecks;

	/*
		Fetch one passage by reference from a DTS 1.0 server : collection → navigation (find the fragment whose
		reference is, or ranges over, the ref) → document passage as TEI
		text. Endpoint is the API base (…/api); opts.collection names a
		collection id, opts.fetch injects the fetch implementation
		(defaults to the global fetch — the CLI and tests supply their
		own, so this stays server-free and testable offline). References
		may be strings ("1.18") or arrays (["chapter", "verse"] forms in
		older drafts). Resolves to { text, resource, ref, fragment,
		collection }; throws when no resource's navigation holds the ref.
	*/
	async function dtsFetch(endpoint, ref, opts) {
		opts = opts || {};
		var fetchFn = opts.fetch || (typeof fetch !== 'undefined' ? fetch : null);
		if (!fetchFn) throw new Error('dtsFetch needs a fetch implementation (opts.fetch)');
		var base = String(endpoint || '').replace(/\/$/, '');
		if (!base) throw new Error('dtsFetch needs an endpoint URL');
		var escU = function(s) { return encodeURIComponent(String(s)); };
		var getJson = async function(u) {
			var r = await fetchFn(u);
			if (!r.ok) throw new Error(u + ': HTTP ' + r.status);
			return r.json();
		};
		var normRef = function(v) { return Array.isArray(v) ? v.join('.') : String(v); };
		var matches = function(frag) {
			if (Array.isArray(frag.reference)) return frag.reference.join('.') === String(ref);
			if (frag.reference != null) return String(frag.reference) === String(ref);
			if (frag.range) {
				var b = normRef(frag.range.begin), e = normRef(frag.range.end), r = String(ref);
				return b <= r && r <= e;
			}
			return false;
		};
		var collUrl = base + '/collection' + (opts.collection ? '?id=' + escU(opts.collection) : '');
		var coll = await getJson(collUrl);
		// an EntryPoint answers with links instead of members: follow its collections link
		if (!coll.member && coll.collections && typeof coll.collections === 'string') coll = await getJson(new URL(coll.collections, base + '/').href);
		var members = coll.member || coll.members || [];
		var resources = members.filter(function(m) { return m.type === 'Resource' || m['@type'] === 'Resource'; });
		if (!resources.length) resources = members;
		var lastErr = null;
		for (var i = 0; i < resources.length; i++) {
			var res = resources[i];
			if (!res.id) continue;
			try {
				var nav = await getJson(base + '/navigation?id=' + escU(res.id));
				var frag = (nav.member || nav.members || []).filter(matches)[0];
				if (!frag) continue;
				var docUrl = base + '/document?id=' + escU(res.id) + '&ref=' + escU(ref);
				var dr = await fetchFn(docUrl);
				if (!dr.ok) throw new Error(docUrl + ': HTTP ' + dr.status);
				return { text: await dr.text(), resource: res.id, ref: ref, fragment: frag.id || null, collection: coll.id || base };
			} catch (e) { lastErr = e; }
		}
		throw new Error('DTS: no fragment for reference ' + ref + ' on ' + base + (lastErr ? ' (' + lastErr.message + ')' : ''));
	}

X.parseTF = parseTF; X.dssPassage = dssPassage; X.parseRef = parseRef; X.dssWitness = dssWitness; X.dssScrolls = dssScrolls; X.tfExport = tfExport; X.readOtype = readOtype; X.findReferences = findReferences; X.refBookOrder = Object.keys(REF_BOOKS); X.linkReferences = linkReferences; X.dtsFetch = dtsFetch;
})(typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {}));
