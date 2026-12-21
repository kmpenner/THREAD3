/*
	edition/preview.js - the edition as a reader would see it, built from
	whatever the project has so far, for the Curate step's preview. The
	phase being curated contributes its draft (edits not yet approved);
	every other phase its approved work. Each text layer is a TEI <div>
	(diplomatic, normalized, translation, apparatus, parallels, commentary):
	a later phase's layer replaces an earlier one's, so Reread's diplomatic
	text replaces Transcribe's. Until Assemble writes the real header, a
	minimal one is built from the identification (Orient, corrected by Plan),
	Catalogue's msDesc and Apparatus's listWit. Fields not yet known are left
	out, never filled with placeholders. String-based, like tei.js.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), findElement = late('findElement'), xmlEsc = late('xmlEsc'), splice = late('splice'), publication = late('publication');

	// the identification is JSON; each field is {value, confidence, verify} or a bare value
	function idFields(project) {
		var id = project.identification;
		try { id = typeof id === 'string' ? JSON.parse(id) : id; } catch (e) { id = null; }
		return id && typeof id === 'object' ? id : {};
	}
	function idValue(id, re) {
		var k = Object.keys(id).filter(function(k) { return re.test(k); })[0];
		if (!k) return '';
		var v = id[k];
		if (v && typeof v === 'object' && !Array.isArray(v)) v = 'value' in v ? v.value : '';
		if (Array.isArray(v)) v = v.map(function(x) { return x && typeof x === 'object' ? x.name || x.value || '' : x; }).filter(Boolean).join(', ');
		return v == null || typeof v === 'object' ? '' : String(v).trim();
	}
	// an ISO 639 code from a language name or code ("Latin", "la", "lat")
	var LANGS = { latin: 'la', greek: 'grc', 'ancient greek': 'grc', hebrew: 'he', aramaic: 'arc', syriac: 'syc', arabic: 'ar', coptic: 'cop', "ge'ez": 'gez', geez: 'gez', ethiopic: 'gez', armenian: 'hy', georgian: 'ka', english: 'en', german: 'de', french: 'fr', italian: 'it', 'old english': 'ang', 'middle english': 'enm' };
	function langCode(s) {
		s = String(s || '').trim();
		if (/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(s)) return s;
		var first = s.split(/[,;/]| and /)[0].trim().toLowerCase();
		return LANGS[first] || '';
	}

	function previewHeader(project) {
		var it = project.item || {}, id = idFields(project);
		var work = idValue(id, /^work|title/i) || it.title || '';
		var section = idValue(id, /^section/i) || it.section || '';
		var shelf = idValue(id, /shelfmark|idno/i) || it.witness || '';
		var repo = idValue(id, /institution|repository|holding/i);
		var lang = idValue(id, /^lang/i) || it.language || '';
		var script = idValue(id, /^script/i);
		var dir = idValue(id, /direction/i);
		var refs = idValue(id, /reference/i);
		var title = [work, section, shelf].filter(Boolean).join(', ');
		var ms = approvedWork(project, 'catalogue');
		ms = ms ? findElement(ms, 'msDesc') || '' : '';
		if (!ms && (shelf || repo)) ms = '<msDesc><msIdentifier>' + (repo ? '<repository>' + xmlEsc(repo) + '</repository>' : '') + (shelf ? '<idno>' + xmlEsc(shelf) + '</idno>' : '') + '</msIdentifier></msDesc>';
		var app = approvedWork(project, 'apparatus');
		var wit = app ? findElement(app, 'listWit') || '' : '';
		var code = langCode(lang);
		var langUsage = code || lang ? '<profileDesc><langUsage><language' + (code ? ' ident="' + xmlEsc(code) + '"' : '') + '>'
			+ xmlEsc([lang, script, dir].filter(Boolean).join('; ')) + '</language></langUsage></profileDesc>' : '';
		var enc = refs ? '<encodingDesc><refsDecl><p>' + xmlEsc(refs) + '</p></refsDecl></encodingDesc>' : '';
		var src = ms + wit;
		return '<teiHeader><fileDesc>'
			+ '<titleStmt><title>' + xmlEsc(title || 'Edition in progress') + '</title></titleStmt>'
			+ '<publicationStmt><p>Preview of an edition in progress.</p></publicationStmt>'
			+ '<sourceDesc>' + (src || '<p/>') + '</sourceDesc>'
			+ '</fileDesc>' + enc + langUsage + '</teiHeader>';
	}

	// the top-level <div>s of a phase's work, keyed by type (and subtype)
	function layers(w) {
		var out = {};
		String(w || '').replace(/<div\b([^>]*)>/g, function(m, a, at) {
			var t = (/\btype="([^"]+)"/.exec(a) || [])[1];
			if (!t) return m;
			var sub = (/\bsubtype="([^"]+)"/.exec(a) || [])[1];
			var key = t === 'edition' ? 'edition:' + (sub || 'normalized') : t;
			if (out[key]) return m;
			var el = findElement(w.slice(at), 'div');
			if (el) out[key] = el;
			return m;
		});
		return out;
	}
	var ORDER = ['edition:diplomatic', 'edition:normalized', 'translation', 'apparatus', 'parallels', 'commentary'];

	/*
		previewDoc(project, stage, draftWork): a standalone TEI document for the
		renderer. draftWork is the WORK being curated for stage (omit it to use
		the approved work only). Returns null when there is no text to show.
	*/
	function previewDoc(project, stage, draftWork) {
		var decl = '<?xml version="1.0" encoding="UTF-8"?>\n';
		var work = function(s) { return s === stage && draftWork != null ? draftWork : approvedWork(project, s); };
		if (stage === 'publish' && draftWork != null) { var pub = publication(project, { WORK: draftWork }); if (pub) return pub.xml; }
		var asm = work('assemble');
		var drafting = draftWork != null && stage !== 'assemble';
		// with no draft from an earlier phase, the assembled edition is the preview
		if (asm && /<TEI\b/.test(asm) && !drafting) return decl + splice(asm.trim(), project);
		var by = {}, fac = '';
		(E.STAGES || []).forEach(function(s) {
			if (s === 'assemble' || s === 'publish' || s === stage) return;
			var w = work(s);
			if (!w) return;
			if (s === 'layout') { fac = findElement(w, 'facsimile') || fac; return; }
			var L = layers(w);
			Object.keys(L).forEach(function(k) { by[k] = L[k]; });
		});
		// the phase being curated goes last, so its draft is what shows
		var own = work(stage);
		if (own) {
			if (stage === 'layout') fac = findElement(own, 'facsimile') || fac;
			else { var O = layers(own); Object.keys(O).forEach(function(k) { by[k] = O[k]; }); }
		}
		var asmHead = asm && /<TEI\b/.test(asm) ? findElement(asm, 'teiHeader') : '';
		if (!by['edition:diplomatic'] && !by['edition:normalized'] && !by.translation) return null;
		var body = ORDER.filter(function(k) { return by[k]; }).map(function(k) { return by[k]; }).join('\n');
		return decl + '<TEI xmlns="http://www.tei-c.org/ns/1.0">\n' + (asmHead || previewHeader(project)) + '\n' + (fac ? fac + '\n' : '')
			+ '<text><body>\n' + body + '\n</body></text>\n</TEI>\n';
	}

	// what each preview view needs, and the phase that first supplies it
	function previewViews(project, stage, draftWork) {
		var x = previewDoc(project, stage, draftWork) || '';
		var imgs = (project.materials || []).some(function(m) { return (m.images || []).length; });
		return {
			image: { ok: imgs, from: 'the delivered materials' },
			diplomatic: { ok: /subtype="diplomatic"/.test(x), from: 'Transcribe' },
			full: { ok: /<div\b[^>]*type="edition"/.test(x), from: 'Transcribe (diplomatic), then Normalize' }
		};
	}

	/*
		prettyXML(src): re-indent an XML fragment by nesting depth, two spaces a
		level. Line breaks are added only between adjacent structural elements
		(before an opening or after a closing div, ab, p, lg, l, head, header part...), never inside running text,
		so the reading text and its spacing are unchanged. Returns src unchanged
		if it is not markup.
	*/
	var BLOCKS = /^(TEI|teiHeader|fileDesc|titleStmt|publicationStmt|sourceDesc|encodingDesc|profileDesc|revisionDesc|langUsage|language|refsDecl|msDesc|msIdentifier|msContents|msItem|physDesc|history|listWit|witness|listBibl|bibl|facsimile|surface|zone|graphic|text|front|body|back|div|ab|p|lg|l|head|listApp|app|listPerson|person|listPlace|place|change|title|idno|repository|settlement|institution|respStmt|editor|author|row|table|list|item)$/;
	function prettyXML(src) {
		src = String(src || '');
		if (!/^\s*</.test(src)) return src;
		var nameOf = function(t) { return (/^<\/?([A-Za-z][\w:.-]*)/.exec(t) || [])[1] || ''; };
		var local = function(n) { return n.replace(/^.*:/, ''); };
		// break between two adjacent tags when either is a structural element
		var s = src.replace(/(<[^>]+>)[ \t]*(?=<[^!?])/g, function(m, a, off, all) {
			var b = all.slice(off + m.length).match(/^<[^>]+>/);
			return (/^<\//.test(a) && BLOCKS.test(local(nameOf(a)))) || (b && BLOCKS.test(local(nameOf(b[0])))) ? a + '\n' : m;
		});
		var depth = 0;
		return s.split('\n').map(function(line) {
			var t = line.replace(/^\s+/, '');
			if (!t) return '';
			var lead = /^<\//.test(t) ? 1 : 0;
			var out = new Array(Math.max(0, depth - lead) + 1).join('  ') + t;
			(t.match(/<[^>]*>/g) || []).forEach(function(tag) {
				if (/^<[!?]/.test(tag) || /\/>$/.test(tag)) return;
				depth += /^<\//.test(tag) ? -1 : 1;
			});
			if (depth < 0) depth = 0;
			return out;
		}).join('\n');
	}

	E.prettyXML = prettyXML; E.previewHeader = previewHeader; E.previewDoc = previewDoc; E.previewViews = previewViews;
})((typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {})));
