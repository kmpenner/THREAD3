/*
	publish/site-cts.js - citation/RoCrate, CTS URNs, DTS files, USFM and STAM stores. Part of T3PUB (thread3-publish.js).
	Split from site.js in the Phase A modularization: function blocks moved
	verbatim; cross-part calls go through late().
*/
(function(P) {
	var P0 = P; // roCrate has a P of its own, the project
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), settingsOf = late('settingsOf'), styleSheet = late('styleSheet'),
		oddDocument = late('oddDocument'), html = late('html'), readMsd = late('readMsd');
	var unesc = late('unesc'), plain = late('plain'), searchIndex = late('searchIndex');
	/*
		Citation (the Ed and Wax lesson): CITATION.cff, which GitHub, Zenodo
		and Zotero read, so the edition is cited as its editor wants. The
		"how to cite" block itself is part of the reading page (html.js).

	*/
	function spdx(license) {
		var l = String(license || '');
		if (/^(MIT|Apache-2\.0|CC0-1\.0|CC-BY(-NC)?(-ND|-SA)?-[1-4]\.0)$/.test(l)) return l;
		if (/\bCC0\b|public domain dedication/i.test(l)) return 'CC0-1.0';
		var v = /\b([1-4])\.0\b/.exec(l);
		if (!v) return '';
		var short = /\bCC[\s-]+(BY(?:[\s-]+(?:NC|SA|ND))*)\b/i.exec(l);
		if (short) return 'CC-' + short[1].toUpperCase().split(/[\s-]+/).join('-') + '-' + v[1] + '.0';
		if (/creative commons/i.test(l) && /attribution/i.test(l)) return 'CC-BY' + (/non-?commercial/i.test(l) ? '-NC' : '') + (/no-?deriv/i.test(l) ? '-ND' : '') + (/share-?alike/i.test(l) ? '-SA' : '') + '-' + v[1] + '.0';
		return '';
	}


	// "Ken M. Penner", "Penner, Ken M.", "A and B", "A; B" into CFF person objects
	function people(editor) {
		return String(editor || '').split(/\s*;\s*|\s+(?:and|&)\s+/).map(function(s) { return s.trim(); }).filter(Boolean).map(function(name) {
			var c = /^([^,]+),\s*(.+)$/.exec(name);
			if (c) return { family: c[1].trim(), given: c[2].trim() };
			var t = name.split(/\s+/);
			if (t.length === 1) return { family: t[0] };
			var family = t.pop(), particle = [];
			while (t.length > 1 && /^[a-z]/.test(t[t.length - 1])) particle.unshift(t.pop());
			return { family: family, given: t.join(' '), particle: particle.join(' ') };
		});
	}


	function citationCff(xml, opts) {
		var st = settingsOf(opts), authors = people(st.editor);
		if (!authors.length) return null;
		var q = function(t) { return '"' + String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim() + '"'; };
		var title = st.title || unesc(((/<titleStmt>[\s\S]*?<title\b[^>]*>([\s\S]*?)<\/title>/.exec(xml || '') || [])[1] || 'Edition').replace(/<[^>]+>/g, ''));
		var date = /^\d{4}-\d{2}-\d{2}$/.test(st.date || '') ? st.date : (/^\d{4}-\d{2}-\d{2}$/.test((opts && opts.date) || '') ? opts.date : ''), lic = spdx(st.license);
		return 'cff-version: 1.2.0\nmessage: "If you use this edition, please cite it as below."\ntype: dataset\n'
			+ 'title: ' + q(title + (st.subtitle ? ': ' + st.subtitle : '')) + '\nauthors:\n'
			+ authors.map(function(a) { return '  - family-names: ' + q(a.family) + (a.given ? '\n    given-names: ' + q(a.given) : '') + (a.particle ? '\n    name-particle: ' + q(a.particle) : ''); }).join('\n') + '\n'
			+ (date ? 'date-released: ' + date + '\n' : '')
			+ (lic ? 'license: ' + lic + '\n' : '')
			+ (/^https?:\/\//.test(st.url || '') ? 'url: ' + q(st.url) + '\n' : '')
			+ (P.reviewNote(xml) ? 'abstract: ' + q(P.reviewNote(xml)) + '\n' : '')
			+ 'keywords:\n  - "digital scholarly edition"\n  - "TEI"\n';
	}

	/*
		RO-Crate 1.1 (the lesson of FAIR packaging in the DSE catalogues and of
		LEAF-Writer/CWRC's repository deposits): one JSON-LD file that says
		what the folder is, who made it, under what licence, and what each
		file is, so a repository can ingest the edition without guessing. The
		phase-by-phase provenance THREAD3 records goes in as CreateAction
		entries when the project is given.
	*/
	var MIME = { html: 'text/html', xml: 'application/tei+xml', json: 'application/json', js: 'text/javascript', cff: 'application/x-yaml', txt: 'text/plain', tsv: 'text/tab-separated-values' };


	function roCrate(files, xml, opts) {
		opts = opts || {};
		var st = settingsOf(opts), lic = spdx(st.license);
		var title = st.title || unesc(((/<titleStmt>[\s\S]*?<title\b[^>]*>([\s\S]*?)<\/title>/.exec(xml || '') || [])[1] || 'Edition').replace(/<[^>]+>/g, ''));
		var authors = people(st.editor).map(function(a, i) { return { '@id': '#editor-' + (i + 1), '@type': 'Person', name: [a.given, a.particle, a.family].filter(Boolean).join(' ') }; });
		var parts = files.filter(function(f) { return f.name !== 'ro-crate-metadata.json'; }).map(function(f) {
			return { '@id': f.name, '@type': 'File', encodingFormat: MIME[f.name.split('.').pop()] || 'application/octet-stream',
				contentSize: String(typeof f.data === 'string' ? unescape(encodeURIComponent(f.data)).length : (f.data && f.data.length) || 0) };
		});
		parts.push({ '@id': 'README.txt', '@type': 'File', encodingFormat: 'text/plain' });
		var actions = [];
		var P = opts.project;
		if (P && P.phases) Object.keys(P.phases).forEach(function(k) {
			var ph = P.phases[k];
			if (!ph || ph.status !== 'approved') return;
			actions.push({ '@id': '#phase-' + k, '@type': 'CreateAction', name: 'THREAD3 phase: ' + k,
				endTime: ph.approvedAt ? String(ph.approvedAt).split('#')[0] : undefined, result: { '@id': 'edition.xml' }, instrument: { '@id': '#thread3' } });
		});
		var root = { '@id': './', '@type': 'Dataset', name: title, description: 'A digital scholarly edition encoded in TEI, made with THREAD3.' + (P0.reviewNote(xml) ? ' ' + P0.reviewNote(xml) : ''), creativeWorkStatus: P0.reviewOf(xml).status,
			datePublished: /^\d{4}-\d{2}-\d{2}$/.test(st.date || '') ? st.date : undefined,
			license: lic ? { '@id': 'https://spdx.org/licenses/' + lic } : (st.license || undefined),
			author: authors.map(function(a) { return { '@id': a['@id'] }; }),
			mainEntity: { '@id': 'edition.xml' }, url: /^https?:\/\//.test(st.url || '') ? st.url : undefined,
			hasPart: parts.map(function(p) { return { '@id': p['@id'] }; }) };
		var graph = [{ '@id': 'ro-crate-metadata.json', '@type': 'CreativeWork', conformsTo: { '@id': 'https://w3id.org/ro/crate/1.1' }, about: { '@id': './' } }, root]
			.concat(parts, authors, actions.length ? [{ '@id': '#thread3', '@type': 'SoftwareApplication', name: 'THREAD3' }] : [], actions);
		return JSON.stringify({ '@context': 'https://w3id.org/ro/crate/1.1/context', '@graph': graph }, null, 1);
	}


	/*
		CTS URNs (the Brucheion / CITE lesson): each cited unit gets a
		urn:cts:namespace:textgroup.work.version:passage identifier, so the
		edition's passages can be cited the way CTS and DTS tools expect.
		The base comes from the edition's settings (ctsUrn) or is made from
		the title and witness; the passage is the unit's @n.
		Returns a TSV of urn, unit id and n, or null if no unit has an n.

	*/
	function ctsSlug(t) { return String(t || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'x'; }


	function ctsBase(opts) {
		var st = settingsOf(opts || {});
		if (/^urn:cts:[^:]+:[^:]+$/.test(st.ctsUrn || '')) return st.ctsUrn;
		return 'urn:cts:thread3:' + ctsSlug(st.title || (opts || {}).title || 'edition') + '.' + ctsSlug((opts || {}).witness || st.witness || 'text') + '.thread3';
	}


	function ctsUrns(reading, opts) {
		var base = ctsBase(opts), rows = searchIndex(reading).filter(function(e) { return e.n; });
		if (!rows.length) return null;
		var seen = {};
		return 'urn\tid\tn\n' + rows.map(function(e) {
			var p = String(e.n).trim().replace(/[\s:,]+/g, '.').replace(/[^\w.\-]/g, '');
			var u = base + ':' + p + (seen[p] ? '@' + (++seen[p]) : (seen[p] = 1, ''));
			return u + '\t' + e.id + '\t' + e.n;
		}).join('\n') + '\n';
	}

	/*
		A static DTS 1.0 snapshot of the edition: one Resource (its @id the CTS
		base URN) with a citation tree for each reference system. DTS is made
		for a live API. These files are what a static host can give: entry.json
		links the rest by URI template, collection.json is the Collection,
		navigation.json the whole default tree, navigation.<system>.json each
		further one (the template's {.tree}), and document.xml the whole TEI
		(opts.documentXml, else the reading itself). A request for one passage
		needs a server. Null when the edition cites no units.
	*/
	function dtsFiles(reading, opts) {
		var base = ctsBase(opts), st = settingsOf(opts || {}), title = st.title || 'Edition', schemes = P.readSchemes(reading);
		if (!schemes.length) return null;
		var links = { collection: 'collection.json', navigation: 'navigation{.tree}.json', document: 'document.xml' };
		var made = schemes.map(function(s, i) { return P.citationTree(s, !i); }), ctx = 'https://dtsapi.org/context/v1.0.json';
		var resource = Object.assign({ '@id': base, '@type': 'Resource', title: title, totalParents: 1, totalChildren: 0 }, links, { mediaTypes: ['application/tei+xml'], citationTrees: made.map(function(m) { return m.tree; }) });
		if (st.language) resource.dublinCore = { language: st.language };
		var j = function(o) { return JSON.stringify(o, null, 2) + '\n'; };
		return [
			{ name: 'dts/entry.json', data: j(Object.assign({ '@context': ctx, dtsVersion: '1.0', '@id': 'entry.json', '@type': 'EntryPoint' }, links)) },
			{ name: 'dts/collection.json', data: j({ '@context': ctx, dtsVersion: '1.0', '@id': base + ':collection', '@type': 'Collection', title: title, totalParents: 0, totalChildren: 1, collection: links.collection, member: [resource] }) }
		].concat(made.map(function(m, i) {
			var file = 'navigation' + (i ? '.' + schemes[i].id : '') + '.json', nav = { '@context': ctx, dtsVersion: '1.0', '@id': file, '@type': 'Navigation', resource: resource, member: m.members };
			return { name: 'dts/' + file, data: j(nav) };
		}), [{ name: 'dts/document.xml', data: (opts && opts.documentXml) || reading }]);
	}
	/*
		Verse per line, keyed by USFM reference (the vref convention of the
		eBible/BibleNLP corpora and Cuenod's vref_utils): "ISA 1:16<TAB>text",
		and the translation the same way. Units are read as OSIS-style
		references (Isa.1.16b, Isa 1:16, ISA_1.16); parts of one verse (16a,
		16b) are joined. Units that are not Bible verses are left out; with
		none, null.
	*/
	var USFM = {};
	('GEN Gen Gn,EXO Exod Ex,LEV Lev Lv,NUM Num Nm,DEU Deut Dt,JOS Josh Jos,JDG Judg Jdg,RUT Ruth Ru,1SA 1Sam 1Sm,2SA 2Sam 2Sm,1KI 1Kgs 1Kg,2KI 2Kgs 2Kg,1CH 1Chr 1Ch,2CH 2Chr 2Ch,EZR Ezra,NEH Neh,EST Esth Est,JOB Job Jb,PSA Ps Pss,PRO Prov Prv,ECC Eccl Qoh,SNG Song Cant,ISA Isa Is,JER Jer,LAM Lam,EZK Ezek Ez,DAN Dan Dn,HOS Hos,JOL Joel Jl,AMO Amos Am,OBA Obad Ob,JON Jonah Jon,MIC Mic,NAM Nah,HAB Hab,ZEP Zeph,HAG Hag,ZEC Zech,MAL Mal,'
		+ 'TOB Tob,JDT Jdt,ESG AddEsth,WIS Wis,SIR Sir,BAR Bar,LJE EpJer,S3Y PrAzar,SUS Sus,BEL Bel,1MA 1Macc,2MA 2Macc,3MA 3Macc,4MA 4Macc,1ES 1Esd,2ES 2Esd,MAN PrMan,PS2 Ps151,ODA Odes,PSS PssSol,'
		+ 'MAT Matt Mt,MRK Mark Mk,LUK Luke Lk,JHN John Jn,ACT Acts,ROM Rom,1CO 1Cor,2CO 2Cor,GAL Gal,EPH Eph,PHP Phil,COL Col,1TH 1Thess,2TH 2Thess,1TI 1Tim,2TI 2Tim,TIT Titus,PHM Phlm,HEB Heb,JAS Jas,1PE 1Pet,2PE 2Pet,1JN 1John,2JN 2John,3JN 3John,JUD Jude,REV Rev')
		.split(',').forEach(function(g) { var a = g.split(' '); a.forEach(function(x) { USFM[x.toLowerCase()] = a[0]; }); });
	// English names, for a book named in the edition's titles rather than in its unit numbers
	var NAMES = { genesis: 'GEN', exodus: 'EXO', leviticus: 'LEV', numbers: 'NUM', deuteronomy: 'DEU', joshua: 'JOS', judges: 'JDG', ruth: 'RUT', samuel: '1SA', kings: '1KI', chronicles: '1CH', ezra: 'EZR', nehemiah: 'NEH', esther: 'EST', job: 'JOB', psalms: 'PSA', psalm: 'PSA', proverbs: 'PRO', ecclesiastes: 'ECC', qoheleth: 'ECC', 'song of songs': 'SNG', isaiah: 'ISA', jeremiah: 'JER', lamentations: 'LAM', ezekiel: 'EZK', daniel: 'DAN', hosea: 'HOS', joel: 'JOL', amos: 'AMO', obadiah: 'OBA', jonah: 'JON', micah: 'MIC', nahum: 'NAM', habakkuk: 'HAB', zephaniah: 'ZEP', haggai: 'HAG', zechariah: 'ZEC', malachi: 'MAL', tobit: 'TOB', judith: 'JDT', wisdom: 'WIS', sirach: 'SIR', 'ben sira': 'SIR', baruch: 'BAR', matthew: 'MAT', mark: 'MRK', luke: 'LUK', john: 'JHN', acts: 'ACT', romans: 'ROM', galatians: 'GAL', ephesians: 'EPH', philippians: 'PHP', colossians: 'COL', hebrews: 'HEB', james: 'JAS', jude: 'JUD', revelation: 'REV' };


	function usfmBook(b) {
		b = String(b || '').trim();
		if (!b) return null;
		var k = b.replace(/\s/g, '').toLowerCase();
		if (USFM[k]) return USFM[k];
		if (/^[1-4A-Z][A-Z0-9]{2}$/.test(b)) return b;
		// common words (numbers, acts, mark, job ...) name a book only when the title is the name alone or says "book/gospel/letter of"
		var AMBIG = /^(?:numbers|acts|kings|judges|james|john|mark|job|wisdom|ruth|amos|daniel|jonah)$/i;
		var re = /\b(song of songs|ben sira|[a-z]+)\b/gi, w;
		while ((w = re.exec(b))) {
			var code = NAMES[w[1].toLowerCase()];
			if (code && (!AMBIG.test(w[1]) || /^\s*\w+\s*$/.test(b) || /\b(?:book|gospel|letter|epistle|prophecy) of\s*$/i.test(b.slice(0, w.index)))) return code;
		}
		return null;
	}


	// the book an edition is of: SETTINGS.book, else the first title in its header that names one
	function editionBook(xml, opts) {
		var st = settingsOf(opts), b = usfmBook(st.book || (opts && opts.book));
		if (b) return b;
		var head = String(xml || '').split(/<\/teiHeader>/)[0], m, re = /<title\b[^>]*>([\s\S]*?)<\/title>/g;
		while ((m = re.exec(head))) if ((b = usfmBook(m[1].replace(/<[^>]*>/g, ' ')))) return b;
		return null;
	}


	function usfmRef(n, book) {
		var s = String(n || '').trim(), m = /^([1-4]?\s?[A-Za-z]+)[\s._]+(\d+)[.:_](\d+)[a-z]?$/.exec(s), b;
		if (m && (b = USFM[m[1].replace(/\s/g, '').toLowerCase()])) return b + ' ' + +m[2] + ':' + +m[3];
		m = /^(\d+)[.:](\d+)[a-z]?$/.exec(s);
		return m && book ? book + ' ' + +m[1] + ':' + +m[2] : null;
	}


	function vref(reading, field, book) {
		var order = [], text = {};
		searchIndex(reading).forEach(function(e) {
			var r = usfmRef(e.n, book), t = String(e[field || 'text'] || '').replace(/\s+/g, ' ').trim();
			if (!r) return;
			if (!(r in text)) { order.push(r); text[r] = t; } else if (t) text[r] = (text[r] + ' ' + t).trim();
		});
		return order.length ? order.map(function(r) { return r + '\t' + text[r]; }).join('\n') + '\n' : null;
	}

	/*
		USFM (Paratext and the Bible-translation tools; cf. McCollum's
		sblgnt-tei and Cuenod's usfm3): \id, \c, \v per verse, and each
		variation unit as a footnote at the end of its verse,
		"\f + \fr 1:16 \ft lemma] reading Wit; reading Wit\f*". field
		'trans' gives the translation, without footnotes. Units whose verse
		cannot be read (no book, or not ch:v) leave the file null.

	*/
	function usfm(xml, reading, book, opts) {
		opts = opts || {};
		if (!book) return null;
		var field = opts.field || 'text', rows = [], at = {};
		searchIndex(reading).forEach(function(e) {
			var m = /^(?:[1-4]?\s?[A-Za-z]+[\s._]+)?(\d+)[.:_](\d+)[a-z]?$/.exec(String(e.n).trim());
			if (!m) return;
			var key = +m[1] + ':' + +m[2], t = String(e[field] || '').replace(/\s+/g, ' ').trim();
			if (!(key in at)) { at[key] = rows.length; rows.push({ c: +m[1], v: +m[2], text: t, notes: [] }); }
			else if (t) rows[at[key]].text = (rows[at[key]].text + ' ' + t).trim();
		});
		if (!rows.length) return null;
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		if (field === 'text' && DP && /<app\b/.test(String(xml || ''))) {
			var all = P.all;
			var para = function(n) { return unesc(String(P.para(n) || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim(); };
			var root = new DP().parseFromString(xml, 'application/xml').documentElement;
			all(root, 'app').forEach(function(a) {
				var e = P.appEntry(a), n = e.n, m = /(\d+)[.:_](\d+)[a-z]?(?:U\d+)?$/.exec(n);
				var row = m && rows[at[+m[1] + ':' + +m[2]]];
				if (!row) return;
				var lem = e.r.filter(function(r) { return r.lem; })[0], parts = e.r.filter(function(r) { return !r.lem; }).map(function(r) { return (para(r.el) || 'om.') + (r.w.length ? ' ' + r.w.join(' ') : '') + P.appTail(r); });
				if (!parts.length) return;
				row.notes.push('\\f + \\fr ' + row.c + ':' + row.v + ' \\ft ' + (lem ? (para(lem.el) || 'om.') + P.appTail(lem) + '] ' : '') + parts.join('; ').replace(/\\/g, '') + '\\f*');
			});
		}
		var st = settingsOf(opts), out = ['\\id ' + book + ' ' + (st.title || 'THREAD3 edition').replace(/\s+/g, ' '), '\\usfm 3.1', '\\ide UTF-8'].concat(P.reviewData(xml).parts[field === 'trans' ? 'translation' : 'text'] === 'unreviewed' ? ['\\rem Machine draft: no editor has checked this ' + (field === 'trans' ? 'translation' : 'text') + '.'] : [], ['\\h ' + book]), c = null;
		rows.forEach(function(r) {
			if (r.c !== c) { c = r.c; out.push('\\c ' + c, '\\p'); }
			out.push('\\v ' + r.v + ' ' + r.text.replace(/\\/g, '') + (r.notes.length ? ' ' + r.notes.join(' ') : ''));
		});
		return out.join('\n') + '\n';
	}

	/*
		STAM (Stand-off Text Annotation Model; van Gompel, in Roorda's
		annotation organisation): the reading text as one plain-text
		resource, one unit per line, and stand-off annotations on it in the
		data set "thread3": each unit (n, page, translation), each word with
		a lemma (lemma), each name (type). Offsets count Unicode code points,
		as STAM does. The JSON loads with the stam libraries (Python, Rust),
		which also convert to W3C Web Annotation and Text-Fabric.

	*/
	function stamStore(reading, opts) {
		var idx = searchIndex(reading);
		if (!idx.length) return null;
		var st = settingsOf(opts), text = '', anns = [], data = [], keys = {}, dataId = {}, pos = 0;
		function cp(s) { return Array.from(s).length; }
		function datum(key, value) {
			keys[key] = 1;
			var k = key + '\u0000' + value;
			if (!dataId[k]) { dataId[k] = '!D' + data.length; data.push({ '@type': 'AnnotationData', '@id': dataId[k], key: key, value: { '@type': 'String', value: String(value) } }); }
			return { '@type': 'AnnotationData', '@id': dataId[k], set: 'thread3' };
		}
		function ann(id, b, e, d) {
			anns.push({ '@type': 'Annotation', '@id': id, target: { '@type': 'TextSelector', resource: 'edition.txt', offset: { '@type': 'Offset', begin: { '@type': 'BeginAlignedCursor', value: b }, end: { '@type': 'BeginAlignedCursor', value: e } } }, data: d });
		}
		idx.forEach(function(e, i) {
			var t = String(e.text || '').replace(/\s+/g, ' ').trim(), start = pos, len = cp(t);
			var d = [datum('n', e.n || e.id)];
			if (e.pb) d.push(datum('page', e.pb));
			if (e.trans) d.push(datum('translation', String(e.trans).replace(/\s+/g, ' ').trim()));
			ann('unit_' + (i + 1), start, start + len, d);
			// words with a lemma, found in order in the unit's text
			var from = 0;
			(e.lem || []).forEach(function(p, j) {
				var at = t.indexOf(p[0], from);
				if (at < 0) return;
				var b = start + cp(t.slice(0, at));
				ann('w_' + (i + 1) + '_' + (j + 1), b, b + cp(p[0]), [datum('lemma', p[1])]);
				from = at + p[0].length;
			});
			(e.names || []).forEach(function(nm, j) {
				var at = t.indexOf(nm[1]);
				if (at < 0) return;
				var b = start + cp(t.slice(0, at));
				ann('name_' + (i + 1) + '_' + (j + 1), b, b + cp(nm[1]), [datum('type', nm[0])]);
			});
			text += t + '\n'; pos += len + 1;
		});
		return JSON.stringify({
			'@type': 'AnnotationStore', '@id': (st.title || 'edition').replace(/\s+/g, ' '),
			resources: [{ '@type': 'TextResource', '@id': 'edition.txt', text: text }],
			annotationsets: [{ '@type': 'AnnotationDataSet', '@id': 'thread3', keys: Object.keys(keys).map(function(k) { return { '@type': 'DataKey', '@id': k }; }), data: data }],
			annotations: anns
		}, null, 1);
	}

	P.roCrate = roCrate;
	P.citationCff = citationCff;
	P.ctsUrns = ctsUrns;
	P.dtsFiles = dtsFiles;
	P.vref = vref;
	P.usfm = usfm;
	P.stamStore = stamStore;
	P.usfmRef = usfmRef;
	P.usfmBook = usfmBook;
	P.editionBook = editionBook;
	P.ctsBase = ctsBase;
	P.spdx = spdx;
	P.citePeople = people;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
