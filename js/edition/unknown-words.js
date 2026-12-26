/*
	edition/unknown-words.js - words of a transcription that are in no text of
	a word list the project supplies, and the known words one similar letter
	away. After the unknown-word flag of CrispFolio (MIT); no code is taken.
	Part of T3ED (thread3-edition.js).

	project.wordList = { name, source, licence, date, words, sha, pairs, url }
	  url    the list as a data: URI, one word and its count to a line, so the
	         store keeps it apart from the project like an image
	  pairs  the letters this hand makes alike, e.g. 'ܫܢ ܕܪ'
	project.wordChecks = { place: 1 }   words the editor has checked on the image

	It is for the editor. It never corrects a word or blocks approval, and no
	prompt carries it: a model told which words are common would drift towards
	them. The check says only how many; the words are worked out when shown.
	It cannot see an error that makes another real word.

	Syriac only for now: another script needs its own prefixes and pairs.

	readWordList(text)          -> { name, source, licence, date, words, text, problems }
	setWordList(project, text, about) -> the same; stores the list when it has words
	textWords(xml)              -> [{ word, raw, page, line, key, start, end, marked }]
	unknownWords(project, xml)  -> null without a list, else { total, marked, unknown: [word + { similar, checked }] }
	wordListText(counts, about) -> the file's text, from { word: count }
*/
(function(E) {
	'use strict';
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var toDataURI = late('toDataURI'), fromDataURI = late('fromDataURI'), sha256 = late('sha256');

	var SYRIAC = /[\u0710-\u072f\u074d-\u074f]/, PREFIXES = 'ܘܕܒܠ', PAIRS = 'ܫܢ ܕܪ ܝܢ ܠܥ ܚܝ ܒܟ ܘܩ ܘܗ ܛܠ';
	var MIN_COUNT = 3;   // a similar word is offered only if the list has it this often
	// nothing of these is the scribe's text (rdg: another witness; corr, reg: the editor's)
	var SKIP = { note: 1, teiHeader: 1, corr: 1, reg: 1, rdg: 1, del: 1, figDesc: 1, facsimile: 1 };
	// a word touched by one of these is doubtful already, or not written out
	var MARKED = { unclear: 1, supplied: 1, abbr: 1, am: 1, ex: 1, surplus: 1 };
	// these do not end a word; every other element does
	var INLINE = { hi: 1, unclear: 1, supplied: 1, add: 1, del: 1, choice: 1, sic: 1, corr: 1, abbr: 1, am: 1, ex: 1, expan: 1, reg: 1, orig: 1, gap: 1, note: 1, surplus: 1, subst: 1, g: 1, c: 1, anchor: 1, space: 1, app: 1, lem: 1, rdg: 1, handShift: 1 };

	// letters only: no vowels, points, tatweel or abbreviation mark
	function letters(s) { return String(s).normalize('NFD').replace(/[\p{M}\u0640\u070f\u200b-\u200f\u2060]/gu, ''); }

	function textWords(xml) {
		xml = String(xml || '');
		var out = [], re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|[^<]+/g, m;
		var page = '', line = '', nLine = 0, skip = 0, marked = 0, choice = 0, cur = null, afterGap = false, seen = {};
		function end() {
			afterGap = false;
			if (!cur) return;
			var w = cur, k; cur = null;
			w.word = letters(w.raw);
			if (!w.word) return;
			k = [w.page, w.line, w.word].join('|');
			seen[k] = (seen[k] || 0) + 1;
			w.key = k + '|' + seen[k];
			out.push(w);
		}
		while ((m = re.exec(xml))) {
			var tag = m[2];
			if (!tag) {
				if (m[0].slice(0, 2) === '<!' || m[0].slice(0, 2) === '<?' || skip) continue;
				var ent = m[0].replace(/&#x([0-9a-f]+);|&#(\d+);/gi, function(e, h, d) { return String.fromCodePoint(h ? parseInt(h, 16) : +d); });
				var whole = ent.length === m[0].length;   // offsets are exact unless a character was written as a reference
				for (var i = 0; i < ent.length; i++) {
					var ch = ent[i];
					if (SYRIAC.test(ch) || (cur && /[\p{M}\u0640\u070f\u200b-\u200f\u2060]/u.test(ch))) {
						if (!cur) cur = { raw: '', page: page, line: line, start: m.index + (whole ? i : 0), end: 0, marked: afterGap };
						afterGap = false;
						cur.raw += ch; cur.end = m.index + (whole ? i + 1 : m[0].length);
						if (marked) cur.marked = true;
					}
					else end();
				}
				continue;
			}
			var closing = !!m[1], empty = !!m[4], a = m[3] || '';
			tag = tag.replace(/^.*:/, '');
			if (tag === 'choice') choice += closing ? -1 : empty ? 0 : 1;
			var skips = SKIP[tag] || (tag === 'expan' && choice);
			if (skips && !empty) skip = Math.max(0, skip + (closing ? -1 : 1));
			if (skip || skips) continue;
			if (tag === 'gap') { if (cur) cur.marked = true; else afterGap = true; continue; }
			if (MARKED[tag] && !empty) marked = Math.max(0, marked + (closing ? -1 : 1));
			if (tag === 'pb' || tag === 'cb' || tag === 'lb' || tag === 'milestone') {
				if (!/\bbreak\s*=\s*["']no["']/.test(a)) end();
				var n = (/(?:^|\s)n\s*=\s*["']([^"']*)["']/.exec(a) || [])[1];
				if (tag === 'pb') { page = n || ''; line = ''; nLine = 0; }
				if (tag === 'lb') { nLine++; line = n || String(nLine); }
				continue;
			}
			if (!INLINE[tag]) end();
		}
		end();
		return out;
	}

	function readWordList(text) {
		var about = {}, count = {}, bad = 0, r;
		String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).forEach(function(l) {
			if (!l.trim()) return;
			if (l[0] === '#') { var h = /^#\s*(name|source|licen[cs]e|date)\s*:\s*(.*)$/i.exec(l); if (h) about[h[1].toLowerCase().replace('license', 'licence')] = h[2].trim(); return; }
			var c = l.split(/[\t,;]/), w = letters(c[0].trim());
			if (!w || !/^[\u0710-\u072f\u074d-\u074f]+$/.test(w)) { bad++; return; }
			var n = c.length > 1 ? parseInt(c[1], 10) : 1;
			count[w] = (count[w] || 0) + (n > 0 ? n : 1);
		});
		r = { name: about.name || '', source: about.source || '', licence: about.licence || '', date: about.date || '', words: Object.keys(count).length, problems: [] };
		r.text = wordListText(count, r);
		if (!r.words) r.problems.push('No Syriac words were found. Give one word to a line, and its count after a tab.');
		else if (bad) r.problems.push(bad + ' line' + (bad === 1 ? ' is' : 's are') + ' not a single Syriac word, and ' + (bad === 1 ? 'was' : 'were') + ' left out.');
		return r;
	}
	function wordListText(count, about) {
		about = about || {};
		return ['name', 'source', 'licence', 'date'].filter(function(k) { return about[k]; }).map(function(k) { return '# ' + k + ': ' + String(about[k]).replace(/\s+/g, ' ') + '\n'; }).join('')
			+ Object.keys(count).sort().map(function(w) { return w + '\t' + count[w] + '\n'; }).join('');
	}
	function setWordList(project, text, about) {
		var r = readWordList(text), old = project.wordList || {};
		if (!r.words) return r;
		['name', 'source', 'licence', 'date'].forEach(function(k) { if (about && about[k]) r[k] = about[k]; });
		var bytes = new TextEncoder().encode(r.text);
		project.wordList = { name: r.name, source: r.source, licence: r.licence, date: r.date, words: r.words, sha: sha256(bytes), pairs: old.pairs || PAIRS, url: toDataURI('text/tab-separated-values', bytes) };
		return r;
	}

	// the counts of the list last used; reading 140,000 lines at every keystroke would be felt
	var last = { sha: '', count: null };
	function counts(l) {
		if (last.count && last.sha === l.sha) return last.count;
		var d = fromDataURI(l.url), c = new Map();
		if (!d) return null;
		new TextDecoder().decode(d.bytes).split('\n').forEach(function(x) { var t = x.indexOf('\t'); if (t > 0 && x[0] !== '#') c.set(x.slice(0, t), +x.slice(t + 1)); });
		last = { sha: l.sha, count: c };
		return c;
	}
	function known(c, w) {
		if (c.has(w)) return true;
		for (var n = 1; n <= 3 && w.length - n >= 2 && PREFIXES.indexOf(w[n - 1]) >= 0; n++) if (c.has(w.slice(n))) return true;
		return false;
	}
	function pairsOf(s) { return String(s == null ? PAIRS : s).split(/[\s,;]+/).map(letters).filter(function(p) { return p.length === 2 && p[0] !== p[1]; }); }
	function similar(c, w, pairs) {
		var got = {};
		pairs.forEach(function(p) {
			[[p[0], p[1]], [p[1], p[0]]].forEach(function(x) {
				for (var i = 0; i < w.length; i++) if (w[i] === x[0]) {
					var v = w.slice(0, i) + x[1] + w.slice(i + 1), n = c.get(v) || 0;
					if (n >= MIN_COUNT) got[v] = n;
				}
			});
		});
		return Object.keys(got).map(function(v) { return { word: v, count: got[v] }; }).sort(function(a, b) { return b.count - a.count; }).slice(0, 3);
	}
	function unknownWords(project, xml) {
		var l = project && project.wordList, c = l && l.url && counts(l);
		if (!c) return null;
		var pairs = pairsOf(l.pairs), done = project.wordChecks || {}, ws = textWords(xml), nMarked = 0;
		var un = ws.filter(function(w) { if (w.marked) { nMarked++; return false; } return !known(c, w.word); });
		un.forEach(function(w) { w.similar = similar(c, w.word, pairs); w.checked = !!done[w.key]; });
		return { total: ws.length, marked: nMarked, unknown: un };
	}
	// the check: how many, never which
	function unknownWordCheck(project, work, add) {
		var r = unknownWords(project, work);
		if (r && r.unknown.length) add('info', 'unknown_word', r.unknown.length + ' of ' + r.total + ' words are in no text of the word list' + (project.wordList.name ? ' (' + project.wordList.name + ')' : '')
			+ '. The editor should compare them with the image. A word may be a name or a rare form, and an error that makes another real word is not found this way.');
	}

	// what may be told to a model: checks for the editor alone are left out
	var EDITOR_ONLY = { unknown_word: 1 };
	function checksForModel(checks) { return (checks || []).filter(function(c) { return !EDITOR_ONLY[c.code]; }); }

	E.WORD_PAIRS = PAIRS; E.textWords = textWords; E.readWordList = readWordList; E.wordListText = wordListText; E.setWordList = setWordList; E.wordPairs = pairsOf; E.unknownWords = unknownWords; E.unknownWordCheck = unknownWordCheck; E.checksForModel = checksForModel;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
