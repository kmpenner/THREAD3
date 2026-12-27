/*
	edition/glyphs.js - the scribe's signs as TEI glyphs. The transcription keeps
	one plain character for each sign (fuᵃit); the glyph table says what each
	character stands for on the page. The TEI that leaves THREAD3 marks every such
	sign inside an abbreviation with <g ref="#g-...">, and describes it once in the
	header's <charDecl>. So a sign's name or character can change without touching
	a reading. A schema that leaves out g, glyph or charDecl gets none of this.

	project.glyphs = { list: [{ char, name, desc }], date }

	glyphsLacking(project)       -> the elements this needs that the project's schema leaves out ([] when all are allowed)
	setGlyphs(project, list)     -> stores the table ([] removes it); throws on a row it cannot use
	glyphsFromSigns(text)        -> rows from the sign list's lines (js/edition/signs.js), letter forms and plain bars left out
	glyphLines(list) / readGlyphLines(text)   the table as text, "char | name | description" to a line
	markGlyphs(xml, project)     -> xml with <g> around each listed sign inside abbr and am
	addGlyphs(xml, project)      -> a whole TEI document with its signs marked and the charDecl in its header
	readGlyphs(xml)              -> the rows of a document's charDecl
	plainGlyphs(xml, list)       -> the reverse of markGlyphs
	glyphCheck(work, project, add)   the check: signs the table or the schema lacks
	glyphKey(project)            -> what a saved check or validation depends on, or ''
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	'use strict';
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = late('attr'), xmlEsc = late('xmlEsc'), specAllowed = late('specAllowed');
	var NEEDS = ['g', 'glyph', 'charDecl', 'mapping'];
	var NAMES = { "'": 'hook', '\u1d43': 'two-peaks', '\u1dd1': 'ur', 'ꝰ': 'us', 'ꝝ': 'rum', 'ꝫ': 'tail-3', 'ꝑ': 'p-stroke', 'ꝓ': 'p-curl', 'ꝗ': 'q-stroke', 'ꝙ': 'q-slash', 'ꝯ': 'con',
		'\u035b': 'zigzag', '\u1dd2': 'us-above', 'ꝉ': 'l-stroke', '\u2071': 'raised-i', '\u1d49': 'raised-e', '\u1d52': 'raised-o', '\u1d58': 'raised-u' };
	// letter forms, plain bars and punctuation: text, or marks that need no description of their own
	var PLAIN = /^[ſꝛꝚꝺ⁊&đħł¶‖~–—\u0304\u0305\u0303]$/;

	function slug(s) { return String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
	function idOf(g) { return 'g-' + slug(g.name); }
	function squash(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
	function unmarked(s) { return squash(s).replace(/^\u25cc/, '').normalize('NFD'); }
	function rows(project) { return (project && project.glyphs && project.glyphs.list) || []; }

	function setGlyphs(project, list) {
		var chars = {}, ids = {}, out = (list || []).map(function(g) { return { char: unmarked(g.char), name: squash(g.name), desc: squash(g.desc) }; })
			.filter(function(g) { return g.char || g.name || g.desc; });
		out.forEach(function(g) {
			var what = '\u201c' + (g.char || g.name || g.desc) + '\u201d';
			if (!g.char) throw new Error('The sign ' + what + ' has no character.');
			if (!slug(g.name)) throw new Error('The sign ' + what + ' needs a name in plain letters, such as \u201chook\u201d.');
			if (/[<>&;\s]/.test(g.char) || /^[a-z0-9.,:]+$/i.test(g.char)) throw new Error(what + ' is ordinary text, so it cannot stand for a sign.');
			if (chars['$' + g.char]) throw new Error(what + ' stands for two signs. Give each sign its own character.');
			if (ids[idOf(g)]) throw new Error('Two signs have the name \u201c' + g.name + '\u201d.');
			chars['$' + g.char] = ids[idOf(g)] = 1;
		});
		if (out.length) project.glyphs = { list: out, date: new Date().toISOString() }; else delete project.glyphs;
		return project.glyphs || null;
	}
	function glyphsFromSigns(text) {
		var seen = {}, out = [];
		String(text || '').split('\n').forEach(function(l) {
			var m = /^\s*[-*]?\s*(.+?):\s*write\s+(\S+?)[.,;]?(?=\s|$)/i.exec(l), ch = m && unmarked(m[2]);
			if (!ch || PLAIN.test(ch) || seen['$' + ch] || /^[a-z0-9]+$/i.test(ch)) return;
			seen['$' + ch] = 1;
			out.push({ char: ch, name: NAMES[ch] || 'sign-' + Array.from(ch).map(function(c) { return c.codePointAt(0).toString(16); }).join('-'), desc: squash(m[1]) });
		});
		return out;
	}
	function glyphLines(list) { return (list || []).map(function(g) { return (/^\p{M}/u.test(g.char) ? '\u25cc' : '') + g.char + ' | ' + g.name + ' | ' + g.desc; }).join('\n'); }
	function readGlyphLines(text) {
		return String(text || '').split('\n').filter(function(l) { return l.trim() && !/^\s*#/.test(l); }).map(function(l) {
			var p = l.split('|');
			if (p.length < 2) throw new Error('Not \u201ccharacter | name | description\u201d: ' + l.trim());
			return { char: p[0], name: p[1], desc: p.slice(2).join('|') };
		});
	}

	function lacking(project) { return NEEDS.filter(function(n) { return !specAllowed(n, project); }); }

	function markGlyphs(xml, project) {
		var list = rows(project);
		if (!list.length || lacking(project).length) return String(xml || '');
		var by = {}, marks = list.some(function(g) { return /\p{M}/u.test(g.char); });
		list.forEach(function(g) { by['$' + g.char] = idOf(g); });
		var re = new RegExp('(' + list.map(function(g) { return g.char; }).sort(function(a, b) { return b.length - a.length; })
			.map(function(c) { return c.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }).join('|') + ')', 'u');
		var inside = 0, skip = 0;
		return String(xml || '').split(/(<!--[\s\S]*?-->|<[^>]+>)/).map(function(t, i) {
			if (i % 2) {
				var m = /^<(\/?)(?:\w+:)?(abbr|am|g|note|teiHeader)\b[^>]*?(\/?)>$/.exec(t);
				if (m && !m[3]) { if (m[2] === 'abbr' || m[2] === 'am') inside += m[1] ? -1 : 1; else skip += m[1] ? -1 : 1; }
				return t;
			}
			if (!t || inside < 1 || skip > 0) return t;
			// a mark over a letter may be stored with it as one character: take them apart to find it
			var parts = (marks ? t.normalize('NFD') : t).split(re);
			if (parts.length < 2) return t;
			return parts.map(function(p, k) { return k % 2 ? '<g ref="#' + by['$' + p] + '">' + p + '</g>' : marks ? p.normalize('NFC') : p; }).join('');
		}).join('');
	}
	function charDecl(project) {
		return '<charDecl>' + rows(project).map(function(g) {
			return '<glyph xml:id="' + idOf(g) + '">' + (specAllowed('localProp', project) ? '<localProp name="Name" value="' + xmlEsc(g.name) + '"/>' : '')
				+ (g.desc && specAllowed('desc', project) ? '<desc>' + xmlEsc(g.desc) + '</desc>' : '') + '<mapping type="diplomatic">' + xmlEsc(g.char) + '</mapping></glyph>';
		}).join('') + '</charDecl>';
	}
	function addGlyphs(xml, project) {
		if (!rows(project).length || lacking(project).length) return xml;
		var x = markGlyphs(xml, project);
		if (!/<g\s[^>]*\bref="#g-/.test(x) || /<charDecl\b/.test(x)) return x;
		var d = charDecl(project);
		return /<\/encodingDesc>/.test(x) ? x.replace('</encodingDesc>', function() { return d + '</encodingDesc>'; })
			: x.replace('</fileDesc>', function() { return '</fileDesc><encodingDesc>' + d + '</encodingDesc>'; });
	}

	function text(x) { return squash(String(x || '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(apos|#39);/g, "'").replace(/&amp;/g, '&')); }
	function readGlyphs(xml) {
		var decl = /<charDecl\b[\s\S]*?<\/charDecl>/.exec(String(xml || '')), out = [];
		if (decl) decl[0].replace(/<(glyph|char)\b([^>]*)>([\s\S]*?)<\/\1>/g, function(_, el, a, body) {
			var maps = body.match(/<mapping\b[^>]*>[\s\S]*?<\/mapping>/g) || [], prop = (body.match(/<localProp\b[^>]*>/g) || []).filter(function(p) { return /^name$/i.test(attr(p, 'name') || ''); })[0];
			var map = maps.filter(function(m) { return attr(m, 'type') === 'diplomatic'; })[0] || maps[0], id = attr('<x' + a + '>', 'xml:id');
			var d = /<desc\b[^>]*>([\s\S]*?)<\/desc>/.exec(body);
			if (id && map) out.push({ id: id, char: text(map), name: text(prop ? attr(prop, 'value') : '') || id.replace(/^g-/, ''), desc: d ? text(d[1]) : '' });
			return '';
		});
		return out;
	}
	function plainGlyphs(xml, list) {
		var by = {};
		(list || []).forEach(function(g) { by['$#' + (g.id || idOf(g))] = g.char; });
		return String(xml || '').replace(/<(abbr|am)\b[^>]*(?<!\/)>[\s\S]*?<\/\1>/g, function(m) {
			return m.replace(/<g\b([^>]*?)(?:\/>|>([^<]*)<\/g>)/g, function(all, a) {
				var c = by['$' + attr('<g' + a + '>', 'ref')];
				return c == null ? all : c;
			}).replace(/[^<>]+(?=<|$)/g, function(t) { return t.normalize('NFC'); });
		});
	}

	function glyphCheck(work, project, add) {
		var list = rows(project), miss = list.length ? lacking(project) : [], ids = {}, lost = {};
		if (miss.length) add('warn', 'glyph_schema', 'The project describes its signs, but the approved Schema leaves out ' + miss.map(function(n) { return '<' + n + '>'; }).join(', ') + ', so the TEI has the plain characters and no descriptions. Allow the gaiji module in Schema to add them.');
		list.forEach(function(g) { ids['#' + idOf(g)] = 1; });
		(String(work || '').match(/<g\s[^>]*>/g) || []).forEach(function(t) { var r = attr(t, 'ref'); if (r && r.charAt(0) === '#' && !ids[r]) lost[r] = 1; });
		lost = Object.keys(lost);
		if (lost.length) add('warn', 'glyph_ref', '<g> points to ' + lost.length + ' sign(s) that the glyph table does not describe: ' + lost.slice(0, 8).join(', ') + '. Describe them under Sign list, or write the plain character.');
	}
	function glyphKey(project) { return rows(project).length ? '|glyphs:' + glyphLines(rows(project)) : ''; }

	E.glyphsLacking = lacking; E.setGlyphs = setGlyphs; E.glyphsFromSigns = glyphsFromSigns; E.glyphLines = glyphLines; E.readGlyphLines = readGlyphLines; E.markGlyphs = markGlyphs;
	E.addGlyphs = addGlyphs; E.readGlyphs = readGlyphs; E.plainGlyphs = plainGlyphs; E.glyphCheck = glyphCheck; E.glyphKey = glyphKey;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
