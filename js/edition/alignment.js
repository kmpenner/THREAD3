/*
	edition/alignment.js - translation word alignment, coverage, Alpheios JSON,
	Ugarit XML, NAACL links, AER scoring, equivalences, pairs TSV and TMX.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = E.attr, xmlEsc = E.xmlEsc, findElement = E.findElement, plainText = E.plainText, oneForm = E.oneForm;
	var approvedWork = late('approvedWork');

	/*
		Word alignment of a translation to the text (after the Alpheios
		alignment editor). The text's words carry xml:id (<w xml:id>); each
		translation is a <div type="translation" xml:lang> whose
		<seg corresp="#w1 #w2"> are the words rendering those words. A file
		may hold several translations, e.g. the editor's and a published one.
	*/
	var RTL = ['hbo', 'heb', 'he', 'arc', 'syc', 'syr', 'ara', 'arb', 'ar', 'fas', 'per', 'fa', 'urd', 'ur', 'sam', 'smp', 'yid', 'yi', 'cop-arab', 'jpa', 'tmr'];
	// a language's writing direction, from its code (script subtags win: ar-Latn is ltr)
	function textDir(lang) {
		lang = String(lang || '').toLowerCase();
		if (/-(latn|grek|cyrl|copt)\b/.test(lang)) return 'ltr';
		// a project's language is often a name, not a code
		if (/\b(hebrew|aramaic|syriac|arabic|persian|urdu|yiddish|samaritan|mandaic)\b/.test(lang)) return 'rtl';
		if (/-(hebr|arab|syrc|samr|thaa|nkoo)\b/.test(lang)) return 'rtl';
		return RTL.indexOf(lang) >= 0 || RTL.indexOf(lang.split('-')[0]) >= 0 ? 'rtl' : 'ltr';
	}
	// the text's words, each in the edition's form: [{ id, word, n (the ab/l it is in) }]
	function sourceWords(xml) {
		var out = [], n = '', re = /<(ab|l|milestone)\b([^>]*)>|<w\b([^>]*)>([\s\S]*?)<\/w>/g, m;
		while ((m = re.exec(String(xml || '')))) {
			if (m[1]) { if (attr(m[2], 'n') && (m[1] !== 'milestone' || attr(m[2], 'unit') === 'verse')) n = attr(m[2], 'n'); continue; }
			out.push({ id: attr(m[3], 'xml:id'), word: plainText(oneForm(m[4]).replace(/<[^>]+>/g, '')), n: n, lemma: attr(m[3], 'lemma'), msd: attr(m[3], 'msd'), pos: attr(m[3], 'pos') });
		}
		return out;
	}
	function rootLang(x) { var m = String(x).match(/^<[^>]*?\bxml:lang=["']([^"']+)["']/); return m ? m[1] : ''; }
	// every translation in a WORK (or a whole file): [{ lang, xml }]
	function translations(xml) {
		var out = [], rest = String(xml || ''), d;
		while ((d = findElement(rest, 'div', function(a) { return attr(a, 'type') === 'translation'; }))) {
			out.push({ lang: rootLang(d), xml: d });
			rest = rest.slice(rest.indexOf(d) + d.length);
		}
		return out;
	}
	/*
		How far a translation covers the text: the text's words no seg points
		to (perhaps left untranslated) and, in the blocks that are aligned,
		translation words outside any seg (perhaps added).
	*/
	function alignment(sourceXml, transXml) {
		var src = sourceWords(sourceXml).filter(function(w) { return w.id; });
		var linked = {}, segs = 0, possible = 0, re = /<seg\b([^>]*)>/g, m;
		while ((m = re.exec(transXml))) {
			if (attr(m[1], 'cert') === 'low' && attr(m[1], 'corresp')) possible++;
			var ids = (attr(m[1], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); });
			if (ids.length) segs++;
			ids.forEach(function(id) { linked[id] = true; });
		}
		var punct = /^[\s\p{P}\p{S}]*$/u;
		var omitted = src.filter(function(w) { return !linked[w.id] && !punct.test(w.word); });
		var added = [], bre = /<(ab|l|p)\b([^>]*)>([\s\S]*?)<\/\1>/g;
		while ((m = bre.exec(transXml))) {
			if (!/<seg\b[^>]*corresp=/.test(m[3])) continue;
			var loose = plainText(m[3].replace(/<seg\b[^>]*>[\s\S]*?<\/seg>/g, ' ')).split(' ').filter(function(t) { return t && !punct.test(t); });
			if (loose.length) added.push({ n: attr(m[2], 'n'), words: loose });
		}
		return { words: src.length, segs: segs, linked: src.length - src.filter(function(w) { return !linked[w.id]; }).length, omitted: omitted, added: added, possible: possible };
	}
	/*
		An alignment as word links per block, the form of word-alignment gold
		standards (Och & Ney; Ugarit's Alignment-Gold-Standards): "i-jS" or
		"i-jP", i a word of the text and j of the translation, from 0 within
		the <ab n>; S a sure link, P a possible one (<seg cert="low">).
	*/
	function alignmentLinks(sourceXml, transXml) {
		var pos = {}, out = {};
		sourceWords(sourceXml).forEach(function(w) { if (!w.id) return; var b = out[w.n] = out[w.n] || { n: w.n, k: 0, links: [] }; pos[w.id] = b.k++; });
		var bre = /<(ab|l)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
		while ((m = bre.exec(transXml))) {
			var n = attr(m[2], 'n'), b = out[n];
			if (!b) continue;
			var j = 0, re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>|([^<]+)|<[^>]+>/g, t;
			while ((t = re.exec(m[3]))) {
				if (t[3] !== undefined) { j += plainText(t[3]).split(' ').filter(Boolean).length; continue; }
				if (t[1] === undefined) continue;
				var ids = (attr(t[1], 'corresp') || '').split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).filter(function(x) { return x in pos; });
				var kind = attr(t[1], 'cert') === 'low' ? 'P' : 'S';
				plainText(t[2]).split(' ').filter(Boolean).forEach(function() {
					ids.forEach(function(id) { b.links.push(pos[id] + '-' + j + kind); });
					j++;
				});
			}
		}
		return Object.keys(out).map(function(k) { return out[k]; }).filter(function(b) { return b.links.length; }).map(function(b) { return { n: b.n, links: b.links.join(' ') }; });
	}
	/*
		Entity projection: a translation <seg> whose corresp words all lie
		inside one tagged name of the text (persName, placeName, orgName) is
		wrapped in the same element with the same @ref/@key, so the
		translation's names link to the same authority records. Segs already
		inside a name are left alone. Returns { xml, projected }.
	*/
	function projectEntities(sourceXml, transXml) {
		var owner = {}, re = /<(persName|placeName|orgName)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
		while ((m = re.exec(String(sourceXml || '')))) {
			var keep = ['ref', 'key', 'type'].map(function(k) { var v = attr(m[2], k); return v ? ' ' + k + '="' + v + '"' : ''; }).join('');
			var ent = { tag: m[1], attrs: keep }, wr = /<w\b([^>]*)>/g, w;
			while ((w = wr.exec(m[3]))) { var id = attr(w[1], 'xml:id'); if (id) owner[id] = ent; }
		}
		var projected = 0, depth = 0;
		var xml = String(transXml || '').replace(/<\/?(?:persName|placeName|orgName)\b[^>]*>|<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, function(all, a) {
			if (a === undefined) { depth += all[1] === '/' ? -1 : 1; return all; }
			if (depth > 0) return all;
			var ids = (attr(a, 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); });
			if (!ids.length) return all;
			var e = owner[ids[0]];
			if (!e || !ids.every(function(id) { return owner[id] === e; })) return all;
			projected++;
			return '<' + e.tag + e.attrs + '>' + all + '</' + e.tag + '>';
		});
		return { xml: xml, projected: projected };
	}
	/*
		Questions for a decision model (OpenRouter /decisions): one "choice"
		per word link in a translation, sure / possible / none. The state is
		the text and the translation, unit by unit, sent once for all of them.
		Returns { state, questions, links: { qid: { seg, id } } }; seg counts
		the translation's <seg corresp> elements from 0.
	*/
	var LINK_CRITERIA = {
		sure: 'The translation words render this source word.',
		possible: 'They may render it, loosely or in part (an idiom, a paraphrase, an implied word).',
		none: 'They do not render this source word.'
	};
	function linkQuestions(sourceXml, transXml) {
		var by = {}, units = {}, order = [];
		sourceWords(sourceXml).forEach(function(w) {
			if (!w.id) return;
			by[w.id] = w;
			if (!(w.n in units)) { units[w.n] = { src: [], tr: '' }; order.push(w.n); }
			units[w.n].src.push(w.word);
		});
		var bre = /<(ab|l)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
		while ((m = bre.exec(transXml))) { var u = units[attr(m[2], 'n')]; if (u) u.tr = plainText(m[3]); }
		var questions = {}, links = {}, k = 0, re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g;
		while ((m = re.exec(transXml))) {
			var seg = k++, tr = plainText(m[2]);
			(attr(m[1], 'corresp') || '').split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).filter(function(id) { return by[id]; }).forEach(function(id) {
				var q = 'l' + seg + '_' + id.replace(/[^\w-]/g, '_');
				links[q] = { seg: seg, id: id };
				questions[q] = { type: 'choice', criteria: LINK_CRITERIA,
					instructions: 'In unit ' + (by[id].n || '?') + ', do the translation words "' + tr + '" render the source word "' + by[id].word + '"?' };
			});
		}
		var state = order.map(function(n) { return 'Unit ' + n + '\nText: ' + units[n].src.join(' ') + '\nTranslation: ' + units[n].tr; }).join('\n\n');
		return { state: state, questions: questions, links: links };
	}
	/*
		Apply a decision model's answers to the translation: a link judged
		"none" leaves the seg's corresp (an emptied seg is unwrapped), one
		judged "possible" gets cert="low", one judged "sure" loses it. Only
		answers whose chosen option has at least `min` probability count
		(default 0.7); the rest are reported as doubtful and left alone.
	*/
	function applyLinkDecisions(transXml, links, answers, min) {
		min = min == null ? 0.7 : min;
		var verdict = {}, doubtful = [], counts = { removed: 0, possible: 0, sure: 0, unchanged: 0, doubtful: 0 };
		Object.keys(links).forEach(function(q) {
			var a = answers && answers[q];
			if (!a || a.type !== 'choice') { counts.doubtful++; doubtful.push({ id: links[q].id, seg: links[q].seg, choice: null, p: 0 }); return; }
			var p = (a.probabilities && a.probabilities[a.choice]) != null ? a.probabilities[a.choice] : (a.confidence || 0);
			if (p < min) { counts.doubtful++; doubtful.push({ id: links[q].id, seg: links[q].seg, choice: a.choice, p: p }); return; }
			(verdict[links[q].seg] = verdict[links[q].seg] || {})[links[q].id] = a.choice;
		});
		var k = 0;
		var xml = String(transXml || '').replace(/<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, function(all, a, body) {
			var v = verdict[k++];
			if (!v) return all;
			var ids = (attr(a, 'corresp') || '').split(/\s+/).filter(Boolean);
			var keep = ids.filter(function(x) { var c = v[x.replace(/^#/, '')]; if (c === 'none') { counts.removed++; return false; } return true; });
			var kinds = keep.map(function(x) { return v[x.replace(/^#/, '')]; });
			if (!keep.length) return body;
			var low = attr(a, 'cert') === 'low', judged = kinds.filter(Boolean);
			var wantLow = judged.length ? judged.indexOf('sure') < 0 : low;
			if (judged.length) { if (wantLow && !low) counts.possible++; else if (!wantLow && low) counts.sure++; else counts.unchanged++; }
			var rest = a.replace(/\s+corresp=("[^"]*"|'[^']*')/, '').replace(/\s+cert=("[^"]*"|'[^']*')/, '');
			return '<seg corresp="' + keep.join(' ') + '"' + (wantLow ? ' cert="low"' : '') + rest + '>' + body + '</seg>';
		});
		return { xml: xml, counts: counts, doubtful: doubtful };
	}
	// the text the translation is aligned to: the annotated text, else the normalized
	function alignedSource(project) {
		return ['entities', 'annotate', 'normalize'].map(function(s) { return approvedWork(project, s); }).filter(function(w) { return w && /<w\b[^>]*xml:id=/.test(w); })[0] || '';
	}

	/*
		The Alpheios alignment editor's JSON (the alignment-editor-new
		format specification): one origin text, target texts
		keyed by id, and alignment groups of origin and target token ids.
		One segment per <ab n>/<l n>; the text's xml:ids are the origin idWords.
	*/
	function iso3(lang) {
		lang = String(lang || '').split('-')[0].toLowerCase();
		return { en: 'eng', fr: 'fra', de: 'deu', it: 'ita', es: 'spa', la: 'lat', el: 'ell', he: 'heb', ar: 'ara', ru: 'rus', ka: 'kat', nl: 'nld', pt: 'por', fa: 'fas', zh: 'zho', ja: 'jpn' }[lang] || lang;
	}
	function alpheiosText(id, type, lang, prefix, segs) {
		var dir = textDir(lang), tok = { tokenizer: 'simpleLocalTokenizer', segments: 'singleline' };
		var segments = segs.map(function(sg, i) {
			return { index: i + 1, textType: type, lang: iso3(lang), direction: dir, docSourceId: id,
				tokens: sg.map(function(t) { return { textType: type, idWord: t.id, word: t.word, segmentIndex: i + 1, docSourceId: id, sentenceIndex: 1 }; }) };
		});
		return {
			docSource: { textId: id, text: segs.map(function(sg) { return sg.map(function(t) { return t.word; }).join(' '); }).join('\n'), direction: dir, lang: iso3(lang), sourceType: 'text', tokenization: tok, metadata: { properties: [] } },
			alignedText: { textId: id, textType: type, direction: dir, lang: iso3(lang), sourceType: 'text', tokenPrefix: prefix, tokenization: tok, segments: segments }
		};
	}
	function alpheiosExport(project) {
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return null;
		var lang = rootLang(src.replace(/^\s+/, '')) || (project.item && project.item.lang) || '';
		var order = [], segOf = {}, by = {};
		sourceWords(src).filter(function(w) { return w.id; }).forEach(function(w) {
			if (!(w.n in by)) { by[w.n] = []; order.push(w.n); }
			by[w.n].push(w); segOf[w.id] = order.indexOf(w.n) + 1;
		});
		var title = (project.item && (project.item.title || project.item.witness)) || 'text';
		var out = alpheiosText('origin', 'origin', lang, '1', order.map(function(n) { return by[n]; }));
		out.docSource.metadata.properties.push({ property: 'title', value: title });
		var json = { origin: out, targets: {}, alignmentGroups: [] };
		tr.forEach(function(t, ti) {
			var tid = 'target' + (ti + 1), segs = order.map(function() { return []; }), k = 0;
			var re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m;
			while ((m = re.exec(t.xml))) {
				var ids = (attr(m[1], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }).filter(function(x) { return segOf[x]; });
				if (!ids.length) continue;
				var si = segOf[ids[0]], toks = plainText(m[2]).split(' ').filter(Boolean).map(function(w) { return { id: (ti + 2) + '-' + (si - 1) + '-' + (k++), word: w }; });
				segs[si - 1] = segs[si - 1].concat(toks);
				json.alignmentGroups.push({ actions: { segmentIndex: si, targetId: tid, origin: ids, target: toks.map(function(x) { return x.id; }) } });
			}
			json.targets[tid] = alpheiosText(tid, 'target', t.lang, String(ti + 2), segs);
		});
		// lemma and morphology of the text's words as Alpheios token annotations
		json.annotations = {};
		sourceWords(src).filter(function(w) { return w.id && (w.lemma || w.msd); }).forEach(function(w) {
			var tok = { textType: 'origin', idWord: w.id, segmentIndex: segOf[w.id], docSourceId: 'origin' }, k = 0;
			json.annotations[w.id] = [['LEMMAID', w.lemma], ['MORPHOLOGY', w.msd]].filter(function(x) { return x[1]; })
				.map(function(x) { return { id: w.id + '-ann-' + (++k), tokenData: tok, type: x[0], text: x[1], index: w.id + '-' + k }; });
		});
		return JSON.stringify(json, null, 2);
	}
	function translationPairsExport(project) {
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return null;
		var byId = {};
		sourceWords(src).filter(function(w) { return w.id; }).forEach(function(w) { byId[w.id] = w; });
		var clean = function(s) { return String(s || '').replace(/[\t\r\n]+/g, ' ').trim(); };
		var rows = ['unit\tsource\ttranslation\tlang\ttranslator'];
		tr.forEach(function(t) {
			var re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m;
			while ((m = re.exec(t.xml))) {
				var ids = (attr(m[1], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }).filter(function(x) { return byId[x]; });
				if (!ids.length) continue;
				var unit = byId[ids[0]].n || '';
				var srcText = ids.map(function(id) { return byId[id].word; }).join(' ');
				var trText = plainText(m[2]);
				rows.push([unit, srcText, trText, t.lang || '', t.resp || ''].map(clean).join('\t'));
			}
		});
		return rows.length > 1 ? rows.join('\n') : null;
	}
	/*
		The alignment as NAACL 2003 word-alignment lines, one per link and
		translation: "<block> <i> <j> <S|P>", i and j counted from 1 within the
		<ab n> (the format of the shared-task and Ugarit gold standards).
	*/
	/*
		The alignment in Clear's AlignmentHub format (the working proposal for
		Scripture Burrito alignments; Clear-Bible/Alignments): a source and a
		target token file (TSV) and an alignment JSON whose records link token
		identifiers. Identifiers are BBCCCVVVWWWP (book number in the
		Protestant canon, chapter, verse, word, part) when the book (opts.book,
		a USFM code) and the unit (ch:v) are known; otherwise unit.word.
		A possible link (<seg cert="low">) is a record with meta.cert "low".
		-> { alignment, source, target } (texts) or null
	*/
	var CANON = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');
	function alignmentHub(project, opts) {
		opts = opts || {};
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return null;
		var t = tr[0], bookNo = CANON.indexOf(String(opts.book || '').toUpperCase()) + 1;
		function pad(n, k) { n = String(n); while (n.length < k) n = '0' + n; return n; }
		function ident(unit, w) {
			var m = /(\d+)[.:_](\d+)[a-z]?$/.exec(String(unit || ''));
			return bookNo && m ? pad(bookNo, 2) + pad(m[1], 3) + pad(m[2], 3) + pad(w, 3) + '1' : String(unit || 'u').replace(/\s+/g, '_') + '.' + pad(w, 3);
		}
		var clean = function(x) { return String(x || '').replace(/[\t\r\n]+/g, ' ').trim(); };
		// source tokens: the text's words with ids, numbered within their unit (from 1)
		var srcRows = ['identifier\ttext\tlemma\tmorph'], idOf = {}, k = {}, nOf = {};
		sourceWords(src).forEach(function(w) {
			if (!w.id) return;
			k[w.n] = (k[w.n] || 0) + 1;
			idOf[w.id] = ident(w.n, k[w.n]); nOf[w.id] = w.n;
			srcRows.push([idOf[w.id], clean(w.word), clean(w.lemma), clean(w.msd)].join('\t'));
		});
		// target tokens, in the order alignmentLinks counts them, and each seg's tokens
		var tgtRows = ['identifier\ttext'], records = [], perUnit = {}, bre = /<(ab|l)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
		while ((m = bre.exec(t.xml))) {
			var n = attr(m[2], 'n'), j = 0, re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>|([^<]+)|<[^>]+>/g, x;
			while ((x = re.exec(m[3]))) {
				if (x[3] !== undefined) { plainText(x[3]).split(' ').filter(Boolean).forEach(function(tok) { j++; tgtRows.push(ident(n, j) + '\t' + clean(tok)); }); continue; }
				if (x[1] === undefined) continue;
				var toks = plainText(x[2]).split(' ').filter(Boolean).map(function(tok) { j++; tgtRows.push(ident(n, j) + '\t' + clean(tok)); return ident(n, j); });
				var ids = (attr(x[1], 'corresp') || '').split(/\s+/).map(function(y) { return y.replace(/^#/, ''); }).filter(function(y) { return idOf[y]; });
				if (!ids.length || !toks.length) continue;
				var rec = { source: ids.map(function(y) { return idOf[y]; }), target: toks, meta: { id: ident(n, 0).replace(/0001$|\.000$/, '') + '.' + (perUnit[n] = (perUnit[n] || 0) + 1), process: 'manual' } };
				if (attr(x[1], 'cert') === 'low') rec.meta.cert = 'low';
				records.push(rec);
			}
		}
		if (!records.length) return null;
		var docSrc = opts.sourceId || 'THREAD3-source', docTgt = opts.targetId || 'THREAD3-' + (t.lang || 'translation');
		var scheme = bookNo ? 'BCVWP' : 'THREAD3';
		var json = '{"documents": [{"docid": ' + JSON.stringify(docSrc) + ', "scheme": "' + scheme + '"}, {"docid": ' + JSON.stringify(docTgt) + ', "scheme": "' + scheme + '"}], '
			+ '"meta": {"conformsTo": "0.3", "creator": ' + JSON.stringify(opts.creator || 'THREAD3') + '}, "roles": ["source", "target"], "type": "translation", "records": [\n'
			+ records.map(function(r) { return JSON.stringify(r); }).join(',\n') + '\n]}\n';
		return { alignment: json, source: srcRows.join('\n') + '\n', target: tgtRows.join('\n') + '\n' };
	}
	function naaclExport(project) {
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return null;
		var rows = [];
		tr.forEach(function(t, ti) {
			alignmentLinks(src, t.xml).forEach(function(b) {
				b.links.split(' ').forEach(function(l) {
					var m = l.match(/^(\d+)-(\d+)([SP])$/);
					rows.push([(tr.length > 1 ? (t.lang || 't' + (ti + 1)) + ':' : '') + b.n, +m[1] + 1, +m[2] + 1, m[3]].join(' '));
				});
			});
		});
		return rows.length ? rows.join('\n') + '\n' : null;
	}
	/*
		Score links against a gold standard (Och & Ney 2003). Both are lists
		of "i-j" with an optional S/P (gold) suffix; returns precision, recall
		and alignment error rate.
	*/
	function alignmentScore(gold, test) {
		var split = function(x) { return (Array.isArray(x) ? x : String(x || '').split(/\s+/)).filter(Boolean); };
		var S = {}, P = {}, A = {};
		split(gold).forEach(function(l) { var k = l.replace(/[SP]$/, ''); P[k] = true; if (!/P$/.test(l)) S[k] = true; });
		split(test).forEach(function(l) { A[l.replace(/[SP]$/, '')] = true; });
		var n = function(o) { return Object.keys(o).length; }, both = function(a, b) { return Object.keys(a).filter(function(k) { return b[k]; }).length; };
		var a = n(A), s = n(S), ap = both(A, P), as = both(A, S);
		return { links: a, precision: a ? ap / a : 0, recall: s ? as / s : 0, aer: a + s ? 1 - (ap + as) / (a + s) : 0 };
	}
	/*
		Every rendering of each word across the translations (the Alpheios
		editor's equivalence view): [{ id, word, lemma, n, renderings: [{ lang, text }] }].
	*/
	function equivalences(project) {
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return [];
		var by = {}, out = [];
		sourceWords(src).filter(function(w) { return w.id; }).forEach(function(w) { by[w.id] = { id: w.id, word: w.word, lemma: w.lemma, n: w.n, renderings: [] }; out.push(by[w.id]); });
		tr.forEach(function(t) {
			var re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m;
			while ((m = re.exec(t.xml))) (attr(m[1], 'corresp') || '').split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).forEach(function(id) {
				if (by[id]) by[id].renderings.push({ lang: t.lang, text: plainText(m[2]), possible: attr(m[1], 'cert') === 'low' });
			});
		});
		return out;
	}
	// aligned segments as a TMX 1.4 translation memory, one <tu> per <seg>
	function tmxExport(project) {
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return null;
		var by = {};
		sourceWords(src).filter(function(w) { return w.id; }).forEach(function(w) { by[w.id] = w; });
		var slang = rootLang(src.replace(/^\s+/, '')) || (project.item && project.item.lang) || 'und', tus = [];
		tr.forEach(function(t) {
			var re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m;
			while ((m = re.exec(t.xml))) {
				var ids = (attr(m[1], 'corresp') || '').split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).filter(function(x) { return by[x]; });
				if (!ids.length) continue;
				tus.push('<tu' + (by[ids[0]].n ? ' tuid="' + xmlEsc(by[ids[0]].n + '.' + (tus.length + 1)) + '"' : '') + '>'
					+ '<tuv xml:lang="' + xmlEsc(slang) + '"><seg>' + xmlEsc(ids.map(function(id) { return by[id].word; }).join(' ')) + '</seg></tuv>'
					+ '<tuv xml:lang="' + xmlEsc(t.lang || 'und') + '"><seg>' + xmlEsc(plainText(m[2])) + '</seg></tuv></tu>');
			}
		});
		if (!tus.length) return null;
		return '<?xml version="1.0" encoding="UTF-8"?>\n<tmx version="1.4"><header creationtool="THREAD3" creationtoolversion="1" segtype="phrase" o-tmf="TEI" adminlang="en" srclang="' + xmlEsc(slang) + '" datatype="plaintext"/>\n<body>\n' + tus.join('\n') + '\n</body></tmx>\n';
	}
	function isAlpheios(text) {
		if (!/^\s*\{/.test(text)) return null;
		try { var j = JSON.parse(text); return j && j.origin && j.targets && Array.isArray(j.alignmentGroups) ? j : null; } catch (e) { return null; }
	}
	// an Alpheios file as phases: the origin as the normalized text, each target as a translation
	function readAlpheios(j) {
		var tid = function(id) { return 'a' + String(id).replace(/[^\w.-]/g, '-'); };
		var o = j.origin.alignedText || {}, lang = (j.origin.docSource || {}).lang || o.lang || '';
		// token annotations: lemma and morphology on the word, comments as notes on it
		var ann = function(id, type) {
			return ((j.annotations || {})[id] || []).filter(function(a) { var t = String(a.type || '').toUpperCase().replace(/-/g, ''); return t === type || (type === 'LEMMAID' && t === 'LEMMA'); }).map(function(a) { return a.text; }).filter(Boolean);
		};
		var wAttrs = function(id) { var l = ann(id, 'LEMMAID'), mo = ann(id, 'MORPHOLOGY'); return (l.length ? ' lemma="' + xmlEsc(l.join(' ')).replace(/"/g, '&quot;') + '"' : '') + (mo.length ? ' msd="' + xmlEsc(mo.join(' ')).replace(/"/g, '&quot;') + '"' : ''); };
		var notes = function(toks) { return toks.map(function(t) { return ann(t.idWord, 'COMMENT').map(function(c) { return '<note type="comment" target="#' + tid(t.idWord) + '">' + xmlEsc(c) + '</note>'; }).join(''); }).join(''); };
		var norm = '<div type="edition" subtype="normalized" xml:lang="' + xmlEsc(lang) + '">\n' + (o.segments || []).map(function(sg) {
			return '<ab n="' + sg.index + '">' + (sg.tokens || []).map(function(t) { return '<w xml:id="' + tid(t.idWord) + '"' + wAttrs(t.idWord) + '>' + xmlEsc(t.word) + '</w>'; }).join(' ') + notes(sg.tokens || []) + '</ab>';
		}).join('\n') + '\n</div>';
		var trs = Object.keys(j.targets).map(function(k) {
			var t = j.targets[k], at = t.alignedText || {}, tl = (t.docSource || {}).lang || at.lang || '';
			var groupOf = {};
			j.alignmentGroups.forEach(function(g) {
				var a = g.actions || g;
				if (a.targetId !== k) return;
				(a.target || []).forEach(function(id) { groupOf[id] = a; });
			});
			return '<div type="translation" xml:lang="' + xmlEsc(tl) + '" source="#alpheios-' + xmlEsc(k) + '">\n' + (at.segments || []).map(function(sg) {
				var parts = [], last = null;
				(sg.tokens || []).forEach(function(t) {
					var g = groupOf[t.idWord];
					if (g && g === last) { parts[parts.length - 1].words.push(t.word); return; }
					parts.push({ g: g, words: [t.word] }); last = g;
				});
				return '<ab n="' + sg.index + '">' + parts.map(function(p) {
					var w = xmlEsc(p.words.join(' '));
					return p.g ? '<seg corresp="' + (p.g.origin || []).map(function(id) { return '#' + tid(id); }).join(' ') + '">' + w + '</seg>' : w;
				}).join(' ') + notes(sg.tokens || []) + '</ab>';
			}).join('\n') + '\n</div>';
		});
		var out = { normalize: norm };
		if (trs.length) out.translate = trs.join('\n');
		return out;
	}

	/*
		Ugarit's XML (ugarit.ialigner.com; e.g. digitalRosettaStoneProject/
		Ugarit-XML-Files): <document><title/><translator/><aligned-text>
		with up to three <language lnum xml:lang>, and <sentence n> of
		<wds lnum> whose <w n="L-k"><text/><refs nrefs=" | 2-5 2-6"/></w>
		name the words they align to. The text most aligned to is the
		original; the others become translations aligned to it.
	*/
	function isUgarit(xml) { return /<document\b[\s\S]*<aligned-text\b/.test(xml) && /<wds\b/.test(xml); }
	function readUgarit(xml) {
		var tag = function(t) { var e = findElement(xml, t); return e ? plainText(E.inner(e)) : ''; };
		var langs = {}, order = [], m, re = /<language\b([^>]*)>/g;
		while ((m = re.exec(xml))) { langs[attr(m[1], 'lnum')] = String(attr(m[1], 'xml:lang') || '').toLowerCase(); order.push(attr(m[1], 'lnum')); }
		var sents = [], sre = /<sentence\b([^>]*)>([\s\S]*?)<\/sentence>/g, s;
		while ((s = sre.exec(xml))) {
			var by = {}, wre = /<wds\b([^>]*)>([\s\S]*?)<\/wds>/g, d;
			while ((d = wre.exec(s[2]))) {
				var ws = [], tre = /<w\b([^>]*)>([\s\S]*?)<\/w>/g, w;
				while ((w = tre.exec(d[2]))) {
					var r = /<refs\b([^>]*)>/.exec(w[2]);
					ws.push({ n: attr(w[1], 'n'), word: plainText((/<text>([\s\S]*?)<\/text>/.exec(w[2]) || [])[1]),
						refs: (r ? attr(r[1], 'nrefs') : '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean) });
				}
				by[attr(d[1], 'lnum')] = ws;
			}
			sents.push({ n: attr(s[1], 'n'), by: by });
		}
		if (!order.length) throw new Error('No <language> in this Ugarit file.');
		// the original: the text whose words the others point to most
		var pre = function(l) { return l.replace(/^L/, '') + '-'; }, hits = {};
		order.forEach(function(l) { hits[l] = 0; });
		sents.forEach(function(st) { order.forEach(function(l) { (st.by[l] || []).forEach(function(w) { w.refs.forEach(function(rf) { order.forEach(function(o) { if (o !== l && rf.indexOf(pre(o)) === 0) hits[o]++; }); }); }); }); });
		var orig = order.slice().sort(function(a, b) { return hits[b] - hits[a]; })[0];
		var id = function(n) { return 'u' + String(n).replace(/[^\w.-]/g, '-'); };
		var title = tag('title'), who = tag('translator');
		var out = { normalize: '<div type="edition" subtype="normalized" xml:lang="' + xmlEsc(langs[orig]) + '">\n' + sents.map(function(st) {
			return '<ab n="' + xmlEsc(st.n) + '">' + (st.by[orig] || []).map(function(w) { return '<w xml:id="' + id(w.n) + '">' + xmlEsc(w.word) + '</w>'; }).join(' ') + '</ab>';
		}).join('\n') + '\n</div>' };
		var trs = order.filter(function(l) { return l !== orig; }).map(function(l) {
			return '<div type="translation" xml:lang="' + xmlEsc(langs[l]) + '"' + (who ? ' resp="' + xmlEsc(who).replace(/"/g, '&quot;') + '"' : '') + ' source="#ugarit' + (title ? '-' + xmlEsc(title.replace(/[^\w.-]+/g, '-')) : '') + '">\n' + sents.map(function(st) {
				var parts = [];
				(st.by[l] || []).forEach(function(w) {
					var to = w.refs.filter(function(rf) { return rf.indexOf(pre(orig)) === 0; }).map(function(rf) { return '#' + id(rf); }).join(' ');
					var last = parts[parts.length - 1];
					if (to && last && last.to === to) last.words.push(w.word); else parts.push({ to: to, words: [w.word] });
				});
				return '<ab n="' + xmlEsc(st.n) + '">' + parts.map(function(p) { var t = xmlEsc(p.words.join(' ')); return p.to ? '<seg corresp="' + p.to + '">' + t + '</seg>' : t; }).join(' ') + '</ab>';
			}).join('\n') + '\n</div>';
		});
		if (trs.length) out.translate = trs.join('\n');
		return out;
	}

	/* ===== Phase 1 (hexapla-inspired): bilingual lexicon, alignment insights, review queue, alignment matrix ===== */
	// The approved alignment as the source words plus every translation seg:
	// [{ unit, ids, words, text, toks, cert, lang }]. A seg's @corresp names
	// the source words it renders (the THREAD3 convention; see alignmentLinks),
	// so a seg is a phrase link: a word-level pairing is only claimed where the
	// seg's source and target token counts agree, and a phrase seg contributes
	// its whole text as each of its source words' rendering.
	function alignedSegs(project) {
		var src = alignedSource(project), tr = translations(approvedWork(project, 'translate') || '');
		if (!src || !tr.length) return null;
		var words = sourceWords(src).filter(function(w) { return w.id; }), byId = {};
		words.forEach(function(w) { byId[w.id] = w; });
		var segs = [];
		tr.forEach(function(t) {
			var re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m;
			while ((m = re.exec(t.xml))) {
				var ids = (attr(m[1], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }).filter(function(id) { return byId[id]; });
				var text = plainText(m[2]);
				segs.push({ unit: ids.length ? byId[ids[0]].n : '', ids: ids, words: ids.map(function(id) { return byId[id]; }), text: text, toks: text.split(' ').filter(Boolean), cert: attr(m[1], 'cert') || '', lang: t.lang || '' });
			}
		});
		return { words: words, byId: byId, segs: segs, translations: tr, srcXml: src };
	}
	// lemma/POS frequency table of the aligned words, with their renderings:
	// { entries: [{ lemma, pos, count, targets: [{ form, count, units }] }], totalAligned }
	function bilingualLexicon(project) {
		var a = alignedSegs(project);
		if (!a) return { entries: [], totalAligned: 0 };
		var map = {};
		a.segs.forEach(function(sg) {
			var pairs = [];
			if (sg.ids.length && sg.ids.length === sg.toks.length) sg.words.forEach(function(w, i) { pairs.push([w, sg.toks[i]]); });
			else sg.words.forEach(function(w) { pairs.push([w, sg.text]); });
			pairs.forEach(function(pr) {
				var w = pr[0], form = pr[1];
				if (!form) return;
				var tag = w.pos || w.msd || '', key = (w.lemma || w.word) + '|' + tag;
				var e = map[key] = map[key] || { lemma: w.lemma || w.word, pos: tag, count: 0, targets: {} };
				e.count++;
				var t = e.targets[form] = e.targets[form] || { form: form, count: 0, units: [] };
				t.count++;
				if (w.n && t.units.indexOf(w.n) < 0) t.units.push(w.n);
			});
		});
		var entries = Object.keys(map).map(function(k) {
			var e = map[k];
			e.targets = Object.keys(e.targets).map(function(f) { return e.targets[f]; }).sort(function(x, y) { return y.count - x.count || x.form.localeCompare(y.form); });
			return e;
		}).sort(function(x, y) { return y.count - x.count || x.lemma.localeCompare(y.lemma); });
		return { entries: entries, totalAligned: entries.reduce(function(n, e) { return n + e.count; }, 0) };
	}
	// POS correspondence (per source word @pos, else its @msd tag), how the
	// translation's token counts fan out (1:1, 1:N, N:1, N:M, 1:0 for words no
	// seg renders), and the unaligned source/target word lists.
	function alignmentInsights(project) {
		var a = alignedSegs(project);
		if (!a) return { posMatrix: {}, unalignedSource: [], unalignedTarget: [] };
		var posMatrix = {};
		var bump = function(tag, kind) {
			var r = posMatrix[tag] = posMatrix[tag] || { '1:1': 0, '1:N': 0, 'N:1': 0, 'N:M': 0, '1:0': 0 };
			r[kind]++;
		};
		var tagOf = function(w) { return w.pos || w.msd || '(no tag)'; };
		var linked = {};
		a.segs.forEach(function(sg) {
			sg.ids.forEach(function(id) { linked[id] = true; });
			if (!sg.ids.length) return;
			var kind = sg.ids.length === 1 && sg.toks.length === 1 ? '1:1' : sg.ids.length === 1 ? '1:N' : sg.toks.length === 1 ? 'N:1' : 'N:M';
			sg.words.forEach(function(w) { bump(tagOf(w), kind); });
		});
		var punct = /^[\s\p{P}\p{S}]*$/u;
		var unalignedSource = a.words.filter(function(w) { return !linked[w.id] && !punct.test(w.word); }).map(function(w) {
			bump(tagOf(w), '1:0');
			return { unit: w.n, id: w.id, form: w.word, lemma: w.lemma, pos: w.pos || w.msd || '' };
		});
		var unalignedTarget = [], bre = /<(ab|l|p)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
		a.translations.forEach(function(t) {
			while ((m = bre.exec(t.xml))) {
				if (!/<seg\b[^>]*corresp=/.test(m[3])) continue;
				plainText(m[3].replace(/<seg\b[^>]*>[\s\S]*?<\/seg>/g, ' ')).split(' ').filter(function(x) { return x && !punct.test(x); }).forEach(function(w) { unalignedTarget.push({ unit: attr(m[2], 'n'), form: w }); });
			}
		});
		return { posMatrix: posMatrix, unalignedSource: unalignedSource, unalignedTarget: unalignedTarget };
	}
	// Per-unit alignment matrices, one per translation and unit:
	// [{ unit, lang, source: [form], target: [form], links: [[sourceIx, targetIx]] }]
	// (cartesian within a seg, as in alignmentLinks; loose target words stand
	// as linkless columns).
	function alignmentMatrix(project) {
		var a = alignedSegs(project);
		if (!a) return [];
		var byUnit = {}, order = [], srcIx = {};
		a.words.forEach(function(w) {
			if (!(w.n in byUnit)) { byUnit[w.n] = []; order.push(w.n); }
			srcIx[w.id] = byUnit[w.n].length;
			byUnit[w.n].push(w);
		});
		var out = [];
		a.translations.forEach(function(t) {
			var bre = /<(ab|l)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
			while ((m = bre.exec(t.xml))) {
				var n = attr(m[2], 'n');
				if (!(n in byUnit)) continue;
				var tgt = [], links = [], re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>|([^<]+)|<[^>]+>/g, x;
				while ((x = re.exec(m[3]))) {
					if (x[3] !== undefined) { plainText(x[3]).split(' ').filter(Boolean).forEach(function(tok) { tgt.push(tok); }); continue; }
					if (x[1] === undefined) continue;
					var ids = (attr(x[1], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(y) { return y.replace(/^#/, ''); }).filter(function(id) { return id in srcIx && a.byId[id] && a.byId[id].n === n; });
					plainText(x[2]).split(' ').filter(Boolean).forEach(function(tok) {
						var j = tgt.length;
						tgt.push(tok);
						ids.forEach(function(id) { links.push([srcIx[id], j]); });
					});
				}
				if (tgt.length) out.push({ unit: n, lang: t.lang || '', source: byUnit[n].map(function(w) { return w.word; }), target: tgt, links: links });
			}
		});
		return out;
	}
	// The word alignment as mcaligner-style TSV pairs: one row per
	// source-word/target-token link (cartesian within a seg, as in
	// alignmentLinks), target tokens numbered t0, t1 … in reading order.
	// Columns: source_id, source form, target_id, target form, cert
	// (sure, or possible where the seg is cert="low").
	function exportAlignmentsTSV(project) {
		var a = alignedSegs(project);
		if (!a) return '';
		var lines = ['source_id\tsource\ttarget_id\ttarget\tcert'], k = 0;
		a.segs.forEach(function(sg) {
			var cert = sg.cert === 'low' ? 'possible' : 'sure';
			sg.toks.forEach(function(tok) {
				var tid = 't' + (k++);
				sg.words.forEach(function(w) { lines.push([w.id, w.word, tid, tok, cert].join('\t')); });
			});
		});
		return lines.join('\n') + '\n';
	}
	// mcaligner-style alignment pairs back in: TSV with the header above
	// (columns found by name, so extra columns are tolerated), or JSON —
	// an array of pair objects, or { pairs: [...] } / { alignments: [...] },
	// with source_id/sourceId, target_id/targetId, source/source_form,
	// target/target_form, cert fields. Returns [{ sourceId, targetId,
	// source, target, cert }], cert defaulting to "sure".
	function readAlignmentsTSV(text) {
		var t = String(text || '').trim();
		if (!t) return [];
		if (t.charAt(0) === '[' || t.charAt(0) === '{') {
			var j = null;
			try { j = JSON.parse(t); } catch (e) { return []; }
			var arr = Array.isArray(j) ? j : (j.pairs || j.alignments || []);
			return (arr || []).map(function(p) {
				return {
					sourceId: p.source_id || p.sourceId || '', targetId: p.target_id || p.targetId || '',
					source: p.source_form || p.source || '', target: p.target_form || p.target || '',
					cert: p.cert || 'sure'
				};
			}).filter(function(p) { return p.sourceId; });
		}
		var lines = t.split(/\r?\n/).filter(function(l) { return l.trim(); }), cols = null, out = [];
		lines.forEach(function(line, li) {
			var f = line.split('\t');
			if (li === 0 && f.indexOf('source_id') >= 0) { cols = f; return; }
			var get = function(name, pos) { var i = cols ? cols.indexOf(name) : pos; return i >= 0 && f[i] !== undefined ? f[i] : ''; };
			var p = {
				sourceId: get('source_id', 0), source: get('source', 1) || get('source_form', 1),
				targetId: get('target_id', 2), target: get('target', 3) || get('target_form', 3),
				cert: get('cert', 4) || 'sure'
			};
			if (p.sourceId) out.push(p);
		});
		return out;
	}
	// How much of the text the approved translation aligns, word by word:
	// the share of source words some seg renders and of target words
	// inside a rendering seg, the link count, and how the links split
	// between one-to-one segs and many-to-many ones.
	function alignmentCoverage(project) {
		var base = { sourceTotal: 0, sourceAligned: 0, sourcePct: 0, targetTotal: 0, targetAligned: 0, targetPct: 0, pairs: 0, oneToOne: 0, manyToMany: 0 };
		var a = alignedSegs(project);
		if (!a) return base;
		var linked = {}, targetAligned = 0, pairs = 0, oneToOne = 0, manyToMany = 0;
		a.segs.forEach(function(sg) {
			sg.ids.forEach(function(id) { linked[id] = 1; });
			if (!sg.ids.length) return;
			targetAligned += sg.toks.length;
			var n = sg.ids.length * sg.toks.length;
			pairs += n;
			if (sg.ids.length === 1 && sg.toks.length === 1) oneToOne += n;
			else manyToMany += n;
		});
		var pct = function(n, d) { return d ? Math.round(1000 * n / d) / 10 : 0; };
		var base2 = {
			sourceTotal: a.words.length,
			sourceAligned: a.words.filter(function(w) { return linked[w.id]; }).length,
			targetTotal: 0, targetAligned: targetAligned, pairs: pairs, oneToOne: oneToOne, manyToMany: manyToMany
		};
		base2.targetTotal = a.translations.reduce(function(n, t) { return n + plainText(t.xml).split(' ').filter(Boolean).length; }, 0);
		base2.sourcePct = pct(base2.sourceAligned, base2.sourceTotal);
		base2.targetPct = pct(base2.targetAligned, base2.targetTotal);
		return base2;
	}

	// Low-confidence items across the approved stages, for editor triage:
	// unclear readings and cert="low" anywhere; in annotate (whose spec is
	// lemma + msd on every word) also words missing either; in translate,
	// segs with cert="low" or no alignment link. Sorted by confidence, then
	// stage order. [{ stage, unit, id, kind, cert, text, reason }]
	function reviewQueue(project) {
		var out = [], stages = ['transcribe', 'reread', 'normalize', 'annotate', 'translate'];
		var scan = function(s, w) {
			var unit = '', re = /<(ab|l|pb|lb)\b([^>]*)>|<(w|unclear)\b([^>]*)>([\s\S]*?)<\/\3>/g, m;
			while ((m = re.exec(w))) {
				if (m[1]) { unit = attr(m[2], 'n') || unit; continue; }
				var tag = m[3], at = m[4], txt = plainText(m[5]), cert = attr(at, 'cert') || '';
				if (tag === 'unclear') {
					out.push({ stage: s, unit: unit, id: attr(at, 'xml:id') || '', kind: 'reading', cert: cert || 'low', text: txt.slice(0, 80), reason: 'unclear reading' });
				} else if (s === 'annotate' && (!attr(at, 'lemma') || (!attr(at, 'msd') && !attr(at, 'pos')) || cert === 'low')) {
					var why = [];
					if (!attr(at, 'lemma')) why.push('no lemma');
					if (!attr(at, 'msd') && !attr(at, 'pos')) why.push('no msd/pos');
					if (cert === 'low') why.push('low confidence');
					out.push({ stage: s, unit: unit, id: attr(at, 'xml:id') || '', kind: 'parse', cert: cert || 'low', text: txt.slice(0, 80), reason: why.join('; ') });
				} else if (cert === 'low') {
					out.push({ stage: s, unit: unit, id: attr(at, 'xml:id') || '', kind: 'reading', cert: cert, text: txt.slice(0, 80), reason: 'low confidence' });
				}
			}
		};
		stages.forEach(function(s) {
			var w = approvedWork(project, s);
			if (!w) return;
			if (s === 'translate') {
				translations(w).forEach(function(t) {
					var unit = '', re = /<(ab|l)\b([^>]*)>|<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m;
					while ((m = re.exec(t.xml))) {
						if (m[1]) { unit = attr(m[2], 'n') || unit; continue; }
						var cert = attr(m[3], 'cert') || '', ids = (attr(m[3], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); });
						if (cert === 'low' || !ids.length) out.push({ stage: s, unit: unit, id: ids.join(' '), kind: 'alignment', cert: cert || 'low', text: plainText(m[4]).slice(0, 80), reason: cert === 'low' ? 'low confidence seg' : 'no alignment link' });
					}
				});
				return;
			}
			scan(s, w);
		});
		var sev = { low: 0, medium: 1, high: 2 };
		return out.sort(function(a, b) {
			var ca = sev[a.cert] === undefined ? 0 : sev[a.cert], cb = sev[b.cert] === undefined ? 0 : sev[b.cert];
			if (ca !== cb) return ca - cb;
			var sa = stages.indexOf(a.stage), sb = stages.indexOf(b.stage);
			if (sa !== sb) return sa - sb;
			return String(a.unit).localeCompare(String(b.unit)) || String(a.text).localeCompare(String(b.text));
		});
	}

E.textDir = textDir; E.sourceWords = sourceWords; E.translations = translations; E.alignment = alignment; E.alignmentLinks = alignmentLinks; E.alignmentHub = alignmentHub; E.alignedSource = alignedSource; E.alpheiosExport = alpheiosExport; E.translationPairsExport = translationPairsExport; E.naaclExport = naaclExport; E.alignmentScore = alignmentScore; E.linkQuestions = linkQuestions; E.applyLinkDecisions = applyLinkDecisions; E.equivalences = equivalences; E.tmxExport = tmxExport; E.isAlpheios = isAlpheios; E.readAlpheios = readAlpheios; E.isUgarit = isUgarit; E.projectEntities = projectEntities; E.readUgarit = readUgarit; E.bilingualLexicon = bilingualLexicon; E.alignmentInsights = alignmentInsights; E.reviewQueue = reviewQueue; E.alignmentMatrix = alignmentMatrix; E.exportAlignmentsTSV = exportAlignmentsTSV; E.readAlignmentsTSV = readAlignmentsTSV; E.alignmentCoverage = alignmentCoverage;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
