/*
	tools/translate.js - Translate: length-based (Gale-Church) alignment of translation units.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var strip = late('strip'), stripNotes = late('stripNotes'), units = late('units');

	function unitLengths(xml) {
		var u = units(stripNotes(xml)), out = {};
		u.order.forEach(function(k) { out[k] = strip(u.text[k].replace(/<(supplied)\b[^>]*>([\s\S]*?)<\/\1>/g, '$2')).replace(/\s+/g, '').length; });
		return { len: out, order: u.order };
	}

	/*
		Gale and Church: a translation's length is roughly proportional to its
		source's. With c the text's own ratio and s2 its variance per character,
		a unit whose length is more than two standard deviations from c times
		its source's is out of line: something added, dropped or misplaced.
	*/
	function alignTranslation(src, tr) {
		var a = unitLengths(src), b = unitLengths(tr);
		var missing = a.order.filter(function(k) { return !(k in b.len); });
		var extra = b.order.filter(function(k) { return !(k in a.len); });
		var both = a.order.filter(function(k) { return k in b.len && a.len[k] > 0; });
		// each unit is judged by the ratio and variance of the others, so one bad unit cannot hide itself
		function fit(skip) {
			var sa = 0, sb = 0, s2 = 0, n = 0;
			both.forEach(function(k) { if (k !== skip) { sa += a.len[k]; sb += b.len[k]; } });
			var c = sa ? sb / sa : 1;
			both.forEach(function(k) { if (k !== skip) { s2 += Math.pow(b.len[k] - c * a.len[k], 2) / a.len[k]; n++; } });
			return { c: c, s2: Math.max(n ? s2 / n : 0, 0.05 * c) };
		}
		var all = fit(null), c = all.c;
		var rows = both.map(function(k) {
			var f = fit(k), z = (b.len[k] - f.c * a.len[k]) / Math.sqrt(a.len[k] * f.s2);
			return { n: k, src: a.len[k], tr: b.len[k], ratio: b.len[k] / a.len[k], z: z };
		});
		return { ratio: c, missing: missing, extra: extra, rows: rows,
			outliers: both.length >= 4 ? rows.filter(function(r) { return Math.abs(r.z) > 2; }) : [] };
	}

	/* ==== catalogue: msDesc (2.2) ========================================= */

	X.unitLengths = unitLengths; X.alignTranslation = alignTranslation;

	var approvedWork = late('approvedWork'), checks = late('checks');
	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.translate = function(project, work, add, T, blocks) {
		var src = approvedWork(project, 'normalize');
		if (src) {
			var al = alignTranslation(src, work);
			if (al.missing.length) add('warn', 'untranslated', 'Units of the text with no translation: ' + al.missing.join(', ') + '.');
			if (al.extra.length) add('warn', 'extra_units', 'Translation units with no counterpart in the text: ' + al.extra.join(', ') + '.',
				al.extra.map(function(n) { return { label: n, find: 'n="' + n }; }));
			if (al.outliers.length) add('warn', 'length', 'Translation units out of proportion to their source text (expected about ' + al.ratio.toFixed(2) + '× the length): '
				+ al.outliers.map(function(r) { return r.n + ' (' + r.ratio.toFixed(2) + '×)'; }).join(', ') + '. Something added, dropped or misplaced?',
				al.outliers.map(function(r) { return { label: r.n, find: 'n="' + r.n }; }));
			if (!al.missing.length && !al.extra.length && !al.outliers.length && al.rows.length) add('ok', 'alignment', 'Every unit translated, each in proportion to its source.');
		}
	};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
