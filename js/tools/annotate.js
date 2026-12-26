/*
	tools/annotate.js - Annotate: the learnt lexicon, checks, agreement scores, CoNLL-U and AGLDT export.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var attr = late('attr'), entities = late('entities'), fold = late('fold'), oneForm = late('oneForm'), strip = late('strip'), stripNotes = late('stripNotes'), units = late('units');

	function tokens(work) {
		var out = [];
		stripNotes(work).replace(/<w\b([^>]*)>([\s\S]*?)<\/w>/g, function(m, a, inner) {
			out.push({ form: strip(oneForm(inner)), lemma: attr(a, 'lemma'), pos: attr(a, 'pos'), msd: attr(a, 'msd'), lang: attr(a, 'xml:lang') });
			return m;
		});
		return out;
	}

	function lexiconFrom(works) {
		var lex = {};
		(works || []).forEach(function(w) {
			tokens(w).forEach(function(t) {
				if (!t.lemma) return;
				var e = lex[fold(t.form)] = lex[fold(t.form)] || {};
				e[t.lemma + '|' + (t.pos || '')] = (e[t.lemma + '|' + (t.pos || '')] || 0) + 1;
			});
		});
		return lex;
	}

	function checkAnnotation(work, lexicon) {
		var toks = tokens(work), missing = [], forms = {}, disagree = [];
		toks.forEach(function(t) {
			if (!t.lemma || !(t.pos || t.msd)) missing.push(t.form);
			var fk = t.form + (t.lang ? '@' + t.lang : '');
			if (t.lemma) (forms[fk] = forms[fk] || {})[t.lemma] = t.form;
			var known = lexicon && lexicon[fold(t.form)];
			if (known && t.lemma && !Object.keys(known).some(function(k) { return k.split('|')[0] === t.lemma; }))
				disagree.push({ form: t.form, lemma: t.lemma, known: Object.keys(known).map(function(k) { return k.split('|')[0]; }) });
		});
		var inconsistent = Object.keys(forms).filter(function(f) { return Object.keys(forms[f]).length > 1; })
			.map(function(f) { return { form: forms[f][Object.keys(forms[f])[0]], lemmas: Object.keys(forms[f]) }; });
		var seen = {};
		disagree = disagree.filter(function(d) { var k = d.form + d.lemma; if (seen[k]) return false; seen[k] = 1; return true; });
		return { count: toks.length, missing: missing, inconsistent: inconsistent, disagree: disagree };
	}

	// agreement of a draft's annotation with the curated one, token by token
	function scoreAnnotation(draft, curated) {
		var a = tokens(draft), b = tokens(curated);
		if (!a.length || !b.length) return null;
		var n = Math.min(a.length, b.length), lem = 0, pos = 0, msd = 0, same = 0;
		for (var i = 0; i < n; ++i) {
			if (fold(a[i].form) !== fold(b[i].form)) continue;
			same++;
			if (a[i].lemma === b[i].lemma) lem++;
			if (a[i].pos === b[i].pos) pos++;
			if ((a[i].msd || '') === (b[i].msd || '')) msd++;
		}
		return { tokens: b.length, aligned: same, lemma: same ? lem / same : null, pos: same ? pos / same : null, msd: same ? msd / same : null };
	}

	var UPOS = { noun: 'NOUN', verb: 'VERB', adj: 'ADJ', det: 'DET', pron: 'PRON', prep: 'ADP', conj: 'CCONJ', sconj: 'SCONJ',
		part: 'PART', adv: 'ADV', intj: 'INTJ', num: 'NUM', propn: 'PROPN', punct: 'PUNCT', aux: 'AUX' };

	function conllu(work) {
		var out = [], u = units(work);
		var groups = u.order.length ? u.order.map(function(k) { return { id: k, xml: u.text[k] }; }) : [{ id: '1', xml: work }];
		groups.forEach(function(g) {
			var t = tokens(g.xml);
			if (!t.length) return;
			out.push('# sent_id = ' + g.id, '# text = ' + t.map(function(x) { return x.form; }).join(' '));
			t.forEach(function(x, i) {
				var p = String(x.pos || '').toLowerCase();
				out.push([i + 1, x.form, x.lemma || '_', UPOS[p] || (p ? p.toUpperCase() : '_'), x.pos || '_', x.msd && x.msd !== '' ? x.msd : '_', '_', '_', '_', '_'].join('\t'));
			});
			out.push('');
		});
		return out.join('\n');
	}

	/*
		A deterministic first pass over the normalised text, seeded from a
		lexicon built out of earlier approved editions (lexiconFrom's shape:
		{ folded form: { "lemma|pos": count } }; a plain { form: "lemma" } or
		{ form: { lemma, pos, msd } } entry is also accepted). A word whose
		form has exactly one known lemma is pre-annotated with it (the most
		frequent analysis, when the lexicon gives pos/msd too); a form with
		several lemmas is left for the model and marked cert="low", so
		Phase 1's review queue can find it; unseen forms are left alone and
		reported. Words already bearing a lemma, and forms with no letter
		or digit, are untouched. On untokenized text (no <w> elements, as
		the normal pipeline's normalize output) the same counts are
		reported over its plain words and the XML is left unchanged.
		Returns { xml, total, seeded, ambiguous:
		[{ form, options }], unseen: [form] }.
	*/
	function seedAnnotateBaseline(normXml, lexicon) {
		var lex = lexicon || {};
		var escA = function(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
		var optionsFor = function(form) {
			var e = lex[fold(form)];
			if (!e) return null;
			if (typeof e === 'string') return e ? [{ lemma: e, pos: '', msd: '', count: 1 }] : [];
			var out = [];
			Object.keys(e).forEach(function(k) {
				var v = e[k];
				if (v && typeof v === 'object' && k.indexOf('|') < 0 && v.lemma) out.push({ lemma: v.lemma, pos: v.pos || '', msd: v.msd || '', count: v.count || 1 });
				else {
					var p = k.split('|');
					out.push({ lemma: p[0], pos: p[1] || '', msd: (v && typeof v === 'object' && v.msd) || '', count: typeof v === 'number' ? v : 1 });
				}
			});
			return out.filter(function(o) { return o.lemma; });
		};
		var total = 0, seeded = 0, ambByForm = {}, unseen = [], seenUnseen = {};
		var noteAmb = function(form, lemmas) { ambByForm[form] = ambByForm[form] || { form: form, options: Object.keys(lemmas).sort() }; };
		var noteUnseen = function(form) { if (!seenUnseen[form]) { seenUnseen[form] = 1; unseen.push(form); } };
		var cleanAttrs = function(a) {
			return a.replace(/\s+(?:lemma|pos|msd|cert)="[^"]*"/g, '').replace(/\s+(?:lemma|pos|msd|cert)='[^']*'/g, '');
		};
		var xml = String(normXml || '').replace(/<w\b([^>]*)>([\s\S]*?)<\/w>/g, function(m, a, inner) {
			var form = strip(oneForm(inner));
			if (!form || !/[\p{L}\p{N}]/u.test(form)) return m;
			total++;
			if (attr(a, 'lemma')) return m;
			var opts = optionsFor(form);
			if (!opts || !opts.length) {
				noteUnseen(form);
				return m;
			}
			var lemmas = {};
			opts.forEach(function(o) { lemmas[o.lemma] = 1; });
			if (Object.keys(lemmas).length === 1) {
				seeded++;
				var best = opts.slice().sort(function(x, y) { return y.count - x.count || x.lemma.localeCompare(y.lemma); })[0];
				return '<w' + cleanAttrs(a) + ' lemma="' + escA(best.lemma) + '"' + (best.pos ? ' pos="' + escA(best.pos) + '"' : '') + (best.msd ? ' msd="' + escA(best.msd) + '"' : '') + '>' + inner + '</w>';
			}
			noteAmb(form, lemmas);
			return '<w' + cleanAttrs(a) + ' cert="low">' + inner + '</w>';
		});
		if (!total) {
			// untokenized text (the normal pipeline's normalize output has plain words, not <w>):
			// report the same counts over its words and leave the XML for the model to tokenize
			(strip(oneForm(normXml)).match(/[\p{L}\p{M}]+/gu) || []).forEach(function(form) {
				total++;
				var opts = optionsFor(form);
				if (!opts || !opts.length) { noteUnseen(form); return; }
				var lemmas = {};
				opts.forEach(function(o) { lemmas[o.lemma] = 1; });
				if (Object.keys(lemmas).length === 1) seeded++;
				else noteAmb(form, lemmas);
			});
		}
		return { xml: xml, total: total, seeded: seeded, ambiguous: Object.keys(ambByForm).map(function(k) { return ambByForm[k]; }), unseen: unseen };
	}

	/*
		CoNLL-U in (the inverse of conllu() above): external UD or mcparser
		parses become annotate-ready TEI — one <ab> per sentence (its
		# sent_id, a generated id when there is none), each token a <w>
		with @lemma/@pos/@msd from the LEMMA/XPOS-or-UPOS/FEATS columns
		("_" counts as absent), multiword-token and empty-node lines
		skipped. Returns { sentences: [{ id, tokens: [{ form, lemma, pos,
		msd, upos }] }], xml }.
	*/
	function readConllu(text) {
		var revUPOS = {};
		Object.keys(UPOS).forEach(function(k) { revUPOS[UPOS[k]] = k; });
		var sentences = [], cur = null;
		var flush = function() { if (cur && cur.tokens.length) sentences.push(cur); cur = null; };
		String(text || '').split(/\r?\n/).forEach(function(line) {
			if (!line.trim()) { flush(); return; }
			var sm = /^#\s*sent_id\s*=\s*(\S+)/.exec(line);
			if (sm) { if (cur && cur.tokens.length) flush(); cur = { id: sm[1], tokens: [] }; return; }
			if (line.charAt(0) === '#') return;
			var f = line.split('\t');
			if (f.length < 10 || /[-.]/.test(f[0])) return;
			if (!cur) cur = { id: 's' + (sentences.length + 1), tokens: [] };
			var upos = f[3] === '_' ? '' : f[3];
			cur.tokens.push({
				form: f[1], lemma: f[2] === '_' ? '' : f[2],
				pos: f[4] && f[4] !== '_' ? f[4] : (revUPOS[upos] || ''),
				msd: f[5] === '_' ? '' : f[5], upos: upos
			});
		});
		flush();
		var escT = function(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
		var escA = function(s) { return escT(s).replace(/"/g, '&quot;'); };
		var usedId = {};
		var abs = sentences.map(function(s, si) {
			var base = String(s.id || 's' + (si + 1)).replace(/[^A-Za-z0-9_.\-]/g, '_') || 's' + (si + 1);
			var abId = base, k = 2;
			while (usedId[abId]) abId = base + '_' + (k++);
			usedId[abId] = 1;
			var words = s.tokens.map(function(t, i) {
				return '<w xml:id="' + escA(abId + '-w' + (i + 1)) + '"' + (t.lemma ? ' lemma="' + escA(t.lemma) + '"' : '') + (t.pos ? ' pos="' + escA(t.pos) + '"' : '') + (t.msd ? ' msd="' + escA(t.msd) + '"' : '') + '>' + escT(t.form) + '</w>';
			}).join(' ');
			return '<ab n="' + escA(s.id) + '" xml:id="' + escA(abId) + '">' + words + '</ab>';
		});
		return { sentences: sentences, xml: '<div type="edition" subtype="normalized">\n' + abs.join('\n') + '\n</div>\n' };
	}

	/*
		A compact offline morphology table from already-annotated works:
		{ folded form: [{ lemma, pos, msd, count }] }, most frequent
		analysis first. Unlike lexiconFrom it keeps @msd, so a parse can be
		checked whole — lemma, part of speech and morphology together —
		against what earlier editions actually wrote.
	*/
	function morphTableFromWorks(works) {
		var table = {};
		(works || []).forEach(function(w) {
			tokens(w).forEach(function(t) {
				if (!t.lemma) return;
				var e = table[fold(t.form)] = table[fold(t.form)] || [];
				var ex = e.filter(function(a) { return a.lemma === t.lemma && (a.pos || '') === (t.pos || '') && (a.msd || '') === (t.msd || ''); })[0];
				if (ex) ex.count++;
				else e.push({ lemma: t.lemma, pos: t.pos || '', msd: t.msd || '', count: 1 });
			});
		});
		Object.keys(table).forEach(function(k) { table[k].sort(function(a, b) { return b.count - a.count || a.lemma.localeCompare(b.lemma); }); });
		return table;
	}

	// one table entry (either shape morphTableFromWorks or lexiconFrom produces) as analyses
	function morphAnalyses(entry) {
		if (!entry) return null;
		if (Array.isArray(entry)) return entry.filter(function(a) { return a && a.lemma; }).map(function(a) { return { lemma: a.lemma, pos: a.pos || '', msd: a.msd || '' }; });
		if (typeof entry === 'string') return entry ? [{ lemma: entry, pos: '', msd: '' }] : [];
		if (typeof entry === 'object') return Object.keys(entry).map(function(k) {
			var v = entry[k], p = k.split('|');
			return { lemma: p[0], pos: p[1] || '', msd: (v && typeof v === 'object' && v.msd) || '' };
		}).filter(function(a) { return a.lemma; });
		return [];
	}

	/*
		Deterministic morphological verification: every annotated word whose
		form the table knows must carry an analysis the table knows. A word
		whose lemma is right but whose @pos or @msd no known analysis of that
		lemma bears is an invented parsing; a word whose lemma no analysis
		bears is a lemma mismatch. An empty @pos/@msd on either side cannot
		be falsified and passes that component. Forms the table does not know
		are reported as unseen, never flagged. Returns { checked, ok, unseen:
		[form], mismatches: [{ form, lemma, pos, msd, kind: "lemma"|"pos"|"msd",
		known: [analysis], count }] } with mismatches de-duplicated by form.
	*/
	function verifyMorphology(work, table) {
		table = table || {};
		var toks = tokens(work), mismatches = [], byKey = {}, unseen = [], seenUnseen = {}, checked = 0, ok = 0;
		var flag = function(t, kind, known) {
			var key = [t.form, t.lemma, t.pos || '', t.msd || '', kind].join('|');
			if (byKey[key]) { byKey[key].count++; return; }
			var m = { form: t.form, lemma: t.lemma, pos: t.pos || '', msd: t.msd || '', kind: kind, known: known, count: 1 };
			byKey[key] = m;
			mismatches.push(m);
		};
		toks.forEach(function(t) {
			if (!t.lemma) return;
			checked++;
			var known = morphAnalyses(table[fold(t.form)]);
			if (!known) {
				if (!seenUnseen[t.form]) { seenUnseen[t.form] = 1; unseen.push(t.form); }
				return;
			}
			var same = known.filter(function(a) { return a.lemma === t.lemma; });
			if (!same.length) { flag(t, 'lemma', known); return; }
			var posOk = same.some(function(a) { return !a.pos || !t.pos || a.pos === t.pos; });
			var msdOk = same.some(function(a) { return !a.msd || !t.msd || a.msd === t.msd; });
			var exact = same.some(function(a) {
				return (!a.pos || !t.pos || a.pos === t.pos) && (!a.msd || !t.msd || a.msd === t.msd);
			});
			if (exact) { ok++; return; }
			flag(t, posOk ? 'msd' : 'pos', same);
		});
		return { checked: checked, ok: ok, unseen: unseen, mismatches: mismatches };
	}

	/*
		AGLDT treebank XML (the Perseus Ancient Greek and Latin Dependency
		Treebank, read by Arethusa), one <sentence> per unit, the syntax left
		for the annotator (head and relation empty). @postag is AGLDT's nine
		positions (pos, person, number, tense, mood, voice, gender, case,
		degree), built from @pos and the UD features in @msd; an @msd that is
		already a nine-letter postag is kept as it is.
	*/
	var AG_POS = { noun: 'n', propn: 'n', verb: 'v', aux: 'v', adj: 'a', det: 'l', pron: 'p', prep: 'r', adp: 'r', conj: 'c', cconj: 'c', sconj: 'c',
		part: 'g', adv: 'd', intj: 'i', num: 'm', punct: 'u' };
	var AG_FEAT = [
		['Person', { 1: '1', 2: '2', 3: '3' }],
		['Number', { Sing: 's', Plur: 'p', Dual: 'd' }],
		['Tense', { Pres: 'p', Imp: 'i', Aor: 'a', Perf: 'r', Pqp: 'l', Fut: 'f', FutPerf: 't' }],
		['Mood', { Ind: 'i', Sub: 's', Opt: 'o', Imp: 'm', Inf: 'n', Part: 'p' }],
		['Voice', { Act: 'a', Mid: 'm', Pass: 'p', MidPass: 'e' }],
		['Gender', { Masc: 'm', Fem: 'f', Neut: 'n' }],
		['Case', { Nom: 'n', Gen: 'g', Dat: 'd', Acc: 'a', Voc: 'v' }],
		['Degree', { Cmp: 'c', Sup: 's' }]
	];
	function agldtPostag(pos, msd) {
		if (/^[a-z-]{9}$/.test(msd || '')) return msd;
		var f = {};
		String(msd || '').split('|').forEach(function(kv) { var i = kv.indexOf('='); if (i > 0) f[kv.slice(0, i)] = kv.slice(i + 1); });
		if (f.Tense === 'Past') f.Tense = f.Aspect === 'Perf' ? 'Perf' : 'Imp';
		if (f.VerbForm === 'Inf' || f.VerbForm === 'Part') f.Mood = f.VerbForm;
		var p = String(pos || '').toLowerCase(), head = f.VerbForm === 'Part' ? 't' : (AG_POS[p] || '-');
		return head + AG_FEAT.map(function(d) { return d[1][f[d[0]]] || '-'; }).join('');
	}
	function agldt(work, lang) {
		var u = units(work), x = function(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
		var groups = u.order.length ? u.order.map(function(k) { return { id: k, xml: u.text[k] }; }) : [{ id: '1', xml: work }];
		var out = ['<?xml version="1.0" encoding="UTF-8"?>', '<treebank version="2.1" xml:lang="' + x(lang || 'grc') + '">'], n = 0;
		groups.forEach(function(g) {
			var t = tokens(g.xml);
			if (!t.length) return;
			out.push('  <sentence id="' + (++n) + '" subdoc="' + x(g.id) + '">');
			t.forEach(function(w, i) {
				out.push('    <word id="' + (i + 1) + '" form="' + x(w.form) + '" lemma="' + x(w.lemma || '') + '" postag="' + agldtPostag(w.pos, w.msd) + '" head="" relation=""/>');
			});
			out.push('  </sentence>');
		});
		out.push('</treebank>', '');
		return out.join('\n');
	}

	/*
		AGLDT v2.1 treebank XML in (the inverse of agldt() above): external
		Arethusa-style parses become an Annotate draft — <w lemma
		pos msd> per word (@pos/@msd rebuilt from the nine-position
		@postag; the legacy nine-letter msd spellings expand the same way)
		and the dependencies as <linkGrp type="syntax"> links. Both AGLDT's
		@head/@relation word attributes and <dependency><head/><dep/>
		elements are read; a head of 0 (the root) makes no link. Returns
		{ sentences: [{ id, tokens: [{ form, lemma, pos, msd, postag }] }],
		links: [{ type, head, dep }], xml } with head/dep as the imported
		words' xml:ids.
	*/
	var AG_POS_REV = { n: 'noun', v: 'verb', a: 'adj', l: 'det', p: 'pron', r: 'prep', g: 'part', d: 'adv', i: 'intj', m: 'num', u: 'punct', t: 'verb' };
	function postagToPosMsd(postag) {
		var p = (String(postag || '') + '---------').slice(0, 9);
		var feats = [];
		AG_FEAT.forEach(function(d, i) {
			var ch = p.charAt(i + 1);
			if (!ch || ch === '-') return;
			var val = null;
			Object.keys(d[1]).forEach(function(k) { if (d[1][k] === ch) val = k; });
			if (!val) return;
			if (d[0] === 'Mood' && ch === 'n') feats.push('VerbForm=Inf');
			else if (d[0] === 'Mood' && ch === 'p') feats.push('VerbForm=Part');
			else feats.push(d[0] + '=' + val);
		});
		return { pos: AG_POS_REV[p.charAt(0)] || '', msd: feats.join('|') };
	}
	function readAgldt(xml) {
		xml = String(xml || '');
		var escT = function(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
		var escA = function(s) { return escT(s).replace(/"/g, '&quot;'); };
		var langM = /<treebank\b[^>]*\b(?:xml:lang|lang)="([^"]+)"/.exec(xml);
		var sentences = [], links = [], abs = [], usedId = {};
		var sre = /<sentence\b([^>]*)>([\s\S]*?)<\/sentence>/g, sm;
		var si = 0;
		while ((sm = sre.exec(xml))) {
			si++;
			var subdoc = attr(sm[1], 'subdoc') || attr(sm[1], 'id') || String(si);
			var base = String(subdoc).replace(/[^A-Za-z0-9_.\-]/g, '_') || ('s' + si);
			var abId = base, k = 2;
			while (usedId[abId]) abId = base + '_' + (k++);
			usedId[abId] = 1;
			var toks = [], idMap = {}, wordsXml = [], pending = [];
			var wre = /<word\b([^>]*?)(?:\/>|>([\s\S]*?)<\/word>)/g, wm;
			while ((wm = wre.exec(sm[2]))) {
				var wa = wm[1];
				var form = attr(wa, 'form') || strip(wm[2] || '');
				if (!form) continue;
				var wid = abId + '-w' + (toks.length + 1);
				var pm = postagToPosMsd(attr(wa, 'postag'));
				var tok = { form: form, lemma: attr(wa, 'lemma') || '', pos: pm.pos, msd: pm.msd, postag: attr(wa, 'postag') || '' };
				toks.push(tok);
				var widAttr = attr(wa, 'id');
				if (widAttr) idMap[widAttr] = wid;
				wordsXml.push('<w xml:id="' + escA(wid) + '"' + (tok.lemma ? ' lemma="' + escA(tok.lemma) + '"' : '') + (tok.pos ? ' pos="' + escA(tok.pos) + '"' : '') + (tok.msd ? ' msd="' + escA(tok.msd) + '"' : '') + '>' + escT(form) + '</w>');
				var head = attr(wa, 'head'), rel = attr(wa, 'relation') || '';
				if (head && head !== '0' && rel) pending.push({ type: rel, headAttr: head, dep: wid });
			}
			pending.forEach(function(p) { if (idMap[p.headAttr]) links.push({ type: p.type, head: idMap[p.headAttr], dep: p.dep }); });
			sm[2].replace(/<dependency\b([^>]*)>\s*<head\b[^>]*\bid="([^"]+)"\s*\/>\s*<dep\b[^>]*\bid="([^"]+)"\s*\/>/g, function(dm, da, hid, did) {
				var rel = attr(da, 'type') || attr(da, 'relation') || '';
				if (idMap[hid] && idMap[did] && rel) links.push({ type: rel, head: idMap[hid], dep: idMap[did] });
				return dm;
			});
			if (!toks.length) continue;
			sentences.push({ id: subdoc, tokens: toks });
			abs.push('<ab n="' + escA(subdoc) + '" xml:id="' + escA(abId) + '">' + wordsXml.join(' ') + '</ab>');
		}
		if (!sentences.length) throw new Error('No AGLDT sentences (<sentence> with <word>) found.');
		var linkGrp = links.length
			? '\n<linkGrp type="syntax">' + links.map(function(l) { return '<link type="' + escA(l.type) + '" target="#' + escA(l.head) + ' #' + escA(l.dep) + '"/>'; }).join('') + '</linkGrp>'
			: '';
		var out = '<div type="edition" subtype="normalized"' + (langM ? ' xml:lang="' + escA(langM[1]) + '"' : '') + '>\n' + abs.join('\n') + linkGrp + '\n</div>\n';
		return { sentences: sentences, links: links, xml: out };
	}

	/*
		A Flash! Pro deck (.flashpro.json) from the annotated text, for
		drilling the edition's own words. One card per distinct form and
		analysis: the form on the front, lemma and parsing on the back, its
		occurrences as Frequency and the verses it stands in as refs. The
		lemma, part of speech and features (morph.tense, morph.case …) ride
		on the card as fields, so Flash! Pro's rules can select by them.
		With opts.glosses ({ lemma: [renderings] }, from the aligned
		translations) each lemma also gets a vocabulary card, the lemma on
		the front and its renderings on the back. Marginal notes count:
		their words stand under "margin" and the page.
	*/
	var PARSE = {
		Tense: { Pres: 'present', Imp: 'imperfect', Aor: 'aorist', Perf: 'perfect', Pqp: 'pluperfect', Fut: 'future', FutPerf: 'future perfect' },
		Voice: { Act: 'active', Mid: 'middle', Pass: 'passive', MidPass: 'middle-passive' },
		Mood: { Ind: 'indicative', Sub: 'subjunctive', Opt: 'optative', Imp: 'imperative', Inf: 'infinitive', Part: 'participle', Jus: 'jussive', Cnd: 'conditional' },
		Case: { Nom: 'nominative', Gen: 'genitive', Dat: 'dative', Acc: 'accusative', Voc: 'vocative', Abl: 'ablative', Loc: 'locative' },
		Person: { 1: '1st', 2: '2nd', 3: '3rd' },
		Number: { Sing: 'singular', Plur: 'plural', Dual: 'dual' },
		Gender: { Masc: 'masculine', Fem: 'feminine', Neut: 'neuter', Com: 'common' },
		Degree: { Cmp: 'comparative', Sup: 'superlative' }
	};
	function features(msd) {
		var f = {};
		String(msd || '').split('|').forEach(function(kv) { var i = kv.indexOf('='); if (i > 0) f[kv.slice(0, i)] = kv.slice(i + 1); });
		return f;
	}
	// UD features (or a nine-letter AGLDT postag, kept as it is) as words: "aorist active infinitive"
	function parsing(msd) {
		if (!msd || msd === '_') return '';
		if (msd.indexOf('=') < 0) return msd;
		var f = features(msd);
		if (f.Tense === 'Past') f.Tense = f.Aspect === 'Perf' ? 'Pqp' : 'Imp';
		if (f.VerbForm === 'Inf' || f.VerbForm === 'Part') f.Mood = f.VerbForm;
		return ['Tense', 'Voice', 'Mood', 'Case', 'Person', 'Number', 'Gender', 'Degree']
			.map(function(k) { return f[k] ? PARSE[k][f[k]] || f[k].toLowerCase() : ''; }).filter(Boolean).join(' ');
	}
	var LANG_NAME = { grc: 'Greek', gre: 'Greek', el: 'Greek', lat: 'Latin', la: 'Latin', hbo: 'Hebrew', heb: 'Hebrew', he: 'Hebrew', arc: 'Aramaic',
		syc: 'Syriac', syr: 'Syriac', gez: "Ge'ez", cop: 'Coptic', arm: 'Armenian', xcl: 'Armenian', geo: 'Georgian', ka: 'Georgian', ara: 'Arabic', ar: 'Arabic' };
	function flashProDeck(work, opts) {
		opts = opts || {};
		var DAY0 = 946684800000, zero = function() { return { timesRight: 0, timesWrong: 0, timesRightSinceWrong: 0, dateLastRight: DAY0, dateLastWrong: DAY0 }; };
		var slug = String(opts.slug || opts.title || 'edition').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60).replace(/_$/, '') || 'edition';
		var lang = opts.lang || (/xml:lang="([^"]+)"/.exec(work || '') || [])[1] || '';
		var ref = '', page = '', note = 0, cards = [], byKey = {}, lemmaCount = {}, lemmaRefs = {};
		var push = function(list, x) { if (x && list.indexOf(x) < 0) list.push(x); };
		String(work || '').replace(/<(\/?)(ab|l|milestone|pb|note)\b([^>]*)>|<w\b([^>]*)>([\s\S]*?)<\/w>/g, function(m, close, el, a, wa, inner) {
			if (el === 'note') { note += close ? (note ? -1 : 0) : /\/\s*$/.test(a) ? 0 : 1; return m; }
			if (el) {
				if (close) return m;
				if (el === 'pb') page = attr(a, 'n') || page;
				else if (attr(a, 'n') && !(el === 'milestone' && attr(a, 'ed')) && (el !== 'milestone' || /^(verse|chapter|line|section)$/.test(attr(a, 'unit') || ''))) ref = attr(a, 'n');
				return m;
			}
			var lemma = attr(wa, 'lemma'), form = strip(oneForm(inner)).normalize('NFC');
			if (!lemma || !form) return m;
			lemma = lemma.normalize('NFC');
			var pos = attr(wa, 'pos') || '', msd = attr(wa, 'msd') || '', here = note ? 'margin' + (page ? ' p. ' + page : '') : ref;
			var key = form + '|' + lemma + '|' + pos + '|' + msd, c = byKey[key];
			if (!c) {
				var morph = {}, f = features(msd);
				Object.keys(f).forEach(function(k) { morph[k.toLowerCase()] = f[k].toLowerCase(); });
				c = byKey[key] = { id: 't3_' + slug + '_' + (cards.length + 1), num: cards.length + 1, front: form,
					back: [lemma, pos, parsing(msd)].filter(Boolean).join(' · '), categoryId: 'cat_forms', category: 'Forms', frequency: 0,
					lemma: lemma, pos: pos, morph: morph, refs: [], fb: zero(), bf: zero() };
				cards.push(c);
			}
			c.frequency++;
			push(c.refs, here);
			lemmaCount[lemma] = (lemmaCount[lemma] || 0) + 1;
			push(lemmaRefs[lemma] = lemmaRefs[lemma] || [], here);
			return m;
		});
		var gl = opts.glosses || {}, vocab = Object.keys(lemmaCount).filter(function(l) { return gl[l] && gl[l].length; });
		vocab.forEach(function(l) {
			var n = cards.length + 1, seen = [];
			gl[l].forEach(function(g) { push(seen, String(g).trim()); });
			cards.push({ id: 't3_' + slug + '_' + n, num: n, front: l, back: seen.join('; '), categoryId: 'cat_vocab', category: 'Vocabulary',
				frequency: lemmaCount[l], lemma: l, refs: lemmaRefs[l], fb: zero(), bf: zero() });
		});
		cards.forEach(function(c) { c.refs = c.refs.join(', '); });
		// bundles: one per part of speech, then one per verse, in text order
		var bundles = [], bpos = {}, bref = {}, refOrder = [];
		cards.forEach(function(c) {
			if (c.pos) (bpos[c.pos] = bpos[c.pos] || []).push(c.id);
			c.refs.split(', ').filter(Boolean).forEach(function(r) { if (!bref[r]) { bref[r] = []; refOrder.push(r); } bref[r].push(c.id); });
		});
		Object.keys(bpos).sort().forEach(function(p) { bundles.push({ id: 'bnd_' + slug + '_pos_' + p.replace(/\W+/g, '_'), name: p.charAt(0).toUpperCase() + p.slice(1), cardIds: bpos[p] }); });
		refOrder.forEach(function(r, i) { bundles.push({ id: 'bnd_' + slug + '_ref_' + (i + 1), name: r, cardIds: bref[r] }); });
		var crit = function(k, name, logic) { return { id: 'crit_' + slug + '_' + k, name: name, logic: logic }; };
		return {
			id: 'thread3_' + slug,
			name: (opts.title || 'THREAD3 edition') + ' (words)',
			createdDate: opts.created || Date.now(),
			src: { kind: 'thread3', project: opts.project || '', cardsCount: cards.length },
			language: LANG_NAME[lang] || lang,
			categoryGroup: 'THREAD3',
			settings: { fontSize: 26, maximumSelected: 10, headTmpl: '', frontTmpl: '', backTmpl: '' },
			categories: [{ id: 'cat_forms', name: 'Forms' }].concat(vocab.length ? [{ id: 'cat_vocab', name: 'Vocabulary' }] : []),
			bundles: bundles,
			criteria: [
				crit('all', 'All Cards', ''),
				crit('timed', 'Timed (Spaced Repetition)', '(NOW - LastRightTime) > (LastRightTime - LastWrongTime)'),
				crit('never', 'Never Studied', 'TimesRight == 0 AND TimesWrong == 0'),
				crit('review', 'Needs Review (Streak < 3)', 'TimesRightSinceWrong < 3'),
				crit('frequent', 'Most Frequent 50', 'ORDER BY Frequency DESC LIMIT 50')
			],
			cards: cards
		};
	}

	/* ==== entities: gazetteer (9.2) ======================================= */

	X.parsing = parsing; X.flashProDeck = flashProDeck;
	X.tokens = tokens; X.lexiconFrom = lexiconFrom; X.seedAnnotateBaseline = seedAnnotateBaseline; X.readConllu = readConllu; X.morphTableFromWorks = morphTableFromWorks; X.verifyMorphology = verifyMorphology; X.checkAnnotation = checkAnnotation; X.scoreAnnotation = scoreAnnotation; X.UPOS = UPOS; X.conllu = conllu; X.AG_POS = AG_POS; X.AG_FEAT = AG_FEAT; X.agldtPostag = agldtPostag; X.agldt = agldt; X.readAgldt = readAgldt;

	var checks = late('checks');
	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.annotate = function(project, work, add, T, blocks) {
		var an = checkAnnotation(work, T.lexicon);
		if (an.missing.length) add('warn', 'unannotated', an.missing.length + ' of ' + an.count + ' word(s) without lemma or part of speech: ' + an.missing.slice(0, 10).join(', ') + '.',
			an.missing.map(function(w) { return { label: w, find: '>' + w + '</w>' }; }));
		// one decision per form, so a real homograph is accepted without deferring a wrong lemma with it
		an.inconsistent.slice(0, 8).forEach(function(i) {
			add('warn', 'lemma_varies', '“' + i.form + '” is given ' + i.lemmas.length + ' lemmas: ' + i.lemmas.join(' / ') + '. Tick if it is a real homograph (each lemma right where it stands); otherwise correct the wrong one.',
				[{ label: i.form, find: '>' + i.form + '</w>' }]);
		});
		if (an.inconsistent.length > 8) add('warn', 'lemma_varies', 'More forms with several lemmas: '
			+ an.inconsistent.slice(8).map(function(i) { return i.form + ' = ' + i.lemmas.join(' / '); }).join('; ') + '.',
			an.inconsistent.slice(8).map(function(i) { return { label: i.form, find: '>' + i.form + '</w>' }; }));
		if (an.disagree.length) add('warn', 'lexicon', an.disagree.length + ' form(s) lemmatised differently in editions you approved before: '
			+ an.disagree.slice(0, 6).map(function(d) { return d.form + ' ' + d.lemma + ' (before: ' + d.known.join(', ') + ')'; }).join('; ') + '.',
			an.disagree.map(function(d) { return { label: d.form, find: '>' + d.form + '</w>' }; }));
		var mt = T.morphTable || T.lexicon, invented = [];
		if (mt) {
			var mv = verifyMorphology(work, mt);
			// lemma-level disagreement is the lexicon warning above; this one is for invented pos/msd
			invented = mv.mismatches.filter(function(m) { return m.kind !== 'lemma'; });
			if (invented.length) add('warn', 'invented_parsing', invented.length + ' parsed word(s) whose part of speech or morphology no earlier edition supports: '
				+ invented.slice(0, 6).map(function(m) { return m.form + ' ' + m.lemma + ' (' + (m.kind === 'pos' ? 'pos ' + (m.pos || '—') : 'msd ' + (m.msd || '—')) + '; before: ' + m.known.map(function(a) { return a.lemma + (a.pos ? ' ' + a.pos : '') + (a.msd ? ' ' + a.msd : ''); }).join(' / ') + ')' + (m.count > 1 ? ' x' + m.count : ''); }).join('; ') + '.',
				invented.slice(0, 12).map(function(m) { return { label: m.form, find: '>' + m.form + '</w>' }; }));
		}
		if (an.count && !an.missing.length && !an.inconsistent.length && !an.disagree.length && !invented.length) add('ok', 'annotation', 'All ' + an.count + ' words annotated, consistently'
			+ (T.lexicon && Object.keys(T.lexicon).length ? ', and in agreement with the lexicon from earlier editions.' : '.'));
	};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
