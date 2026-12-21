/*
	tools/assemble.js - Assemble: Schematron-style rules and RELAX NG validation.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var attr = late('attr'), checkApparatus = late('checkApparatus');

	var DATE = /^-?\d{4}(-\d{2}(-\d{2})?)?(T\d{2}:\d{2}(:\d{2})?)?$|^--\d{2}(-\d{2})?$|^---\d{2}$/;

	function rulesCheck(doc) {
		var out = [];
		function bad(rule, msg) { out.push({ rule: rule, msg: msg }); }
		var s = String(doc || '');
		if (!/<titleStmt\b[\s\S]*?<title\b[^>]*>\s*\S[\s\S]*?<\/title>[\s\S]*?<\/titleStmt>/.test(s)) bad('title', 'titleStmt has no non-empty <title>.');
		if (!/<publicationStmt\b/.test(s)) bad('publicationStmt', 'fileDesc has no <publicationStmt>.');
		if (!/<sourceDesc\b/.test(s)) bad('sourceDesc', 'fileDesc has no <sourceDesc>.');
		var ms = s.match(/<msIdentifier\b[\s\S]*?<\/msIdentifier>/);
		if (/<msDesc\b/.test(s) && !(ms && /<repository\b/.test(ms[0]) && /<idno\b/.test(ms[0]))) bad('msIdentifier', 'msDesc does not give a repository and an idno.');
		if (!/<(text|TEI)\b[^>]*xml:lang="/.test(s)) bad('lang', 'Neither <TEI> nor <text> declares xml:lang. Fix: add xml:lang="…" (the text\u2019s main language code, e.g. "en" or "la") to <text>, so readers and search tools know its language.');
		s.replace(/<handNote\b([^>]*)>/g, function(m, a) {
			var sc = attr(a, 'scope');
			if (sc && ['sole', 'major', 'minor'].indexOf(sc) < 0) bad('handNote', 'handNote scope="' + sc + '" is not sole, major or minor.');
			return m;
		});
		s.replace(/<([A-Za-z]+)\b([^>]*\b(?:when|notBefore|notAfter|from|to)="[^"]*"[^>]*)>/g, function(m, el, a) {
			// from and to are dates only on dating elements (on locus or span they are pointers)
			var keys = /^(date|origDate|time|birth|death|floruit|event|docDate|change)$/.test(el) ? ['when', 'notBefore', 'notAfter', 'from', 'to'] : ['when', 'notBefore', 'notAfter'];
			keys.forEach(function(k) {
				var v = attr(a, k);
				if (v != null && !DATE.test(v)) bad('date', '<' + el + ' ' + k + '="' + v + '"> is not an ISO date.');
			});
			return m;
		});
		['gap', 'supplied'].forEach(function(t) {
			var n = 0;
			s.replace(new RegExp('<' + t + '\\b([^>]*)>', 'g'), function(m, a) { if (!attr(a, 'reason')) n++; return m; });
			if (n) bad(t, n + ' <' + t + '> without @reason.');
		});
		var ws = s.match(/<w\b[^>]*>/g) || [];
		var unlem = ws.filter(function(w) { return !/\blemma="/.test(w); }).length;
		if (ws.length && unlem && unlem < ws.length) bad('lemma', unlem + ' of ' + ws.length + ' <w> without @lemma.');
		var ap = checkApparatus(s);
		if (ap.undeclared.length) bad('wit', 'Apparatus witnesses not declared in a <listWit>: ' + ap.undeclared.join(', ') + '.');
		if (ap.duplicated.length) bad('wit', 'A witness cited twice in one unit: ' + ap.duplicated.slice(0, 6).map(function(d) { return d.n + ' ' + d.wit; }).join('; ') + '.');
		return out;
	}

	/*
		Validation against tei_all.rng. validateXML is xmllint-wasm's (passed in
		by the page or a test, since it runs in a worker); rng is the schema text.
	*/
	function validateTEI(validateXML, rng, doc) {
		return validateXML({ xml: [{ fileName: 'edition.xml', contents: doc }], schema: [{ fileName: 'tei_all.rng', contents: rng }],
			extension: 'relaxng', maxMemoryPages: 16384 }).then(function(r) {
			return { valid: !!r.valid, errors: (r.errors || []).slice(0, 50).map(function(e) {
				return { line: e.loc ? e.loc.lineNumber : null, message: String(e.message || e.rawMessage || e).replace(/^.*?Relax-NG validity error : /, '') };
			}) };
		});
	}

	/*
		A phase after Odd is checked against the edition's own schema (tei_all
		narrowed to the approved ODD, T3ED.oddSchema), so an element the ODD
		leaves out is an error, not only a warning. Earlier phases, and a project
		without an approved ODD, against tei_all. schemaKey goes into the
		validation's cache key, so approving a changed ODD validates again.
	*/
	function edition() {
		if (typeof T3ED !== 'undefined') return T3ED;   // eslint-disable-line no-undef
		try { return typeof require === 'function' ? require('../thread3-edition.js') : null; } catch (e) { return null; }
	}
	function schemaFor(teiRng, project, stage) {
		var E = edition();
		if (!E || !E.oddSchema || !project || E.STAGES.indexOf(stage) <= E.STAGES.indexOf('odd')) return { rng: teiRng, key: '' };
		var rng = E.oddSchema(teiRng, project);
		return rng ? { rng: rng, key: ':odd' + docKey(rng), edition: true } : { rng: teiRng, key: '' };
	}
	function validateWith(validateXML, schema, doc, project) {
		return validateTEI(validateXML, schema.rng, doc).then(function(v) {
			if (!schema.edition) return v;
			v.schema = 'edition';
			v.errors = edition().schemaErrors(v.errors, doc, project).slice(0, 50);
			if (v.errors.length) v.valid = false;
			return v;
		});
	}

	// an error's line in the wrapped document, found again in the phase's WORK by the
	// line's text (the wrapper adds a header and moves some parts, so no fixed offset holds)
	function workLines(errors, doc, work) {
		var dl = String(doc || '').split('\n'), wl = String(work || '').split('\n');
		(errors || []).forEach(function(e) {
			var t = e.line && dl[e.line - 1] ? dl[e.line - 1].trim() : '';
			if (!t) return;
			for (var i = 0; i < wl.length; i++) if (wl[i].trim() === t) { e.workLine = i + 1; e.text = t.length > 160 ? t.slice(0, 157) + '…' : t; return; }
		});
		return errors;
	}

	function docKey(s) {
		var h = 0;
		s = String(s || '');
		for (var i = 0; i < s.length; ++i) h = (h * 31 + s.charCodeAt(i)) | 0;
		return s.length + ':' + h;
	}

	/* ==== annotate: lexicon (8.2) ========================================= */

	X.DATE = DATE; X.rulesCheck = rulesCheck; X.validateTEI = validateTEI; X.schemaFor = schemaFor; X.validateWith = validateWith; X.workLines = workLines; X.docKey = docKey;
})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
