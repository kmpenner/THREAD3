/*
	tools/catalogue.js - Catalogue: msDesc fields and the shelfmark against the manifests.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var note = late('note'), reuse = late('reuse'), strip = late('strip'), attr = late('attr');

	var MSDESC_REQUIRED = [
		['msIdentifier', /<msIdentifier\b/], // a schema without <settlement> may record the place, or its absence, as a note in msIdentifier
		['settlement', /<settlement\b[^>]*>\s*[^<\s]|<note\b[^>]*\btype="(?:settlement|location|place)"[^>]*>\s*[^<\s]|<msIdentifier\b(?:(?!<\/msIdentifier>)[\s\S])*<note\b[^>]*>(?:(?!<\/note>)[\s\S])*\b(?:[Ss]ettlement|[Pp]rivate collection|[Ll]ocation)\b/], ['repository', /<repository\b[^>]*>\s*[^<\s]/],
		['idno (shelfmark)', /<idno\b[^>]*>\s*[^<\s]/], ['msContents', /<msContents\b/], ['physDesc', /<physDesc\b/], ['history', /<history\b/]
	];
	function shelfKey(t) { return strip(String(t)).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ''); }

	/*
		The catalogue record is checked without a model: the fields a msDesc
		needs, every authority link in a recognised form, and the shelfmark
		against what the holding library's IIIF manifest says it is.
		manifests: [{ id, label, metadata: [{label, value}] }]
	*/
	function checkCatalogue(work, manifests) {
		var missing = MSDESC_REQUIRED.filter(function(f) { return !f[1].test(work); }).map(function(f) { return f[0]; });
		var badRefs = [];
		work.replace(/\b(?:ref|key|sameAs)="([^"]*)"/g, function(m, v) {
			v.split(/\s+/).filter(Boolean).forEach(function(r) {
				if (/^https?:/.test(r) && !X.AUTHORITIES.some(function(a) { return a[0].test(r); })
					&& /viaf|wikidata|geonames|pleiades|getty|loc\.gov/.test(r)) badRefs.push(r);
			});
			return m;
		});
		var idnos = [];
		work.replace(/<msIdentifier\b[\s\S]*?<\/msIdentifier>/, function(id) {
			id.replace(/<idno\b[^>]*>([\s\S]*?)<\/idno>/g, function(m, t) { if (strip(t).trim()) idnos.push(strip(t).trim()); return m; });
			return id;
		});
		var shelf = null;
		if (idnos.length && (manifests || []).length) {
			var hay = manifests.map(function(mf) { return { id: mf.id, text: shelfKey([mf.label].concat((mf.metadata || []).map(function(x) { return x.value; })).join(' ')) }; });
			var found = idnos.some(function(n) { var k = shelfKey(n); return k && hay.some(function(h) { return h.text.indexOf(k) >= 0; }); });
			shelf = { idno: idnos[0], found: found, manifests: manifests.map(function(mf) { return mf.id + ' “' + mf.label + '”'; }) };
		}
		// a KTIV-sourced origDate: the Gregorian year in parentheses is the catalogue's date;
		// @when must agree with it (catalogue_ktiv_date)
		var ktivDate = null, od = /<origDate\b([^>]*)>([^<]*)<\/origDate>/.exec(work);
		if (od && /ktiv/i.test(od[1])) {
			var when = (/when="([^"]*)"/.exec(od[1]) || [])[1] || '', textYear = (/(\d{3,4})/.exec(od[2]) || [])[1] || '';
			if (when || textYear) ktivDate = { when: when, textYear: textYear, mismatch: !!(when && textYear && when !== textYear) };
		}
		return { missing: missing, badRefs: badRefs, shelf: shelf, ktivDate: ktivDate };
	}

	/* ==== parallels: text reuse (12.2) ==================================== */

	/*
		Tabular sources (the Chandra-tables lesson): a CSV/TSV file becomes a TEI
		<table> material, first row the head unless told otherwise. Values are data,
		escaped; no inference about which column is what.
	*/
	function parseCSV(text, delimiter) {
		var s = String(text || '').replace(/^\uFEFF/, '');
		var delim = delimiter || (/	/.test(s.split(/\r?\n/)[0] || '') ? '	' : (s.split(/\r?\n/)[0] || '').indexOf(';') >= 0 && (s.split(/\r?\n/)[0] || '').indexOf(',') < 0 ? ';' : ',');
		var rows = [], row = [], field = '', quoted = false, i = 0;
		function endField() { row.push(field); field = ''; }
		function endRow() { endField(); if (row.length > 1 || (row.length === 1 && row[0] !== '')) rows.push(row); row = []; }
		for (; i < s.length; i++) {
			var ch = s[i];
			if (quoted) {
				if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
				else field += ch;
			} else if (ch === '"') quoted = true;
			else if (ch === delim) endField();
			else if (ch === '\n') endRow();
			else if (ch !== '\r') field += ch;
		}
		if (field !== '' || row.length) endRow();
		return rows;
	}
	function csvToTable(text, opts) {
		opts = opts || {};
		var rows = parseCSV(text, opts.delimiter).map(function(r) { return r.map(function(c) { return String(c).trim(); }); });
		if (!rows.length) return '';
		var escX = late('esc'), head = opts.head !== false && rows.length > 1;
		var cell = function(c, headCell) { return '<cell' + (headCell ? ' role="head"' : '') + '>' + escX(c) + '</cell>'; };
		return '<table>\n' + rows.map(function(r, i) {
			return '<row' + (head && i === 0 ? ' role="head"' : '') + '>' + r.map(function(c) { return cell(c, head && i === 0); }).join('') + '</row>';
		}).join('\n') + '\n</table>';
	}

	/*
		OAI-PMH harvesting (the ddb_harvester shape): parse a ListRecords response into
		plain records. Dublin Core elements (any prefix) become fields; a record with
		no metadata still yields its identifier and sets.
	*/
	function parseOAIPMH(xml) {
		var s = String(xml || ''), out = [];
		var grab = function(block, re) { var m = re.exec(block); return m ? strip(m[1]) : ''; };
		var field = function(block, name) {
			var vals = [], re = new RegExp('<(?:[A-Za-z_][\\w.-]*:)?' + name + '\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.-]*:)?' + name + '>', 'g'), m;
			while ((m = re.exec(block))) vals.push(strip(m[1]));
			return vals;
		};
		s.replace(/<record>([\s\S]*?)<\/record>/g, function(m, block) {
			out.push({
				id: grab(block, /<identifier>([\s\S]*?)<\/identifier>/),
				sets: field(block, 'setSpec'),
				deleted: /<header[^>]*status="deleted"/.test(block),
				title: field(block, 'title'), creator: field(block, 'creator'), date: field(block, 'date'),
				description: field(block, 'description'), rights: field(block, 'rights'), source: field(block, 'source'),
				identifiers: field(block, 'identifier').filter(function(x) { return /^https?:/.test(x); }),
				type: field(block, 'type')
			});
			return m;
		});
		var token = grab(s, /<resumptionToken[^>]*>([\s\S]*?)<\/resumptionToken>/);
		if (token) out.resumptionToken = token;
		return out;
	}

		/*
		External <msDesc> records in: Digital Bodleian,
		Beta maṣāḥǝft, vHMML and similar TEI catalogue records parse to plain
		records — shelfmark, repository, persistent identifiers, title,
		date, language — each keeping its verbatim <msDesc> XML for use as
		a Catalogue material. Namespace prefixes and <part>-nested
		<msDesc> elements are handled by depth-counted scanning. Returns
		[{ xml, id, country, settlement, repository, collection, shelfmark,
		idnos: [{ type, text }], identifiers: [url], msName, title, date:
		{ text, when, notBefore, notAfter }, language }]; [] when the
		document holds no <msDesc>.
	*/
	function readMsDesc(xml) {
		var s = String(xml || ''), out = [], depth = 0, start = -1;
		var tagRe = /<(\/?)((?:[A-Za-z_][\w.\-]*:)?msDesc)\b([^>]*)>/g, m;
		var grab = function(block, name) {
			var r = new RegExp('<(?:[A-Za-z_][\\w.\\-]*:)?' + name + '\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.\\-]*:)?' + name + '>');
			var mm = r.exec(block);
			return mm ? strip(mm[1]).replace(/\s+/g, ' ').trim() : '';
		};
		var grabAttr = function(block, tag, attrName) {
			var r = new RegExp('<(?:[A-Za-z_][\\w.\\-]*:)?' + tag + '\\b[^>]*\\b' + attrName + '="([^"]+)\"');
			var mm = r.exec(block);
			return mm ? mm[1] : '';
		};
		var record = function(block) {
			var idnos = [];
			block.replace(/<(?:[A-Za-z_][\w.\-]*:)?idno\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z_][\w.\-]*:)?idno>/g, function(mm, a, inner) {
				var t = strip(inner).replace(/\s+/g, ' ').trim();
				if (t) idnos.push({ type: attr(a, 'type') || '', text: t });
				return mm;
			});
			var shelf = (idnos.filter(function(x) { return x.type === 'shelfmark'; })[0] || idnos.filter(function(x) { return !/^https?:/.test(x.text); })[0] || idnos[0] || {}).text || '';
			var dateM = /<(?:[A-Za-z_][\w.\-]*:)?origDate\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z_][\w.\-]*:)?origDate>/.exec(block);
			return {
				xml: block.trim(), id: grabAttr(block, 'msDesc', 'xml:id') || grabAttr(block, 'msDesc', 'id'),
				country: grab(block, 'country'), settlement: grab(block, 'settlement'),
				repository: grab(block, 'repository'), collection: grab(block, 'collection'),
				shelfmark: shelf, idnos: idnos,
				identifiers: idnos.map(function(x) { return x.text; }).filter(function(x) { return /^https?:/.test(x); }),
				msName: grab(block, 'msName'),
				title: grab(block, 'title') || grab(block, 'summary'),
				date: dateM ? { text: strip(dateM[2]).replace(/\s+/g, ' ').trim(), when: attr(dateM[1], 'when') || '', notBefore: attr(dateM[1], 'notBefore') || '', notAfter: attr(dateM[1], 'notAfter') || '' } : null,
				language: grabAttr(block, 'textLang', 'mainLang') || grabAttr(block, 'physDesc', 'xml:lang')
			};
		};
		while ((m = tagRe.exec(s))) {
			var selfClose = /\/>$/.test(m[0]);
			if (!m[1]) {
				if (!depth) start = m.index;
				if (selfClose) { if (!depth) out.push(record(s.slice(start, tagRe.lastIndex))); }
				else depth++;
			} else {
				depth = Math.max(0, depth - 1);
				if (!depth && start >= 0) { out.push(record(s.slice(start, tagRe.lastIndex))); start = -1; }
			}
		}
		return out;
	}

