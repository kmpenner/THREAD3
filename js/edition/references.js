/*
	edition/references.js - several reference systems for one text. Part of T3ED.

	The edition's own numbering is the @n of its units (<ab n="Isa.1.16b">).
	Other systems stand beside it as TEI milestones in the edited text:
	<milestone unit="chapter" ed="whiston" n="8"/>, where @ed names the system
	and @unit the level. The page and line of the witness need nothing more:
	the published edition reads them from <pb>, <cb> and <lb>.

	project.refSchemes = [{ id, name, levels: ['chapter', 'section'], table }]
	table: one unit to a line, its number in the edition, then its reference
	in this system, with a tab, "=" or comma between ("Isa.1.17 = 1.4").

	refTable(text)          -> [{ unit, ref }]
	refUnits(xml)           -> the numbers of the units of the edited text, in order
	refCheck(scheme, units) -> { matched, unknown, uneven, missing }: does the table fit?
	addReferences(xml, project) -> the TEI with the systems' milestones and declarations
	Published by T3PUB (publish/references.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = late('attr'), findElement = late('findElement'), esc = late('xmlEsc');
	function xmlEsc(t) { return esc(t).replace(/"/g, '&quot;'); }

	function key(t) { return String(t || '').toLowerCase().replace(/[\s.,:;_]+/g, '.').replace(/^\.|\.$/g, ''); }
	function schemeId(name, taken) {
		var s = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
		if (!/^[a-z]/.test(s)) s = 'system' + (s ? '-' + s : '');
		// the published page keeps these for the edition's own numbering and for the witness's pages
		var id = s, n = 2;
		while (/^(text|lines|pages|divisions)$/.test(id) || (taken || []).indexOf(id) >= 0) id = s + '-' + n++;
		return id;
	}
	function refTable(text) {
		return String(text || '').split(/\r?\n/).map(function(l) {
			l = l.trim();
			var m = /^(.*?)\s*(?:\t|=|,)\s*(.*)$/.exec(l) || /^(\S+)\s+(\S+)$/.exec(l);
			return m && m[1] && m[2] ? { unit: m[1].trim(), ref: m[2].trim().replace(/\s*[–-]\s*/g, '-') } : null;
		}).filter(Boolean);
	}
	function editedDiv(xml) {
		return findElement(xml, 'div', function(a) { return attr(a, 'type') === 'edition' && attr(a, 'subtype') === 'normalized'; })
			|| findElement(xml, 'div', function(a) { return attr(a, 'type') === 'edition'; });
	}
	// a numbered <ab>, <l> or <p>, or a verse milestone inside an unnumbered one
	var UNIT = /<(ab|l|p|milestone)(?=[\s\/>])([^>]*)>/g;
	function eachUnit(div, fn) {
		return div.replace(UNIT, function(tag, el, a) {
			var n = attr(a, 'n');
			if (!n || (el === 'milestone' ? attr(a, 'unit') !== 'verse' || attr(a, 'ed') : /\/\s*$/.test(a))) return tag;
			return fn(tag, n);
		});
	}
	function refUnits(xml) {
		var out = [], d = editedDiv(String(xml || ''));
		if (d) eachUnit(d, function(tag, n) { out.push(n); return tag; });
		return out;
	}
	// a reference as its levels: 1.4 or 1:4 under chapter and section
	function parts(ref, levels) { return levels.length > 1 ? ref.split(/[.:\s]+/).filter(Boolean) : [ref.replace(/[.\s]+/g, '_')]; }
	function levelsOf(s) { var l = (s.levels || []).map(function(x) { return String(x).trim().replace(/[^\w-]+/g, '-'); }).filter(Boolean); return l.length ? l : ['section']; }
	function refCheck(scheme, units) {
		var have = {}, seen = {}, lv = levelsOf(scheme), out = { matched: 0, unknown: [], uneven: [], missing: [] };
		units.forEach(function(u) { have['$' + key(u)] = 1; });
		refTable(scheme.table).forEach(function(r) {
			var k = '$' + key(r.unit);
			if (!have[k]) out.unknown.push(r.unit);
			else if (parts(r.ref, lv).length !== lv.length) out.uneven.push(r.unit + ' = ' + r.ref);
			else if (!seen[k]) { seen[k] = 1; out.matched++; }
		});
		out.missing = units.filter(function(u) { return !seen['$' + key(u)]; });
		return out;
	}
	function addReferences(xml, project) {
		var list = (project.refSchemes || []).filter(function(s) { return s && s.id && s.name && refTable(s.table).length; });
		if (!list.length || !E.specAllowed('milestone', project)) return xml;
		var div = editedDiv(xml), decl = '', out = div;
		if (!div) return xml;
		list.forEach(function(s) {
			// the text already has this system's milestones (an edition imported again)
			if (new RegExp('<milestone\\b[^>]*\\bed="' + s.id + '"').test(div)) return;
			var by = {}, lv = levelsOf(s), was = [], used = 0;
			refTable(s.table).forEach(function(r) { var p = parts(r.ref, lv); if (p.length === lv.length && !by['$' + key(r.unit)]) by['$' + key(r.unit)] = p; });
			out = eachUnit(out, function(tag, n) {
				var p = by['$' + key(n)], from = -1;
				// a passage the system does not number ends the reference before it (TEI: unit="absent")
				if (!p) { if (!was.length) return tag; was = []; return tag + '<milestone unit="absent" ed="' + s.id + '"/>'; }
				p.some(function(v, i) { if (v !== was[i]) { from = i; return true; } return false; });
				used++; was = p;
				return from < 0 ? tag : tag + p.slice(from).map(function(v, i) { return '<milestone unit="' + xmlEsc(lv[from + i]) + '" ed="' + s.id + '" n="' + xmlEsc(v) + '"/>'; }).join('');
			});
			if (!used) return;
			var at = function(i) { return "preceding::milestone[@ed='" + s.id + "' and @unit='" + lv[i] + "'][1]/@n"; }, last = lv.length - 1;
			var use = lv.length > 1 ? 'concat(' + lv.slice(0, last).map(function(l, i) { return at(i) + ",'.',"; }).join('') + '@n)' : '@n';
			decl += '<refsDecl xml:id="refs-' + s.id + '" n="' + xmlEsc(s.name) + '">' + (E.specAllowed('citeStructure', project)
				? '<citeStructure unit="' + xmlEsc(lv[last]) + '" match="//milestone[@ed=\'' + s.id + "' and @unit='" + xmlEsc(lv[last]) + '\']" use="' + use + '"/>'
				: '<p>' + xmlEsc(s.name + ': milestones with ed="' + s.id + '", by ' + lv.join(' and ') + '.') + '</p>') + '</refsDecl>';
		});
		if (out === div) return xml;
		xml = xml.split(div).join(out);
		if (decl && E.specAllowed('refsDecl', project)) xml = /<\/encodingDesc>/.test(xml) ? xml.replace('</encodingDesc>', function() { return decl + '</encodingDesc>'; })
			: xml.replace('</fileDesc>', function() { return '</fileDesc><encodingDesc>' + decl + '</encodingDesc>'; });
		return xml;
	}

	E.refSchemeId = schemeId; E.refTable = refTable; E.refUnits = refUnits; E.refCheck = refCheck; E.addReferences = addReferences;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
