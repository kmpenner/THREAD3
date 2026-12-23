/*
	edition/interlinear.js - a gloss for each word, and the order to read them in.
	Part of T3ED.

	Kept as the GLOSSES block of Annotate, in TEI: one <spanGrp type="gloss"
	n="verse"> per verse, one <span target="#word-id"> per word. The order of the
	spans is the reading order. Glosses in a further language are further groups,
	one per verse with its own xml:lang; the first group's language is the main one. The words, lemmas and parsing stay in Annotate's
	WORK. In the edition the groups stand in a <standOff> before the text.

	interlinearUnits(work, glosses) -> [{ n, moved, words: [{ id, word, lemma, msd, gloss, more: { lang: gloss }, place }] }]
	                                   words in the order of the text, place counting from 1
	glossesXML(units, lang)         -> the block; verses with no gloss and no changed order are left out
	projectGlosses(project)         -> { xml, lang } as approved, or null
	setGlosses(project, xml)        -> writes the block to the approved phase and to its last cycle
	moveWord(unit, id, place)       -> moves one word in the reading order; the others close up
	fillGlosses(units, transXml, lang) -> how many empty glosses it filled from the aligned translation;
	                                   verses still in the text's order take the translation's.
	                                   lang: a further language to fill instead, which moves nothing
	glossTranslation(units, lang)   -> a first translation, aligned word by word, from the glosses
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = late('attr'), plainText = late('plainText'), sourceWords = late('sourceWords'), xmlEsc = late('xmlEsc'), approved = late('approved'), wordIds = late('wordIds');
	var PUNCT = /^[\s\p{P}\p{S}]*$/u;

	function refs(t) { return String(t || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }); }
	function parse(xml) {
		var by = {}, n = 0, re = /<spanGrp\b([^>]*)>|<span\b([^>]*?)(?:\/>|>([\s\S]*?)<\/span>)/g, m, main = null, lang = '';
		while ((m = re.exec(String(xml || '')))) {
			if (m[1] != null) { lang = attr(m[1], 'xml:lang') || ''; if (main == null) main = lang; continue; }
			refs(attr(m[2], 'target')).forEach(function(id) {
				var t = plainText(m[3] || ''), x = by['$' + id], own = main == null || lang === main;
				if (!x) x = by['$' + id] = { id: id, gloss: '', more: {}, at: n++ };
				if (!own) { if (t && !x.more[lang]) x.more[lang] = t; } else if (!x.gloss) x.gloss = t;
			});
		}
		return { by: by, count: n, lang: main };
	}
	function settle(u) {
		u.moved = u.words.some(function(w, i) { return w.place !== i + 1; });
		return u;
	}
	function inOrder(u) { return u.words.slice().sort(function(a, b) { return a.place - b.place; }); }

	function interlinearUnits(work, glosses) {
		var g = parse(glosses).by, units = [];
		// of a <choice> only the editor's form: the abbreviation or old spelling is not a second word
		var read = wordIds(String(work || '')).replace(/<choice\b[^>]*>[\s\S]*?<\/choice>/g, function(c) { return /<(expan|reg|corr)\b/.test(c) ? c.replace(/<(abbr|orig|sic)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1>)/g, '') : c; });
		sourceWords(read).forEach(function(w) {
			if (!w.id || PUNCT.test(w.word)) return;
			var u = units[units.length - 1];
			if (!u || u.n !== w.n) units.push(u = { n: w.n, words: [] });
			var x = g['$' + w.id];
			u.words.push({ id: w.id, word: w.word, lemma: w.lemma, msd: w.msd || w.pos || '', gloss: x ? x.gloss : '', more: x ? Object.assign({}, x.more) : {}, at: x ? x.at : null });
		});
		return units.map(function(u) {
			// a word the block does not name follows the word before it
			var last = -1;
			u.words.forEach(function(w, i) { if (w.at == null) w.at = last + (i + 1) / 1e6; else last = w.at; });
			u.words.slice().sort(function(a, b) { return a.at - b.at; }).forEach(function(w, i) { w.place = i + 1; });
			u.words.forEach(function(w) { delete w.at; });
			return settle(u);
		});
	}
	function glossesXML(units, lang) {
		var more = [];
		units.forEach(function(u) { u.words.forEach(function(w) { Object.keys(w.more || {}).forEach(function(l) { if (w.more[l] && l !== (lang || 'en') && more.indexOf(l) < 0) more.push(l); }); }); });
		// the main language's group comes first even when it is empty: it holds the order
		return units.filter(function(u) { return u.moved || u.words.some(function(w) { return w.gloss || more.some(function(l) { return w.more[l]; }); }); }).map(function(u) {
			return '<spanGrp type="gloss"' + (u.n ? ' n="' + xmlEsc(u.n) + '"' : '') + ' xml:lang="' + xmlEsc(lang || 'en') + '">' + inOrder(u).map(function(w) {
				return '<span target="#' + xmlEsc(w.id) + '"' + (w.gloss ? '>' + xmlEsc(w.gloss) + '</span>' : '/>');
			}).join('') + '</spanGrp>' + more.map(function(l) {
				var ws = inOrder(u).filter(function(w) { return w.more[l]; });
				return ws.length ? '\n<spanGrp type="gloss"' + (u.n ? ' n="' + xmlEsc(u.n) + '"' : '') + ' xml:lang="' + xmlEsc(l) + '">' + ws.map(function(w) { return '<span target="#' + xmlEsc(w.id) + '">' + xmlEsc(w.more[l]) + '</span>'; }).join('') + '</spanGrp>' : '';
			}).join('');
		}).join('\n');
	}
	function projectGlosses(project) {
		var a = approved(project, 'annotate'), x = a && a.GLOSSES;
		return x && /<spanGrp\b/.test(x) ? { xml: x, lang: parse(x).lang } : null;
	}
	function setGlosses(project, xml) {
		var ph = project.phases.annotate, c = ph.cycles[ph.cycles.length - 1];
		[ph.status === 'approved' && ph.approved, c && c.curated].forEach(function(b) { if (!b) return; if (xml) b.GLOSSES = xml; else delete b.GLOSSES; });
	}
	function moveWord(u, id, place) {
		var o = inOrder(u), i = o.map(function(w) { return w.id; }).indexOf(id);
		if (i < 0) return u;
		var w = o.splice(i, 1)[0];
		o.splice(Math.max(0, Math.min(o.length, (Math.round(place) || 1) - 1)), 0, w);
		o.forEach(function(x, k) { x.place = k + 1; });
		return settle(u);
	}
	function fillGlosses(units, transXml, lang) {
		var g = {}, at = {}, n = 0, filled = 0, m, re = /<seg\b([^>]*)>((?:(?!<seg\b)[\s\S])*?)<\/seg>/g;
		while ((m = re.exec(String(transXml || '')))) {
			var ids = refs(attr(m[1], 'corresp')), t = plainText(m[2]).replace(/^[\s\p{P}]+|[\s,.;:!?·]+$/gu, '');
			if (!ids.length) continue;
			// a phrase for several words stands under the first of them, as in the published view
			if (t) g[ids[0]] = g[ids[0]] ? g[ids[0]] + ' … ' + t : t;
			ids.forEach(function(id) { if (!(id in at)) at[id] = n; });
			n++;
		}
		units.forEach(function(u) {
			u.words.forEach(function(w) { if (!g[w.id] || (lang ? w.more[lang] : w.gloss)) return; if (lang) w.more[lang] = g[w.id]; else w.gloss = g[w.id]; filled++; });
			if (u.moved || lang) return;
			var last = -1;
			u.words.map(function(w, i) { if (w.id in at) last = at[w.id]; return { w: w, k: last, i: i }; })
				.sort(function(a, b) { return a.k - b.k || a.i - b.i; }).forEach(function(x, i) { x.w.place = i + 1; });
			settle(u);
		});
		return filled;
	}
	function glossTranslation(units, lang) {
		return '<div type="translation" xml:lang="' + xmlEsc(lang || 'en') + '">\n' + units.map(function(u) {
			var ws = inOrder(u).filter(function(w) { return w.gloss; });
			return ws.length ? '<ab' + (u.n ? ' n="' + xmlEsc(u.n) + '"' : '') + '>' + ws.map(function(w) { return '<seg corresp="#' + xmlEsc(w.id) + '">' + xmlEsc(w.gloss) + '</seg>'; }).join(' ') + '</ab>\n' : '';
		}).join('') + '</div>';
	}

	// the glosses of a phase drafted again: those of words that are still the same word in the same place
	function keepGlosses(oldWork, newWork, xml) {
		var was = {}, lang = parse(xml).lang;
		interlinearUnits(oldWork, xml).forEach(function(u) { u.words.forEach(function(w) { was[w.id] = w; }); });
		var units = interlinearUnits(newWork, xml);
		units.forEach(function(u) {
			var same = u.words.every(function(w) { return was[w.id] && was[w.id].word === w.word; });
			u.words.forEach(function(w, i) { if (!was[w.id] || was[w.id].word !== w.word) { w.gloss = ''; w.more = {}; } if (!same) w.place = i + 1; });
			settle(u);
		});
		return glossesXML(units, lang);
	}
	function glossCheck(blocks, add) {
		if (!blocks.GLOSSES || /^(none|unchanged)\.?$/i.test(blocks.GLOSSES.trim())) return;
		var units = interlinearUnits(blocks.WORK, blocks.GLOSSES), ids = {}, all = 0, done = 0, p = parse(blocks.GLOSSES);
		units.forEach(function(u) { u.words.forEach(function(w) { ids['$' + w.id] = 1; all++; if (w.gloss) done++; }); });
		var lost = Object.keys(p.by).filter(function(k) { return !ids[k] && p.by[k].gloss; });
		if (!p.count) add('warn', 'gloss_shape', 'GLOSSES holds no <span target="#…">, so there is nothing to show in the interlinear. Clear it, or write one <spanGrp type="gloss"> per verse.');
		else if (lost.length) add('warn', 'gloss_orphan', lost.length + ' gloss(es) belong to no word of WORK and will be dropped: ' + lost.slice(0, 8).map(function(k) { return p.by[k].gloss + ' (' + p.by[k].id + ')'; }).join(', '));
		else add('ok', 'gloss_count', done + ' of ' + all + ' words have a gloss.');
	}
	function glossStandOff(project) {
		var g = projectGlosses(project);
		// written afresh, so that only glosses of words in the text reach the edition
		var x = g ? glossesXML(interlinearUnits(E.approvedWork(project, 'annotate'), g.xml), g.lang) : '', s = E.senseTEI(project);
		if (s) x = [x, s.spans].filter(Boolean).join('\n');
		return x ? '<standOff>\n' + x + '\n</standOff>\n' : '';
	}
	// what the prompts of Annotate and Translate say about it
	function glossPrompt(project, stage) {
		if (stage === 'annotate' && project.glossDraft) return '# Also gloss each word\n\nThe editor wants an interlinear. After TAGSET return `=== GLOSSES ===`: for each verse or line one `<spanGrp type="gloss" n="…" xml:lang="' + xmlEsc(project.glossDraft)
			+ '">` (the @n of its <ab>), holding one `<span target="#word-id">gloss</span>` for each <w>, in WORK’s order unless the target language needs the words read in another: the order of the spans is the reading order. '
			+ 'Give every <w> an xml:id. A gloss is the short sense of this word here, not a rendering of the phrase; leave a <span/> empty where the target language has no word for it.'
			+ ((project.glossLangs || []).length ? ' After each group write another for the same verse in each of these languages, with its own xml:lang: ' + project.glossLangs.map(xmlEsc).join(', ') + '. The first group alone sets the order.' : '');
		var g = stage === 'translate' && projectGlosses(project);
		if (!g) return '';
		return '# The editor’s interlinear (' + (project.phases.annotate.approvedBy === 'autopilot' ? 'not yet reviewed' : 'approved') + ')\n\nWord glosses in reading order, language ' + (g.lang || 'en') + '. Start from them: keep their choice of words unless the sentence needs another, and say in NOTES where you depart from the sense they give.\n\n'
			+ interlinearUnits(E.approvedWork(project, 'annotate'), g.xml).filter(function(u) { return u.words.some(function(w) { return w.gloss; }); }).map(function(u) {
				return u.n + ': ' + inOrder(u).map(function(w) { return (w.gloss || '–') + ' [' + w.word + ' #' + w.id + ']'; }).join(' ');
			}).join('\n');
	}

	E.interlinearUnits = interlinearUnits; E.glossesXML = glossesXML; E.projectGlosses = projectGlosses; E.setGlosses = setGlosses; E.moveWord = moveWord;
	E.fillGlosses = fillGlosses; E.glossTranslation = glossTranslation; E.keepGlosses = keepGlosses; E.glossCheck = glossCheck; E.glossStandOff = glossStandOff; E.glossPrompt = glossPrompt;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
