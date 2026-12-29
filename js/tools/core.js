/*
	tools/core.js - text helpers shared by every tool.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// Coptic-block letterforms often used for Greek uncials
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var note = late('note');

	var COPTIC = { 'ⲁ': 'α', 'ⲃ': 'β', 'ⲅ': 'γ', 'ⲇ': 'δ', 'ⲉ': 'ε', 'ⲍ': 'ζ', 'ⲏ': 'η', 'ⲑ': 'θ', 'ⲓ': 'ι', 'ⲕ': 'κ', 'ⲗ': 'λ', 'ⲙ': 'μ', 'ⲛ': 'ν', 'ⲝ': 'ξ', 'ⲟ': 'ο', 'ⲡ': 'π', 'ⲣ': 'ρ', 'ⲥ': 'σ', 'ⲧ': 'τ', 'ⲩ': 'υ', 'ⲫ': 'φ', 'ⲭ': 'χ', 'ⲯ': 'ψ' };

	/* ---- text helpers --------------------------------------------------- */

	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
	function decode(s) {
		return String(s).replace(/&#x([0-9a-f]+);/gi, function(m, h) { return String.fromCodePoint(parseInt(h, 16)); })
			.replace(/&#(\d+);/g, function(m, d) { return String.fromCodePoint(+d); })
			.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
	}
	function strip(s) { return decode(String(s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); }
	function attr(attrs, name) {
		var m = String(attrs || '').match(new RegExp('(?:^|\\s)' + escRe(name) + '="([^"]*)"'));
		return m ? decode(m[1]) : null;
	}
	// lower case, no accents or breathings, one sigma, no abbreviation strokes
	function fold(w) {
		return String(w || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
			.replace(/[ςϲ]/g, 'σ').replace(/є/g, 'ε').replace(/[ѡⲱ]/g, 'ω').replace(/ſ/g, 's')
			.replace(/[ⲁ-ⲱ]/g, function(c) { return COPTIC[c] || c; });
	}
	/*
		One form of a word, its markup still inside. Read once, never run
		together: of a <choice> the edition's form (expan, reg, corr) or, with
		ms, the manuscript's (abbr, orig, sic); of an <app> its lemma; no
		<note>; and struck-out letters only in the manuscript's form. With
		keepApp, each <app> and <del> is left as it is.
	*/
	function oneForm(inner, ms, keepApp) {
		var s = String(inner || '').replace(/<note\b[^>]*?(?:\/>|>[\s\S]*?<\/note>)/g, ''), was;
		var part = function(b, names) {
			for (var i = 0; i < names.length; i++) {
				var m = new RegExp('<' + names[i] + '\\b[^>]*?(?:/>|>([\\s\\S]*?)</' + names[i] + '>)').exec(b);
				if (m) return m[1] || '';
			}
			return b;
		};
		var ed = ['expan', 'reg', 'corr'], wit = ['abbr', 'orig', 'sic'], order = ms ? wit.concat(ed) : ed.concat(wit);
		do {	// innermost first, as one may stand inside another
			was = s;
			s = s.replace(keepApp ? /<(choice)\b[^>]*>((?:(?!<choice\b)[\s\S])*?)<\/\1>/g : /<(choice|app)\b[^>]*>((?:(?!<(?:choice|app)\b)[\s\S])*?)<\/\1>/g, function(m, el, b) { return part(b, el === 'app' ? ['lem', 'rdg'] : order); });
		} while (s !== was);
		return ms || keepApp ? s : s.replace(/<del\b[^>]*?(?:\/>|>[\s\S]*?<\/del>)/g, '');
	}

	// tags inside a word dropped without splitting it (κ<ex>ύριο</ex>ς), and a line break marked break="no"
	function joinInline(s) { return String(s || '').replace(/<\/?(?:ex|am|expan|abbr|reg|orig|sic|corr|hi|unclear|supplied|surplus|damage|add|del|c|g)\b[^>]*>|<(?:lb|cb|pb)\b[^>]*\bbreak="no"[^>]*>/g, ''); }

	function wordsOf(text) { return (String(text || '').match(/[\p{L}\p{M}]+/gu) || []); }
	function stripNotes(xml) { return String(xml || '').replace(/<note\b[\s\S]*?<\/note>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' '); }
	function lev(a, b) {
		a = Array.from(a); b = Array.from(b);
		if (!a.length) return b.length;
		if (!b.length) return a.length;
		var prev = [], cur = [];
		for (var j = 0; j <= b.length; ++j) prev[j] = j;
		for (var i = 1; i <= a.length; ++i) {
			cur = [i];
			for (var k = 1; k <= b.length; ++k)
				cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
			prev = cur;
		}
		return prev[b.length];
	}
	function approvedWork(project, s) {
		var ph = project.phases && project.phases[s];
		return ph && ph.status === 'approved' && ph.approved ? ph.approved.WORK || '' : '';
	}
	function lastCycle(project, s) {
		var c = project.phases && project.phases[s] && project.phases[s].cycles;
		return c && c.length ? c[c.length - 1] : null;
	}
	// <ab n> units -> { key: inner }, in order
	function units(xml) {
		var out = {}, order = [];
		String(xml || '').replace(/<ab\b([^>]*)>([\s\S]*?)<\/ab>/g, function(m, a, inner) {
			var n = attr(a, 'n');
			if (n == null) return m;
			var k = unitKey(n);
			if (!(k in out)) { out[k] = ''; order.push(k); }
			out[k] += ' ' + inner;
			return m;
		});
		return { text: out, order: order };
	}
	function unitKey(n) {
		if (typeof T3BASE !== 'undefined') return T3BASE.unitKey(n);
		var m = String(n).match(/(\d+)[:.](\d+)/);
		return m ? +m[1] + ':' + +m[2] : String(n);
	}

	/* ==== normalize: the rule ledger (RELS 398, 6.2) ===================== */

	/*
		A rule is { id, find, replace, note, on, source, count }. find is a
		regular expression applied to one word at a time, in ledger order, as
		in a sequential regex pipeline. Rules learnt from the editor's
		regularisations are literal: ^orig$ -> reg.
	*/
	function pct(x) { return x == null ? '–' : Math.round(x * 100) + '%'; }

	X.COPTIC = COPTIC; X.esc = esc; X.escRe = escRe; X.decode = decode; X.strip = strip; X.attr = attr; X.fold = fold; X.wordsOf = wordsOf; X.oneForm = oneForm; X.joinInline = joinInline; X.stripNotes = stripNotes; X.lev = lev; X.approvedWork = approvedWork; X.lastCycle = lastCycle; X.units = units; X.unitKey = unitKey; X.pct = pct;
})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
