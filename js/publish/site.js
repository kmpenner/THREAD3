/*
	publish/site.js - ZIP archiver, TEI view, site assembly (siteFiles) and EPUB. Part of T3PUB (thread3-publish.js).
	Split from site.js in the Phase A modularization: function blocks moved
	verbatim; cross-part calls go through late().
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), settingsOf = late('settingsOf'), styleSheet = late('styleSheet'),
		oddDocument = late('oddDocument'), html = late('html'), readMsd = late('readMsd');
	var madePage = late('madePage'), namesPage = late('namesPage'), indexesPage = late('indexesPage'), viewerPage = late('viewerPage'), searchPage = late('searchPage'), citationCff = late('citationCff'), roCrate = late('roCrate'), ctsUrns = late('ctsUrns'), dtsFiles = late('dtsFiles'), editionBook = late('editionBook'), vref = late('vref'), usfm = late('usfm'), stamStore = late('stamStore'), unitsPage = late('unitsPage'), apiFiles = late('apiFiles'), turtle = late('turtle'), evtConfig = late('evtConfig'), slotStore = late('slotStore'), versionsPage = late('versionsPage'), lexiconPage = late('lexiconPage'), insightsPage = late('insightsPage'), reviewQueuePage = late('reviewQueuePage');

	var madePage = late('madePage'), namesPage = late('namesPage'), indexesPage = late('indexesPage'), viewerPage = late('viewerPage'), searchPage = late('searchPage'), citationCff = late('citationCff'), roCrate = late('roCrate'), ctsUrns = late('ctsUrns'), dtsFiles = late('dtsFiles'), editionBook = late('editionBook'), vref = late('vref'), usfm = late('usfm'), stamStore = late('stamStore'), unitsPage = late('unitsPage'), apiFiles = late('apiFiles'), turtle = late('turtle'), evtConfig = late('evtConfig'), slotStore = late('slotStore'), versionsPage = late('versionsPage'), lexiconPage = late('lexiconPage'), insightsPage = late('insightsPage'), reviewQueuePage = late('reviewQueuePage');

	/*
		Files for download as one archive: a ZIP with stored (uncompressed)
		entries, which every unzip tool and Word read.
	*/
	var CRC = (function() {
		var t = [];
		for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
		return t;
	})();
	function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }


	function utf8(s) { return typeof s === 'string' ? new TextEncoder().encode(s) : s; }


	function zip(files) {
		var chunks = [], central = [], off = 0;
		function u16(v) { return [v & 255, (v >>> 8) & 255]; }
		function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
		files.forEach(function(f) {
			var name = utf8(f.name), data = utf8(f.data), crc = crc32(data);
			// version, flags (bit 11: UTF-8 names), stored, time, date (1 Jan 2026)
			var common = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x5C21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
			var local = new Uint8Array([0x50, 0x4B, 0x03, 0x04].concat(common));
			chunks.push(local, name, data);
			central.push(new Uint8Array([0x50, 0x4B, 0x01, 0x02].concat(u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(off))), name);
			off += local.length + name.length + data.length;
		});
		var cdSize = central.reduce(function(a, c) { return a + c.length; }, 0);
		var end = new Uint8Array([0x50, 0x4B, 0x05, 0x06].concat(u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(off), u16(0)));
		var all = chunks.concat(central, [end]), len = all.reduce(function(a, c) { return a + c.length; }, 0);
		var out = new Uint8Array(len), at = 0;
		all.forEach(function(c) { out.set(c, at); at += c.length; });
		return out;
	}


	/*
		A second view of the same edition: the TEI itself, rendered in the
		browser by CETEIcean (Cayless & Viglianti, BSD-2-Clause, vendored in
		js/lib/ceteicean). CETEIcean turns each TEI element into a tei-* custom
		element, so the encoding is what the reader sees, styled by the CSS
		below. The TEI is embedded in the page rather than fetched, so tei.html
		also works opened from disk, where fetch() of edition.xml is blocked.

	*/
	function teiView(xml, opts) {
		var st = settingsOf(opts);
		var inline = String(xml).replace(/<\/script/gi, '<\\/script');
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"/>'
			+ '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
			+ '<title>' + esc((st.title || 'Edition') + ' — TEI') + '</title>'
			+ '<style>\n'
			+ 'body{font:17px/1.6 "Gentium Plus","Noto Serif",serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222}\n'
			+ 'nav{font:14px sans-serif;margin-bottom:1.5rem}\n'
			+ 'tei-teiheader{display:none}\n'
			+ 'tei-div{display:block;margin:1rem 0}\n'
			+ 'tei-head{display:block;font-weight:bold;font-size:1.15em;margin:1.2rem 0 .4rem}\n'
			+ 'tei-ab,tei-p{display:block;margin:.5rem 0}\n'
			+ 'tei-ab[n]::before{content:attr(n);font:11px sans-serif;color:#888;margin-right:.5em}\n'
			+ 'tei-w~tei-w::before,tei-pc~tei-w::before{content:" "}\n'
			+ 'tei-w[part="I"]+tei-w::before{content:""}\n'
			+ 'tei-supplied::before{content:"["}tei-supplied::after{content:"]"}\n'
			+ 'tei-unclear{text-decoration:underline dotted}\n'
			+ 'tei-gap::before{content:"[…]";color:#a00}\n'
			+ 'tei-abbr{text-decoration:overline}\n'
			+ 'tei-lb[break="no"]::before{content:"|";color:#aaa}\n'
			+ 'tei-pb::before{content:"‖" attr(n);font:11px sans-serif;color:#888}\n'
			+ 'tei-app{background:#fff6d8;border-bottom:1px solid #d9b84a}\n'
			+ 'tei-rdg{display:none}\n'
			+ 'tei-app:hover tei-rdg{display:inline;font-size:.85em;color:#555}\n'
			+ 'tei-app:hover tei-rdg::before{content:" ] " attr(wit) " "}\n'
			+ 'tei-note{display:block;font-size:.85em;color:#555;margin:.3rem 0 .3rem 1.5rem}\n'
			+ styleSheet(opts, 'web', 'tei') + '\n'
			+ '</style></head><body>\n'
			+ '<nav><a href="index.html">Reading edition</a> · TEI view · <a href="edition.xml">TEI source</a></nav>\n'
			+ '<main id="tei"></main>\n'
			+ '<script type="application/tei+xml" id="src">' + inline + '</script>\n'
			+ '<script src="CETEI.js"></script>\n'
			+ '<script>new CETEI().makeHTML5(document.getElementById("src").textContent, function(d) { document.getElementById("tei").appendChild(d); });</script>\n'
			+ '</body></html>\n';
	}


	// full licence texts for the vendored libraries a published ZIP redistributes
	// (BSD redistribution requires the conditions and disclaimer in the documentation)
	var BSD2_TEXT = 'Copyright (c) 2016, Hugh Cayless and Raffaele Viglianti.\nAll rights reserved.\n\nRedistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:\n\n1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.\n\n2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.\n\nTHIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.';
	var BSD3_TEXT = 'Copyright (C) 2009 CodePlex Foundation\nCopyright (C) 2010-2013 OpenSeadragon contributors\n\nRedistribution and use in source and binary forms, with or without\nmodification, are permitted provided that the following conditions are met:\n\n- Redistributions of source code must retain the above copyright notice,\n  this list of conditions and the following disclaimer.\n\n- Redistributions in binary form must reproduce the above copyright notice,\n  this list of conditions and the following disclaimer in the documentation\n  and/or other materials provided with the distribution.\n\n- Neither the name of CodePlex Foundation nor the names of its contributors\n  may be used to endorse or promote products derived from this software\n  without specific prior written permission.\n\nTHIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"\nAND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE\nIMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE\nARE DISCLAIMED.  IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE\nLIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR\nCONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF\nSUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS\nINTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN\nCONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)\nARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE\nPOSSIBILITY OF SUCH DAMAGE.';

	function siteFiles(xml, opts) {
		opts = opts || {};
		var reading = html(xml, opts), table = P.nameTable([{ units: P.searchIndex(reading), xml: xml }]), search = searchPage(reading, Object.assign({}, opts, { names: table }));
		var made = madePage(xml, opts), names = namesPage(opts.index, opts, table), indexes = indexesPage(opts.project, opts, names), viewer = viewerPage(xml, opts), cff = citationCff(xml, opts);
		// Phase 1: hexapla-style analytical views
		var project = opts.project;
		var lexicon = project ? P.lexiconPage(project, opts) : null;
		var insights = project ? P.insightsPage(project, opts) : null;
		var reviewQueue = project ? P.reviewQueuePage(project, opts) : null;
		var page = reading.replace('</footer>', (search ? ' <a href="search.html">Search</a>.' : '') + (viewer ? ' <a href="viewer.html">Image, text and translation side by side</a>.' : '') + (names ? ' <a href="names.html">Index of names</a>.' : '') + (indexes ? ' <a href="indexes.html">Indexes of passages and words</a>.' : '') + (lexicon ? ' <a href="lexicon.html">Bilingual lexicon</a>.' : '') + (insights ? ' <a href="insights.html">Alignment insights</a>.' : '') + (reviewQueue ? ' <a href="review-queue.html">Review queue</a>.' : '') + (/<app\b/.test(xml) ? ' <a href="variants.html">Variation units</a>. <a href="versions.html">Versions</a>.' : '') + (made ? ' <a href="made.html">How this edition was made</a>.' : '') + ' <a href="llms.txt">For AI assistants</a>. Sources: <a href="edition.xml">TEI edition</a>' + (opts.ceteicean ? ' (<a href="tei.html">as TEI</a>)' : '') + (opts.odd ? ', <a href="odd.xml">schema (ODD)</a>' : '') + (cff ? ', <a href="CITATION.cff">citation (CFF)</a>' : '') + '.</footer>');
		var st = settingsOf(opts), files = [
			{ name: 'index.html', data: page },
			{ name: 'edition.xml', data: xml }
		];
		if (search) files.push({ name: 'search.html', data: search });
		if (cff) files.push({ name: 'CITATION.cff', data: cff });
		if (lexicon) files.push({ name: 'lexicon.html', data: lexicon });
		if (insights) files.push({ name: 'insights.html', data: insights });
		if (reviewQueue) files.push({ name: 'review-queue.html', data: reviewQueue });
		var variants = unitsPage(xml, opts);
		if (variants) files.push({ name: 'variants.html', data: variants });
		var versions = versionsPage(xml, opts);
		if (versions) files.push({ name: 'versions.html', data: versions });
		var slot = slotStore(xml, opts);
		if (slot) files.push({ name: 'api/versions.json', data: slot });
		var evt = evtConfig(xml, opts);
		files.push({ name: 'evt/config.yaml', data: evt.config });
		files.push({ name: 'evt/editorial_conventions_config.yaml', data: evt.conventions });
		files.push({ name: 'evt/README.txt', data: 'EVT 3 pack generated by THREAD3.\n\nTo view edition.xml in EVT 3 (https://github.com/evt-project/evt-viewer-angular): build or download an EVT 3 release, copy edition.xml into its assets/data/, and copy config.yaml and editorial_conventions_config.yaml from this evt/ folder over assets/config/. The generated config already names the edition title, the edition levels this TEI can show (diplomatic always; critical when it has <app>, interpretative when it has <choice>), the named-entity lists for the tags it uses, and conventions for the editorial phenomena present. Witnesses come from the TEI <listWit> itself.\n' });
		files.push({ name: 'edition.ttl', data: turtle(xml, Object.assign({}, opts, { reading: reading })) });
		var api = apiFiles(xml, opts, reading, files);
		files = files.concat(api);
		var cts = ctsUrns(reading, opts);
		if (cts) files.push({ name: 'cts-urns.tsv', data: cts });
		var refs = P.referencesTSV(P.readSchemes(reading));
		if (refs) files.push({ name: 'references.tsv', data: refs });
		var dts = dtsFiles(reading, Object.assign({}, opts, { documentXml: xml }));
		if (dts) dts.forEach(function(f) { files.push(f); });
		var book = editionBook(xml, opts), vr = vref(reading, 'text', book), vt = vr && vref(reading, 'trans', book);
		if (vr) files.push({ name: 'vref.tsv', data: vr });
		if (vt && /\t\S/.test(vt)) files.push({ name: 'vref-translation.tsv', data: vt });
		var uf = usfm(xml, reading, book, opts), ut = uf && usfm(xml, reading, book, { field: 'trans', settings: opts.settings });
		if (uf) files.push({ name: 'edition.usfm', data: uf });
		var stam = stamStore(reading, opts);
		if (stam) files.push({ name: 'edition.stam.json', data: stam });
		if (ut && /\\v \d+ \S/.test(ut)) files.push({ name: 'translation.usfm', data: ut });
		if (viewer) {
			files.push({ name: 'viewer.html', data: viewer });
			if (opts.openseadragon) files.push({ name: 'openseadragon.min.js', data: opts.openseadragon });
		}
		if (made) files.push({ name: 'made.html', data: made });
		if (names) files.push({ name: 'names.html', data: names });
		if (indexes) files.push({ name: 'indexes.html', data: indexes });
		if (opts.odd) files.push({ name: 'odd.xml', data: oddDocument(opts.odd) });
		if (opts.ceteicean) {
			files.push({ name: 'tei.html', data: teiView(xml, opts) });
			files.push({ name: 'CETEI.js', data: opts.ceteicean });
		}
		// what no editor has checked is named on every page
		var banner = P.reviewBanner(xml), note = P.reviewNote(xml);
		if (banner) files.forEach(function(f) {
			if (/\.html$/.test(f.name) && f.data.indexOf('t3-unreviewed') < 0) f.data = f.data.replace(/<body[^>]*>/i, function(b) { return b + banner; });
		});
		files.push({ name: 'llms.txt', data: P.llmsTxt(xml, Object.assign({}, opts, { reading: reading }), files) });
		files.push({ name: 'credit.json', data: JSON.stringify(creditRecord(xml, opts), null, 2) });
		files.push({ name: 'index.md', data: editionMarkdown(xml, Object.assign({}, opts, { reading: reading })) });
		files.push({ name: 'ro-crate-metadata.json', data: roCrate(files, xml, opts) });
		files.push({ name: 'README.txt', data: (st.title || 'Edition') + '\n\nA static website made by THREAD3. Upload this folder to any web host; index.html is the reading edition, edition.xml its TEI source'
			+ (search ? ', search.html a search of the text, translation, marginal notes and lemmas that needs no server' : '')
			+ (variants ? ', variants.html a browser of the variation units, filtered by witness or reading type' : '') + (versions ? ', versions.html the variation units comparatively and as pure per-version texts, with the slot data in api/versions.json' : '')
			+ ', api/ a static JSON API (documents, units, entities, factoids) for other frontends and agents, edition.ttl an RDF dump of the work, witnesses, entities and units, evt/ a generated EVT 3 configuration pack for viewing edition.xml in EVT'
			+ (cts ? ', cts-urns.tsv a CTS URN for each cited unit' : '') + (refs ? ', references.tsv each unit under every reference system of the edition' : '') + (dts ? ', dts/ a static DTS 1.0 snapshot (entry, collection, navigation and the TEI document) for DTS clients' : '') + (vr ? ', vref.tsv the text verse per line by USFM reference' : '') + (uf ? ', edition.usfm the text in USFM with the apparatus as footnotes (Paratext)' : '') + (stam ? ', edition.stam.json the text with its units, lemmas and names as STAM stand-off annotations' : '')
			+ ', llms.txt what the edition holds, lacks and how to cite it, for a reader\'s AI assistant'
			+ (cff ? ', CITATION.cff how to cite the edition (Citation File Format, read by GitHub, Zenodo and Zotero)' : '')
			+ (viewer ? ', viewer.html the page image, text and translation side by side (MIT licence, (c) 2026 Ken Penner)' + (opts.openseadragon ? ' (openseadragon.min.js: OpenSeadragon, BSD-3-Clause, (c) OpenSeadragon contributors)' : '') : '')
			+ (opts.ceteicean ? ', tei.html the TEI rendered by CETEIcean (CETEI.js, BSD-2-Clause, (c) Hugh Cayless and Raffaele Viglianti)' : '')
			+ (opts.odd ? ', odd.xml the TEI customization it is encoded in' : '') + ', and ro-crate-metadata.json describes the whole folder (RO-Crate 1.1) for a repository such as Zenodo.\n' + (note ? '\n' + note + '\n' : '') + (st.license ? '\n' + st.license + '\n' : '')
			+ (opts.openseadragon ? '\nOpenSeadragon licence (BSD-3-Clause):\n' + BSD3_TEXT + '\n' : '')
			+ (opts.ceteicean ? '\nCETEIcean licence (BSD-2-Clause):\n' + BSD2_TEXT + '\n' : '') });
		return files;
	}


	function site(xml, opts) { return zip(siteFiles(xml, opts)); }


	// EPUB 3 export (uncompressed ZIP with mimetype first, OPF package, nav and XHTML edition)
	function epub(xml, opts) {
		opts = opts || {};
		var st = settingsOf(opts), escX = function(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
		var title = st.title || opts.title || 'Digital Edition', author = st.editor || opts.editor || 'THREAD3', date = (st.date || opts.date || new Date().toISOString().slice(0, 10));
		var page = html(xml, opts);
		var bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(page);
		var styleMatch = /<style[^>]*>([\s\S]*?)<\/style>/i.exec(page);
		var bodyInner = (bodyMatch ? bodyMatch[1] : page).replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<(br|hr|img|input|meta|link)([^>]*?)(?<!\/)>/gi, '<$1$2/>');
		var xhtml = '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en"><head><meta charset="utf-8"/><title>' + escX(title) + '</title>'
			+ (styleMatch ? '<style>' + styleMatch[1] + '</style>' : '') + '</head><body>' + bodyInner + '</body></html>\n';
		var nav = '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="utf-8"/><title>Contents</title></head>'
			+ '<body><nav epub:type="toc"><h1>Contents</h1><ol><li><a href="edition.xhtml">' + escX(title) + '</a></li></ol></nav></body></html>\n';
		var opf = '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">\n'
			+ '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n'
			+ '    <dc:identifier id="uid">urn:uuid:thread3-' + Date.now() + '</dc:identifier>\n'
			+ '    <dc:title>' + escX(title) + '</dc:title>\n'
			+ '    <dc:creator>' + escX(author) + '</dc:creator>\n'
			+ '    <dc:language>en</dc:language>\n'
			+ '    <meta property="dcterms:modified">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</meta>\n'
			+ '  </metadata>\n'
			+ '  <manifest>\n'
			+ '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>\n'
			+ '    <item id="ed" href="edition.xhtml" media-type="application/xhtml+xml"/>\n'
			+ '  </manifest>\n'
			+ '  <spine><itemref idref="ed"/></spine>\n'
			+ '</package>\n';
		var container = '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n'
			+ '  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>\n'
			+ '</container>\n';
		return zip([
			{ name: 'mimetype', data: 'application/epub+zip' },
			{ name: 'META-INF/container.xml', data: container },
			{ name: 'OEBPS/content.opf', data: opf },
			{ name: 'OEBPS/nav.xhtml', data: nav },
			{ name: 'OEBPS/edition.xhtml', data: xhtml }
		]);
	}

	/*
		Interlinea lessons #1-#2: structured credit record and plain Markdown twin
		of a published THREAD3 edition, so assistants and scripts can cite and read
		the edition without HTML scraping.
	*/
	// it says only what the edition says: no licence, editor or review is supplied for one that states none
	var QUALITY = { unreviewed: 'unreviewed-machine-draft', 'partly reviewed': 'partly-reviewed', approved: 'curator-approved', unknown: 'not-recorded' };
	function creditRecord(xml, opts) {
		opts = opts || {};
		var st = settingsOf(opts), rev = P.reviewOf(xml);
		var title = st.title || opts.title || 'Digital Edition';
		var editor = P.editorsOf(String(xml || ''), { editor: st.editor || opts.editor }).join('; ');
		var license = st.license || opts.license || '';
		var licenseUrl = st.licenseUrl || (/^\s*CC BY 4\.0/i.test(license) ? 'https://creativecommons.org/licenses/by/4.0/' : '');
		var source = st.source || opts.source || 'edition.xml';
		var changes = opts.changes || 'Encoded in TEI P5 with THREAD3.';
		return {
			edition: title,
			editor: editor,
			source: source,
			license: license,
			licenseUrl: licenseUrl,
			changes: changes,
			quality: QUALITY[rev.status],
			review: rev.parts,
			text: title + (editor ? ' (' + editor + ')' : '') + '. Source: ' + source + '. ' + changes + ' Licence: ' + (license || 'none stated') + '.' + (rev.head ? ' ' + rev.head + ' ' + rev.say : '')
		};
	}

	// the reading text and translation of each passage, as the web page has them; opts.reading is that page, when it is made
	function editionMarkdown(xml, opts) {
		opts = opts || {};
		var cr = creditRecord(xml, opts), md = function(s) { return String(s).replace(/([\\`*_[\]<>])/g, '\\$1'); };
		var lines = ['# ' + md(cr.edition), '', '> ' + md(cr.text), ''];
		var units = P.searchIndex(opts.reading || html(xml, opts));
		// a file whose text is in no edition div has no rows on the page
		if (!units.length) {
			var abs = (String(xml || '').match(/<ab\b[^>]*>[\s\S]*?<\/ab>/g) || []).join('\n'), root = (/<TEI\b[^>]*>/.exec(xml) || ['<TEI xmlns="http://www.tei-c.org/ns/1.0">'])[0];
			if (abs) units = P.searchIndex(html(root + '<text><body><div type="edition">' + abs + '</div></body></text></TEI>', opts));
		}
		units.forEach(function(u) {
			lines.push((u.n || u.id ? '**' + md(u.n || u.id) + '** ' : '') + md(u.text), '');
			if (u.trans) lines.push('> ' + md(u.trans), '');
		});
		lines.push('---', 'Quality: `' + cr.quality + '` | Licence: ' + md(cr.license || 'none stated') + (cr.licenseUrl ? ' (' + cr.licenseUrl + ')' : ''));
		return lines.join('\n') + '\n';
	}

	P.creditRecord = creditRecord;
	P.editionMarkdown = editionMarkdown;
	P.zip = zip;
	P.crc32 = crc32;
	P.teiView = teiView;
	P.site = site;
	P.siteFiles = siteFiles;
	P.epub = epub;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
