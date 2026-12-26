/*
	edition/script.js - deterministic checks on the letters themselves, and
	on how much text a line can hold. Part of T3ED (thread3-edition.js).

	- scriptMix: a Greek word with a Latin or Cyrillic look-alike letter in
	  it (o/о for ο, a/а for α ...). Models and OCR do this, and the word then
	  matches nothing. The fold follows Flood's paleo-bench scoring.
- foldLookalikes: that fold itself — Latin/Cyrillic look-alikes converted
	  to the Greek letter they stand for, but only inside a predominantly
	  Greek word, so plain Latin or Cyrillic text is left alone. Used in
	  scoring (draftScore, compareReadings), where a look-alike slip is not
	  a reading difference.
	- greekUnicode: Greek text not in NFC (oxia instead of tonos, decomposed
	  accents), and elision marks other than U+2019, after Tauber's
	  greek-normalisation.
	- greekSigma: σ at the end of a word, or ς inside one (normalized text).
	- lacunaFit: lines with supplied text whose length lies far outside the
	  column's measured line length, after McCollum's calclac. A first, single-
	  line version: the measure is the mean and spread of the lines with no
	  gap and nothing supplied.
*/
(function(E) {
	var GREEK = /[Ͱ-Ͽἀ-῿]/, LATIN = /[A-Za-zÀ-ɏ]/, CYRIL = /[Ѐ-ӿ]/;
	var WORD = /[\p{L}\p{M}’ʼ᾿']+/gu;

	function plainText(xml) {
		return String(xml || '').replace(/<(note|del|fw|label)\b[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, ' ');
	}
	function words(xml) { return plainText(xml).match(WORD) || []; }

	// a word is Greek when most of its letters are; the others are the look-alikes
	function scriptMix(xml) {
		var out = [], seen = {};
		words(xml).forEach(function(w) {
			var g = 0, o = 0;
			for (var ch of w) { if (GREEK.test(ch)) g++; else if (LATIN.test(ch) || CYRIL.test(ch)) o++; }
			if (g && o && g >= o && !seen[w]) {
				seen[w] = 1;
				var bad = Array.from(w).filter(function(ch) { return LATIN.test(ch) || CYRIL.test(ch); }).map(function(ch) {
					return ch + ' (U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + (CYRIL.test(ch) ? ' Cyrillic' : ' Latin') + ')';
				});
				out.push({ word: w, letters: bad });
			}
		});
		return out;
	}

	/*
		Look-alike letters converted to the Greek letter they stand for, by
		visual confusability (Latin and Cyrillic homoglyphs first: o/о for ο,
		a/а for α, e/е for ε, p/р for ρ, c/с for σ, x/х for χ, ...). Applied
		only inside a predominantly Greek word (more Greek letters than
		Latin/Cyrillic ones), so a plain Latin or Cyrillic word passes
		through unchanged. A scoring fold, not a correction: it makes the
		comparison fair, it does not rewrite the text.
	*/
	var LOOKALIKE = {
		A: 'Α', B: 'Β', C: 'Σ', E: 'Ε', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', S: 'Σ', T: 'Τ', U: 'Υ', V: 'Υ', X: 'Χ', Y: 'Υ', Z: 'Ζ',
		a: 'α', b: 'β', c: 'σ', e: 'ε', i: 'ι', k: 'κ', m: 'μ', n: 'ν', o: 'ο', p: 'ρ', s: 'σ', t: 'τ', u: 'υ', v: 'υ', x: 'χ', y: 'υ', z: 'ζ',
		'А': 'Α', 'В': 'Β', 'Е': 'Ε', 'К': 'Κ', 'М': 'Μ', 'Н': 'Η', 'О': 'Ο', 'Р': 'Ρ', 'С': 'Σ', 'Т': 'Τ', 'Х': 'Χ', 'У': 'Υ', 'І': 'Ι', 'Ѕ': 'Σ', 'Ј': 'Ι', 'П': 'Π',
		'а': 'α', 'в': 'β', 'е': 'ε', 'к': 'κ', 'м': 'μ', 'о': 'ο', 'р': 'ρ', 'с': 'σ', 'т': 'τ', 'х': 'χ', 'у': 'υ', 'і': 'ι', 'ѕ': 'σ', 'ј': 'ι', 'н': 'η', 'п': 'π'
	};
	function foldLookalikes(text) {
		return String(text == null ? '' : text).replace(/[\p{L}\p{M}]+/gu, function(w) {
			var g = 0, o = 0;
			for (var ch of w) { if (GREEK.test(ch)) g++; else if (LATIN.test(ch) || CYRIL.test(ch)) o++; }
			if (!g || g <= o) return w;   // not a predominantly Greek word: leave it as written
			// decompose so a Latin letter carrying an accent (ó) converts with its mark, then recompose
			var dec = Array.from(w.normalize('NFD'));
			return dec.map(function(c, i) {
				var to = LOOKALIKE[c];
				if (!to) return c;
				// a look-alike for sigma takes the position's form: σ inside the word, ς at its end
				if (to === 'σ' && (c === 's' || c === 'с')) {
					var j = i + 1;
					while (j < dec.length && /\p{M}/u.test(dec[j])) j++;
					if (j >= dec.length || !/\p{L}/u.test(dec[j])) to = 'ς';
				}
				return to;
			}).join('').normalize('NFC');
		});
	}

	// U+2019 is the elision mark in Greek (Unicode, TLG, SBLGNT); ' ʼ ᾿ are common slips
	function greekUnicode(xml) {
		var text = plainText(xml), out = { notNFC: [], apostrophes: [] }, seen = {};
		(text.match(WORD) || []).forEach(function(w) {
			if (!GREEK.test(w) || seen[w]) return;
			seen[w] = 1;
			if (w.normalize('NFC') !== w) out.notNFC.push(w);
			var m = /[\p{L}]([''ʼ᾿])$/u.exec(w);
			if (m) out.apostrophes.push(w);
		});
		return out;
	}

	function greekSigma(xml) {
		var out = [], seen = {};
		words(xml).forEach(function(w) {
			if (!GREEK.test(w) || seen[w]) return;
			var core = w.replace(/[’ʼ᾿']+$/, '');
			if (/σ$/.test(core) || /ς(?=\p{L})/u.test(core)) { seen[w] = 1; out.push(w); }
		});
		return out;
	}

	/*
		Lines of WORK split at <lb/>. A line's length counts letters (combining
		marks do not count), plus the stated extent of a <gap> in characters.
		{ n, text, len, supplied, gapUnknown }
	*/
	function measuredLines(xml) {
		var parts = E.oneForm(xml, true).split(/<lb\b[^>]*\/?>/).slice(1);
		return parts.map(function(raw, i) {
			raw = raw.replace(/<(?:cb|pb)\b[\s\S]*$/, '');
			var gapN = 0, gapUnknown = false;
			raw.replace(/<gap\b([^>]*)\/?>/g, function(m, a) {
				var q = /\bquantity="(\d+)"/.exec(a), u = /\bunit="([^"]+)"/.exec(a), x = /\bextent="(\d+)/.exec(a);
				if (u && /char/.test(u[1]) && (q || x)) gapN += +(q || x)[1]; else gapUnknown = true;
			});
			var sup = /<supplied\b/.test(raw);
			var text = plainText(raw).replace(/\s+/g, ' ').trim();
			var len = (text.match(/\p{L}/gu) || []).length + gapN;
			var gap = gapUnknown || gapN > 0;
			return { n: i + 1, text: text, len: len, supplied: sup, gap: gap, gapUnknown: gapUnknown };
		});
	}

	function lacunaFit(xml, opts) {
		opts = opts || {};
		var z = opts.z || 2, min = opts.minLines || 6;
		var lines = measuredLines(xml);
		var whole = lines.filter(function(l) { return !l.supplied && !l.gap && l.len > 0; });
		if (whole.length < min) return { measured: whole.length, flagged: [] };
		// the last line of a paragraph is often short: drop lines under half the median
		var lens = whole.map(function(l) { return l.len; }).sort(function(a, b) { return a - b; });
		var med = lens[Math.floor(lens.length / 2)];
		lens = lens.filter(function(n) { return n >= med / 2; });
		var mean = lens.reduce(function(a, b) { return a + b; }, 0) / lens.length;
		// a floor on the spread, so justified lines do not flag a reconstruction one letter off
		var sd = Math.max(Math.sqrt(lens.reduce(function(a, b) { return a + (b - mean) * (b - mean); }, 0) / lens.length), mean * 0.08, 1);
		var flagged = lines.filter(function(l) { return l.supplied && !l.gapUnknown; }).map(function(l) {
			return { n: l.n, text: l.text, len: l.len, z: (l.len - mean) / sd };
		}).filter(function(l) { return Math.abs(l.z) > z; });
		return { measured: lens.length, mean: mean, sd: sd, flagged: flagged };
	}


	/*
		Pointed Hebrew that cannot be read: a consonant with two vowels (the
		holam of a holam-waw, and qamets/patah under a final guttural's
		furtive patah, aside), or a vowel or dagesh on no letter. These are the
		OCR, HTR and model slips; real pointing does not produce them.
	*/
	var HEB_LET = /[\u05D0-\u05EA]/, HEB_VOW = /[\u05B0-\u05BB\u05C7]/;
	function hebrewPointing(xml) {
		var out = [], seen = {};
		words(xml).forEach(function(w) {
			if (!HEB_LET.test(w) || !HEB_VOW.test(w) || seen[w]) return;
			var bad = null, clusters = w.normalize('NFD').match(/[\u05D0-\u05EA][\u0591-\u05C7]*|[\u0591-\u05C7]+/g) || [];
			clusters.forEach(function(c, i) {
				if (bad) return;
				if (!HEB_LET.test(c.charAt(0))) { bad = 'a point on no letter'; return; }
				var v = (c.match(/[\u05B0-\u05BB\u05C7]/g) || []).filter(function(x) { return x !== '\u05B9' && x !== '\u05BA'; });   // holam and holam haser are written on the letter before
				// a shewa with another vowel is a slip, but hateph vowels are one sign; two full vowels are a slip
				if (v.length > 1) bad = 'two vowels on ' + c.charAt(0);
			});
			if (bad) { seen[w] = 1; out.push({ word: w, problem: bad }); }
		});
		return out;
	}

	/*
		Greek lemmas spelt as another lexicon or edition spells them, by
		Tauber's greek-lemma-mappings (CC BY-SA 4.0; js/lib/greek-lemma-mappings):
		@lemma values that are an alternative spelling of a MorphGNT lemma.
		-> [{ lemma, canon: [..] }]
	*/
	var ALT = null;
	function lemmaTable() {
		if (ALT) return ALT;
		if (typeof GREEK_LEMMA_ALT !== 'undefined') ALT = GREEK_LEMMA_ALT;
		else if (typeof require === 'function') { try { ALT = require('../lib/greek-lemma-mappings/alt-mapping.js'); } catch (e) {} }
		return ALT || {};
	}
	function lemmaSpelling(xml) {
		var t = lemmaTable(), out = [], seen = {}, re = /<w\b[^>]*\blemma="([^"]+)"/g, m;
		while ((m = re.exec(String(xml || '')))) {
			m[1].split(/\s+/).forEach(function(l) {
				l = l.normalize('NFC');
				if (seen[l] || !GREEK.test(l) || !Object.prototype.hasOwnProperty.call(t, l)) return;
				seen[l] = 1; out.push({ lemma: l, canon: t[l] });
			});
		}
		return out;
	}
	E.lemmaSpelling = lemmaSpelling;
	/*
		A CCAT/CATSS Septuagint morph code, TYPE and PARSE as in the lxxmorph
		files' second and third columns ("VBI AAI3S", "N3I NSF", "RA GSF",
		"A1 GSMC", "RR ASF", "C", "P") as THREAD3's 9-place @msd (the Perseus/AGDT tag:
		pos person number tense mood voice gender case degree). Written from
		the CATSS documentation; no CCAT data is shipped. -> string or null
	*/
	var CC_TENSE = { P: 'p', I: 'i', F: 'f', A: 'a', X: 'r', Y: 'l' }, CC_VOICE = { A: 'a', M: 'm', P: 'p' };
	var CC_MOOD = { I: 'i', S: 's', O: 'o', D: 'm', N: 'n', P: 'p' };
	var CC_POS = { C: 'c', P: 'r', D: 'd', X: 'g', I: 'i', M: 'm' };
	function ccatToMsd(code) {
		// TYPE (up to 3 columns: VBI, N3I, A1A, RR, C) and PARSE (up to 6: AAI3S, NSF, PAPNSM)
		var m = /^\s*([A-Z][A-Z0-9]{0,2})(?:\s+([A-Z0-9]{1,6}))?\s*$/.exec(String(code || '').toUpperCase());
		if (!m) return null;
		var head = m[1].charAt(0) === 'R' ? m[1].slice(0, 2) : m[1].charAt(0), parse = m[2] || '', t = '---------'.split('');
		function cng(s, at) {   // case number gender
			if (!s) return;
			if (/^[NGDAV]/.test(s[0])) t[7] = s[0].toLowerCase();
			if (/^[SDP]$/.test(s[1] || '')) t[2] = s[1] === 'D' ? 'd' : s[1].toLowerCase();
			if (/^[MFN]$/.test(s[2] || '')) t[6] = s[2].toLowerCase();
			if (/^[CS]$/.test(s[3] || '')) t[8] = s[3].toLowerCase();
		}
		if (head === 'V') {
			var v = /^([PIFAXY])([AMP])([ISODNP])(.*)$/.exec(parse);
			if (!v) return null;
			t[3] = CC_TENSE[v[1]]; t[5] = CC_VOICE[v[2]]; t[4] = CC_MOOD[v[3]];
			if (v[3] === 'P') { t[0] = 't'; cng(v[4]); }
			else { t[0] = 'v'; if (/^[123][SDP]$/.test(v[4])) { t[1] = v[4][0]; t[2] = v[4][1].toLowerCase(); } }
		} else if (head === 'N') { t[0] = 'n'; cng(parse); }
		else if (head === 'A') { t[0] = 'a'; cng(parse); }
		else if (head === 'RA') { t[0] = 'l'; cng(parse); }
		else if (head[0] === 'R') {
			t[0] = 'p'; cng(parse);
			if (head === 'RP' && parse && !/[MFN]/.test(parse[2] || '')) t[6] = '-';
		}
		else if (CC_POS[head]) t[0] = CC_POS[head];
		else return null;
		return t.join('');
	}
	E.ccatToMsd = ccatToMsd;

	E.hebrewPointing = hebrewPointing;
	// Transkribus-style conventional tags left literal in the text (\p\, \fp\, \lb\):
	// the DSE-AS workflow gates its PAGE→TEI conversion on a Schematron check for
	// exactly these mismatches. In THREAD3 they are a fidelity warning, not an error:
	// the editor may be quoting a siglum.
	function literalTags(xml) {
		var seen = {}, out = [], m, re = /\\[a-z]{1,4}\\/g;
		var text = plainText(xml);
		while ((m = re.exec(text))) if (!seen[m[0]]) { seen[m[0]] = 1; out.push(m[0]); }
		return out;
	}

	/*
		Exscriptor lesson #7: deterministic substitutions in code, not prompts.
		Applies safe, mechanical rules to text nodes outside XML tags, comments,
		<orig>, and <note> (so diplomatic quotes and editor notes stay untouched):
		  - typographical ligatures (ﬁ ﬂ ﬀ ﬃ ﬄ ﬅ ﬆ) -> ASCII digraphs
		  - long s (ſ -> s) unless opts.longS === false
		  - space before punctuation (est : -> est:) unless opts.punctuation === false
		  - Unicode NFC normalization
		Returns { xml, changes: [{ rule, from, to, count }] }.
	*/
	var LIGATURES = [
		['\uFB00', 'ff'], ['\uFB01', 'fi'], ['\uFB02', 'fl'],
		['\uFB03', 'ffi'], ['\uFB04', 'ffl'], ['\uFB05', 'st'], ['\uFB06', 'st']
	];
	// NFC sorts Hebrew dagesh, shin/sin dot and rafe behind the vowels, an order fonts and
	// diffs handle badly. Put them back against the letter: shin dot, sin dot, dagesh, rafe
	// (the order of B. Denckla's give_std_mark_order, MAM-basics).
	var HEB_FIRST = '\u05C1\u05C2\u05BC\u05BF';
	function hebrewMarkOrder(s) {
		return s.replace(/([\u05D0-\u05EA\uFB1D-\uFB4F])([\u0591-\u05C7]{2,})/g, function(m, base, marks) {
			var arr = Array.from(marks), first = [], rest = [];
			arr.forEach(function(c) { (HEB_FIRST.indexOf(c) >= 0 ? first : rest).push(c); });
			first.sort(function(a, b) { return HEB_FIRST.indexOf(a) - HEB_FIRST.indexOf(b); });
			return base + first.join('') + rest.join('');
		});
	}

	function normalizeClean(xml, opts) {
		opts = opts || {};
		var counts = {};
		function rec(rule, from, to, n) {
			if (!n) return;
			var k = rule + '|' + from + '|' + to;
			if (!counts[k]) counts[k] = { rule: rule, from: from, to: to, count: 0 };
			counts[k].count += n;
		}
		var skipDepth = 0;
		var out = String(xml || '').split(/(<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>)/).map(function(tok) {
			if (!tok) return tok;
			if (/^<!--/.test(tok)) return tok;
			if (/^<\/?(orig|note)\b/i.test(tok)) {
				if (/^<\//.test(tok)) skipDepth = Math.max(0, skipDepth - 1);
				else if (!/\/>$/.test(tok)) skipDepth++;
				return tok;
			}
			if (/^</.test(tok)) return tok;
			if (skipDepth > 0) return tok;
			var s = tok;
			LIGATURES.forEach(function(pair) {
				if (s.indexOf(pair[0]) >= 0) {
					var n = s.split(pair[0]).length - 1;
					s = s.split(pair[0]).join(pair[1]);
					rec('ligature', pair[0], pair[1], n);
				}
			});
			if (opts.longS !== false && s.indexOf('\u017F') >= 0) {
				var ns = s.split('\u017F').length - 1;
				s = s.split('\u017F').join('s');
				rec('long_s', '\u017F', 's', ns);
			}
			if (opts.punctuation !== false) {
				var np = 0;
				s = s.replace(/([^\s\u00A0])[ \t]+([.,;:!?])(?=\s|$)/g, function(m, a, p) { np++; return a + p; });
				rec('punct_space', ' <punct>', '<punct>', np);
			}
			var nfc = hebrewMarkOrder(s.normalize('NFC'));
			if (nfc !== s) { rec('nfc', 'NFD', 'NFC', 1); s = nfc; }
			return s;
		}).join('');
		return { xml: out, changes: Object.keys(counts).map(function(k) { return counts[k]; }) };
	}

	E.normalizeClean = normalizeClean;
	E.hebrewMarkOrder = hebrewMarkOrder;
	// raw MiDRASH plain-text marks (conventions, Zenodo 17931140) still literal in TEI text after an import
	function midrashMarks(xml) {
		var seen = {}, out = [], m, text = plainText(xml);
		var re = /⟦[^⟧]*⟧|⟧|~+|☒|\((?:[^\s()]{1,3})\)/g;
		while ((m = re.exec(text))) if (!seen[m[0]]) { seen[m[0]] = 1; out.push(m[0]); }
		return out;
	}

	// how much of a draft is still exactly the machine reading it was given, line by line
	function htrUnchangedShare(work, machineLines) {
		if (!machineLines || !machineLines.length) return null;
		var segs = String(work || '').split(/<lb\b[^>]*>/).slice(1);
		if (!segs.length) return null;
		var plain = function(s) { return plainText(s).replace(/\s+/g, ' ').trim(); };
		var n = Math.min(segs.length, machineLines.length), same = 0;
		for (var i = 0; i < n; i++) if (plain(segs[i]) === plain(String(machineLines[i]))) same++;
		return { same: same, compared: n, share: n ? same / n : 0 };
	}

	E.scriptMix = scriptMix; E.foldLookalikes = foldLookalikes; E.greekUnicode = greekUnicode; E.greekSigma = greekSigma; E.measuredLines = measuredLines; E.lacunaFit = lacunaFit; E.literalTags = literalTags; E.midrashMarks = midrashMarks; E.htrUnchangedShare = htrUnchangedShare;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