X.MSDESC_REQUIRED = MSDESC_REQUIRED; X.shelfKey = shelfKey; X.checkCatalogue = checkCatalogue; X.readMsDesc = readMsDesc;
	X.parseCSV = parseCSV; X.csvToTable = csvToTable; X.parseOAIPMH = parseOAIPMH;

	var checks = late('checks');
	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.catalogue = function(project, work, add, T, blocks) {
		var mfs = (project.materials || []).filter(function(m) { return m.manifest; }).map(function(m) { return { id: m.id, label: m.manifest.label, metadata: m.manifest.metadata }; });
		var ca = checkCatalogue(work, mfs);
		// a field the NOTES explain is accounted for: "say in NOTES why" must clear when the editor does so
		var notes = String((blocks && blocks.NOTES) || '').toLowerCase();
		ca.missing = ca.missing.filter(function(f) { return notes.indexOf(String(f).toLowerCase()) < 0; });
		if (ca.missing.length) add('warn', 'msdesc_fields', 'The manuscript description lacks: ' + ca.missing.join(', ') + '. Give each, or say in NOTES why it cannot be known' + (ca.missing.indexOf('settlement') >= 0 ? ' (where the schema has no <settlement>, write it in NOTES, e.g. “settlement: Cambridge, Mass.”; msIdentifier cannot hold a <note>, which TEI P5 rejects at Assemble)' : '') + '. Naming the field in NOTES clears this check.');
		// the same rule Assemble's validator applies: msIdentifier holds names and identifiers only
		if (/<msIdentifier\b(?:(?!<\/msIdentifier>)[\s\S])*<note\b/.test(work))
			add('error', 'msid_note', 'TEI P5 does not allow <note> inside <msIdentifier>, and Assemble would reject the edition for it. Put what the note says in NOTES (it then clears the missing-field check), or in <msDesc><additional>.', [{ label: '<note>', find: '<note' }]);
		if (ca.badRefs.length) add('warn', 'bad_ref', 'Authority links in no recognised form (VIAF, Wikidata, GeoNames …): ' + ca.badRefs.slice(0, 8).join(', ') + '.',
			ca.badRefs.map(function(r) { return { label: r, find: r }; }));
		if (ca.shelf && !ca.shelf.found) add('warn', 'shelfmark', 'The shelfmark “' + ca.shelf.idno + '” is not in the IIIF manifest of ' + ca.shelf.manifests.join(', ')
			+ '. Is this the right manuscript, or did the model recall another?', [{ label: ca.shelf.idno, find: ca.shelf.idno }]);
		else if (ca.shelf) add('ok', 'shelfmark', 'The shelfmark matches the holding library’s IIIF manifest.');
		if (!ca.missing.length && !ca.badRefs.length) add('ok', 'msdesc', 'Every required msDesc field is present, and every authority link is well-formed.');
	};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
