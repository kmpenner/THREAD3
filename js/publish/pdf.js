/*
	publish/pdf.js - a searchable facsimile PDF: each page image with the
	edited text laid over it, invisible, word by word on the word boxes
	(T3ED.graftWords), so a PDF reader can find and copy the text where it
	stands on the page. Part of T3PUB (thread3-publish.js).

	After ocrgraft (IamSmokeY/ocrgraft, Apache-2.0), which writes the same
	kind of PDF with a blank TrueType font; this one is written from the PDF
	1.4 specification: text render mode 3 (neither fill nor stroke), drawn in
	Type 3 fonts whose every glyph is empty, with a ToUnicode map so search
	and copy give the real letters in any script (255 letters per font).

	No DOM; runs under node. Input pages: [{ jpeg: Uint8Array, width,
	height (the image's pixels, the space the boxes are in), words: [{ t, b:
	[x0,y0,x1,y1] }] }]. Returns the PDF as a Uint8Array.
*/
(function(P) {
	var LONG_SIDE = 842;  // points: an A4 page's long side
	var ADVANCE = 500;    // every blank glyph's width, in glyph units (1000 to the em)

	function bytes(s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }
	function hex(n, w) { var h = n.toString(16).toUpperCase(); while (h.length < w) h = '0' + h; return h; }
	function utf16hex(ch) { var s = ''; for (var i = 0; i < ch.length; i++) s += hex(ch.charCodeAt(i), 4); return s; }
	var RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
	function num(x) { return (Math.round(x * 100) / 100).toString(); }

	function searchablePDF(pages, opts) {
		opts = opts || {};
		var objs = [];   // [string | Uint8Array parts]; object k is number k + 1
		function obj(parts) { objs.push(parts); return objs.length; }
		function stream(dict, data) { var d = typeof data === 'string' ? bytes(data) : data; return [dict.replace(/>>$/, '/Length ' + d.length + '>>') + '\nstream\n', d, '\nendstream']; }

		// letters → (font, code); a font holds codes 1..255
		var fonts = [], where = {};
		function code(ch) {
			if (!where[ch]) {
				var f = fonts[fonts.length - 1];
				if (!f || f.chars.length === 255) { f = { chars: [] }; fonts.push(f); }
				f.chars.push(ch);
				where[ch] = { font: fonts.length - 1, code: f.chars.length };
			}
			return where[ch];
		}

		var catalog = obj(null), pagesObj = obj(null), blank = obj(stream('<<>>', ADVANCE + ' 0 0 0 0 0 d1')), kids = [];
		var pending = [];
		pages.forEach(function(pg, pi) {
			var k = LONG_SIDE / Math.max(pg.width, pg.height), W = pg.width * k, H = pg.height * k;
			var img = obj(stream('<</Type/XObject/Subtype/Image/Width ' + pg.width + '/Height ' + pg.height + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode>>', pg.jpeg));
			var ops = ['q ' + num(W) + ' 0 0 ' + num(H) + ' 0 0 cm /Im0 Do Q', 'BT 3 Tr'], used = {};
			(pg.words || []).forEach(function(w) {
				var chars = Array.from(String(w.t || '').normalize('NFC')).filter(function(c) { return /\S/.test(c); });
				// a right-to-left word is drawn in visual order; readers reverse it back by bidi, character by character (marks included)
				if (RTL.test(w.t)) chars.reverse();
				if (!chars.length || !w.b) return;
				var bw = (w.b[2] - w.b[0]) * k, bh = (w.b[3] - w.b[1]) * k, fs = Math.max(1, bh * 0.8);
				var tz = 100 * bw / (chars.length * fs * ADVANCE / 1000);
				ops.push(num(tz) + ' Tz 1 0 0 1 ' + num(w.b[0] * k) + ' ' + num(H - w.b[3] * k + bh * 0.2) + ' Tm');
				var run = null, s = '';
				function flush() { if (run != null) { ops.push('/F' + run + ' ' + num(fs) + ' Tf <' + s + '> Tj'); s = ''; } }
				// a space after the word, so copied text keeps its word division
				chars.concat(opts.spaces === false ? [] : [' ']).forEach(function(c) {
					var at = code(c);
					if (at.font !== run) { flush(); run = at.font; }
					used[at.font] = true;
					s += hex(at.code, 2);
				});
				flush();
			});
			ops.push('ET');
			var content = obj(stream('<<>>', ops.join('\n')));
			var page = obj(null);
			kids.push(page);
			pending.push({ page: page, W: W, H: H, img: img, content: content, used: used });
		});
		// fonts once the letters are known
		var fontObj = fonts.map(function(f) {
			var cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def /CMapName /T3-UCS def /CMapType 2 def\n1 begincodespacerange <01> <FF> endcodespacerange\n';
			for (var i = 0; i < f.chars.length; i += 100) {
				var part = f.chars.slice(i, i + 100);
				cmap += part.length + ' beginbfchar\n' + part.map(function(c, j) { return '<' + hex(i + j + 1, 2) + '> <' + utf16hex(c) + '>'; }).join('\n') + '\nendbfchar\n';
			}
			cmap += 'endcmap CMapName currentdict /CMap defineresource pop end end';
			var tu = obj(stream('<<>>', cmap));
			var widths = f.chars.map(function() { return ADVANCE; }).join(' ');
			return obj('<</Type/Font/Subtype/Type3/FontBBox[0 0 0 0]/FontMatrix[0.001 0 0 0.001 0 0]/CharProcs<</g ' + blank + ' 0 R>>/Encoding<</Type/Encoding/Differences[1' + f.chars.map(function() { return ' /g'; }).join('') + ']>>/FirstChar 1/LastChar ' + f.chars.length + '/Widths[' + widths + ']/Resources<<>>/ToUnicode ' + tu + ' 0 R>>');
		});
		pending.forEach(function(p) {
			var fr = Object.keys(p.used).map(function(i) { return '/F' + i + ' ' + fontObj[i] + ' 0 R'; }).join('');
			objs[p.page - 1] = '<</Type/Page/Parent ' + pagesObj + ' 0 R/MediaBox[0 0 ' + num(p.W) + ' ' + num(p.H) + ']/Resources<</XObject<</Im0 ' + p.img + ' 0 R>>/Font<<' + fr + '>>>>/Contents ' + p.content + ' 0 R>>';
		});
		objs[catalog - 1] = '<</Type/Catalog/Pages ' + pagesObj + ' 0 R>>';
		objs[pagesObj - 1] = '<</Type/Pages/Count ' + kids.length + '/Kids[' + kids.map(function(k) { return k + ' 0 R'; }).join(' ') + ']>>';
		var info = obj('<</Producer (THREAD3)' + (opts.title ? '/Title <FEFF' + utf16hex(String(opts.title)) + '>' : '') + '>>');

		var chunks = [bytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')], len = chunks[0].length, offs = [];
		objs.forEach(function(o, i) {
			offs.push(len);
			[].concat(i + 1 + ' 0 obj\n', o, '\nendobj\n').forEach(function(p) { var b = typeof p === 'string' ? bytes(p) : p; chunks.push(b); len += b.length; });
		});
		var xref = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(function(o) { return ('000000000' + o).slice(-10) + ' 00000 n \n'; }).join('')
			+ 'trailer\n<</Size ' + (objs.length + 1) + '/Root ' + catalog + ' 0 R/Info ' + info + ' 0 R>>\nstartxref\n' + len + '\n%%EOF\n';
		chunks.push(bytes(xref));
		var out = new Uint8Array(len + chunks[chunks.length - 1].length), at = 0;
		chunks.forEach(function(c) { out.set(c, at); at += c.length; });
		return out;
	}

	P.searchablePDF = searchablePDF;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
