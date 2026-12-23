/*
	publish/word.js - Word (.doc HTML), LaTeX (.tex), and OOXML (.docx)
	exporters with dynamic project font, xml:lang, and RTL bidi support.
	Part of T3PUB (thread3-publish.js).
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), kids = late('kids'), els = late('els'), all = late('all'),
		first = late('first'), attr = late('attr'), text = late('text'), isRTL = late('isRTL'),
		langOf = late('langOf'), layerNote = late('layerNote'), wits = late('wits'), para = late('para'), unitOf = late('unitOf'),
		unitNodes = late('unitNodes'), verses = late('verses'), matchUnits = late('matchUnits'), sideHTML = late('sideHTML'),
		apparatus = late('apparatus'), uniqList = late('uniqList'), noteLetter = late('noteLetter'), sectionHTML = late('sectionHTML'), biblNodes = late('biblNodes'),
		frontParts = late('frontParts'), frontHTML = late('frontHTML'),
		settingsOf = late('settingsOf'), zip = late('zip'),
		designLayer = late('designLayer'), lenPt = late('lenPt'), styleDecls = late('styleDecls'), dFont = late('dFont'), dColor = late('dColor'), dText = late('dText'), dLine = late('dLine');

	/*
		The publication design (P.pubDesign, print layer) mapped onto Word and
		LaTeX. Word gets named styles (paragraph and character) that the exported
		markup uses; LaTeX gets fonts, geometry, page numbers and macros.
	*/
	// Word style id, Word style type, the class the .doc HTML puts on it, and the selector for the .doc CSS
	var WSTYLES = {
		title: ['Title', 'paragraph', 'h1'], heading: ['Heading1', 'paragraph', 'h2'],
		text: ['EditedText', 'paragraph', '.v'], translation: ['Translation', 'paragraph', '.col-trans'],
		apparatus: ['Apparatus', 'paragraph', '.app p'], notes: ['Commentary', 'paragraph', '.notes p'], bibliography: ['Bibliography', 'paragraph', '.bibl p'],
		meta: ['FrontMatter', 'paragraph', '.meta'], marginal: ['MarginalNote', 'paragraph', '.mnote'],
		verseNum: ['VerseNum', 'character', '.vn'], lineNum: ['LineNum', 'character', '.ln'], pageBreak: ['PageMarker', 'character', '.pb'],
		supplied: ['Supplied', 'character', '.supplied'], gap: ['Gap', 'character', '.gap'], unclear: ['Unclear', 'character', '.unclear'],
		names: ['Name', 'character', '.persName, .placeName, .orgName, .name'], lemma: ['Lemma', 'character', '.lem'], sigla: ['Sigla', 'character', '.wit']
	};
	var CLASS_STYLE = {};
	Object.keys(WSTYLES).forEach(function(k) { WSTYLES[k][2].split(/,\s*/).forEach(function(sel) { var m = /^\.([A-Za-z-]+)$/.exec(sel); if (m) CLASS_STYLE[m[1]] = k; }); });
	CLASS_STYLE.app = 'apparatus'; CLASS_STYLE.notes = 'notes'; CLASS_STYLE.bibl = 'bibliography';
	function printDesign(opts) { return designLayer(opts && opts.design, 'print'); }
	function basePt(lay) { var b = lenPt(lay.global.size, 11); return b ? (b > 6 && b < 40 ? b : 11) : null; }
	function firstFont(f) { f = dFont(f); return f ? f.split(',')[0].replace(/["']/g, '').trim() : ''; }
	// the .doc HTML's CSS from the design (Word reads plain CSS, not @media or @page)
	function docCSS(lay) {
		var out = [], g = lay.global, body = styleDecls({ font: g.font, size: g.size, lineHeight: g.lineHeight, color: g.color });
		if (body.length) out.push('body { ' + body.join('; ') + '; }');
		Object.keys(WSTYLES).forEach(function(k) { var d = styleDecls(lay.styles[k]); if (d.length) out.push(WSTYLES[k][2] + ' { ' + d.join('; ') + '; }'); });
		return out.join('\n');
	}
	var tw = function(pt) { return Math.round(pt * 20); };
	// one design style as w:rPr and w:pPr contents
	function wProps(s, bpt) {
		s = s || {}; var r = '', p = '';
		var f = firstFont(s.font); if (f) r += '<w:rFonts w:ascii="' + xmlEsc(f) + '" w:hAnsi="' + xmlEsc(f) + '" w:cs="' + xmlEsc(f) + '"/>';
		if (s.bold === true) r += '<w:b/><w:bCs/>'; else if (s.bold === false) r += '<w:b w:val="0"/><w:bCs w:val="0"/>';
		if (s.italic === true) r += '<w:i/><w:iCs/>'; else if (s.italic === false) r += '<w:i w:val="0"/><w:iCs w:val="0"/>';
		if (s.transform === 'uppercase') r += '<w:caps/>';
		if (s.smallCaps === true) r += '<w:smallCaps/>'; else if (s.smallCaps === false) r += '<w:smallCaps w:val="0"/>';
		if (s.strike === true) r += '<w:strike/>'; else if (s.strike === false) r += '<w:strike w:val="0"/>';
		if (s.hidden === true) r += '<w:vanish/>';
		if (dColor(s.color)) r += '<w:color w:val="' + s.color.slice(1).toUpperCase() + '"/>';
		var ls = lenPt(s.letterSpacing, bpt); if (ls != null) r += '<w:spacing w:val="' + tw(ls) + '"/>';
		var sz = lenPt(s.size, bpt); if (sz) r += '<w:sz w:val="' + Math.round(sz * 2) + '"/><w:szCs w:val="' + Math.round(sz * 2) + '"/>';
		if (dColor(s.background)) r += '<w:shd w:val="clear" w:color="auto" w:fill="' + s.background.slice(1).toUpperCase() + '"/>';
		if (s.underline === true) r += '<w:u w:val="single"/>'; else if (s.underline === false) r += '<w:u w:val="none"/>';
		if (s.position === 'sup' || s.position === 'sub') r += '<w:vertAlign w:val="' + (s.position === 'sup' ? 'superscript' : 'subscript') + '"/>';
		else if (s.position === 'normal') r += '<w:vertAlign w:val="baseline"/>';
		if (s.keepWithNext === true) p += '<w:keepNext/>';
		var sp = '', before = lenPt(s.spaceBefore, bpt), after = lenPt(s.spaceAfter, bpt), lh = dLine(s.lineHeight);
		if (before != null) sp += ' w:before="' + tw(before) + '"';
		if (after != null) sp += ' w:after="' + tw(after) + '"';
		if (lh) { if (/^\d+(\.\d+)?$/.test(lh)) sp += ' w:line="' + Math.round(parseFloat(lh) * 240) + '" w:lineRule="auto"'; else { var l = lenPt(lh, bpt); if (l) sp += ' w:line="' + tw(l) + '" w:lineRule="atLeast"'; } }
		if (sp) p += '<w:spacing' + sp + '/>';
		var ind = '', ml = lenPt(s.marginLeft, bpt), hang = lenPt(s.hanging, bpt), fl = lenPt(s.indent, bpt);
		if (hang) ind += ' w:left="' + tw((ml || 0) + hang) + '" w:hanging="' + tw(hang) + '"'; else { if (ml != null) ind += ' w:left="' + tw(ml) + '"'; if (fl != null) ind += ' w:firstLine="' + tw(fl) + '"'; }
		if (ind) p += '<w:ind' + ind + '/>';
		var jc = { left: 'left', start: 'left', right: 'right', end: 'right', center: 'center', justify: 'both' }[s.align];
		if (jc) p += '<w:jc w:val="' + jc + '"/>';
		return { r: r, p: p };
	}


	// the edition's <back> indexes (T3ED.indexDivs): [{ head, items: [plain text] }]
	function indexBlocks(xml) {
		var out = [], re = /<div\b[^>]*\btype="index"[^>]*>([\s\S]*?)<\/div>/g, m;
		var plain = function(t) { return String(t || '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); };
		while ((m = re.exec(String(xml || '')))) {
			var head = plain((/<head\b[^>]*>([\s\S]*?)<\/head>/.exec(m[1]) || [])[1]) || 'Index', items = [], ir = /<item\b[^>]*>([\s\S]*?)<\/item>/g, it;
			while ((it = ir.exec(m[1]))) items.push(plain(it[1]));
			if (items.length) out.push({ head: head, items: items });
		}
		return out;
	}
	function word(xml, opts) {
		P.models = typeof T3ED !== 'undefined' && T3ED.oddModels ? T3ED.oddModels(opts && opts.odd) : {};
		opts = opts || {};
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		var doc = new DP().parseFromString(xml, 'application/xml');
		var root = doc.documentElement;
		var divs = all(root, 'div');
		var div = function(type, sub) { return divs.filter(function(d) { return attr(d, 'type') === type && (!sub || attr(d, 'subtype') === sub); })[0] || null; };
		var st = settingsOf(opts);
		var title = st.title || text(first(first(root, 'titleStmt') || root, 'title')) || 'Edition';
		var ms = first(root, 'msIdentifier');
		var msLine = ms ? ['settlement', 'repository', 'idno'].map(function(k) { return text(first(ms, k)); }).filter(Boolean).join(', ') : '';
		var text1 = verses(div('edition', 'normalized') || div('edition'), false).filter(function(v) { return v.pb == null; });
		var trans = verses(div('translation'), false).filter(function(v) { return v.pb == null; });
		var transMatch = matchUnits(text1, trans);
		// a unit's apparatus entries in a row under it, lettered through the edition (as the print edition sets them); the Apparatus section keeps the rest.
		// A two-column design sets the whole apparatus in its own columns after the text instead (docx's section break, LaTeX's multicols).
		var app = apparatus(div('apparatus')), appUsed = {}, appN = 0, appInRows = !(opts && opts.design && +((printDesign(opts).page || {}).columns) === 2);
		var rows = text1.map(function(v, i) {
			var t = transMatch.items[i];
			var apps = !appInRows ? [] : uniqList([v.n, v.id].concat(v.ids || [])).reduce(function(acc, k) {
				if (!app[k] || appUsed[k]) return acc;
				appUsed[k] = 1;
				return acc.concat(app[k].map(function(h) { return { k: noteLetter(appN++), html: h }; }));
			}, []);
			var ref = apps.length ? '<sup><i>' + apps.map(function(a) { return a.k; }).join(',') + '</i></sup>' : '';
			return '<tr><td class="v" valign="top" style="width:50%;padding:4pt 8pt 4pt 0">' + (v.n ? '<b class="vn">' + esc(v.n) + '</b> ' : '') + v.html + ref + sideHTML(v.side) + '</td>'
				+ '<td class="col-trans" valign="top" style="width:50%;padding:4pt 0 4pt 8pt">' + (t ? (v.n ? '<b class="vn">' + esc(v.n) + '</b> ' : '') + t.html + sideHTML(t.side) : '') + '</td></tr>'
				+ (apps.length ? '<tr><td colspan="2" class="app-row" style="font-size:9pt;padding:0 0 4pt 0;border-top:0.5pt solid #ccc">'
					+ apps.map(function(a) { return '<i>' + a.k + '</i> ' + a.html; }).join(' &#160; ') + '</td></tr>' : '');
		}).join('\n');
		var appHTML = Object.keys(app).filter(function(n) { return !appUsed[n]; }).map(function(n) { return '<p><b>' + esc(n) + '</b> ' + app[n].join(' | ') + '</p>'; }).join('\n');
		var srcHTML = P.sourcesList(root, div('apparatus'));
		var com = div('commentary');
		if (com) all(com, 'note').forEach(function(n) { if (!unitOf(attr(n, 'target')) && attr(n, 'target')) n.setAttribute('target', ''); });
		var comHTML = sectionHTML(com, 'Commentary');
		var biblHTML = biblNodes(root).map(function(b) { return '<p>' + para(b) + '</p>'; }).join('\n');
		return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">'
			+ '<head><meta charset="utf-8"><title>' + esc(title) + '</title>'
			+ '<style>body{font-family:"Gentium Plus","Noto Serif",Georgia,serif;font-size:11pt;line-height:1.45} table{width:100%;border-collapse:collapse} h1{font-size:16pt} h2{font-size:13pt;border-bottom:1pt solid #ccc;margin-top:16pt} .wit{font-style:italic} .supplied,.gap{color:#555} .mnote{font-size:9pt;color:#555;margin-left:12pt}' + (opts.design ? '\n' + docCSS(printDesign(opts)) : '') + '</style></head><body>'
			+ '<h1>' + esc(title) + '</h1>' + (st.subtitle ? '<p><i>' + esc(st.subtitle) + '</i></p>' : '') + (st.editor ? '<p>Edited by ' + esc(st.editor) + '</p>' : '') + (msLine ? '<p><i>' + esc(msLine) + '</i></p>' : '')
			+ (P.reviewNote(xml) ? '<p><b>' + esc(P.reviewNote(xml)) + '</b></p>' : '')
			+ frontHTML(root)
			+ '<h2>Text and translation</h2><p><i>' + esc(layerNote(div('edition', 'normalized') || div('edition'))) + '</i></p><table>' + rows + '</table>'
			+ (appHTML ? '<h2>Apparatus</h2><div class="app">' + appHTML + '</div>' : '')
			+ (srcHTML ? '<h2>Scholars and editions cited in the apparatus</h2>' + srcHTML : '')
			+ (comHTML ? '<h2>Commentary</h2><div class="notes">' + comHTML + '</div>' : '')
			+ (biblHTML ? '<h2>Bibliography</h2><div class="bibl">' + biblHTML + '</div>' : '')
			+ indexBlocks(xml).map(function(b) { return '<h2>' + esc(b.head) + '</h2><div class="index">' + b.items.map(function(t) { return '<p>' + esc(t) + '</p>'; }).join('\n') + '</div>'; }).join('')
			+ (st.license ? '<p><i>' + esc(st.license) + '</i></p>' : '')
			+ '</body></html>\n';
	}

	function texEsc(s) {
		return String(s == null ? '' : s)
			.replace(/\\/g, '\\textbackslash{}')
			.replace(/([#$%&_{}])/g, '\\$1')
			.replace(/~/g, '\\textasciitilde{}')
			.replace(/\^/g, '\\textasciicircum{}');
	}

	function texInline(n, dipl) {
		if (n.nodeType === 3) return texEsc(n.nodeValue);
		if (n.nodeType !== 1) return '';
		var k = n.localName, inner = function() { return kids(n).map(function(c) { return texInline(c, dipl); }).join(''); };
		switch (k) {
			case 'note': return '\\footnote{' + inner().replace(/\s+/g, ' ').trim() + '}';
			case 'lb': return attr(n, 'break') === 'no' ? '' : ' ';
			case 'cb': case 'milestone': case 'fw': case 'zone': return '';
			case 'pb': return ' \\textbar{} ';
			case 'supplied': return '[' + inner() + ']';
			case 'gap': return '[\\dots]';
			case 'unclear': return '\\uline{' + inner() + '}';
			case 'del': return dipl ? '\\sout{' + inner() + '}' : '';
			// as the HTML reading edition shows them (js/publish/core.js inline)
			case 'add': return '⸌' + inner() + '⸍';
			case 'g': var gt = inner(); return gt.trim() ? gt : attr(n, 'type') ? '[\\textsc{' + texEsc(attr(n, 'type')) + '}]' : '';
			case 'choice':
				var pick = dipl
					? (els(n, 'abbr')[0] || els(n, 'orig')[0] || els(n, 'sic')[0] || els(n)[0])
					: (els(n, 'expan')[0] || els(n, 'reg')[0] || els(n, 'corr')[0] || els(n)[0]);
				return pick ? texInline(pick, dipl) : '';
			case 'foreign': case 'term': case 'mentioned': case 'title': case 'emph': case 'hi': return '\\emph{' + inner() + '}';
			default: return inner();
		}
	}

	// a design style as a one-argument LaTeX macro body (#1 is the text); defaults fill what the style leaves unset
	function texStyle(s, def, bpt) {
		var o = {}, k; for (k in def || {}) o[k] = def[k]; for (k in s || {}) o[k] = s[k];
		if (o.hidden === true) return '';
		var b = '#1';
		if (o.position === 'sup') b = '\\textsuperscript{' + b + '}'; else if (o.position === 'sub') b = '\\textsubscript{' + b + '}';
		if (o.underline === true) b = '\\uline{' + b + '}'; if (o.strike === true) b = '\\sout{' + b + '}';
		if (o.transform === 'uppercase') b = '\\MakeUppercase{' + b + '}';
		if (o.smallCaps === true) b = '\\textsc{' + b + '}';
		if (o.italic === true) b = '\\textit{' + b + '}'; else if (o.italic === false) b = '\\textup{' + b + '}';
		if (o.bold === true) b = '\\textbf{' + b + '}'; else if (o.bold === false) b = '\\textmd{' + b + '}';
		if (dColor(o.color)) b = '\\textcolor[HTML]{' + o.color.slice(1).toUpperCase() + '}{' + b + '}';
		var sz = lenPt(o.size, bpt); if (sz) b = '{\\fontsize{' + +sz.toFixed(2) + '}{' + +(sz * 1.2).toFixed(2) + '}\\selectfont ' + b + '}';
		var f = firstFont(o.font); if (f) b = '{\\fontspec{' + f.replace(/[{}\\%#$&_^~]/g, '') + '}' + b + '}';
		return b;
	}
	// a design style as font declarations (no argument), for titlesec and the title block
	function texDecl(s, bpt) {
		s = s || {}; var d = [];
		if (s.bold === true) d.push('\\bfseries'); else if (s.bold === false) d.push('\\mdseries');
		if (s.italic === true) d.push('\\itshape'); else if (s.italic === false) d.push('\\upshape');
		if (s.smallCaps === true) d.push('\\scshape');
		if (dColor(s.color)) d.push('\\color[HTML]{' + s.color.slice(1).toUpperCase() + '}');
		var f = firstFont(s.font); if (f) d.push('\\fontspec{' + f.replace(/[{}\\%#$&_^~]/g, '') + '}');
		var sz = lenPt(s.size, bpt); if (sz) d.push('\\fontsize{' + +sz.toFixed(2) + '}{' + +(sz * 1.2).toFixed(2) + '}\\selectfont');
		if (s.align === 'center') d.unshift('\\centering'); else if (s.align === 'right') d.unshift('\\raggedleft');
		return d.join('');
	}
	// the script font matching an edition language, as declared by \newfontfamily
	function texScript(lang) {
		var l = String(lang || '').toLowerCase();
		return /^(grc|el|gre)/.test(l) ? 'fontGreek' : /^(hbo|he|heb|arc)/.test(l) ? 'fontHebrew' : /^(syc|syr)/.test(l) ? 'fontSyriac'
			: /^(gez|am|ti)/.test(l) ? 'fontEthiopic' : /^cop/.test(l) ? 'fontCoptic' : /^(ar|ara|arb)/.test(l) ? 'fontArabic' : '';
	}
	function texDesign(opts, lang) {
		if (!opts.design) return null;
		var lay = printDesign(opts), g = lay.global, pg = lay.page || {}, bpt = basePt(lay) || 11, st = lay.styles, out = [];
		var cls = bpt <= 10.5 ? 10 : bpt <= 11.5 ? 11 : 12;
		var size = (P.PAGE_PT || {})[pg.size], land = pg.orientation === 'landscape';
		var twoside = !!(pg.marginInner || pg.marginOuter) || pg.pageNumbers === 'bottom-outer' || pg.pageNumbers === 'top-outer';
		var geo = [];
		if (size) geo.push('paperwidth=' + (land ? size[1] : size[0]) + 'pt', 'paperheight=' + (land ? size[0] : size[1]) + 'pt');
		[['marginTop', 'top'], ['marginBottom', 'bottom'], ['marginInner', twoside ? 'inner' : 'left'], ['marginOuter', twoside ? 'outer' : 'right']].forEach(function(m) {
			var v = lenPt(pg[m[0]], bpt); if (v != null) geo.push(m[1] + '=' + +v.toFixed(2) + 'pt');
		});
		if (geo.length) out.push('\\usepackage[' + geo.join(',') + ']{geometry}');
		out.push('\\usepackage[HTML]{xcolor}');
		var font = firstFont(g.font); if (font) out.push('\\setmainfont{' + font.replace(/[{}\\%#$&_^~]/g, '') + '}');
		var scriptCmd = '', want = texScript(lang);
		DESIGN_SCRIPT_TEX.forEach(function(sc) { var f = firstFont(g[sc[0]]); if (f) { out.push('\\newfontfamily\\' + sc[1] + '{' + f.replace(/[{}\\%#$&_^~]/g, '') + '}'); if (sc[0] === want) scriptCmd = '\\' + sc[1]; } });
		var hd = texDecl(st.heading, bpt); if (hd) out.push('\\usepackage{titlesec}', '\\titleformat*{\\section}{\\normalfont\\Large\\bfseries' + hd + '}', '\\titleformat*{\\subsection}{\\normalfont\\large\\bfseries' + hd + '}');
		var cols = +pg.columns === 2; if (cols) out.push('\\usepackage{multicol}');
		if (Math.abs(bpt - cls) > 0.01) out.push('\\AtBeginDocument{\\fontsize{' + +bpt.toFixed(2) + '}{' + +(bpt * 1.2).toFixed(2) + '}\\selectfont}');
		var lh = dLine(g.lineHeight); if (lh && /^\d+(\.\d+)?$/.test(lh)) out.push('\\linespread{' + +(parseFloat(lh) / 1.2).toFixed(3) + '}');
		if (dColor(g.color)) out.push('\\AtBeginDocument{\\color[HTML]{' + g.color.slice(1).toUpperCase() + '}}');
		var num = pg.pageNumbers, head = dText(pg.runningHead).replace(/[{}\\%#$&_^~]/g, '');
		if (num || head) {
			out.push('\\usepackage{fancyhdr}', '\\pagestyle{fancy}', '\\fancyhf{}', '\\renewcommand{\\headrulewidth}{0pt}');
			if (head) out.push('\\fancyhead[C]{\\small\\itshape ' + head + '}');
			if (num === 'bottom-center') out.push('\\fancyfoot[C]{\\thepage}');
			if (num === 'bottom-outer') out.push('\\fancyfoot[LE,RO]{\\thepage}');
			if (num === 'top-outer') out.push('\\fancyhead[LE,RO]{\\thepage}');
			if (num === 'top-center') out.push(head ? '\\fancyhead[C]{\\small\\itshape ' + head + ' \\textperiodcentered{} \\thepage}' : '\\fancyhead[C]{\\thepage}');
			out.push('\\fancypagestyle{plain}{}');
		}
		var mac = { ThreadVerseNum: ['verseNum', { bold: true }], ThreadText: ['text', {}], ThreadTranslation: ['translation', { italic: true }], ThreadSigla: ['sigla', { italic: true }], ThreadLemma: ['lemma', {}], ThreadAppNum: ['apparatus', { bold: true }] };
		Object.keys(mac).forEach(function(m) {
			var body = texStyle(st[mac[m][0]], mac[m][1], bpt);
			if (m === 'ThreadText' && scriptCmd && body) body = '{' + scriptCmd + ' ' + body + '}';
			out.push('\\newcommand{\\' + m + '}[1]{' + body + '}');
		});
		return { cls: cls, twoside: twoside, cols: cols, title: texDecl(st.title, bpt), preamble: out.join('\n') };
	}
	var DESIGN_SCRIPT_TEX = [['fontGreek', 'greekfont'], ['fontHebrew', 'hebrewfont'], ['fontSyriac', 'syriacfont'], ['fontEthiopic', 'ethiopicfont'], ['fontCoptic', 'copticfont'], ['fontArabic', 'arabicfont']];

	function latex(xml, opts) {
		P.models = typeof T3ED !== 'undefined' && T3ED.oddModels ? T3ED.oddModels(opts && opts.odd) : {};
		opts = opts || {};
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		var doc = new DP().parseFromString(xml, 'application/xml');
		var root = doc.documentElement;
		var divs = all(root, 'div');
		var div = function(type, sub) { return divs.filter(function(d) { return attr(d, 'type') === type && (!sub || attr(d, 'subtype') === sub); })[0] || null; };
		var st = settingsOf(opts);
		var edDiv = div('edition', 'normalized') || div('edition');
		var td = texDesign(opts, (edDiv && attr(edDiv, 'xml:lang')) || attr(first(root, 'text') || root, 'xml:lang') || attr(root, 'xml:lang'));
		var M = function(name, fallback, body) { return td ? '\\' + name + '{' + body + '}' : fallback.replace('#1', body); };
		var title = st.title || text(first(first(root, 'titleStmt') || root, 'title')) || 'Edition';
		// the document language PDF/UA requires: the edition's xml:lang, else the text's, else English
		var uaLang = (attr(root, 'xml:lang') || attr(first(root, 'text') || root, 'xml:lang') || 'en').replace(/[^A-Za-z0-9-]/g, '') || 'en';
		var ms = first(root, 'msIdentifier');
		var msLine = ms ? ['settlement', 'repository', 'idno'].map(function(k) { return text(first(ms, k)); }).filter(Boolean).join(', ') : '';
		var tx = function(n) { return texInline(n, false).replace(/\s+/g, ' ').trim(); };
		var frontTex = frontParts(root).map(function(x, i, a) {
			var prevItem = i > 0 && a[i - 1].kind === 'item', nextItem = i + 1 < a.length && a[i + 1].kind === 'item';
			if (x.kind === 'head') return (x.depth <= 2 ? '\\section*{' : '\\subsection*{') + tx(x.node) + '}';
			if (x.kind === 'p') return tx(x.node) + '\\par';
			return (prevItem ? '' : '\\begin{itemize}\n') + '\\item ' + tx(x.node) + (nextItem ? '' : '\n\\end{itemize}');
		}).join('\n');
		var normDiv = div('edition', 'normalized') || div('edition');
		var transDiv = div('translation');
		var vNorm = normDiv ? unitNodes(normDiv).filter(function(u) { return u.pb == null; }) : [];
		var vTrans = transDiv ? unitNodes(transDiv).filter(function(u) { return u.pb == null; }) : [];
		var vTransMatch = matchUnits(vNorm, vTrans);
		var renderTex = function(u) {
			return (u.nodes ? u.nodes.map(function(k) { return texInline(k, false); }).join('') : u.node ? texInline(u.node, false) : '').replace(/\s+/g, ' ').trim();
		};
		var appDiv = div('apparatus');
		// critical footnotes (reledmac): an <app> whose locus is a text unit becomes an
		// \Afootnote on its lemma; unmatched units keep the trailing Apparatus section
		var appFootnote = function(a) {
			var e = P.appEntry(a), lem = e.r.filter(function(r) { return r.lem; })[0];
			var said = function(r) { return (r.w.length ? ' ' + M('ThreadSigla', '\\textit{#1}', texEsc(r.w.join(' '))) : '') + texEsc(P.appTail(r)); };
			var lemStr = lem ? M('ThreadLemma', '#1', texEsc(lem.text)) + said(lem) + ']' : '';
			var rdgs = e.r.filter(function(r) { return !r.lem; }).map(function(r) { return (r.text ? texEsc(r.text) : '\\textit{om.}') + said(r); }).join(' \\textbar{} ');
			return { lemText: lem ? lem.text : '', foot: (lemStr + ' ' + rdgs + texEsc(P.appTail({ s: [], notes: e.notes }))).trim() };
		};
		var appByUnit = {}, orphanApps = [];
		var unitNs = {};
		vNorm.forEach(function(u) { if (u.n) unitNs[String(u.n)] = 1; });
		if (appDiv) all(appDiv, 'app').forEach(function(a) {
			var n = attr(a, 'loc') || attr(a, 'n') || unitOf(attr(a, 'from'));
			var key = String(n || '');
			if (key && unitNs[key] && !appByUnit[key]) appByUnit[key] = appFootnote(a);
			else orphanApps.push(a);
		});
		var unitLine = function(u, g) {
			var fn = u.n ? appByUnit[String(u.n)] : null;
			if (!fn) return g;
			if (fn.lemText) {
				var needle = texEsc(fn.lemText), at = g.indexOf(needle);
				if (at >= 0) return g.slice(0, at) + '\\edtext{' + needle + '}{\\Afootnote{' + fn.foot + '}}' + g.slice(at + needle.length);
			}
			return g + '\\footnote{' + fn.foot + '}';
		};
		var hasTrans = vTransMatch.items.some(function(x) { return x; });
		var pairsPart = function(u, idx) {
			var g0 = renderTex(u), g = unitLine(u, g0);
			var body = td && g === g0 ? '\\ThreadText{' + g + '}' : g;
			var tr = !hasTrans && vTransMatch.items[idx] ? renderTex(vTransMatch.items[idx]) : '';
			return (u.n ? '\\noindent' + M('ThreadVerseNum', '\\textbf{#1}', texEsc(u.n)) + ' ' : '\\noindent ') + body + (tr ? ' \\par\\smallskip\\noindent' + M('ThreadTranslation', '\\textit{#1}', tr) : '') + '\\par\\medskip';
		};
		var pairs;
		if (hasTrans) {
			var left = vNorm.map(function(u, i) { return pairsPart(u, i); }).join('\n');
			var right = vNorm.map(function(u, i) {
				var tr = vTransMatch.items[i] ? renderTex(vTransMatch.items[i]) : '';
				var trTex = tr ? (td ? '\\ThreadTranslation{' + tr + '}' : '\\textit{' + tr + '}') : '';
				return (u.n ? '\\noindent' + M('ThreadVerseNum', '\\textbf{#1}', texEsc(u.n)) + ' ' : '\\noindent ') + (trTex || ' ') + '\\par\\medskip';
			}).join('\n');
			pairs = '\\begin{pages}\n\\begin{Leftside}\n\\beginnumbering\n\\pstart\n' + left + '\n\\pend\n\\endnumbering\n\\end{Leftside}\n\\begin{Rightside}\n\\beginnumbering\n\\pstart\n' + right + '\n\\pend\n\\endnumbering\n\\end{Rightside}\n\\end{pages}\n\\Pages';
		} else {
			var joined = vNorm.map(function(u, i) { return pairsPart(u, i); }).join('\n');
			pairs = appDiv ? '\\beginnumbering\n\\pstart\n' + joined + '\n\\pend\n\\endnumbering' : joined;
		}
		var appLines = orphanApps.map(function(a) {
			var n = attr(a, 'loc') || attr(a, 'n') || unitOf(attr(a, 'from'));
			return '\\noindent' + M('ThreadAppNum', '\\textbf{#1}', texEsc(n)) + ' ' + appFootnote(a).foot + '\\par';
		}).join('\n');
		var comDiv = div('commentary');
		var srcTex = P.sourcesCited(root, appDiv).map(function(s) { return '\\noindent\\textbf{' + texEsc(s.text) + '} ' + texEsc(s.full) + '\\par'; }).join('\n');
		var comTex = '';
		if (comDiv) {
			var comNotes = all(comDiv, 'note').filter(function(n) { return !n.parentNode || n.parentNode.localName !== 'note'; });
			if (comNotes.length) {
				comTex = comNotes.map(function(n) {
					var target = unitOf(attr(n, 'target'));
					var bibl = els(n, 'bibl')[0], ref = els(n, 'ref')[0];
					var label = bibl ? tx(bibl) : ref ? attr(ref, 'cRef') : '';
					var body = kids(n).filter(function(c) { return !(c.nodeType === 1 && (c.localName === 'bibl' || c.localName === 'ref') && (c === bibl || c === ref)); })
						.map(function(c) { return texInline(c, false); }).join('').replace(/\s+/g, ' ').trim();
					return '\\noindent ' + (target ? '\\textbf{' + texEsc(target) + '} ' : '') + (label ? '\\textbf{' + texEsc(label) + '} ' : '') + body + '\\par';
				}).join('\n');
			} else {
				var comParts = [];
				(function walkCom(n) {
					els(n).forEach(function(c) {
						var k = c.localName;
						if (k === 'div') { walkCom(c); return; }
						if (k === 'head') {
							if (text(c).toLowerCase() !== 'commentary') comParts.push('\\subsection*{' + tx(c) + '}');
						}
						else if (k === 'p' || k === 'ab') comParts.push(tx(c) + '\\par');
						else if (k === 'list') comParts.push('\\begin{itemize}\n' + els(c, 'item').map(function(it) { return '\\item ' + tx(it); }).join('\n') + '\n\\end{itemize}');
						else if (k === 'listBibl') comParts.push('\\begin{itemize}\n' + els(c, 'bibl').map(function(it) { return '\\item ' + tx(it); }).join('\n') + '\n\\end{itemize}');
					});
				})(comDiv);
				comTex = comParts.join('\n');
			}
		}
		var biblLines = biblNodes(root).map(function(b) {
			return '\\item ' + texEsc(text(b));
		}).join('\n');
		var useReled = !!(appDiv || transDiv);
		var RTL_LANG = { he: 'hebrew', heb: 'hebrew', ar: 'arabic', ara: 'arabic', fa: 'persian', per: 'persian', ur: 'urdu', syr: 'syriac', syc: 'syriac' };
		var rtlLang = RTL_LANG[uaLang.toLowerCase().replace(/-.*$/, '')] || '';
		return [
			'% Generated from the TEI edition by THREAD3 (compile with lualatex for a tagged, PDF/UA-2 PDF; xelatex also works, untagged)',
			'% PDF/UA prerequisites: tagging, the document language and title metadata. Older TeX (before 2024) ignores \\DocumentMetadata.',
			'\\providecommand\\DocumentMetadata[1]{}',
			useReled ? '% PDF/UA tagging is off for this edition: tagpdf breaks the reledmac minipage patch (verified on TeX Live 2025).' : '\\DocumentMetadata{lang=' + uaLang + ', pdfversion=2.0, pdfstandard=ua-2, testphase=latest}',
			'\\documentclass[' + (td ? td.cls + 'pt' + (td.twoside ? ',twoside' : '') : '11pt') + ',a4paper]{article}',
			'\\usepackage{fontspec}',
			'\\usepackage[ normalem ]{ulem}',
			useReled ? '\\usepackage{reledmac}' : '',
			hasTrans ? '\\usepackage{reledpar}' : '',
			rtlLang ? '\\usepackage{polyglossia}\n\\setotherlanguage{' + rtlLang + '}' : '',
			'% Font: Gentium Plus if installed (free, SIL), else a font every TeX Live has',
			'\\IfFontExistsTF{Gentium Plus}{\\setmainfont{Gentium Plus}}{\\IfFontExistsTF{Noto Serif}{\\setmainfont{Noto Serif}}{\\setmainfont{TeX Gyre Pagella}}}',
			td ? '% Publication design (print layer)\n' + td.preamble : '',
			'\\title{' + (td && td.title ? '{' + td.title + ' ' : '') + texEsc(title) + (td && td.title ? '}' : '') + (st.subtitle ? '\\\\\\large ' + texEsc(st.subtitle) : '') + '}',
			st.editor ? '\\author{' + texEsc(st.editor) + '}' : '',
			'\\date{' + texEsc(st.date || opts.date || '') + '}',
			'\\usepackage{hyperref}',
			'\\hypersetup{pdftitle={' + texEsc(title) + '}' + (st.editor ? ', pdfauthor={' + texEsc(st.editor) + '}' : '') + ', pdflang={' + uaLang + '}, pdfdisplaydoctitle=true}',
			'\\begin{document}',
			'\\maketitle',
			msLine ? '\\noindent\\textit{' + texEsc(msLine) + '}\\par\\bigskip' : '',
			P.reviewNote(xml) ? '\\noindent\\textbf{' + texEsc(P.reviewNote(xml)) + '}\\par\\bigskip' : '',
			frontTex,
			'\\section*{Text and Translation}',
			'\\noindent\\textit{' + texEsc(layerNote(div('edition', 'normalized') || div('edition'))) + '}\\par\\medskip',
			rtlLang ? '\\begin{otherlanguage}{' + rtlLang + '}\n' + pairs + '\n\\end{otherlanguage}' : pairs,
			td && td.cols && (appLines || comTex) ? '\\begin{multicols}{2}' : '',
			appLines ? '\\section*{Apparatus}\n' + appLines : '',
			srcTex ? '\\section*{Scholars and editions cited in the apparatus}\n' + srcTex : '',
			comTex ? '\\section*{Commentary}\n' + comTex : '',
			td && td.cols && (appLines || comTex) ? '\\end{multicols}' : '',
			biblLines ? '\\section*{Bibliography}\n\\begin{itemize}\n' + biblLines + '\n\\end{itemize}' : '',
			indexBlocks(xml).map(function(b) { return '\\section*{' + texEsc(b.head) + '}\n\\begin{itemize}\n' + b.items.map(function(t) { return '\\item ' + texEsc(t); }).join('\n') + '\n\\end{itemize}'; }).join('\n'),
			st.license ? '\\bigskip\\noindent\\textit{' + texEsc(st.license) + '}' : '',
			'\\end{document}',
			''
		].filter(Boolean).join('\n');
	}

	/*
		A Word document (.docx, WordprocessingML) made from the same content
		as the .doc export: headings, paragraphs, the facing text as a table,
		bold, italic, superscript and struck-through text.
	*/
	function decode(t) {
		return t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, function(m, e) {
			e = e.toLowerCase();
			if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
			return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }[e];
		});
	}
	function xmlEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function wordML(h, styled) {
		h = h.replace(/^[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, '');
		var body = [], para = null, fmt = { b: 0, i: 0, sup: 0, strike: 0, small: 0 }, table = null, row = null, cell = null, span = 1;
		// with a design, classes become named styles: a stack of [tag, paragraph style, character style]
		var stack = [], pStyleOf = function() { for (var i = stack.length - 1; i >= 0; i--) if (stack[i][1]) return stack[i][1]; return null; },
			rStyleOf = function() { for (var i = stack.length - 1; i >= 0; i--) if (stack[i][2]) return stack[i][2]; return null; };
		function target() { return cell ? cell : body; }
		function flush() { if (para) { target().push('<w:p>' + (para.style ? '<w:pPr><w:pStyle w:val="' + para.style + '"/></w:pPr>' : '') + para.runs.join('') + '</w:p>'); para = null; } }
		function start(style) { flush(); para = { style: style, runs: [] }; }
		function run(t) {
			if (!t || (table && !cell) || (!para && !t.trim())) return;
			if (!para) start(null);
			var rs = styled && rStyleOf();
			var pr = (rs ? '<w:rStyle w:val="' + rs + '"/>' : '') + (fmt.b && !rs ? '<w:b/>' : '') + (fmt.i ? '<w:i/>' : '') + (fmt.strike ? '<w:strike/>' : '') + (fmt.small ? '<w:sz w:val="18"/>' : '') + (fmt.sup ? '<w:vertAlign w:val="superscript"/>' : '');
			para.runs.push('<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xmlEsc(t) + '</w:t></w:r>');
		}
		var styleOf = { h1: 'Title', h2: 'Heading1', h3: 'Heading2' };
		var re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi, m;
		while ((m = re.exec(h))) {
			if (m[4] != null) { run(decode(m[4]).replace(/\s+/g, ' ')); continue; }
			var close = !!m[1], tag = m[2].toLowerCase(), at = m[3] || '';
			if (styled && !/\/\s*$/.test(at) && tag !== 'br') {
				if (close) { for (var si = stack.length - 1; si >= 0; si--) if (stack[si][0] === tag) { stack.splice(si); break; } }
				else {
					var cls = (/class="([^"]*)"/.exec(at) || [, ''])[1].split(/\s+/).map(function(c) { return CLASS_STYLE[c]; }).filter(Boolean)[0], ws = cls && WSTYLES[cls];
					stack.push([tag, ws && ws[1] === 'paragraph' ? ws[0] : null, ws && ws[1] === 'character' ? ws[0] : null]);
				}
			}
			if (styleOf[tag] || tag === 'p' || tag === 'li') { if (close) flush(); else start(styleOf[tag] || (styled && pStyleOf()) || null); }
			else if (tag === 'div') { if (close) { flush(); fmt.small = 0; } else { start(styled && /mnote/.test(at) ? 'MarginalNote' : null); if (/mnote/.test(at) && !styled) fmt.small = 1; } }
			else if (tag === 'b' || tag === 'strong') fmt.b += close ? -1 : 1;
			else if (tag === 'i' || tag === 'em') fmt.i += close ? -1 : 1;
			else if (tag === 'sup') fmt.sup += close ? -1 : 1;
			else if (tag === 'del' || tag === 's') fmt.strike += close ? -1 : 1;
			else if (tag === 'br') { if (!para) start(null); para.runs.push('<w:r><w:br/></w:r>'); }
			else if (tag === 'table') { flush(); if (close) { body.push('<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/></w:tblPr><w:tblGrid><w:gridCol/><w:gridCol/></w:tblGrid>' + table.join('') + '</w:tbl>'); table = null; } else table = []; }
			else if (tag === 'tr' && table) { if (close) { table.push('<w:tr>' + row.join('') + '</w:tr>'); row = null; } else row = []; }
			else if (tag === 'td' && row) {
				if (close) { flush(); row.push('<w:tc><w:tcPr>' + (span > 1 ? '<w:tcW w:w="5000" w:type="pct"/><w:gridSpan w:val="' + span + '"/>' : '<w:tcW w:w="2500" w:type="pct"/>') + '</w:tcPr>' + (cell.length ? cell.join('') : '<w:p/>') + '</w:tc>'); cell = null; }
				else { flush(); cell = []; span = +((/colspan="(\d+)"/.exec(at) || [])[1] || 1); if (styled && stack.length && stack[stack.length - 1][1]) start(stack[stack.length - 1][1]); }
			}
		}
		flush();
		return body.join('');
	}
	var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
	function docLocale(xml, opts) {
		var DP = (opts && opts.DOMParser) || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		var lang = (opts && opts.lang) || '';
		if (DP && xml) {
			try {
				var root = new DP().parseFromString(xml, 'application/xml').documentElement;
				var divs = all(root, 'div');
				var norm = divs.filter(function(d) { return attr(d, 'type') === 'edition' && attr(d, 'subtype') === 'normalized'; })[0]
					|| divs.filter(function(d) { return attr(d, 'type') === 'edition'; })[0];
				lang = (norm ? langOf(norm, root) : attr(root, 'xml:lang')) || lang;
			} catch (e) {}
		}
		var rawFont = opts && opts.look && opts.look.font ? String(opts.look.font).split(',')[0].replace(/["';{}<]/g, '').trim() : '';
		var fontName = rawFont || 'Gentium Plus';
		var rtl = !!(lang && isRTL(lang));
		return { fontName: fontName, lang: lang, rtl: rtl };
	}
	function docx(xml, opts) {
		opts = opts || {};
		var loc = docLocale(xml, opts);
		var styled = !!opts.design, lay = printDesign(opts), pg = lay.page || {}, bpt = basePt(lay) || 11;
		var size = (P.PAGE_PT || {})[pg.size] || [595.3, 841.9], land = pg.orientation === 'landscape';
		var pw = tw(land ? size[1] : size[0]), ph = tw(land ? size[0] : size[1]);
		var mg = function(k, d) { var v = lenPt(pg[k], bpt); return v != null ? tw(v) : d; };
		var num = pg.pageNumbers, head = dText(pg.runningHead), mirror = !!(pg.marginInner || pg.marginOuter) || num === 'bottom-outer' || num === 'top-outer';
		var field = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>';
		var hf = function(tag, jc, content) { return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:' + tag + ' ' + W + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p><w:pPr><w:jc w:val="' + jc + '"/></w:pPr>' + content + '</w:p></w:' + tag + '>'; };
		var parts = [], refs = '';
		var headText = head ? '<w:r><w:rPr><w:i/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(head) + '</w:t></w:r>' : '';
		var topNum = num === 'top-outer' || num === 'top-center', botNum = num === 'bottom-outer' || num === 'bottom-center';
		var outerJc = function(even) { return even ? 'left' : 'right'; };
		[['default', false], ['even', true]].forEach(function(v) {
			if (!mirror && v[1]) return;
			if (head || topNum) {
				var hc = num === 'top-outer' ? (v[1] ? field + (headText ? '<w:r><w:tab/></w:r>' + headText : '') : headText + (headText ? '<w:r><w:tab/></w:r>' : '') + field) : headText + (num === 'top-center' ? (headText ? '<w:r><w:t xml:space="preserve"> · </w:t></w:r>' : '') + field : '');
				parts.push({ id: 'rIdH' + parts.length, name: 'header' + (parts.length + 1) + '.xml', kind: 'header', type: v[0], data: hf('hdr', num === 'top-outer' ? outerJc(v[1]) : 'center', hc) });
			}
			if (botNum) parts.push({ id: 'rIdF' + parts.length, name: 'footer' + (parts.length + 1) + '.xml', kind: 'footer', type: v[0], data: hf('ftr', num === 'bottom-outer' ? outerJc(v[1]) : 'center', field) });
		});
		parts.forEach(function(x) { refs += '<w:' + x.kind + 'Reference w:type="' + x.type + '" r:id="' + x.id + '"/>'; });
		var sect = '<w:sectPr>' + refs + '<w:pgSz w:w="' + pw + '" w:h="' + ph + '"' + (land ? ' w:orient="landscape"' : '') + '/>'
			+ '<w:pgMar w:top="' + mg('marginTop', 1440) + '" w:right="' + mg('marginOuter', 1440) + '" w:bottom="' + mg('marginBottom', 1440) + '" w:left="' + mg('marginInner', 1440) + '" w:header="708" w:footer="708" w:gutter="0"/>'
			+ '</w:sectPr>';
		var bodyML = wordML(word(xml, opts), styled);
		// two columns from the apparatus on: a continuous section break ends the one-column text before it
		if (+pg.columns === 2) {
			var at = bodyML.search(/<w:p>(?:(?!<\/w:p>).)*?>Apparatus<\/w:t>/);
			if (at < 0) at = bodyML.search(/<w:p>(?:(?!<\/w:p>).)*?>(Commentary|Bibliography)<\/w:t>/);
			if (at >= 0) {
				bodyML = bodyML.slice(0, at) + '<w:p><w:pPr>' + sect + '</w:pPr></w:p>' + bodyML.slice(at);
				sect = sect.replace('<w:pgSz', '<w:type w:val="continuous"/><w:pgSz').replace('</w:sectPr>', '<w:cols w:num="2" w:space="454"/></w:sectPr>');
			}
		}
		var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ' + W + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + bodyML
			+ sect + '</w:body></w:document>';
		// a heading style; the design's run properties come after the defaults, and Word lets the later one win
		var style = function(id, name, size, extra, rx) {
			var r = '<w:b/><w:sz w:val="' + size + '"/>';
			if (rx) { if (/<w:b /.test(rx)) r = r.replace('<w:b/>', ''); if (/<w:sz /.test(rx)) r = r.replace(/<w:sz [^>]*\/>/, ''); }
			var pp = '<w:keepNext/><w:spacing w:before="240" w:after="120"/>' + (extra || '');
			if (/<w:spacing /.test(extra || '')) pp = pp.replace('<w:spacing w:before="240" w:after="120"/>', '');
			if (/<w:keepNext/.test(extra || '')) pp = pp.replace('<w:keepNext/>', '');
			return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
				+ '<w:pPr>' + pp + '</w:pPr><w:rPr>' + r + (rx || '') + '</w:rPr></w:style>';
		};
		var langTag = loc.lang ? '<w:lang w:val="' + xmlEsc(loc.lang) + '"' + (loc.rtl ? ' w:bidi="' + xmlEsc(loc.lang) + '"' : '') + '/>' : '';
		var g = lay.global, fontName = (styled && firstFont(g.font)) || loc.fontName, ethi = styled && firstFont(g.fontEthiopic || g.fontSyriac || g.fontHebrew || g.fontArabic || g.fontCoptic || g.fontGreek);
		var lh = dLine(g.lineHeight), lineAttr = lh && /^\d+(\.\d+)?$/.test(lh) ? Math.round(parseFloat(lh) * 240) : 300;
		// the design's styles, and the built-in defaults its tri-state values override
		var DEF = { verseNum: { bold: true }, sigla: { italic: true }, supplied: { color: '#555555' }, gap: { color: '#555555' }, marginal: { size: '9pt', color: '#555555' } };
		var designStyles = styled ? Object.keys(WSTYLES).filter(function(k) { return k !== 'title' && k !== 'heading'; }).map(function(k) {
			var ws = WSTYLES[k], s = {}, x;
			for (x in DEF[k] || {}) s[x] = DEF[k][x];
			for (x in lay.styles[k] || {}) s[x] = lay.styles[k][x];
			var pr = wProps(s, bpt);
			return '<w:style w:type="' + ws[1] + '" w:customStyle="1" w:styleId="' + ws[0] + '"><w:name w:val="' + ws[0].replace(/([a-z])([A-Z])/g, '$1 $2') + '"/>'
				+ (ws[1] === 'paragraph' ? '<w:basedOn w:val="Normal"/><w:qFormat/>' + (pr.p ? '<w:pPr>' + pr.p + '</w:pPr>' : '') : '<w:qFormat/>') + (pr.r ? '<w:rPr>' + pr.r + '</w:rPr>' : '') + '</w:style>';
		}).join('') : '';
		var headStyle = function(k) { var pr = styled ? wProps(lay.styles[k], bpt) : { r: '', p: '' }; return pr; };
		var tpr = headStyle('title'), hpr = headStyle('heading');
		var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles ' + W + '>'
			+ '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + xmlEsc(fontName) + '" w:hAnsi="' + xmlEsc(fontName) + '" w:cs="' + xmlEsc(ethi || fontName) + '" w:eastAsia="' + xmlEsc(fontName) + '"/><w:sz w:val="' + Math.round(bpt * 2) + '"/><w:szCs w:val="' + Math.round(bpt * 2) + '"/>'
			+ (styled && dColor(g.color) ? '<w:color w:val="' + g.color.slice(1).toUpperCase() + '"/>' : '') + langTag + '</w:rPr></w:rPrDefault>'
			+ '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="' + lineAttr + '" w:lineRule="auto"/>' + (loc.rtl ? '<w:bidi/>' : '') + '</w:pPr></w:pPrDefault></w:docDefaults>'
			+ '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
			+ style('Title', 'Title', 36, tpr.p, tpr.r) + style('Heading1', 'heading 1', 28, '<w:outlineLvl w:val="0"/>' + hpr.p, hpr.r) + style('Heading2', 'heading 2', 24, '<w:outlineLvl w:val="1"/>')
			+ designStyles + '</w:styles>';
		return zip([
			{ name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
				+ '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
				+ '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
				+ '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
				+ parts.map(function(x) { return '<Override PartName="/word/' + x.name + '" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.' + x.kind + '+xml"/>'; }).join('')
				+ (mirror ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' : '') + '</Types>' },
			{ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
			{ name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
				+ parts.map(function(x) { return '<Relationship Id="' + x.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + x.kind + '" Target="' + x.name + '"/>'; }).join('')
				+ (mirror ? '<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : '') + '</Relationships>' },
			{ name: 'word/document.xml', data: doc },
			{ name: 'word/styles.xml', data: styles }
		].concat(parts.map(function(x) { return { name: 'word/' + x.name, data: x.data }; }))
			.concat(mirror ? [{ name: 'word/settings.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings ' + W + '><w:mirrorMargins/>' + (parts.length ? '<w:evenAndOddHeaders/>' : '') + '</w:settings>' }] : []));
	}

	P.word = word; P.latex = latex; P.docx = docx;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
