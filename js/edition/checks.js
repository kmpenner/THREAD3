/*
	edition/checks.js - the checks a cycle's blocks must pass, by axis.
	Part of T3ED (thread3-edition.js); the approval sheet and the line,
	ink and recall helpers are in checks-lines.js.
*/
(function(E) {
	var STAGES = E.STAGES, FRAME = E.FRAME, MODEL_CREDIT = E.MODEL_CREDIT, PUBLISH_FORMATS = E.PUBLISH_FORMATS;   // constants, from parts loaded earlier
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), pageKey = late('pageKey'), attr = late('attr'), chatResidue = late('chatResidue'), checkXML = late('checkXML'), columnsByPage = late('columnsByPage'), creditText = late('creditText'), grossly = late('grossly'), idProblems = late('idProblems'), inkCheck = late('inkCheck'), layoutLines = late('layoutLines'), lineMeasures = late('lineMeasures'), linesByPage = late('linesByPage'), lowConfidence = late('lowConfidence'), mainBlocks = late('mainBlocks'), misplacedElements = late('misplacedElements'), nearName = late('nearName'), notesLineCounts = late('notesLineCounts'), oddCheck = late('oddCheck'), oddConstraints = late('oddConstraints'), oddModuleProblems = late('oddModuleProblems'), oddRules = late('oddRules'), parseJSON = late('parseJSON'), parseXML = late('parseXML'), readBlock = late('readBlock'), recallCheck = late('recallCheck'), renditions = late('renditions'), repeatedRun = late('repeatedRun'), runawayRepeat = late('runawayRepeat'), rootLang = late('rootLang'), runSchematron = late('runSchematron'), splice = late('splice'), status = late('status'), textInElementOnly = late('textInElementOnly'), unsourcedNotes = late('unsourcedNotes'), wordsNotInWitness = late('wordsNotInWitness'), xmlErrContext = late('xmlErrContext'), siglumCheck = late('siglumCheck'), constituteChecks = late('constituteChecks'), reviewChecks = late('reviewChecks'), secondReaderModel = late('secondReaderModel'), family = late('family'), phaseModel = late('phaseModel');

	/*
		Every check returns {level: 'error'|'warn'|'ok', code, msg}. Errors are
		things a curator must fix before approving (malformed XML, a block the
		next phase needs); warnings are the benchmark's evidence checks.
	*/
	/*
		Sigla authority lists (E.authorities): any number, for any tradition,
		each { name, manuscripts: [{ siglum, alt?, shelfmark, name }] }, loaded
		by the page from data files. Orient's witness_siglum is checked against
		the entry whose shelfmark matches witness_shelfmark. A witness no list
		knows is not checked.
	*/
	E.authorities = E.authorities || [];   // the same array is T3ED.authorities: push lists into it, do not replace it
	/*
		The five axes on which Strutz (JOHD 2026) judges LLM-made TEI. Each
		check code belongs to one, so the report can say which kind of
		safeguard caught what.
	*/
	var AXES = [
		['syntax', 'Syntactic validity'], ['fidelity', 'Source fidelity'], ['schema', 'Schema compliance'],
		['structure', 'Structural fidelity'], ['semantic', 'Semantic recognition']
	];
	var AXIS_OF = {};
	var AXIS_CODES = {
		syntax: 'greek_unicode xml json shape dup_ids ids dangling sameas_multi residue repeated runaway_repeat spacing css_in_work truncated',
		fidelity: 'barely_read hebrew_pointing script_mix greek_sigma lacuna_fit literal_tag ink_lines ink_lines_far line_count line_per_column line_measure page_all_gap blank_lines page_twice recalled words_not_in_witness unsupported_reading missed_variant silent_witness bracket_gap leiden_shorthand bracket_token hyphen_split long_s_left long_s_reg copied_column quote_untraced label_echo stale_part baseline unverifiable unverified unknown_word align_added align_omitted align_possible invented_parsing overnormalized htr_guess htr_checked alignment_coverage alignment siglum single_witness low_conf paratext reading_order midrash_marks_left htr_unchanged recall_only same_family_reader reference_checkable decision_unlanded page_join_dup cropped_edge',
		schema: 'glyph_schema glyph_ref odd odd_constraint odd_constraints odd_elements odd_epidoc odd_missing odd_modules odd_required odd_unchecked odd_unknown odd_values renditions formats formats_dropped msdesc_fields catalogue_ktiv_date schema missing missing_units status',
		structure: 'sense_orphan sense_count gloss_shape gloss_orphan gloss_count not_witness_text constitution_shape constitute_unit_missing constitute_lemma constitute_no_reason unmarked_conjecture conjecture_unsigned constitution stemma_nodes review_shape review_stage review_open review_accept_reason review_fixed_unchanged review not_reviewed word_drift markup_lost unmarked_change orig_untraced unexpanded interpreted identical_readings undeclared_witness witness_twice two_lemmas unused_witness witnesses front no_introduction introduction_thin no_bibliography misplaced spec no_edition stray_text bare_text layer_drift stale_layers stale_material stale_brief stale_upstream need_materials not_applicable request',
		semantic: 'lemma_spelling unlinked_reference unresolvable_reference claim_evidence com_lemma com_no_notes com_target commentary parallel_type decision_voice hedge language_conflict same_language ref_unchecked model_credit unearned_confidence unsourced unsourced_com'
	};
	Object.keys(AXIS_CODES).forEach(function(a) { AXIS_CODES[a].split(' ').forEach(function(c) { AXIS_OF[c] = a; }); });
	function checkAxis(code) { return AXIS_OF[code] || (/^odd_/.test(code) ? 'schema' : /^stale_/.test(code) ? 'structure' : null); }
	function axisCounts(checks) { var n = {}; AXES.forEach(function(a) { n[a[0]] = 0; }); (checks || []).forEach(function(k) { var a = k.level !== 'ok' && checkAxis(k.code); if (a) n[a]++; }); return n; }

	/*
		Written lines with nothing on them, by page: no letters and no <gap>,
		<space> or <figure> to say why. Against `first` (Transcribe, for a Reread)
		a line holding under a third of its letters counts too, on pages where
		both have the same number of lines.
	*/
	function blankLines(work, first) {
		function read(x) {
			var out = {};
			String(x || '').replace(/<note\b[^>]*\/>|<note\b[\s\S]*?<\/note>|<!--[\s\S]*?-->/g, '').split(/(?=<pb\b)/).forEach(function(part) {
				var m = /^<pb\b[^>]*\sn="([^"]*)"/.exec(part), k = m ? m[1] : '';
				var ls = part.split(/(?=<lb\b)/).filter(function(l) { return /^<lb\b/.test(l); }).map(function(l) {
					var n = /^<lb\b[^>]*\sn="([^"]*)"/.exec(l);
					return { n: n ? n[1] : '', len: (l.replace(/<[^>]*>/g, '').match(/[\p{L}\p{N}]/gu) || []).length, why: /<(gap|space|figure)\b/.test(l) };
				});
				if (ls.length) out[k] = (out[k] || []).concat(ls);
			});
			return out;
		}
		var now = read(work), was = first ? read(first) : {};
		return Object.keys(now).map(function(k) {
			var ls = now[k], old = was[k] && was[k].length === ls.length ? was[k] : null, short = 0, hit = [];
			ls.forEach(function(l, i) {
				if (l.why) return;
				var scrap = l.len && old && old[i].len >= 10 && l.len < old[i].len / 3;
				if (scrap) short++;
				if (!l.len || scrap) hit.push(l.n || String(i + 1));
			});
			return { page: k, total: ls.length, short: short, lines: hit };
		}).filter(function(p) { return p.lines.length; });
	}

	/*
		Pages the model hardly read: at least half their lines have no letter it
		vouches for (all <gap>, <unclear> or a "[line not transcribed]"), or are
		left open with an ellipsis. From the IDG transcription trials, where small
		models returned well-formed TEI that said nothing.
	*/
	function barelyRead(work) {
		var out = [];
		String(work || '').replace(/<note\b[^>]*\/>|<note\b[\s\S]*?<\/note>|<!--[\s\S]*?-->/g, '').split(/(?=<pb\b)/).forEach(function(part) {
			var m = /^<pb\b[^>]*\sn="([^"]*)"/.exec(part), total = 0, hit = 0;
			part.split(/<lb\b/).slice(1).forEach(function(l) {
				l = l.replace(/^[^>]*>/, '');
				if (/<(space|figure)\b/.test(l)) return;
				total++;
				var open = /…|\.\.\./.test(l.replace(/<[^>]*>/g, ''));
				var sure = l.replace(/<unclear\b[^>]*\/>/g, '').replace(/<unclear\b[\s\S]*?<\/unclear>/g, '').replace(/<[^>]*>/g, '').replace(/\[[^\]]*\]/g, '');
				if (open || !/[\p{L}\p{N}]/u.test(sure)) hit++;
			});
			if (total) out.push({ page: m ? m[1] : '', total: total, unread: hit });
		});
		return out;
	}

	// Never ask for recall where the bench says recall fails (model-routing plan R2):
	// catalogue facts, witness readings and patristic citations from memory score at
	// medians of 35/16/10 in editio-bench v2.1. Warn when the phase's evidence was not supplied.
	function recallOnlyCheck(project, stage, add) {
		var mats = (project && project.materials) || [], supplied = false, tail = '';
		if (stage === 'catalogue') {
			supplied = mats.some(function(m) { return m && (m.text || m.sha || (m.urls && m.urls.length) || (m.images && m.images.length)); });
			tail = 'supply a catalogue record or page images';
		} else if (stage === 'apparatus') {
			supplied = !!approvedWork(project, 'collate') || ((((project.baseline || {}).witnesses) || []).length >= 2);
			tail = 'supply the collation or a baseline of two or more witnesses';
		} else {
			supplied = mats.some(function(m) { return m && /parallel|tesserae|corpus|citation/i.test(String(m.label || '') + ' ' + String(m.kind || '') + ' ' + String(m.provenance || '')); })
				|| (project.requests || []).some(function(r) { return r.stage === 'parallels' && r.status === 'fulfilled' && r.material; });
			tail = 'supply a parallel corpus or the cited texts as materials';
		}
		if (!supplied) add('warn', 'recall_only', 'editio-bench v2.1: models recall witness readings at a median 16/100 and patristic citations at 10/100; ' + tail + ' instead of asking for them from memory.');
	}
	function check(project, stage, blocks) {
		var out = [];
		// at: places in WORK the editor can jump to, [{ label, find }], find being text to look for
		function add(level, code, msg, at, fix) { var c = { level: level, code: code, msg: msg }; if (at && at.length) c.at = at.slice(0, 12); if (fix) c.fix = fix; out.push(c); }
		var st = status(blocks);
		if (['done', 'need_materials', 'not_applicable'].indexOf(st) < 0)
			add('warn', 'status', 'No STATUS of done / need_materials / not_applicable.');
		// DECISIONS are the model's proposals: a line that speaks for the editor, or claims a check no one made, needs the editor's eye
		var dec = String(blocks.DECISIONS || '').split(/\n/).filter(function(l) {
			return /\b(confirmed by eye|checked by eye|verified by eye|editor(?:'s|’s)? instruction followed|as the editor (?:instructed|confirmed|decided)|editor (?:confirmed|approved|adopted|decided)|^\s*[-*]?\s*adopted\b)/i.test(l);
		});
		if (dec.length) add('warn', 'decision_voice', 'DECISIONS that speak for you or claim a check no one made: ' + dec.slice(0, 4).map(function(l) { return '“' + l.trim().slice(0, 70) + '”'; }).join('; ')
			+ '. They are the model’s proposals: reword them, or tick this if they are true.');
		if (st === 'need_materials')
			add('warn', 'need_materials', 'The model says it cannot do this phase without the materials it requested'
				+ (function() { var o = (project.requests || []).filter(function(r) { return r.status === 'open' && (r.stage === stage || (r.also || []).indexOf(stage) >= 0); }); return o.length ? ' (' + o.map(function(r) { return r.id + ': ' + r.need; }).join('; ') + ')' : ''; })()
				+ '. Supply or decline each in Materials, then draft again.');
		if (blocks.IDENTIFICATION && /^unchanged\.?$/i.test(String(blocks.IDENTIFICATION).trim()))
			add(project.identification ? 'ok' : 'warn', 'id_unchanged', project.identification
				? 'IDENTIFICATION is "unchanged": the identification approved earlier is kept as it is.'
				: 'IDENTIFICATION is "unchanged", but there is no earlier identification to keep. Redraft asking for the full IDENTIFICATION block.');
		var oneWit = stage === 'collate' && (String(blocks.WORK || '').match(/<witness\b/g) || []).length < 2 && !/<app\b/.test(String(blocks.WORK || ''));
		if (st === 'not_applicable')
			add('warn', 'not_applicable', 'The model judges this phase not applicable' + (oneWit ? ': the project has one witness, so there are no variants to compare' : '')
				+ '. Approving records it as skipped' + (oneWit ? ' (Apparatus too, unless you add a second witness)' : '') + '.');

		// one shape table (core.js BLOCK_SHAPES) for prompt, checker and repair
		['REQUESTS', 'PLAN CHANGES', 'IDENTIFICATION', 'BRIEFS'].forEach(function(name) {
			if (!blocks[name]) return;
			var r = readBlock(name, blocks[name]);
			if (r.error) add('error', 'json', name + ': ' + r.error);
			else if (r.repaired != null) { var c = { level: 'error', code: 'shape', msg: name + ': not in the expected shape, but THREAD3 can repair it without guessing. Review the repair and apply it.', block: name, repaired: r.repaired }; out.push(c); }
		});

		if (st === 'done') {
			mainBlocks(stage).forEach(function(b) {
				if (b === 'DECISIONS' || b === 'TAGSET' || (stage === 'plan' && b !== 'BRIEFS')) return;
				if (!blocks[b]) add('error', 'missing', b + ' block missing.');
			});
			if (['normalize', 'annotate', 'entities', 'translate'].indexOf(stage) >= 0 && blocks.WORK) {
				var upStage = (E.inputsFor(project, stage).stages || []).filter(function(u) { var a = E.approved(project, u); return a && a.WORK; })[0];
				if (upStage) {
					var unitIds = function(w) { var out = [], m, re = /<(?:ab|seg)\b[^>]*\bn\s*=\s*["']([^"']+)["']/gi; while ((m = re.exec(w))) out.push(m[1]); return out; };
					var upIds = unitIds(E.approved(project, upStage).WORK), curSet = new Set(unitIds(blocks.WORK));
					var dropped = upIds.filter(function(id) { return !curSet.has(id); });
					if (upIds.length && dropped.length) add('error', 'missing_units', 'Missing ' + dropped.length + ' unit(s) from ' + upStage + ': ' + dropped.slice(0, 12).join(', ') + (dropped.length > 12 ? '…' : '') + '.');
				}
			}
		}

		// Plan reports, per claim still to verify, what the materials show for it
		if (stage === 'plan') {
			var unv = late('unverifiedClaims')(blocks.IDENTIFICATION || project.identification), nt = String(blocks.NOTES || '').toLowerCase();
			var silent = unv.filter(function(k) { return nt.indexOf(k.toLowerCase()) < 0; });
			if (silent.length) add('warn', 'claim_evidence', 'NOTES say nothing about ' + silent.length + ' identification claim(s) still to verify: ' + silent.slice(0, 12).join(', ') + '. Ask the model (or write) what the materials show for each, so you can tick it with evidence.');
		}
		// a language named in the draft that the identification does not give
		var LANGS = ['Latin', 'English', 'Greek', 'Syriac', 'Hebrew', 'Aramaic', 'Arabic', 'Coptic', 'Armenian', 'Georgian', 'French', 'German', 'Italian', 'Spanish', 'Dutch', 'Ge\u2019ez', 'Slavonic'];
		var idLang = '';
		try { var idj = JSON.parse(project.identification || '{}'); Object.keys(idj).forEach(function(k) { if (/lang/i.test(k)) { var v = idj[k]; idLang += ' ' + (v && typeof v === 'object' ? JSON.stringify(v.value) : String(v)); } }); } catch (e) {}
		idLang = idLang.replace(/['\u02bc\u2018]/g, '\u2019'); // Ge'ez and Ge’ez are one language
		// only stages that describe or carry the witness's own text: Plan, Entities, Parallels and Commentary rightly name other languages (a text translated from Arabic) (Armenicus trial, 2026-12)
		if (idLang.trim() && ['catalogue', 'layout', 'transcribe', 'reread', 'normalize', 'annotate'].indexOf(stage) >= 0) {
			var said = String((blocks.WORK || '') + ' ' + (blocks.NOTES || '')).replace(/<[^>]*>/g, ' ').replace(/['\u02bc\u2018]/g, '\u2019');
			var clash = LANGS.filter(function(l) { return new RegExp('\\b' + l + '\\b(?!\\s+(?:roman|italic|type|types|letter|letters|script|hand|numerals?|characters?|alphabet)\\b)').test(said.replace(new RegExp('\\b' + l + '\\s+(?:roman|italic|black-?letter)(?:\\s*/\\s*\\w+)*(?:\\s+types?)?', 'g'), ' ')) && !new RegExp(l, 'i').test(idLang); });
			if (clash.length) add('warn', 'language_conflict', 'The draft names ' + clash.join(', ') + ', but the identification gives the language as' + idLang + '. Check it against the image, or cite the material it rests on.');
		}
		// a KTIV-sourced origDate whose @when disagrees with the catalogue's parenthesised year
		if (stage === 'catalogue' && blocks.WORK) {
			var odM = /<origDate\b([^>]*)>([^<]*)<\/origDate>/.exec(blocks.WORK);
			if (odM && /ktiv/i.test(odM[1])) {
				var odWhen = (/when="([^"]*)"/.exec(odM[1]) || [])[1] || '', odYear = (/(\d{3,4})/.exec(odM[2]) || [])[1] || '';
				if (odWhen && odYear && odWhen !== odYear) add('warn', 'catalogue_ktiv_date', 'The drafted origDate @when="' + odWhen + '" disagrees with the KTIV date (' + odM[2].trim() + '): keep the catalogue year in @when, or correct the text and say so in NOTES.');
			}
		}
		// the letters themselves (script.js): look-alikes from another script, Greek Unicode form, sigma forms
		if (['transcribe', 'reread', 'normalize', 'annotate', 'entities'].indexOf(stage) >= 0 && blocks.WORK) {
			var mix = E.scriptMix(blocks.WORK);
			if (mix.length) add('warn', 'script_mix', mix.length + ' Greek word(s) contain a Latin or Cyrillic look-alike letter: ' + mix.slice(0, 8).map(function(m) { return m.word + ' [' + m.letters.join(', ') + ']'; }).join('; ')
				+ '. Retype the letter in Greek; such a word matches nothing in collation, lemmas or search.', mix.slice(0, 12).map(function(m) { return { label: m.word, find: m.word }; }));
			var gu = E.greekUnicode(blocks.WORK);
			if (gu.notNFC.length) add('warn', 'greek_unicode', gu.notNFC.length + ' Greek word(s) are not in Unicode NFC (e.g. oxia instead of tonos, or a decomposed accent): ' + gu.notNFC.slice(0, 8).join(', ')
				+ '. They look the same but compare as different words. Normalize to NFC.', gu.notNFC.slice(0, 12).map(function(w) { return { label: w, find: w }; }));
			if (gu.apostrophes.length) add('warn', 'greek_unicode', 'Elision marked with a character other than U+2019 (’): ' + gu.apostrophes.slice(0, 8).join(', ')
				+ '. Greek elision and the koronis-like apostrophe are U+2019 in Unicode Greek texts.', gu.apostrophes.slice(0, 12).map(function(w) { return { label: w, find: w }; }));
			var hp = E.hebrewPointing(blocks.WORK);
			if (hp.length) add('warn', 'hebrew_pointing', hp.length + ' pointed Hebrew word(s) cannot be read as pointed: ' + hp.slice(0, 8).map(function(h) { return h.word + ' (' + h.problem + ')'; }).join('; ')
				+ '. Check the vowels against the image.', hp.slice(0, 12).map(function(h) { return { label: h.word, find: h.word }; }));
			var lt = E.literalTags ? E.literalTags(blocks.WORK) : [];
			if (lt.length) add('warn', 'literal_tag', 'Conventional tags left literal in the text (' + lt.slice(0, 8).join(', ') + '): a Transkribus/PAGE export that was converted to plain text without its tags becoming TEI. Convert each to its element (<p>, <lb/>…), or remove it.', lt.slice(0, 12).map(function(t) { return { label: t, find: t }; }));
			var mm = E.midrashMarks ? E.midrashMarks(blocks.WORK) : [];
			if (mm.length) add('warn', 'midrash_marks_left', 'MiDRASH plain-text marks left literal in the text (' + mm.slice(0, 8).join(', ') + '): convert them to TEI (<add>, <del>, <gap>…) with the MiDRASH crosswalk, or remove them.', mm.slice(0, 12).map(function(t) { return { label: t, find: t }; }));
			if (stage === 'transcribe' || stage === 'reread') E.unknownWordCheck(project, blocks.WORK, add);
			var mr = (project.materials || []).filter(function(m) { return m.machineReading; })[0];
			if (mr && E.htrUnchangedShare) {
				var hu = E.htrUnchangedShare(blocks.WORK, mr.machineReading.lines);
				if (hu && hu.compared >= 10 && hu.share > 0.95) add('info', 'htr_unchanged', Math.round(hu.share * 100) + '% of the compared lines (' + hu.same + ' of ' + hu.compared + ') are word-for-word the machine reading\'s: check that each was read against the image, not carried over unchecked.');
			}
			if (stage === 'annotate') {
				var ls = E.lemmaSpelling(blocks.WORK);
				if (ls.length) add('info', 'lemma_spelling', ls.length + ' lemma(s) are spelt as another lexicon spells them, not as MorphGNT does: ' + ls.slice(0, 8).map(function(x) { return x.lemma + ' → ' + x.canon.join(' / '); }).join('; ')
					+ '. Use one spelling so the lemmas match other Greek data (mapping: Tauber, greek-lemma-mappings).', ls.slice(0, 12).map(function(x) { return { label: x.lemma, find: x.lemma }; }));
			}
			if (stage !== 'transcribe' && stage !== 'reread') {
				var sg = E.greekSigma(blocks.WORK);
				if (sg.length) add('warn', 'greek_sigma', 'Sigma in the wrong form for its place (σ word-final or ς inside a word): ' + sg.slice(0, 10).join(', ') + '. In normalized text use ς at the end of a word and σ elsewhere.',
					sg.slice(0, 12).map(function(w) { return { label: w, find: w }; }));
			}
		}
		// a reconstruction must fit the space (after McCollum's calclac): supplied lines far longer or shorter than the column's measured lines
		if ((stage === 'transcribe' || stage === 'reread') && blocks.WORK && /<supplied\b/.test(blocks.WORK)) {
			var lf = E.lacunaFit(blocks.WORK);
			if (lf.flagged.length) add('warn', 'lacuna_fit', lf.flagged.length + ' line(s) with supplied text are ' + lf.flagged.map(function(l) { return 'line ' + l.n + ': ' + l.len + ' letters (' + (l.z > 0 ? '+' : '') + l.z.toFixed(1) + ' sd)'; }).slice(0, 8).join('; ')
				+ ', against ' + lf.measured + ' whole lines averaging ' + lf.mean.toFixed(1) + ' ± ' + lf.sd.toFixed(1) + ' letters. Check that the reconstruction fits the space; give the gap\'s extent in characters if it is known.',
				lf.flagged.slice(0, 12).map(function(l) { return { label: 'line ' + l.n, find: l.text.slice(0, 30) }; }));
		}
		// in a diplomatic transcription, a numeral run into a fraction or a word may be a spacing slip
		if ((stage === 'transcribe' || stage === 'reread') && blocks.WORK) {
			var plainW = String(blocks.WORK).replace(/<[^>]*>/g, ' '), runs = [], mm, reRun = /(?:^|\s)(\d{2,}\/\d+|\d+[A-Za-z]{2,}|[A-Za-z]{2,}\d+)(?=\s|$|[-,.;:])/g;
			while ((mm = reRun.exec(plainW)) && runs.length < 12) runs.push(mm[1]);
			if (runs.length) add('warn', 'spacing', 'Possible spacing slips (a numeral run into a fraction or a word): ' + runs.join(', ') + '. Check each against the image; keep the spacing as written (e.g. "9 1/2" if the hand separates them).');
		}

		var work = blocks.WORK || '';
		if (work && stage !== 'orient' && stage !== 'plan') {
			if (stage === 'assemble') {
				var full = splice(work, project);
				var err = checkXML(full, true);
				if (err) add('error', 'xml', 'Assembled document is not well-formed: ' + err);
				else {
					// every edition lists what it was made from and cites (SKILL.md, Stage: assemble)
					var backX = (full.match(/<back\b[\s\S]*<\/back>/) || [''])[0];
					if (!/<listBibl\b[\s\S]*?<bibl\b/.test(backX) && !/<div\b[^>]*type="bibliography"[\s\S]*?<bibl\b/.test(full)) add('error', 'no_bibliography', 'The edition has no bibliography: add to <back> a <listBibl> with a <bibl> for every material and publication used (the image, the catalogue record, editions, dictionaries).');
					var p = idProblems(parseXML(full).doc);
					if (p.duplicates.length) add('error', 'dup_ids', 'Duplicate xml:id: ' + p.duplicates.slice(0, 15).join(', '));
					if (p.dangling.length) add('warn', 'dangling', 'Pointers that match no xml:id: ' + p.dangling.slice(0, 20).join(', ')
						+ '. Fix: give the target element that xml:id, or correct the pointer to an xml:id that exists (search for it with the links here); a pointer to nothing breaks the published links.',
						p.dangling.slice(0, 20).map(function(d) { return { label: d, find: '#' + d.replace(/^#/, '') }; }));
					if (!p.duplicates.length && !p.dangling.length) add('ok', 'ids', 'Every xml:id is unique and every pointer resolves.');
				}
			}
			else {
				var e2 = checkXML(work);
				if (e2) { var xc = xmlErrContext(work, e2); add('error', 'xml', 'WORK is not well-formed XML: ' + xc.msg, xc.at, xc.fix); }
				else {
					add('ok', 'xml', 'WORK is well-formed XML.');
					// placements TEI forbids, from tei.js NOT_INSIDE
					var mis = misplacedElements(work);
					if (mis.length) add('warn', 'misplaced', 'Elements where TEI does not allow them: ' + mis.map(function(x) { return '<' + x.child + '> inside <' + x.parent + '>: ' + x.fix; }).join('; ') + '.', mis.map(function(x) { return { label: '<' + x.child + '> in <' + x.parent + '>', find: '<' + x.child }; }));
					var bare = textInElementOnly(work);
					if (bare.length) add('warn', 'bare_text', 'Text typed straight into an element that holds only other elements: ' + bare.map(function(b) { return '<' + b.element + '> (“' + b.text + '”)'; }).join('; ')
						+ '. Wrap it in <p> or <note>, or move it into the child element it belongs to.', bare.map(function(b) { return { label: '<' + b.element + '>', find: b.text }; }));
					// the rest of what TEI P5's content models and closed value lists (narrowed by the ODD) forbid
					var dup = {}; mis.forEach(function(x) { dup['<' + x.child + '> cannot go inside <' + x.parent + '> (TEI P5)'] = 1; });
					var sp = E.specCheck ? E.specCheck(work, project).filter(function(x) { return !dup[x.msg]; }) : [];
					if (sp.length) add('warn', 'spec', 'Markup the schema does not allow: ' + sp.slice(0, 8).map(function(x) { return x.msg; }).join('; ') + (sp.length > 8 ? '; and ' + (sp.length - 8) + ' more' : '') + '.',
						sp.slice(0, 8).map(function(x) { var m = /^<(\w+)/.exec(x.msg); return { label: x.msg.replace(/ \(TEI P5\)$/, ''), find: m ? '<' + m[1] : '' }; }));
					// links to other words or lines must reach text that exists now, not ids the model expects to be added later
					var known = {}, earlier = STAGES.slice(0, STAGES.indexOf(stage)).map(function(s) { return approvedWork(project, s) || ''; });
					earlier.concat(work).join(' ').replace(/xml:id="([^"]+)"/g, function(m, id) { known[id] = 1; });
					var lost = {};
					work.replace(/\s(corresp|target|sameAs|prev|next)="([^"]*)"/g, function(m, a, v) {
						v.split(/\s+/).forEach(function(t) { if (t.charAt(0) === '#' && t.length > 1 && !known[t.slice(1)]) lost[t] = 1; });
					});
					lost = Object.keys(lost);
					if (lost.length) add('warn', 'dangling', lost.length + ' pointer(s) match no xml:id in this phase or an approved earlier one: ' + lost.slice(0, 12).join(', ')
						+ '. Point only at ids that exist, or leave the link out.', lost.slice(0, 12).map(function(t) { return { label: t, find: t }; }));
					// sameAs takes one pointer in TEI P5; further authority URIs go in <idno type="URI">
					var multi = []; work.replace(/\ssameAs="\s*[^"\s]+\s+[^"\s][^"]*"/g, function(m) { multi.push(m.trim()); });
					if (multi.length) add('error', 'sameas_multi', multi.length + ' sameAs attribute(s) hold more than one URI, which TEI P5 does not allow. Keep one URI in sameAs and put each other one in an <idno type="URI"> child.',
						multi.slice(0, 8).map(function(t) { return { label: t, find: t }; }));
				}
				var w0 = work.trim(), lead = w0.slice(0, w0.indexOf('<')).trim(), trail = w0.slice(w0.lastIndexOf('>') + 1).trim();
				if (lead || trail) add('warn', 'stray_text', 'WORK has prose outside its markup' + (trail ? ' after the last tag (“' + trail.slice(0, 60) + '…”)' : ' before the first tag (“' + lead.slice(0, 60) + '…”)')
					+ '. Comments on the draft belong in NOTES; delete it here.');
			}
		}

		if (work && MODEL_CREDIT.test(creditText(work)))
			add('warn', 'model_credit', 'The draft credits a language model as author or responsible party. Credit the editor; THREAD3 records which model drafted each phase.',
				[{ label: 'credit', find: (MODEL_CREDIT.exec(creditText(work)) || [''])[0] }]);

		if (stage === 'orient' && !(project.materials || []).length && blocks.IDENTIFICATION) {
			try {
				var f = parseJSON(blocks.IDENTIFICATION, 'object');
				var high = Object.keys(f).filter(function(k) {
					return f[k] && typeof f[k] === 'object' && String(f[k].confidence || '').toLowerCase() === 'high';
				});
				if (high.length) add('warn', 'unearned_confidence', '“high” confidence before any material was supplied: '
					+ high.join(', ') + '. These rest on the model’s memory alone.');
			} catch (e) {}
		}

		if (stage === 'orient' && blocks.IDENTIFICATION) {
			try { siglumCheck(parseJSON(blocks.IDENTIFICATION, 'object'), add); } catch (e) {}
		}
		if (blocks.IDENTIFICATION) {
			try {
				var idf = parseJSON(blocks.IDENTIFICATION, 'object'), hedged = [], open_ = [];
				Object.keys(idf).forEach(function(k) {
					var v = idf[k], val = v && typeof v === 'object' && 'value' in v ? v.value : v;
					// a claim that argues with itself ("Paris? no - Lyon") is a note, not a value
					if (typeof val === 'string' && (/\?/.test(val) || /\b(no|not)\s*[-:–—]\s*\w/i.test(val))) hedged.push(k.replace(/_/g, ' '));
					if (v && typeof v === 'object' && v.verify) open_.push(k.replace(/_/g, ' '));
				});
				if (hedged.length) add('warn', 'hedge', 'Unresolved doubt inside a claim: ' + hedged.join(', ') + '. Put the value you accept in the claim (or "unknown"), and the doubt in NOTES with confidence low.', hedged.map(function(h) { return { label: h, find: h }; }));
				if (open_.length) add('warn', 'unverified', open_.length + ' identification claim(s) still to verify: ' + open_.join(', ') + '. These go forward as unchecked claims; untick each once you have checked it.');
			} catch (e) {}
		}

		if (['normalize', 'annotate', 'entities'].indexOf(stage) >= 0 && work && st !== 'not_applicable') {
			var dipl = approvedWork(project, 'reread') || approvedWork(project, 'transcribe');
			// the entity lists hold normalised names and notes, not the text
			var runs = dipl ? wordsNotInWitness(work.replace(/<(listPerson|listPlace|listOrg|listObject)\b[\s\S]*?<\/\1>/g, ''), dipl) : [];
			// most of the text missing from the witness is not a slip but another text (a translation, say): an error, so Autopilot redrafts
			var tw = function(x) { return (String(x || '').replace(/<[^>]*>/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length; };
			var all = tw(work.replace(/<(listPerson|listPlace|listOrg|listObject|note)\b[\s\S]*?<\/\1>/g, '')), miss = runs.reduce(function(n, r) { return n + tw(r); }, 0);
			if (all >= 20 && miss / all > 0.5) add('error', 'not_witness_text', Math.round(100 * miss / all) + '% of the words are not in the diplomatic transcription: this is not the witness’s text (a translation, or another witness?). This stage must keep the transcribed text in its own language, only expanded and regularised; the translation belongs to Translate.');
			if (runs.length) add('warn', 'words_not_in_witness', 'Runs of words not in the diplomatic transcription and not marked as added: '
				+ runs.slice(0, 6).map(function(r) { return '“' + r + '”'; }).join('; ')
				+ '. Recited from memory? Encode expansions with <expan>/<reg>, or remove.');
			else if (dipl) add('ok', 'words_not_in_witness', 'Every word traces back to the diplomatic transcription.');
		}

		// Transcribe and Reread record the page; expansion, regularisation and correction are Normalize's
		if ((stage === 'transcribe' || stage === 'reread') && work && st !== 'not_applicable') {
			var interp = {};
			work.replace(/<(expan|ex|reg|corr)\b/g, function(m, el) { interp[el] = (interp[el] || 0) + 1; });
			var found = Object.keys(interp);
			if (found.length) add('error', 'interpreted', 'Interpretation in the diplomatic transcription: '
				+ found.map(function(el) { return interp[el] + ' <' + el + '>'; }).join(', ')
				+ '. Record each abbreviation as written, as <abbr> with its mark in <am>, with no <choice>, <expan> or <ex>; keep the witness\'s spelling and errors with no <reg> or <corr>. Expanding, regularising and correcting belong to Normalize.',
				found.map(function(el) { return { label: '<' + el + '>', find: '<' + el }; }));
		}

		// Normalize expands every abbreviation; one left as <abbr> alone is never expanded later
		if (stage === 'normalize' && work && st !== 'not_applicable') {
			var bare = [], body = work.replace(/<choice\b[\s\S]*?<\/choice>/g, function(ch) {
				return /<expan\b/.test(ch) ? '' : ch;
			});
			body.replace(/<abbr\b[^>]*>([\s\S]*?)<\/abbr>/g, function(m, inner) { bare.push(inner.replace(/<[^>]+>/g, '')); });
			if (bare.length) add('warn', 'unexpanded', bare.length + ' abbreviation(s) left without an expansion: '
				+ bare.slice(0, 8).map(function(b) { return '“' + b + '”'; }).join(', ')
				+ '. Expand each as <choice><abbr>…</abbr><expan>…</expan></choice>, with cert="low" and the alternatives in a <note> where the expansion is uncertain.',
				bare.slice(0, 20).map(function(b) { return { label: b, find: b }; }));
		}

		// one witness has nothing to collate against
		if (oneWit && st !== 'not_applicable' && work)
			add('warn', 'single_witness', 'This project has one witness, so Collate has no variants to compare. Skip Collate and Apparatus (the button here) unless you add a second witness.');
		if (stage === 'collate' && work && project.baseline && typeof T3BASE !== 'undefined') {
			var cmp = T3BASE.compare(work, project.baseline);
			var others = project.baseline.witnesses.slice(1).filter(function(w) { return !w.of; }).map(function(w) { return w.label; });
			if (cmp.unsupported.length) add('warn', 'unsupported_reading', cmp.unsupported.length + ' reading(s) attributed to a witness whose text does not have them: '
				+ cmp.unsupported.slice(0, 6).map(function(u) { return u.n + ' ' + u.wit + ' “' + u.text + '”'; }).join('; ')
				+ '. Recalled from a printed edition rather than read from the witness?',
				cmp.unsupported.map(function(u) { return { label: u.n + ' ' + u.wit, find: 'n="' + u.n }; }));
			if (cmp.missed.length) add('warn', 'missed_variant', cmp.missed.length + ' variant(s) found by the aligner that the draft does not record: '
				+ cmp.missed.slice(0, 6).map(function(m) { return m.n + ' ' + m.lem + ' ] ' + m.text + ' ' + m.wit + (m.type !== 'substantive' ? ' (' + m.type + ')' : ''); }).join('; ') + '.',
				cmp.missed.map(function(m) { return { label: m.n, find: 'n="' + m.n }; }));
			if (!cmp.unsupported.length && !cmp.missed.length && others.length)
				add('ok', 'baseline', 'Agrees with the deterministic alignment against ' + others.join(', ') + '.');
			if (cmp.unverifiable.length) add('warn', 'unverifiable', 'No text in THREAD3 for ' + cmp.unverifiable.join(', ')
				+ ': readings cited for them cannot be checked. Supply their text as a material, or mark them cert="low".');
		}

		if (stage === 'schema' && work && /(^|[\s;{])(font-(style|variant|weight|size|family)|float|margin(-\w+)?|text-align|text-decoration|display)\s*:/m.test(work))
			add('warn', 'css_in_work', 'WORK contains CSS declarations (font-style, float and the like). The Schema phase writes TEI customisation (elementSpec, moduleRef, rendition prose), not stylesheet rules; move presentation into <rendition> or drop it.');
		// a page given twice: page-by-page replies that each described every page
		if (work && /^(layout|transcribe|reread)$/.test(stage)) {
			var pbSeen = {}, pbTwice = [];
			(work.match(/<pb\b[^>]*\sn="[^"]*"/g) || []).forEach(function(t) { var n = pageKey(/\sn="([^"]*)"/.exec(t)[1]); if (pbSeen[n] === 1) pbTwice.push(n); pbSeen[n] = (pbSeen[n] || 0) + 1; });
			if (pbTwice.length) add('error', 'page_twice', 'Pages given more than once: ' + pbTwice.map(function(n) { return n + ' ×' + pbSeen[n]; }).join(', ')
				+ '. Drafted page by page, each reply should cover only its own image; delete the extra copies or redraft.', pbTwice.map(function(n) { return { label: n, find: 'n="' + n + '"' }; }));
		}
		// a page with lines but no text: every line a <gap>, the model gave up on a page it may well be able to read
		if ((stage === 'transcribe' || stage === 'reread') && work) {
			var blank = [];
			work.split(/(?=<pb\b)/).forEach(function(part) {
				var m = /^<pb\b[^>]*\sn="([^"]*)"/.exec(part); if (!m) return;
				var lines = (part.match(/<lb\b/g) || []).length;
				var text = part.replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<[^>]*>/g, '').replace(/[\s\d.:;,·\-]+/g, '');
				if (lines >= 3 && !text && /<gap\b/.test(part)) blank.push(m[1]);
			});
			if (blank.length) add('error', 'page_all_gap', 'No text read on ' + blank.join(', ') + ': every line is a <gap>. Look at the image: if it is legible, redraft these pages (say in the guidance that they are legible); if it really cannot be read, say why in DECISIONS.',
				blank.map(function(n) { return { label: n, find: 'n="' + n + '"' }; }));
			barelyRead(work).forEach(function(p) {
				if (p.total < 3 || p.unread / p.total < 0.5 || blank.indexOf(p.page) >= 0) return;
				add('warn', 'barely_read', (p.page ? 'Page ' + p.page + ': ' : '') + 'the model hardly read this. ' + p.unread + ' of ' + p.total + ' lines are all doubtful, unread or broken off with “…”. If you can read the page yourself, the model is probably too weak for this hand: draft again with a stronger one. If the page really is this damaged, keep it.',
					p.page ? [{ label: p.page, find: 'n="' + p.page + '"' }] : null);
			});
			blankLines(work, stage === 'reread' ? approvedWork(project, 'transcribe') : '').forEach(function(p) {
				var many = p.lines.length >= 3 && p.lines.length / p.total >= 0.2;
				add(many ? 'error' : 'warn', 'blank_lines', (p.page ? 'Page ' + p.page + ': ' : '') + p.lines.length + ' of ' + p.total + ' lines are blank' + (p.short ? ' or hold only a scrap of what Transcribe reads there' : '')
					+ ' (' + p.lines.slice(0, 8).join(', ') + (p.lines.length > 8 ? '…' : '') + '). Read them on the image: write the text, or mark a line that cannot be read with <gap> and one the scribe left empty with <space>.',
					p.page ? [{ label: p.page, find: 'n="' + p.page + '"' }] : null);
			});
		}
		if ((stage === 'transcribe' || stage === 'reread') && work) {
			var want = layoutLines(project), got = linesByPage(work), cols = columnsByPage(work), off = [], far = false, perCol = [];
			Object.keys(want).forEach(function(pg) {
				if (!(pg in got) || got[pg] === want[pg]) return;
				// Layout may count lines per column: 2 columns of 26 is a page of 52
				var k = cols[pg] > 1 ? cols[pg] : (got[pg] % want[pg] === 0 && got[pg] / want[pg] <= 4 ? got[pg] / want[pg] : 1);
				if (k > 1 && !grossly(got[pg], want[pg] * k)) { perCol.push(pg); if (got[pg] !== want[pg] * k) off.push(pg + ': ' + got[pg] + ' lines, Layout says ' + k + ' columns × ' + want[pg]); return; }
				off.push(pg + ': ' + got[pg] + ' lines, Layout says ' + want[pg]); if (grossly(got[pg], want[pg])) far = true;
			});
			if (perCol.length) add('ok', 'line_per_column', 'Layout counts lines per column; compared as columns × lines on ' + perCol.join(', ') + '.');
			// a page read as one line, or twice over, is not a draft to approve
			// the editor's answer, written into NOTES from the approval sheet ("Line count: ..."), settles a small difference
			var answered = /^\s*Line count:/im.test(String(blocks.NOTES || ''));
			if (off.length && answered && !far) add('ok', 'line_count', 'Line count differs from Layout (' + off.join('; ') + '); your explanation is in NOTES.');
			// a large difference stays visible, but an editor who has checked the images can explain it rather than redo Layout
			else if (off.length) add(far && !answered ? 'error' : 'warn', 'line_count', 'Line count differs from the approved Layout: ' + off.join('; ') + '. Lines dropped, merged or invented? (If Layout counts lines per column, mark each column with <cb/> and the pages are compared column by column.)'
				+ (far ? '' : ' Acknowledging accepts these counts as they stand; it does not change Layout, which keeps its own counts. If Layout is wrong, reopen Layout and correct it.'),
				off.map(function(o) { var pg = o.split(':')[0]; return { label: pg, find: 'n="' + pg + '"' }; }));
			else if (Object.keys(want).some(function(pg) { return pg in got; })) add('ok', 'line_count', 'Every page has the number of lines Layout recorded.');
			var rep = repeatedRun(work);
			if (rep) add('error', 'repeated', 'The text repeats itself: ' + rep.length + ' lines from "' + rep.first + '" appear a second time. Delete the second copy (a model that was asked twice often pastes its answer twice).',
				[{ label: 'second copy', find: rep.first }]);
			inkCheck(project, got, add);
			recallCheck(project, work, add);
		}
		// a model stuck in a loop: the reply ends in one chunk over and over (the guard ocrgraft applies to VLM output)
		if ((stage === 'transcribe' || stage === 'reread') && blocks.WORK) {
			var loop = runawayRepeat(String(blocks.WORK).replace(/<[^>]+>/g, ''));
			if (loop) add('error', 'runaway_repeat', 'The reading ends in a loop: "' + loop.chunk.trim().slice(0, 40) + '" ' + loop.times + ' times over. The model stuck; delete the repeats and read the rest of the page again.',
				[{ label: 'loop', find: loop.chunk.trim().slice(0, 40) }]);
		}
		// words an OCR/HTR read at low confidence: the readings to look at first
		if ((stage === 'transcribe' || stage === 'reread') && work && /<w\b[^>]*\bcert="low"|<certainty\b[^>]*\bdegree=/.test(work)) {
			var lc = lowConfidence(work), nw = (work.match(/<w\b/g) || []).length || lc.length;
			if (lc.length) {
				var share = nw ? lc.length / nw : 0;
				var worst = lc.slice(0, 5).map(function(w) { return 'p. ' + (w.line || '?') + ' “' + w.word + '”' + (w.degree != null ? ' ' + Math.round(w.degree * 100) + '%' : ''); }).join(', ');
				add(share > 0.2 ? 'warn' : 'info', 'low_conf', lc.length + ' of ' + nw + ' words read at low confidence, worst first: ' + worst
					+ (lc.length > 5 ? ' …' : '') + '. Check these against the image before approving; Reread lists them all, worst first, and clicking one pans to the word.'
					+ (share > 0.2 ? ' A fifth of the words is a lot: this OCR/HTR model may not suit this hand.' : ''),
					lc.filter(function(w) { return w.line; }).slice(0, 5).map(function(w) { return { label: 'line ' + w.line + ' “' + w.word + '”', find: 'n="' + w.line + '"' }; }));
			} else add('ok', 'low_conf', 'Every word the OCR/HTR read was read with at least ' + Math.round((E.LOW_CONF || 0.7) * 100) + '% confidence.');
		}
		// paratext a layout import kept at the head of its page: name it, so it is neither lost nor mistaken for body text
		if (stage === 'layout' && work && /<fw\b|<note\b[^>]*\b(place="margin"|type="(caption|region|catchword|apparatus)")|<add\b[^>]*\bplace="above"/.test(work)) {
			var PAR = [['running head', /<fw\b[^>]*type="header"/g], ['footer', /<fw\b[^>]*type="footer"/g], ['page number', /<fw\b[^>]*type="pageNum"/g],
				['marginal note', /<note\b[^>]*place="margin"(?![^>]*type="catchword")/g], ['apparatus line', /<note\b[^>]*type="apparatus"/g], ['catchword', /<note\b[^>]*type="catchword"/g],
				['caption', /<note\b[^>]*type="caption"/g], ['interlinear addition', /<add\b[^>]*place="above"/g], ['unidentified region', /<note\b[^>]*type="region"/g]];
			var seen = [], unk = 0;
			PAR.forEach(function(p) { var n = (work.match(p[1]) || []).length; if (n) { seen.push(n + ' ' + p[0] + (n > 1 ? 's' : '')); if (p[0] === 'unidentified region') unk = n; } });
			var nw2 = (work.match(/<w\b/g) || []).length;
			if (seen.length) add(unk ? 'warn' : 'ok', 'paratext', 'Paratext kept apart from the line text: ' + seen.join(', ')
				+ '. It stands at the head of its page, so line counts and collation see the body text only'
				+ (nw2 ? '; ' + nw2 + ' words carry their own boxes' : '') + '.'
				+ (unk ? ' A region whose type THREAD3 does not know was kept as <note type="region">: say in NOTES what it is, or move its text where it belongs.' : ''));
		}
		if (stage === 'layout' && work) inkCheck(project, lineMeasures(work), add);
		// reading order before Transcribe (C7): columns read in order, not across
		if (stage === 'layout' && work) {
			var rtlL = /^(he|ar|syr|arc|fa|ur|yi|sam)\b|hebrew|arabic|syriac|aramaic|persian|urdu|yiddish|samaritan/i.test(rootLang(work) || (project.item && project.item.language) || '');
			var ro = E.readingOrder(work, rtlL), badRO = ro.filter(function(r) { return r.interleaved || r.wrong.length; });
			if (badRO.length) add('warn', 'reading_order', 'The line zones may be out of reading order: ' + badRO.slice(0, 5).map(function(r) {
				return 'p. ' + r.page + (r.interleaved ? ' moves between its ' + r.columns + ' columns ' + r.switches + ' times in ' + r.lines + ' lines (read across the columns?)' : ' starts a column on the ' + (rtlL ? 'right' : 'left') + ' of the one before at line ' + r.wrong.join(', '));
			}).join('; ') + '. Transcribe follows this order, so fix it here: list each column’s lines in turn.');
			else if (ro.length) add('ok', 'reading_order', 'Line zones are in reading order (' + ro.length + ' page' + (ro.length > 1 ? 's' : '') + ', ' + ro.reduce(function(n, r) { return Math.max(n, r.columns); }, 1) + ' column' + (ro.some(function(r) { return r.columns > 1; }) ? 's' : '') + ' at most).');
			// a drafted layout with several columns says in what order they are read
			else if (/\b(two|three|four|[2-9]) columns\b|\bcolumns?:?\s*[2-9]\b|\b(double|triple)[- ]column/i.test(work) && !/reading order|read (first|in order)|(left|right|first|inner|outer) column (first|is read|then)|column[^.]{0,40}\bthen\b/i.test(work + ' ' + (blocks.NOTES || '')))
				add('warn', 'reading_order', 'The layout has more than one column but does not say in what order they are read. Say it (e.g. “left column first, then right”), with where the marginal notes belong, so Transcribe does not read across the columns.');
		}
		if (stage === 'layout' && work && !Object.keys(lineMeasures(work)).length) {
			var nlc = notesLineCounts(blocks.NOTES), oddL = approvedWork(project, 'odd'), noMeasure = oddL && oddCheck(oddRules(oddL), '<measure/>').elements.length;
			if (Object.keys(nlc).length) add('ok', 'line_measure', 'Line counts per page are in NOTES (' + Object.keys(nlc).map(function(k) { return k + ': ' + nlc[k]; }).join(', ') + '); Transcribe is checked against them.');
			else add('warn', 'line_measure', 'No line count per page. ' + (noMeasure
				? 'The approved Schema does not allow <measure>, so write the counts in NOTES, one line per page: “Line count: p. 1 = 13”. That clears this check.'
				: 'Add <measure unit="lines" quantity="…" n="PAGE"/> for each page, inside a <p> or <ab> (not directly in <div>), or write the counts in NOTES as “Line count: p. 1 = 13”. Either clears this check.'));
		}

		if (/^(transcribe|reread|normalize|annotate)$/.test(stage) && work) E.glyphCheck(work, project, add);
		if (stage === 'annotate' && work) { E.glossCheck(blocks, add); E.senseCheck(blocks, project, add); }
		if (stage === 'translate' && work) {
			var lang = rootLang(work);
			var nsrc = approvedWork(project, 'normalize') || '', srcLangs = (String(nsrc).match(/xml:lang="([^"]+)"/g) || []).map(function(x) { return x.slice(10, -1); }).filter(function(l, i, a) { return a.indexOf(l) === i; });
			if (lang && lang === rootLang(nsrc) && srcLangs.length < 2)
				add('warn', 'same_language', 'The translation is in the language of the text itself (xml:lang="' + lang + '"): a paraphrase, not a translation.');
			var srcW = E.alignedSource(project);
			if (srcW) E.translations(work).forEach(function(t) {
				var a = E.alignment(srcW, t.xml), who = t.lang ? ' (' + t.lang + ')' : '';
				if (!a.segs) return;
				var tPlain = ' ' + String(t.xml).replace(/<[^>]*>/g, ' ').toLowerCase().replace(/\s+/g, ' ') + ' ', seenW = {};
				a.omitted = a.omitted.filter(function(w) { var k = String(w.word).toLowerCase(); if (seenW[k] || tPlain.indexOf(' ' + k + ' ') >= 0) return false; seenW[k] = 1; return true; });
				if (a.omitted.length) add('warn', 'align_omitted', a.omitted.length + ' distinct word(s) of the text no word of the translation' + who + ' is aligned to: left untranslated? '
					+ a.omitted.slice(0, 12).map(function(w) { return w.word + (w.n ? ' (' + w.n + ')' : ''); }).join(', '),
					a.omitted.slice(0, 30).map(function(w) { return { label: w.word, find: w.n ? 'n="' + w.n + '"' : w.word }; }));
				if (a.added.length) add('warn', 'align_added', 'Translation' + who + ' words aligned to no word of the text, in ' + a.added.length + ' block(s): supplied for sense, or added? '
					+ a.added.slice(0, 8).map(function(b) { return (b.n ? b.n + ': ' : '') + b.words.slice(0, 6).join(' '); }).join('; '),
					a.added.slice(0, 30).map(function(b) { return { label: b.n || b.words[0], find: b.n ? 'n="' + b.n + '"' : b.words[0] }; }));
				if (!a.omitted.length && !a.added.length) add('ok', 'alignment', 'Every word of the text has its word in the translation' + who + ', and every word of the translation its word in the text.');
				if (a.possible) add('info', 'align_possible', a.possible + ' link(s) in the translation' + who + ' marked possible, not sure (<seg cert="low">): worth a second look.');
			});
			var cov = E.alignmentCoverage ? E.alignmentCoverage(project) : null;
			if (cov && cov.sourceTotal) add('info', 'alignment_coverage', 'Word alignment covers ' + cov.sourcePct + '% of the source words and ' + cov.targetPct + '% of the translation words (' + cov.pairs + ' links: ' + cov.oneToOne + ' one-to-one, ' + cov.manyToMany + ' in many-to-many segs).');
		}

		if ((stage === 'parallels' || stage === 'commentary') && work) {
			var bad = unsourcedNotes(work, (project.materials || []).map(function(m) { return m.id; }));
			if (stage === 'parallels' && bad.length)
				add('warn', 'unsourced', bad.length + ' note(s) do not say where they come from (' + bad.slice(0, 10).join(', ')
					+ '). Each should name a supplied material (R1, R2 …) or say “from memory, unverified”.');
			if (stage === 'parallels') E.parallelTypeCheck(work, add);
			if (stage === 'commentary') {
				// CATMA/Recogito notes carry a source URI; THREAD3 notes name a material.
				// Either counts as provenance; neither is left unremarked.
				var notes = [], re = /<note\b([^>]*)>([\s\S]*?)<\/note>/g, m;
				while ((m = re.exec(work))) notes.push({ a: m[1], b: m[2] });
				var missing = notes.filter(function(n) { return !attr(n.a, 'target') && !/general/.test(attr(n.a, 'n')) && !/general|page as a whole/i.test(n.b); });
				var noLemma = notes.filter(function(n) { return !/<quote\b/.test(n.b) && !/general/.test(attr(n.a, 'n')) && !/page as a whole/i.test(n.b); });
				if (!notes.length)
					add('error', 'com_no_notes', 'The commentary has no <note>: write one <note target="#id"> per lemma, the commented words in <quote>, so each note can stand under its words as a footnote. An essay on the whole page goes in one note marked as on the page as a whole.');
				if (notes.length && missing.length)
					add('warn', 'com_target', missing.length + ' commentary note(s) have no target= and no “general” lemma: '
						+ 'say which reference label the note is about, or mark it as a note on the page as a whole.',
						missing.slice(0, 10).map(function(n) { return { label: 'note', find: '<note' }; }));
				if (notes.length && noLemma.length)
					add('warn', 'com_lemma', noLemma.length + ' note(s) have no <quote> lemma. '
						+ 'Every commentary note should name the words it comments on in <quote>.',
						noLemma.slice(0, 10).map(function(n) { return { label: 'note', find: '<note' }; }));
				if (bad.length)
					add('warn', 'unsourced_com', bad.length + ' note(s) name no supplied material and are not marked “from memory, unverified” ('
						+ bad.slice(0, 10).join(', ') + '). A source URI from an imported annotation also counts.');
				if (notes.length && !missing.length && !noLemma.length && !bad.length)
					add('ok', 'commentary', notes.length + ' commentary note(s), each with a target, a lemma and a source.');
			}
		}
		if (stage === 'odd' && work) {
			if (!/<schemaSpec\b[^>]*\bident="/.test(work)) add('error', 'odd', 'WORK has no <schemaSpec ident="…">: the customization needs one.');
			else if (!/<moduleRef\b[^>]*\bkey="tei"/.test(work)) add('warn', 'odd', 'The customization does not include the tei module (<moduleRef key="tei"/>), which every TEI schema needs.');
			else {
				var mp = oddModuleProblems(project, work);
				if (mp.wrong.length) add('warn', 'odd_modules', mp.wrong.length + ' element(s) listed under the wrong module: ' + mp.wrong.join('; ') + '. A module can only include its own elements. (Validation against generic TEI P5 does not look at module placement, so it can pass while this fails; this check is the one to follow.) “Move them for me” puts each in its own module by TEI P5’s table.'
					+ (mp.wrong.length > 1 ? ' Move all ' + mp.wrong.length + ' in one redraft, naming each: ' + mp.wrong.map(function(w) { var x = /^(\S+) belongs to the (\S+) module, not (\S+)/.exec(w); return x ? x[1] + ' from moduleRef key="' + x[3] + '" to moduleRef key="' + x[2] + '"' : w; }).join(', ') + '.' : ''));
				if (mp.unknown.length) add('warn', 'odd_unknown', 'Not TEI elements THREAD3 knows: ' + mp.unknown.slice(0, 10).join(', ') + '. Check the spelling, or that they are elements at all.');
				if (mp.missing.length) add('warn', 'odd_missing', 'Later phases will need elements or values this schema does not allow: ' + mp.missing.join(', ')
					+ '. Allow them now: a later phase cannot, and its checks (Layout’s line counts, Catalogue’s settlement, Assemble’s TEI header) will then ask for markup this schema forbids.');
				// presentation defaults: each rendition must name a TEI element the schema allows
				var rs = renditions(work), badR = [];
				rs.forEach(function(r) {
					var sm = E.RENDITION_SELECTOR.exec(r.selector), el = sm && sm[1];
					if (!el || oddCheck(oddRules(work), '<' + el + '/>').elements.length) badR.push(r.selector);
				});
				if (badR.length) add('warn', 'renditions', 'Renditions for selectors that are not allowed elements of this schema: ' + badR.join(', ') + '. They will style nothing.');
				else if (rs.length) add('ok', 'renditions', rs.length + ' presentation default(s) for ' + rs.map(function(r) { return r.selector; }).join(', ') + '.');
				var r0 = oddRules(work), reqd = Object.keys(r0.required || {}).map(function(e) { return e + '/@' + r0.required[e].join(' @'); });
				add('ok', 'odd', 'Customization “' + r0.ident + '”: ' + r0.modules.length + ' module(s)'
					+ (r0.closed ? ', ' + r0.allowed.length + ' elements allowed' : '') + (r0.excluded.length ? ', ' + r0.excluded.length + ' removed' : '')
					+ (Object.keys(r0.values).length ? ', closed value lists for ' + Object.keys(r0.values).join(', ') : '')
					+ (reqd.length ? ', required attributes ' + reqd.join(', ') : '') + '.');
				// Schematron constraints: the ODD is the contract every later phase is checked against
				var cs = oddConstraints(work), csRun = runSchematron(cs, '', {});
				if (cs.length) add(csRun.unchecked.length ? 'warn' : 'ok', csRun.unchecked.length ? 'odd_unchecked' : 'odd_constraints', cs.length + ' Schematron constraint(s): ' + cs.map(function(c) { return c.id; }).join(', ') + '.'
					+ (csRun.unchecked.length ? ' THREAD3 cannot run ' + csRun.unchecked.length + ' test(s): ' + csRun.unchecked.slice(0, 6).map(function(u) { return u.id + ' (' + u.why + ')'; }).join('; ')
						+ '. Those are not enforced on later phases; rewrite them in the subset THREAD3 reads (paths on the usual axes, predicates, and, or, not(), count(), matches(), contains(), string-length(), normalize-space()) or check them in a full Schematron validator.' : ''));
				var sgAllowed = ['supplied', 'gap'].filter(function(e) { return !oddCheck(r0, '<' + e + '/>').elements.length; });
				var sgBound = cs.some(function(c) { return c.rules.some(function(r) { return /\b(supplied|gap)\b/.test(r.context || ''); }); });
				if (sgAllowed.length && !sgBound && /<\/schemaSpec>/.test(work))
					add('info', 'odd_epidoc', 'The schema allows ' + sgAllowed.map(function(e) { return '<' + e + '>'; }).join(' and ') + ' but says nothing about how they are used. '
						+ 'EpiDoc asks every <supplied> for @reason, and every <gap> for @reason and an extent (@unit with @quantity, or @extent). Adding those as constraints makes every later phase check them.', null,
						{ label: 'Add EpiDoc’s supplied/gap constraints', re: '</schemaSpec>', to: E.EPIDOC_CONSTRAINTS + '</schemaSpec>' });
			}
		}
		var oddWork = approvedWork(project, 'odd');
		if (oddWork && work && FRAME.indexOf(stage) < 0 || oddWork && (stage === 'assemble' || stage === 'publish') && work) {
			var v = oddCheck(oddRules(oddWork), stage === 'assemble' ? splice(work, project) : work);
			var oddR = oddRules(oddWork), typo = v.elements.map(function(e) { return [e, nearName(e, oddR.allowed)]; }).filter(function(x) { return x[1]; })[0];
			if (v.elements.length) add('warn', 'odd_elements', 'Elements the edition’s schema does not allow: ' + v.elements.slice(0, 12).map(function(e) { return '<' + e + '>'; }).join(', ')
				+ '. The approved Schema phase is what constrains this phase: change the markup to use allowed elements, or reopen Schema to allow them.'
				// the redraft sees this message verbatim, so it needs the list it may use, not only the list it broke
				+ (function() { var r = oddRules(oddWork); return r.closed && r.allowed.length ? ' The schema allows only: ' + r.allowed.slice().sort().join(' ') + '.' : ''; })(), v.elements.map(function(e) { return { label: '<' + e + '>', find: '<' + e }; }),
				typo ? { label: 'Replace <' + typo[0] + '> with <' + typo[1] + '>', re: '(</?)' + typo[0] + '(?=[\\s/>])', to: '$1' + typo[1] } : null);
			if (v.values.length) add('warn', 'odd_values', 'Values outside the schema’s closed lists: ' + v.values.slice(0, 12).join('; ') + '.');
			var miss = v.missing || [];
			if (miss.length) add('warn', 'odd_required', 'Elements without an attribute the schema requires (usage="req"): '
				+ miss.slice(0, 12).map(function(x) { return '<' + x.element + '> without @' + x.attribute + (x.count > 1 ? ' ×' + x.count : ''); }).join('; ')
				+ '. Add the attribute, or reopen Schema if it should be optional.',
				[].concat.apply([], miss.map(function(x) { return x.find.map(function(f) { return { label: '<' + x.element + '> without @' + x.attribute, find: f }; }); })));
			// the ODD's Schematron: fragments skip rules about the whole document, which Assemble runs
			var sch = { failures: [], unchecked: [] };
			try { sch = runSchematron(oddConstraints(oddWork), stage === 'assemble' ? splice(work, project) : work, { fragment: stage !== 'assemble' }); }
			catch (e) { add('info', 'odd_unchecked', 'The schema’s Schematron constraints could not be run: ' + e.message); }
			sch.failures.slice(0, 8).forEach(function(f) {
				add(/^info/i.test(f.role || '') ? 'info' : 'warn', 'odd_constraint', 'Schema constraint “' + f.id + '” ' + (f.count > 1 ? 'fails ' + f.count + ' times' : 'fails') + ': ' + f.message
					+ ' Change the markup, or reopen Schema if the rule is wrong.', f.find.map(function(t) { return { label: f.id, find: t }; }));
			});
			if (sch.failures.length > 8) add('warn', 'odd_constraint', (sch.failures.length - 8) + ' more schema constraint(s) fail: ' + sch.failures.slice(8).map(function(f) { return f.id; }).join(', ') + '.');
			var later = sch.unchecked.filter(function(u) { return /at Assemble/.test(u.why); }).length;
			if (later && stage !== 'assemble') add('info', 'odd_unchecked', later + ' schema constraint test(s) about the whole edition will run at Assemble.');
			if (!v.elements.length && !v.values.length && !miss.length && !sch.failures.length) add('ok', 'odd', 'Conforms to the edition’s schema, as far as THREAD3 can check.');
		}
		if (stage === 'catalogue' || stage === 'apparatus' || stage === 'parallels') recallOnlyCheck(project, stage, add);
		if (stage === 'reread') {
			var firstModel = phaseModel(project, 'transcribe'), sr = secondReaderModel(project, 'independent', firstModel);
			if (sr.sameFamily) add('warn', 'same_family_reader', 'The blind reading uses ' + sr.model + ' (' + sr.family + '), the same family as the transcription it checks (' + firstModel + '): a second opinion from the same maker is not independent (editio-bench: judges should differ in family from the drafter). Set a model for the blind reading, or a project.tiers.second from another family.');
		}
		if (stage === 'review' && work) reviewChecks(project, work, add);
		if (stage === 'constitute' && work) constituteChecks(project, work, add);
		if (stage === 'publish') {
			var rv = project.phases.review;
			if (rv && rv.status !== 'approved' && rv.status !== 'skipped')
				add('warn', 'not_reviewed', 'The assembled edition has not been read whole: approve Review (or skip it) before publishing, or the edition goes out unreviewed.');
			if (work && !/<front\b/.test(work)) add('error', 'front', 'WORK should be a TEI <front> holding the front matter.');
			// Lesson 13.1: the reader needs an introduction that says what the witness is and how the edition was made
			else if (work) {
				var intro = (work.match(/<div\b[^>]*type="introduction"[^>]*>[\s\S]*?<\/div>/) || [''])[0];
				if (!intro) add('error', 'no_introduction', 'The front matter has no <div type="introduction">: write one on the work and its context, the witness (repository, shelfmark, date, support, hands, provenance), and how the edition was made.');
				else {
					var low = intro.replace(/<[^>]+>/g, ' ').toLowerCase();
					var miss2 = [['the editorial method (transcription, normalization, annotation)', /method|transcri|normali[sz]/], ['the language-model disclosure (which stages a model drafted and what a person checked)', /language model|\bai\b|machine|model-drafted|drafted by|llm/]].filter(function(x) { return !x[1].test(low); });
					if (miss2.length) add('warn', 'introduction_thin', 'The introduction does not state ' + miss2.map(function(x) { return x[0]; }).join(' or ') + '.');
				}
			}
			if (blocks.SETTINGS) {
				try {
					var st2 = parseJSON(blocks.SETTINGS, 'object');
					var fm = Array.isArray(st2.formats) ? st2.formats : [];
					var unknown = fm.filter(function(f) { return PUBLISH_FORMATS.indexOf(f) < 0; });
					if (!fm.length) add('warn', 'formats', 'SETTINGS names no formats; choose among ' + PUBLISH_FORMATS.join(', ') + '.');
					var dropped = PUBLISH_FORMATS.filter(function(f) { return fm.length && fm.indexOf(f) < 0; });
					if (dropped.length) add('warn', 'formats_dropped', 'The settings offer ' + fm.length + ' of the ' + PUBLISH_FORMATS.length + ' formats (' + fm.join(', ') + '). '
						+ 'Add ' + dropped.join(', ') + ' to "formats" to offer all ' + PUBLISH_FORMATS.length + '; they stay available on the Publish panel either way.');
					if (unknown.length) add('warn', 'formats', 'Unknown formats: ' + unknown.join(', ') + '. THREAD3 makes ' + PUBLISH_FORMATS.join(', ') + '.');
				} catch (e) { add('error', 'json', 'SETTINGS: ' + e.message); }
			}
			if (!approvedWork(project, 'assemble')) add('error', 'no_edition', 'Approve Assemble first: there is no edition to publish.');
		}
		var junk = chatResidue(blocks.WORK);
		if (junk.length) add('error', 'residue', 'Chat formatting inside the text, not part of the witness: '
			+ junk.slice(0, 6).map(function(j) { return '“' + j + '”'; }).join(', ') + (junk.length > 6 ? ' …' : '')
			+ '. Remove it; the transcription has no such marks.', junk.map(function(j) { return { label: j, find: j }; }));
		if (blocks.DECISIONS && blocks.WORK) {
			var unl = late('unlandedDecisions')(blocks.WORK, blocks.DECISIONS);
			if (unl.length) add('warn', 'decision_unlanded', unl.length + ' DECISIONS reading(s) do not appear in the final WORK line: '
				+ unl.slice(0, 6).map(function(u) { return 'line ' + u.line + ' (“' + u.reading + '”)'; }).join('; ')
				+ '. Verify that each decided reading was actually applied to WORK.',
				unl.map(function(u) { return { label: 'line ' + u.line, find: '<lb n="' + u.line + '"' }; }));
		}
		if (blocks.WORK && ['transcribe', 'reread', 'normalize', 'assemble'].indexOf(stage) >= 0) {
			var pjd = late('pageJoinDuplicates')(blocks.WORK);
			if (pjd.length) add('warn', 'page_join_dup', 'Word repeated across a page break (possible catchword or join duplicate): '
				+ pjd.slice(0, 6).map(function(d) { return '“' + d.word + '” (' + d.from + ' → ' + d.to + ')'; }).join('; ')
				+ '. Mark catchwords with <fw type="catch"> or remove the duplicate.',
				pjd.map(function(d) { return { label: d.from + '→' + d.to, find: d.word }; }));
		}
		if (blocks.WORK && (stage === 'transcribe' || stage === 'reread')) {
			var cef = late('croppedEdgeFragments')(project, blocks.WORK);
			if (cef.length) add('info', 'cropped_edge', cef.length + ' <supplied> restoration(s) sit on a line touching the image edge ('
				+ cef.slice(0, 6).map(function(x) { return 'line ' + x.line + ': “' + x.supplied + '”'; }).join('; ')
				+ '). Check whether the scan itself is cropped before restoring lost letters.');
		}
		late('integrityChecks')(project, stage, blocks, add);
		if (typeof T3TOOLS !== 'undefined') T3TOOLS.checks(project, stage, blocks, add);
		return out;
	}

	E.check = check; E.barelyRead = barelyRead; E.AXES = AXES; E.checkAxis = checkAxis; E.axisCounts = axisCounts;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
