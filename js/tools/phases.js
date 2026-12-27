/*
	tools/phases.js - what each phase shows: the checks, the prompt note, the passed-forward note, and prepare.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var adjudicated = late('adjudicated'), alignTranslation = late('alignTranslation'), approvedWork = late('approvedWork'), checkAnnotation = late('checkAnnotation'), checkApparatus = late('checkApparatus'), checkCatalogue = late('checkCatalogue'), checkEntities = late('checkEntities'), compareReadings = late('compareReadings'), discussed = late('discussed'), docKey = late('docKey'), entities = late('entities'), fold = late('fold'), gatherReuse = late('gatherReuse'), gazetteerFrom = late('gazetteerFrom'), inconsistencies = late('inconsistencies'), independentOf = late('independentOf'), lev = late('lev'), lexiconFrom = late('lexiconFrom'), seedAnnotateBaseline = late('seedAnnotateBaseline'), morphTableFromWorks = late('morphTableFromWorks'), htrTextOf = late('htrTextOf'), htrDisagreements = late('htrDisagreements'), mentions = late('mentions'), pct = late('pct'), reuse = late('reuse'), rulesCheck = late('rulesCheck'), scoreRules = late('scoreRules'), strip = late('strip'), stripNotes = late('stripNotes'), unitLengths = late('unitLengths'), units = late('units'), wordsOf = late('wordsOf');

	/*
		The validator's errors in words a curator (or a model redrafting) can act
		on: what is wrong, and the rule TEI has for that parent. libxml reports an
		element out of place as two messages ("Did not expect element item there",
		"Element list has extra content: item"); they are joined into one.
	*/
	var ORDER = {
		list: 'in <list>, an optional <head> comes first, then <item>s; a <label> must be followed directly by its <item>; no <p> or text between items',
		div: 'in <div>, <head> comes first, before any <p>, <ab> or <list>; nothing but <div>s may follow a nested <div>',
		listBibl: 'in <listBibl>, <head> comes first, then <bibl>/<biblStruct>',
		msDesc: 'in <msDesc>, <msIdentifier> comes first, then msContents, physDesc, history, additional, in that order',
		physDesc: 'in <physDesc>, either prose <p>s or the structured parts (objectDesc, handDesc, decoDesc …), not both',
		p: '<p> cannot hold <p>, <div>, <ab> or <head>; close the paragraph first',
		ab: '<ab> cannot hold <p>, <div> or <head>'
	};
	// the same error at many lines is one entry, 'N× (first at line L)', so five shown are five different problems
	X.groupSame = groupSame;
	function groupSame(list, keyOf, lineOf) {
		var by = {}, out = [];
		list.forEach(function(e) {
			var k = keyOf(e), g = by[k];
			if (!g) { g = by[k] = Object.assign({}, e, { count: 0, lines: [] }); out.push(g); }
			g.count++; if (lineOf(e)) g.lines.push(lineOf(e));
		});
		out.forEach(function(g) { g.times = g.count > 1 ? ' (' + g.count + '×' + (g.lines.length ? '; first at line ' + g.lines[0] + (g.lines.length > 1 ? ', also ' + g.lines.slice(1, 4).join(', ') + (g.lines.length > 4 ? ' …' : '') : '') : '') + ')' : ''; });
		out.more = out.length > 5;
		return out;
	}
	function plainErrors(errors) {
		var out = [], seen = {};
		(errors || []).forEach(function(e) {
			var m = String(e.message || ''), r, plain = m, parent = '';
			if ((r = /Element (\w+) has extra content: (\w+)/.exec(m))) { parent = r[1]; plain = '<' + r[2] + '> is not allowed at this point inside <' + r[1] + '>'; }
			else if ((r = /Did not expect element (\w+) there/.exec(m))) plain = '<' + r[1] + '> is out of place here';
			else if ((r = /Expecting element (\w+), got (\w+)/.exec(m))) plain = '<' + r[1] + '> is required here, before <' + r[2] + '>';
			else if ((r = /Element (\w+) failed to validate content/.exec(m))) { parent = r[1]; plain = 'the contents of <' + r[1] + '> are not in an order TEI allows'; }
			else if ((r = /Opening and ending tag mismatch: (\w+) line \d+ and (\w+)/.exec(m))) plain = '<' + r[1] + '> is never closed before </' + r[2] + '>';
			else if ((r = /Invalid attribute ([\w:.-]+) for element (\w+)/.exec(m))) plain = 'TEI has no @' + r[1] + ' on <' + r[2] + '>';
			else if ((r = /Element (\w+) is not declared/.exec(m))) plain = '<' + r[1] + '> is not a TEI element';
			if (parent && ORDER[parent]) plain += ' (' + ORDER[parent] + ')';
			// the "out of place" message only repeats the "extra content" one beside it
			var key = /out of place/.test(plain) ? plain.replace(' is out of place here', '') : '';
			if (key && out.some(function(o) { return o.plain.indexOf(key + ' is not allowed') === 0 && o.workLine === e.workLine; })) return;
			if (seen[plain + e.workLine]) return;
			seen[plain + e.workLine] = 1;
			out.push({ plain: plain, workLine: e.workLine, text: e.text, message: m });
		});
		// drop an "out of place" line when its "not allowed inside" partner came after it
		return out.filter(function(o) { var k = /^(<\w+>) is out of place here$/.exec(o.plain); return !k || !out.some(function(x) { return x !== o && x.plain.indexOf(k[1] + ' is not allowed') === 0; }); });
	}
	X.plainErrors = plainErrors;

	function checks(project, stage, blocks, add) {
		var work = blocks.WORK || '';
		var T = project.tools || {};
		if (work && X.checksFor && X.checksFor[stage]) X.checksFor[stage](project, work, add, T, blocks);

		var pv = (project.validations || {})[stage];
		if (stage !== 'assemble' && work && pv && String(pv.key).indexOf(docKey(work) + (typeof T3ED !== 'undefined' && T3ED.PHASE_TEI_VERSION || '')) === 0) {
			var pvAgainst = pv.schema === 'edition' ? 'the edition’s own schema (TEI P5 narrowed to its approved ODD)' : 'generic TEI P5 (tei_all)';
			if (pv.valid) add('ok', 'tei', 'Valid against ' + pvAgainst + ', as a standalone phase document.' + (pv.schema === 'edition' ? '' : ' This does not test the edition’s own schema, which is checked separately.'));
			else {
				// an attribute TEI does not define (<gap reason-needed="">): offer to remove it
				var ia = pv.errors.map(function(e) { return /Invalid attribute ([\w:.-]+) for element ([\w:.-]+)/.exec(e.message); }).filter(Boolean)[0];
				var grouped = groupSame(plainErrors(pv.errors), function(e) { return e.plain; }, function(e) { return e.workLine; }), shown = grouped.slice(0, 5);
				var at = shown.filter(function(e) { return e.workLine; }).map(function(e) { return { label: 'line ' + e.workLine, line: e.workLine, find: e.text }; });
				if (ia) at.unshift({ label: '@' + ia[1], find: ia[1] + '="' });
				add('error', 'tei', 'Not valid against ' + pvAgainst + ' (as a standalone phase document): ' + shown.map(function(e) { return (e.workLine ? 'line ' + e.workLine + ': ' : '') + e.plain + e.times; }).join('; ') + (grouped.more ? ' …' : ''),
					at.length ? at : null,
					ia ? { label: 'Remove @' + ia[1] + ' from <' + ia[2] + '>', re: '(<' + ia[2] + '\\b[^>]*?)\\s+' + ia[1].replace(/\./g, '\\.') + '="[^"]*"', to: '$1' } : null);
			}
		}
		// the front matter is what ships, so Publish, like Assemble, waits for the validator (Approve runs it)
		else if (stage === 'publish' && work) add('error', 'tei_pending', 'Not yet validated against generic TEI P5 (tei_all). Approve runs the validation first; or use “Validate against TEI P5”.');

		if (stage === 'assemble' && work && typeof T3ED !== 'undefined') {
			var doc;
			try { doc = T3ED.addGlyphs(T3ED.splice(work, project), project); } catch (e) { doc = work; }
			var rs = rulesCheck(doc);
			if (rs.length) add('warn', 'rules', 'Edition rules: ' + rs.map(function(r) { return r.msg; }).join(' '));
			else add('ok', 'rules', 'Passes the edition rules (header, dates, reasons, lemmas, witnesses).');
			// what the reading edition cannot show (opm's coverage lesson): markup that vanishes, or shows only as plain text
			if (typeof T3PUB !== 'undefined' && T3PUB.displayGapsText) {
				var dg = T3PUB.displayGapsText(doc);
				if (dg.lost.length) add('warn', 'display', 'The reading edition shows nothing for: ' + dg.lost.join(', ') + '. Give them text in the TEI, or ask for a display rule.');
				if (dg.plain.length) add('ok', 'display', 'Shown in the reading edition as plain text, with no display of their own: ' + dg.plain.join(', ') + '.');
			}
			var v = project.validation;
			if (v && String(v.key).indexOf(docKey(doc)) === 0 && /^(:odd.*)?$/.test(String(v.key).slice(String(docKey(doc)).length))) {
				var against = v.schema === 'edition' ? 'the edition’s own schema (TEI P5 narrowed to its approved ODD)' : 'generic TEI P5 (tei_all)';
				if (v.valid) add('ok', 'tei', 'Valid against ' + against + '.' + (v.schema === 'edition' ? '' : ' This does not test the edition’s own schema, which is checked separately.'));
				else {
					// errors inside an included stage can only be fixed there, so say which
					var src = T3ED.spliceSources ? T3ED.spliceSources(work, project) : [];
					var from = function(e) {
							// blame an included phase only when its own WORK holds an element the error names; otherwise the markup is this draft's
							var names = String(e.message).match(/\b[a-z][A-Za-z]*\b/g) || [];
							var r = e.line && src.filter(function(x) { return e.line >= x.from && e.line <= x.to; })[0];
							var w = r && approvedWork(project, r.stage);
							var held = w ? names.filter(function(nm) { return new RegExp('<' + nm + '[\\s/>]').test(w); }) : [];
							return held.length ? ' (from the approved ' + r.stage + ' output, which contains <' + held[0] + '>; reopen ' + r.stage + ' to fix it)' : ' (in this Assemble draft)';
						};
						var docLines = String(doc).split('\n');
						var vg = groupSame(v.errors, function(e) { return e.message; }, function(e) { return e.line; });
						var near = function(e) { var l = e.line && docLines[e.line - 1]; return l ? ' [' + l.trim().slice(0, 100) + ']' : ''; };
						add('error', 'tei', 'Not valid against ' + against + ': ' + vg.slice(0, 5).map(function(e) { return (e.line ? 'line ' + e.line + near(e) : 'the document') + from(e) + ': ' + e.message + e.times; }).join('; ') + (vg.length > 5 ? ' …' : ''));
				}
			}
			// approval waits for the validator: Approve runs it, so this clears itself when the button is pressed
			else add('error', 'tei_pending', 'Not yet validated against generic TEI P5 (tei_all). Approve runs the validation first; or use “Validate against TEI P5”.');
		}
	}

	function prompt(project, stage, opts) {
		opts = opts || {};
		var T = project.tools || {};
		if (stage === 'reread' && opts.independent) {
			var first = approvedWork(project, 'transcribe');
			if (!first) return '';
			var cmp = compareReadings(first, opts.independent);
			if (!cmp.rows.length) return '';
			return '# Where the two readings differ (found by THREAD3 without a model)\n\n'
				+ 'Character error rate between them: ' + pct(cmp.cer) + '. Adjudicate every line listed in DECISIONS, starting each entry with the line\'s id exactly as shown here (e.g. "line a.1:"), not a label of your own.\n\n'
				+ cmp.rows.map(function(r) { return '- line ' + r.n + ' [' + r.kind + ': ' + X.KIND[r.kind] + '] transcription: ' + (r.a || '(none)') + ' | independent: ' + (r.b || '(none)') + X.lineCheckNote(r, opts.lineReads); }).join('\n')
				+ (opts.lineReads && Object.keys(opts.lineReads).length ? '\n\nA "line crop read blind" is a third reading of that line from its crop alone, made without either candidate: weigh it as an independent witness to the ink, not as a verdict, and say in DECISIONS where you depart from it.' : '');
		}
		if (stage === 'reread') {
			var htrW = htrTextOf(project), vlmW = approvedWork(project, 'transcribe');
			if (htrW && vlmW && htrW !== vlmW) {
				var hd = htrDisagreements(htrW, vlmW);
				if (hd.rows.length) {
					var show = hd.rows.filter(function(r) { return r.kind === 'overnormalized' || r.kind === 'guess'; });
					return '# HTR transcription vs model reading (found by THREAD3 without a model)\n\n'
						+ 'A specialist HTR transcription of this witness (from a layout import) and the approved model transcription differ on ' + hd.rows.length + ' line(s) (character error rate ' + pct(hd.cer) + '). '
						+ (show.length ? 'Lines needing adjudication first:\n' + show.slice(0, 20).map(function(r) { return '- line ' + r.n + ' [' + (r.kind === 'overnormalized' ? 'over-normalized' : 'possible guess') + ']: HTR “' + String(r.htr).slice(0, 60) + '” | model “' + String(r.vlm).slice(0, 60) + '”'; }).join('\n') + '\n\n' : '')
						+ 'Where the model reading only normalizes what the HTR keeps (accents, case, abbreviations, letterforms), keep the HTR diplomatic form in Transcribe — normalization belongs to the Normalize stage. Where the model reads fluently through a place the HTR marks damaged or low-confidence, do not present the fluent reading as text: mark it cert="low" or unclear and settle it from the image. Discuss each listed line in DECISIONS, starting with its id.';
				}
			}
		}
		if (stage === 'normalize' && (project.rules || []).length) {
			var live = project.rules.filter(function(r) { return r.on !== false; });
			if (!live.length) return '';
			return '# The editor’s rule ledger\n\nApply these regularisations wherever they match (each is a regular expression on one word), and encode each with <choice><orig/><reg/></choice>. Do not regularise anything else unless the standards require it, and list any such case in NOTES.\n\n'
				+ live.map(function(r) { return '- /' + r.find + '/ → ' + r.replace + (r.note ? '  (' + r.note + ')' : ''); }).join('\n');
		}
		if (stage === 'annotate' && T.lexicon) {
			var norm = approvedWork(project, 'normalize'), forms = {};
			wordsOf(strip(stripNotes(norm))).forEach(function(w) { var e = T.lexicon[fold(w)]; if (e) forms[w] = Object.keys(e).map(function(k) { return k.replace('|', ' '); }); });
			var ks = Object.keys(forms);
			if (!ks.length) return '';
			var head = '# Lemmas from editions approved before (a lexicon, not a rule)\n\n';
			var seed = null;
			try { seed = seedAnnotateBaseline(norm, T.lexicon); } catch (e) { seed = null; }
			if (seed && seed.total) {
				head += 'A deterministic baseline (THREAD3 without a model) pre-annotates ' + seed.seeded + ' of ' + seed.total + ' word(s) whose form has exactly one known lemma: keep those lemmas unless the context clearly requires another. ';
				if (seed.ambiguous.length) head += seed.ambiguous.length + ' form(s) are ambiguous in the lexicon (' + seed.ambiguous.slice(0, 20).map(function(x) { return x.form + ': ' + x.options.join(' / '); }).join('; ') + (seed.ambiguous.length > 20 ? '; …' : '') + '): decide them from the context, and keep cert="low" on any you are still unsure of. ';
				if (seed.unseen.length) head += seed.unseen.length + ' form(s) are unseen in earlier editions (' + seed.unseen.slice(0, 20).join(', ') + (seed.unseen.length > 20 ? ', …' : '') + '): annotate them afresh, marking cert="low" where unsure. ';
				head += '\n\n';
			}
			return head + ks.slice(0, 300).map(function(w) { return '- ' + w + ': ' + forms[w].join('; '); }).join('\n');
		}
		if (stage === 'entities' && T.gazetteer) {
			var norm2 = approvedWork(project, 'annotate') || approvedWork(project, 'normalize'), hits = {};
			wordsOf(strip(stripNotes(norm2))).forEach(function(w) { var e = T.gazetteer[fold(w)]; if (e) hits[w] = Object.keys(e); });
			var hk = Object.keys(hits);
			if (!hk.length) return '';
			return '# Names tagged in editions approved before (a gazetteer)\n\n' + hk.map(function(w) { return '- ' + w + ': ' + hits[w].join('; '); }).join('\n');
		}
		if (stage === 'translate') {
			var srcT = approvedWork(project, 'normalize');
			var ul = srcT ? unitLengths(srcT) : null;
			if (!ul || !ul.order.length) return '';
			return '# The units to translate (found by THREAD3 without a model)\n\n'
				+ 'Translate each unit below as one unit with the same n, in this order: no unit dropped, merged, split or added. '
				+ 'After you reply, each unit’s length is compared with its source’s (Gale–Church), so a unit far longer or shorter than the others in proportion is reported. '
				+ 'Lengths are letters in the source, without spaces.\n\n'
				+ ul.order.map(function(k) { return '- ' + k + ': ' + ul.len[k]; }).join('\n');
		}
		if (stage === 'parallels' && T.reuse && T.reuse.hits && T.reuse.hits.length) {
			var prof = T.reuse.profile ? ' (fusion profile: ' + T.reuse.profile + ')' : '';
			return '# Text-reuse candidates (found by THREAD3 without a model' + prof + ')\n\nPassages in the texts THREAD3 holds that match this text across lexical, lemma, quotation, rare-word, sound, edit-distance or translation channels, strongest first. Discuss each that is a real parallel, citing it as found here, and say briefly why the others are not.\n\n'
				+ T.reuse.hits.slice(0, 15).map(function(h) {
					var ch = h.channels && h.channels.length ? '; channels: ' + h.channels.join(', ') : '';
					return '- ' + h.source + ' ~ ' + h.target + (h.label ? ' (' + h.label + ')' : '') + ': ' + h.shared.join(', ') + ' [score ' + h.score + ch + ']';
				}).join('\n');
		}
		return '';
	}

	// the summary shown in the guide panel, as HTML
	function note(project, stage, work) {
		var T = project.tools || {};
		if (stage === 'reread') {
			var first = approvedWork(project, 'transcribe'), indep = independentOf(project);
			var htrLine = '';
			var htrWn = htrTextOf(project);
			if (first && htrWn && htrWn !== first) {
				var hdn = htrDisagreements(htrWn, first);
				var ovn = hdn.rows.filter(function(r) { return r.kind === 'overnormalized'; }).length;
				var gun = hdn.rows.filter(function(r) { return r.kind === 'guess'; }).length;
				if (ovn || gun) htrLine = ' Against the HTR transcription: ' + ovn + ' over-normalized line(s), ' + gun + ' possible guess(es) at damaged places.';
			}
			if (!first) return '';
			if (!indep) return 'When the model drafts this phase it first makes a blind second reading; THREAD3 then lists every line where the two differ, sorted into reading, smoothing, damage and layout differences.' + htrLine;
			var c = compareReadings(first, indep);
			var k = { A: 0, B: 0, C: 0, D: 0 };
			c.rows.forEach(function(r) { k[r.kind]++; });
			return 'The two readings differ on ' + c.rows.length + ' of ' + c.lines + ' lines (character error rate ' + pct(c.cer) + '): '
				+ k.A + ' reading, ' + k.B + ' smoothing, ' + k.C + ' damage or doubt, ' + k.D + ' layout differences.' + htrLine;
		}
		if (stage === 'normalize') {
			var n = (project.rules || []).length;
			return n ? 'The rule ledger has ' + n + ' rule(s). They go to the model, and the draft is checked against them.'
				: 'No rules in the ledger yet. Approve a normalized text, or use “Learn rules from this text”, and the regularisations become rules for the next witness.';
		}
		if (stage === 'annotate') return T.lexicon ? 'Lexicon from earlier approved editions: ' + Object.keys(T.lexicon).length + ' form(s).' + (T.morphTable ? ' Morphology tables: ' + Object.keys(T.morphTable).length + ' form(s) with known analyses.' : '') : '';
		if (stage === 'entities') return T.gazetteer ? 'Gazetteer from earlier approved editions: ' + Object.keys(T.gazetteer).length + ' name form(s).' : '';
		if (stage === 'translate') return 'Each translation unit is checked for length against its unit in the source text (Gale–Church), and its words are aligned with the source’s.';
		if (stage === 'parallels') return T.reuse ? 'Text-reuse search over ' + T.reuse.corpus + ' passage(s) THREAD3 holds'
			+ (T.reuse.sources && T.reuse.sources.length ? ' (' + T.reuse.sources.slice(0, 8).join('; ') + (T.reuse.sources.length > 8 ? '; …' : '') + ')' : '')
			+ ': ' + T.reuse.hits.length + ' candidate(s)'
			+ (T.reuse.profile ? ' [profile: ' + T.reuse.profile + (T.reuse.channels && T.reuse.channels.length ? '; channels: ' + T.reuse.channels.join(', ') : '') + ']' : '')
			+ '. Texts not supplied as materials or held in your other projects are not searched; add a material or import Tesserae results to search them.' : 'Searching the texts THREAD3 holds for reuse…';
		if (stage === 'apparatus') return 'Witnesses are checked for consistency, and readings against the deterministic alignment.';
		if (stage === 'assemble') {
			var v = project.validation;
			// a result belongs to the document it was run on; a newer draft has none yet
			if (v && work != null) {
				var doc; try { doc = T3ED.addGlyphs(T3ED.splice(work, project), project); } catch (e) { doc = work; }
				if (v.key !== docKey(doc)) return 'This draft has not been validated against TEI P5 yet (the last result was for an earlier draft). It runs before approval, or on request.';
			}
			return v ? (v.valid ? 'Last validation against TEI P5: valid.' : 'Last validation against TEI P5: ' + v.errors.length + ' error(s).') : 'Edition rules are checked as you edit; validation against TEI P5 runs on request.';
		}
		return '';
	}

	/*
		The data a phase's tools need from outside the project. ctx gives
		{ projects: [other projects], db, v11n }. Resolves to project.tools.
	*/
	function prepare(project, stage, ctx) {
		ctx = ctx || {};
		project.tools = project.tools || {};
		var others = (ctx.projects || []).filter(function(p) { return p.id !== project.id; });
		if (stage === 'annotate') { var annWorks = others.map(function(p) { return approvedWork(p, 'annotate'); }).filter(Boolean); project.tools.lexicon = lexiconFrom(annWorks); project.tools.morphTable = morphTableFromWorks(annWorks); }
		// Reread: the word forms of earlier approved transcriptions in the same language (Exscriptor's corpus lexicon):
		// a form none of them has is a place to look at the image, not an error
		if (stage === 'reread') {
			var lang = String(project.item && project.item.language || '').toLowerCase(), forms = {};
			others.filter(function(p) { return String(p.item && p.item.language || '').toLowerCase() === lang; }).forEach(function(p) {
				var w = approvedWork(p, 'reread') || approvedWork(p, 'transcribe');
				if (w) X.wordsOf(X.strip(X.stripNotes(w))).forEach(function(t) { forms[X.fold(t)] = (forms[X.fold(t)] || 0) + 1; });
			});
			project.tools.forms = forms;
		}
		if (stage === 'entities') project.tools.gazetteer = gazetteerFrom(others.map(function(p) { return approvedWork(p, 'entities'); }).filter(Boolean));
		if (stage === 'parallels') return gatherReuse(project, ctx.projects).then(function(r) { if (r) project.tools.reuse = r; return project.tools; });
		return Promise.resolve(project.tools);
	}

	X.checks = checks; X.prompt = prompt; X.note = note; X.prepare = prepare;
})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
