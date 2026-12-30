/*
	edition/layout.js - OCR/HTR layout import (PAGE XML, ALTO, hOCR) and
	IIIF manifests, facsimile zones and annotation lists. Part of T3ED.
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var attr = E.attr, inner = E.inner, xmlEsc = E.xmlEsc, unent = E.unent, elements = E.elements, findElement = E.findElement;
	var approvedWork = late('approvedWork');

	/*
		OCR and HTR layout files (PAGE XML from Transkribus, eScriptorium or
		Aletheia; ALTO; hOCR from Tesseract or archive.org) become a bare TEI
		transcription: a <facsimile> with a zone per line, and a body of <pb/>
		and <lb/> pointing at them, in the file's reading order. readTEI then
		takes it as it would any diplomatic transcription. Null when the file is
		none of these.
	*/
	var LAYOUT_FORMATS = { page: 'PAGE XML', alto: 'ALTO', hocr: 'hOCR' };
	function layoutFormat(xml) {
		if (/<(\w+:)?PcGts\b/.test(xml)) return 'page';
		if (/<(\w+:)?alto\b/.test(xml)) return 'alto';
		if (/class=["'][^"']*\bocr_page\b/.test(xml)) return 'hocr';
		return null;
	}
	function boxOfPoints(points) {
		var xs = [], ys = [];
		String(points || '').trim().split(/\s+/).forEach(function(p) { var c = p.split(','); if (c.length === 2) { xs.push(+c[0]); ys.push(+c[1]); } });
		if (!xs.length) return null;
		return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
	}

	// "x,y x,y" from PAGE ("x,y x,y") or ALTO ("x,y x,y" or "x y x y"); null when there are fewer than two points
	function normPoints(p) {
		var n = String(p || '').trim().split(/[\s,]+/).map(Number);
		if (n.length < 4 || n.length % 2 || n.some(isNaN)) return null;
		var out = [];
		for (var i = 0; i < n.length; i += 2) out.push(Math.round(n[i]) + ',' + Math.round(n[i + 1]));
		return out.join(' ');
	}

	/*
		A region's role, so paratext stays out of the transcription's line text:
		PAGE TextRegion @type or its SegmOnto @custom structure type, ALTO
		TextBlock @TYPE or the label of its <OtherTag>, hOCR line classes.
		Anything not listed is 'other': kept, but flagged rather than dropped.
	*/
	var ROLE_OF = [
		[/^(runningtitle|runningtitlezone|runninghead|header|pageheader)$/, 'header'],
		[/^(pagenumber|numberingzone|folio|folionumber|signaturemark|signaturezone)$/, 'pageNum'],
		[/^(catchword|catchwords)$/, 'catchword'],
		[/^(marginalia|margintextzone|margin|margintext|marginnote|gloss|glosses)$/, 'margin'],
		[/^(apparatus|apparatuszone|apparatusline|criticalapparatus)$/, 'apparatus'],
		[/^(interlinear|interlinearzone|interlineargloss|addition|add)$/, 'above'],
		[/^(dropcapital|dropcapitalzone|dropcap|initial|initialzone|initials)$/, 'dropcap'],
		[/^(footer|pagefooter|footerzone|runningfooter)$/, 'footer'],
		[/^(caption|captionzone|captiontextzone|textfloat|floating)$/, 'caption'],
		[/^(mainzone|main|body|text|paragraph|paragraphs|heading|headingline|headingzone|list|table|tablezone|quote|verse|verses|column)$/, 'main']
	];
	function roleOf(raw) {
		var t = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
		if (!t) return 'main';
		for (var i = 0; i < ROLE_OF.length; i++) if (ROLE_OF[i][0].test(t)) return ROLE_OF[i][1];
		return 'other';
	}
	// PAGE @custom: "readingOrder {index:1;} structure {type:MarginTextZone;}"
	function segmontoOf(attrs) {
		var m = /structure\s*\{[^}]*\btype\s*:\s*([A-Za-z]+)/.exec(attrs || '');
		return m ? m[1] : null;
	}
	// a confidence as 0-1: ALTO and PAGE give 0-1, hOCR a percentage
	function numConf(c) {
		if (c == null || c === '') return null;
		var v = +String(c).replace('%', '').replace(',', '.');
		if (isNaN(v)) return null;
		return v > 1.5 ? Math.round(Math.max(0, Math.min(100, v))) / 100 : v;
	}
	function confOf(attrs) {
		var c = attr(attrs, 'conf');
		if (c == null) c = attr(attrs, 'WC');
		if (c == null) c = attr(attrs, 'x_wconf');
		return numConf(c);
	}
	function meanConf(words) {
		var s = 0, n = 0;
		(words || []).forEach(function(w) { if (w.conf != null) { s += w.conf; n++; } });
		return n ? Math.round(s / n * 100) / 100 : null;
	}
	function readPAGEWords(l) {
		var out = [];
		elements(l, 'Word').forEach(function(w) {
			var c = w.match(/<(?:(\w+):)?Coords\b[^>]*>/);
			var u = w.match(/<(?:(\w+):)?Unicode>([\s\S]*?)<\/(?:\1:)?Unicode>/);
			var conf = null;
			(w.match(/<(?:(\w+):)?TextEquiv\b[^>]*>/g) || []).forEach(function(t) { if (conf == null) conf = confOf(t); });
			var text = u ? unent(u[2]).trim() : '';
			if (!text) return;
			out.push({ text: text, box: c ? boxOfPoints(normPoints(attr(c[0], 'points'))) : null, conf: conf });
		});
		return out;
	}

	// { pages: [{ image, width, height, lines: [{ text, box, points, baseline, role, conf, words }] }] }
	function readPAGE(xml) {
		return elements(xml, 'Page').map(function(pg) {
			var a = pg.match(/^<[^>]*>/)[0];
			var regions = elements(pg, 'TextRegion');
			// regions listed in ReadingOrder come first, in that order
			var order = {};
			(pg.match(/<(?:(\w+):)?RegionRef(?:Indexed)?\b[^>]*>/g) || []).forEach(function(r, i) {
				var idx = attr(r, 'index');
				order[attr(r, 'regionRef')] = idx != null ? +idx : i;
			});
			regions = regions.map(function(r, i) { var id = attr(r.match(/^<[^>]*>/)[0], 'id'); return { r: r, k: id in order ? order[id] : 1e6 + i }; })
				.sort(function(x, y) { return x.k - y.k; }).map(function(x) { return x.r; });
			var lines = [];
			regions.forEach(function(r) {
				var ra = r.match(/^<[^>]*>/)[0];
				var role = roleOf(segmontoOf(ra) || attr(ra, 'type'));
				elements(r.replace(/^<[^>]*>/, ''), 'TextLine').forEach(function(l) {
					var own = l.replace(/<((?:\w+:)?Word)\b[\s\S]*?<\/\1>/g, '');
					var u = own.match(/<(?:(\w+):)?Unicode>([\s\S]*?)<\/(?:\1:)?Unicode>/);
					var text = u ? unent(u[2]) : (l.match(/<(?:(\w+):)?Unicode>([\s\S]*?)<\/(?:\1:)?Unicode>/g) || []).map(function(w) { return unent(w.replace(/<[^>]+>/g, '')); }).join(' ');
					var c = own.match(/<(?:(\w+):)?Coords\b[^>]*>/), bl = own.match(/<(?:(\w+):)?Baseline\b[^>]*>/);
					var pts = c ? normPoints(attr(c[0], 'points')) : null;
					var words = readPAGEWords(l), conf = null;
					(own.match(/<(?:(\w+):)?TextEquiv\b[^>]*>/g) || []).forEach(function(t) { if (conf == null) conf = confOf(t); });
					lines.push({ text: text.trim(), box: c ? boxOfPoints(pts) : null, points: pts, baseline: bl ? normPoints(attr(bl[0], 'points')) : null,
						role: role, conf: conf != null ? conf : meanConf(words), words: words });
				});
			});
			return { image: attr(a, 'imageFilename'), width: +attr(a, 'imageWidth') || null, height: +attr(a, 'imageHeight') || null, lines: lines };
		});
	}
	function readALTO(xml) {
		var file = (xml.match(/<(?:(\w+):)?fileName>([^<]*)</) || [])[2];
		// <OtherTag ID="BT1" LABEL="heading"/> names the block types some tools write
		var tags = {};
		(xml.match(/<(?:(\w+):)?OtherTag\b[^>]*>/g) || []).forEach(function(t) {
			var id = attr(t, 'ID'), lab = attr(t, 'LABEL') || attr(t, 'DESCRIPTION');
			if (id && lab) tags[id] = lab;
		});
		return elements(xml, 'Page').map(function(pg) {
			var a = pg.match(/^<[^>]*>/)[0], lines = [];
			var blocks = elements(pg, 'TextBlock');
			(blocks.length ? blocks : [pg]).forEach(function(b) {
				var role = roleOf(tags[attr(b.match(/^<[^>]*>/)[0], 'TYPE')] || attr(b.match(/^<[^>]*>/)[0], 'TYPE'));
				elements(b, 'TextLine').forEach(function(l) {
					var la = l.match(/^<[^>]*>/)[0], text = '', words = [];
					(l.match(/<(?:(\w+):)?(String|SP|HYP)\b[^>]*>/g) || []).forEach(function(t) {
						var m = /^<(?:(\w+):)?(String|SP|HYP)\b/.exec(t), kind = m ? m[2] : 'String';
						if (kind === 'SP') { text += ' '; return; }
						var content = unent(attr(t, 'CONTENT') || (kind === 'HYP' ? '-' : ''));
						// a hyphen joins the word it splits; a String starts a new one
						text += kind === 'HYP' ? content : (text && !/\s$/.test(text) ? ' ' : '') + content;
						var x2 = +attr(t, 'HPOS'), y2 = +attr(t, 'VPOS'), w2 = +attr(t, 'WIDTH'), h2 = +attr(t, 'HEIGHT');
						words.push({ text: content, box: isNaN(x2 + y2 + w2 + h2) ? null : [x2, y2, x2 + w2, y2 + h2], conf: confOf(t) });
					});
					var x = +attr(la, 'HPOS'), y = +attr(la, 'VPOS'), w = +attr(la, 'WIDTH'), h = +attr(la, 'HEIGHT');
					var poly = l.match(/<(?:(\w+):)?Polygon\b[^>]*>/), pts = poly ? normPoints(attr(poly[0], 'POINTS')) : null;
					var conf = confOf(la);
					lines.push({ text: text.replace(/\s+/g, ' ').trim(), box: isNaN(x + y + w + h) ? (pts ? boxOfPoints(pts) : null) : [x, y, x + w, y + h],
						points: pts, baseline: normPoints(attr(la, 'BASELINE')), role: role, conf: conf != null ? conf : meanConf(words), words: words });
				});
			});
			return { image: file || null, width: +attr(a, 'WIDTH') || null, height: +attr(a, 'HEIGHT') || null, lines: lines };
		});
	}
	function readHOCR(xml) {
		var title = function(el, key) { var q = /\btitle\s*=\s*("([^"]*)"|'([^']*)')/.exec(el.match(/^<[^>]*>/)[0]), t = unent(q ? (q[2] != null ? q[2] : q[3]) : ''), m = new RegExp('\\b' + key + '\\s+("[^"]*"|[^;]+)').exec(t); return m ? m[1].replace(/^"|"$/g, '').trim() : null; };
		var classes = function(el) { var q = /class\s*=\s*["']([^"']*)["']/.exec(el.match(/^<[^>]*>/)[0]); return q ? q[1] : ''; };
		var LINE = 'ocr_line|ocrx_line|ocr_header|ocr_footer|ocr_caption|ocr_textfloat|ocr_marginalia|ocr_heading';
		return elements(xml, 'div').filter(function(d) { return /\bocr_page\b/.test(classes(d)); }).map(function(pg) {
			var bb = (title(pg, 'bbox') || '').split(/\s+/).map(Number), lines = [];
			// hOCR writes these as block divs or as spans: take both, in document order
			var found = [], cur = { span: 0, div: 0 };
			['span', 'div'].forEach(function(tag) {
				elements(pg, tag).forEach(function(el) {
					var at = pg.indexOf(el, cur[tag]);
					if (at < 0) at = pg.indexOf(el);
					cur[tag] = at + 1;
					var cls = classes(el);
					if (/\bocr_page\b/.test(cls) || !new RegExp('\\b(' + LINE + ')\\b').test(cls)) return;
					found.push({ at: at, el: el, cls: cls });
				});
			});
			found.sort(function(a, b) { return a.at - b.at; });
			found.forEach(function(c) {
				var l = c.el, cls = c.cls;
				var role = /\bocr_header\b/.test(cls) ? 'header' : /\bocr_footer\b/.test(cls) ? 'footer'
					: /\b(ocr_caption|ocr_textfloat|ocr_marginalia)\b/.test(cls) ? 'caption' : 'main';
				var words = [];
				// the line's own opening tag must not be matched as a word span
				var innerL = l.slice(l.indexOf('>') + 1);
				(innerL.match(/<span\b[^>]*>[\s\S]*?<\/span>/g) || []).forEach(function(w) {
					if (!/\bocrx_word\b/.test(classes(w))) return;
					var wb = (title(w, 'bbox') || '').split(/\s+/).map(Number);
					words.push({ text: unent(w.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(), box: wb.length === 4 && !wb.some(isNaN) ? wb : null, conf: numConf(title(w, 'x_wconf')) });
				});
				var b = (title(l, 'bbox') || '').split(/\s+/).map(Number), conf = numConf(title(l, 'x_wconf'));
				lines.push({ text: unent(l.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(), box: b.length === 4 && !b.some(isNaN) ? b : null,
					role: role, conf: conf != null ? conf : meanConf(words), words: words });
			});
			return { image: title(pg, 'image'), width: bb.length === 4 ? bb[2] : null, height: bb.length === 4 ? bb[3] : null, lines: lines };
		});
	}

	// below this, a word read by OCR/HTR is a doubtful reading (0-1)
	var LOW_CONF = 0.7;
	var PAR_LABEL = { header: 'running head', footer: 'footer', pageNum: 'page number', margin: 'marginal note', apparatus: 'apparatus line', catchword: 'catchword', caption: 'caption', above: 'interlinear addition', other: 'unidentified region' };

	/*
		Layout XML becomes a transcription with three safeguards the raw file
		cannot carry:

		- Paratext (running heads, page numbers, marginalia, a printed
		  edition's apparatus, catchwords, captions, interlinear additions) is written at the HEAD OF ITS PAGE,
		  before the first <lb/>. No <lb/> segment's text holds it, so line
		  counts and collation see the body text only.
		- Word boxes become <zone type="word"> inside the line's zone, and the
		  words that have one are wrapped in <w facs="#…"> so a doubtful word
		  can be panned to on the image.
		- Confidences under lowConf (default 0.70) mark the word @cert="low"
		  and add <certainty degree="…"/> after the page's lines, so Reread
		  can list the doubtful words worst first.

		opts.words: 'auto' (default) wraps words when the file carries word
		confidences, 'all' when it carries word boxes, 'none' never.
	*/
	/*
		A recognition program may find one written line in two or three pieces.
		Rejoin pieces that meet end to end along the slope of the page's lines.
		Average heights will not do: on a sloping line the left piece can lie
		nearer the line below than its own other half. Columns also have ends that
		meet, so pieces are joined only where the lines above and below run
		unbroken across the gap. Returns { lines, joined }.
	*/
	var RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g;
	function median(a) { var b = a.slice().sort(function(x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; }
	function pairsOf(points) { return String(points).split(' ').map(function(p) { return p.split(',').map(Number); }); }
	function pointsText(ps) { return ps.map(function(p) { return p.join(','); }).join(' '); }
	function hull(ps) {
		ps = ps.slice().sort(function(a, b) { return a[0] - b[0] || a[1] - b[1]; });
		function half(list) {
			var h = [];
			list.forEach(function(p) {
				while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop();
				h.push(p);
			});
			return h.slice(0, -1);
		}
		return half(ps).concat(half(ps.slice().reverse()));
	}
	function joinPieces(lines) {
		var out = lines.slice(), joined = 0;
		function ends(l) {
			if (l.baseline) { var b = pairsOf(l.baseline).sort(function(p, q) { return p[0] - q[0]; }); return [b[0], b[b.length - 1]]; }
			var y = (l.box[1] + l.box[3]) / 2;
			return [[l.box[0], y], [l.box[2], y]];
		}
		function items() { return out.filter(function(l) { return l.role === 'main' && l.box; }).map(function(l) { var e = ends(l); return { l: l, a: e[0], b: e[1], w: e[1][0] - e[0][0] }; }); }
		var all = items();
		if (all.length < 5) return { lines: out, joined: 0 };
		var widest = Math.max.apply(null, all.map(function(p) { return p.w; })), full = all.filter(function(p) { return p.w > widest * 0.6; });
		if (full.length < 4) return { lines: out, joined: 0 };
		var slope = median(full.map(function(p) { return (p.b[1] - p.a[1]) / p.w; }));
		function level(p, x) { return p.a[1] + (x - p.a[0]) * (p.w > 0 ? (p.b[1] - p.a[1]) / p.w : slope); }
		function level0(p) { return p.a[1] - slope * p.a[0]; }
		var hs = full.map(level0).sort(function(x, y) { return x - y; }), steps = [];
		hs.forEach(function(h, i) { if (i && h - hs[i - 1] > 4) steps.push(h - hs[i - 1]); });
		if (!steps.length) return { lines: out, joined: 0 };
		var space = median(steps);
		function bridged(p, q, all) {
			var x = (p.b[0] + q.a[0]) / 2, y = (p.b[1] + q.a[1]) / 2, near = all.filter(function(r) {
				return r !== p && r !== q && r.a[0] < p.b[0] - space && r.b[0] > q.a[0] + space;
			}).map(function(r) { return (level(r, x) - y) / space; });
			function count(from, to) { return near.filter(function(d) { return d > from && d < to; }).length; }
			// a top or bottom line has neighbours on one side only: ask for two
			return count(-1.6, -0.5) && count(0.5, 1.6) || count(-2.6, -0.5) >= 2 && !all.some(below) || count(0.5, 2.6) >= 2 && !all.some(above);
			function off(r) { return r === p || r === q || r.b[0] < p.a[0] || r.a[0] > q.b[0] ? 0 : (level(r, Math.max(r.a[0], Math.min(r.b[0], x))) - y) / space; }
			function below(r) { return off(r) > 0.5; }
			function above(r) { return off(r) < -0.5; }
		}
		for (var again = true; again;) {
			again = false; all = items();
			var best = null;
			all.forEach(function(p) { all.forEach(function(q) {
				var gap = q.a[0] - p.b[0];
				if (p === q || p.a[0] >= q.a[0] || p.b[0] >= q.b[0] || gap < -space || gap > 2 * space) return;
				var step = Math.abs(q.a[1] - p.b[1] - slope * gap);
				if (step < 0.4 * space && (!best || step < best.step) && bridged(p, q, all)) best = { p: p, q: q, step: step };
			}); });
			if (!best) break;
			var left = best.p.l, right = best.q.l, letters = (left.text + right.text).match(/\p{L}/gu) || [], rtl = ((left.text + right.text).match(RTL) || []).length > letters.length / 2;
			var one = rtl ? right : left, two = rtl ? left : right, words = (one.words || []).concat(two.words || []);
			var whole = Object.assign({}, one, {
				text: one.text + ' ' + two.text, words: words,
				box: [Math.min(left.box[0], right.box[0]), Math.min(left.box[1], right.box[1]), Math.max(left.box[2], right.box[2]), Math.max(left.box[3], right.box[3])],
				points: left.points && right.points ? pointsText(hull(pairsOf(left.points).concat(pairsOf(right.points)))) : null,
				baseline: left.baseline && right.baseline ? pointsText(pairsOf(left.baseline).concat(pairsOf(right.baseline)).sort(function(a, b) { return a[0] - b[0]; })) : null,
				conf: one.conf == null || two.conf == null ? null : Math.min(one.conf, two.conf)
			});
			// the line stands where its longer piece stood
			var long = best.p.w >= best.q.w ? left : right, short = long === left ? right : left;
			out[out.indexOf(long)] = whole; out.splice(out.indexOf(short), 1);
			joined++; again = true;
		}
		return { lines: out, joined: joined };
	}

	function layoutTEI(xml, opts) {
		opts = opts || {};
		xml = String(xml || '').replace(/^﻿/, '');
		var fmt = layoutFormat(xml);
		if (!fmt) return null;
		var low = opts.lowConf == null ? LOW_CONF : +opts.lowConf;
		var mode = opts.words || 'auto';
		var joinedPieces = 0;
		var pages = (fmt === 'page' ? readPAGE : fmt === 'alto' ? readALTO : readHOCR)(xml)
			.map(function(p) { p.lines = p.lines.filter(function(l) { return l.text; }); if (opts.joinPieces !== false) { var j = joinPieces(p.lines); p.lines = j.lines; joinedPieces += j.joined; } return p; })
			.filter(function(p) { return p.lines.length; });
		if (!pages.length) throw new Error('This ' + LAYOUT_FORMATS[fmt] + ' file has no lines of text.');
		var wantsWords = function(l) {
			if (mode === 'none' || !l.box || !l.words || !l.words.length) return false;
			if (mode === 'all') return l.words.some(function(w) { return w.box; });
			return l.words.some(function(w) { return w.box && w.conf != null; });
		};
		var lineHTML = function(l, certs) {
			if (!wantsWords(l)) return xmlEsc(l.text);
			var out = '', cur = 0, used = 0;
			l.words.forEach(function(w) {
				if (!w.text || !w.box) return;
				var i = l.text.indexOf(w.text, cur);
				if (i < 0) return;
				var bad = w.conf != null && w.conf < low;
				out += xmlEsc(l.text.slice(cur, i)) + '<w facs="#' + w.zid + '"' + (bad ? ' cert="low"' : '') + '>' + xmlEsc(w.text) + '</w>';
				if (bad) certs.push('<certainty target="#' + w.zid + '" degree="' + w.conf.toFixed(2) + '" locus="value"/>');
				cur = i + w.text.length; used++;
			});
			return used ? out + xmlEsc(l.text.slice(cur)) : xmlEsc(l.text);
		};
		var fac = '', body = '', counts = { lines: 0, words: 0, low: 0 };
		Object.keys(PAR_LABEL).forEach(function(k) { counts[k] = 0; });
		pages.forEach(function(p, i) {
			var pid = 'page-' + (i + 1);
			fac += '<surface xml:id="' + pid + '" ulx="0" uly="0"' + (p.width ? ' lrx="' + Math.round(p.width) + '"' : '') + (p.height ? ' lry="' + Math.round(p.height) + '"' : '') + '>'
				+ (p.image ? '<graphic url="' + xmlEsc(p.image).replace(/"/g, '&quot;') + '"/>' : '');
			body += '<pb n="' + (i + 1) + '" facs="#' + pid + '"/>';
			// stable ids: page-N-line-K for the body, page-N-<role>-K for paratext, -wK per word
			var items = p.lines.map(function(l) { return { l: l, zid: null }; }), n = 0, k = {};
			items.forEach(function(it) {
				if (it.l.role === 'main') it.zid = pid + '-line-' + (++n);
				else if (it.l.role === 'dropcap') it.zid = pid + '-dropcap';
				else { k[it.l.role] = (k[it.l.role] || 0) + 1; it.zid = pid + '-' + it.l.role.toLowerCase() + '-' + k[it.l.role]; }
				if (it.l.words) it.l.words.forEach(function(w, j) { w.zid = it.zid + '-w' + (j + 1); });
			});
			// one <ab> holds the page: paratext, then the lines. Paratext comes
			// before the first <lb/>, so no line's text holds it, and <w>, <hi>,
			// <add> and <note> all sit where the schema allows them.
			body += '<ab>';
			items.forEach(function(it) {
				var l = it.l, t = xmlEsc(l.text);
				if (l.role === 'main' || l.role === 'dropcap') return;
				counts[l.role]++;
				if (l.role === 'header') body += '<fw type="header" facs="#' + it.zid + '">' + t + '</fw>';
				else if (l.role === 'footer') body += '<fw type="footer" facs="#' + it.zid + '">' + t + '</fw>';
				else if (l.role === 'pageNum') body += '<fw type="pageNum" facs="#' + it.zid + '">' + t + '</fw>';
				else if (l.role === 'margin') body += '<note place="margin" facs="#' + it.zid + '">' + t + '</note>';
				else if (l.role === 'apparatus') body += '<note type="apparatus" place="bottom" facs="#' + it.zid + '">' + t + '</note>';
				else if (l.role === 'catchword') body += '<note type="catchword" place="margin" facs="#' + it.zid + '">' + t + '</note>';
				else if (l.role === 'caption') body += '<note type="caption" facs="#' + it.zid + '">' + t + '</note>';
				else if (l.role === 'above') body += '<add place="above" facs="#' + it.zid + '">' + t + '</add>';
				else body += '<note type="region" facs="#' + it.zid + '">' + t + '</note>';
			});
			var certs = [], lineNo = 0;
			var dc = items.filter(function(it) { return it.l.role === 'dropcap'; })[0];
			var dropHTML = dc ? '<hi rend="dropcap" facs="#' + dc.zid + '">' + xmlEsc(dc.l.text) + '</hi>' : '';
			items.forEach(function(it) {
				var l = it.l;
				if (l.role !== 'main') return;
				lineNo++; counts.lines++;
				// each page's text is one <ab>, so <w>, <hi> and <add> sit where the schema allows them
				body += '\n<lb n="' + lineNo + '"' + (l.box ? ' facs="#' + it.zid + '"' : '') + '/>' + (lineNo === 1 ? dropHTML : '') + lineHTML(l, certs);
			});
			body += '</ab>';
			certs.forEach(function(c) { body += '\n' + c; });
			items.forEach(function(it) {
				var l = it.l;
				if (!l.box) return;
				var kids = [];
				if (l.baseline) kids.push('<zone type="baseline" points="' + l.baseline + '"/>');
				if (wantsWords(l)) l.words.forEach(function(w) {
					if (!w.box || !w.text) return;
					counts.words++;
					if (w.conf != null && w.conf < low) counts.low++;
					kids.push('<zone type="word" xml:id="' + w.zid + '" ulx="' + Math.round(w.box[0]) + '" uly="' + Math.round(w.box[1]) + '" lrx="' + Math.round(w.box[2]) + '" lry="' + Math.round(w.box[3]) + '"/>');
				});
				fac += '<zone xml:id="' + it.zid + '" ulx="' + Math.round(l.box[0]) + '" uly="' + Math.round(l.box[1]) + '" lrx="' + Math.round(l.box[2]) + '" lry="' + Math.round(l.box[3]) + '"'
					+ (l.points && l.points !== boxPoints(l.box.map(Math.round)) ? ' points="' + l.points + '"' : '') + (kids.length ? '>' + kids.join('') + '</zone>' : '/>');
			});
			fac += '</surface>';
		});
		var summary = [counts.lines + ' line' + (counts.lines === 1 ? '' : 's')];
		var par = Object.keys(PAR_LABEL).filter(function(r) { return counts[r]; }).map(function(r) { return counts[r] + ' ' + PAR_LABEL[r] + (counts[r] === 1 ? '' : 's'); });
		if (joinedPieces) summary.push(joinedPieces + ' line' + (joinedPieces === 1 ? '' : 's') + ' found in pieces, rejoined: check ' + (joinedPieces === 1 ? 'it' : 'them'));
		if (par.length) summary.push(par.join(', ') + ' kept apart from the line text');
		if (counts.words) summary.push(counts.words + ' word' + (counts.words === 1 ? '' : 's') + ' with boxes; ' + counts.low + ' below ' + Math.round(low * 100) + '% confidence');
		return '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>Converted from ' + LAYOUT_FORMATS[fmt] + '</title></titleStmt>'
			+ '<publicationStmt><p>Unpublished</p></publicationStmt><sourceDesc><p>' + LAYOUT_FORMATS[fmt] + ' file: ' + xmlEsc(summary.join('. ')) + '.</p></sourceDesc></fileDesc></teiHeader>'
			+ '<facsimile>' + fac + '</facsimile><text><body>' + body + '\n</body></text></TEI>';
	}

	// Parse a IIIF Presentation v2 or v3 manifest into { label, title, attribution, canvases: [{ index, label, url, width, height }] }.
	function parseIIIFManifest(manifest) {
		if (typeof manifest === 'string') manifest = JSON.parse(manifest);
		if (!manifest || typeof manifest !== 'object') throw new Error('not a JSON manifest');
		function textVal(v) {
			if (!v) return '';
			if (typeof v === 'string') return v;
			if (Array.isArray(v)) return v.map(textVal).filter(Boolean).join('; ');
			if (typeof v === 'object') {
				if (v['@value']) return String(v['@value']);
				var ks = Object.keys(v);
				return ks.length ? textVal(v[ks[0]]) : '';
			}
			return String(v);
		}
		var title = textVal(manifest.label);
		var attrib = textVal(manifest.attribution);
		if (!attrib && manifest.requiredStatement) {
			attrib = textVal(manifest.requiredStatement.value) || [textVal(manifest.requiredStatement.label), textVal(manifest.requiredStatement.value)].filter(Boolean).join(': ');
		}
		var rights = textVal(manifest.license || manifest.rights);
		var prov = [title, attrib, rights].filter(Boolean).join(' · ');
		var canvases = [];
		// IIIF v2: sequences[0].canvases
		if (Array.isArray(manifest.sequences) && manifest.sequences[0] && Array.isArray(manifest.sequences[0].canvases)) {
			manifest.sequences[0].canvases.forEach(function(cv, i) {
				var im = cv.images && cv.images[0] && cv.images[0].resource;
				var svc = im && im.service && (Array.isArray(im.service) ? im.service[0] : im.service);
				var svcId = svc && (svc['@id'] || svc.id);
				var url = svcId ? svcId.replace(/\/+$/, '') + '/full/!2000,2000/0/default.jpg' : (im && (im['@id'] || im.id)) || '';
				if (url) canvases.push({ index: i, label: textVal(cv.label) || String(i + 1), url: url, width: cv.width || (im && im.width) || 0, height: cv.height || (im && im.height) || 0, id: cv['@id'] || cv.id || '' });
			});
		}
		// IIIF v3: items
		else if (Array.isArray(manifest.items)) {
			manifest.items.forEach(function(cv, i) {
				var page = cv.items && cv.items[0];
				var ann = page && page.items && page.items[0];
				var body = ann && ann.body;
				if (Array.isArray(body)) body = body[0];
				var svc = body && body.service && (Array.isArray(body.service) ? body.service[0] : body.service);
				var svcId = svc && (svc.id || svc['@id']);
				var url = svcId ? svcId.replace(/\/+$/, '') + '/full/!2000,2000/0/default.jpg' : (body && (body.id || body['@id'])) || '';
				if (url) canvases.push({ index: i, label: textVal(cv.label) || String(i + 1), url: url, width: cv.width || (body && body.width) || 0, height: cv.height || (body && body.height) || 0, id: cv.id || cv['@id'] || '' });
			});
		}
		var metadata = (Array.isArray(manifest.metadata) ? manifest.metadata : []).map(function(m) { return { label: textVal(m.label), value: textVal(m.value) }; })
			.filter(function(m) { return m.value; });
		return { label: title, title: title, attribution: attrib || prov, provenance: prov, metadata: metadata, canvases: canvases };
	}

	/*
		A2: PAGE XML and ALTO out, one file per surface, from a TEI with
		<facsimile> zones and <lb facs="#zone"/> (the layout or assembled
		edition). Polygons and baselines kept on import are written back, so
		corrected text can go to eScriptorium or Transkribus as ground truth.
	*/
	function layoutPagesOf(xml) {
		xml = String(xml || '');
		var zones = {}, surfaces = [];
		(xml.match(/<surface\b[\s\S]*?<\/surface>/g) || []).forEach(function(sf) {
			var a = sf.match(/^<[^>]*>/)[0], g = sf.match(/<graphic\b[^>]*>/);
			var s = { id: attr(a, 'xml:id'), width: +attr(a, 'lrx') || null, height: +attr(a, 'lry') || null, image: g ? unent(attr(g[0], 'url') || '') : null, lines: [] };
			(sf.match(/<zone\b[^>]*?(\/>|>(?:\s*<zone\b[^>]*\/>)*\s*<\/zone>)/g) || []).forEach(function(z) {
				var za = z.match(/^<[^>]*>/)[0], id = attr(za, 'xml:id');
				if (!id || attr(za, 'type') === 'baseline') return;
				var bl = z.match(/<zone\b[^>]*type="baseline"[^>]*>/);
				zones[id] = { surface: s, box: [+attr(za, 'ulx'), +attr(za, 'uly'), +attr(za, 'lrx'), +attr(za, 'lry')], points: attr(za, 'points') || null, baseline: bl ? attr(bl[0], 'points') : null };
			});
			surfaces.push(s);
		});
		var body = (xml.match(/<body\b[\s\S]*<\/body>/) || [xml])[0];
		var re = /<lb\b([^>]*)\/?>([\s\S]*?)(?=<lb\b|<pb\b|<\/body>|$)/g, m;
		while ((m = re.exec(body))) {
			var f = (/\bfacs="#([^"]+)"/.exec(m[1]) || [])[1], z = f && zones[f];
			if (!z) continue;
			var text = unent(m[2].replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
			z.surface.lines.push({ id: f, text: text, raw: m[2], box: z.box, points: z.points, baseline: z.baseline });
		}
		return surfaces.filter(function(s) { return s.lines.length; });
	}
	function boxPoints(b) { return b[0] + ',' + b[1] + ' ' + b[2] + ',' + b[1] + ' ' + b[2] + ',' + b[3] + ' ' + b[0] + ',' + b[3]; }
	// PAGE has whole numbers only: Kraken passes over a line whose points have decimals, and says nothing
	function wholePoints(p) { return String(p).replace(/\d+\.\d+/g, function(n) { return Math.round(+n); }); }
	function pageXMLOf(s, date) {
		return '<?xml version="1.0" encoding="UTF-8"?>\n<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Metadata><Creator>THREAD3</Creator><Created>' + date + '</Created><LastChange>' + date + '</LastChange></Metadata>\n'
			+ '<Page imageFilename="' + xmlEsc(s.image || s.id + '.jpg').replace(/"/g, '&quot;') + '" imageWidth="' + (s.width || 0) + '" imageHeight="' + (s.height || 0) + '">\n'
			+ '<ReadingOrder><OrderedGroup id="ro"><RegionRefIndexed index="0" regionRef="r1"/></OrderedGroup></ReadingOrder>\n<TextRegion id="r1"><Coords points="' + wholePoints(boxPoints(regionBox(s))) + '"/>\n'
			+ s.lines.map(function(l, i) {
				return '<TextLine id="' + xmlEsc(l.id) + '"><Coords points="' + wholePoints(l.points || boxPoints(l.box)) + '"/>' + (l.baseline ? '<Baseline points="' + wholePoints(l.baseline) + '"/>' : '')
					+ '<TextEquiv index="' + i + '"><Unicode>' + xmlEsc(l.text) + '</Unicode></TextEquiv></TextLine>';
			}).join('\n') + '\n</TextRegion>\n</Page></PcGts>\n';
	}
	function regionBox(s) {
		var b = [1e9, 1e9, 0, 0];
		s.lines.forEach(function(l) { b = [Math.min(b[0], l.box[0]), Math.min(b[1], l.box[1]), Math.max(b[2], l.box[2]), Math.max(b[3], l.box[3])]; });
		return b;
	}
	function altoOf(s) {
		var r = regionBox(s);
		return '<?xml version="1.0" encoding="UTF-8"?>\n<alto xmlns="http://www.loc.gov/standards/alto/ns-v4#"><Description><MeasurementUnit>pixel</MeasurementUnit><sourceImageInformation><fileName>' + xmlEsc(s.image || s.id + '.jpg') + '</fileName></sourceImageInformation></Description>\n'
			+ '<Layout><Page ID="' + xmlEsc(s.id) + '" PHYSICAL_IMG_NR="1" WIDTH="' + (s.width || 0) + '" HEIGHT="' + (s.height || 0) + '"><PrintSpace><TextBlock ID="r1" HPOS="' + r[0] + '" VPOS="' + r[1] + '" WIDTH="' + (r[2] - r[0]) + '" HEIGHT="' + (r[3] - r[1]) + '">\n'
			+ s.lines.map(function(l) {
				var b = l.box;
				return '<TextLine ID="' + xmlEsc(l.id) + '" HPOS="' + b[0] + '" VPOS="' + b[1] + '" WIDTH="' + (b[2] - b[0]) + '" HEIGHT="' + (b[3] - b[1]) + '"' + (l.baseline ? ' BASELINE="' + l.baseline + '"' : '') + '>'
					+ (l.points ? '<Shape><Polygon POINTS="' + l.points + '"/></Shape>' : '') + '<String CONTENT="' + xmlEsc(l.text).replace(/"/g, '&quot;') + '" HPOS="' + b[0] + '" VPOS="' + b[1] + '" WIDTH="' + (b[2] - b[0]) + '" HEIGHT="' + (b[3] - b[1]) + '"/></TextLine>';
			}).join('\n') + '\n</TextBlock></PrintSpace></Page></Layout></alto>\n';
	}
	// [{name, data}]: one file per page plus METS (for eScriptorium's import). format: 'page' | 'alto'

	// E2: a simple quire view from a collation formula and folio numbers (no VisColl).
	// Reads "I(8)", "1-3(8)", "4(6-1)" or "8, 8, 6" style formulas; leaves get folio names
	// counted from the first <pb n> (e.g. 162r) or from 1.
	function quires(projectOrXml) {
		var xml = typeof projectOrXml === 'string' ? projectOrXml : [approvedWork(projectOrXml, 'catalogue'), approvedWork(projectOrXml, 'assemble') || approvedWork(projectOrXml, 'transcribe')].join('\n');
		xml = String(xml || '');
		var col = xml.match(/<collation\b[^>]*>([\s\S]*?)<\/collation>/), text = col ? col[1].replace(/<[^>]+>/g, ' ') : '';
		var pb = xml.match(/<pb\b[^>]*\bn="(\d+)[rv]?"/), folio = pb ? +pb[1] : 1;
		var roman = function(r) { var v = { I: 1, V: 5, X: 10, L: 50, C: 100 }, n = 0; r = r.toUpperCase(); for (var i = 0; i < r.length; i++) n += (v[r[i + 1]] > v[r[i]] ? -1 : 1) * v[r[i]]; return n; };
		var out = [], re = /\b([IVXLC]+|\d+)(?:\s*[-–]\s*([IVXLC]+|\d+))?\s*\(\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*\)/g, m;
		while ((m = re.exec(text))) {
			var a = /\d/.test(m[1]) ? +m[1] : roman(m[1]), b = m[2] ? (/\d/.test(m[2]) ? +m[2] : roman(m[2])) : a;
			for (var q = a; q <= b && q - a < 200; q++) out.push({ n: q, leaves: +m[3], missing: m[4] ? +m[4] : 0 });
		}
		if (!out.length) (text.match(/^\s*\d+(?:\s*,\s*\d+)+\s*$/) ? text.split(',') : []).forEach(function(x, i) { out.push({ n: i + 1, leaves: +x, missing: 0 }); });
		return out.map(function(qq) {
			var present = qq.leaves - qq.missing, names = [];
			for (var i = 0; i < present; i++) names.push(String(folio++));
			var pairs = [];
			for (var j = 0; j < Math.floor(qq.leaves / 2); j++) pairs.push([names[j] || null, names[qq.leaves - 1 - j - qq.missing] || null]);
			return { n: qq.n, leaves: qq.leaves, missing: qq.missing, folios: names, bifolia: pairs };
		});
	}
	function quireHTML(list) {
		if (!list.length) return '<p class="hint">No collation formula found. Write one in &lt;collation&gt;, e.g. <code>1-3(8), 4(6-1)</code>.</p>';
		return list.map(function(q) {
			return '<div class="quire"><b>Quire ' + q.n + '</b> (' + q.leaves + (q.missing ? ' − ' + q.missing : '') + ', fols ' + (q.folios[0] || '?') + '–' + (q.folios[q.folios.length - 1] || '?') + ')<ul>'
				+ q.bifolia.map(function(p, k) { return '<li style="margin-left:' + k + 'em">' + (p[0] || '<i>lost</i>') + ' ⟷ ' + (p[1] || '<i>lost</i>') + '</li>'; }).join('') + '</ul></div>';
		}).join('');
	}

	function layoutExport(projectOrXml, format, opts) {
		opts = opts || {};
		var xml = typeof projectOrXml === 'string' ? projectOrXml : (approvedWork(projectOrXml, 'assemble') || approvedWork(projectOrXml, 'layout') || approvedWork(projectOrXml, 'transcribe') || '');
		var date = opts.date || new Date().toISOString().slice(0, 19), alto = format === 'alto';
		var files = layoutPagesOf(xml).map(function(s, i) { return { name: (alto ? 'alto/' : 'page/') + String(i + 1).padStart(4, '0') + '.xml', data: alto ? altoOf(s) : pageXMLOf(s, date), surface: s }; });
		if (!files.length) return [];
		var mets = '<?xml version="1.0" encoding="UTF-8"?>\n<mets:mets xmlns:mets="http://www.loc.gov/METS/" xmlns:xlink="http://www.w3.org/1999/xlink"><mets:fileSec>\n'
			+ '<mets:fileGrp USE="IMAGE">' + files.map(function(f, i) { return '<mets:file ID="img' + (i + 1) + '"><mets:FLocat LOCTYPE="URL" xlink:href="' + xmlEsc(f.surface.image || f.surface.id + '.jpg').replace(/"/g, '&quot;') + '"/></mets:file>'; }).join('') + '</mets:fileGrp>\n'
			+ '<mets:fileGrp USE="' + (alto ? 'ALTO' : 'PAGEXML') + '">' + files.map(function(f, i) { return '<mets:file ID="xml' + (i + 1) + '" MIMETYPE="application/xml"><mets:FLocat LOCTYPE="URL" xlink:href="' + f.name + '"/></mets:file>'; }).join('') + '</mets:fileGrp>\n'
			+ '</mets:fileSec><mets:structMap TYPE="PHYSICAL"><mets:div TYPE="document">' + files.map(function(f, i) { return '<mets:div TYPE="page" ORDER="' + (i + 1) + '"><mets:fptr FILEID="img' + (i + 1) + '"/><mets:fptr FILEID="xml' + (i + 1) + '"/></mets:div>'; }).join('') + '</mets:div></mets:structMap></mets:mets>\n';
		return files.map(function(f) { return { name: f.name, data: f.data }; }).concat([{ name: 'mets.xml', data: mets }]);
	}

	// Extract facsimile line/zone coordinates from the Layout or Assemble TEI
	// so clicking a line number in Curation or Reading pans/zooms to that strip on the page image.
	function facsimileZones(projectOrXml) {
		var xml = typeof projectOrXml === 'string' ? projectOrXml
			: (approvedWork(projectOrXml, 'assemble') || approvedWork(projectOrXml, 'layout')
				|| (projectOrXml && projectOrXml.phases && projectOrXml.phases.layout && projectOrXml.phases.layout.cycles.length
					? projectOrXml.phases.layout.cycles[projectOrXml.phases.layout.cycles.length - 1].curated.WORK || '' : ''));
		// no zones in the work yet: the line boxes the curator set in Layout
		if (typeof projectOrXml !== 'string' && !/<zone\b/.test(xml || '') && E.lineBoxesFacsimile) xml = E.lineBoxesFacsimile(projectOrXml) || xml;
		var surface = { width: 1000, height: 1600 }, byId = {}, byLine = {}, list = [];
		var sm = String(xml || '').match(/<surface\b([^>]*)>/);
		if (sm) {
			var lrx = sm[1].match(/\blrx="(\d+)"/), lry = sm[1].match(/\blry="(\d+)"/);
			if (lrx) surface.width = +lrx[1];
			if (lry) surface.height = +lry[1];
		}
		String(xml || '').replace(/<zone\b([^>]*)\/?>/g, function(m, attrs) {
			var id = (attrs.match(/\bxml:id="([^"]+)"/) || [])[1];
			var ulx = (attrs.match(/\bulx="(\d+)"/) || [])[1];
			var uly = (attrs.match(/\buly="(\d+)"/) || [])[1];
			var lrx = (attrs.match(/\blrx="(\d+)"/) || [])[1];
			var lry = (attrs.match(/\blry="(\d+)"/) || [])[1];
			if (!id || ulx == null || uly == null || lrx == null || lry == null) return m;
			var z = { id: id, ulx: +ulx, uly: +uly, lrx: +lrx, lry: +lry };
			byId[id] = z;
			list.push(z);
			var lm = id.match(/line-(\d+[a-z]?)$/i);
			if (lm) byLine[lm[1]] = z;
			return m;
		});
		return { width: surface.width, height: surface.height, surface: surface, zones: list, byId: byId, byLine: byLine, lines: byLine };
	}

	/*
		The doubtful words a layout import left in a transcription: every <w>
		marked cert="low", with the degree from the <certainty target="#…">
		the importer wrote, the line it sits on and the facsimile zone to pan
		to. Worst first, so Reread opens on the reading most likely wrong.
	*/
	function lowConfidence(xml, opts) {
		opts = opts || {};
		var low = opts.lowConf == null ? LOW_CONF : +opts.lowConf;
		xml = String(xml || '');
		var degree = {};
		(xml.match(/<certainty\b[^>]*>/g) || []).forEach(function(t) {
			var tg = attr(t, 'target'), d = attr(t, 'degree');
			if (!tg || d == null || isNaN(+d)) return;
			tg.replace(/#/g, ' ').trim().split(/\s+/).forEach(function(id) { degree[id] = +d; });
		});
		var out = [], lineN = null, m, re = /<lb\b([^>]*?)\/?>|<w\b([^>]*)>([\s\S]*?)<\/w>/g;
		while ((m = re.exec(xml))) {
			if (m[2] == null) {
				var n = /\bn="([^"]*)"/.exec(m[1]);
				lineN = n ? n[1] : lineN;
				continue;
			}
			var zone = (/\bfacs="#([^"]+)"/.exec(m[2]) || [])[1] || null;
			var d = zone && degree[zone] != null ? degree[zone] : null;
			var flagged = attr(m[2], 'cert') === 'low' || (d != null && d < low);
			if (!flagged) continue;
			out.push({ word: unent(m[3].replace(/<[^>]+>/g, '')), zone: zone, line: lineN, degree: d });
		}
		out.forEach(function(o, i) { o.i = i; });
		out.sort(function(a, b) {
			if (a.degree == null && b.degree == null) return a.i - b.i;
			if (a.degree == null) return 1;
			if (b.degree == null) return -1;
			return a.degree - b.degree || a.i - b.i;
		});
		return out.map(function(o) { delete o.i; return o; });
	}


	// Export the approved transcription and layout zones as a W3C / IIIF Open Annotation List
	// so external IIIF viewers (Mirador, Universal Viewer) can overlay the transcription on the canvas.
	function iiifAnnotationList(project) {
		var dipl = approvedWork(project, 'reread') || approvedWork(project, 'transcribe') || approvedWork(project, 'normalize');
		var fz = facsimileZones(project);
		var imgUrl = '';
		(project.materials || []).forEach(function(m) {
			(m.images || []).forEach(function(im) { if (!imgUrl && im.url) imgUrl = im.url; });
		});
		var canvasId = imgUrl ? imgUrl.replace(/\/full\/.*$/, '/canvas/1') : 'urn:thread3:canvas:' + project.id;
		var resources = [];
		// Line-level annotations if <lb n="..."/> are present
		var parts = String(dipl || '').replace(/<note\b[\s\S]*?<\/note>/g, '').split(/(<lb\b[^>]*\/>)/);
		var curLine = null, curText = '';
		function flushLine(n, raw) {
			if (!n) return;
			var clean = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
			if (!clean) return;
			var z = fz.lines[n];
			var xywh = z ? '#xywh=' + [z.ulx, z.uly, z.lrx - z.ulx, z.lry - z.uly].join(',') : '';
			resources.push({
				'@id': 'urn:thread3:anno:' + project.id + ':line-' + n,
				'@type': 'oa:Annotation',
				motivation: 'sc:painting',
				resource: { '@type': 'cnt:ContentAsText', format: 'text/plain', chars: clean, language: 'grc' },
				on: canvasId + xywh
			});
		}
		parts.forEach(function(p) {
			var m = p.match(/^<lb\b[^>]*\bn="([^"]+)"[^>]*\/>$/);
			if (m) { flushLine(curLine, curText); curLine = m[1]; curText = ''; }
			else if (curLine) curText += p;
		});
		flushLine(curLine, curText);
		// Fallback to verse-level annotations if no <lb> lines were found
		if (!resources.length) {
			String(dipl || '').replace(/<ab\b([^>]*)>([\s\S]*?)<\/ab>/g, function(m, a, bodyText) {
				var n = (a.match(/\bn="([^"]+)"/) || [])[1] || String(resources.length + 1);
				var clean = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
				if (clean) resources.push({
					'@id': 'urn:thread3:anno:' + project.id + ':unit-' + n,
					'@type': 'oa:Annotation',
					motivation: 'sc:painting',
					resource: { '@type': 'cnt:ContentAsText', format: 'text/plain', chars: clean },
					on: canvasId
				});
				return m;
			});
		}
		return {
			'@context': 'http://iiif.io/api/presentation/2/context.json',
			'@id': 'urn:thread3:annolist:' + project.id,
			'@type': 'sc:AnnotationList',
			label: (project.item && (project.item.title || project.item.witness) || 'Edition') + ' — ' + (project.item && project.item.section || ''),
			resources: resources
		};
	}

	/*
		The same annotations as a IIIF Presentation 3 manifest: one canvas
		carrying the page image (with its Image API service when the URL is a
		IIIF image request), and the transcription as supplementing
		TextualBody annotations targeting each line's zone. Viewers such as
		Mirador and Universal Viewer show these as a transcription layer.
		Identifiers stay urn: unless the image is on the web, since THREAD3
		has no server to resolve them.
	*/
	function iiifManifest3(project) {
		var list = iiifAnnotationList(project);
		if (!list || !list.resources.length) return null;
		var fz = facsimileZones(project);
		var imgUrl = '';
		(project.materials || []).forEach(function(m) {
			(m.images || []).forEach(function(im) { if (!imgUrl && im.url && !/^data:/.test(im.url)) imgUrl = im.url; });
		});
		var canvasId = String(list.resources[0].on).replace(/#.*$/, '');
		var svc = (imgUrl.match(/^(https?:\/\/.+?)\/(full|\d+,\d+,\d+,\d+|square|pct:[^/]+)\/[^/]+\/!?\d*\/[^/]+$/) || [])[1]
			|| (imgUrl.match(/^(https?:\/\/.+?)\/full\/[^/]+\/\d+\/default\.(jpg|png)$/) || [])[1];
		var lang = 'grc';
		var label = list.label || 'Edition';
		var image = imgUrl ? {
			id: imgUrl, type: 'Image', format: /\.png$/i.test(imgUrl) ? 'image/png' : 'image/jpeg',
			width: fz.width, height: fz.height
		} : null;
		if (image && svc) image.service = [{ id: svc, type: 'ImageService2', profile: 'level1' }];
		var canvas = {
			id: canvasId, type: 'Canvas', label: { none: [project.item && project.item.section || label] },
			width: fz.width, height: fz.height,
			items: image ? [{ id: canvasId + '/page/1', type: 'AnnotationPage', items: [{
				id: canvasId + '/annotation/image', type: 'Annotation', motivation: 'painting', body: image, target: canvasId
			}] }] : [],
			annotations: [{
				id: canvasId + '/annotations/transcription', type: 'AnnotationPage',
				items: list.resources.map(function(r) {
					return {
						id: String(r['@id']), type: 'Annotation', motivation: 'supplementing',
						body: { type: 'TextualBody', value: r.resource.chars, format: 'text/plain', language: r.resource.language || lang },
						target: r.on
					};
				})
			}]
		};
		return {
			'@context': 'http://iiif.io/api/presentation/3/context.json',
			id: 'urn:thread3:manifest:' + project.id,
			type: 'Manifest',
			label: { en: [label] },
			summary: { en: ['Transcription made with THREAD3, as supplementing annotations on the page image.'] },
			metadata: (function() {
				// C1: per-page status, as FromThePage writes it into its manifests
				var st = E.pageStatus ? E.pageStatus(project) : null;
				if (!st || !st.pages.length) return [];
				return st.stages.map(function(s) {
					return { label: { en: [(E.INFO[s] || {}).label || s] }, value: { en: [st.pages.map(function(k) { return k + ': ' + ({ approved: 'approved', drafted: 'drafted', review: 'needs review' }[st.cells[s][k]] || 'not started'); }).join('; ')] } };
				});
			})(),
			items: [canvas]
		};
	}

	/*
		Reading order of the line zones (FromThePage: "the LLM doesn't see the
		layout"; two columns read across come out scrambled). The lines a page
		points at (<lb>/<fw>/<l>/<ab> facs="#zone") are taken in document order.
		A line that starts well above the one before begins a new column; it
		should lie to the right of it (to the left in a right-to-left script).
		Moving between columns far more often than there are columns means they
		are read across, line by line. -> [{ page, lines, columns, jumps, wrong: [lineNo], interleaved }]
	*/
	function readingOrder(work, rtl) {
		var zones = {}, out = [];
		String(work || '').replace(/<zone\b([^>]*?)\/?>/g, function(all, a) {
			var id = (/xml:id="([^"]+)"/.exec(a) || [])[1], ty = (/\btype="([^"]+)"/.exec(a) || [])[1];
			var n = ['ulx', 'uly', 'lrx', 'lry'].map(function(k) { var m = new RegExp('\\b' + k + '="(-?[\\d.]+)"').exec(a); return m ? +m[1] : NaN; });
			if (id && ty !== 'word' && ty !== 'baseline' && !n.some(isNaN)) zones[id] = n;
			return all;
		});
		if (!Object.keys(zones).length) return out;
		var page = null;
		var flush = function() {
			if (!page || page.boxes.length < 4) return;
			var b = page.boxes, hs = b.map(function(x) { return x[3] - x[1]; }).sort(function(a, c) { return a - c; }), h = hs[hs.length >> 1] || 1;
			// columns: clusters of left edges more than a fifth of the text width apart
			var w = Math.max.apply(null, b.map(function(x) { return x[2]; })) - Math.min.apply(null, b.map(function(x) { return x[0]; })) || 1;
			var lefts = b.map(function(x) { return x[0]; }).sort(function(a, c) { return a - c; }), cols = 1, starts = [lefts[0]];
			for (var i = 1; i < lefts.length; i++) if (lefts[i] - lefts[i - 1] > w / 5) { cols++; starts.push(lefts[i]); }
			var colOf = function(x) { var k = 0; starts.forEach(function(st, n) { if (x[0] >= st) k = n; }); return k; }, switches = 0;
			for (var q = 1; q < b.length; q++) if (colOf(b[q]) !== colOf(b[q - 1])) switches++;
			var jumps = 0, wrong = [];
			for (var j = 1; j < b.length; j++) {
				if (b[j][1] < b[j - 1][1] - 1.5 * h) {
					jumps++;
					var mid = function(x) { return (x[0] + x[2]) / 2; };
					if (rtl ? mid(b[j]) > mid(b[j - 1]) : mid(b[j]) < mid(b[j - 1])) wrong.push(j + 1);
				}
			}
			out.push({ page: page.n, lines: b.length, columns: cols, jumps: jumps, switches: switches, wrong: wrong, interleaved: cols > 1 && switches > 2 * (cols - 1) + 1 || jumps > Math.max(1, cols - 1) * 2 });
		};
		var re = /<pb\b[^>]*?(?:\bn="([^"]*)")?[^>]*>|<(?:lb|fw|l|ab)\b[^>]*\bfacs="#([^"]+)"/g, m;
		while ((m = re.exec(work))) {
			if (/^<pb/.test(m[0])) { flush(); page = { n: (/\bn="([^"]*)"/.exec(m[0]) || [])[1] || String(out.length + 1), boxes: [] }; continue; }
			if (!page) page = { n: '1', boxes: [] };
			if (zones[m[2]]) page.boxes.push(zones[m[2]]);
		}
		flush();
		return out;
	}
	/*
		IIIF manifests from a one-file-per-document declaration (the dse-as/i3f shape):
		a short TOML file — mf_id, mf_lang, mf_label, and [mf_data] pairs of
		canvas-id = IIIF info.json URL — becomes a Presentation 3 manifest. Only the
		subset i3f uses is parsed (string values, comments, the [mf_data] table);
		anything else is ignored, never guessed. Image sizes are unknown from
		info.json URLs alone: pass opts.width/height, or read them from a fetched
		info.json yourself and set them here.
	*/
	function parseIIIFToml(text) {
		var out = { data: [] }, section = '', m;
		String(text || '').split(/\r?\n/).forEach(function(raw) {
			var line = raw.replace(/#.*$/, '').trim();
			if (!line) return;
			var sec = /^\[\s*([^\]]+?)\s*\]$/.exec(line);
			if (sec) { section = sec[1]; return; }
			var kv = /^"?([\w.-]+)"?\s*=\s*"([^"]*)"\s*$/.exec(line) || /^"?([\w.-]+)"?\s*=\s*'([^']*)'\s*$/.exec(line);
			if (!kv) return;
			if (section === 'mf_data') out.data.push({ id: kv[1], url: kv[2] });
			else out[kv[1]] = kv[2];
		});
		return out;
	}
	function iiifManifestFromToml(text, opts) {
		opts = opts || {};
		var d = parseIIIFToml(text);
		if (!d.data.length) return null;
		var lang = d.mf_lang || opts.lang || 'en';
		var base = String(opts.id || d.mf_id || 'manifest').replace(/\.json$/, '');
		var w = +opts.width || 1000, h = +opts.height || 1000;
		var lab = {}; lab[lang] = [d.mf_label || opts.label || base];
		return {
			'@context': 'http://iiif.io/api/presentation/3/context.json',
			id: opts.baseUrl ? String(opts.baseUrl).replace(/\/?$/, '/') + base + '.json' : base + '.json',
			type: 'Manifest', label: lab,
			items: d.data.map(function(c) {
				var svc = c.url.replace(/\/info\.json$/, '');
				var cid = base + '/canvas/' + c.id;
				return {
					id: cid, type: 'Canvas', label: { none: [c.id] }, width: w, height: h,
					items: [{ id: cid + '/page/1', type: 'AnnotationPage', items: [{
						id: cid + '/annotation/1', type: 'Annotation', motivation: 'painting',
						body: { id: svc + '/full/max/0/default.jpg', type: 'Image', format: 'image/jpeg', width: w, height: h,
							service: [{ id: svc, type: 'ImageService2', profile: 'level2' }] },
						target: cid
					}] }]
				};
			})
		};
	}

	E.readingOrder = readingOrder;
	E.layoutPagesOf = layoutPagesOf; E.pageXMLOf = pageXMLOf; E.layoutFormat = layoutFormat; E.layoutExport = layoutExport; E.quires = quires; E.quireHTML = quireHTML; E.layoutTEI = layoutTEI; E.lowConfidence = lowConfidence; E.LOW_CONF = LOW_CONF; E.parseIIIFManifest = parseIIIFManifest; E.facsimileZones = facsimileZones; E.iiifAnnotationList = iiifAnnotationList; E.iiifManifest3 = iiifManifest3; E.parseIIIFToml = parseIIIFToml; E.iiifManifestFromToml = iiifManifestFromToml;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
