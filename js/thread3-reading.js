/*
	The reading text in diplomatic layout: the normalized text (editor's
	spelling, accents and punctuation) set line for line as the witness has
	it, page by page, with line numbers in the margin, verse numbers in the
	line, a running head, and the apparatus as lettered notes at the foot of
	each page. The model is a printed text such as Penner and Pass's Isaiah in
	Codex Marchalianus.

	The normalized layer usually carries no line breaks, so the lines come
	from the diplomatic layer: its letters are aligned with the normalized
	text's letters, and each normalized word goes on the line where its first
	letter stands in the witness.

	T3READ.layout(xml, { DOMParser, settings }) → { head, shelf, footer, pages: [{ n, lines: [{ n, html }], notes: [{ mark, html }] }] }
	T3READ.html(xml, opts) → a print-ready HTML document (the browser's "Save as PDF" makes the PDF)
	T3READ.docx(xml, opts) → a Word document (Uint8Array): one section per page, Word's line numbers, lettered footnotes
*/
var T3READ = (function() {

	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function kids(n) { var a = []; for (var c = n.firstChild; c; c = c.nextSibling) a.push(c); return a; }
	function els(n, name) { return kids(n).filter(function(c) { return c.nodeType === 1 && (!name || c.localName === name); }); }
	function all(n, name) { var out = []; (function walk(x) { els(x).forEach(function(c) { if (c.localName === name) out.push(c); walk(c); }); })(n); return out; }
	function first(n, name) { return all(n, name)[0] || null; }
	function attr(n, a) { return n && n.getAttribute ? n.getAttribute(a) || '' : ''; }
	function text(n) { return n ? String(n.textContent || '').replace(/\s+/g, ' ').trim() : ''; }

	var MARK = '\u0001';
	// the reading form of a stretch of TEI, as plain text: expansions and regularisations, brackets for what the editor supplies, verse and page as markers
	function reading(n) {
		if (n.nodeType === 3) return n.nodeValue;
		if (n.nodeType !== 1) return '';
		var k = n.localName, inner = function() { return kids(n).map(reading).join(''); };
		switch (k) {
			case 'note': case 'fw': case 'del': case 'metamark': case 'add': case 'cb': case 'zone': case 'facsimile': return '';
			case 'lb': return attr(n, 'break') === 'no' ? '' : ' ';
			case 'milestone': return attr(n, 'unit') === 'verse' && attr(n, 'n') ? ' ' + MARK + 'V' + attr(n, 'n') + MARK + ' ' : '';
			case 'pb': return ' ' + MARK + 'P' + (attr(n, 'n') || '') + MARK + ' ';
			case 'supplied': return '[' + inner() + ']';
			case 'gap': return '[…]';
			case 'choice':
				var pick = els(n, 'expan')[0] || els(n, 'reg')[0] || els(n, 'corr')[0] || els(n)[0];
				return pick ? reading(pick) : '';
			case 'ab': case 'l': case 'p':
				// a verse given as <ab n> with no milestone inside still starts that verse
				var v = attr(n, 'n') && !all(n, 'milestone').some(function(m) { return attr(m, 'unit') === 'verse'; }) ? ' ' + MARK + 'V' + attr(n, 'n') + MARK + ' ' : '';
				return ' ' + v + inner() + ' ';
			default: return inner();
		}
	}

	// letters only, without accents, in one case, with the scribal letter forms folded to the modern ones
	var FOLD = { 'Ϲ': 'Σ', 'Є': 'Ε', 'Ⲱ': 'Ω', 'П': 'Π', 'Ϻ': 'Μ', 'Ⲁ': 'Α', 'Ⲉ': 'Ε', 'Ⲟ': 'Ο', 'Ⲅ': 'Γ', 'Ⲧ': 'Τ', 'Ⲣ': 'Ρ', 'Ⲕ': 'Κ', 'Ⲛ': 'Ν', 'Ⲓ': 'Ι', 'Ϳ': 'Ι', 'ϴ': 'Θ', 'Ϝ': 'Ϝ' };
	function fold(s) {
		return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
			.replace(/./gu, function(c) { return FOLD[c] || c; }).replace(/[^\p{L}]/gu, '');
	}

	// the normalized text as a stream of pages, verses and words
	function tokens(div) {
		var out = [];
		reading(div).split(/\s+/).forEach(function(t) {
			if (!t) return;
			var m = t.match(new RegExp('^' + MARK + '([VP])(.*)' + MARK + '$'));
			if (m) out.push(m[1] === 'V' ? { verse: m[2] } : { pb: m[2] });
			else out.push({ word: t, letters: fold(t) });
		});
		return out;
	}

	// the witness's lines, from the diplomatic layer: the main text only (marginal notes have their own lines)
	function witnessLines(div) {
		var lines = [], page = '', cur = null;
		(function walk(x) {
			kids(x).forEach(function(c) {
				if (c.nodeType === 3) {
					var f = fold(c.nodeValue);
					if (f) {
						if (!cur) { cur = { page: page, n: '', letters: '' }; lines.push(cur); }
						cur.letters += f;
					}
					return;
				}
				if (c.nodeType !== 1) return;
				var k = c.localName;
				if (k === 'note' || k === 'fw' || k === 'add' || k === 'del' || k === 'metamark' || k === 'gap' || k === 'facsimile') return;
				if (k === 'pb') { page = attr(c, 'n'); cur = null; return; }
				if (k === 'lb') { cur = { page: page, n: attr(c, 'n') || '', letters: '' }; lines.push(cur); return; }
				if (k === 'choice') { var pick = els(c, 'expan')[0] || els(c, 'reg')[0] || els(c, 'corr')[0] || els(c)[0]; if (pick) walk(pick); return; }
				if ((k === 'p' || k === 'l' || k === 'head') && cur && cur.letters) cur = null;
				walk(c);
			});
		})(div);
		return lines.filter(function(l) { return l.letters; });
	}

	/*
		Align two letter strings (edit distance with a traceback) and return,
		for each position in `a`, the position in `b` it lines up with (or -1).
		Each page is aligned on its own, so the table stays small.
	*/
	function align(a, b) {
		var n = a.length, m = b.length, map = new Array(n).fill(-1);
		if (!n || !m) return map;
		if (n * m > 4e7) {   // too long to align letter by letter: spread one over the other
			for (var p = 0; p < n; p++) map[p] = Math.min(m - 1, Math.floor(p * m / n));
			return map;
		}
		var W = m + 1, D = new Uint32Array((n + 1) * W);
		for (var j = 0; j <= m; j++) D[j] = j;
		for (var i = 1; i <= n; i++) {
			D[i * W] = i;
			var ai = a.charCodeAt(i - 1);
			for (j = 1; j <= m; j++) {
				var s = D[(i - 1) * W + j - 1] + (ai === b.charCodeAt(j - 1) ? 0 : 1);
				var d = D[(i - 1) * W + j] + 1, r = D[i * W + j - 1] + 1;
				D[i * W + j] = s < d ? (s < r ? s : r) : (d < r ? d : r);
			}
		}
		i = n; j = m;
		while (i > 0 && j > 0) {
			var here = D[i * W + j];
			if (here === D[(i - 1) * W + j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1)) { map[i - 1] = j - 1; i--; j--; }
			else if (here === D[(i - 1) * W + j] + 1) i--;
			else j--;
		}
		return map;
	}

	// give each word of one page the witness line it starts on
	function placeWords(words, wl) {
		var a = '', owner = [], b = '', lineOf = [];
		words.forEach(function(w, k) { for (var x = 0; x < w.letters.length; x++) owner.push(k); a += w.letters; });
		wl.forEach(function(l, k) { for (var x = 0; x < l.letters.length; x++) lineOf.push(k); b += l.letters; });
		var map = align(a, b), at = 0, last = 0;
		words.forEach(function(w) {
			var line = -1;
			for (var x = 0; x < w.letters.length && line < 0; x++) if (map[at + x] >= 0) line = lineOf[map[at + x]];
			at += w.letters.length;
			// lines run forward only; a word with no letters (a bracket, a gap) stays with the one before
			w.line = line < 0 ? last : Math.max(line, last);
			last = w.line;
		});
	}

	function wits(s) {
		var ids = String(s || '').split(/\s+/).filter(Boolean).map(function(w) { return w.replace(/^#/, ''); });
		// one-letter sigla run together as printed editions set them (QSABZ); longer ones keep their spaces
		return ids.every(function(w) { return w.replace(/[^A-Za-z]/g, '').length <= 1; }) ? ids.join('') : ids.join(' ');
	}
	function plain(n) { return reading(n).replace(new RegExp(MARK + '[^' + MARK + ']*' + MARK, 'g'), ' ').replace(/\s+/g, ' ').trim(); }
	function letterMark(k) { var s = ''; k++; while (k > 0) { k--; s = String.fromCharCode(97 + k % 26) + s; k = Math.floor(k / 26); } return s; }

	function layout(xml, opts) {
		opts = opts || {};
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		var root = new DP().parseFromString(xml, 'application/xml').documentElement;
		var divs = all(root, 'div');
		var div = function(type, sub) { return divs.filter(function(d) { return attr(d, 'type') === type && (!sub || attr(d, 'subtype') === sub); })[0] || null; };
		var st = (opts.settings) || {};
		var title = st.title || text(first(first(root, 'titleStmt') || root, 'title')) || 'Edition';
		var head = st.runningHead || st.short || title.split(/[:(]/)[0].trim();
		var ms = first(root, 'msIdentifier');
		var shelf = st.shelfmark || (ms ? text(els(ms, 'idno')[0] || first(ms, 'idno')) : '');
		var footer = st.license || [st.editor ? '© ' + st.editor : '', st.date || opts.date || ''].filter(Boolean).join(' ');
		// every page says so when an editor has not checked the whole edition
		var open = typeof T3PUB !== 'undefined' && T3PUB.reviewOf ? T3PUB.reviewOf(xml).head : '';
		if (open) footer = [open.replace(/:$/, ''), footer].filter(Boolean).join(' · ');
		var normDiv = div('edition', 'normalized') || div('edition');
		var lang = '';
		for (var c = normDiv; c && c.nodeType === 1 && !lang; c = c.parentNode) lang = attr(c, 'xml:lang');
		if (!lang) {
			var lu = first(root, 'langUsage'), le = lu && els(lu, 'language')[0];
			lang = le ? attr(le, 'ident') : '';
		}
		lang = lang || opts.lang || 'el-GR';
		if (!normDiv) return { head: head, shelf: shelf, footer: footer, title: title, lang: lang, pages: [] };
		var diplDiv = div('edition', 'diplomatic');

		// the words, by page
		var pages = [], page = null, verse = '';
		var startPage = function(n) { page = { n: n, words: [] }; pages.push(page); };
		tokens(normDiv).forEach(function(t) {
			if (t.pb != null) { if (!page || page.words.length) startPage(t.pb); else page.n = t.pb; return; }
			if (!page) startPage('');
			if (t.verse != null) { verse = t.verse; page.words.push({ verse: verse, letters: '' }); return; }
			t.verseOf = verse; page.words.push(t);
		});

		// the lines, from the witness when it has them
		var wl = diplDiv ? witnessLines(diplDiv) : [];
		var wlBy = {};
		wl.forEach(function(l) { (wlBy[l.page] = wlBy[l.page] || []).push(l); });
		var byPage = pages.every(function(p) { return wlBy[p.n]; });
		if (wl.length && !byPage) {   // the pages do not match one for one: align the whole text at once
			var everything = [].concat.apply([], pages.map(function(p) { return p.words; }));
			placeWords(everything, wl);
		}
		pages.forEach(function(p) {
			var lines = byPage ? wlBy[p.n] : wl;
			if (byPage) placeWords(p.words, lines);
			if (!wl.length) {   // no witness lines: one verse to a line
				var k = -1;
				p.words.forEach(function(w) { if (w.verse != null) k++; w.line = Math.max(0, k); });
			}
			// a verse number stands on the line of the word it introduces
			for (var k = p.words.length - 1, next = null; k >= 0; k--) {
				if (p.words[k].verse != null) { if (next != null) p.words[k].line = next; }
				else next = p.words[k].line;
			}
			p.witness = lines;
		});

		// the apparatus, as notes on the last word of each lemma
		var apps = div('apparatus') ? all(div('apparatus'), 'app') : [];
		var allWords = [].concat.apply([], pages.map(function(p) { return p.words; }));
		apps.forEach(function(a) {
			var loc = attr(a, 'loc') || attr(a, 'n') || ((attr(a, 'from') || '').match(/(\d+[.:]\d+[a-z]?)\s*$/) || [])[1] || '';
			loc = loc.replace(/^#?.*?(\d+)[.](\d+[a-z]?)$/, '$1:$2');
			var lem = els(a, 'lem')[0], lemText = lem ? plain(lem) : '';
			var lemWords = lemText.split(/\s+/).map(fold).filter(Boolean);
			var inVerse = allWords.filter(function(w) { return w.word && w.verseOf === loc; });
			var target = null;
			if (lemWords.length) {
				for (var i = 0; i + lemWords.length <= inVerse.length && !target; i++) {
					if (lemWords.every(function(lw, k) { return inVerse[i + k].letters === lw; })) target = inVerse[i + lemWords.length - 1];
				}
			}
			target = target || inVerse[inVerse.length - 1] || allWords.filter(function(w) { return w.word; }).slice(-1)[0];
			if (!target) return;
			var parts = [lem ? '<span class="lem">' + esc(lemText) + '</span> <span class="wit">' + esc(wits(attr(lem, 'wit'))) + '</span>' : ''];
			els(a, 'rdg').forEach(function(r) {
				var body = plain(r);
				parts.push((body ? esc(body) : '<i>om.</i>') + ' <span class="wit">' + esc(wits(attr(r, 'wit'))) + '</span>');
			});
			(target.notes = target.notes || []).push(parts.filter(Boolean).join('; '));
		});

		// set each page: lines numbered from 1, notes lettered from a
		var lastChapter = '';
		return {
			title: title, head: head, shelf: shelf, footer: footer, lang: lang,
			pages: pages.map(function(p) {
				var lines = [], notes = [], cur = null;
				p.words.forEach(function(w) {
					if (!cur || cur.at !== w.line) { cur = { at: w.line, n: lines.length + 1, parts: [] }; lines.push(cur); }
					if (w.verse != null) {
						var m = String(w.verse).match(/^(\d+)[.:](.+)$/), ch = m ? m[1] : '', vs = m ? m[2] : w.verse;
						var bits = [];
						if (ch && ch !== lastChapter) { bits.push({ chapter: ch }); lastChapter = ch; if (vs !== '1') bits.push({ verse: vs }); }
						else bits.push({ verse: vs });
						cur.parts.push.apply(cur.parts, bits);
						return;
					}
					var marks = (w.notes || []).map(function(h) { var mk = letterMark(notes.length); notes.push({ mark: mk, html: h }); return mk; });
					cur.parts.push({ word: w.word, marks: marks });
				});
				lines.forEach(function(l) {
					var html = '', pending = '';
					l.parts.forEach(function(x) {
						if (x.chapter) pending += '<b class="ch">' + esc(x.chapter) + '</b>' + ' ';
						else if (x.verse) pending += '<sup class="vn">' + esc(x.verse) + '</sup>';
						else { html += (html ? ' ' : '') + pending + esc(x.word) + x.marks.map(function(mk) { return '<sup class="fm">' + mk + '</sup>'; }).join(''); pending = ''; }
					});
					l.html = html + (pending ? ' ' + pending : '');
				});
				return { n: p.n, lines: lines.map(function(l) { return { n: l.n, html: l.html, parts: l.parts }; }), notes: notes };
			})
		};
	}

	var CSS = '@page{size:A4;margin:18mm 20mm 16mm 26mm}'
		+ 'body{font:12pt/1.5 "Gentium Plus","Noto Serif",Georgia,serif;color:#111;margin:0;background:#fff}'
		+ '.page{position:relative;max-width:150mm;margin:0 auto 12mm;padding-left:12mm;break-after:page;page-break-after:always}'
		+ '.page:last-child{break-after:auto;page-break-after:auto}'
		+ '.rh{display:flex;justify-content:space-between;font-size:9.5pt;letter-spacing:.06em;margin-bottom:6mm;color:#333}'
		+ '.rh .t{text-transform:uppercase}'
		+ 'ol.lines{list-style:none;margin:0;padding:0}'
		+ 'ol.lines li{position:relative;white-space:nowrap}'
		+ '.lno{position:absolute;left:-12mm;width:8mm;text-align:right;font-size:9pt;color:#555;top:.25em}'
		+ 'sup{font-size:.62em;line-height:0}'
		+ 'sup.vn{color:#444;margin-right:.08em}'
		+ 'sup.fm{font-style:italic;margin-left:.05em}'
		+ 'b.ch{font-weight:700}'
		+ '.notes{margin-top:8mm;border-top:.5pt solid #888;padding-top:2mm;column-count:2;column-gap:8mm;font-size:9pt;line-height:1.35}'
		+ '.notes p{margin:0 0 1mm;break-inside:avoid}'
		+ '.notes .wit{font-style:normal;color:#333}'
		+ '.foot{margin-top:5mm;text-align:center;font-size:9pt;color:#444}'
		+ '@media screen{body{background:#eee;padding:10mm 0}.page{background:#fff;padding:14mm 16mm 10mm 28mm;box-shadow:0 1px 4px rgba(0,0,0,.2)}}';

	// the publication design's print layer, reduced to what this page has: body font, size, colour, line height, page
	function designBits(opts) {
		var P = typeof T3PUB !== 'undefined' ? T3PUB : null;
		if (!opts || !opts.design || !P || !P.designLayer) return null;
		var lay = P.designLayer(opts.design, 'print'), g = lay.global || {}, pg = lay.page || {};
		var font = String(g.font || '').replace(/[;{}<>]/g, '').trim();
		var pt = P.lenPt(g.size, 12), color = /^#[0-9a-f]{6}$/i.test(g.color || '') ? g.color : '';
		var lh = /^\d+(\.\d+)?$/.test(String(g.lineHeight || '')) ? String(g.lineHeight) : '';
		var size = (P.PAGE_PT || {})[pg.size], land = pg.orientation === 'landscape';
		var len = function(v) { return /^\d+(\.\d+)?(pt|mm|cm|in)$/.test(String(v || '')) ? String(v) : ''; };
		return { font: font, pt: pt, color: color, lh: lh, w: size ? (land ? size[1] : size[0]) : 0, h: size ? (land ? size[0] : size[1]) : 0,
			top: len(pg.marginTop), bottom: len(pg.marginBottom), inner: len(pg.marginInner), outer: len(pg.marginOuter) };
	}
	function designCSS(d) {
		if (!d) return '';
		var b = [];
		if (d.font) b.push('font-family:' + d.font);
		if (d.pt) b.push('font-size:' + +d.pt.toFixed(2) + 'pt');
		if (d.lh) b.push('line-height:' + d.lh);
		if (d.color) b.push('color:' + d.color);
		var css = b.length ? 'body{' + b.join(';') + '}' : '';
		var pgc = [];
		if (d.w) pgc.push('size:' + d.w + 'pt ' + d.h + 'pt');
		if (d.top) pgc.push('margin-top:' + d.top); if (d.bottom) pgc.push('margin-bottom:' + d.bottom);
		if (pgc.length) css += '@page{' + pgc.join(';') + '}';
		if (d.inner || d.outer) css += '@page :left{' + (d.outer ? 'margin-left:' + d.outer : '') + (d.inner && d.outer ? ';' : '') + (d.inner ? 'margin-right:' + d.inner : '') + '}'
			+ '@page :right{' + (d.inner ? 'margin-left:' + d.inner : '') + (d.inner && d.outer ? ';' : '') + (d.outer ? 'margin-right:' + d.outer : '') + '}';
		return css;
	}

	function html(xml, opts) {
		var L = layout(xml, opts);
		var body = L.pages.map(function(p) {
			return '<section class="page"><div class="rh"><span class="t">' + esc(L.head) + '</span><span class="pg">' + esc(p.n) + '</span><span class="sh">' + esc(L.shelf) + '</span></div>'
				+ '<ol class="lines" lang="' + esc(L.lang) + '">' + p.lines.map(function(l) { return '<li><span class="lno">' + l.n + '</span>' + l.html + '</li>'; }).join('') + '</ol>'
				+ (p.notes.length ? '<div class="notes">' + p.notes.map(function(x) { return '<p><sup class="fm">' + x.mark + '</sup> ' + x.html + '</p>'; }).join('') + '</div>' : '')
				+ (L.footer ? '<div class="foot">' + esc(L.footer) + '</div>' : '')
				+ '</section>';
		}).join('\n');
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
			+ '<title>' + esc(L.title) + ' — reading text</title><style>' + CSS + designCSS(designBits(opts)) + '</style></head><body>\n' + body + '\n</body></html>\n';
	}

	/*
		Word: each page of the witness is a section, so Word's own line numbers
		restart on it and its footnotes are lettered afresh. The running head
		of each section carries that page's number.
	*/
	function xe(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
	function strip(h) { return String(h).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }
	function run(t, pr) { return '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xe(t) + '</w:t></w:r>'; }
	// a note's HTML (lemma, sigla, italic om.) as Word runs
	function noteRuns(h) {
		var out = [], re = /<(\/?)(i|span)([^>]*)>|([^<]+)/g, m, it = 0, wit = 0;
		while ((m = re.exec(h))) {
			if (m[4]) { out.push(run(strip(m[4]), (it ? '<w:i/>' : '') + (wit ? '<w:color w:val="333333"/>' : ''))); continue; }
			if (m[2] === 'i') it += m[1] ? -1 : 1;
			else if (/wit/.test(m[3])) wit = 1; else if (m[1]) wit = 0;
		}
		return out.join('');
	}
	var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
	var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
	function docx(xml, opts) {
		opts = opts || {};
		var L = layout(xml, opts), fn = [], body = [], headers = [];
		var rawFont = opts.look && opts.look.font ? String(opts.look.font).split(',')[0].replace(/["';{}<]/g, '').trim() : '';
		var DB = designBits(opts), dFont = DB && DB.font ? DB.font.split(',')[0].replace(/["']/g, '').trim() : '';
		var fontName = dFont || rawFont || 'Gentium Plus';
		var halfPts = DB && DB.pt ? Math.round(DB.pt * 2) : 24;
		var lang = L.lang || 'el-GR';
		var rtl = typeof T3ED !== 'undefined' && T3ED.textDir ? T3ED.textDir(lang) === 'rtl' : /^(hbo|heb|he|arc|syc|syr|ara|arb|ar|fas|per|fa|urd|ur)(-|$)/i.test(lang);
		L.pages.forEach(function(p, pi) {
			var queue = p.notes.slice();
			p.lines.forEach(function(l) {
				var runs = [], first = true;
				l.parts.forEach(function(x) {
					if (x.chapter) runs.push(run(x.chapter + ' ', '<w:b/>'));
					else if (x.verse) runs.push(run(x.verse, '<w:vertAlign w:val="superscript"/><w:color w:val="444444"/>'));
					else {
						runs.push(run((first ? '' : ' ') + x.word));
						first = false;
						x.marks.forEach(function() {
							var note = queue.shift(), id = fn.length + 1;
							fn.push('<w:footnote w:id="' + id + '"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>' + run(' ') + noteRuns(note.html) + '</w:p></w:footnote>');
							runs.push('<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="' + id + '"/></w:r>');
						});
					}
				});
				// a verse number opens the line before its first word: keep a space before it when it follows a word
				var joined = runs.join('').replace(/(<\/w:r>)(<w:r><w:rPr>(?:<w:b\/>|<w:vertAlign))/g, function(m0, a, b) { return a + run(' ') + b; });
				body.push('<w:p><w:pPr><w:pStyle w:val="Line"/></w:pPr>' + joined + '</w:p>');
			});
			var hid = 'rIdH' + (pi + 1);
			headers.push({ id: hid, name: 'header' + (pi + 1) + '.xml', data: X + '<w:hdr ' + W + '><w:p><w:pPr><w:pStyle w:val="Header"/><w:tabs><w:tab w:val="center" w:pos="4513"/><w:tab w:val="right" w:pos="9026"/></w:tabs></w:pPr>'
				+ run(String(L.head).toUpperCase()) + '<w:r><w:tab/></w:r>' + run(p.n) + '<w:r><w:tab/></w:r>' + run(L.shelf) + '</w:p></w:hdr>' });
			var last = pi === L.pages.length - 1;
			var sect = '<w:sectPr><w:headerReference w:type="default" r:id="' + hid + '"/><w:footerReference w:type="default" r:id="rIdF"/>'
				+ '<w:footnotePr><w:numFmt w:val="lowerLetter"/><w:numRestart w:val="eachSect"/></w:footnotePr>'
				+ '<w:type w:val="nextPage"/><w:pgSz w:w="' + (DB && DB.w ? Math.round(DB.w * 20) : 11906) + '" w:h="' + (DB && DB.h ? Math.round(DB.h * 20) : 16838) + '"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1200" w:left="1700" w:header="600" w:footer="500" w:gutter="0"/>'
				+ '<w:lnNumType w:countBy="1" w:distance="400" w:restart="newSection"/></w:sectPr>';
			if (last) body.push(sect);
			else body.push('<w:p><w:pPr>' + sect + '</w:pPr></w:p>');
		});
		var doc = X + '<w:document ' + W + '><w:body>' + body.join('') + '</w:body></w:document>';
		var footnotes = X + '<w:footnotes ' + W + '><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>' + fn.join('') + '</w:footnotes>';
		var footer = X + '<w:ftr ' + W + '><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr>' + run(L.footer || '') + '</w:p></w:ftr>';
		var pst = function(id, name, ppr, rpr, extra) { return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/>' + (extra || '') + '<w:pPr>' + ppr + '</w:pPr><w:rPr>' + rpr + '</w:rPr></w:style>'; };
		var styles = X + '<w:styles ' + W + '>'
			+ '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + xe(fontName) + '" w:hAnsi="' + xe(fontName) + '" w:cs="' + xe(fontName) + '" w:eastAsia="' + xe(fontName) + '"/>' + (DB && DB.color ? '<w:color w:val="' + DB.color.slice(1).toUpperCase() + '"/>' : '') + '<w:sz w:val="' + halfPts + '"/><w:lang w:val="' + xe(lang) + '"' + (rtl ? ' w:bidi="' + xe(lang) + '"' : '') + '/></w:rPr></w:rPrDefault>'
			+ '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="300" w:lineRule="auto"/>' + (rtl ? '<w:bidi/>' : '') + '</w:pPr></w:pPrDefault></w:docDefaults>'
			+ '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
			+ pst('Line', 'Text line', '<w:keepLines/>', '', '<w:qFormat/>')
			+ pst('Header', 'header', '<w:spacing w:after="240"/><w:suppressLineNumbers/>', '<w:sz w:val="19"/><w:spacing w:val="10"/>')
			+ pst('Footer', 'footer', '<w:suppressLineNumbers/>', '<w:sz w:val="18"/>')
			+ pst('FootnoteText', 'footnote text', '<w:spacing w:line="240" w:lineRule="auto"/><w:suppressLineNumbers/>', '<w:sz w:val="18"/>')
			+ '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:i/><w:vertAlign w:val="superscript"/></w:rPr></w:style>'
			+ '<w:style w:type="character" w:styleId="LineNumber"><w:name w:val="line number"/><w:rPr><w:sz w:val="18"/><w:color w:val="555555"/></w:rPr></w:style>'
			+ '</w:styles>';
		var rels = headers.map(function(h) { return '<Relationship Id="' + h.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="' + h.name + '"/>'; }).join('');
		return T3PUB.zip([
			{ name: '[Content_Types].xml', data: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
				+ '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
				+ '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
				+ '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
				+ '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>'
				+ '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
				+ headers.map(function(h) { return '<Override PartName="/word/' + h.name + '" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'; }).join('')
				+ '</Types>' },
			{ name: '_rels/.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
			{ name: 'word/_rels/document.xml.rels', data: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
				+ '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
				+ '<Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>'
				+ '<Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
				+ rels + '</Relationships>' },
			{ name: 'word/document.xml', data: doc },
			{ name: 'word/styles.xml', data: styles },
			{ name: 'word/footnotes.xml', data: footnotes },
			{ name: 'word/footer1.xml', data: footer }
		].concat(headers.map(function(h) { return { name: 'word/' + h.name, data: h.data }; })));
	}

	return { layout: layout, html: html, docx: docx, fold: fold, align: align };
})();

if (typeof module !== 'undefined') module.exports = T3READ;
