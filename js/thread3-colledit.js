/*
	thread3-colledit.js - visual editors for the human's curation of a
	collation (Collate, Apparatus) and of regularisation (Normalize).

	Both edit the model's TEI in place, as an XML document: what the editor
	does not touch is written back as it came.

	T3COLL: the collation as variant units. Each unit shows its readings with
	the witnesses that support them. Drag a witness to another reading to move
	its support; drag a reading onto another to regularise it to that reading
	(a <rdgGrp type="regularized">), here or everywhere the same pair occurs.
	Units can be merged with the next, split, or deleted; readings edited,
	added, typed, or made the base text. The table view shows each witness's
	reading in each unit, as an alignment.

	T3REG: every regularisation, expansion and correction in the edited text,
	grouped by form. Accept, change or reject each one, or all of a form at
	once; select words in the text to add a new one, here or everywhere.

	Usage:
	  T3COLL.mount(el, { xml, onChange })   T3REG.mount(el, { xml, onChange })
*/

var T3XML = (function() {
	var NS = 'http://www.tei-c.org/ns/1.0';
	function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function parse(xml) {
		var src = String(xml || '').replace(/^\s*<\?xml[^>]*\?>/, '');
		var doc = new DOMParser().parseFromString('<t3root xmlns="' + NS + '">' + src + '</t3root>', 'application/xml');
		var err = doc.getElementsByTagName('parsererror')[0];
		if (err) throw new Error(err.textContent.split('\n')[0]);
		return doc;
	}
	function serialize(doc) {
		return new XMLSerializer().serializeToString(doc.documentElement)
			.replace(/^<t3root[^>]*>/, '').replace(/<\/t3root>$/, '').replace(/^<t3root[^>]*\/>$/, '');
	}
	function el(doc, name, attrs, text) {
		var e = doc.createElementNS(NS, name);
		Object.keys(attrs || {}).forEach(function(k) { if (attrs[k] != null && attrs[k] !== '') e.setAttribute(k, attrs[k]); });
		if (text) e.appendChild(doc.createTextNode(text));
		return e;
	}
	function all(node, names) {
		var out = [];
		(function walk(n) {
			for (var c = n.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) {
				if (names.indexOf(c.localName) >= 0) out.push(c);
				walk(c);
			}
		})(node);
		return out;
	}
	// the words a reader sees: expansions over abbreviations, gaps as dots
	function text(n) {
		if (!n) return '';
		if (n.nodeType === 3) return n.nodeValue;
		if (n.nodeType !== 1) return '';
		var t = n.localName;
		if (t === 'note' || t === 'metamark') return '';
		if (t === 'gap') return '…';
		if (t === 'choice') {
			var pick = all(n, ['expan', 'reg', 'corr'])[0] || n.firstElementChild;
			return text(pick);
		}
		var s = '';
		for (var c = n.firstChild; c; c = c.nextSibling) s += text(c);
		return s;
	}
	function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }
	// inline HTML for a reading or passage, markup shown lightly
	function html(n, opts) {
		opts = opts || {};
		if (n.nodeType === 3) return esc(n.nodeValue);
		if (n.nodeType !== 1) return '';
		var t = n.localName, inner = '';
		for (var c = n.firstChild; c; c = c.nextSibling) inner += html(c, opts);
		if (opts.choice && t === 'choice') return opts.choice(n);
		switch (t) {
		case 'gap': return '<span class="cx-gap" title="gap">[…]</span>';
		case 'supplied': return '<span class="cx-sup">[' + inner + ']</span>';
		case 'unclear': return '<span class="cx-unc">' + inner + '</span>';
		case 'choice':
			var a = all(n, ['abbr', 'sic', 'orig'])[0], b = all(n, ['expan', 'corr', 'reg'])[0];
			return '<span class="cx-ch" title="' + esc(norm(text(a || n))) + '">' + (b ? html(b, opts) : inner) + '</span>';
		case 'note': return opts.notes ? '<span class="cx-note">' + inner + '</span>' : '';
		case 'metamark': return '<span class="cx-mm">' + inner + '</span>';
		case 'hi': return '<span class="cx-hi">' + inner + '</span>';
		case 'lb': return opts.lines ? '<br>' : ' ';
		case 'pb': case 'cb': case 'milestone': return '';
		default: return inner;
		}
	}
	function ask(msg, def, opts) {
		if (typeof T3 !== 'undefined' && T3.prompt) return T3.prompt(msg, Object.assign({ defaultValue: def || '' }, opts));
		return Promise.resolve(window.prompt(msg, def || ''));
	}
	function confirm(msg, opts) {
		if (typeof T3 !== 'undefined' && T3.confirm) return T3.confirm(msg, opts);
		return Promise.resolve(window.confirm(msg));
	}
	function alert(msg, opts) {
		if (typeof T3 !== 'undefined' && T3.alert) return T3.alert(msg, opts);
		window.alert(msg);
		return Promise.resolve();
	}
	function form(title, fields, opts) {
		if (typeof T3 !== 'undefined' && T3.formDialog) return T3.formDialog(title, fields, opts);
		var out = {};
		for (var i = 0; i < fields.length; i++) {
			var v = window.prompt(fields[i].label, fields[i].value || '');
			if (v === null) return Promise.resolve(null);
			out[fields[i].name] = v;
		}
		return Promise.resolve(out);
	}
	return { NS: NS, esc: esc, parse: parse, serialize: serialize, el: el, all: all, text: text, norm: norm, html: html, ask: ask, confirm: confirm, alert: alert, form: form };
})();

/* ================= collation ================= */

