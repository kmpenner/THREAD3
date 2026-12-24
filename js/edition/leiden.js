/*
	edition/leiden.js - the Leiden sigla editors of papyri, inscriptions and
	scrolls type, turned into EpiDoc TEI. papyri.info's Leiden+ and
	saga-scribe let an editor write [abc] for lost letters, 〚abc〛 for an
	erasure, a(bc) for an expanded abbreviation and an underdot for a doubtful
	letter, and produce the TEI from that. leidenToTEI does the same for a
	Transcribe or Reread draft; leidenShorthand finds the sigla a draft still
	has, for the check that offers the conversion. Markup already in the draft,
	comments and notes are left as they are. String-based, like tei.js.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var OPEN = '\uE000', SHUT = '\uE001', PH = /\uE000(\d+)\uE001/g;
	var NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1 };
	// words an editor writes in brackets instead of a gap (the bracket_gap check)
	var REMARK = /^(illegible|unreadable|unclear|lacuna|gap|lost|missing|damaged|damage|torn|hole|erased|erasure)\b\s*(.*)$/i;
	// ... or after the extent: [two lines lost], [ca. 3 letters illegible]
	var REMARK_AFTER = /^((?:(?:ca?|circa)\.?\s*)?(?:\d+(?:\s*[-–]\s*\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|an?|several|some)?\s*(?:letter|character|char|word|line)s?)\s+(illegible|unreadable|unclear|lost|missing|damaged|erased)$/i;
	// the remarks the bracket_gap check already reports, left out of leidenShorthand
	var BRACKET_GAP = /^(?:illegible|unclear|lacuna|gap|damaged|torn|\?|\.\.\.|…)/i;

	function isElement(name) { return !!(E.MODULE_OF && Object.prototype.hasOwnProperty.call(E.MODULE_OF, name)); }
	function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

	// a store of markup, each piece standing in the text as one placeholder so
	// that no later pass reads inside a tag or a note
	function Store() { this.items = []; }
	Store.prototype.put = function(xml, kind, name) { this.items.push({ xml: xml, kind: kind, name: name || '' }); return OPEN + (this.items.length - 1) + SHUT; };
	Store.prototype.restore = function(s) { var it = this.items; return s.replace(PH, function(m, i) { return it[+i].xml; }); };
	Store.prototype.has = function(name) { return this.items.some(function(x) { return x.name === name; }); };
	// a gap or space this converter made: content, unlike a tag, so worth wrapping
	Store.prototype.gen = function(xml) { return this.put(xml, 'empty', '#gen'); };

	function protect(s, st) {
		s = s.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>/g, function(m) { return st.put(m, 'empty'); });
		// an editor's note or description is prose: its brackets are the editor's own
		s = s.replace(/<(note|desc|figDesc)\b[^>]*>[\s\S]*?<\/\1\s*>/g, function(m) { return st.put(m, 'empty'); });
		return s.replace(/<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g, function(m, close, name, attrs, empty, at, all) {
			// <abc> with no attributes is Leiden for letters the scribe left out,
			// unless it names a TEI element (<lb> left unclosed is still markup)
			// or one closed later in the draft
			if (!close && !empty && !attrs && !isElement(name) && all.slice(at + m.length).search(new RegExp('</' + reEsc(name) + '\\s*>')) < 0) return m;
			return st.put(m, close ? 'close' : empty ? 'empty' : 'open', name);
		});
	}

	// wrap content in an element, splitting it where it crosses a tag it does
	// not close (a bracket opened in one <w> and closed in the next), and
	// leaving the spaces at either end outside
	function wrap(st, open, name, content) {
		var close = '</' + name + '>', re = /\uE000(\d+)\uE001/g, m, toks = [], stack = [];
		while ((m = re.exec(content))) toks.push({ at: m.index, end: re.lastIndex, it: st.items[+m[1]], cut: false });
		toks.forEach(function(t) {
			if (t.it.kind === 'open') stack.push(t);
			else if (t.it.kind === 'close') {
				var j = stack.length - 1;
				while (j >= 0 && stack[j].it.name !== t.it.name) j--;
				if (j < 0) t.cut = true;
				else stack.splice(j).slice(1).forEach(function(u) { u.cut = true; });
			}
		});
		stack.forEach(function(t) { t.cut = true; });
		var out = '', from = 0;
		function seg(text) {
			var lead = /^\s*/.exec(text)[0], rest = text.slice(lead.length), trail = /\s*$/.exec(rest)[0], core = rest.slice(0, rest.length - trail.length);
			if (!core.replace(PH, '').trim() && !(core.match(PH) || []).some(function(p) { return st.items[+/\d+/.exec(p)[0]].name === '#gen'; })) return text;
			return lead + st.put(open, 'open', name) + core + st.put(close, 'close', name) + trail;
		}
		toks.forEach(function(t) { if (t.cut) { out += seg(content.slice(from, t.at)) + content.slice(t.at, t.end); from = t.end; } });
		return out + seg(content.slice(from));
	}

	function gapTag(reason, q) {
		var a = '<gap reason="' + reason + '"';
		if (q.min != null) a += ' atLeast="' + q.min + '" atMost="' + q.max + '"';
		else if (q.n != null) a += ' quantity="' + q.n + '"';
		else a += ' extent="unknown"';
		if (q.low) a += ' precision="low"';
		return a + ' unit="' + (q.unit || 'character') + '"/>';
	}
	function number(w) { return /^\d+$/.test(w) ? +w : NUMBER[String(w).toLowerCase()]; }
	// "3 letters", "ca. 2 words", "two lines", "2-3 letters": how much, and of what
	function extent(rest) {
		var m = /(?:\b(ca?|circa)\.?\s*)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|an?)(?:\s*[-–]\s*(\d+))?\s*(letter|character|char|word|line)s?\b/i.exec(rest);
		var u = /\b(letter|character|char|word|line)s?\b/i.exec(rest);
		var unit = function(x) { x = x.toLowerCase(); return x === 'word' || x === 'line' ? x : 'character'; };
		if (!m) return { unit: u ? unit(u[1]) : 'character' };
		var q = { unit: unit(m[4]), low: !!m[1] };
		if (m[3]) { q.min = number(m[2]); q.max = +m[3]; } else q.n = number(m[2]);
		return q;
	}
	// a remark in brackets, [illegible 3 letters] or [lacuna], as a gap
	function remark(st, c) {
		var bare = c.replace(PH, '').trim(), r = REMARK.exec(bare), w, q;
		if (r) { w = r[1].toLowerCase(); q = extent(r[2]); }
		else if ((r = REMARK_AFTER.exec(bare))) { w = r[2].toLowerCase(); q = extent(r[1]); }
		else return null;
		if (/^(illegible|unreadable|unclear)$/.test(w)) return st.gen(gapTag('illegible', q));
		if (/^eras/.test(w)) return st.gen('<del rend="erasure">' + gapTag('illegible', q) + '</del>');
		return st.gen(gapTag('lost', q));
	}

	// what stands inside [ ]: lost letters restored, and gaps of a known or unknown size
	var GAP = /\.?\bca?\.\s?(\d+)|\.(\d+)|\.\?|\.{2,}|…+|[-–—](?:\s*[-–—])+/g;
	function lost(st, c) {
		var r = remark(st, c);
		if (r) return r;
		var bare = c.replace(PH, '').trim();
		// [], [-], [?]: lost, extent unknown (keeping any markup inside)
		if (!bare || /^[-–—?]$/.test(bare)) return st.gen(gapTag('lost', {})) + (c.match(PH) || []).join('');
		var low = /[^.]\?\s*$/.test(c);
		if (low) c = c.replace(/\?(\s*)$/, '$1');
		var out = '', from = 0, m, open = '<supplied reason="lost"' + (low ? ' cert="low"' : '') + '>';
		GAP.lastIndex = 0;
		while ((m = GAP.exec(c))) {
			out += wrap(st, open, 'supplied', c.slice(from, m.index));
			var t = m[0], q = m[1] ? { n: +m[1], low: true } : m[2] ? { n: +m[2] } : /^\.+$/.test(t) ? { n: t.length } : {};
			out += st.gen(gapTag('lost', q));
			from = GAP.lastIndex;
		}
		return out + wrap(st, open, 'supplied', c.slice(from));
	}
	function brackets(st, s) { return s.replace(/\[([^\[\]]*)\]/g, function(m, c) { return lost(st, c); }); }
	function erasure(st, c) { return wrap(st, '<del rend="erasure">', 'del', brackets(st, c).replace(/(^|\s)\.(\d+|\?)/g, function(m, sp, n) { return sp + st.gen(gapTag('illegible', n === '?' ? {} : { n: +n })); })); }

	// 1. text  2. text ... as <lb n="1"/>, only when every line is numbered in turn
	function lineNumbers(st, s) {
		if (st.has('lb')) return s;
		var lines = s.split('\n'), head = /^((?:\s|\uE000\d+\uE001)*)(\d+)\.\s+/, nums = [];
		for (var i = 0; i < lines.length; i++) {
			if (!lines[i].replace(PH, '').trim()) continue;
			var m = head.exec(lines[i]);
			if (!m) return s;
			nums.push(+m[2]);
		}
		if (nums.length < 2 || nums.some(function(n, k) { return k && n !== nums[k - 1] + 1; })) return s;
		return lines.map(function(l) { return l.replace(head, function(m, lead, n) { return lead + st.put('<lb n="' + n + '"/>', 'empty'); }); }).join('\n');
	}

	function underdots(st, s, opts) {
		s = s.replace(/[ạẹịọụỵẠẸỊỌỤỴ]/g, function(ch) { return ch.normalize('NFD'); });
		// not in Syriac, where a dot below is an ordinary point (it tells men from man)
		s = s.replace(/(?:(?!\p{Script=Syriac})\p{L}(?:(?!\u0323)\p{M})*\u0323\p{M}*)+/gu, function(m) { return st.put('<unclear>', 'open', 'unclear') + m.replace(/\u0323/g, '') + st.put('</unclear>', 'close', 'unclear'); });
		if (opts.djd) {
			// DJD: a dot above a probable letter, a circlet above a possible one
			s = s.replace(/(?:\p{L}(?:(?!\u05C4)\p{M})*\u05C4\p{M}*)+/gu, function(m) { return st.put('<unclear>', 'open', 'unclear') + m.replace(/\u05C4/g, '') + st.put('</unclear>', 'close', 'unclear'); });
			s = s.replace(/(?:\p{L}(?:(?!\u05AF)\p{M})*\u05AF\p{M}*)+/gu, function(m) { return st.put('<unclear cert="low">', 'open', 'unclear') + m.replace(/\u05AF/g, '') + st.put('</unclear>', 'close', 'unclear'); });
		}
		return s;
	}

	/*
		Leiden to TEI. [abc] lost and restored, [abc?] doubtfully; [.3], [...],
		[ca.5], [---] lost letters not restored; .3 illegible letters; 〚abc〛 or
		[[abc]] erased; <abc> omitted by the scribe; {abc} written in error;
		\abc/ added above the line, /abc\ below; κ(ύριο)ς an abbreviation
		expanded; vac.3 or vacat a space left blank; an underdot a doubtful
		letter (except in Syriac); "1. " at the head of every line a line number. opts.djd also
		reads the DJD dot and circlet above Hebrew letters. Remarks in brackets
		([illegible], [lacuna 2 words]) become gaps too.
	*/
	function leidenToTEI(text, opts) {
		opts = opts || {};
		var st = new Store(), s = protect(String(text == null ? '' : text), st);
		s = lineNumbers(st, s);
		s = s.replace(/(^|[^\p{L}])vac(?:at|\.)(?:\s?(\d+|\?))?(?!\p{L})/gu, function(m, pre, n) {
			return pre + st.gen('<space ' + (n && n !== '?' ? 'quantity="' + n + '"' : 'extent="unknown"') + ' unit="character"/>');
		});
		s = s.replace(/〚([^〚〛]*)〛/g, function(m, c) { return erasure(st, c); });
		s = s.replace(/\[\[((?:[^\[\]]|\[[^\[\]]*\])*?)\]\]/g, function(m, c) { return erasure(st, c); });
		s = brackets(st, s);
		s = s.replace(/\{([^{}]*\p{L}[^{}]*)\}/gu, function(m, c) { return wrap(st, '<surplus>', 'surplus', c); });
		s = s.replace(/<(\S(?:[^<>\n]*\S)?)>/g, function(m, c) {
			var low = /\?$/.test(c);
			return wrap(st, '<supplied reason="omitted"' + (low ? ' cert="low"' : '') + '>', 'supplied', low ? c.slice(0, -1) : c);
		});
		s = s.replace(/\\([^\\/\n]+)\//g, function(m, c) { return wrap(st, '<add place="above">', 'add', c); });
		s = s.replace(/\/([^\\/\n]+)\\/g, function(m, c) { return wrap(st, '<add place="below">', 'add', c); });
		s = s.replace(/[\p{L}\p{M}]*(?:\([\p{L}\p{M}]+\)[\p{L}\p{M}]*)+/gu, function(m) {
			if (!m.replace(/\([^)]*\)/g, '')) return m;
			return st.put('<expan>', 'open', 'expan') + m.replace(/\(([^)]*)\)/g, function(x, c) { return st.put('<ex>', 'open', 'ex') + c + st.put('</ex>', 'close', 'ex'); }) + st.put('</expan>', 'close', 'expan');
		});
		s = s.replace(/(^|[\s\uE001])\.(\d+|\?)(?![\d.])/g, function(m, pre, n) { return pre + st.gen(gapTag('illegible', n === '?' ? {} : { n: +n })); });
		s = underdots(st, s, opts);
		s = s.replace(/&(?!(?:[A-Za-z][\w.-]*|#\d+|#x[0-9A-Fa-f]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		return st.restore(s);
	}

	/*
		The Leiden sigla a draft still holds, one example of each kind, for
		the check. Brackets around a remark ([illegible]) are left to
		bracket_gap, and markup, comments and notes are not read.
	*/
	function leidenShorthand(text, opts) {
		opts = opts || {};
		var st = new Store(), s = protect(String(text || ''), st), found = [];
		function see(re, keep) {
			var m;
			re.lastIndex = 0;
			while ((m = re.exec(s))) {
				var t = (m[1] != null ? m[1] : m[0]).replace(PH, ' ').replace(/\s+/g, ' ').trim();
				if (t && (!keep || keep(t)) && found.indexOf(t) < 0) found.push(t);
				if (!re.global) break;
			}
		}
		see(/〚[^〚〛]*〛|\[\[(?:[^\[\]]|\[[^\[\]]*\])*?\]\]/g);
		see(/\[[^\[\]]*\]/g, function(t) { return !BRACKET_GAP.test(t.slice(1).trim()); });
		see(/\{[^{}]*\p{L}[^{}]*\}/gu);
		see(/<\S(?:[^<>\n]*\S)?>/g);
		see(/\\[^\\/\n]+\/|\/[^\\/\n]+\\/g);
		see(/(?:^|[^\p{L}])(vac(?:at|\.)(?:\s?(?:\d+|\?))?)(?!\p{L})/gu);
		see(/[\p{L}\p{M}]*(?:\([\p{L}\p{M}]+\)[\p{L}\p{M}]*)+/gu, function(t) { return !!t.replace(/\([^)]*\)/g, ''); });
		see(/(?:^|[\s\uE001])(\.(?:\d+|\?))(?![\d.])/g);
		see(/[\p{L}\p{M}]*(?:(?!\p{Script=Syriac})\p{L}(?:(?!\u0323)\p{M})*\u0323|[ạẹịọụỵẠẸỊỌỤỴ])[\p{L}\p{M}]*/gu);
		if (opts.djd) see(/[\p{L}\p{M}]*\p{L}\p{M}*[\u05C4\u05AF][\p{L}\p{M}]*/gu);
		return found;
	}

	/*
		The signs an editor cannot type. saga-scribe and the
		Leiden+ editor of papyri.info put a palette of sigla and diacritics
		beside the text; Classical Text Editor and the Göttingen editors work
		with the Hexaplaric and Aristarchian signs and the apparatus symbols of
		the printed editions. Each entry is [character(s), name]; a combining
		mark goes on the letter before the cursor. Groups for a script come
		first when the project is in it (project.item.language, or the letters
		of the approved text), and the edition's own sigla lead the palette.
	*/
	var SIGNS = [
		{ id: 'critical', label: 'Critical signs', chars: [
			['※', 'asterisk (Hexaplaric, Aristarchian)'], ['÷', 'obelus'], ['⸓', 'dotted obelos'], ['↙', 'metobelus, as many editions print it'],
			['>', 'diple'], ['⸖', 'diple periestigmene'], ['Ͻ', 'antisigma'], ['Ͽ', 'antisigma periestigmenon'], ['Ͼ', 'dotted lunate sigma (sigma periestigmenon)'],
			['⸔', 'downwards ancora'], ['⸕', 'upwards ancora'], ['⸎', 'coronis'], ['⸏', 'paragraphos'], ['⸐', 'forked paragraphos'], ['⸑', 'reversed forked paragraphos'],
			['〚', 'erasure, open (Leiden)'], ['〛', 'erasure, close (Leiden)']] },
		{ id: 'apparatus', label: 'Apparatus', chars: [
			['⸀', 'one word replaced (Nestle-Aland)'], ['⸁', 'another word replaced'], ['⸂', 'words replaced, open'], ['⸃', 'words replaced, close'],
			['⸄', 'second replacement, open'], ['⸅', 'second replacement, close'], ['⸆', 'words added'], ['⸇', 'other words added'], ['°', 'one word left out'],
			['⸋', 'words left out, alternative'], ['⸌', 'words left out, open'], ['⸍', 'words left out, close'], ['⸉', 'transposed, open'], ['⸊', 'transposed, close'], ['⸈', 'transposition marker'],
			['ℵ', 'Codex Sinaiticus'], ['𝔐', 'Majority or Masoretic text'], ['𝔓', 'papyrus'], ['𝔊', 'Old Greek (BHS)'], ['𝔖', 'Peshitta (BHS)'], ['𝔗', 'Targum (BHS)'], ['𝔙', 'Vulgate (BHS)'],
			['α′', 'Aquila'], ['σ′', 'Symmachus'], ['θ′', 'Theodotion'], ['οἱ γ′', 'the Three'], ['†', 'a crux: corrupt beyond repair']] },
		{ id: 'diacritics', label: 'Diacritics', combining: true, chars: [
			['̣', 'dot below: a doubtful letter (Leiden); in Syriac, an ordinary point'], ['̅', 'overline: nomen sacrum, abbreviation, numeral'], ['̄', 'macron'], ['̆', 'breve'], ['̇', 'dot above'],
			['̈', 'diaeresis; Syriac seyame'], ['̃', 'tilde: a nasal suspension'], ['́', 'acute'], ['̀', 'grave'], ['͂', 'perispomeni'],
			['̓', 'smooth breathing (psili)'], ['̔', 'rough breathing (dasia)'], ['ͅ', 'iota subscript'], ['̶', 'stroke through: a cancelled letter']] },
		{ id: 'greek', label: 'Greek', script: 'Greek', match: /greek|koine|septuag/i, chars: [
			['ϲ', 'lunate sigma'], ['Ϲ', 'capital lunate sigma'], ['ϛ', 'stigma'], ['ϙ', 'koppa'], ['ϟ', 'numeral koppa'], ['ϡ', 'sampi'], ['ʹ', 'numeral sign (keraia)'], ['͵', 'lower numeral sign'],
			['·', 'ano teleia'], ['⸱', 'word-separator middle dot'], ['⁚', 'two-dot punctuation'], ['⁖', 'three-dot punctuation'], ['⁘', 'four-dot punctuation'], ['⁙', 'five-dot punctuation'], ['ʼ', 'apostrophe (elision)']] },
		{ id: 'hebrew', label: 'Hebrew', script: 'Hebrew', match: /hebrew|aramaic|qumran|dead sea/i, chars: [
			['ׄ', 'upper dot: a probable letter (DJD)'], ['֯', 'circlet: a possible letter (DJD)'], ['◦', 'trace of an unidentified letter (DJD)'], ['ׅ', 'lower dot'],
			['׆', 'inverted nun'], ['׀', 'paseq'], ['׃', 'sof pasuq'], ['־', 'maqaf']] },
		{ id: 'syriac', label: 'Syriac', script: 'Syriac', match: /syriac|aramaic/i, chars: [
			['̈', 'seyame (plural dots)'], ['݁', 'qushshaya'], ['݂', 'rukkakha'], ['܀', 'end of paragraph'], ['܁', 'supralinear full stop'], ['܂', 'sublinear full stop'],
			['܃', 'supralinear colon'], ['܄', 'sublinear colon'], ['܆', 'sublinear colon skewed left'], ['܇', 'sublinear colon skewed right']] },
		{ id: 'ethiopic', label: 'Ethiopic', script: 'Ethiopic', match: /ge.?ez|ethiopic|amharic|tigr/i, chars: [
			['፡', 'wordspace'], ['።', 'full stop'], ['፣', 'comma'], ['፤', 'semicolon'], ['፥', 'colon'], ['፦', 'preface colon'], ['፧', 'question mark'], ['፨', 'paragraph separator']] },
		{ id: 'coptic', label: 'Coptic', script: 'Coptic', match: /coptic|sahidic|bohairic/i, chars: [
			['ϣ', 'shai'], ['ϥ', 'fai'], ['ϧ', 'khai'], ['ϩ', 'hori'], ['ϫ', 'janja'], ['ϭ', 'chima'], ['ϯ', 'ti'], ['⳿', 'morphological divider'], ['⳹', 'full stop'], ['⳾', 'full stop (alternative)']] },
		{ id: 'latin', label: 'Latin and Old English', script: 'Latin', match: /latin|english|anglo|saxon|norse|irish|german|french|occitan|castil|ital/i, chars: [
			['þ', 'thorn'], ['Þ', 'capital thorn'], ['ð', 'eth'], ['Ð', 'capital eth'], ['ƿ', 'wynn'], ['Ƿ', 'capital wynn'], ['æ', 'ash'], ['Æ', 'capital ash'], ['ȝ', 'yogh'], ['ſ', 'long s'],
			['⁊', 'Tironian et'], ['ꝑ', 'per'], ['ꝓ', 'pro'], ['ꝗ', 'quod'], ['ꝯ', 'con'], ['ꝰ', 'us'], ['ꝝ', 'rum'], ['ꝫ', 'et, -que']] }
	];

	// the script most of the approved text's letters are in
	function textScript(project) {
		var aw = E.approvedWork, w = aw ? (aw(project, 'transcribe') || aw(project, 'reread') || '') : '';
		var t = String(w).replace(/<[^>]*>/g, ' '), best = '', n = 0;
		SIGNS.forEach(function(g) {
			if (!g.script) return;
			var m = t.match(new RegExp('\\p{Script=' + g.script + '}', 'gu'));
			if (m && m.length > n) { n = m.length; best = g.script; }
		});
		return best;
	}

	// the edition's own sigla: the baseline's witnesses, the collation's
	// listWit, and the siglum Orient gave
	function editionSigla(project) {
		var out = [];
		function put(s, name) { s = String(s || '').trim(); if (s && s.length <= 12 && !out.some(function(x) { return x[0] === s; })) out.push([s, name]); }
		((project.baseline && project.baseline.witnesses) || []).forEach(function(w) { put(w.label, w.of ? 'corrector of ' + w.of : 'witness'); });
		var aw = E.approvedWork;
		['collate', 'apparatus'].forEach(function(st) {
			var w = aw ? aw(project, st) || '' : '', re = /<witness\b[^>]*\bxml:id\s*=\s*"([^"]+)"/g, m;
			while ((m = re.exec(w))) put(m[1], 'witness in the collation');
		});
		try {
			var id = typeof project.identification === 'string' ? JSON.parse(project.identification) : project.identification;
			var sg = id && id.witness_siglum;
			if (sg && typeof sg === 'object') sg = sg.value;
			if (sg) put(sg, 'this witness (Orient)');
		} catch (e) {}
		return out;
	}

	// the palette for a project: [{id, label, combining, chars: [{ch, name}]}],
	// the sigla first, then the project's script, then the rest
	function signPalette(project) {
		project = project || {};
		var lang = String((project.item && project.item.language) || ''), script = textScript(project);
		function mine(g) { return !!g.script && (g.script === script || (lang && g.match.test(lang))); }
		var groups = [], sigla = editionSigla(project);
		if (sigla.length) groups.push({ id: 'sigla', label: 'Sigla', chars: sigla });
		SIGNS.filter(mine).concat(SIGNS.filter(function(g) { return !g.script; }), SIGNS.filter(function(g) { return g.script && !mine(g); })).forEach(function(g) {
			groups.push({ id: g.id, label: g.label, combining: !!g.combining, mine: mine(g), chars: g.chars });
		});
		return groups.map(function(g) {
			return { id: g.id, label: g.label, combining: !!g.combining, mine: !!g.mine, chars: g.chars.map(function(c) { return { ch: c[0], name: c[1] }; }) };
		});
	}

	E.leidenToTEI = leidenToTEI; E.leidenShorthand = leidenShorthand; E.SIGNS = SIGNS; E.signPalette = signPalette;
})((typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {})));
