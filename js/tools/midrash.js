/*
	tools/midrash.js - MiDRASH (ERC Synergy 101071829) material in and out:
	the transcription conventions crosswalk first (the
	conventions table is Zenodo 17931140, CC BY 4.0, copied to
	data/third-party/midrash/conventions.csv).
	Part of T3TOOLS (thread3-tools.js). DOM-free.

	  midrashToTEI(line)   one MiDRASH plain-text line -> TEI inline XML
	  teiToMidrash(tei)    TEI inline XML -> one MiDRASH plain-text line

	The crosswalk (conventions rows in brackets):
	  (x) addition               <add place="inline">; a single letter is
	                             interlinear, place="above" [28-31]
	  [d](t) overwriting         <subst><del>t</del><add>d</add></subst> [43]
	  ⟦x⟧ deletion               <del>x</del> [34]; ⟦/⟧ line filler
	                             <del type="filler">/</del> [35-37]
	  [ ] lacuna (a single       <gap reason="damage"/> [72-73]; [x] with
	    space between brackets)  letters is a reading restored over damage,
	                             <supplied reason="damage">x</supplied>
	  ~ illegible                <gap reason="illegible"/> [74]
	  word'                      <abbr>word</abbr>; a Hebrew numeral with
	                             <num> [19, 41]
	  word- at line end          the word, then <lb break="no"/> [38-39]
	  ←→↑↓↟↡ insertion marks     <metamark function="insertion"> [33]
	  # ornament, $ symbol       <g type="ornament">, <g type="symbol"> [21-23]
	  ☒ other alphabet           <foreign><gap reason="script"/></foreign> [7-13]
	  ? before a space           missing word division: left as written [40]
	  ייי divine name            kept as written [25]
	Interlinear/marginal additions on separate lines, and paratext regions
	(rows 30-32, 57-71), are page structure, not line text: they are handled
	where lines become pages (midrashPage), not here.
*/
(function(X) {
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
	function unesc(s) { return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
	var ARROWS = '←→↑↓↟↡';
	var NUMERAL = /^[\u05D0-\u05EA\u05DA-\u05DD\u05DF-\u05E3\u05E5\u05E9]+$/;

	function midrashToTEI(line) {
		var s = String(line == null ? '' : line), divided = false, out = '', buf = '';
		if (s.length > 1 && s.charAt(s.length - 1) === '-' && /[^\s\-]/.test(s.charAt(s.length - 2))) { divided = true; s = s.slice(0, -1); }
		function flushWord() {
			if (!buf) return;
			var w = buf; buf = '';
			if (w.charAt(w.length - 1) === "'" && w.length > 1) {
				var core = w.slice(0, -1);
				out += NUMERAL.test(core) ? '<num>' + esc(core) + '</num>' : '<abbr>' + esc(core) + '</abbr>';
			} else out += esc(w);
		}
		var i = 0;
		while (i < s.length) {
			var rest = s.slice(i), m;
			if (rest.charAt(0) === '[' && (m = /^\[([^\]]*)\]\(([^)]*)\)/.exec(rest))) {
				flushWord(); out += '<subst><del>' + esc(m[2]) + '</del><add>' + esc(m[1]) + '</add></subst>'; i += m[0].length;
			} else if (rest.charAt(0) === '⟦' && (m = /^⟦([^⟧]*)⟧/.exec(rest))) {
				flushWord(); out += m[1] === '/' ? '<del type="filler">/</del>' : '<del>' + esc(m[1]) + '</del>'; i += m[0].length;
			} else if (rest.charAt(0) === '[' && (m = /^\[([^\]]*)\]/.exec(rest))) {
				flushWord(); out += /^\s*$/.test(m[1]) ? '<gap reason="damage"/>' : '<supplied reason="damage">' + esc(m[1]) + '</supplied>'; i += m[0].length;
			} else if (rest.charAt(0) === '(' && (m = /^\(([^()]*)\)/.exec(rest)) && m[1].length && !/\s/.test(m[1])) {
				flushWord(); out += '<add place="' + (m[1].length === 1 ? 'above' : 'inline') + '">' + esc(m[1]) + '</add>'; i += m[0].length;
			} else if (rest.charAt(0) === '~') {
				flushWord(); out += '<gap reason="illegible"/>'; i += /^~+/.exec(rest)[0].length;
			} else if (ARROWS.indexOf(rest.charAt(0)) >= 0) {
				flushWord(); out += '<metamark function="insertion">' + rest.charAt(0) + '</metamark>'; i++;
			} else if (rest.charAt(0) === '#') {
				flushWord(); out += '<g type="ornament">#</g>'; i++;
			} else if (rest.charAt(0) === '$') {
				flushWord(); out += '<g type="symbol">$</g>'; i++;
			} else if (rest.charAt(0) === '☒') {
				flushWord(); out += '<foreign><gap reason="script"/></foreign>'; i++;
			} else if (/\s/.test(rest.charAt(0))) {
				flushWord(); out += ' '; i++;
			} else { buf += rest.charAt(0); i++; }
		}
		flushWord();
		if (divided) out += '<lb break="no"/>';
		return out;
	}

	function teiToMidrash(tei) {
		var s = String(tei == null ? '' : tei), divided = /<lb\b[^>]*\bbreak="no"/.test(s);
		s = s.replace(/<lb\b[^>]*\bbreak="no"[^>]*\/?>/g, '');
		// a transcription has what the page has: of a <choice>, the abbreviation, old spelling or error, not the editor's form
		for (var was = ''; was !== s;) {
			was = s;
			s = s.replace(/<choice\b[^>]*>((?:(?!<choice\b)[\s\S])*?)<\/choice>/g, function(m, b) { return (/<(abbr|orig|sic)\b[^>]*>[\s\S]*?<\/\1>/.exec(b) || [b])[0]; });
		}
		s = s.replace(/<gap\b[^>]*\breason="script"[^>]*\/?>/g, '☒');
		s = s.replace(/<foreign\b[^>]*>([\s\S]*?)<\/foreign>/g, function(m, inner) { return /☒/.test(inner) ? '☒' : inner; });
		s = s.replace(/<gap\b[^>]*\breason="illegible"[^>]*\/?>/g, '~');
		s = s.replace(/<gap\b[^>]*\breason="(?:damage|faded)"[^>]*\/?>/g, '[ ]');
		s = s.replace(/<gap\b[^>]*\/?>/g, '[ ]');
		s = s.replace(/<subst\b[^>]*>\s*<add\b[^>]*>([\s\S]*?)<\/add>\s*<del\b[^>]*>([\s\S]*?)<\/del>\s*<\/subst>/g, function(m, add, del) { return '[' + unesc(add) + '](' + unesc(del) + ')'; });
		s = s.replace(/<subst\b[^>]*>\s*<del\b[^>]*>([\s\S]*?)<\/del>\s*<add\b[^>]*>([\s\S]*?)<\/add>\s*<\/subst>/g, function(m, del, add) { return '[' + unesc(add) + '](' + unesc(del) + ')'; });
		s = s.replace(/<del\b[^>]*\btype="filler"[^>]*>([\s\S]*?)<\/del>/g, function(m, t) { return '⟦' + (/^\s*\/\s*$/.test(unesc(t)) ? '/' : unesc(t)) + '⟧'; });
		s = s.replace(/<del\b[^>]*>([\s\S]*?)<\/del>/g, function(m, t) { return '⟦' + unesc(t) + '⟧'; });
		s = s.replace(/<add\b[^>]*>([\s\S]*?)<\/add>/g, function(m, t) { return '(' + unesc(t) + ')'; });
		s = s.replace(/<supplied\b[^>]*>([\s\S]*?)<\/supplied>/g, function(m, t) { return '[' + unesc(t) + ']'; });
		s = s.replace(/<metamark\b[^>]*>([\s\S]*?)<\/metamark>/g, function(m, t) { return unesc(t); });
		s = s.replace(/<g\b[^>]*\btype="ornament"[^>]*>([\s\S]*?)<\/g>/g, '#');
		s = s.replace(/<g\b[^>]*\btype="symbol"[^>]*>([\s\S]*?)<\/g>/g, '$');
		s = s.replace(/<abbr\b[^>]*>([\s\S]*?)<\/abbr>/g, function(m, t) { return unesc(t) + "'"; });
		s = s.replace(/<num\b[^>]*>([\s\S]*?)<\/num>/g, function(m, t) { return unesc(t).replace(/'$/, '') + "'"; });
		s = s.replace(/<[^>]+>/g, '');
		s = unesc(s);
		if (divided) s = s.replace(/\s+$/, '') + '-';
		return s;
	}

	X.midrashToTEI = midrashToTEI; X.teiToMidrash = teiToMidrash;

	/* ==== KTIV catalogue draft (M5) =====================================
		The KTIV record (the NLI catalogue, as served in the MiDRASH viewer's
		data/metadata/<shelfmark>.json) turned into a draft <msDesc> the editor
		and the model check against the images - never adopted blind. Every
		field says where it came from (@source="#ktiv" / "#midrash").
		libraryEntry: the data/library.json entry ({shelfmark, title,
		manifest_url, date, pages_indexed, scripts: [Hebrew script names]}).
	*/
	var SCRIPT_EN = { 'ספרדית': 'Sephardic', 'איטלקית': 'Italian', 'אשכנזית': 'Ashkenazi', 'מזרחית': 'Oriental', 'ביזנטית': 'Byzantine', 'מערבית': 'Maghrebi', 'תימנית': 'Yemenite', 'מרובעת': 'square' };
	function ktivField(meta, names) {
		for (var i = 0; i < (meta || []).length; i++) if (names.indexOf(String(meta[i].label || '').toLowerCase()) >= 0) return String(meta[i].value || '');
		return '';
	}
	function repositoryOf(entry) {
		var u = String((entry && entry.manifest_url) || '');
		if (/vatlib\.it/.test(u)) return 'Biblioteca Apostolica Vaticana';
		if (/gallica\.bnf\.fr|bnf\.fr/.test(u)) return 'Bibliothèque nationale de France';
		if (/bodleian\.ox\.ac\.uk|iiif\.bodleian/.test(u)) return 'Bodleian Library, Oxford';
		if (/nli\.org\.il/.test(u)) return 'National Library of Israel';
		var m = /([a-z0-9.-]+\.[a-z]{2,})/i.exec(u.replace(/^https?:\/\//, ''));
		return m ? m[1] : '';
	}
	function ktivDateOf(placeDate) {
		var s = String(placeDate || ''), m = /\((\d{3,4})\)/.exec(s);
		return { when: m ? m[1] : '', place: s.replace(/\s*\((\d{3,4})\)\.?\s*/, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''), text: m ? '(' + m[1] + ')' : s };
	}
	function columnsOf(material) {
		var s = String(material || '');
		if (/שלוש\s*עמודות|3\s*columns/i.test(s)) return '3';
		if (/שתי\s*עמודות|בשתי עמודות|2\s*columns|two\s+columns/i.test(s)) return '2';
		if (/עמודה\s*אחת|one\s+column/i.test(s)) return '1';
		return '';
	}
	function ktivMsDesc(metadataJson, libraryEntry) {
		var kt = (metadataJson && metadataJson.ktiv) || {}, meta = kt.metadata || [], entry = libraryEntry || {};
		var shelf = String((metadataJson && metadataJson.shelfmark) || entry.shelfmark || '');
		var title = ktivField(meta, ['title']) || String(entry.title || '');
		var placeDate = ktivField(meta, ['place / date', 'place/date', 'date']);
		var phys = ktivField(meta, ['physical description']);
		var material = ktivField(meta, ['material']);
		var notes = meta.filter(function(m) { return String(m.label || '').toLowerCase() === 'notes'; }).map(function(m) { return String(m.value || ''); }).filter(Boolean);
		var prov = meta.filter(function(m) { return String(m.label || '').toLowerCase() === 'provenance'; }).map(function(m) { return String(m.value || ''); }).filter(Boolean);
		var bibl = meta.filter(function(m) { return String(m.label || '').toLowerCase() === 'bibliography'; }).map(function(m) { return String(m.value || ''); }).filter(Boolean);
		var d = ktivDateOf(placeDate), cols = columnsOf(material);
		var repo = repositoryOf(entry), out = [];
		out.push('<msDesc source="#midrash">');
		out.push('<msIdentifier>');
		if (repo) out.push('<repository>' + esc(repo) + '</repository>');
		if (shelf) out.push('<idno>' + esc(shelf) + '</idno>');
		if (kt.system_number) out.push('<altIdentifier type="KTIV" source="#ktiv"><idno>' + (kt.url ? '<ref target="' + esc(kt.url) + '">' + esc(kt.system_number) + '</ref>' : esc(kt.system_number)) + '</idno></altIdentifier>');
		if (entry.manifest_url) out.push('<altIdentifier type="IIIF" source="#midrash"><idno><ref target="' + esc(entry.manifest_url) + '">IIIF manifest</ref></idno></altIdentifier>');
		out.push('</msIdentifier>');
		if (title || entry.pages_indexed) {
			out.push('<msContents>');
			if (title) out.push('<msItem source="#ktiv"><title>' + esc(title) + '</title></msItem>');
			out.push('</msContents>');
		}
		if (phys || material || (entry.scripts || []).length || entry.pages_indexed) {
			out.push('<physDesc>');
			out.push('<objectDesc form="codex">');
			if (material) out.push('<supportDesc source="#ktiv"><support>' + esc(material) + '</support></supportDesc>');
			if (entry.pages_indexed) out.push('<extent source="#midrash">' + esc(entry.pages_indexed) + ' pages indexed</extent>');
			if (phys) out.push('<extent source="#ktiv">' + esc(phys) + '</extent>');
			if (cols) out.push('<layoutDesc source="#ktiv"><layout columns="' + cols + '">' + esc(material) + '</layout></layoutDesc>');
			out.push('</objectDesc>');
			if ((entry.scripts || []).length) {
				out.push('<handDesc>');
				entry.scripts.forEach(function(s) { out.push('<handNote script="' + esc(SCRIPT_EN[s] || s) + '" source="#midrash">' + esc(s) + '</handNote>'); });
				out.push('</handDesc>');
			}
			out.push('</physDesc>');
		}
		if (placeDate || prov.length) {
			out.push('<history>');
			out.push('<origin source="#ktiv">');
			if (d.place) out.push('<origPlace>' + esc(d.place) + '</origPlace>');
			if (placeDate) out.push('<origDate' + (d.when ? ' when="' + d.when + '"' : '') + ' source="#ktiv">' + esc(d.text) + '</origDate>');
			out.push('</origin>');
			prov.forEach(function(p) { out.push('<provenance source="#ktiv">' + esc(p) + '</provenance>'); });
			out.push('</history>');
		}
		if (notes.length || bibl.length) {
			out.push('<additional>');
			if (notes.length) { out.push('<adminInfo>'); notes.forEach(function(n) { out.push('<note type="catalogue" source="#ktiv">' + esc(n) + '</note>'); }); out.push('</adminInfo>'); }
			if (bibl.length) { out.push('<listBibl source="#ktiv">'); bibl.forEach(function(b) { out.push('<bibl>' + esc(b) + '</bibl>'); }); out.push('</listBibl>'); }
			out.push('</additional>');
		}
		out.push('</msDesc>');
		return out.join('\n') + '\n';
	}

	X.MIDRASH_SCRIPT_EN = SCRIPT_EN; X.ktivMsDesc = ktivMsDesc; X.ktivDateOf = ktivDateOf;

	/* ==== witness finder (M1) ===========================================
		The MiDRASH viewer's open static JSON (data/library.json,
		data/works/index.json): match a work title against the works index
		and list its copies with their library records. The files are
		publicly served without special headers; no licence is stated for
		them yet (Gate 0), so caches stay local and materials carry the
		caveat. The backend API is never spoofed (see the CLI).
	*/
	var MIDRASH_VIEWER = 'https://mssearch.midrash.eu';
	var MIDRASH_INDEX_FILES = [
		{ name: 'library.json', url: MIDRASH_VIEWER + '/data/library.json' },
		{ name: 'works/index.json', url: MIDRASH_VIEWER + '/data/works/index.json' },
		{ name: 'refs/index.json', url: MIDRASH_VIEWER + '/data/refs/index.json' }
	];
	// the site-search fold (js/publish/site-search.js): accents, points and final forms ignored
	function midrashFold(s) {
		return String(s || '').normalize('NFD')
			.replace(/[\u0300-\u036F\u0483-\u0489\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0730-\u074A\u1DC0-\u1DFF]/g, '')
			.toLowerCase().replace(/[ςϲ]/g, 'σ')
			.replace(/[ךםןףץ]/g, function(c) { return 'כמנפצ'.charAt('ךםןףץ'.indexOf(c)); })
			.replace(/[[\\]⟨⟩]/g, '').replace(/\s+/g, ' ').trim();
	}
	// matching additionally tolerates ו and י written, omitted or doubled
	function midrashKey(s) { return midrashFold(s).replace(/[וי]/g, ''); }
	function libraryList(library) {
		if (Array.isArray(library)) return library;
		if (library && Array.isArray(library.manuscripts)) return library.manuscripts;
		if (library) for (var k in library) if (Array.isArray(library[k])) return library[k];
		return [];
	}
	function worksList(worksIndex) {
		if (Array.isArray(worksIndex)) return worksIndex;
		if (worksIndex && Array.isArray(worksIndex.works)) return worksIndex.works;
		if (worksIndex && Array.isArray(worksIndex.index)) return worksIndex.index;
		if (worksIndex) for (var k in worksIndex) if (Array.isArray(worksIndex[k])) return worksIndex[k];
		return [];
	}
	function copyRow(c, byShelf) {
		var e = byShelf[String(c[0])] || {};
		return {
			shelfmark: String(c[0]), seq: [c[1], c[2]], folios: [c[3], c[4]], pages: c[5], lines: c[6] || 0,
			first: c[7] || '', part: c[11] || '',
			date: e.date || '', scripts: e.scripts || [], pagesIndexed: e.pages_indexed || 0,
			manifestUrl: e.manifest_url || '',
			ktivUrl: e.metadata_url ? (/^https?:/.test(e.metadata_url) ? e.metadata_url : MIDRASH_VIEWER + '/' + e.metadata_url.replace(/^\.\//, '')) : ''
		};
	}
	function midrashWorks(worksIndex, library, query) {
		var lib = libraryList(library), byShelf = {};
		lib.forEach(function(e) { if (e && e.shelfmark) byShelf[String(e.shelfmark)] = e; });
		var qk = midrashKey(query), qtoks = qk.split(' ').filter(Boolean), hits = [];
		worksList(worksIndex).forEach(function(w) {
			var titles = [].concat(w.t || [], w.ts || []).filter(Boolean);
			var hit = titles.some(function(t) {
				var tk = midrashKey(t);
				return tk && (tk.indexOf(qk) >= 0 || qk.indexOf(tk) >= 0 || qtoks.every(function(x) { return tk.indexOf(x) >= 0; }));
			});
			if (!hit) return;
			hits.push({ title: titles[0] || '', titles: titles, genre: w.g || '', copies: (w.c || []).map(function(c) { return copyRow(c, byShelf); }) });
		});
		return hits;
	}
	function midrashCopiesTable(hits, generated) {
		var out = ['# Known copies (MiDRASH works index, generated ' + generated + ')', '',
			'Tick a copy and add it as a witness with `thread3 midrash DIR works --add <shelfmark,…>`. The index files carry no stated licence yet (Gate 0): keep this material local.', ''];
		(hits || []).forEach(function(h) {
			out.push('## ' + h.title + (h.genre ? ' (' + h.genre + ')' : ''), '',
				'| tick | shelfmark | folios | pages | lines | date | script | IIIF manifest |', '|---|---|---|---|---|---|---|---|');
			h.copies.forEach(function(c) {
				out.push('| [ ] | ' + c.shelfmark + ' | ' + [c.folios[0], c.folios[1]].filter(function(x) { return x !== '' && x != null; }).join('–') + ' | ' + (c.pages || '') + ' | ' + (c.lines || '') + ' | ' + (c.date || '') + ' | ' + (c.scripts || []).join(', ') + ' | ' + (c.manifestUrl ? '[manifest](' + c.manifestUrl + ')' : '') + ' |');
			});
			out.push('');
		});
		return out.join('\n');
	}
	function midrashWitness(copy, libraryEntry, metadataJson) {
		var shelf = String(copy.shelfmark || (libraryEntry && libraryEntry.shelfmark) || '');
		var msDesc = metadataJson ? ktivMsDesc(metadataJson, libraryEntry || copy) : ktivMsDesc(null, libraryEntry || {});
		if (!metadataJson && copy.manifestUrl && msDesc.indexOf('altIdentifier type="IIIF"') < 0)
			msDesc = msDesc.replace('</msIdentifier>', '<altIdentifier type="IIIF" source="#midrash"><idno><ref target="' + esc(copy.manifestUrl) + '">IIIF manifest</ref></idno></altIdentifier>\n</msIdentifier>');
		return {
			siglum: 'ms-' + shelf.replace(/[^A-Za-z0-9_-]/g, '-'),
			shelfmark: shelf, manifestUrl: copy.manifestUrl || (libraryEntry && libraryEntry.manifest_url) || '',
			ktivUrl: copy.ktivUrl || '', msDesc: msDesc
		};
	}

	X.MIDRASH_VIEWER = MIDRASH_VIEWER; X.MIDRASH_INDEX_FILES = MIDRASH_INDEX_FILES;
	X.midrashFold = midrashFold; X.midrashKey = midrashKey;
	X.midrashWorks = midrashWorks; X.midrashCopiesTable = midrashCopiesTable; X.midrashWitness = midrashWitness; X.libraryList = libraryList;

	/* ==== a machine reading as a TEI page (M2) ==========================
		The viewer's /viewer/transcription response (or a saved copy of it)
		and the Geniza dump become the same TEI page shape the PAGE/ALTO
		import produces (layoutTEI): one <surface>, a <zone> per line, one
		<lb n facs resp="#midrash-htr"/> per line. The network API itself is
		used only after Gate 0 permission (see the CLI); everything here
		works on files the editor supplies.
	*/
	var MIDRASH_API = 'https://mssearch.ercmidrash.uk/api';
	function bboxToBox(b) {
		if (!b) return null;
		if (typeof b === 'string') { // PAGE-style "x,y x,y x,y x,y"
			var pts = b.trim().split(/\s+/).map(function(p) { return p.split(',').map(Number); }).filter(function(p) { return p.length === 2 && p.every(isFinite); });
			if (!pts.length) return null;
			return [Math.min.apply(null, pts.map(function(p) { return p[0]; })), Math.min.apply(null, pts.map(function(p) { return p[1]; })),
				Math.max.apply(null, pts.map(function(p) { return p[0]; })), Math.max.apply(null, pts.map(function(p) { return p[1]; }))];
		}
		if (Array.isArray(b) && b.length >= 4 && b.every(function(x) { return isFinite(Number(x)); })) return b.slice(0, 4).map(Number); // [x, y, w, h] as served
		var x = b.x != null ? +b.x : (b.ulx != null ? +b.ulx : +b.x1), y = b.y != null ? +b.y : (b.uly != null ? +b.uly : +b.y1);
		var w = b.width != null ? +b.width : (b.w != null ? +b.w : null), h = b.height != null ? +b.height : (b.h != null ? +b.h : null);
		if (w != null && h != null && isFinite(x) && isFinite(y)) return [x, y, x + w, y + h];
		var x2 = b.x2 != null ? +b.x2 : (b.lrx != null ? +b.lrx : NaN), y2 = b.y2 != null ? +b.y2 : (b.lry != null ? +b.lry : NaN);
		return (isFinite(x) && isFinite(y) && isFinite(x2) && isFinite(y2)) ? [x, y, x2, y2] : null;
	}
	function pageTEI(lines, meta) {
		meta = meta || {};
		var fac = '', body = '', used = {};
		lines.forEach(function(l, i) {
			var zid = String(l.id || '').replace(/[^A-Za-z0-9_-]/g, '-');
			if (!zid || used[zid]) zid = 'page-1-line-' + (i + 1);
			while (used[zid]) zid += '-x';
			used[zid] = 1;
			if (l.box) fac += '<zone xml:id="' + zid + '" ulx="' + Math.round(l.box[0]) + '" uly="' + Math.round(l.box[1]) + '" lrx="' + Math.round(l.box[2]) + '" lry="' + Math.round(l.box[3]) + '"/>';
			body += '\n<lb n="' + (i + 1) + '" facs="#' + zid + '" resp="#midrash-htr"/>' + midrashToTEI(l.text || '');
		});
		var title = esc(meta.label ? 'MiDRASH machine transcription, ' + meta.label : 'MiDRASH machine transcription');
		return '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>' + title + '</title>'
			+ '<respStmt><resp>Machine transcription</resp><name>MiDRASH HTR</name>'
			+ (meta.source ? '<note>model: ' + esc(meta.source) + '</note>' : '')
			+ (meta.date ? '<note>read ' + esc(meta.date) + '</note>' : '')
			+ '</respStmt></titleStmt>'
			+ '<publicationStmt><p>Unpublished</p></publicationStmt><sourceDesc><p>Machine reading supplied for correction against the image; not a transcription of record.</p></sourceDesc></fileDesc></teiHeader>'
			+ '<facsimile><surface xml:id="page-1" ulx="0" uly="0">' + fac + '</surface></facsimile>'
			+ '<text><body><ab>' + body + '\n</ab></body></text></TEI>';
	}
	function midrashLines(json) {
		var src = json && (json.transcription && json.transcription.lines ? json.transcription : json);
		return ((src && src.lines) || []).map(function(l) {
			return { id: l.id || l.line_id || '', text: String(l.text || ''), box: bboxToBox(l.bbox || l.box || l.coords) };
		});
	}
	function midrashPage(json, opts) {
		opts = opts || {};
		var lines = midrashLines(json);
		if (!lines.length) throw new Error('the MiDRASH response has no lines');
		return pageTEI(lines, { label: (json && (json.label || json.folio)) || opts.label || '', source: (json && json.source) || opts.source || '', date: opts.date || new Date().toISOString().slice(0, 10) });
	}
	// The Geniza dump (Zenodo 17734473, CC BY 4.0): one kraken .txt for the
	// collection; a fragment is found by its NLI "99" system number, as the
	// record's own instructions say. The dump's exact header layout is not
	// documented, so the block scan is tolerant: lines after the line
	// carrying the id, until the next header-like line.
	function midrashGeniza(txt, nliId) {
		var id = String(nliId || '').trim();
		if (!id) return [];
		var lines = String(txt || '').split(/\r?\n/), start = -1, inline = '';
		for (var i = 0; i < lines.length; i++) {
			if (lines[i].indexOf(id) >= 0) { start = i; inline = lines[i].replace(id, '').trim(); break; }
		}
		if (start < 0) return [];
		var out = [];
		if (inline && !/^\S+\.(tif|jpe?g|png)$/i.test(inline)) out.push(inline);
		for (var j = start + 1; j < lines.length; j++) {
			var l = lines[j];
			if (/\b99\d{10,}\b/.test(l) && l.indexOf(id) < 0) break;
			if (/^\S+\.(tif|jpe?g|png)$/i.test(l.trim())) break;
			out.push(l);
		}
		while (out.length && !out[out.length - 1].trim()) out.pop();
		while (out.length && !out[0].trim()) out.shift();
		return out;
	}
	function midrashGenizaPage(txt, nliId, opts) {
		var lines = midrashGeniza(txt, nliId);
		if (!lines.length) throw new Error('no fragment with NLI id ' + nliId + ' in the dump');
		return pageTEI(lines.map(function(t) { return { text: t, box: null }; }), { label: 'NLI ' + nliId, source: (opts && opts.source) || 'Geniza dump (kraken 5.3.1, Zenodo 17734473)', date: (opts && opts.date) || new Date().toISOString().slice(0, 10) });
	}

	X.MIDRASH_API = MIDRASH_API; X.bboxToBox = bboxToBox; X.midrashPage = midrashPage; X.midrashGeniza = midrashGeniza; X.midrashGenizaPage = midrashGenizaPage; X.midrashLines = midrashLines;

	/* ==== reference alignment (M4) =======================================
		MiDRASH aligns each copy against a standard reference text using:
		1. seed on rare words (hapax in both copy and reference)
		2. keep seeds near the diagonal
		3. longest increasing subsequence (LIS) of seeds
		4. accept block when trigram overlap beats next-best by 0.15
		5. interpolate line positions between seed blocks
		Returns per copy line: { refIndex, refCitation, blockId } or null if unplaced.
		Also returns transpositions/repeats (lines placed outside diagonal order).
	*/
	function trigramOverlap(aTokens, bTokens, i, j, len) {
		if (i + len > aTokens.length || j + len > bTokens.length) return 0;
		var aSet = new Set(), bSet = new Set();
		for (var k = 0; k < len - 2; k++) {
			aSet.add(aTokens[i + k] + '|' + aTokens[i + k + 1] + '|' + aTokens[i + k + 2]);
			bSet.add(bTokens[j + k] + '|' + bTokens[j + k + 1] + '|' + bTokens[j + k + 2]);
		}
		var inter = 0;
		aSet.forEach(function(t) { if (bSet.has(t)) inter++; });
		return aSet.size ? inter / aSet.size : 0;
	}

	function lis(sequence) {
		// longest increasing subsequence on sequence of {x, y, ...}
		var n = sequence.length, dp = [], parent = [], tails = [];
		for (var i = 0; i < n; i++) {
			var y = sequence[i].refIdx;
			var lo = 0, hi = tails.length;
			while (lo < hi) {
				var mid = (lo + hi) >> 1;
				if (tails[mid].refIdx < y) lo = mid + 1;
				else hi = mid;
			}
			if (lo === tails.length) tails.push(sequence[i]);
			else tails[lo] = sequence[i];
			dp[i] = lo + 1;
			parent[i] = tails[lo - 1] ? sequence.indexOf(tails[lo - 1]) : -1;
		}
		var lisSeq = [], k = tails.length ? sequence.indexOf(tails[tails.length - 1]) : -1;
		while (k >= 0) { lisSeq.unshift(sequence[k]); k = parent[k]; }
		return lisSeq;
	}

	// Unfinished: its two tests in test/midrash.test.mjs are marked todo and
	// no phase calls it yet. Do not rely on its output.
	function refAlign(copyTokens, refTokens, opts) {
		opts = opts || {};
		var diagTolerance = opts.diagonalTolerance || 0.3; // fraction of length
		var minOverlap = opts.minOverlap || 0.15;
		var blockLen = opts.blockLength || 5;

		// normalize tokens to comparable form
		function norm(t) { return (t.compare || t.text || '').toLowerCase(); }
		var copyNorm = copyTokens.map(norm);
		var refNorm = refTokens.map(norm);

		// 1. find rare words (hapax in both)
		var copyFreq = {}, refFreq = {};
		copyNorm.forEach(function(w) { copyFreq[w] = (copyFreq[w] || 0) + 1; });
		refNorm.forEach(function(w) { refFreq[w] = (refFreq[w] || 0) + 1; });

		var seeds = [];
		copyNorm.forEach(function(w, i) {
			if (copyFreq[w] === 1 && refFreq[w] === 1) {
				var j = refNorm.indexOf(w);
				if (j >= 0) seeds.push({ copyIdx: i, refIdx: j });
			}
		});

		// 2. keep seeds near diagonal
		var maxDiag = Math.max(copyTokens.length, refTokens.length) * 0.3;
		seeds = seeds.filter(function(s) {
			return Math.abs(s.copyIdx - s.refIdx) <= maxDiag;
		});

		// 3. LIS chain
		var chain = lis(seeds);

		// 4. expand seeds into blocks, accept by trigram overlap
		var blocks = [];
		chain.forEach(function(seed) {
			var bestOverlap = 0, bestJ = seed.refIdx;
			for (var dj = -5; dj <= 5; dj++) {
				var j = seed.refIdx + dj;
				if (j < 0 || j + 5 > refTokens.length) continue;
				var ov = trigramOverlap(copyTokens, refTokens, seed.copyIdx, j, 5);
				if (ov > bestOverlap) { bestOverlap = ov; bestJ = j; }
			}
			if (bestOverlap >= 0.15) {
				blocks.push({
					copyStart: seed.copyIdx,
					refStart: bestJ,
					length: 5,
					overlap: bestOverlap
				});
			}
		});

		// merge adjacent blocks only if they are contiguous or very close
		blocks.sort(function(a, b) { return a.copyStart - b.copyStart; });
		var merged = [];
		blocks.forEach(function(b) {
			if (!merged.length || b.copyStart > merged[merged.length - 1].copyStart + merged[merged.length - 1].length + 2) {
				merged.push(b);
			} else {
				var last = merged[merged.length - 1];
				last.length = Math.max(last.length, b.copyStart + b.length - last.copyStart);
			}
		});

		// 5. map each copy token to reference by interpolation
		var result = [];
		for (var i = 0; i < copyTokens.length; i++) {
			var placed = null;
			// find containing block
			for (var b = 0; b < merged.length; b++) {
				var m = merged[b];
				if (i >= m.copyStart && i < m.copyStart + m.length) {
					var rel = (i - m.copyStart) / m.length;
					var refPos = Math.round(m.refStart + rel * m.length);
					placed = { refIndex: Math.min(refPos, refTokens.length - 1), blockId: b };
					break;
				}
			}
			if (!placed) {
				// interpolate between nearest blocks
				var before = merged.filter(function(b) { return b.copyStart + b.length <= i; }).pop();
				var after = merged.find(function(b) { return b.copyStart > i; });
				if (before && after) {
					var t = (i - (before.copyStart + before.length)) / (after.copyStart - (before.copyStart + before.length));
					var refPos = Math.round(before.refStart + before.length + t * (after.refStart - (before.refStart + before.length)));
					placed = { refIndex: Math.min(refPos, refTokens.length - 1), blockId: -1 };
				} else if (after) {
					placed = { refIndex: after.refStart, blockId: after.length > 0 ? 0 : -1 };
				} else if (before) {
					placed = { refIndex: before.refStart + before.length - 1, blockId: before.length > 0 ? 0 : -1 };
				}
			}
			result.push(placed);
		}

		// detect transpositions (lines placed out of diagonal order)
		var transpositions = [];
		result.forEach(function(r, i) {
			if (r && r.refIndex !== null && r.refIndex !== undefined) {
				var expected = Math.round(i * (refTokens.length / Math.max(1, copyTokens.length)));
				if (Math.abs(r.refIndex - expected) > refTokens.length * 0.1) {
					transpositions.push({ copyIndex: i, refIndex: r.refIndex, expected: expected });
				}
			}
		});

		return { perLine: result, transpositions: transpositions, blocks: merged };
	}

	X.trigramOverlap = trigramOverlap; X.lis = lis; X.refAlign = refAlign;
})(typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {}));
