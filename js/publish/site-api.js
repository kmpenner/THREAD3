/*
	publish/site-api.js - static JSON API stores (factoids, slots), Turtle and EVT config. Part of T3PUB (thread3-publish.js).
	Split from site.js in the Phase A modularization: function blocks moved
	verbatim; cross-part calls go through late().
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), settingsOf = late('settingsOf'), styleSheet = late('styleSheet'),
		oddDocument = late('oddDocument'), html = late('html'), readMsd = late('readMsd');
	var plain = late('plain'), searchIndex = late('searchIndex');
	/*
		The declared witnesses, from <listWit>: [{ id, siglum, desc, source }], in
		declaration order — the first is the critical text (EVT's `versions` convention).

	*/
	function witnessesOf(xml) {
		var s = String(xml || ''), out = [], m, re = /<witness\b([^>]*)>([\s\S]*?)<\/witness>|<witness\b([^>]*)\/>/g;
		while ((m = re.exec(s))) {
			var at = m[1] || m[3] || '', id = (/xml:id="([^"]+)"/.exec(at) || [])[1] || (/\bn="([^"]+)"/.exec(at) || [])[1] || '';
			if (!id) continue;
			var body = m[2] || '', sig = ((/<abbr[^>]*>([\s\S]*?)<\/abbr>/.exec(body) || [])[1] || '').replace(/<[^>]+>/g, '').trim() || id;
			out.push({ id: id, siglum: sig, desc: body.replace(/<abbr[^>]*>[\s\S]*?<\/abbr>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
				source: (/source="([^"]*)"/.exec(at) || [])[1] || '' });
		}
		return out;
	}


	/*
		A static JSON API for other frontends and agents (Bern's Parzival pattern:
		delivery is static, the data is not display-bound). Built from the same
		search index the offline search page uses, so the API and the page can
		never disagree. api/documents.json carries metadata + witnesses; api/units.json
		the per-unit texts (the data-files packaging, in one file); entities and
		factoids below.

	*/
	function factoidStore(xml, opts, idx) {
		var index = (opts && opts.index) || [], out = [], seen = {};
		index.forEach(function(e) {
			var assertions = [{ predicate: 'hasNameForm', value: e.name }];
			(e.forms || []).forEach(function(f) { if (f && f !== e.name) assertions.push({ predicate: 'hasNameForm', value: f }); });
			[].concat(e.authority || []).forEach(function(u) { if (/^https?:/.test(u)) assertions.push({ predicate: 'sameAs', value: u }); });
			(e.pages || []).forEach(function(p) { assertions.push({ predicate: 'occursOn', value: p }); });
			(idx || []).forEach(function(u) {
				(u.names || []).forEach(function(nm) {
					if (nm[1] === e.name && nm[0] === e.type) assertions.push({ predicate: 'occursIn', value: u.id });
				});
			});
			out.push({ '@id': '#' + e.id, type: e.type, label: e.name, assertions: assertions });
		});
		return JSON.stringify({ '@context': { schema: 'https://schema.org/' },
			edition: (opts && settingsOf(opts).title) || 'Edition', review: P.reviewData(xml).parts.names || 'unknown', factoids: out }, null, 2) + '\n';
	}


	function apiFiles(xml, opts, reading, names) {
		opts = opts || {};
		var st = settingsOf(opts), idx = [];
		try { idx = searchIndex(reading || ''); } catch (e) { idx = []; }
		var wits = witnessesOf(xml), index = opts.index || [];
		var schemes = P.readSchemes(reading), review = P.reviewData(xml);
		// the status of what a unit record holds, in the record, so that it goes where the record goes
		var unitReview = function(u) { var o = {}; ['text', 'translation', 'lemmas', 'names'].forEach(function(k) { if (review.parts[k] && (k === 'text' || (k === 'translation' ? u.trans : k === 'lemmas' ? u.lem.length : u.names.length))) o[k] = review.parts[k]; }); return o; };
		var unitObjs = idx.map(function(u) {
			return { id: u.id, n: u.n, page: u.pb, references: P.refsOfRow(schemes, u.id), text: u.text, translation: u.trans, notes: u.notes,
				lemmas: u.lem.map(function(p) { return { form: p[0], lemma: p[1] }; }), senses: (u.sem || []).map(function(x) { return { form: x.form, id: x.id, label: x.label, domains: x.domains }; }), names: u.names.map(function(p) { return p[2] ? { type: p[0], name: p[1], ref: p[2] } : { type: p[0], name: p[1] }; }), review: unitReview(u) };
		});
		var files = [
			{ name: 'api/documents.json', data: JSON.stringify({ title: st.title || 'Edition', format: 'THREAD3 static API 1.0',
				generatedBy: 'THREAD3', review: review, criticalWitness: wits.length ? wits[0].id : null, witnesses: wits,
				counts: { units: idx.length, witnesses: wits.length, entities: index.length, perUnitFiles: idx.length <= 2000 } }, null, 2) + '\n' },
			{ name: 'api/units.json', data: JSON.stringify(unitObjs, null, 2) + '\n' },
			{ name: 'api/references.json', data: JSON.stringify(schemes.map(function(s) { return { id: s.id, name: s.name, levels: s.levels, references: s.units.map(function(r) { return { ref: r[0], label: r[1], units: r[2] }; }) }; }), null, 2) + '\n' },
			{ name: 'api/entities.json', data: JSON.stringify(index, null, 2) + '\n' },
			{ name: 'api/factoids.json', data: factoidStore(xml, opts, idx) }
		];
		// Ginza-style per-page data files: one JSON per unit for frontends that load lazily
		if (idx.length <= 2000) unitObjs.forEach(function(u) {
			files.push({ name: 'api/units/' + encodeURIComponent(u.id).replace(/%/g, '_') + '.json', data: JSON.stringify(u, null, 2) + '\n' });
		});
		files.push({ name: 'api/manifest.json', data: JSON.stringify({ '@type': 'Dataset', name: st.title || 'Edition',
			conformsTo: 'THREAD3 static API 1.0', review: review.status, distribution: files.concat(names || []).map(function(f) { return f.name; }) }, null, 2) + '\n' });
		return files;
	}


	/*
		An RDF dump (Spadini's RDF-OpenStemmata shape, deliberately plain): the work,
		its witnesses, its named entities and its units as Turtle, so another tool
		can query the edition without scraping HTML. Literals are escaped; ids are
		local fragments under #.

	*/
	function turtle(xml, opts) {
		opts = opts || {};
		var st = settingsOf(opts), title = st.title || 'Edition';
		var lit = function(s) { return '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"'; };
		var lines = ['@prefix schema: <https://schema.org/> .', '@prefix dcterms: <http://purl.org/dc/terms/> .', '@prefix : <#> .', '',
			':work a schema:CreativeWork ; schema:name ' + lit(title) + ' ; schema:creativeWorkStatus ' + lit(P.reviewOf(xml).status) + ' .'];
		if (P.reviewNote(xml)) lines.push(':work schema:abstract ' + lit(P.reviewNote(xml)) + ' .');
		witnessesOf(xml).forEach(function(w, i) {
			lines.push(':witness/' + encodeURIComponent(w.id) + ' a schema:Manuscript ; schema:identifier ' + lit(w.siglum) +
				' ; schema:name ' + lit(w.desc || w.siglum) + (i === 0 ? ' ; dcterms:title "critical text"' : '') + ' .');
		});
		(opts.index || []).forEach(function(e) {
			var ty = e.type === 'person' ? 'schema:Person' : e.type === 'place' ? 'schema:Place' : e.type === 'org' ? 'schema:Organization' : 'schema:Thing';
			var s = ':' + encodeURIComponent(e.id) + ' a ' + ty + ' ; schema:name ' + lit(e.name);
			[].concat(e.authority || []).forEach(function(u) { if (/^https?:/.test(u)) s += ' ; schema:sameAs <' + u + '>'; });
			(e.pages || []).forEach(function(p) { s += ' ; dcterms:isPartOf ' + lit(p); });
			lines.push(s + ' .');
		});
		var idx = [];
		try { idx = searchIndex(opts.reading || ''); } catch (e) { idx = []; }
		idx.forEach(function(u) {
			lines.push('<#unit/' + encodeURIComponent(u.id) + '> a schema:Text ; dcterms:isPartOf :work ; schema:name ' + lit(u.n) +
				' ; schema:text ' + lit(u.text) + ' .');
		});
		return lines.join('\n') + '\n';
	}


	/*
		An EVT pack (Martignano's client-only model), shaped on EVT 3's own
		assets/config/config.yaml and editorial_conventions_config.yaml
		(checked against evt-project/evt-viewer-angular): the edition text
		source, the edition levels this TEI can show, the named-entity lists
		for the tags it actually uses, and conventions for the phenomena
		present. Copy evt/config.yaml and the conventions file over EVT 3's
		assets/config/ (see evt/README.txt in the ZIP).

	*/
	function evtConfig(xml, opts) {
		opts = opts || {};
		var st = settingsOf(opts), s = String(xml || '');
		var q = function(v) { return JSON.stringify(String(v == null ? '' : v)); };
		var has = function(t) { return new RegExp('<' + t + '\\b').test(s); };
		var hasApp = has('app'), hasChoice = has('choice');
		var lvl = function(id, enable) {
			return '    - id: ' + id + '\n      label: ' + id + '\n      enable: ' + enable + '\n      hidden: ' + !enable;
		};
		var entList = function(key, tag, selector, type) {
			return ['    ' + key + ':', '      enable: ' + has(tag), '      label: ' + q(key),
				'      listSelector: ' + selector, '      namedEntityType: ' + type].join('\n');
		};
		var selItem = function(tag, label, color) {
			return '        - value: ' + tag + '\n          label: ' + label + '\n          color: ' + q(color) + '\n          enable: true';
		};
		var selItems = [];
		if (has('persName')) selItems.push(selItem('persName', 'persons', '#ffcdd2'));
		if (has('placeName') || has('geogName')) selItems.push(selItem('placeName,geogName', 'places', '#A5D6A7'));
		if (has('orgName')) selItems.push(selItem('orgName', 'organizations', '#FFB74D'));
		var selectors = ['persName', 'placeName', 'orgName', 'geogName'].filter(has);
		var config = [
			'# Generated by THREAD3 for EVT 3 (evt-project/evt-viewer-angular).',
			'# Copy this file and editorial_conventions_config.yaml into EVT 3 assets/config/,',
			'# and point editionTextSourcesConfig at this edition XML (assets/data/ in an EVT build).',
			'editionTextSourcesConfig:',
			'  - type: main',
			'    url: assets/data/edition.xml',
			'    enable: true',
			'    imagesSources:',
			'      - kind: EditionXml',
			'        enable: true',
			'        imagesFolderUrls:',
			'          single: assets/data/images/single/',
			'          double: assets/data/images/double/',
			'    editorialConventionsUrl: assets/config/editorial_conventions_config.yaml',
			'edition:',
			'  editionTitle: ' + q(st.title || 'Edition'),
			'  defaultEditionLevel: ' + (hasApp ? 'critical' : 'diplomatic'),
			'  availableEditionLevels:',
			lvl('diplomatic', true),
			lvl('interpretative', hasChoice),
			lvl('critical', hasApp),
			lvl('changesView', false),
			'  mainMenuConfig:',
			'    downloadableXMLSource: true',
			'    showEntitiesLists: ' + (has('persName') || has('placeName') || has('orgName')),
			'  namedEntitiesLists:',
			entList('persons', 'persName', 'listPerson', 'person'),
			entList('places', 'placeName', 'listPlace', 'place'),
			entList('organizations', 'orgName', 'listOrg', 'org'),
			'  entitiesOccurrenceSelectors:',
			selectors.map(function(t) { return '    - ' + t; }).join('\n') || '    []',
			'  entitiesSelectItems:',
			'    - label: Named Entities',
			'      enable: true',
			'      items:',
			selItems.join('\n') || '        []',
			'  notSignificantVariants:',
			'    - "type=orthographic"',
			'  proseVersesToggler: true',
			'  defaultTextFlow: verses',
			has('listBibl') || has('bibl') ? ['  externalBibliography:', '    biblAttributeToMatch: xml:id', '    elementAttributesToMatch:', '      - target', '      - source'].join('\n') : null,
			'ui:',
			'  defaultViewMode: documentalMixed',
			'  availableViewModes:',
			'    - id: documentalMixed',
			'      label: Documental',
			'      enable: true',
			'  defaultLocalization: en',
			'  theme: cmodernc',
			''
		].filter(function(x) { return x != null; }).join('\n');
		// conventions in EVT 3's own shape: name -> markup {element, attributes} + layouts per level
		var conv = function(name, element, layouts) {
			var body = Object.keys(layouts).map(function(level) {
				var lay = layouts[level], parts = [level + ':'];
				if (lay.pre != null) parts.push('        pre: ' + q(lay.pre));
				if (lay.post != null) parts.push('        post: ' + q(lay.post));
				var styles = Object.keys(lay.style || {}).map(function(k) { return '          ' + k + ': ' + q(lay.style[k]); });
				if (styles.length) parts.push('        style:\n' + styles.join('\n'));
				return '    ' + parts.join('\n');
			}).join('\n');
			return name + ':\n  markup:\n    element: ' + element + '\n    attributes: []\n  layouts:\n' + body;
		};
		var blocks = [], both = { diplomatic: {}, critical: {} };
		if (has('add')) blocks.push(conv('addition', 'add', { diplomatic: { style: { 'background-color': '#bdecb6' } }, critical: { style: { 'background-color': '#bdecb6' } } }));
		if (has('del')) blocks.push(conv('deletion', 'del', { diplomatic: { style: { 'background-color': '#fdd3d1', 'text-decoration': 'line-through' } }, critical: { style: { 'background-color': '#fdd3d1', 'text-decoration': 'line-through' } }, interpretative: { pre: '[[', post: ']]' } }));
		if (has('supplied')) blocks.push(conv('supplied', 'supplied', { diplomatic: { pre: '[', post: ']' }, critical: { pre: '[', post: ']' }, interpretative: { style: { 'font-style': 'italic' } } }));
		if (has('unclear')) blocks.push(conv('unclear', 'unclear', { diplomatic: { style: { 'text-decoration': 'underline dotted' } }, critical: { style: { 'text-decoration': 'underline dotted' } } }));
		if (has('gap')) blocks.push(conv('gap', 'gap', { diplomatic: { pre: '[…]', style: { color: '#555555' } }, critical: { pre: '[…]', style: { color: '#555555' } } }));
		if (has('surplus')) blocks.push(conv('surplus', 'surplus', { diplomatic: { pre: '{', post: '}', style: { 'background-color': '#f6b26a' } } }));
		if (has('mod')) blocks.push(conv('mod', 'mod', { diplomatic: { style: { 'background-color': '#bdecb6' } }, critical: { style: { 'background-color': '#bdecb6' } } }));
		var conventions = '# Generated by THREAD3: conventions for the editorial phenomena present in edition.xml,\n# in EVT 3 editorial_conventions_config.yaml shape (markup + per-level layouts).\n\n'
			+ (blocks.length ? blocks.join('\n\n') : '# No addition/deletion/supplied/unclear/gap/surplus/mod phenomena in the text.') + '\n';
		return { config: config, conventions: conventions };
	}


	/*
		Version data (Humboldt's slot model): each variation unit as a segment with
		its lemma (and the witnesses reading it) and its variants by witness.

	*/
	function slotStore(xml, opts) {
		opts = opts || {};
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		if (!DP || !/<app\b/.test(String(xml || ''))) return null;
		var all = P.all;
		var root = new DP().parseFromString(xml, 'application/xml').documentElement, segs = [], order = [];
		all(root, 'app').forEach(function(a, i) {
			var e = P.appEntry(a), lem = e.r.filter(function(r) { return r.lem; })[0];
			// who proposed a reading and what is said of it, only where there is something to say
			var more = function(o, r) { if (r.s.length) o.source = r.s.map(function(s) { return s.text; }); if (r.notes.length) o.notes = r.notes.map(function(x) { return x.text; }); return o; };
			var seg = { n: e.n || String(i + 1) + ':', lemma: lem ? more({ text: lem.h, wit: lem.w }, lem) : { text: '', wit: [] }, variants: [] };
			if (e.notes.length) seg.notes = e.notes.map(function(x) { return x.text; });
			e.r.filter(function(r) { return !r.lem; }).forEach(function(r) {
				seg.variants.push(more({ text: r.h, wit: r.w, type: r.t }, r));
				r.w.forEach(function(x) { if (order.indexOf(x) < 0) order.push(x); });
			});
			seg.lemma.wit.forEach(function(x) { if (order.indexOf(x) < 0) order.push(x); });
			if (seg.variants.length) segs.push(seg);
		});
		if (!segs.length) return null;
		return JSON.stringify({ witnesses: order, review: P.reviewData(xml).parts.variants || 'unknown', segments: segs }, null, 2) + '\n';
	}

	P.witnessesOf = witnessesOf;
	P.apiFiles = apiFiles;
	P.factoidStore = factoidStore;
	P.turtle = turtle;
	P.evtConfig = evtConfig;
	P.slotStore = slotStore;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
