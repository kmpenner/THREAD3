/*
	edition/signs.js - the manuscript's sign list: how this edition writes each
	letter form and abbreviation mark the scribe uses. Pages are read one by
	one, by calls that do not see each other, so without a list one page writes
	occlꝰ and the next occl'. The editor settles the list after the first page
	or two; from then on Transcribe, Reread and the independent reading follow it.

	project.signList = { text, date }: plain text, one sign to a line.

	signNote(project)          -> the prompt's section, or ''
	setSignList(project, text) -> stores it ('' removes it)
	proposeSignList(work)      -> { text, choices, signs }: a first list from the pages read so far, for the
	                              editor to correct; choices are the signs those pages write in two ways
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	'use strict';
	// what the common signs stand for in Latin hands; any other sign is listed by its code
	var KNOWN = {
		'ſ': 'long s', 'ꝛ': 'r rotunda, the r shaped like a 2', '⁊': 'the sign for et', 'ꝑ': 'p with a stroke through its foot (per, par)', 'ꝓ': 'p with a curl from its bowl (pro)',
		'ꝗ': 'q with a stroke through its foot', 'ꝙ': 'q with a slanting stroke through its foot (quod)', 'ꝯ': 'a 9 on the line (con, com)', 'ꝰ': 'a raised 9 (us)', 'ꝝ': 'r with a crossed tail (rum)',
		'ꝫ': 'a tail like a z or 3 (et, ue, m)', "'": 'a small hook or tick after the letter', '\u0304': 'a stroke above the letter', '\u0305': 'a line above the letter', '\u0303': 'a wavy stroke above the letter',
		'\u035b': 'a zigzag above the letter', '\u1dd1': 'a hook above the letter (ur)', '\u1dd2': 'a 9 above the letter (us)', 'đ': 'd with a stroke', 'ħ': 'h with a stroke', 'ł': 'l with a stroke', 'ꝉ': 'l with a high stroke' };
	// signs that pages of one manuscript easily write in two ways
	var RIVALS = [['ꝛ', 'r'], ['ſ', 's'], ['\u0304', '\u0305'], ['\u0304', '\u0303'], ['\u1dd1', "'"], ['ꝗ', 'ꝙ'], ['ꝫ', '\u021d'], ['⁊', '&'], ['ꝰ', '\u1dd2'], ["'", '\ua770']];
	// a plain letter against a special one: only a page that has the special one and also uses the plain one there matters
	var ALIKE = { 'ꝛ': 1, 'ſ': 1 };
	function clean(t) { return String(t || '').replace(/\r/g, '').replace(/[ \t]+$/gm, '').trim(); }
	function show(ch) { return /\p{M}/u.test(ch) ? '\u25cc' + ch : ch; }
	function code(ch) { return 'U+' + ('000' + ch.codePointAt(0).toString(16).toUpperCase()).slice(-4); }

	function setSignList(project, text) {
		text = clean(text);
		if (!text) delete project.signList; else project.signList = { text: text, date: new Date().toISOString() };
		return project.signList || null;
	}
	function signNote(project) {
		var t = clean(project && project.signList && project.signList.text);
		return !t ? '' : '# Sign list for this manuscript (settled by the editor)\n\nIt says how to write each letter form and mark, so that every page is written the same way. '
			+ 'Follow it on every line. It is not evidence that a sign is there: write only what the image shows, and say in NOTES where the scribe uses a sign the list lacks.\n\n' + t;
	}

	// the words of each page: [{ page, words }]
	function pagesOf(work) {
		var out = [], cur = { page: '', words: [] };
		String(work || '').replace(/<(note|fw|del|teiHeader)\b[\s\S]*?<\/\1>/g, ' ').split(/(<pb\b[^>]*>)/).forEach(function(t) {
			var m = /^<pb\b[^>]*?\bn="([^"]*)"/.exec(t);
			if (/^<pb\b/.test(t)) { cur = { page: m ? m[1] : '', words: [] }; out.push(cur); return; }
			if (out.indexOf(cur) < 0) out.push(cur);
			cur.words = cur.words.concat(t.replace(/\s*<(lb|cb)\b[^>]*\bbreak="no"[^>]*>/g, '').replace(/<(lb|cb)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, '').replace(/&(amp|#38);/g, '&').replace(/&\w+;/g, ' ').normalize('NFD').split(/\s+/).filter(Boolean));
		});
		return out.filter(function(p) { return p.words.length; });
	}
	function proposeSignList(work) {
		var pp = pagesOf(work), signs = {}, plain = /[\p{L}\p{N}\p{Zs}.,:;·!?()\[\]\-]/u, special = /[ſꝛ⁊đħłꝉȝ]|[\u1e00-\u1eff]|[\ua720-\ua7ff]|[\u1dc0-\u1dff]/u;
		var latin = pp.some(function(p) { return p.words.some(function(w) { return /[a-z]/i.test(w); }); });
		pp.forEach(function(p) {
			p.words.forEach(function(w) {
				Array.from(new Set(Array.from(w))).forEach(function(ch) {
					// outside Latin script the vowel points and accents are the text, not signs to settle
					if (plain.test(ch) && !special.test(ch) || !latin && /\p{M}/u.test(ch)) return;
					var s = signs[ch] = signs[ch] || { sign: ch, count: 0, examples: [], pages: [] }, word = w.replace(/^[.,:;·]+|[.,:;·]+$/g, '').normalize('NFC');
					s.count++;
					if (s.pages.indexOf(p.page) < 0) s.pages.push(p.page);
					if (s.examples.length < 3 && s.examples.indexOf(word) < 0 && word.length > 1) s.examples.push(word);
				});
			});
		});
		var list = Object.keys(signs).map(function(k) { return signs[k]; }).sort(function(a, b) { return b.count - a.count; }), choices = [];
		RIVALS.forEach(function(r) {
			var a = signs[r[0]], b = signs[r[1]], text;
			if (ALIKE[r[0]]) {
				// pages without the special letter beside pages with it: the pages follow different rules
				var without = a ? pp.filter(function(p) { return a.pages.indexOf(p.page) < 0; }) : [];
				if (without.length) text = show(r[0]) + ' is written on ' + a.pages.length + ' of ' + pp.length + ' pages and never on ' + without.map(function(p) { return p.page || '?'; }).join(', ');
			} else if (a && b && r[1] === '\ua770') {
				// ' and ꝰ are two signs in their own right: only one word written with each shows a rule is missing
				var tick = {}, two = '';
				pp.forEach(function(p) { p.words.forEach(function(w) { w = w.replace(/^[.,:;·]+|[.,:;·]+$/g, ''); var k = w.replace(/['ꝰ]/g, '*'); if (k === w || k.length < 3) return; if (tick[k] && tick[k] !== w) two = two || tick[k] + ' and ' + w; tick[k] = tick[k] || w; }); });
				if (two) text = 'the same word is written ' + two;
			} else if (a && b) text = show(r[0]) + ' (' + a.count + ' words, such as ' + a.examples.slice(0, 2).join(', ') + ') and ' + show(r[1]) + ' (' + b.count + ', such as ' + b.examples.slice(0, 2).join(', ') + ')';
			if (text) choices.push({ signs: r.slice(), text: text });
		});
		return { signs: list, choices: choices, text: list.map(function(s) {
			return '- ' + (KNOWN[s.sign] || 'describe this sign (' + code(s.sign) + ')') + ': write ' + show(s.sign) + (s.examples.length ? ', as in ' + s.examples.join(', ') : '') + '.';
		}).join('\n') };
	}

	E.signNote = signNote; E.setSignList = setSignList; E.proposeSignList = proposeSignList;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