var T3COLL = (function() {
	var X = T3XML, esc = X.esc;
	var TYPES = ['', 'substantive', 'orthographic', 'regularized', 'omission', 'addition', 'transposition', 'substitution', 'hexaplaric', 'conjecture'];

	function wits(r) { return (r.getAttribute('wit') || '').split(/\s+/).filter(Boolean); }
	function setWits(r, w) { if (w.length) r.setAttribute('wit', w.join(' ')); else r.removeAttribute('wit'); }
	function sig(w) { return w.replace(/^#/, ''); }

	function mount(host, opts) {
		var doc = X.parse(opts.xml), view = 'units', undo = [], tableVerse = null;
		host.innerHTML = '';
		host.classList.add('cx-editor');

		function apps() { return X.all(doc.documentElement, ['app']); }
		function readings(app) { return X.all(app, ['lem', 'rdg']); }
		function loc(app) { return app.getAttribute('n') || app.getAttribute('loc') || app.getAttribute('from') || ''; }
		function witnessList() {
			var ids = X.all(doc.documentElement, ['witness']).map(function(w) { return '#' + (w.getAttribute('xml:id') || ''); }).filter(function(s) { return s.length > 1; });
			apps().forEach(function(a) { readings(a).forEach(function(r) { wits(r).forEach(function(w) { if (ids.indexOf(w) < 0) ids.push(w); }); }); });
			return ids;
		}
		function label(w) {
			var d = X.all(doc.documentElement, ['witness']).filter(function(x) { return '#' + x.getAttribute('xml:id') === w; })[0];
			var l = d && X.all(d, ['label'])[0];
			return l ? X.html(l) : esc(sig(w));
		}
		function snap() { undo.push(X.serialize(doc)); if (undo.length > 60) undo.shift(); }
		function changed() { render(); if (opts.onChange) opts.onChange(X.serialize(doc)); }
		function rename(r, name) {
			var n = X.el(doc, name);
			for (var i = 0; i < r.attributes.length; i++) n.setAttribute(r.attributes[i].name, r.attributes[i].value);
			while (r.firstChild) n.appendChild(r.firstChild);
			r.parentNode.replaceChild(n, r);
			return n;
		}
		function base(app) { return readings(app).filter(function(r) { return r.localName === 'lem'; })[0] || readings(app)[0]; }
		// the reading a witness has in a unit; a witness the unit does not cite agrees with the base
		function readingOf(app, w) {
			return readings(app).filter(function(r) { return wits(r).indexOf(w) >= 0; })[0] || null;
		}
		// a correction witness (corresp to another declared witness) not cited reads with its first hand
		function firstHand(w) {
			var ws = X.all(doc.documentElement, ['witness']);
			var d = ws.filter(function(x) { return '#' + x.getAttribute('xml:id') === w; })[0];
			var c = d && (d.getAttribute('corresp') || '').split(/\s+/)[0];
			return c && c !== w && ws.some(function(x) { return '#' + x.getAttribute('xml:id') === c; }) ? c : null;
		}
		function readsIn(app, w) {
			var r = readingOf(app, w), p = r ? null : firstHand(w);
			return r || (p && readingOf(app, p)) || null;
		}
		function removeEmpty(app) {
			readings(app).forEach(function(r) {
				if (r.localName === 'rdg' && !wits(r).length && !X.norm(X.text(r))) r.parentNode.removeChild(r);
			});
			X.all(app, ['rdgGrp']).forEach(function(g) {
				if (!X.all(g, ['lem', 'rdg']).length) g.parentNode.removeChild(g);
			});
		}
		function moveWitness(app, w, target) {
			readings(app).forEach(function(r) { if (r !== target) setWits(r, wits(r).filter(function(x) { return x !== w; })); });
			var t = wits(target); if (t.indexOf(w) < 0) t.push(w); setWits(target, t);
			removeEmpty(app);
		}
		// reading `r` becomes a regularised form of `to`: both go in one rdgGrp
		function regularize(app, r, to) {
			if (r === to) return;
			// the base stays the base: if it is the one regularised, its target takes over
			if (r.localName === 'lem') { to = rename(to, 'lem'); to.removeAttribute('type'); r = rename(r, 'rdg'); }
			var g = to.parentNode.localName === 'rdgGrp' && to.parentNode.getAttribute('type') === 'regularized' ? to.parentNode : null;
			if (!g) {
				g = X.el(doc, 'rdgGrp', { type: 'regularized' });
				to.parentNode.insertBefore(g, to);
				g.appendChild(to);
			}
			var old = r.parentNode;
			g.appendChild(r);
			r.setAttribute('type', 'orthographic');
			if (old !== g && old.localName === 'rdgGrp' && !X.all(old, ['lem', 'rdg']).length) old.parentNode.removeChild(old);
		}
		function unregularize(r) {
			var g = r.parentNode;
			if (g.localName !== 'rdgGrp') return;
			g.parentNode.insertBefore(r, g.nextSibling);
			if (r.getAttribute('type') === 'orthographic' || r.getAttribute('type') === 'regularized') r.removeAttribute('type');
			var left = X.all(g, ['lem', 'rdg']);
			if (left.length < 2) { left.forEach(function(x) { g.parentNode.insertBefore(x, g); }); g.parentNode.removeChild(g); }
		}
		function mergeNext(i) {
			var A = apps()[i], B = apps()[i + 1];
			if (!B) return;
			var ws = witnessList(), groups = [], baseA = base(A), baseB = base(B);
			ws.forEach(function(w) {
				var ra = readsIn(A, w) || baseA, rb = readsIn(B, w) || baseB;
				var key = X.norm(X.text(ra) + ' ' + X.text(rb));
				var g = groups.filter(function(x) { return x.key === key; })[0];
				if (!g) groups.push(g = { key: key, ra: ra, rb: rb, wits: [] });
				g.wits.push(w);
			});
			var cited = function(w) { return readingOf(A, w) || readingOf(B, w); };
			var na = X.el(doc, 'app', { n: loc(A) === loc(B) || !loc(B) ? loc(A) : loc(A) + '–' + loc(B) });
			if (A.getAttribute('loc') && !A.getAttribute('n')) { na.removeAttribute('n'); na.setAttribute('loc', loc(A)); }
			var baseKey = X.norm(X.text(baseA) + ' ' + X.text(baseB));
			groups.sort(function(x, y) { return (y.key === baseKey) - (x.key === baseKey); });
			groups.forEach(function(g, k) {
				var r = X.el(doc, k === 0 ? 'lem' : 'rdg');
				// a correction reading with its first hand is not cited beside it
				setWits(r, g.wits.filter(cited).filter(function(w) { var p = firstHand(w); return !p || g.wits.indexOf(p) < 0; }));
				[g.ra, g.rb].forEach(function(src, j) {
					if (j) r.appendChild(doc.createTextNode(' '));
					for (var c = src.firstChild; c; c = c.nextSibling) r.appendChild(c.cloneNode(true));
				});
				var ty = g.ra.getAttribute('type') || g.rb.getAttribute('type');
				if (k && ty && ty !== 'orthographic') r.setAttribute('type', ty);
				if (k && !wits(r).length) return;
				na.appendChild(r);
			});
			A.parentNode.insertBefore(na, A);
			A.parentNode.removeChild(A);
			B.parentNode.removeChild(B);
		}
		function split(i) {
			var A = apps()[i], rs = readings(A);
			if (rs.some(function(r) { return r.firstElementChild; })) { flash('Split works on plain-text readings; this unit has markup in a reading. Use the Markup view.'); return; }
			var fields = rs.map(function(r, k) {
				var t = X.norm(r.textContent);
				return { name: 'r' + k, label: r.localName + ' ' + wits(r).map(sig).join(' '), value: t.replace(/^(\S+)\s/, '$1 | ') };
			});
			X.form('Split variant unit', fields, { msg: 'Mark the split point with | in each reading:', okLabel: 'Split' }).then(function(vals) {
				if (!vals) return;
				var parts = rs.map(function(r, k) {
					var m = String(vals['r' + k] || '').split('|');
					return [X.norm(m[0]), X.norm(m.slice(1).join(' '))];
				});
				snap();
				var B = A.cloneNode(true);
				rs.forEach(function(r, k) { r.textContent = parts[k][0]; });
				readings(B).forEach(function(r, k) { r.textContent = parts[k][1]; });
				A.parentNode.insertBefore(B, A.nextSibling);
				// identical readings left in a half are folded together
				[A, B].forEach(function(U) {
					var seen = {};
					readings(U).forEach(function(r) {
						var key = X.norm(r.textContent);
						if (seen[key] && seen[key] !== r) {
							setWits(seen[key], wits(seen[key]).concat(wits(r)));
							r.parentNode.removeChild(r);
						} else seen[key] = r;
					});
					if (readings(U).length < 2) U.setAttribute('type', 'invariant');
				});
				changed();
			});
		}

		var msg = '';
		function flash(m) { msg = m; render(); msg = ''; }

		function chip(w, ui, ri) {
			return '<span class="cx-wit" draggable="true" data-w="' + esc(w) + '" data-u="' + ui + '" data-r="' + ri + '" title="Drag to another reading">' + label(w) + '</span>';
		}
		function readingHTML(r, ui, ri, inGrp) {
			var ty = r.getAttribute('type') || '', isLem = r.localName === 'lem';
			var body = X.html(r);
			var plain = !r.firstElementChild;
			return '<div class="cx-rdg' + (isLem ? ' lem' : '') + (inGrp ? ' reg' : '') + '" data-u="' + ui + '" data-r="' + ri + '">'
				+ '<span class="cx-handle" draggable="true" data-u="' + ui + '" data-r="' + ri + '" title="Drag onto another reading to regularise this one to it">⠿</span>'
				+ '<span class="cx-txt"' + (plain ? ' contenteditable="true" spellcheck="false"' : ' title="Has markup: edit in the Markup view"') + '>' + (X.norm(X.text(r)) ? body : '<i class="cx-om">om.</i>') + '</span>'
				+ '<span class="cx-wits">' + wits(r).map(function(w) { return chip(w, ui, ri); }).join('') + '</span>'
				+ '<span class="cx-ops">'
				+ (inGrp ? '<button data-op="unreg" title="Stop treating this as a spelling of the reading above">un-regularise</button>' : '')
				+ (isLem ? '<span class="cx-base">base</span>' : '<button data-op="base" title="Make this the base text">base</button>')
				+ '<select data-op="type" title="Kind of variant">' + TYPES.map(function(t) { return '<option' + (t === ty ? ' selected' : '') + ' value="' + t + '">' + (t || '—') + '</option>'; }).join('') + (TYPES.indexOf(ty) < 0 ? '<option selected>' + esc(ty) + '</option>' : '') + '</select>'
				+ (isLem ? '' : '<button data-op="del" title="Delete this reading; its witnesses go to the base">✕</button>')
				+ '</span></div>';
		}
		function unitHTML(app, ui) {
			var rs = readings(app), out = '';
			// readings in order, regularised groups boxed
			var done = [];
			for (var c = app.firstChild; c; c = c.nextSibling) {
				if (c.nodeType !== 1) continue;
				if (c.localName === 'rdgGrp') {
					var inner = X.all(c, ['lem', 'rdg']);
					out += '<div class="cx-grp" title="Regularised: these count as one reading">' + inner.map(function(r, k) { return readingHTML(r, ui, rs.indexOf(r), k > 0); }).join('') + '</div>';
				} else if (c.localName === 'lem' || c.localName === 'rdg') out += readingHTML(c, ui, rs.indexOf(c), false);
				else if (c.localName === 'note') out += '<div class="cx-unote">' + X.html(c, { notes: true }) + '</div>';
			}
			var last = ui === apps().length - 1 || loc(apps()[ui + 1]).split(/[–-]/)[0].replace(/[a-z]$/, '') !== loc(app).split(/[–-]/)[0].replace(/[a-z]$/, '');
			return '<div class="cx-unit" data-u="' + ui + '"><div class="cx-uhead"><b>' + esc(loc(app) || '·') + '</b>' + (app.getAttribute('type') ? ' <span class="cx-ty">' + esc(app.getAttribute('type')) + '</span>' : '')
				+ '<span class="sp"></span><button data-op="add" title="Add a reading">+ reading</button><button data-op="split" title="Split into two units">split</button>'
				+ (last ? '' : '<button data-op="merge" title="Merge with the next unit">merge →</button>') + '<button data-op="delunit" title="Delete this unit">✕</button></div>'
				+ out + '</div>';
		}
		function unitsHTML() {
			var as = apps(), byVerse = [], cur = null;
			as.forEach(function(a, i) {
				var v = loc(a).split(/[–-]/)[0].replace(/[a-z]$/, '') || '·';
				if (!cur || cur.v !== v) byVerse.push(cur = { v: v, html: '' });
				cur.html += unitHTML(a, i);
			});
			if (!as.length) return '<p class="hint">No variant units (<code>&lt;app&gt;</code>) in this draft.</p>';
			return byVerse.map(function(g) { return '<div class="cx-verse"><div class="cx-vlab">' + esc(g.v) + '</div><div class="cx-strip">' + g.html + '</div></div>'; }).join('');
		}
		function tableHTML() {
			var as = apps(), verses = [];
			as.forEach(function(a) { var v = loc(a).split(/[–-]/)[0].replace(/[a-z]$/, '') || '·'; if (verses.indexOf(v) < 0) verses.push(v); });
			if (!as.length) return '<p class="hint">No variant units.</p>';
			if (verses.indexOf(tableVerse) < 0) tableVerse = verses[0];
			var units = as.map(function(a, i) { return { a: a, i: i }; }).filter(function(u) { return (loc(u.a).split(/[–-]/)[0].replace(/[a-z]$/, '') || '·') === tableVerse; });
			var ws = witnessList();
			var h = '<div class="cx-tnav">Verse <select id="cxVerse">' + verses.map(function(v) { return '<option' + (v === tableVerse ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>'
				+ '<span class="hint">Colours mark which reading each witness has. Click a cell to change it. A blank cell: the witness is not cited, and agrees with the base'
				+ (ws.some(firstHand) ? ' (a correction witness, with its first hand)' : '') + '.</span></div>'
				+ '<div class="cx-tscroll"><table class="cx-table"><thead><tr><th></th>' + units.map(function(u) { return '<th>' + esc(loc(u.a)) + '</th>'; }).join('') + '</tr></thead><tbody>';
			ws.forEach(function(w) {
				h += '<tr><th>' + label(w) + '</th>' + units.map(function(u) {
					var rs = readings(u.a), r = readingOf(u.a, w), k = r ? rs.indexOf(r) : -1;
					var t = r ? (X.norm(X.text(r)) ? X.html(r) : '<i>om.</i>') : '';
					var reg = r && r.parentNode.localName === 'rdgGrp' ? ' reg' : '';
					return '<td class="cx-c c' + (k < 0 ? 'n' : Math.min(k, 7)) + reg + '" data-u="' + u.i + '" data-w="' + esc(w) + '">' + t + '</td>';
				}).join('') + '</tr>';
			});
			return h + '</tbody></table></div>';
		}
		function classifyReading(r) {
			if (!r) return 'agree';
			if (r.localName === 'lem') return 'base';
			var t = X.norm(X.text(r));
			if (!t) return 'om';
			var ty = (r.getAttribute('type') || '').toLowerCase();
			if (ty === 'orthographic' || (r.parentNode && r.parentNode.localName === 'rdgGrp')) return 'orth';
			return 'subst';
		}
		function synopsisHTML() {
			var as = apps();
			if (!as.length) return '<p class="hint">No variant units to display in synopsis.</p>';
			var ws = witnessList();
			var legend = '<div class="cx-tnav"><span class="hint">Colour-coded column synopsis (PTA Collatio+ style): '
				+ '<span style="background:#e8f5e9;padding:1px 5px;border-radius:3px">base/agree</span> '
				+ '<span style="background:#fff8e1;padding:1px 5px;border-radius:3px">orthographic</span> '
				+ '<span style="background:#ffebee;padding:1px 5px;border-radius:3px">substantive</span> '
				+ '<span style="background:#ede7f6;padding:1px 5px;border-radius:3px">omission</span>. Click any cell to edit.</span></div>';
			var colors = { base: '#e8f5e9', agree: '#f5f5f5', orth: '#fff8e1', subst: '#ffebee', om: '#ede7f6' };
			var h = legend + '<div class="cx-tscroll"><table class="cx-table"><thead><tr><th>Witness</th>'
				+ as.map(function(a) { return '<th>' + esc(loc(a) || '·') + '</th>'; }).join('') + '</tr></thead><tbody>';
			ws.forEach(function(w) {
				h += '<tr><th>' + label(w) + '</th>' + as.map(function(a, i) {
					var r = readingOf(a, w), cls = classifyReading(r);
					var t = r ? (X.norm(X.text(r)) ? X.html(r) : '<i>om.</i>') : '<span class="hint">=</span>';
					return '<td class="cx-c" style="background:' + colors[cls] + '" data-u="' + i + '" data-w="' + esc(w) + '">' + t + '</td>';
				}).join('') + '</tr>';
			});
			return h + '</tbody></table></div>';
		}
		function graphHTML() {
			var as = apps(), verses = [];
			as.forEach(function(a) { var v = loc(a).split(/[–-]/)[0].replace(/[a-z]$/, '') || '·'; if (verses.indexOf(v) < 0) verses.push(v); });
			if (!as.length) return '<p class="hint">No variant units to render as a graph.</p>';
			if (verses.indexOf(tableVerse) < 0) tableVerse = verses[0];
			var units = as.map(function(a, i) { return { a: a, i: i }; }).filter(function(u) { return (loc(u.a).split(/[–-]/)[0].replace(/[a-z]$/, '') || '·') === tableVerse; });
			var colW = 190, rowH = 54, padX = 24, padY = 24;
			var maxR = units.reduce(function(m, u) { return Math.max(m, readings(u.a).length); }, 1);
			var W = padX * 2 + (units.length + 2) * colW, H = padY * 2 + Math.max(2, maxR) * rowH + 20;
			var fill = { base: '#e8f5e9', orth: '#fff8e1', subst: '#ffebee', om: '#ede7f6' };
			var stroke = { base: '#2e7d32', orth: '#f9a825', subst: '#c62828', om: '#6a1b9a' };
			var nodes = [], edges = [];
			var startPt = { x: padX + 36, y: H / 2 };
			nodes.push('<circle cx="' + startPt.x + '" cy="' + startPt.y + '" r="14" fill="#eceff1" stroke="#546e7a"/><text x="' + startPt.x + '" y="' + (startPt.y + 4) + '" text-anchor="middle" font-size="10" fill="#263238">start</text>');
			var prevPts = [{ x: startPt.x + 14, y: startPt.y }];
			units.forEach(function(u, ci) {
				var rs = readings(u.a), cx = padX + (ci + 1) * colW, curPts = [];
				var topY = (H - rs.length * rowH) / 2 + rowH / 2;
				nodes.push('<text x="' + cx + '" y="16" text-anchor="middle" font-size="11" font-weight="600" fill="#555">' + esc(loc(u.a) || ('#' + (ci + 1))) + '</text>');
				rs.forEach(function(r, ri) {
					var cy = topY + ri * rowH, cls = classifyReading(r);
					var txt = X.norm(X.text(r)) || 'om.';
					if (txt.length > 22) txt = txt.slice(0, 21) + '…';
					var ws = wits(r).map(sig).join(' ');
					if (ws.length > 24) ws = ws.slice(0, 23) + '…';
					var rx = cx - 72, ry = cy - 18;
					nodes.push('<g><rect x="' + rx + '" y="' + ry + '" width="144" height="36" rx="6" fill="' + (fill[cls] || '#fff') + '" stroke="' + (stroke[cls] || '#888') + '" stroke-width="1.2"/>'
						+ '<text x="' + cx + '" y="' + (cy - 3) + '" text-anchor="middle" font-size="11" fill="#111">' + esc(txt) + '</text>'
						+ '<text x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle" font-size="9.5" fill="#555">' + esc(ws || '—') + '</text></g>');
					prevPts.forEach(function(pp) {
						edges.push('<path d="M' + pp.x + ',' + pp.y + ' C' + (pp.x + 28) + ',' + pp.y + ' ' + (rx - 28) + ',' + cy + ' ' + rx + ',' + cy + '" fill="none" stroke="#b0bec5" stroke-width="1.2"/>');
					});
					curPts.push({ x: rx + 144, y: cy });
				});
				prevPts = curPts;
			});
			var endPt = { x: padX + (units.length + 1) * colW + 20, y: H / 2 };
			prevPts.forEach(function(pp) {
				edges.push('<path d="M' + pp.x + ',' + pp.y + ' C' + (pp.x + 28) + ',' + pp.y + ' ' + (endPt.x - 42) + ',' + endPt.y + ' ' + (endPt.x - 14) + ',' + endPt.y + '" fill="none" stroke="#b0bec5" stroke-width="1.2"/>');
			});
			nodes.push('<circle cx="' + endPt.x + '" cy="' + endPt.y + '" r="14" fill="#eceff1" stroke="#546e7a"/><text x="' + endPt.x + '" y="' + (endPt.y + 4) + '" text-anchor="middle" font-size="10" fill="#263238">end</text>');
			return '<div class="cx-tnav">Verse <select id="cxVerse">' + verses.map(function(v) { return '<option' + (v === tableVerse ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>'
				+ '<span class="hint">Variant graph of aligned readings and witness support.</span></div>'
				+ '<div class="cx-tscroll"><svg class="cx-graph" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + edges.join('') + nodes.join('') + '</svg></div>';
		}
		function render() {
			host.innerHTML = '<div class="cx-bar"><span class="seg"><button data-view="units" class="' + (view === 'units' ? 'on' : '') + '">Variant units</button>'
				+ '<button data-view="table" class="' + (view === 'table' ? 'on' : '') + '">Table</button>'
				+ '<button data-view="synopsis" class="' + (view === 'synopsis' ? 'on' : '') + '">Synopsis</button>'
				+ '<button data-view="graph" class="' + (view === 'graph' ? 'on' : '') + '">Variant graph</button></span>'
				+ '<span class="hint">Drag a witness to move it to another reading; drag ⠿ onto a reading to regularise to it.</span><span class="sp"></span><button data-op="undo"' + (undo.length ? '' : ' disabled') + '>Undo</button></div>'
				+ (msg ? '<div class="cx-msg">' + esc(msg) + '</div>' : '')
				+ '<div class="cx-body">' + (view === 'units' ? unitsHTML() : view === 'table' ? tableHTML() : view === 'synopsis' ? synopsisHTML() : graphHTML()) + '</div><div class="cx-pop" hidden></div>';
		}

		function at(e) {
			var u = e.closest('[data-u]');
			var app = u && apps()[+u.dataset.u];
			var re = e.closest('.cx-rdg');
			return { app: app, r: re && app ? readings(app)[+re.dataset.r] : null };
		}

		host.addEventListener('click', function(e) {
			var b = e.target.closest('button'), t = e.target;
			if (b && b.dataset.view) { view = b.dataset.view; render(); return; }
			if (b && b.dataset.op === 'undo') { if (undo.length) { doc = X.parse(undo.pop()); changed(); } return; }
			if (b && b.dataset.pick != null) {
				var pp = host.querySelector('.cx-pop'), app0 = apps()[+pp.dataset.u];
				if (b.dataset.pick === 'new') {
					var wPick = pp.dataset.w;
					X.ask('This witness’s reading:', '', { title: 'Witness reading' }).then(function(tx) {
						if (tx === null) return;
						snap();
						var nr = X.el(doc, 'rdg', {}, tx);
						app0.appendChild(nr);
						moveWitness(app0, wPick, nr);
						changed();
					});
					return;
				}
				snap();
				if (b.dataset.pick === 'none') {
					readings(app0).forEach(function(r) { setWits(r, wits(r).filter(function(x) { return x !== pp.dataset.w; })); });
					removeEmpty(app0);
				} else moveWitness(app0, pp.dataset.w, readings(app0)[+b.dataset.pick]);
				changed(); return;
			}
			if (t.closest('.cx-c')) {
				var cell = t.closest('.cx-c'), app1 = apps()[+cell.dataset.u], pop = host.querySelector('.cx-pop');
				pop.dataset.u = cell.dataset.u; pop.dataset.w = cell.dataset.w;
				pop.innerHTML = '<div class="hint">' + esc(sig(cell.dataset.w)) + ' at ' + esc(loc(app1)) + ' reads:</div>'
					+ readings(app1).map(function(r, k) { return '<button data-pick="' + k + '" class="c' + Math.min(k, 7) + '">' + (X.norm(X.text(r)) ? X.html(r) : '<i>om.</i>') + '</button>'; }).join('')
					+ '<button data-pick="new">another reading…</button><button data-pick="none">not cited</button>';
				var rc = cell.getBoundingClientRect(), hc = host.getBoundingClientRect();
				pop.style.left = (rc.left - hc.left) + 'px'; pop.style.top = (rc.bottom - hc.top + 4) + 'px';
				pop.hidden = false; return;
			}
			var pop2 = host.querySelector('.cx-pop'); if (pop2 && !t.closest('.cx-pop')) pop2.hidden = true;
			if (!b) return;
			var c = at(b), i = apps().indexOf(c.app);
			switch (b.dataset.op) {
			case 'add':
				X.form('Add variant reading', [
					{ name: 'text', label: 'The new reading (blank for an omission)', value: '' },
					{ name: 'wit', label: 'Its witnesses, e.g. #B #S', value: '' }
				], { okLabel: 'Add reading' }).then(function(v) {
					if (!v) return;
					if (!v.wit.trim() && !v.text) { flash('A reading needs text or witnesses.'); return; }
					snap();
					var r2 = X.el(doc, 'rdg', {}, v.text);
					c.app.appendChild(r2);
					v.wit.split(/[\s,]+/).filter(Boolean).forEach(function(w) { moveWitness(c.app, w.charAt(0) === '#' ? w : '#' + w, r2); });
					changed();
				});
				return;
			case 'merge': snap(); mergeNext(i); break;
			case 'split': split(i); return;
			case 'delunit':
				X.confirm('Delete the unit at ' + loc(c.app) + '?', { title: 'Delete unit', okLabel: 'Delete', danger: true }).then(function(ok) {
					if (!ok) return;
					snap(); c.app.parentNode.removeChild(c.app); changed();
				});
				return;
			case 'base':
				snap();
				var old = base(c.app);
				if (old && old.localName === 'lem') rename(old, 'rdg');
				var nl = rename(c.r, 'lem'); nl.removeAttribute('type');
				break;
			case 'del':
				snap();
				var bs = base(c.app);
				if (bs && bs !== c.r) setWits(bs, wits(bs).concat(wits(c.r).filter(function(w) { return wits(bs).indexOf(w) < 0; })));
				var par = c.r.parentNode; par.removeChild(c.r);
				if (par.localName === 'rdgGrp' && X.all(par, ['lem', 'rdg']).length < 2) { X.all(par, ['lem', 'rdg']).forEach(function(x) { par.parentNode.insertBefore(x, par); }); par.parentNode.removeChild(par); }
				break;
			case 'unreg': snap(); unregularize(c.r); break;
			default: return;
			}
			changed();
		});
		host.addEventListener('change', function(e) {
			if (e.target.id === 'cxVerse') { tableVerse = e.target.value; render(); return; }
			if (e.target.dataset.op === 'type') {
				var c = at(e.target); snap();
				if (e.target.value) c.r.setAttribute('type', e.target.value); else c.r.removeAttribute('type');
				changed();
			}
		});
		host.addEventListener('focusout', function(e) {
			if (!e.target.classList || !e.target.classList.contains('cx-txt')) return;
			var c = at(e.target), v = X.norm(e.target.textContent.replace(/^om\.$/, ''));
			if (!c.r || v === X.norm(c.r.textContent)) return;
			snap(); c.r.textContent = v; changed();
		});
		host.addEventListener('keydown', function(e) { if (e.key === 'Enter' && e.target.classList.contains('cx-txt')) { e.preventDefault(); e.target.blur(); } });

		var drag = null;
		host.addEventListener('dragstart', function(e) {
			var w = e.target.closest('.cx-wit'), h = e.target.closest('.cx-handle');
			if (w) drag = { kind: 'wit', u: +w.dataset.u, r: +w.dataset.r, w: w.dataset.w };
			else if (h) drag = { kind: 'rdg', u: +h.dataset.u, r: +h.dataset.r };
			else return;
			e.dataTransfer.setData('text/plain', 'cx');
			e.dataTransfer.effectAllowed = 'move';
		});
		host.addEventListener('dragover', function(e) {
			var r = e.target.closest('.cx-rdg');
			if (drag && r && +r.dataset.u === drag.u && !(drag.kind === 'rdg' && +r.dataset.r === drag.r)) {
				e.preventDefault(); r.classList.add('over');
			}
		});
		host.addEventListener('dragleave', function(e) { var r = e.target.closest('.cx-rdg'); if (r) r.classList.remove('over'); });
		host.addEventListener('drop', function(e) {
			var re = e.target.closest('.cx-rdg');
			if (!drag || !re) return;
			e.preventDefault();
			var app = apps()[drag.u], rs = readings(app), to = rs[+re.dataset.r], from = rs[drag.r];
			snap();
			if (drag.kind === 'wit') {
				moveWitness(app, drag.w, to);
				drag = null;
				changed();
			} else {
				var ft = X.norm(X.text(from)), tt = X.norm(X.text(to));
				var others = [];
				apps().forEach(function(a) {
					if (a === app) return;
					var rr = readings(a);
					var f = rr.filter(function(x) { return X.norm(X.text(x)) === ft && x.parentNode.localName !== 'rdgGrp'; })[0];
					var t = rr.filter(function(x) { return X.norm(X.text(x)) === tt; })[0];
					if (f && t && f !== t) others.push([a, f, t]);
				});
				regularize(app, from, to);
				drag = null;
				changed();
				if (others.length) {
					X.confirm('Regularise “' + ft + '” to “' + tt + '” in the ' + others.length + ' other unit' + (others.length > 1 ? 's' : '') + ' where both occur?', { title: 'Regularise across units', okLabel: 'All units', cancelLabel: 'Only this one' }).then(function(ok) {
						if (!ok) return;
						snap();
						others.forEach(function(o) { regularize(o[0], o[1], o[2]); });
						changed();
					});
				}
			}
		});
		host.addEventListener('dragend', function() { drag = null; });

		render();
		return { get: function() { return X.serialize(doc); }, set: function(x) { doc = X.parse(x); undo = []; render(); } };
	}

	return { mount: mount };
})();

/* ================= regularisation ================= */

var T3REG = (function() {
	var X = T3XML, esc = X.esc;
	var KIND = { reg: ['orig', 'reg', 'Regularised'], expan: ['abbr', 'expan', 'Expanded'], corr: ['sic', 'corr', 'Corrected'] };

	function mount(host, opts) {
		var doc = X.parse(opts.xml), undo = [], filter = '', sel = null;
		host.innerHTML = '';
		host.classList.add('rx-editor');

		function choices() {
			return X.all(doc.documentElement, ['choice']).map(function(c) {
				for (var k in KIND) {
					var a = X.all(c, [KIND[k][0]])[0], b = X.all(c, [KIND[k][1]])[0];
					if (a && b) return { c: c, kind: k, from: X.norm(X.text(a)), to: X.norm(X.text(b)), a: a, b: b, inNote: !!closest(c, 'note') };
				}
				return null;
			}).filter(Boolean);
		}
		function closest(n, name) { for (n = n.parentNode; n && n.nodeType === 1; n = n.parentNode) if (n.localName === name) return n; return null; }
		function groups() {
			var g = {};
			choices().forEach(function(x, i) {
				var key = x.kind + '\u0001' + x.from + '\u0001' + x.to;
				(g[key] = g[key] || { kind: x.kind, from: x.from, to: x.to, items: [] }).items.push(i);
			});
			return Object.keys(g).map(function(k) { return g[k]; }).sort(function(a, b) { return a.kind.localeCompare(b.kind) || b.items.length - a.items.length || a.from.localeCompare(b.from); });
		}
		function snap() { undo.push(X.serialize(doc)); if (undo.length > 60) undo.shift(); }
		function changed() { render(); if (opts.onChange) opts.onChange(X.serialize(doc)); }
		// rejecting keeps the witness's own form
		function reject(x) {
			var par = x.c.parentNode;
			while (x.a.firstChild) par.insertBefore(x.a.firstChild, x.c);
			par.removeChild(x.c);
		}
		function setTo(x, v) { x.b.textContent = v; }

		function textHTML() {
			var all = choices();
			var root = X.all(doc.documentElement, ['body'])[0] || doc.documentElement;
			return X.html(root, { notes: true, lines: false, choice: function(c) {
				var i = all.map(function(x) { return x.c; }).indexOf(c);
				if (i < 0) return '<span>' + X.html(c.lastElementChild || c) + '</span>';
				var x = all[i];
				return '<span class="rx-c k-' + x.kind + (sel && sel.indexOf(i) >= 0 ? ' on' : '') + '" data-i="' + i + '" title="' + esc(KIND[x.kind][2] + ': ' + x.from + ' → ' + x.to) + '">' + esc(x.to) + '<sub>' + esc(x.from) + '</sub></span>';
			} }).replace(/(<\/span>|>)\s*\n\s*/g, '$1 ');
		}
		function listHTML() {
			var gs = groups().filter(function(g) { return !filter || g.kind === filter; });
			var counts = {}; choices().forEach(function(x) { counts[x.kind] = (counts[x.kind] || 0) + 1; });
			return '<div class="rx-filter"><button data-f="" class="' + (filter ? '' : 'on') + '">All ' + choices().length + '</button>'
				+ Object.keys(KIND).filter(function(k) { return counts[k]; }).map(function(k) { return '<button data-f="' + k + '" class="k-' + k + (filter === k ? ' on' : '') + '">' + KIND[k][2] + ' ' + counts[k] + '</button>'; }).join('') + '</div>'
				+ (gs.length ? '<table class="rx-list"><thead><tr><th>Witness</th><th></th><th>Edited text</th><th>×</th><th></th></tr></thead><tbody>' + gs.map(function(g) {
					var key = g.items.join(',');
					return '<tr class="k-' + g.kind + (sel && sel.join(',') === key ? ' on' : '') + '" data-items="' + key + '"><td class="rx-from">' + esc(g.from) + '</td><td>→</td>'
						+ '<td><input class="rx-to" value="' + esc(g.to) + '" title="Change the edited form (all ' + g.items.length + ')"></td><td>' + g.items.length + '</td>'
						+ '<td class="rx-ops"><button data-op="reject" title="Keep the witness’s form wherever this occurs">reject</button></td></tr>';
				}).join('') + '</tbody></table>' : '<p class="hint">No regularisations yet. Select words in the text to add one.</p>');
		}
		function render() {
			host.innerHTML = '<div class="cx-bar"><span class="hint">Select words in the text to regularise them. Click a form to find it; change or reject it in the list, for every occurrence at once.</span><span class="sp"></span><button data-op="undo"' + (undo.length ? '' : ' disabled') + '>Undo</button></div>'
				+ '<div class="rx-split"><div class="rx-text tei">' + textHTML() + '</div><div class="rx-side">' + listHTML() + '</div></div>';
		}

		host.addEventListener('click', function(e) {
			var b = e.target.closest('button'), c = e.target.closest('.rx-c'), row = e.target.closest('tr[data-items]');
			if (b && b.dataset.op === 'undo') { if (undo.length) { doc = X.parse(undo.pop()); sel = null; changed(); } return; }
			if (b && b.dataset.f != null) { filter = b.dataset.f; render(); return; }
			if (b && b.dataset.op === 'reject' && row) {
				var xs = choices(), items = row.dataset.items.split(',').map(Number);
				snap(); items.forEach(function(i) { reject(xs[i]); }); sel = null; changed(); return;
			}
			if (c) {
				var i = +c.dataset.i, g = groups().filter(function(g) { return g.items.indexOf(i) >= 0; })[0];
				sel = g ? g.items : [i]; render();
				var r = host.querySelector('tr.on'); if (r) r.scrollIntoView({ block: 'nearest' });
				return;
			}
			if (row && !b && e.target.tagName !== 'INPUT') {
				sel = row.dataset.items.split(',').map(Number); render();
				var f = host.querySelector('.rx-c.on'); if (f) f.scrollIntoView({ block: 'center' });
			}
		});
		host.addEventListener('change', function(e) {
			var row = e.target.closest('tr[data-items]');
			if (!row || !e.target.classList.contains('rx-to')) return;
			var xs = choices(), v = X.norm(e.target.value);
			if (!v) return;
			snap(); row.dataset.items.split(',').map(Number).forEach(function(i) { setTo(xs[i], v); }); changed();
		});
		// selecting words in the text proposes a new regularisation
		host.addEventListener('mouseup', function(e) {
			if (!e.target.closest('.rx-text') || e.target.closest('.rx-c')) return;
			var s = window.getSelection(), word = X.norm(s.toString());
			if (!word || /\n/.test(s.toString())) return;
			X.ask('Regularise “' + word + '” to:', word, { title: 'New regularisation' }).then(function(to) {
				if (to === null || X.norm(to) === word) return;
				var kind = /[̅]/.test(word) ? 'expan' : 'reg';
				snap();
				var n = wrapAll(word, X.norm(to), kind);
				if (!n) { undo.pop(); X.alert('“' + word + '” was not found as plain text (it may span markup).', { title: 'Cannot regularise' }); return; }
				if (n > 1) {
					X.confirm('“' + word + '” occurs ' + n + ' times. Regularise every occurrence?', { title: 'Multiple occurrences', okLabel: 'All occurrences', cancelLabel: 'Only the first' }).then(function(allOcc) {
						var cnt = n;
						if (!allOcc) {
							doc = X.parse(undo[undo.length - 1]); wrapAll(word, X.norm(to), kind, 1); cnt = 1;
						}
						sel = null; changed();
						flashNote('Regularised ' + cnt + ' occurrence' + (cnt > 1 ? 's' : '') + '.');
					});
					return;
				}
				sel = null; changed();
				flashNote('Regularised 1 occurrence.');
			});
		});
		function flashNote(m) { var bar = host.querySelector('.cx-bar .hint'); if (bar) bar.textContent = m; }
		function wrapAll(word, to, kind, limit) {
			var n = 0, re = new RegExp('(^|[^\\p{L}\\p{M}])(' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![\\p{L}\\p{M}])', 'u');
			var skip = ['choice', 'note', 'gap', 'metamark', 'listWit', 'teiHeader'];
			(function walk(node) {
				for (var c = node.firstChild; c; c = c.nextSibling) {
					if (limit && n >= limit) return;
					if (c.nodeType === 1) { if (skip.indexOf(c.localName) < 0) walk(c); continue; }
					if (c.nodeType !== 3) continue;
					var m = re.exec(c.nodeValue);
					if (!m) continue;
					var start = m.index + m[1].length, after = c.splitText(start), rest = after.splitText(m[2].length);
					var ch = X.el(doc, 'choice'), a = X.el(doc, KIND[kind][0], {}, m[2]), b = X.el(doc, KIND[kind][1], {}, to);
					ch.appendChild(a); ch.appendChild(b);
					c.parentNode.replaceChild(ch, after);
					n++;
					c = ch; // continue after the new choice, in `rest`
				}
			})(doc.documentElement);
			return n;
		}

		render();
		return { get: function() { return X.serialize(doc); }, set: function(x) { doc = X.parse(x); undo = []; render(); } };
	}
	return { mount: mount };
})();
