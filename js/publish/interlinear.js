/*
	publish/interlinear.js - the two word-by-word views of the reading page.
	Part of T3PUB.

	interlinear(normDiv, transDiv, root)        the text's order: each word with its gloss, lemma and parsing
	reverseInterlinear(normDiv, transDiv, root) the translation's order: each phrase with the words it renders

	Glosses and reading order come from <spanGrp type="gloss"> (T3ED's
	interlinear.js). A verse without any takes its glosses from the translation
	aligned to it (<seg corresp>, or a <linkGrp type="translation-alignment">),
	and a verse without a translation is reversed by the reading order.
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), els = late('els'), all = late('all'), attr = late('attr'), text = late('text'), wits = late('wits'), inline = late('inline'), kids = late('kids'), langOf = late('langOf'), isRTL = late('isRTL');
	function ids(n, a) { return wits(attr(n, a)).split(' ').filter(Boolean); }

	// every verse or line under a div, with its nodes of one kind: [{ n, items }]; pick(node) says what to keep, null to go inside
	function units(div, pick) {
		var rows = [], cur = null;
		(function walk(x) {
			kids(x).forEach(function(c) {
				if (c.nodeType !== 1) { var t = cur && pick(c); if (t) cur.items.push(t); return; }
				var k = c.localName;
				if (((k === 'ab' || k === 'l' || k === 'p') && (attr(c, 'n') || k === 'p')) || (k === 'milestone' && attr(c, 'unit') === 'verse' && attr(c, 'n'))) { cur = { n: attr(c, 'n'), items: [] }; rows.push(cur); }
				var got = pick(c);
				if (got) { if (!cur) { cur = { n: '', items: [] }; rows.push(cur); } cur.items.push(got); return; }
				if (k !== 'note') walk(c);
			});
		})(div);
		return rows.filter(function(r) { return r.items.length; });
	}
	function model(normDiv, transDiv, root) {
		if (!normDiv) return null;
		var own = {}, n = 0, main = null, glossed = false, word = {};
		if (root) all(root, 'spanGrp').forEach(function(g) {
			if (attr(g, 'type') !== 'gloss') return;
			var l = attr(g, 'xml:lang');
			if (main == null) main = l;
			all(g, 'span').forEach(function(s) { ids(s, 'target').forEach(function(id) {
				var t = text(s), o = own[id] || (own[id] = { gloss: '', more: [], at: n++ });
				if (l !== main) { if (t) o.more.push([l, t]); } else if (!o.gloss) o.gloss = t;
				if (t) glossed = true;
			}); });
		});
		var rows = units(normDiv, function(c) { return c.localName === 'w' ? { id: attr(c, 'xml:id'), node: c } : null; });
		rows.forEach(function(r) {
			r.own = r.items.some(function(w) { return own[w.id]; });
			var last = -1;
			r.items.forEach(function(w, i) { var o = own[w.id]; if (o) last = o.at; w.at = o ? o.at : last + (i + 1) / 1e6; w.gloss = o ? o.gloss : ''; w.more = o ? o.more : []; if (w.id) word[w.id] = w; });
			r.order = r.items.slice().sort(function(a, b) { return a.at - b.at; });
			r.order.forEach(function(w, i) { w.place = i + 1; });
			r.moved = r.items.some(function(w, i) { return w.place !== i + 1; });
			r.items.forEach(function(w) { w.moved = r.moved; });
		});
		// the translation's phrases, each with the words it renders: <seg corresp>, or the links between two texts of <w>
		var links = {}, trans = [], aligned = false;
		if (transDiv) {
			var segs = all(transDiv, 'seg').some(function(s) { return ids(s, 'corresp').length; });
			if (!segs && root) {
				var tgt = {};
				all(transDiv, 'w').forEach(function(w) { if (attr(w, 'xml:id')) tgt[attr(w, 'xml:id')] = 1; });
				all(root, 'linkGrp').forEach(function(lg) {
					if (attr(lg, 'type') === 'translation-alignment') all(lg, 'link').forEach(function(lk) {
						var r = ids(lk, 'target'), s = r.filter(function(id) { return word[id]; }), t = r.filter(function(id) { return tgt[id]; });
						if (s.length && t.length) t.forEach(function(id) { links[id] = { src: s, key: r.join(' ') }; });
					});
				});
			}
			trans = units(transDiv, function(c) {
				if (c.nodeType !== 1) return !segs && Object.keys(links).length && !/[\p{L}\p{N}]/u.test(c.nodeValue) ? null : c.nodeValue.trim() ? { text: c.nodeValue.replace(/\s+/g, ' ').trim(), src: [] } : null;
				if (c.localName === 'seg' && ids(c, 'corresp').length) return { text: text(c), src: ids(c, 'corresp') };
				if (c.localName === 'w') { var l = links[attr(c, 'xml:id')]; return { text: text(c), src: l ? l.src : [], key: l && l.key }; }
				return c.localName === 'gap' ? { text: '[…]', src: [] } : null;
			});
			trans.forEach(function(r) {
				// neighbouring words of one link are one phrase
				r.items = r.items.reduce(function(a, x) { var p = a[a.length - 1]; if (p && x.key && p.key === x.key) p.text += ' ' + x.text; else a.push(x); return a; }, []);
				if (r.items.some(function(x) { return x.src.length; })) aligned = true;
			});
		}
		if (!aligned && !glossed) return null;
		var sl = langOf(normDiv, root), tl = transDiv ? langOf(transDiv) : '';
		return { rows: rows, trans: aligned ? trans : [], word: word, src: dir(sl), tgt: dir(tl) };
	}
	function dir(l) { return (l ? ' lang="' + esc(l) + '"' : '') + ' dir="' + (isRTL(l) ? 'rtl' : 'ltr') + '"'; }
	function form(w) {
		var c = w.node, t = text(c), tl = P.hebrewTranslit(t);
		return '<span class="w"' + (w.id ? ' data-id="' + esc(w.id) + '"' : '') + (attr(c, 'lemma') ? ' data-lemma="' + esc(attr(c, 'lemma')) + '"' : '') + (attr(c, 'msd') ? ' data-msd="' + esc(attr(c, 'msd')) + '"' : '') + P.senseAttr(w.id) + (tl ? ' data-translit="' + esc(tl) + '"' : '')
			+ ' tabindex="0">' + kids(c).map(function(k) { return inline(k, null, false); }).join('').replace(/\s+/g, ' ').trim() + '</span>';
	}
	function parsing(w) {
		var l = attr(w.node, 'lemma'), m = attr(w.node, 'msd'), r = m && P.readMsd(m);
		return (l ? '<span class="il">' + esc(l) + '</span>' : '') + (m ? '<span class="im" lang="en" dir="ltr">' + esc(r ? r.text : m) + '</span>' : '');
	}
	// its gloss in each further language
	function also(w) { return w.more.map(function(m) { return '<span class="ig"' + dir(m[0]) + '>' + esc(m[1]) + '</span>'; }).join(''); }
	function place(w) { return w.moved ? '<span class="io" title="Place in the reading order">' + w.place + '</span>' : ''; }
	function row(n, cells, d) { return '<div class="v"' + d + '>' + (n ? '<span class="vn">' + esc(n) + '</span>' : '') + cells + '</div>'; }

	function interlinear(normDiv, transDiv, root) {
		var m = model(normDiv, transDiv, root), gl = {};
		if (!m) return '';
		m.trans.forEach(function(r) { r.items.forEach(function(x) { x.src.forEach(function(id, i) { if (i) { if (!gl[id]) gl[id] = null; } else (gl[id] = gl[id] || []).push(x.text); }); }); });
		return m.rows.map(function(r) {
			return row(r.n, r.items.map(function(w) {
				var g = r.own ? esc(w.gloss) : gl[w.id] ? esc(gl[w.id].join(' … ')) : w.id && gl[w.id] === null ? '″' : '';
				return '<span class="iw">' + form(w) + '<span class="ig">' + (g || '&#160;') + '</span>' + also(w) + parsing(w) + place(w) + '</span>';
			}).join(' '), m.src);
		}).join('\n');
	}
	function reverseInterlinear(normDiv, transDiv, root) {
		var m = model(normDiv, transDiv, root);
		if (!m) return '';
		function source(w) { return '<span class="iw">' + form(w) + (w.gloss ? '<span class="ig">' + esc(w.gloss) + '</span>' : '') + also(w) + parsing(w) + place(w) + '</span>'; }
		function cell(head, ws) { return '<span class="iw rv"><span class="rt">' + (head ? esc(head) : '–') + '</span>' + (ws.length ? '<span class="rs"' + m.src + '>' + ws.map(source).join(' ') + '</span>' : '') + '</span>'; }
		var by = {};
		m.trans.forEach(function(r) { by['$' + r.n] = by['$' + r.n] || r; });
		// verses that neither side numbers are matched by their place
		return m.rows.map(function(r, i) {
			var t = r.n ? by['$' + r.n] : m.trans[i], used = {};
			if (!t || !t.items.some(function(x) { return x.src.length; }))
				return r.items.some(function(w) { return w.gloss; }) ? row(r.n, r.order.map(function(w) { return cell(w.gloss, [Object.assign({}, w, { gloss: '' })]); }).join(' '), ' dir="ltr"') : '';
			var cells = t.items.map(function(x) {
				var ws = x.src.map(function(id) { used[id] = 1; return m.word[id]; }).filter(Boolean).sort(function(a, b) { return a.at - b.at; });
				return cell(x.text, ws);
			}).join(' ');
			var rest = r.order.filter(function(w) { return !used[w.id]; });
			return row(r.n, cells + (rest.length ? '<div class="rn"><span>Not rendered:</span> <span' + m.src + '>' + rest.map(source).join(' ') + '</span></div>' : ''), m.tgt);
		}).filter(Boolean).join('\n');
	}

	P.interlinear = interlinear; P.reverseInterlinear = reverseInterlinear;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
