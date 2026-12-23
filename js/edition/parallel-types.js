/*
	edition/parallel-types.js - what kind of parallel each note of the
	Parallels phase records. Part of T3ED.

	The kind is TEI markup on the note: type="parallel" subtype="allusion".
	(TEI asks for a @type wherever there is a @subtype, and an edition's schema
	may close the list of note types, so the kind goes in @subtype.)

	PARALLEL_TYPES            -> [{ id, label, help }]
	parallelNotes(work)       -> [{ i, target, kind, given, text }], outermost notes in order;
	                             kind is '' when none is given or it is not one of ours
	setParallelType(work, i, kind) -> work with note i classified ('' clears it); nothing else changes
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = late('attr'), plainText = late('plainText');

	var PARALLEL_TYPES = [
		{ id: 'quotation', label: 'Quotation', help: 'reproduces the words of the other text, marked as a quotation or not' },
		{ id: 'citation', label: 'Citation', help: 'names or points to the other text explicitly, with or without its words' },
		{ id: 'allusion', label: 'Allusion', help: 'refers to the other text on purpose, without quoting or naming it' },
		{ id: 'echo', label: 'Echo', help: 'recalls the other text faintly; the author may not have intended it' },
		{ id: 'verbal', label: 'Verbal parallel', help: 'shares wording, with no claim that either depends on the other' },
		{ id: 'version', label: 'Other version', help: 'is the same passage in another version, translation or witness' }
	];
	function known(id) { return PARALLEL_TYPES.some(function(t) { return t.id === id; }); }
	var TAG = /<!--[\s\S]*?-->|<(\/?)note\b((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;

	// each outermost note: where its start tag is, and where the note ends
	function spans(work) {
		var out = [], depth = 0, m, src = String(work || '');
		TAG.lastIndex = 0;
		while ((m = TAG.exec(src))) {
			if (m[1] === undefined) continue; // a comment
			if (m[1]) { depth = Math.max(0, depth - 1); if (!depth && out.length) out[out.length - 1].end = TAG.lastIndex; continue; }
			if (!depth) out.push({ at: m.index, tagEnd: TAG.lastIndex, attrs: m[2], self: !!m[3], end: TAG.lastIndex });
			if (!m[3]) depth++;
		}
		return out;
	}
	function parallelNotes(work) {
		return spans(work).map(function(s, i) {
			var tag = '<note ' + s.attrs + '>', type = attr(tag, 'type') || '', given = attr(tag, 'subtype') || (known(type) ? type : '');
			return { i: i, target: attr(tag, 'target') || '', kind: known(given) ? given : '', given: given,
				text: plainText(String(work).slice(s.tagEnd, s.end).replace(/<\/?note\b[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() };
		});
	}
	function setParallelType(work, i, kind) {
		var s = spans(work)[i];
		if (!s) return work;
		if (kind && !known(kind)) throw new Error('no such kind of parallel: ' + kind);
		var type = attr('<note ' + s.attrs + '>', 'type') || '', a = s.attrs.replace(/\s+subtype\s*=\s*("[^"]*"|'[^']*')/, '');
		if (known(type)) { a = a.replace(/\s+type\s*=\s*("[^"]*"|'[^']*')/, ''); type = ''; }
		a = a.replace(/\s+$/, '');
		if (kind) a += (type ? '' : ' type="parallel"') + ' subtype="' + kind + '"';
		return work.slice(0, s.at) + '<note' + a + (s.self ? '/>' : '>') + work.slice(s.tagEnd);
	}

	// for check(): what still has to be classified
	function parallelTypeCheck(work, add) {
		var notes = parallelNotes(work), label = function(n) { return n.target || 'note ' + (n.i + 1); };
		if (!notes.length) return;
		var odd = notes.filter(function(n) { return n.given && !n.kind; }), none = notes.filter(function(n) { return !n.given; });
		if (odd.length) add('warn', 'parallel_type', odd.length + ' parallel(s) have a kind THREAD3 does not know: ' + odd.slice(0, 8).map(function(n) { return label(n) + ' “' + n.given + '”'; }).join(', ')
			+ '. Use one of: ' + PARALLEL_TYPES.map(function(t) { return t.id; }).join(', ') + '.');
		if (none.length) add('warn', 'parallel_type', none.length + ' of ' + notes.length + ' parallel(s) are not classified (' + none.slice(0, 10).map(label).join(', ') + '). Choose a kind for each under Tools.');
		if (!odd.length && !none.length) add('ok', 'parallel_type', 'Every parallel is classified.');
	}

	E.PARALLEL_TYPES = PARALLEL_TYPES; E.parallelNotes = parallelNotes; E.setParallelType = setParallelType; E.parallelTypeCheck = parallelTypeCheck;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
