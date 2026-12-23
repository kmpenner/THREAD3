/*
	publish/references.js - the reference systems of a published edition.
	Part of T3PUB. One passage can be found, cited and linked under each.

	A system: { id, name, levels, units: [[ref, label, [row ids]], …] }, the
	units in the order of the text. The first system, "text", is the numbering
	of the edition's units. "lines" (or "pages") is the page, column and line
	of the witness, read from <pb>, <cb> and <lb> in the transcription. Each
	other system comes from the milestones of the edited text, one system to
	an @ed (T3ED.addReferences writes them).

	refSchemes(root, rows, normDiv, diplDiv) -> systems, for html.js
	readSchemes(reading)    -> the systems a reading page carries, for the other files
	refFind(units, query)   -> the indexes a typed reference means
	refSpan(refs)           -> "175.1–4" for a run of references
	refsScript(schemes, title) -> what the reading page carries: the data, and the script
	refsOfRow(schemes, id)  -> { lines: "175.1–4", … }
	referencesTSV(schemes), citationTree(scheme, first)
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var attr = late('attr'), all = late('all'), usfmRef = late('usfmRef'), esc = late('esc');

	function clean(t) { return String(t || '').trim().replace(/^(?:pp?|f|fol|folio)\.?\s*(?=\d)/i, '').replace(/[.\s]+/g, '_'); }
	function isFolio(n) { return /^\d+[a-z]?_?[rv]$/i.test(n); }

	// calls back at every page, column, line, milestone and piece of text, with the row the text is in
	function walk(div, rowOf, on) {
		var row = '';
		(function go(x) {
			for (var c = x.firstChild; c; c = c.nextSibling) {
				if (c.nodeType === 3 || c.nodeType === 4) { if (/\S/.test(c.nodeValue)) on('text', c, row); continue; }
				if (c.nodeType !== 1 || /^(note|fw|figure)$/.test(c.localName)) continue;
				var k = c.localName, n = attr(c, 'n'), was = row, id;
				if (k === 'milestone' && attr(c, 'unit') === 'verse' && !attr(c, 'ed')) { row = rowOf(n, '') || ''; continue; }
				if (/^(pb|cb|lb|milestone)$/.test(k)) { on(k, c, row); continue; }
				if (/^(ab|l|p|s)$/.test(k) && (id = rowOf(k === 's' ? '' : n, attr(c, 'xml:id')))) { row = id; go(c); row = was; continue; }
				go(c);
			}
		})(div);
	}
	function collector() {
		var units = [], by = {};
		return { units: units, add: function(ref, label, row) {
			var u = by['$' + ref];
			if (!u) units.push(u = by['$' + ref] = [ref, label, []]);
			if (row && u[2].indexOf(row) < 0) u[2].push(row);
		} };
	}

	function ownScheme(rows) {
		var c = collector(), cited = rows.filter(function(r) { return r.n; });
		if (!cited.length) return null;
		cited.forEach(function(r) { c.add(r.n, r.n, r.row); });
		var every = function(re) { return cited.every(function(r) { return re.test(r.n); }); };
		var bible = cited.every(function(r) { return /^[1-4]?\s?[A-Za-z]/.test(r.n) && usfmRef(r.n); }), pair = every(/^\d+:\d+[a-z]?$/);
		return { id: 'text', name: bible || pair ? 'Chapter and verse' : 'Passage', levels: bible ? ['book', 'chapter', 'verse'] : pair ? ['chapter', 'verse'] : ['passage'], units: c.units };
	}

	function lineScheme(div, rowOf) {
		if (!div) return null;
		var lines = all(div, 'lb').length > 0, page = '', col = '', line = '', auto = 0, c = collector(), cols = false, folio = false, paged = false;
		if (!lines && !all(div, 'pb').length) return null;
		walk(div, rowOf, function(k, x, row) {
			var n = clean(attr(x, 'n'));
			if (k === 'pb') { page = n; col = line = ''; auto = 0; if (isFolio(n)) folio = true; }
			else if (k === 'cb') { col = n; line = ''; auto = 0; }
			else if (k === 'lb') { line = n || String(++auto); if (/^\d+$/.test(line)) auto = +line; }
			else if (k === 'text' && (lines ? line : page)) {
				if (lines && col) cols = true;
				if (page) paged = true;
				c.add([page, lines ? col : '', lines ? line : ''].filter(Boolean).join('.'),
					[page && (isFolio(page) ? 'fol. ' : 'p. ') + page.replace(/_/g, ' '), lines && col && 'col. ' + col, lines && 'line ' + line].filter(Boolean).join(', '), row);
			}
		});
		if (!c.units.some(function(u) { return u[2].length; })) return null;
		var pg = folio ? 'folio' : 'page', levels = (paged ? [pg] : []).concat(lines && cols ? ['column'] : [], lines ? ['line'] : []);
		var name = levels.length > 2 ? levels[0] + ', column and line' : levels.join(' and ');
		return { id: lines ? 'lines' : 'pages', name: name.charAt(0).toUpperCase() + name.slice(1), levels: levels, units: c.units };
	}

	function milestoneSchemes(root, div, rowOf) {
		var by = {}, order = [], names = {};
		if (!div) return order;
		all(root, 'refsDecl').forEach(function(d) { var id = attr(d, 'xml:id'); if (/^refs-/.test(id) && attr(d, 'n')) names['$' + id.slice(5)] = attr(d, 'n'); });
		walk(div, rowOf, function(k, x, row) {
			if (k === 'milestone') {
				var n = clean(attr(x, 'n')), unit = attr(x, 'unit');
				var ed = attr(x, 'ed').replace(/^#/, '').split(/\s+/)[0], id = ed.replace(/[^\w-]+/g, '-') || 'divisions', s = by['$' + id];
				if (unit === 'absent') { if (s) s.now = []; return; }
				if (!n || !unit) return;
				if (/^(text|lines|pages)$/.test(id)) id += '-2';
				if (!s) order.push(s = by['$' + id] = { id: id, name: names['$' + id] || ed || 'Divisions', levels: [], now: [], c: collector() });
				var i = s.levels.indexOf(unit);
				if (i < 0) i = s.levels.push(unit) - 1;
				s.now = s.now.slice(0, i); s.now[i] = n;
			} else if (k === 'text' && row) order.forEach(function(s) {
				var ref = s.now.filter(Boolean);
				if (ref.length) s.c.add(ref.join('.'), s.levels.map(function(l, i) { return s.now[i] ? l + ' ' + s.now[i].replace(/_/g, ' ') : ''; }).filter(Boolean).join(', '), row);
			});
		});
		return order.map(function(s) { return { id: s.id, name: s.name, levels: s.levels, units: s.c.units }; }).filter(function(s) { return s.units.length; });
	}

	// rows: [{ n, ids, row }], the units of the reading page and the id each has there
	function refSchemes(root, rows, normDiv, diplDiv) {
		var own = ownScheme(rows), byN = {}, byId = {};
		if (!own) return [];
		rows.forEach(function(r) { if (r.n && !byN['$' + r.n]) byN['$' + r.n] = r.row; (r.ids || []).forEach(function(i) { byId['$' + i] = r.row; }); });
		var rowOf = function(n, id) { return (id && byId['$' + id]) || (n && byN['$' + n])
			// a part of a verse the edited text gives whole: 24b in 24
			|| (/\d[a-z]$/.test(n) && byN['$' + n.slice(0, -1)]) || ''; };
		return [own, lineScheme(diplDiv, rowOf) || lineScheme(normDiv, rowOf)].concat(milestoneSchemes(root, normDiv, rowOf)).filter(Boolean);
	}

	/* refFind and refSpan also run in the published pages: each stands alone. */
	function refFind(units, query) {
		var fold = function(t) { return String(t).toLowerCase().replace(/[\s.,:;_]+/g, '.').replace(/^\.|\.$/g, ''); };
		// "p. 175, line 5" is 175.5
		var bare = function(t) { return fold(String(t).toLowerCase().replace(/(^|[\s,;.])(?:pages?|pp?|folios?|fols?|f|columns?|cols?|lines?|ll?|chapters?|ch|verses?|vv?|sections?|§)(?:\.\s*|\s+)(?=\S)/g, '$1 ')); };
		var refs = units.map(function(u) { return fold(u[0]); });
		function where(test) { var o = []; refs.forEach(function(r, i) { if (test(r)) o.push(i); }); return o; }
		function one(q) {
			if (!q) return [];
			var o = where(function(r) { return r === q; });
			if (!o.length) o = where(function(r) { return r.indexOf(q) === 0 && /^[a-z]$/.test(r.slice(q.length)) && /\d$/.test(q); }); // 1.16 for 1.16a and 1.16b
			if (!o.length) o = where(function(r) { return r.indexOf(q + '.') === 0; }); // a whole page or chapter
			if (!o.length) { // the end of a reference, if only one has it: 1.17 for Isa.1.17
				o = where(function(r) { return r.slice(-q.length - 1) === '.' + q; });
				if (!o.length) o = where(function(r) { return /\d$/.test(q) && /[a-z]$/.test(r) && r.slice(-q.length - 2, -1) === '.' + q; });
				if (o.length > 1) o = [];
			}
			if (!o.length) o = where(function(r) { // inside a unit that is itself a run, 12-14
				var m = /^(.*?)(\d+)-(\d+)$/.exec(r), p = /^(.*?)(\d+)$/.exec(q);
				return m && p && m[1] === p[1] && +p[2] >= +m[2] && +p[2] <= +m[3];
			});
			return o;
		}
		function run(q) {
			var o = one(q);
			if (o.length) return o;
			for (var i = q.search(/[-–—]/); i > 0 && i < q.length - 1; i = q.slice(i + 1).search(/[-–—]/) < 0 ? -1 : i + 1 + q.slice(i + 1).search(/[-–—]/)) {
				var a = one(q.slice(0, i).replace(/\.$/, '')), tail = q.slice(i + 1).replace(/^\./, ''), b = [];
				if (!a.length) continue;
				// 175.5-8 means 175.5 to 175.8
				var head = refs[a[0]].split('.');
				for (var k = head.length - 1; k > 0 && !b.length; k--) b = one(head.slice(0, k).concat(tail).join('.'));
				if (!b.length) b = one(tail);
				if (b.length && b[b.length - 1] >= a[0]) { o = []; for (var j = a[0]; j <= b[b.length - 1]; j++) o.push(j); return o; }
			}
			return [];
		}
		var first = run(fold(query));
		return first.length ? first : run(bare(query));
	}
	function refSpan(refs) {
		if (!refs.length) return '';
		var a = refs[0], b = refs[refs.length - 1], x = a.split(/([.:\s])/), y = b.split(/([.:\s])/), i = 0;
		if (a === b) return a;
		while (i < y.length - 1 && x[i] === y[i]) i++;
		if (i % 2) i--; // never begin at a separator
		return a + '–' + y.slice(i).join('');
	}

	// runs in the published page, alone, with the two functions above
	function reader(title, refFind, refSpan) {
		var d = document, S = JSON.parse(d.getElementById('t3refs').textContent), rows = {}, shown = S[0], cite = '';
		function el(tag, props, kids) { var e = d.createElement(tag); Object.keys(props || {}).forEach(function(k) { if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]); }); (kids || []).forEach(function(k) { e.append(k); }); return e; }
		function byId(id) { return S.filter(function(s) { return s.id === id; })[0]; }
		d.querySelectorAll('.facing .col-norm[id]').forEach(function(v) {
			var same = v.dataset.row ? [].slice.call(d.querySelectorAll('.facing .v[data-row="' + v.dataset.row + '"]')) : [v];
			rows['$' + v.id] = { cells: same, labels: same.map(function(c) { return c.querySelector('.vn'); }).filter(Boolean) };
		});
		// the units of a system that a set of rows holds
		function inRows(s, ids) { return s.units.filter(function(u) { return u[2].some(function(r) { return ids.indexOf(r) >= 0; }); }); }
		function label(us) { return us.length === 1 ? us[0][1] : us[0][1] + ' – ' + us[us.length - 1][1]; }
		function hash(s, us) { return '#ref=' + s.id + ':' + encodeURIComponent(us[0][0] + (us.length > 1 ? '-' + us[us.length - 1][0] : '')); }
		function page() { return location.href.split('#')[0]; }

		var pick = el('select', { id: 't3RefPick' }, S.map(function(s) { return el('option', { value: s.id, textContent: s.name }); }));
		var box = el('input', { id: 't3RefQ', type: 'text', autocomplete: 'off', spellcheck: false }), out = el('p', { id: 't3RefOut', 'aria-live': 'polite' });
		var form = el('form', { id: 't3Refs', noValidate: true }, [el('label', { hidden: S.length < 2 }, ['Reference system ', pick]), el('label', {}, ['Go to ', box]), el('button', { type: 'submit', textContent: 'Find' }), out]);
		d.head.append(el('style', { textContent: '#t3Refs{font:.8rem system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:0 0 .8rem}#t3Refs [hidden]{display:none}#t3Refs input,#t3Refs select,#t3Refs button{font:inherit;padding:.2rem .4rem;max-width:100%}#t3Refs input{width:11rem}'
			+ '#t3RefOut{flex-basis:100%;margin:0;overflow-wrap:anywhere}#t3RefOut:empty{display:none}#t3RefOut a{color:inherit}.t3-ref-hit{outline:2px solid var(--accent,#7a2a1e);outline-offset:3px}.facing .vn{cursor:pointer}@media print{#t3Refs{display:none}.t3-ref-hit{outline:0}}' }));
		var facing = d.querySelector('.facing');
		facing.parentNode.insertBefore(form, facing);

		function hint() { box.placeholder = 'e.g. ' + (shown.units.filter(function(u) { return u[2].length; })[0] || shown.units[0])[0]; }
		function number(s) {
			var by = {};
			shown = s; pick.value = s.id; hint();
			s.units.forEach(function(u) { u[2].forEach(function(r) { (by['$' + r] = by['$' + r] || []).push(u[0].replace(/_/g, ' ')); }); });
			Object.keys(rows).forEach(function(k) {
				var t = refSpan(by[k] || []);
				rows[k].labels.forEach(function(v) {
					if (v.dataset.own === undefined) v.dataset.own = v.textContent;
					v.textContent = s === S[0] ? v.dataset.own : t || '–';
				});
			});
		}
		// show a passage: its rows marked, and its reference and link under every system
		function show(s, us, scroll) {
			var ids = [];
			us.forEach(function(u) { u[2].forEach(function(r) { if (ids.indexOf(r) < 0) ids.push(r); }); });
			d.querySelectorAll('.t3-ref-hit').forEach(function(x) { x.classList.remove('t3-ref-hit'); });
			if (!ids.length) { out.textContent = label(us) + ' is in the witness, but outside the text edited here.'; return; }
			var says = S.map(function(x) { var v = x === s ? us : inRows(x, ids); return v.length ? { s: x, us: v } : null; }).filter(Boolean);
			ids.forEach(function(r) { if (rows['$' + r]) rows['$' + r].cells.forEach(function(c) { c.classList.add('t3-ref-hit'); }); });
			var others = says.filter(function(x) { return x.s !== s; }).map(function(x) { return label(x.us); });
			cite = title + ', ' + label(us) + (others.length ? ' (' + others.join('; ') + ')' : '') + (/^https?:$/.test(location.protocol) ? ', ' + page() + hash(s, us) : '');
			var copy = el('button', { type: 'button', id: 't3RefCopy', textContent: 'Copy citation' });
			copy.onclick = function() {
				var done = function() { copy.textContent = 'Copied'; }, no = function() { copy.replaceWith(el('span', { textContent: cite })); };
				if (navigator.clipboard) navigator.clipboard.writeText(cite).then(done, no); else no();
			};
			out.replaceChildren.apply(out, says.reduce(function(a, x, i) { return a.concat(i ? ' · ' : '', x.s.name + ': ', el('a', { href: hash(x.s, x.us), textContent: label(x.us) })); }, []).concat(' ', copy));
			if (!scroll) return;
			var c = rows['$' + ids[0]] && rows['$' + ids[0]].cells.filter(function(x) { return x.offsetParent; })[0];
			if (!c) { var v = d.getElementById('vm-norm'); if (v) v.checked = true; c = d.getElementById(ids[0]); } // a view that has no rows
			if (c) c.scrollIntoView({ block: 'center' });
		}
		function find(s, q, quiet) {
			var i = refFind(s.units, q), from = s;
			// typed under another system than the one chosen
			if (!i.length && !quiet) S.some(function(x) { i = refFind(x.units, q); from = x; return i.length; });
			if (!i.length) { out.textContent = '“' + q + '” is not a reference in this edition. ' + s.name + ' runs from ' + s.units[0][0] + ' to ' + s.units[s.units.length - 1][0] + '.'; return null; }
			var us = i.map(function(k) { return from.units[k]; });
			show(from, us, true);
			return { s: from, us: us };
		}
		function go() {
			var m = /^#ref=([^:]+):(.+)$/.exec(location.hash), q = '';
			if (!m || !byId(m[1])) return;
			try { q = decodeURIComponent(m[2]); } catch (e) { return; }
			number(byId(m[1])); box.value = q; find(byId(m[1]), q, true);
		}
		pick.onchange = function() { number(byId(pick.value)); };
		form.onsubmit = function(e) {
			e.preventDefault();
			if (!box.value.trim()) return;
			var r = find(shown, box.value.trim());
			if (r) try { history.replaceState(null, '', hash(r.s, r.us)); } catch (x) {}
		};
		facing.addEventListener('click', function(e) {
			var v = e.target.closest('.vn'), c = v && v.closest('.v'), id = c && Object.keys(rows).filter(function(k) { return rows[k].cells.indexOf(c) >= 0; })[0];
			var us = id && inRows(shown, [id.slice(1)]);
			if (us && us.length) { show(shown, us); try { history.replaceState(null, '', hash(shown, us)); } catch (x) {} }
		});
		// once the reader scrolls on, the address follows the text again
		['wheel', 'touchmove'].forEach(function(t) { addEventListener(t, function() { if (/^#ref=/.test(location.hash)) try { history.replaceState(null, '', location.pathname + location.search); } catch (x) {} }, { passive: true }); });
		addEventListener('hashchange', go);
		hint(); go();
	}

	function json(x) { return JSON.stringify(x).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' '); }
	function refsScript(schemes, title) {
		if (!schemes.length) return '';
		return '<script type="application/json" id="t3refs">' + json(schemes) + '</scr' + 'ipt>\n<script>(' + reader.toString() + ')(' + json(String(title || 'Edition')) + ', ' + refFind.toString() + ', ' + refSpan.toString() + ');</scr' + 'ipt>\n';
	}
	function readSchemes(reading) {
		var m = /<script type="application\/json" id="t3refs">([\s\S]*?)<\/script>/.exec(String(reading || ''));
		try { return m ? JSON.parse(m[1]) : []; } catch (e) { return []; }
	}
	var made = new WeakMap(); // the references of every row, gathered once for a list of systems
	function refsOfRow(schemes, id) {
		var by = made.get(schemes);
		if (!by) {
			made.set(schemes, by = {});
			schemes.slice(1).forEach(function(s) {
				var rows = {};
				s.units.forEach(function(u) { u[2].forEach(function(r) { (rows['$' + r] = rows['$' + r] || []).push(u[0]); }); });
				Object.keys(rows).forEach(function(r) { (by[r] = by[r] || {})[s.id] = refSpan(rows[r]); });
			});
		}
		return Object.assign({}, by['$' + id]);
	}
	function referencesTSV(schemes) {
		if (schemes.length < 2) return null;
		var cell = function(t) { return String(t || '').replace(/\s+/g, ' '); };
		return ['id'].concat(schemes.map(function(s) { return s.id; })).join('\t') + '\n' + schemes[0].units.reduce(function(a, u) {
			return a.concat(u[2].map(function(id) { var r = refsOfRow(schemes, id); return [id, u[0]].concat(schemes.slice(1).map(function(s) { return r[s.id]; })).map(cell).join('\t'); }));
		}, []).join('\n') + '\n';
	}

	// a system as a DTS 1.0 citation tree: { tree, members }. The first tree of a resource has no identifier.
	function citationTree(scheme, first) {
		var cut = function(ref) { var o = [], re = /[.:\s]+/g, m; while ((m = re.exec(ref))) o.push(ref.slice(0, m.index)); return o.concat(ref); };
		var deep = scheme.levels.length > 1 && scheme.units.every(function(u) { return cut(u[0]).length === scheme.levels.length; });
		var levels = deep ? scheme.levels : [scheme.levels[scheme.levels.length - 1]], seen = {}, members = [];
		scheme.units.forEach(function(u) {
			var path = deep ? cut(u[0]) : [u[0]];
			path.forEach(function(id, i) {
				if (seen['$' + id]) return;
				seen['$' + id] = 1;
				var m = { '@type': 'CitableUnit', identifier: id, level: i + 1, parent: i ? path[i - 1] : null, citeType: levels[i] };
				if (i === path.length - 1 && u[1] !== id) m.dublinCore = { title: u[1] };
				members.push(m);
			});
		});
		var cs = levels.reduceRight(function(inner, l) { var o = { '@type': 'CiteStructure', citeType: l }; if (inner) o.citeStructure = [inner]; return o; }, null);
		var tree = { '@type': 'CitationTree', description: scheme.name, citeStructure: [cs] };
		if (!first) tree.identifier = scheme.id;
		return { tree: tree, members: members };
	}

	P.refSchemes = refSchemes; P.readSchemes = readSchemes; P.refFind = refFind; P.refSpan = refSpan; P.refsScript = refsScript;
	P.refsOfRow = refsOfRow; P.referencesTSV = referencesTSV; P.citationTree = citationTree;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
