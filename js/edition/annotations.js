/*
	edition/annotations.js - commentary Web Annotation JSON-LD & Hypothes.is
	interchange, quote anchoring, Zotero CSL-JSON bibliography conversion,
	and Tesserae .tess export. Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = E.attr, inner = E.inner, xmlEsc = E.xmlEsc, findElement = E.findElement, plainText = E.plainText;
	var parseJSON = late('parseJSON'), approvedWork = late('approvedWork'), sourceWords = late('sourceWords'), alignedSource = late('alignedSource');

	/*
		The text as a Tesserae .tess file, for a search of Tesserae's own
		corpus: one line per <ab n>/<l n>, "<abbr locus>\ttext". Tesserae reads
		the locus after the tag's last space, with dots between its levels
		(Isa 1:16b becomes "1.16b"), so the abbreviation itself has no spaces.
		Notes are left out; the text is the normalized one (the edition's form
		of each word), else the reread.
	*/
	function tessExport(project) {
		var w = approvedWork(project, 'normalize') || approvedWork(project, 'reread');
		if (!w) return null;
		var abbr = String((project.item && (project.item.title || project.item.witness)) || 'text').toLowerCase().replace(/[\s<>]+/g, '_').replace(/^_+|_+$/g, '') || 'text';
		var rows = [], re = /<(ab|l)\b([^>]*)>([\s\S]*?)<\/\1>/g, m;
		while ((m = re.exec(w))) {
			var n = attr(m[2], 'n'), t = plainText(E.joinInline(E.oneForm(m[3])));
			if (n == null || !t) continue;
			rows.push('<' + abbr + ' ' + String(n).trim().replace(/[\s:,]+/g, '.') + '>\t' + t);
		}
		return rows.length ? rows.join('\n') + '\n' : null;
	}

	/*
		W3C Web Annotation JSON-LD, as exported by Recogito, CATMA and
		digitalmappa: a document whose @context names anno.jsonld and whose
		annotations have a TextualBody and a TextQuoteSelector. The selector's
		`exact` is the lemma; the body's `value` is the note. Source and
		creator are kept as attributes so the note's provenance survives.
		The reverse export lets a THREAD3 commentary be read by those tools.
	*/
	function annoItems(v) {
		if (Array.isArray(v)) return v.filter(function(a) { return a && typeof a === 'object'
			&& (a.type === 'Annotation' || a['@type'] === 'Annotation' || (a.body && a.target)); });
		if (!v || typeof v !== 'object') return [];
		if (v['@graph']) return annoItems(v['@graph']);
		if (Array.isArray(v.items)) return annoItems(v.items);
		if (Array.isArray(v.first)) return annoItems(v.first);
		return annoItems([v]);
	}
	function isWebAnnotations(src) {
		var s = String(src || '').replace(/^\uFEFF/, '').trim();
		if (s.charAt(0) !== '[' && s.charAt(0) !== '{') return false;
		var v;
		try { v = JSON.parse(s); } catch (e) { return false; }
		var ctx = v && !Array.isArray(v) ? JSON.stringify(v['@context'] || '') : '';
		return /anno\.jsonld/.test(ctx) && annoItems(v).length > 0;
	}
	function readWebAnnotations(src) {
		var s = String(src || '').replace(/^\uFEFF/, '').trim();
		var v = parseJSON(s, /^\s*\[/.test(s) ? 'array' : 'object');
		var items = annoItems(v);
		if (!items.length) throw new Error('No annotations found in this Web Annotation file.');
		var notes = items.map(function(a) {
			var body = Array.isArray(a.body) ? a.body : [a.body];
			var text = body.filter(function(b) { return b && (b.value !== undefined || b['@value'] !== undefined); })
				.map(function(b) { return String(b.value !== undefined ? b.value : b['@value']); })
				.filter(function(x) { return x.trim(); }).join(' ').trim();
			var tag = body.filter(function(b) { return b && (b.purpose === 'tagging' || b.source) && b.source; })
				.map(function(b) { return b.source; })[0] || '';
			var tgt = a.target;
			var source = typeof tgt === 'string' ? tgt : (tgt && (tgt.source || tgt['@id'] || tgt.id)) || '';
			var sels = tgt && (tgt.selector || tgt.selectors);
			sels = !sels ? [] : (Array.isArray(sels) ? sels : [sels]);
			var quote = '', prefix = '', suffix = '';
			sels.forEach(function(sel) {
				if (!sel || !/TextQuoteSelector/.test(sel.type || sel['@type'] || '')) return;
				quote = quote || String(sel.exact || '').trim();
				prefix = prefix || String(sel.prefix || '').trim();
				suffix = suffix || String(sel.suffix || '').trim();
			});
			var creator = Array.isArray(a.creator) ? a.creator[0] : a.creator;
			var who = creator && (creator.name || creator['@id'] || creator.id) || '';
			var frag = String(source).split('#');
			var target = frag.length > 1 ? '#' + frag[1] : '';
			var attrs = (target ? ' target="' + xmlEsc(target) + '"' : '')
				+ (who ? ' resp="' + xmlEsc(who) + '"' : '')
				+ (source ? ' source="' + xmlEsc(source) + '"' : '')
				+ (!source && tag ? ' source="' + xmlEsc(tag) + '"' : '');
			var content = (quote ? '<quote>' + xmlEsc(quote) + '</quote> ' : '')
				+ xmlEsc(text || (prefix ? '… ' + prefix + ' … ' + suffix : 'annotation'));
			return '<note' + attrs + '>' + content + '</note>';
		});
		return { commentary: '<div type="commentary">\n' + notes.join('\n') + '\n</div>' };
	}

	/*
		Hypothes.is annotations, as its API returns them (GET /api/search:
		{ total, rows }), a bare array of rows, or one annotation. They are
		not W3C JSON-LD: the note is `text`, the selectors sit in
		target[0].selector (TextQuoteSelector among them), the annotator is
		user "acct:name@hypothes.is", and tags are plain strings. Replies
		(non-empty `references`) and page notes with no quoted words are
		discussion, not commentary on a passage, and are left out. The first
		tag becomes the note's @type, so a group that tags its notes
		philological, historical or intertextual keeps those categories.
	*/
	function hypothesisRows(v) {
		var rows = Array.isArray(v) ? v : v && Array.isArray(v.rows) ? v.rows : v ? [v] : [];
		return rows.filter(function(r) { return r && typeof r === 'object' && typeof r.uri === 'string' && Array.isArray(r.target) && /^acct:/.test(r.user || ''); });
	}
	function isHypothesis(src) {
		var s = String(src || '').replace(/^\uFEFF/, '').trim();
		if (s.charAt(0) !== '[' && s.charAt(0) !== '{') return false;
		try { return hypothesisRows(JSON.parse(s)).length > 0; } catch (e) { return false; }
	}
	function readHypothesis(src) {
		var rows = hypothesisRows(JSON.parse(String(src || '').replace(/^\uFEFF/, '').trim()));
		var notes = [];
		rows.forEach(function(r) {
			if (r.references && r.references.length) return;
			var t = r.target[0] || {}, quote = '';
			(t.selector || []).forEach(function(sel) { if (sel && sel.type === 'TextQuoteSelector' && !quote) quote = String(sel.exact || '').trim(); });
			if (!quote) return;
			var who = (r.user_info && r.user_info.display_name) || String(r.user).replace(/^acct:/, '').replace(/@hypothes\.is$/, '');
			var source = t.source || r.uri, frag = String(source).split('#');
			var type = (r.tags || []).filter(Boolean)[0];
			notes.push('<note' + (type ? ' type="' + xmlEsc(String(type)) + '"' : '')
				+ (frag.length > 1 ? ' target="#' + xmlEsc(frag[1]) + '"' : '')
				+ (who ? ' resp="' + xmlEsc(who) + '"' : '')
				+ ' source="' + xmlEsc(source) + '">'
				+ '<quote>' + xmlEsc(quote) + '</quote> ' + xmlEsc(String(r.text || '').trim() || 'annotation') + '</note>');
		});
		if (!notes.length) throw new Error('No Hypothes.is annotations on quoted text found in this file (replies and page notes are left out).');
		return { commentary: '<div type="commentary">\n' + notes.join('\n') + '\n</div>' };
	}
	function commentaryAnnotations(project) {
		var work = approvedWork(project, 'commentary') || '';
		var div = findElement(work, 'div', function(a) { return attr(a, 'type') === 'commentary'; });
		if (!div) return null;
		var source = (project.item && (project.item.url || project.item.section)) || '';
		var notes = [], re = /<note\b([^>]*)>([\s\S]*?)<\/note>/g, m, i = 0;
		while ((m = re.exec(div))) {
			var attrs = m[1], body = m[2], sel = {}, q = findElement(body, 'quote');
			if (q) { sel.type = 'TextQuoteSelector'; sel.exact = plainText(inner(q)); }
			var target = { source: source || 'urn:thread3:commentary' };
			if (Object.keys(sel).length) target.selector = sel;
			var ann = { id: 'urn:thread3:commentary:' + (++i), type: 'Annotation',
				body: { type: 'TextualBody', value: plainText(body), format: 'text/plain', purpose: 'commenting' },
				target: target };
			var resp = attr(attrs, 'resp');
			if (resp) ann.creator = { type: 'Person', name: resp.replace(/^#/, '') };
			notes.push(ann);
		}
		return { '@context': 'http://www.w3.org/ns/anno.jsonld', type: 'AnnotationPage',
			id: 'urn:thread3:commentary', items: notes };
	}

	/*
		Zotero's CSL JSON export (also BibTeX via CSL): a list of {id, type,
		title, author, issued, container-title, ...}. Mapped to TEI <bibl>
		with xml:id so <note resp="#id"> and <ref target="#id"> in Commentary
		resolve. Nothing is fetched: the editor supplies the export file.
	*/
	function isCSL(src) {
		var s = String(src || '').replace(/^\uFEFF/, '').trim();
		if (s.charAt(0) !== '[' && s.charAt(0) !== '{') return false;
		var v;
		try { v = JSON.parse(s); } catch (e) { return false; }
		var items = Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []);
		return items.length > 0 && items.some(function(it) { return it && typeof it === 'object'
			&& (it.title || it['container-title'] || it.author) && (it.id || it.type); });
	}
	function cslName(a) {
		if (typeof a === 'string') return a;
		if (!a) return '';
		var family = a.family || a.literal || '', given = a.given || '';
		return [family, given].filter(Boolean).join(', ');
	}
	function cslToBibl(src) {
		var s = String(src || '').replace(/^\uFEFF/, '').trim();
		var v = parseJSON(s, /^\s*\[/.test(s) ? 'array' : 'object');
		var items = Array.isArray(v) ? v : (v.items || []);
		var out = items.filter(function(it) { return it && typeof it === 'object' && (it.title || it.type); }).map(function(it) {
			var id = String(it.id || (it.title || '').replace(/[^\w.-]+/g, '-').slice(0, 40) || 'bibl').replace(/"/g, '');
			var xml = '<bibl xml:id="' + xmlEsc(id) + '">';
			var authors = (it.author || []).map(cslName).filter(Boolean);
			if (authors.length) xml += '<author>' + authors.map(function(a) { return '<persName>' + xmlEsc(a) + '</persName>'; }).join('; ') + '</author> ';
			xml += '<title>' + xmlEsc(it.title || it['container-title'] || id) + '</title>';
			if (it.title && it['container-title']) xml += ' <title level="j">' + xmlEsc(it['container-title']) + '</title>';
			var when = it.issued && it.issued['date-parts'] && it.issued['date-parts'][0];
			if (when && when[0]) xml += ' <date when="' + xmlEsc(when.join('-')) + '">' + xmlEsc(String(when[0])) + '</date>';
			[['volume', 'volume'], ['issue', 'issue'], ['page', 'page']].forEach(function(p) {
				if (it[p[0]]) xml += ' <biblScope unit="' + p[1] + '">' + xmlEsc(it[p[0]]) + '</biblScope>';
			});
			if (it.DOI) xml += ' <idno type="DOI">' + xmlEsc(it.DOI) + '</idno>';
			if (it.URL) xml += ' <ptr target="' + xmlEsc(it.URL) + '"/>';
			return xml + '</bibl>';
		});
		return '<div type="bibliography"><listBibl>\n' + out.join('\n') + '\n</listBibl></div>';
	}

	/*
		Notes that quote the text but point nowhere (Hypothes.is, and Web
		Annotations whose source has no #fragment) get a target by finding
		the quote among the text's words: the annotated text, else the
		normalized one with <w xml:id>. Words are compared without case,
		accents or punctuation. Only a quote found exactly once is anchored;
		one found twice or not at all is left for the editor, whom the
		commentary check will tell.
	*/
	function anchorQuotes(project, work) {
		var fold = function(w) { return String(w).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); };
		var words = sourceWords(alignedSource(project)).filter(function(w) { return w.id; })
			.map(function(w) { return { id: w.id, f: fold(w.word) }; }).filter(function(w) { return w.f; });
		var out = { work: work, anchored: 0, unanchored: 0 };
		if (!words.length) return out;
		out.work = String(work || '').replace(/<note\b([^>]*)>([\s\S]*?)<\/note>/g, function(m, a, body) {
			if (attr(a, 'target')) return m;
			var q = body.match(/<quote\b[^>]*>([\s\S]*?)<\/quote>/);
			if (!q) return m;
			var qt = plainText(q[1]).split(/\s+/).map(fold).filter(Boolean);
			var hits = [];
			if (qt.length) for (var i = 0; i + qt.length <= words.length && hits.length < 2; i++) {
				var ok = true;
				for (var j = 0; j < qt.length && ok; j++) ok = words[i + j].f === qt[j];
				if (ok) hits.push(i);
			}
			if (hits.length !== 1) { out.unanchored++; return m; }
			out.anchored++;
			var ids = words.slice(hits[0], hits[0] + qt.length).map(function(w) { return '#' + w.id; }).join(' ');
			return '<note target="' + xmlEsc(ids) + '"' + a + '>' + body + '</note>';
		});
		return out;
	}

	E.tessExport = tessExport; E.isWebAnnotations = isWebAnnotations; E.readWebAnnotations = readWebAnnotations; E.commentaryAnnotations = commentaryAnnotations; E.isHypothesis = isHypothesis; E.readHypothesis = readHypothesis; E.anchorQuotes = anchorQuotes; E.isCSL = isCSL; E.cslToBibl = cslToBibl;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
