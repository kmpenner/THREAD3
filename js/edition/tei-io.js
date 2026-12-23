/*
	edition/tei-io.js - reading and writing TEI: format bridges, import/export, standalone phase documents, search.
	Split from tei.js in the Phase B modularization: blocks moved verbatim;
	cross-part calls go through late(). Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, INFO = E.INFO;   // constants, from parts loaded earlier
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var parseJSON = late('parseJSON'), check = late('check'),
		approved = late('approved'), approvedWork = late('approvedWork'), advance = late('advance'),
		splice = late('splice'), progress = late('progress'), spend = late('spend'), edited = late('edited'),
		markNeedsReview = late('markNeedsReview'), layoutFormat = late('layoutFormat'), layoutTEI = late('layoutTEI'),
		translations = late('translations'), isAlpheios = late('isAlpheios'), readAlpheios = late('readAlpheios'),
		isUgarit = late('isUgarit'), readUgarit = late('readUgarit'), isWebAnnotations = late('isWebAnnotations'),
		readWebAnnotations = late('readWebAnnotations'), isHypothesis = late('isHypothesis'),
		readHypothesis = late('readHypothesis'), anchorQuotes = late('anchorQuotes');
	var oddRules = late('oddRules'), renditions = late('renditions'), oddCheck = late('oddCheck'), edition = late('edition'), findElement = late('findElement'), attr = late('attr'), inner = late('inner'), elements = late('elements'), xmlEsc = late('xmlEsc'), report = late('report');

	var IMPORT_STAGES = ['odd', 'catalogue', 'layout', 'transcribe', 'normalize', 'apparatus', 'translate', 'commentary', 'assemble'];

	// ordered format bridge registry; layout TEI conversion runs before generic TEI XML extraction
	var IMPORTERS = [
		{ id: 'alpheios', label: 'Alpheios alignment JSON', detect: function(raw) { return isAlpheios(raw); }, read: function(hit) { return readAlpheios(hit); } },
		{ id: 'web-annotation', label: 'W3C Web Annotation JSON-LD', detect: function(raw) { return isWebAnnotations(raw); }, read: function(hit, raw) { return readWebAnnotations(raw); } },
		{ id: 'hypothesis', label: 'Hypothes.is annotation JSON', detect: function(raw) { return isHypothesis(raw); }, read: function(hit, raw) { return readHypothesis(raw); } },
		{ id: 'ugarit', label: 'Ugarit aligned translation XML', detect: function(raw, stripped) { return isUgarit(stripped); }, read: function(hit, raw, stripped) { return readUgarit(stripped); } },
		{ id: 'layout', label: 'PAGE / ALTO / hOCR layout XML', detect: function(raw, stripped) { return layoutFormat(stripped); }, read: function(hit, raw, stripped, opts) { return readTEIXML(layoutTEI(stripped, opts)); } }
	];

	function registerImporter(imp) {
		if (imp && imp.id && typeof imp.detect === 'function' && typeof imp.read === 'function') IMPORTERS.push(imp);
		return imp;
	}

	function langMatches(code, name) {
		if (!code || !name) return false;
		var c = code.toLowerCase().split('-')[0], n = name.toLowerCase().trim();
		if (c === n) return true;
		var map = { en: 'english', fr: 'french', de: 'german', la: 'latin', grc: 'greek', el: 'greek', he: 'hebrew', syc: 'syriac', ar: 'arabic', es: 'spanish', it: 'italian' };
		return map[c] === n || n.indexOf(c) === 0;
	}

	/*
		Location-referenced apparatus (Roeder's apparatus-B model): <app from="#a" to="#b">
		in standOff/back, with <anchor xml:id="a"/>…<anchor xml:id="b"/> around the lemma
		text in the body, converted to inline parallel segmentation
		(<lem>span</lem><rdg>…). The lemma's witness is the one declared witness no
		reading cites (the base text the anchors sit in). Anchors that cannot be found
		leave the document untouched for that entry.
	*/
	function locAppToInline(xml) {
		var src = String(xml || ''), apps = [], m, re = /<app\b([^>]*)>([\s\S]*?)<\/app>/g;
		while ((m = re.exec(src))) {
			var from = attr(m[1], 'from'), to = attr(m[1], 'to');
			if (from && to) apps.push({ from: from.replace(/^#/, ''), to: to.replace(/^#/, ''), inner: m[2], whole: m[0] });
		}
		if (!apps.length) return src;
		var witEl = findElement(src, 'listWit') || '', declared = [], wm;
		(witEl || src).replace(/<witness\b[^>]*\bxml:id="([^"]+)"/g, function(mm, id) { declared.push(id); return mm; });
		var out = src;
		apps.forEach(function(a) { out = out.split(a.whole).join(''); });
		apps.forEach(function(a) {
			var citing = {}, rdg, parts = [];
			a.inner.replace(/<rdg\b([^>]*)>([\s\S]*?)<\/rdg>|<rdg\b([^>]*)\/>/g, function(mm, at, body2, at2) {
				var ats = at || at2 || '';
				(attr(ats, 'wit') || '').split(/\s+/).forEach(function(w) { if (w) citing[w.replace(/^#/, '')] = 1; });
				rdg = '<rdg' + ats + (body2 != null ? '>' + body2 + '</rdg>' : '/>');
				parts.push(rdg); return mm;
			});
			if (!parts.length) return;
			var base = declared.filter(function(d) { return !citing[d]; })[0] || '';
			var open = '<anchor\\b[^>]*xml:id="' + a.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*/>';
			var close = '<anchor\\b[^>]*xml:id="' + a.to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*/>';
			var spanRe = new RegExp('(' + open + ')([\\s\\S]*?)(' + close + ')');
			var sm = spanRe.exec(out);
			if (!sm) return;
			var lem = sm[2].trim() ? '<lem' + (base ? ' wit="#' + base + '"' : '') + '>' + sm[2].trim() + '</lem>' : (base ? '<lem wit="#' + base + '"/>' : '');
			var inline = '<app from="#' + a.from + '" to="#' + a.to + '">' + lem + parts.join('') + '</app>';
			out = out.slice(0, sm.index) + inline + out.slice(sm.index + sm[0].length);
		});
		return out;
	}

	function readTEIXML(xml, opts) {
		opts = opts || {};
		if (/<app\b[^>]*\bfrom="/.test(xml)) xml = locAppToInline(xml);
		if (!/<(TEI|teiCorpus|text|body|div|msDesc|schemaSpec|listApp|ab)\b/.test(xml)) throw new Error('This does not look like TEI XML.');
		var out = {};
		var spec = findElement(xml, 'schemaSpec');
		if (spec) out.odd = spec;
		var ms = findElement(xml, 'msDesc');
		if (ms) out.catalogue = ms;
		var fac = findElement(xml, 'facsimile');
		if (fac) out.layout = '<div type="layout"><p>Facsimile imported with the transcription.</p></div>\n' + fac;
		var typed = function(t, sub) { return function(a) { return attr(a, 'type') === t && (sub === undefined || attr(a, 'subtype') === sub); }; };
		var dipl = findElement(xml, 'div', typed('edition', 'diplomatic')),
			norm = findElement(xml, 'div', typed('edition', 'normalized')) || findElement(xml, 'div', typed('edition', 'normalised'));
		var plain = !dipl && !norm && findElement(xml, 'div', typed('edition'));
		var textEl = findElement(xml, 'text');
		var textOpen = textEl ? (textEl.match(/^<[^>]*>/) || [''])[0] : '';
		var textLang = textOpen ? (attr(textOpen, 'xml:lang') || '') : '';
		if (!dipl && !norm && !plain && !spec) {
			// a bare transcription (or bare target-language translation): the body is the text
			var body = findElement(xml, 'body');
			if (body && /<(lb|pb|ab|p|l)\b/.test(body) && !/<div\b[^>]*type=["'](translation|commentary|apparatus)/.test(body)) {
				var bInner = inner(body).trim();
				var singleDiv = findElement(bInner, 'div');
				if (singleDiv && singleDiv === bInner) {
					var sdOpen = (singleDiv.match(/^<[^>]*>/) || [''])[0];
					if (!attr(sdOpen, 'type')) {
						if (!textLang) textLang = attr(sdOpen, 'xml:lang') || '';
						bInner = inner(bInner).trim();
					}
				}
				var isTargetTranslation = textLang && opts.targetLang && langMatches(textLang, opts.targetLang) && (!opts.sourceLang || !langMatches(textLang, opts.sourceLang));
				var langAttr = textLang ? ' xml:lang="' + textLang + '"' : '';
				if (isTargetTranslation) out.translate = '<div type="translation"' + langAttr + '>' + bInner + '</div>';
				else plain = '<div type="edition"' + langAttr + '>' + bInner + '</div>';
			}
		}
		if (plain) {
			var pOpen = (plain.match(/^<[^>]*>/) || [''])[0];
			var pLang = attr(pOpen, 'xml:lang') || textLang;
			var pLangAttr = pLang ? ' xml:lang="' + pLang + '"' : '';
			// line and page breaks mark a diplomatic text
			if (/<(lb|pb|cb)\b/.test(plain)) dipl = plain.replace(/^<div\b[^>]*>/, '<div type="edition" subtype="diplomatic"' + pLangAttr + '>');
			else norm = plain.replace(/^<div\b[^>]*>/, '<div type="edition" subtype="normalized"' + pLangAttr + '>');
		}
		if (dipl) out.transcribe = dipl;
		if (norm) out.normalize = norm;
		var appDiv = findElement(xml, 'div', typed('apparatus')), listApp = findElement(xml, 'listApp'), wit = findElement(xml, 'listWit');
		if (appDiv) out.apparatus = appDiv;
		else if (listApp) out.apparatus = '<div type="apparatus">' + (wit || '') + listApp + '</div>';
		else {
			// location-referenced entries (<app loc="…"> with readings) kept in back/standOff,
			// the Roeder apparatus-A model: they become the Apparatus phase as a listApp
			var backEl = findElement(xml, 'back') || findElement(xml, 'standOff') || '', locApps = [];
			backEl.replace(/<app\b[^>]*\bloc="[^"]*"[^>]*>[\s\S]*?<\/app>/g, function(mm) { locApps.push(mm); return mm; });
			if (locApps.length) out.apparatus = '<div type="apparatus">' + (wit || '') + '<listApp>' + locApps.join('') + '</listApp></div>';
		}
		var tr = translations(xml);
		if (tr.length) out.translate = tr.map(function(t) { return t.xml; }).join('\n');
		var par = findElement(xml, 'div', typed('parallels'));
		if (par) out.parallels = par;
		var standOff = findElement(xml, 'standOff');
		if (standOff && /<linkGrp\b[^>]*type=["']translation-alignment["']/.test(standOff) && !out.parallels)
			out.parallels = standOff;
		var com = findElement(xml, 'div', typed('commentary'));
		if (com) out.commentary = com;
		var root = findElement(xml, 'TEI');
		if (root && /<teiHeader\b/.test(root) && /<text\b/.test(root) && !spec && Object.keys(out).filter(function(k) { return k !== 'catalogue' && k !== 'layout'; }).length >= 2)
			out.assemble = root;
		return out;
	}

	// the parts of a TEI file (or registered bridge format) that can fill phases: { stage: WORK }
	function readTEI(xml, opts) {
		xml = String(xml || '').replace(/^\uFEFF/, '');
		var stripped = xml.replace(/<\?xml[^>]*\?>\s*/, '');
		for (var i = 0; i < IMPORTERS.length; i++) {
			var hit = IMPORTERS[i].detect(xml, stripped);
			if (hit) return IMPORTERS[i].read(hit, xml, stripped, opts);
		}
		return readTEIXML(stripped, opts);
	}

	function importTEI(project, xml, opts) {
		opts = opts || {};
		var it = (project && project.item) || {};
		// word-level markup only when the project's own schema allows <w>: an
		// import should not hand Transcribe elements its checks would reject
		var oddW = project && project.phases && project.phases.odd && project.phases.odd.status === 'approved' && project.phases.odd.approved && project.phases.odd.approved.WORK;
		var words = oddW && oddCheck(oddRules(oddW), '<ab><w>x</w></ab>').elements.length ? 'none' : 'auto';
		var parts = readTEI(xml, { targetLang: it.target_language, sourceLang: it.language, words: words }), file = opts.file || 'imported file';
		var stages = (opts.stages || Object.keys(parts)).filter(function(s) { return parts[s] && IMPORT_STAGES.indexOf(s) >= 0; });
		if (!stages.length) throw new Error('Nothing in this file that THREAD3 can use: no msDesc, edition, apparatus, translation, commentary or schemaSpec.');
		var when = new Date().toISOString(), report = {};
		stages.forEach(function(s) {
			var blocks = { STATUS: 'done', WORK: parts[s], NOTES: 'Imported from ' + file + '.' };
			if (s === 'commentary') {
				var an = anchorQuotes(project, blocks.WORK);
				blocks.WORK = an.work;
				if (an.anchored || an.unanchored) blocks.NOTES += ' ' + an.anchored + ' note(s) anchored to the text by their quote' + (an.unanchored ? '; ' + an.unanchored + ' quote(s) found more than once or not at all, left without a target' : '') + '.';
			}
			var checks = check(project, s, blocks);
			var old = project.phases[s] || {};
			project.phases[s] = { status: 'approved', cycles: old.cycles || [], approved: blocks, imported: { file: file, date: when }, importChecks: checks };
			var bad = checks.filter(function(c) { return c.level === 'error' || c.level === 'warning'; });
			if (bad.length) markNeedsReview(project, s, 'Imported from ' + file + ': ' + bad.length + ' check(s) to look at. ' + bad[0].msg);
			report[s] = checks;
		});
		// text phases before the last one imported, not done and not imported, are covered by the file
		var TEXT = ['layout', 'transcribe', 'reread', 'normalize', 'annotate', 'entities', 'collate', 'constitute', 'apparatus', 'translate', 'parallels', 'commentary'];
		var last = Math.max.apply(null, stages.map(function(s) { return TEXT.indexOf(s); }));
		if (stages.indexOf('assemble') >= 0) last = TEXT.length - 1;
		TEXT.slice(0, last + 1).forEach(function(s) {
			var ph = project.phases[s];
			if (stages.indexOf(s) >= 0 || ph.status === 'approved' || ph.status === 'skipped' || ph.cycles.length) return;
			project.phases[s] = { status: 'skipped', cycles: [], skipReason: 'Covered by the imported file ' + file + '.' };
		});
		if (project.baseline) delete project.baseline;
		advance(project);
		return { stages: stages, checks: report };
	}

	// one approved phase as a standalone TEI document, to work on elsewhere and import back
	function exportTEI(project, stage) { return phaseTEI(project, stage, approvedWork(project, stage)); }

	// a phase's WORK (approved or still being curated) wrapped as a standalone TEI document;
	// the version is part of a saved validation's key, so a change to the wrapping runs the validator again
	var PHASE_TEI_VERSION = ':w4';

	function phaseTEI(project, stage, w) {
		if (!w) return null;
		w = w.trim();
		var decl = '<?xml version="1.0" encoding="UTF-8"?>\n';
		if (stage === 'assemble') return edition(project);
		if (/^<TEI\b/.test(w)) return decl + w;
		var it = project.item || {}, label = (INFO[stage] || {}).label || stage;
		var ms = stage === 'catalogue' ? w : approvedWork(project, 'catalogue');
		var fac = '', standOff = '', senseDecl = null;
		if (stage === 'layout') { fac = findElement(w, 'facsimile') || ''; if (fac) w = w.replace(fac, '').trim(); }
		if (stage === 'annotate' && w === String(approvedWork(project, stage)).trim()) { standOff = E.glossStandOff(project); senseDecl = E.senseTEI(project); }
		if (stage === 'entities') {
			var lists = [];
			w = w.replace(/<(listPerson|listPlace|listOrg|listEvent)\b[\s\S]*?<\/\1>/g, function(m) { lists.push(m); return ''; }).trim();
			if (lists.length) standOff = '<standOff>' + lists.join('\n') + '</standOff>\n';
		}
		// the Schema phase: renditions go in the header (encodingDesc/tagsDecl), and notes on
		// decisions beside the schemaSpec, as <p>: TEI allows neither inside or after it in the body
		var enc = senseDecl ? '<encodingDesc>' + senseDecl.decl + '</encodingDesc>' : '';
		if (stage === 'odd') {
			var tags = w.match(/<tagsDecl\b[\s\S]*?<\/tagsDecl>/g) || [];
			tags.forEach(function(t) { w = w.replace(t, ''); });
			if (tags.length) enc = '<encodingDesc>' + tags.join('') + '</encodingDesc>';
			// unwrap stray <teiHeader>/<encodingDesc> around <schemaSpec> so it is not nested inside <body>
			if (/^<teiHeader\b/.test(w) && /<schemaSpec\b/.test(w)) {
				w = w.replace(/^<teiHeader\b[^>]*>|<\/teiHeader>$/g, '').trim()
					.replace(/^<encodingDesc\b[^>]*>|<\/encodingDesc>$/g, '').trim();
			}
			var said = [];
			w = w.replace(/<schemaSpec\b[\s\S]*?<\/schemaSpec>/, function(spec) {
				var saved = [];
				var masked = spec.replace(/<(elementSpec|classSpec|macroSpec|constraintSpec)\b[\s\S]*?<\/\1>/g, function(m) {
					saved.push(m);
					return '\x00SPEC' + (saved.length - 1) + '\x00';
				});
				masked = masked.replace(/<remarks\b[^>]*>([\s\S]*?)<\/remarks>/g, function(_, inner) {
					said.push(/<p\b/.test(inner) ? inner : '<p>' + inner + '</p>');
					return '';
				});
				masked = masked.replace(/<p\b[^>]*>[\s\S]*?<\/p>/g, function(m) {
					said.push(m);
					return '';
				});
				return masked.replace(/\x00SPEC(\d+)\x00/g, function(_, i) { return saved[+i]; });
			}).trim();
			if (said.length) w = said.join('') + w;
		}
		var body = stage === 'catalogue' ? '<p>The manuscript description is in the header.</p>'
			: stage === 'odd' ? w.replace(/^(?!<div)/, '<div>') + (/^<div/.test(w) ? '' : '</div>')
			: (stage === 'entities' && !w ? '<p>The entity lists are in standOff.</p>' : w);
		return decl + '<TEI xmlns="http://www.tei-c.org/ns/1.0">\n<teiHeader><fileDesc>'
			+ '<titleStmt><title>' + xmlEsc((it.title || it.witness || 'Edition') + ': ' + label) + '</title></titleStmt>'
			+ '<publicationStmt><p>Exported from THREAD3 (phase ' + stage + '), ' + new Date().toISOString().slice(0, 10) + '.</p></publicationStmt>'
			+ '<sourceDesc>' + (ms || '<p>' + xmlEsc([it.witness, it.section].filter(Boolean).join(', ')) + '</p>') + '</sourceDesc>'
			+ '</fileDesc>' + enc + '</teiHeader>\n' + (fac ? fac + '\n' : '') + standOff
			// Publish's front matter goes where TEI puts it: before the body, which here is a placeholder
			+ (stage === 'publish' && /^<front\b/.test(w) ? '<text>' + w + '<body><p>The edition is in Assemble.</p></body></text>' : '<text><body>' + body + '</body></text>') + '\n</TEI>\n';
	}

	function findTags(project, query, mode) {
		var out = [];
		STAGES.forEach(function(s) {
			var ph = project.phases[s];
			if (!ph || s === 'assemble') return;
			var c = (ph.cycles || [])[ph.cycles.length - 1], w = (c && c.curated && c.curated.WORK) || approvedWork(project, s) || '';
			if (!w) return;
			searchTEI(w, query, mode).forEach(function(h) {
				var before = h.index >= 0 ? w.slice(0, h.index) : '', pbs = before.match(/<pb\b[^>]*\bn="([^"]*)"/g) || [];
				out.push({ stage: s, label: (INFO[s] || {}).label || s, page: pbs.length ? /n="([^"]*)"/.exec(pbs[pbs.length - 1])[1] : '', line: h.line, index: h.index, match: h.match });
			});
		});
		return out;
	}

	function searchTEI(xml, query, mode) {
		var src = String(xml || ''), q = String(query || '').trim(), hits = [];
		if (!q) return hits;
		function lineAt(idx) { return src.slice(0, idx).split('\n').length; }
		if (mode === 'xpath') {
			if (typeof DOMParser === 'undefined') return hits;
			var doc = new DOMParser().parseFromString('<t3root>' + src.replace(/^\s*<\?xml[^>]*\?>/, '') + '</t3root>', 'application/xml');
			if (doc.getElementsByTagName('parsererror').length) throw new Error('XML is not well-formed.');
			if (typeof document !== 'undefined' && typeof document.evaluate === 'function') {
				var res = doc.evaluate(q, doc, null, 7, null);   // ORDERED_NODE_SNAPSHOT_TYPE
				var ser = typeof XMLSerializer !== 'undefined' ? new XMLSerializer() : null;
				for (var i = 0; i < res.snapshotLength && hits.length < 100; i++) {
					var n = res.snapshotItem(i);
					var txt = ser && n.nodeType === 1 ? ser.serializeToString(n) : String(n.nodeValue || n.textContent || '');
					var at = txt ? src.indexOf(txt.slice(0, 40)) : -1;
					hits.push({ index: at, line: at >= 0 ? lineAt(at) : 1, match: txt.slice(0, 120) });
				}
				return hits;
			}
			// Node / non-XPath fallback: support simple //tag and //tag[@attr] or //tag[@attr='val']
			var xm = /^\/\/([A-Za-z_][\w:.-]*)(?:\[@([A-Za-z_][\w:.-]*)(?:=['"]([^'"]*)['"])?\])?$/.exec(q);
			if (!xm) throw new Error('XPath requires browser document.evaluate (or simple //tag[@attr] syntax).');
			var reX = new RegExp('<' + xm[1] + '\\b([^>]*)(?:\\/>|>([\\s\\S]*?)<\\/' + xm[1] + '>)', 'g'), mx;
			while ((mx = reX.exec(src)) && hits.length < 100) {
				if (xm[2]) {
					var av = attr(mx[1], xm[2]);
					if (av == null || (xm[3] != null && av !== xm[3])) continue;
				}
				hits.push({ index: mx.index, line: lineAt(mx.index), match: mx[0].slice(0, 120) });
			}
			return hits;
		}
		var re = new RegExp(q, 'giu'), m;
		while ((m = re.exec(src)) && hits.length < 100) {
			hits.push({ index: m.index, line: lineAt(m.index), match: m[0].slice(0, 120) });
			if (!m[0].length) re.lastIndex++;
		}
		return hits;
	}

	E.IMPORT_STAGES = IMPORT_STAGES;
	E.IMPORTERS = IMPORTERS;
	E.registerImporter = registerImporter;
	E.readTEI = readTEI;
	E.locAppToInline = locAppToInline;
	E.importTEI = importTEI;
	E.exportTEI = exportTEI;
	E.phaseTEI = phaseTEI;
	E.PHASE_TEI_VERSION = PHASE_TEI_VERSION;
	E.searchTEI = searchTEI;
	E.findTags = findTags;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
