/*
	edition/integrity.js - checks that a draft stays true to what the project
	already holds: the materials it cites still exist, quoted readings occur in
	the approved text, approved layers survive a later phase, and tokens are
	words. Each finding of a user test that the gate missed has
	its check here. String-based, like tei.js.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), splice = late('splice'), leidenShorthand = late('leidenShorthand');

	// one Unicode form (NFC), so a precomposed ċ and c plus a combining dot are one letter (Armenicus trial, 2026-12)
	function plain(x) { return String(x || '').normalize('NFC').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }

	// sentences an assembled document carries under an approved stage's ids but with other words
	// (a part written out in full goes stale when that stage is redrafted; an include does not)
	function staleParts(doc, project) {
		var words = function(x) { return (plain(String(x).replace(/<note\b[\s\S]*?<\/note>/g, ' ')).match(/[\p{L}\p{N}]+/gu) || []).join(' '); };
		var sents = function(x) { var o = {}, re = /<s\b[^>]*xml:id="([^"]+)"[^>]*>([\s\S]*?)<\/s>/g, m; while ((m = re.exec(String(x)))) o[m[1]] = words(m[2]); return o; };
		var have = sents(doc), out = [];
		['transcribe', 'reread', 'normalize', 'annotate', 'translate'].forEach(function(s) {
			var want = sents(approvedWork(project, s)), ids = Object.keys(want).filter(function(id) { return id in have && have[id] !== want[id]; });
			if (ids.length) out.push({ stage: s, ids: ids });
		});
		return out;
	}
	function uniq(a) { return a.filter(function(x, i) { return a.indexOf(x) === i; }); }
	function briefText(b) { return b ? (typeof b === 'string' ? b : JSON.stringify(b)) : ''; }

	// material ids (R1, R2 …) cited in a text that are not among the project's materials
	function staleMaterials(text, project) {
		var have = (project.materials || []).map(function(m) { return m.id; });
		return uniq(String(text || '').match(/\bR\d+\b/g) || []).filter(function(id) { return have.indexOf(id) < 0; });
	}
	// every approved phase, and every brief, that still names a removed material
	function staleCitations(project) {
		var out = [];
		E.STAGES.forEach(function(s) {
			var ph = project.phases && project.phases[s], w = ph && ph.status === 'approved' && ph.approved ? (ph.approved.WORK || '') + ' ' + (ph.approved.NOTES || '') : '';
			var a = staleMaterials(w, project), b = staleMaterials(briefText(project.briefs && project.briefs[s]), project);
			if (a.length) out.push({ stage: s, where: 'approved text', ids: a });
			if (b.length) out.push({ stage: s, where: 'brief', ids: b });
		});
		return out;
	}

	// <quote> texts that occur nowhere in the approved diplomatic text
	function untracedQuotes(work, dipl) {
		// spaces are ignored: tags become spaces, so a tokenized elision (<w>m'</w><w>empechera</w>) would not match its quote
		var norm = function(s) { return plain(s).toLowerCase().replace(/ſ/g, 's').replace(/[^\p{L}\p{N}]/gu, ''); };
		var hay = norm(dipl), out = [];
		String(work || '').replace(/<quote\b[^>]*>([\s\S]*?)<\/quote>/g, function(m, q) {
			var n = norm(q);
			if (n && hay.indexOf(n) < 0) out.push(plain(q).slice(0, 60));
			return m;
		});
		return out;
	}

	// header values that repeat their own label: <editor>Editor</editor>, "Editor of the edition: Editor"
	function labelEchoes(doc) {
		var out = [], head = (/<teiHeader\b[\s\S]*?<\/teiHeader>/.exec(String(doc || '')) || [String(doc || '')])[0];
		head.replace(/<(\w+)\b[^>]*>([^<]{1,40})<\/\1>/g, function(m, tag, t) {
			if (t.trim().toLowerCase() === tag.toLowerCase()) out.push('<' + tag + '>' + t.trim());
			return m;
		});
		head.replace(/<respStmt\b[^>]*>([\s\S]*?)<\/respStmt>/g, function(m, body) {
			var r = /<resp\b[^>]*>([\s\S]*?)<\/resp>/.exec(body), n = /<(?:name|persName)\b[^>]*>([\s\S]*?)<\/(?:name|persName)>/.exec(body);
			if (r && n) {
				var rt = plain(r[1]), nt = plain(n[1]);
				if (rt && nt && rt.toLowerCase() === nt.toLowerCase()) out.push(rt + ': ' + nt);
			}
			return m;
		});
		plain(head).replace(/\b([A-Z][\w ]{1,30}?):\s*(\w+)\b/g, function(m, label, v) {
			if (label.trim().split(' ')[0].toLowerCase() === v.toLowerCase()) out.push(m.trim());
			return m;
		});
		return uniq(out);
	}

	// tokens of an approved layer a later draft lost: <w> forms against Annotate, <choice> against Normalize
	function layerLoss(work, layer, tag) {
		var re = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '>', 'g');
		var forms = function(x) { var o = [], m; while ((m = re.exec(String(x || '')))) o.push(plain(m[1])); return o; };
		var have = forms(work), want = forms(layer);
		if (!want.length || have.length === want.length) return null;	// a layer that drops every instance has lost it too
		var left = {}; have.forEach(function(f) { left[f] = (left[f] || 0) + 1; });
		var lost = want.filter(function(f) { if (left[f]) { left[f]--; return false; } return true; });
		var extra = []; Object.keys(left).forEach(function(f) { for (var i = 0; i < left[f]; i++) extra.push(f); });
		return { have: have.length, want: want.length, lost: lost, extra: extra };
	}

	// editorial text in brackets: tokenised as words, or written where TEI has <gap>/<unclear>
	function bracketTokens(work) {
		return uniq(String(work || '').match(/<w\b[^>]*>\s*\[[^\]<]*\]\s*<\/w>/g) || []).map(plain);
	}
	function bracketGaps(work) {
		return uniq(plain(String(work || '').replace(/<(note|supplied)\b[\s\S]*?<\/\1>/g, ' ')).match(/\[(?:illegible|unclear|lacuna|gap|damaged|torn|\?|\.\.\.|…)[^\]]*\]/gi) || []);
	}
	// a word split at a line-break hyphen: <w>Sa-</w><lb/><w>chem</w>, or with the hyphen as <pc>
	function hyphenSplits(work) {
		var out = [], re = /<w\b[^>]*>([^<]+?)([-‐¬]?)<\/w>\s*(?:<pc\b[^>]*>([-‐¬])<\/pc>\s*)?<lb\b[^>]*\/>\s*<w\b[^>]*>(\p{Ll}[^<]*)<\/w>/gu, m;
		while ((m = re.exec(String(work || '')))) if (m[2] || m[3]) out.push(m[1] + '-' + m[4]);
		return out;
	}
	// the share of a translation's six-word runs found word for word in a text
	function copiedShare(translation, text) {
		var w = plain(translation).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean);
		var hay = ' ' + plain(text).toLowerCase().replace(/ſ/g, 's').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ') + ' ';
		if (w.length < 12) return 0;
		var n = 0, k = 0;
		for (var i = 0; i + 6 <= w.length; i++, k++) if (hay.indexOf(' ' + w.slice(i, i + 6).join(' ') + ' ') >= 0) n++;
		return k ? n / k : 0;
	}
	// ſ in a regularised layer: left in running text, or written inside <reg>
	function longS(work) {
		var w = String(work || ''), inReg = (w.match(/<reg\b[^>]*>[^<]*ſ[^<]*<\/reg>/g) || []).map(plain);
		var outside = plain(w.replace(/<(orig|sic|note|reg)\b[\s\S]*?<\/\1>/g, ' ')).split(' ').filter(function(t) { return t.indexOf('ſ') >= 0; });
		return { inReg: uniq(inReg), outside: uniq(outside) };
	}

	var AFTER = function(stage, s) { return E.STAGES.indexOf(stage) > E.STAGES.indexOf(s); };

	function integrityChecks(project, stage, blocks, add) {
		var work = blocks.WORK || '', notes = blocks.NOTES || '';
		var scope = stage === 'assemble' && work ? splice(work, project) : work + ' ' + notes;
		var gone = staleMaterials(scope, project), gb = staleMaterials(briefText(project.briefs && project.briefs[stage]), project);
		if (gone.length) add('warn', 'stale_material', 'The draft cites ' + gone.join(', ') + ', which ' + (gone.length > 1 ? 'are' : 'is') + ' no longer among the materials'
			+ (stage === 'assemble' ? ' (in the assembled document, including text from approved phases)' : '') + '. Cite a material that is there, or mark the claim “from memory, unverified”.',
			gone.map(function(id) { return { label: id, find: id }; }));
		if (gb.length) add('warn', 'stale_brief', 'This phase’s brief still names ' + gb.join(', ') + ', removed from the materials. Edit the brief (Plan) so the model is not sent to a source that is not there.');
		if (stage === 'publish') {
			var st = staleCitations(project);
			if (st.length) add('warn', 'stale_layers', 'Approved phases still cite removed materials: ' + st.map(function(x) { return x.stage + ' (' + x.where + ': ' + x.ids.join(', ') + ')'; }).join('; ')
				+ '. Reopen each and correct the citation; approval keeps a phase’s text as it was.');
		}
		if (!work) return;
		if (stage === 'commentary') {
			var dipl = approvedWork(project, 'reread') || approvedWork(project, 'transcribe');
			var uq = dipl ? untracedQuotes(work, dipl) : [];
			// a lemma quoted from the normalised or translated text is traced too (Armenicus trial, 2026-12)
			['normalize', 'annotate', 'translate'].forEach(function(s) { var t = approvedWork(project, s); if (t && uq.length) { var left = untracedQuotes(work, t.replace(/<(orig|abbr|sic)\b[\s\S]*?<\/\1>/g, ' ')); uq = uq.filter(function(q) { return left.indexOf(q) >= 0; }); } });
			if (uq.length) add('warn', 'quote_untraced', uq.length + ' quoted reading(s) not found in the approved transcription, normalised text or translation: ' + uq.slice(0, 6).map(function(q) { return '“' + q + '”'; }).join('; ') + '. Quote the text as transcribed, or say where the reading comes from.',
				uq.map(function(q) { return { label: q.slice(0, 20), find: q.slice(0, 30) }; }));
			else if (dipl && /<quote\b/.test(work)) add('ok', 'quote_untraced', 'Every quoted reading occurs in the approved transcription.');
		}
		if (stage === 'assemble') {
			var echo = labelEchoes(splice(work, project));
			if (echo.length) add('warn', 'label_echo', 'Header values that only repeat their label: ' + echo.slice(0, 6).join('; ') + '. Give the real value, or write that the materials do not name it.');
			var old = staleParts(splice(work, project), project);
			if (old.length) add('error', 'stale_part', 'Parts written out in full no longer match their approved stage: ' + old.map(function(o) { return E.INFO[o.stage].label + ' (' + o.ids.slice(0, 4).join(', ') + (o.ids.length > 4 ? '…' : '') + ')'; }).join('; ')
				+ '. Replace each written-out part with <include stage="…"/>, so the document takes the approved text.', old.map(function(o) { return { label: o.ids[0], find: 'xml:id="' + o.ids[0] + '"' }; }));
		}
		// a layer that marks up the transcription's own words (same xml:id) must carry them letter for letter: an accent or letter
		// the transcription does not have means the words were copied from an older transcription
		if (stage === 'annotate' || stage === 'entities') {
			var tsrc = approvedWork(project, 'reread') || approvedWork(project, 'transcribe');
			if (tsrc) {
				var wordsById = function(x) { var m = {}, re = /<w\b[^>]*xml:id="([^"]+)"[^>]*>([\s\S]*?)<\/w>/g, r; while ((r = re.exec(String(x)))) m[r[1]] = plain(String(r[2]).replace(/<(reg|expan|corr)\b[^>]*>[\s\S]*?<\/\1>/g, '')).replace(/\s+/g, ''); return m; };
				var tw0 = wordsById(tsrc), dw = wordsById(work), diff = [];
				Object.keys(dw).forEach(function(id) { if (id in tw0 && tw0[id] !== dw[id]) diff.push({ id: id, have: dw[id], want: tw0[id] }); });
				if (diff.length) add('error', 'word_drift', diff.length + ' word(s) differ from the approved transcription with the same xml:id: ' + diff.slice(0, 8).map(function(d) { return '“' + d.have + '” for “' + d.want + '”'; }).join(', ')
					+ '. Copy each word exactly as the transcription has it; this stage adds markup only.', diff.slice(0, 20).map(function(d) { return { label: d.have, find: 'xml:id="' + d.id + '"' }; }));
				// and its line breaks, numbered as the transcription numbers them
				var lbs = function(x) { return (String(x).match(/<lb\b[^>]*>/g) || []).map(function(t) { var m = /\bn="([^"]*)"/.exec(t); return m ? m[1] : ''; }).join(','); };
				if (/<lb\b/.test(work) && lbs(tsrc) !== lbs(work)) add('error', 'word_drift', 'The line breaks differ from the approved transcription’s (' + (String(tsrc).match(/<lb\b/g) || []).length + ' <lb>, numbered ' + (lbs(tsrc).split(',')[0] || 'none') + '…): copy each <lb/> with its @n where the transcription has it.');
			}
		}
		[['annotate', 'w', 'word token'], ['normalize', 'choice', 'regularisation']].forEach(function(l) {
			if (!AFTER(stage, l[0]) || stage === 'assemble' || stage === 'publish') return;
			// a stage that does not carry the text (translation, notes) has none of the layer's markup, and need not
			if (!/<(w|choice)\b/.test(work) && ['annotate', 'entities'].indexOf(stage) < 0) return;
			// an external apparatus lists readings in <app> and does not carry the base text, so it cannot hold the whole layer
			if (/<app\b/.test(work) && plain(String(work).replace(/<(app|listWit|listApp)\b[\s\S]*?<\/\1>/g, ' ')).length < plain(approvedWork(project, l[0])).length / 2) return;
			var d = layerLoss(work, approvedWork(project, l[0]), l[1]);
			if (d) add('error', 'layer_drift', 'The draft has ' + d.have + ' <' + l[1] + '> where the approved ' + E.INFO[l[0]].label + ' layer has ' + d.want
				+ (d.lost.length ? '. Lost: ' + d.lost.slice(0, 8).map(function(f) { return '“' + f + '”'; }).join(', ') : '')
				+ (d.extra.length ? '. Not in the approved layer: ' + d.extra.slice(0, 8).map(function(f) { return '“' + f + '”'; }).join(', ') : '')
				+ '. This phase should leave each approved ' + l[2] + ' as it was: redraft asking to change only this phase’s markup, or reopen ' + E.INFO[l[0]].label + '.',
				d.lost.concat(d.extra).slice(0, 20).map(function(f) { return { label: f, find: f }; }));
		});
		if (stage === 'annotate') {
			var bt = bracketTokens(work), hs = hyphenSplits(work);
			if (bt.length) add('warn', 'bracket_token', 'Editorial notes tokenised as words: ' + bt.join(', ') + '. They are not words of the text: mark them <gap> or <unclear> in Transcribe, or leave them out of <w>.',
				bt.map(function(b) { return { label: b, find: b }; }));
			if (hs.length) add('warn', 'hyphen_split', 'Words split at a line-break hyphen and annotated as two: ' + hs.slice(0, 8).join(', ') + '. Annotate each as one <w> across the <lb break="no"/>.',
				hs.map(function(h) { return { label: h, find: h.split('-')[1] }; }));
		}
		if (stage === 'transcribe' || stage === 'reread') {
			var bg = bracketGaps(work);
			if (bg.length) add('warn', 'bracket_gap', 'Editorial remarks written as text: ' + bg.slice(0, 6).join(', ') + '. Use <gap reason="illegible"/> or <unclear>, so later phases do not read them as words.',
				bg.map(function(b) { return { label: b, find: b }; }));
			// the sigla of a printed edition ([abc], 〚abc〛, a(bc), underdots): convertible to TEI in one step
			var lb = leidenShorthand(work);
			if (lb.length) add('warn', 'leiden_shorthand', 'Leiden sigla written as text: ' + lb.slice(0, 6).join(', ') + '. Convert them to TEI (<supplied>, <gap>, <del rend="erasure">, <expan>, <unclear>) so later phases read the markup, not the brackets.',
				lb.slice(0, 20).map(function(b) { return { label: b, find: b.split(' ')[0] }; }));
		}
		// each phase re-emits the one before it and adds its own markup: Entities keeps Annotate's lemmas, analyses and punctuation
		if (stage === 'entities') {
			var ann0 = approvedWork(project, 'annotate'), cnt = function(x, re) { return (String(x || '').match(re) || []).length; };
			var lost = [['lemma', /\blemma="/g], ['msd', /\b(msd|pos|ana)="/g], ['<pc>', /<pc\b/g], ['<choice>', /<choice\b/g]].filter(function(k) { return cnt(ann0, k[1]) && cnt(work, k[1]) < cnt(ann0, k[1]); });
			var wid = function(x) { return (String(x || '').match(/<w\b[^>]*xml:id="([^"]+)"/g) || []).map(function(t) { return /xml:id="([^"]+)"/.exec(t)[1]; }); };
			var aid = {}; wid(ann0).forEach(function(i) { aid[i] = 1; });
			var strange = wid(work).filter(function(i) { return !aid[i]; });
			if (ann0 && strange.length) add('error', 'markup_lost', strange.length + ' word id(s) the approved Annotate layer does not have: ' + strange.slice(0, 6).join(', ') + '. Keep each <w> with Annotate\'s xml:id; Translate and Commentary point at them.');
			if (ann0 && lost.length) add('error', 'markup_lost', 'The draft drops markup the approved Annotate layer has: ' + lost.map(function(k) { return k[0] + ' ' + cnt(work, k[1]) + ' of ' + cnt(ann0, k[1]); }).join(', ')
				+ '. Re-emit the annotated text as it is, every <w> with its attributes and every <pc> and <choice>, and add only the entity markup.');
		}
		if (stage === 'normalize') {
			// a word changed from the transcription must say so: <choice><orig>…</orig><reg>…</reg></choice>
			var dsrc = approvedWork(project, 'reread') || approvedWork(project, 'transcribe');
			if (dsrc) {
				// tags inside a word (<abbr><am>ꝯ</am>pilatus</abbr>, <hi rend="initial">H</hi>ic, <lb break="no"/>) join it rather than split it (Armenicus trial, 2026-12)
				var joinWords = function(x) { return String(x).replace(/\s*<lb\b[^>]*break="no"[^>]*\/>\s*/g, '').replace(/<lb\b[^>]*\/>/g, ' ')
					.replace(/<\/?(abbr|am|ex|expan|hi|unclear|g|c|seg|add|del|damage|w|orig|reg|sic|corr|choice)\b[^>]*>/g, ''); };
				// a note with @place (a margin or interlinear note) is text of the witness and is traced like the column; an editor's note is not (Armenicus trial, 2026-12)
				var edNotes = function(x) { return String(x).replace(/<note\b(?![^>]*\splace=)[^>]*>[\s\S]*?<\/note>/g, ' ').replace(/<\/?note\b[^>]*>/g, ' '); };
				var dset = {}; (plain(joinWords(edNotes(dsrc).replace(/<(gap|supplied)\b[\s\S]*?<\/\1>/g, ' '))).match(/[\p{L}\p{M}\d]+/gu) || []).forEach(function(t) { dset[t] = 1; });
				var bare = plain(joinWords(edNotes(work).replace(/<(choice|supplied|gap)\b[\s\S]*?<\/\1>/g, ' ')).replace(/<[^>]*\/>/g, ' '));
				var fold = function(t) { return t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); }, fset = {};
				Object.keys(dset).forEach(function(t) { fset[fold(t)] = 1; });
				var toks = bare.match(/[\p{L}\p{M}\d]+/gu) || [];
				// only where the transcription divides words as the edited text does (not scriptio continua)
				var lined = toks.length && toks.filter(function(t) { return fset[fold(t)]; }).length >= toks.length * 0.7;
				var unm = lined ? uniq(toks.filter(function(t) { return !dset[t]; })) : [];
				// and what <orig>, <abbr> or <sic> gives as the witness's form must be the transcription's
				var origs = lined ? uniq((String(work).match(/<(orig|abbr|sic)\b[^>]*>[\s\S]*?<\/\1>/g) || []).map(function(o) { return plain(joinWords(o)).replace(/\s+/g, ''); }).filter(function(t) { return t && (t.match(/[\p{L}\p{M}\d]+/gu) || []).some(function(x) { return !dset[x]; }); })) : [];
				if (origs.length) add('error', 'orig_untraced', origs.length + ' original form(s) in <orig>, <abbr> or <sic> that the transcription does not have: ' + origs.slice(0, 8).map(function(t) { return '“' + t + '”'; }).join(', ')
					+ '. Give the word exactly as transcribed, letters and accents; the regularised form goes in <reg>.', origs.slice(0, 20).map(function(t) { return { label: t, find: t }; }));
				if (unm.length) add('error', 'unmarked_change', unm.length + ' word form(s) differ from the transcription without <choice>: ' + unm.slice(0, 8).map(function(t) { return '“' + t + '”'; }).join(', ')
					+ '. Record each change as <choice><orig>as transcribed</orig><reg>regularised</reg></choice> (or <abbr>/<expan>, <sic>/<corr>), so a reader can see what the witness has.',
					unm.slice(0, 20).map(function(t) { return { label: t, find: t }; }));
			}
			var ls = longS(work);
			if (ls.inReg.length) add('warn', 'long_s_reg', 'ſ inside <reg>, the regularised form: ' + ls.inReg.slice(0, 6).join(', ') + '. The regularised form has s; ſ belongs in <orig>.');
			if (ls.outside.length) add('warn', 'long_s_left', 'ſ left in running text, outside <choice><orig>: ' + ls.outside.slice(0, 8).join(', ') + '. Regularise each as <choice><orig>ſ…</orig><reg>s…</reg></choice>.',
				ls.outside.slice(0, 20).map(function(t) { return { label: t, find: t }; }));
		}
		if (stage === 'translate') {
			var src = approvedWork(project, 'reread') || approvedWork(project, 'transcribe') || '';
			(E.translations ? E.translations(work) : [{ xml: work, lang: '' }]).forEach(function(t) {
				var sh = copiedShare(t.xml, src);
				if (sh >= 0.3) add('warn', 'copied_column', Math.round(sh * 100) + '% of the translation' + (t.lang ? ' (' + t.lang + ')' : '') + ' repeats the witness word for word, six words or more at a time. '
					+ 'In a bilingual witness this is usually the other column copied, not a translation of this one: redraft from the text the brief names.');
			});
		}
	}

	E.staleMaterials = staleMaterials; E.staleCitations = staleCitations; E.untracedQuotes = untracedQuotes; E.labelEchoes = labelEchoes; E.layerLoss = layerLoss;
	E.bracketTokens = bracketTokens; E.bracketGaps = bracketGaps; E.hyphenSplits = hyphenSplits; E.copiedShare = copiedShare; E.longS = longS; E.integrityChecks = integrityChecks;
})((typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {})));
