/*
	edition/prompt.js - the prompts sent to the model, for a phase and for the
	blind independent reading. Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, FRAME = E.FRAME, HUMAN_IN_THE_LOOP = E.HUMAN_IN_THE_LOOP, PAGE_STAGES = E.PAGE_STAGES;   // constants, from parts loaded earlier
	// from the other parts, looked up when called, so the parts may load in any order
	// a stage Autopilot approved is not the editor's word: say so (Armenicus trial, 2026-12)
	function approverOf(project, s) { var ph = project.phases[s] || {}; return ph.approvedBy === 'autopilot' ? 'approved by Autopilot, not yet reviewed by the editor' : 'approved by the editor'; }
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var mainBlocks = late('mainBlocks'), oddSummary = late('oddSummary'), inkNote = late('inkNote'), rootLang = late('rootLang'),
		approved = late('approved'), approvedWork = late('approvedWork'), inputsFor = late('inputsFor'),
		materialParts = late('materialParts'), itemText = late('itemText'), cleanBrief = late('cleanBrief'),
		pageNote = late('pageNote');

	// a versional witness (a translation) with source-language variant material attached:
	// apparatus and commentary must say, unit by unit, what the version could be rendering
	function canonLang(l) {
		var k = E.langKey ? E.langKey(l) : String(l || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
		var map = { greek: 'grc', gre: 'grc', el: 'grc', arabic: 'ara', syriac: 'syc', syr: 'syc', hebrew: 'hbo', heb: 'hbo', latin: 'lat', la: 'lat', coptic: 'cop', armenian: 'arm', georgian: 'geo', geez: 'gez', ethiopic: 'gez' };
		return map[k] || k;
	}
	function vorlageNote(project, stage, inp) {
		if (stage !== 'apparatus' && stage !== 'commentary') return '';
		var it = project.item || {};
		var named = /versional|\bversion\b|translation/i.test([it.witness, it.title, project.identification].join(' '));
		var mats = (((inp || {}).materials) || []).map(function(ref) { return (project.materials || []).filter(function(m) { return m.id === ref.id; })[0]; })
			.filter(function(m) { return m && m.text && /<app\b/.test(m.text); });
		if (!named) {
			var wit = it.language ? canonLang(it.language) : '';
			mats = mats.filter(function(m) {
				var lm = /^\s*<[^>]*\bxml:lang="([^"]+)"/.exec(m.text) || /<div\b[^>]*\bxml:lang="([^"]+)"/.exec(m.text);
				return lm && wit && canonLang(lm[1]) !== wit;
			});
		}
		if (!mats.length) return '';
		return '# Vorlage assessment (this witness is a translation)\n\n'
			+ 'Source-language variant material is supplied with this prompt (' + mats.map(function(m) { return m.id; }).join(', ') + '). For each variant unit, state which source-language reading(s) this translation could plausibly render — plausible, unlikely, or ambiguous — and why: lexical equivalence, avoidance and explicitation, word order, or a source idiom flattened in translation. Distinguish translation technique (what a translator would produce from the same Vorlage) from a genuine Vorlage difference (a reading only the other source text explains); where the translation is silent or genuinely ambiguous between readings, say so rather than forcing a choice. Cite the material for every judgement.';
	}

	/*
		Script-specific spelling guidance for the hand being transcribed, keyed by the
		text's language (rootLang of the approved Transcribe/Layout work first, then the
		item's stated language, then the identification's). Injected into Transcribe and
		Reread prompts only: models smooth a hand's characteristic spellings (itacism,
		superscript endings, final forms, plene/defective spelling) into the standard
		spelling they expect, and the comparison then scores a reading that was never
		written. Every profile carries the same warning: keep apparent errors as
		written — restoring standard spelling is the checker's/Normalize stage's work.
		Returns prompt text, or '' when no profile matches the language.
	*/
	var SCRIPT_PROFILES = {
		grc: { label: 'Greek', points: [
			'Itacism: ει, η, ι and οι are written interchangeably for the same vowel sound (and ου/υ likewise) — transcribe the letters actually written; do not classicise an itacistic spelling to the classical one.',
			'ο and ω: later hands write ο for ω and ω for ο once the sounds have merged — record which letter is written, not the letter classical spelling expects.',
			'ει/ι and η/ι interchanges are common, and accents and breathings are often wrong or absent: copy the accentuation written (or its absence) as the standards direct; do not supply classical accents silently.',
			'Sigma is written in more than one form (lunate Ϲ, σ, ς): keep the form written at Transcribe; regular sigma placement belongs to Normalize.',
			'Nomina sacra and other abbreviations (overline, suspended endings) stand contracted: transcribe the contracted form as written; expansion belongs to Normalize.'
		] },
		lat: { label: 'Latin', points: [
			'Endings are often abbreviated with raised (superscript) letters — -us written with a superscript us, -ur with a superscript ur, -um/-bus with a stroke: transcribe the abbreviation as written, superscript or stroke included; do not expand it silently at Transcribe.',
			'ꝑ (per/prae), ꝓ (pro) and p̄ (p with a bar) are distinct abbreviation signs: keep the sign written; do not reduce ꝑ to a plain p or expand it to per silently.',
			'e, æ (ae ligature) and ę (e caudata) are written for the same vowel(s): transcribe the letter written — e, æ or ę; resolving ę/æ belongs to Normalize.',
			'ſ (long s) and s are one letter in two positional forms (long s first and inside the word, round s last): keep ſ where it is written, as the standards direct; the pair is not a reading difference.',
			'u/v and i/j are not yet distinguished in many hands: write the letterform you see, consistently, as the standards direct.'
		] },
		hbo: { label: 'Hebrew', points: [
			'Final forms matter: ך ם ן ף ץ close a word where medial כ מ נ פ צ stand inside it — transcribe the final form at word-end as written; do not replace it with the medial letter.',
			'Vav and yod are interchanged in some hands, and both serve as matres lectionis: plene and defective spellings are both written — keep the spelling written; do not restore a full (plene) spelling.',
			'Word-final ה and א are also interchanged in later hands: record the letter written.',
			'Pointing is often absent or sporadic in medieval manuscripts: do not add vowel points silently; pointing follows the standards and belongs to Normalize.'
		] },
		cop: { label: 'Coptic', points: [
			'Greek letters stand inside Coptic words (and Coptic letters ⲁ–ⲱ spell Greek sounds): transcribe the letter written, in the script written.',
			'A supralinear stroke over vowels, nomina sacra and abbreviations is part of the writing: keep it as the standards prescribe; do not expand a contracted nomen sacrum silently.',
			'Dialectal vowel spellings differ (ⲁ/ⲉ/ⲏ, ⲟ/ⲱ between dialects such as Bohairic and Fayyumic): record the vowel written, not the familiar standard form.'
		] },
		gez: { label: 'Ge’ez / Ethiopic', points: [
			'Each consonant is written in seven orders (vowel qualities) of fidäl: transcribe the order-sign actually written, including the 6th-order form that closes a syllable on the consonant alone.',
			'Historically interchangeable letters (ሀ/ሐ, ሰ/ሠ, ጸ/ፀ and the like) are spelt variously by hand and period: keep the fidäl written; do not classicise to the modern standard spelling.',
			'Keep word division as written: ፡ dividers and unspaced strings are written evidence, not errors to tidy away.'
		] }
	};
	var SCRIPT_KEEP = 'Keep apparent errors as written: a spelling that looks wrong, archaic or inconsistent may be exactly what the hand wrote — transcribe it, and mark a doubtful letter unclear or cert="low" rather than guessing the standard word. Restoring standard spelling is later, deterministic work (the checker and the Normalize stage restore the standard form where the edition’s standards require it); a smoothed standard form here hides a reading difference.';
	function scriptKeyOf(lang) {
		var l = canonLang(lang);
		if (/greek|^grc$|^gre$|^el$/.test(l)) return 'grc';
		if (/latin|^lat$|^la$/.test(l)) return 'lat';
		if (/hebrew|^hbo$|^heb$|^he$/.test(l)) return 'hbo';
		if (/coptic|^cop$/.test(l)) return 'cop';
		if (/ge[’']?ez|ethiopic|^gez$|^eth$|^am$|amharic/.test(l)) return 'gez';
		return '';
	}
	function scriptProfile(project, xml) {
		var lang = '';
		if (typeof project === 'string') lang = rootLang(project) || project;
		else if (project) {
			var work = '';
			try { work = approvedWork(project, 'transcribe') || approvedWork(project, 'layout') || ''; } catch (e) {}
			lang = rootLang(String(work || '')) || (project.item && project.item.language) || '';
			if (!lang && project.identification) {
				try {
					var id = JSON.parse(String(project.identification));
					var lv = id && id.language;
					lang = lv && typeof lv === 'object' ? String(lv.value || '') : String(lv || '');
				} catch (e) {}
			}
		}
		if (xml) lang = rootLang(String(xml)) || lang;
		var p = SCRIPT_PROFILES[scriptKeyOf(lang)];
		if (!p) return '';
		return '# Script profile (' + p.label + ')\n\nFor this hand, expect:\n\n'
			+ p.points.map(function(x) { return '- ' + x; }).join('\n')
			+ '\n- ' + SCRIPT_KEEP;
	}

	/*
		The prompt for one cycle of one phase: the skill's common rules plus the
		human-in-the-loop note as system prompt; the item, what earlier phases
		established, the materials, the stage's instructions, the editor's
		guidance and, on a redraft, the previous draft with the editor's comments.
	*/
	function buildPrompt(project, stage, skill, opts) {
		opts = opts || {};
		var system = skill.common + '\n\n' + HUMAN_IN_THE_LOOP;
		var parts = [];
		function text(t) { parts.push({ type: 'text', text: t }); }

		text('# The item\n\n' + itemText(project.item));
		if (stage !== 'orient') {
			text('# Identification\n\n' + (project.identification || '(none yet)'));
			text('# Editorial standards\n\n' + (project.standards || '(none yet)'));
		}
		var off = STAGES.filter(function(s) { return project.phases[s].status === 'skipped'; });
		var odd = approvedWork(project, 'odd');
		// Layout writes a record, not TEI: THREAD3 makes the markup, so the schema is not the model's concern
		if (odd && STAGES.indexOf(stage) > STAGES.indexOf('odd') && stage !== 'layout')
			text('# The edition’s schema (' + approverOf(project, 'odd') + ')\n\nUse only the elements, attributes and values this customization allows.\n\n' + oddSummary(odd));
		if (odd && STAGES.indexOf(stage) > STAGES.indexOf('odd') && stage !== 'publish' && stage !== 'layout') {
			var pst = E.phaseSchemaText(E.phaseSchema(project, stage), project);
			if (pst) text(pst);
		}
		if (stage === 'odd') text('# Which TEI P5 module each element belongs to\n\nA moduleRef may include only its own module\u2019s elements: list each element under the module named here.\n\n'
			+ Object.keys(E.TEI_MODULES).map(function(m) { return '- ' + m + ': ' + E.TEI_MODULES[m]; }).join('\n'));
		if (stage === 'plan' && off.length) text('# Phases the editor has switched off\n\n' + off.join(', ') + '. Write no brief for them.');
		if (STAGES.indexOf(stage) > 1) text('# Your brief for this stage\n\n' + cleanBrief(project.briefs[stage]));
		// only notes from stages before this one: a later stage's notes quote readings this stage has yet to make
		var notesBefore = project.notes.filter(function(n) { var i = STAGES.indexOf(n.stage); return i < 0 || i < STAGES.indexOf(stage); });
		if (notesBefore.length) {
			text('# Notes from earlier stages\n\n' + notesBefore.map(function(n) {
				return '## from ' + n.stage + '\n' + n.text;
			}).join('\n\n'));
		}

		var inp = stage === 'orient' || stage === 'plan' ? { stages: [], materials: project.materials.map(function(m) { return { id: m.id, files: null }; }) }
			: inputsFor(project, stage);
		if (stage === 'assemble') {
			text('# Approved stage outputs (insert with <include stage="NAME"/>)\n\n' + STAGES.filter(function(s) { return FRAME.indexOf(s) < 0; }).map(function(s) {
				var a = approved(project, s);
				return a && a.WORK ? '## ' + s + ' (' + a.WORK.length + ' characters)' : '## ' + s + ': none';
			}).join('\n'));
			inp.materials = [];
			// the brief's INPUTS and the fixed frame inputs, so the prompt lists what the brief shows
			var named = ((project.briefs.assemble || {}).inputs || []).map(String);
			inp.stages = STAGES.filter(function(s) { return (['catalogue', 'collate', 'apparatus', 'layout'].indexOf(s) >= 0 || named.indexOf(s) >= 0) && approved(project, s); });
		}
		if (stage === 'review') {
			var asm = approved(project, 'assemble');
			text('# The assembled edition (approved at Assemble)\n\n' + (asm && asm.WORK ? E.splice(asm.WORK, project) : '(Assemble is not approved: there is no edition to review.)'));
			if (!(((project.briefs.review || {}).inputs) || []).some(function(n) { return /^R\d+/.test(String(n)); })) inp.materials = [];
		}
		inp.stages.forEach(function(s) {
			var a = approved(project, s);
			var bl = mainBlocks(s).filter(function(b) { return a[b]; });
			// with other blocks after it, WORK is labelled too, so they do not read as text trailing the XML (Armenicus trial, 2026-12)
			var body = bl.map(function(b) {
				return b === 'WORK' ? (opts.page && opts.page.chunkText && opts.page.sourceStage === s ? '=== WORK ===\n' + opts.page.chunkText : (bl.length > 1 ? '=== WORK ===\n' : '') + approvedWork(project, s)) : '=== ' + b + ' ===\n' + a[b];
			}).join('\n\n');
			text('# Output of stage ' + s + ' (' + approverOf(project, s) + ')\n\n' + body);
		});

		var gp = E.glossPrompt(project, stage);
		if (gp) text(gp);
		var reqs = project.requests;
		if (reqs.length) {
			text('# Your requests so far\n\nDo not ask again for anything listed here, in any wording: an open request is still pending, a declined one will not be supplied (work from what you have and say in NOTES what that leaves uncertain), a fulfilled one is among the materials.\n\n' + reqs.map(function(r) {
				return r.id + ' (' + r.status + (r.material ? ' as ' + r.material : '') + '): ' + r.need
					+ (r.reply ? '\n  Editor’s reply: ' + r.reply : '');
			}).join('\n'));
		}
		if (inp.materials.length) {
			// an inventory first, so the model cannot report a delivered image (a manifest's verso, say) as missing
			text('# Materials\n\nDelivered with this prompt: ' + inp.materials.map(function(ref) {
				var m = project.materials.filter(function(x) { return x.id === ref.id; })[0];
				if (!m) return ref.id;
				var ims = (m.images || []).filter(function(im) { return (!ref.files || ref.files.indexOf(im.name) >= 0) && (!opts.page || (opts.page.id === m.id && opts.page.file === im.name) || m.sameSheetAs === opts.page.id); });
				return m.id + (ims.length ? ' (' + ims.length + ' image' + (ims.length > 1 ? 's' : '') + ': ' + ims.map(function(im) { return im.name; }).join(', ') + (m.manifest ? '; from a IIIF manifest' : '') + ')' : m.text ? ' (text)' : '');
			}).join('; ') + '. Every image listed here is attached below; do not say one was not delivered. If an image is unreadable, say which and why.\n');
			parts = parts.concat(materialParts(project, inp.materials, opts.maxImages || 12, opts.page, stage));
		}
		else if (stage !== 'orient') text('# Materials\n\n(none attached to this stage)');

		var vn = vorlageNote(project, stage, inp);
		if (vn) text(vn);

		if (stage === 'collate' && project.baseline && project.baseline.apps) {
			text('# Deterministic alignment (made by THREAD3 without a model)\n\n'
				+ 'THREAD3 has aligned this witness word by word with the witnesses whose text it holds ('
				+ project.baseline.witnesses.slice(1).filter(function(w) { return !w.of; }).map(function(w) { return w.label; }).join(', ') + '). '
				+ 'For those witnesses, take the readings from this alignment: do not add, drop or change a reading of theirs. '
				+ 'Your part is to check the units, classify each variant (orthographic or substantive), explain it in NOTES, '
				+ 'and add any other witness only from supplied materials, or from memory marked cert="low".'
				+ (project.baseline.witnesses.some(function(w) { return w.of && w.cited; })
					? ' A <witness> with corresp is the corrections in the witness it points to, kept apart from its first hand: cite it only where the corrected text differs, as the alignment does.' : '')
				+ '\n\n' + project.baseline.xml);
		}
		if (typeof T3TOOLS !== 'undefined') {
			var tp = T3TOOLS.prompt(project, stage, opts);
			if (tp) text(tp);
		}
		if (opts.independent) text('# Independent reading of the section\n\n' + opts.independent);

		var ids = stage === 'orient' || stage === 'plan' ? [] : approvedIds(project, stage);
		if (ids.length) text('# xml:ids in the approved stages\n\nA pointer (corresp, ref, target, wit, source) may use only these ids or ids you define in this draft; where none fits, leave the link out.\n\n'
			+ ids.slice(0, 300).join(' ') + (ids.length > 300 ? ' (and ' + (ids.length - 300) + ' more)' : ''));
		text('# Well-formed XML\n\nEvery element you open in WORK must be closed inside its parent; THREAD3 parses the draft before any other check.');
		if (PAGE_STAGES.indexOf(stage) >= 0) { var ik = inkNote(project, opts.page); if (ik) text(ik); }
		if (stage === 'transcribe' || stage === 'reread') { var sp = scriptProfile(project); if (sp) text(sp); var sn = E.signNote(project); if (sn) text(sn); }
		text('# Your task: stage ' + stage + '\n\n' + skill.stages[stage]);
		text(conductNote(stage));
		if (opts.page) text(pageNote(opts.page));

		var lang = project.item && project.item.language;
		if (lang && stage !== 'orient') text('# Language\n\nThe identification gives the language as: ' + lang + '. Use that value wherever a language is stated (xml:lang, textLang, NOTES). Do not substitute another from memory; if a material shows it is wrong, say so in NOTES and cite the material.');
		var earlier = ((project.phases && project.phases[stage] && project.phases[stage].cycles) || []).slice(0, -1)
			.filter(function(c) { return c.guidance || c.feedback; });
		if (earlier.length > 1) text('# Guidance and comments from earlier cycles of this stage (still in force unless the latest says otherwise)\n\n'
			+ earlier.slice(0, -1).map(function(c) { return '- Cycle ' + c.n + ': ' + [c.guidance, c.feedback].filter(Boolean).join(' / '); }).join('\n'));
		if (opts.guidance) text('# Guidance from the editor for this stage\n\n' + opts.guidance);
		if (opts.previous) {
			text('# Your previous draft of this stage\n\n' + opts.previous.response);
			var since = opts.previous.at ? project.materials.filter(function(m) { return m.added > opts.previous.at; }) : [];
			if (since.length) text('# Materials supplied since that draft\n\n' + since.map(function(m) { return m.id + (m.label ? ' (' + m.label + ')' : '') + (m.request ? ', in answer to ' + m.request : ''); }).join('\n')
				+ '\n\nThey are among the materials above. Read them, and revise every field they bear on: do not carry a field over from the previous draft without checking it against them.');
			var told = E.checksForModel(opts.previous.checks);   // not the ones meant for the editor alone (unknown-words.js)
			if (told.length)
				text('# What THREAD3’s checks found in that draft (verbatim)\n\nFix every error; fix each warning or say in NOTES why it stands.\n\n'
					+ told.map(function(x) { return '- ' + x.level + ' [' + x.code + ']: ' + x.msg; }).join('\n'));
			text('# The editor’s comments on that draft\n\n' + (opts.previous.feedback || '(none)')
				+ (opts.previous.curatedChanged ? '\n\nThe editor also edited your draft; their version follows. Start from it.\n\n'
					+ blocksToText(opts.previous.curated) : '')
				+ '\n\nRedraft the whole stage, returning every block.');
		}
		var shapes = E.shapeNote(mainBlocks(stage).concat(['REQUESTS', 'PLAN CHANGES']));
		if (shapes) text(shapes);
		return { system: system, parts: parts };
	}

	// every xml:id defined in the stages approved before this one, in order, without repeats
	function approvedIds(project, stage) {
		var seen = {}, out = [];
		STAGES.slice(0, STAGES.indexOf(stage)).forEach(function(s) {
			var w = approved(project, s) && approvedWork(project, s);
			String(w || '').replace(/xml:id="([^"]+)"/g, function(m, id) { if (!seen[id]) { seen[id] = 1; out.push(id); } return m; });
		});
		return out;
	}

	// the blind second transcription before reread: images and standards only
	function buildIndependentPrompt(project, skill, page) {
		var parts = [{ type: 'text', text: '# The item\n\n' + itemText(project.item) },
			{ type: 'text', text: '# Editorial standards\n\n' + (project.standards || '(none)') }];
		var tr = inputsFor(project, 'transcribe').materials;
		var imgMats = tr.filter(function(r) {
			var m = project.materials.filter(function(x) { return x.id === r.id; })[0];
			return m && m.images && m.images.length;
		});
		var mp = materialParts(project, imgMats, 12, page).filter(function(p) {
			return p.type === 'image_url' || /^\[/.test(p.text);   // the images and their labels, not the texts
		});
		parts = parts.concat(mp);
		var ik = inkNote(project, page);
		if (ik) parts.push({ type: 'text', text: ik });
		// the list says how signs are written, not what the page reads, so the reading stays blind
		var sn = E.signNote(project);
		if (sn) parts.push({ type: 'text', text: sn });
		parts.push({ type: 'text', text: '# Your task\n\n' + skill.independent });
		if (page) parts.push({ type: 'text', text: pageNote(page) });
		return { system: skill.common, parts: parts };
	}

	/*
		Rules every phase prompt carries: requests
		by name, decisions as proposals, and (in Orient) a report of what the
		image itself shows before any identification is drawn from memory.
	*/
	function conductNote(stage) {
		var t = ['# How to report',
			'- REQUESTS: ask only for material you cannot get from what is attached. Name the file or source you want (a catalogue record, a higher-resolution scan of a named leaf) rather than describing it in general terms, and never ask for a material already listed above.',
			'- DECISIONS: write each as a proposal for the editor ("Propose: ..."), with your reason. Do not write that the editor confirmed, adopted or instructed something unless their guidance above says so in words; the editor decides at approval.',
			'- Do not claim to have checked anything "by eye" or against a source you were not given.'];
		t.push('- Cite the material (R1, R2 …) for every claim about language, script or date; a claim you cannot tie to a material is marked from memory, unverified.');
		t.push('- If what you would request is already among the materials (a verso shown blank on a manifest canvas, say), say so, naming the material and page, instead of asking for it.');
		if (stage === 'plan') t.push('- In NOTES, for each identification claim, say what the materials show for it and which material, so the editor can tick it with evidence or leave it flagged.');
		if (stage === 'transcribe' || stage === 'reread') t.push('- Keep word spacing as written: do not run a numeral or fraction into the next word, or join words the hand separates.');
		if (stage === 'reread') t.push('- In DECISIONS, start each entry with the exact line id shown in "# Where the two readings differ" (including any page or column prefix, e.g. "line 43v.L.L1: Propose: ...").');
		if (stage === 'orient') t.push('- Start NOTES with what you can read or see in the image itself (script, layout, legible words, number of columns and lines), kept apart from what you know or infer from elsewhere. Say which identification claims rest on the image and which on memory.');
		return t.join('\n');
	}

	function blocksToText(blocks) {
		return Object.keys(blocks).map(function(k) { return '=== ' + k + ' ===\n' + blocks[k]; }).join('\n\n');
	}

	function promptToText(p) {
		return '## SYSTEM\n\n' + p.system + '\n\n## USER\n\n' + p.parts.map(function(x) {
			return x.type === 'text' ? x.text : '[image: ' + (x.image_url.url.slice(0, 5) === 'data:' ? 'uploaded file' : x.image_url.url) + ']';
		}).join('\n\n');
	}

	/*
		Before a project exists: the editor says in their own words what they want
		to make, and the model proposes the New Project form. Nothing is created
		until the editor has seen the proposal in the form and pressed Create.
	*/
	function describePrompt(text, scopes, optional) {
		var sc = Object.keys(scopes).map(function(k) { return '- ' + k + ': ' + scopes[k].label + '. ' + scopes[k].blurb; }).join('\n');
		return {
			system: 'You help a scholar set up a digital edition of one section of one written witness (a manuscript page, papyrus or inscription) in THREAD3. '
				+ 'From their description, propose the settings of the New Project form. Use what you know to identify the witness precisely: holding institution, city and shelfmark. '
				+ 'Where you are not sure, say so in "uncertain" rather than guessing, and leave a field empty rather than inventing it. Reply with one JSON object and nothing else.',
			parts: [{ type: 'text', text: '# The scholar\u2019s description\n\n' + text + '\n\n'
				+ '# The form\n\nReply with this JSON object:\n\n'
				+ '{\n  "scope": one of the keys below,\n  "phases_off": [optional phases to leave out, from: ' + optional.join(', ') + '],\n'
				+ '  "witness": "City, Institution, shelfmark (and common name, if any)",\n  "section": "the part to edit, e.g. f. 132r or Isaiah 1:16-24",\n'
				+ '  "title": "a short project title",\n  "language": "the language of the text",\n  "target_language": "the language to translate into (default English)",\n'
				+ '  "notes": "anything the model should know in later phases: the editor\u2019s aims, conventions, sources they trust",\n'
				+ '  "identification": {each claim about the witness, keyed by field name (e.g. witness_shelfmark, date, script, language, contents): {"value": ..., "confidence": "high"|"medium"|"low", "verify": true|false}; nothing you only remember is "high"; include "unknowns"},\n'
				+ '  "standards": "the editorial standards for this edition: conventions for transcription, normalisation and translation, fitted to its aims",\n'
				+ '  "requests": [materials to ask the editor for first, each {"id": "Q1", "kind": "image"|"text"|"reference", "need": "...", "why": "..."}],\n'
				+ '  "uncertain": ["each identification you are not sure of, and why"],\n  "reasoning": "two or three sentences on why these settings"\n}\n\n'
				+ '# Scopes\n\n' + sc }]
		};
	}
	function parseSuggestion(text, scopes, optional) {
		var j = E.parseJSON(String(text).replace(/^[\s\S]*?```(?:json)?\s*([\s\S]*?)```[\s\S]*$/, '$1'), 'object');
		function str(v) { return typeof v === 'string' ? v.trim() : ''; }
		return {
			scope: scopes[j.scope] ? j.scope : 'full',
			off: (Array.isArray(j.phases_off) ? j.phases_off : []).filter(function(s) { return optional.indexOf(s) >= 0; }),
			witness: str(j.witness), section: str(j.section), title: str(j.title), language: str(j.language),
			target_language: str(j.target_language), notes: str(j.notes),
			identification: j.identification && typeof j.identification === 'object' && !Array.isArray(j.identification) ? j.identification : null,
			standards: str(j.standards), requests: Array.isArray(j.requests) ? j.requests.filter(function(r) { return r && r.need; }) : [],
			uncertain: (Array.isArray(j.uncertain) ? j.uncertain : []).map(String), reasoning: str(j.reasoning)
		};
	}

	E.describePrompt = describePrompt; E.parseSuggestion = parseSuggestion;
	E.approvedIds = approvedIds; E.buildPrompt = buildPrompt; E.buildIndependentPrompt = buildIndependentPrompt; E.scriptProfile = scriptProfile; E.blocksToText = blocksToText; E.conductNote = conductNote; E.promptToText = promptToText;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
