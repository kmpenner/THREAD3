/*
	publish/notes.js - a reader's own notes on a published edition. Part of T3PUB.

	notesScript(repo, title) -> the <script> a page carries. Notes are kept in
	the reader's browser (localStorage) and go nowhere until the reader shares
	one: as a filled-in GitHub issue to the editor (repo = 'owner/name', read
	back by T3ED.readSuggestion as information), or by opening the page in
	Hypothes.is with the note copied. No server, token or account of ours.

	notesPage(notes, source, title) -> a W3C Web Annotation page, the file a
	reader downloads; THREAD3's Commentary imports it (T3ED.readWebAnnotations)
	notesFrom(json) -> the notes in such a file, checked

	A note: { id, row, layer, place, quote, prefix, suffix, text, made, changed, shared? }.
	It holds to its words: when a new version of the edition moves them, they
	are found again by what stands round them, and when they are gone the note
	stays with its passage and says so.
*/
(function(P) {
	var LAYERS = { 'col-norm': 'Text', 'col-dipl': 'Transcription', 'col-trans': 'Translation' };

	/* These two also run in the published page: each stands alone. */
	function notesPage(notes, source, title) {
		return { '@context': 'http://www.w3.org/ns/anno.jsonld', id: 'urn:thread3:notes', type: 'AnnotationPage', label: 'Notes on ' + title, items: notes.map(function(n) {
			var sel = [{ type: 'FragmentSelector', value: n.row }];
			if (n.quote) sel.unshift({ type: 'TextQuoteSelector', exact: n.quote, prefix: n.prefix, suffix: n.suffix });
			return { id: 'urn:uuid:' + n.id, type: 'Annotation', motivation: 'commenting', created: n.made, modified: n.changed,
				body: { type: 'TextualBody', value: n.text, format: 'text/plain', purpose: 'commenting' },
				target: { source: source, selector: sel }, 'thread3:layer': n.layer, 'thread3:place': n.place };
		}) };
	}
	function notesFrom(json) {
		var v = JSON.parse(String(json).replace(/^\uFEFF/, '')), items = v && Array.isArray(v.items) ? v.items : [];
		function s(x, max) { return typeof x === 'string' ? x.slice(0, max) : ''; }
		function when(x) { return typeof x === 'string' && !isNaN(Date.parse(x)) ? new Date(x).toISOString() : new Date(0).toISOString(); }
		return items.map(function(a) {
			if (!a || !a.body || !a.target) return null;
			var sel = [].concat(a.target.selector || []), q = sel.filter(function(x) { return x && x.type === 'TextQuoteSelector'; })[0] || {}, f = sel.filter(function(x) { return x && x.type === 'FragmentSelector'; })[0] || {};
			var body = [].concat(a.body)[0] || {}, id = s(a.id, 200).replace(/^urn:uuid:/, '');
			var n = { id: id, row: s(f.value, 300), layer: /^col-(norm|dipl|trans)$/.test(a['thread3:layer']) ? a['thread3:layer'] : 'col-norm', place: s(a['thread3:place'], 300), quote: s(q.exact, 5000), prefix: s(q.prefix, 200), suffix: s(q.suffix, 200),
				text: s(body.value, 50000), made: when(a.created), changed: when(a.modified || a.created) };
			return n.id && n.row && n.text.trim() ? n : null;
		}).filter(Boolean);
	}

	// runs in the published page, alone, with the two functions above
	function reader(c, notesPage, notesFrom) {
		var d = document, web = /^https?:$/.test(location.protocol), keeps = web || location.protocol === 'file:', mem = [], bad = '', rows = {}, order = [], cur = null, form0 = '';
		// on a site each page has its own notes; pages opened from a disk share one store, so there the title tells them apart
		var KEY = 't3-notes:' + (web ? location.pathname.replace(/index\.html$/, '') : c.title);
		function el(tag, props, kids) { var e = d.createElement(tag); Object.keys(props || {}).forEach(function(k) { if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]); }); (kids || []).forEach(function(k) { e.append(k); }); return e; }
		function page() { return location.href.split('#')[0]; }

		// always read afresh: the same page may be open in another tab
		function load() {
			if (!keeps) return mem.slice();
			var t = localStorage.getItem(KEY);
			if (!t) return [];
			var v = JSON.parse(t);
			if (!Array.isArray(v)) throw new Error('unreadable');
			return v;
		}
		function all() { try { bad = ''; return load(); } catch (e) { bad = 'This browser does not let the page read its stored notes, so notes cannot be kept here.'; return []; } }
		function change(fn) {
			var l;
			try {
				l = fn(load());
				if (keeps) localStorage.setItem(KEY, JSON.stringify(l)); else mem = l;
			} catch (e) { return 'Not saved: this browser refused to store the note. Copy its text before you close the page.'; }
			draw(); return '';
		}

		// the readable text of a cell, spaces run together, and the place in the page of each character
		var SKIP = '.vn,.facs,.t3-id,.mnote,.ln,.fnref,.sug,.t3-nb';
		function read(cell) {
			var text = '', at = [], w = d.createTreeWalker(cell, NodeFilter.SHOW_TEXT), n;
			while ((n = w.nextNode())) {
				if (n.parentElement.closest(SKIP)) continue;
				for (var i = 0; i < n.data.length; i++) {
					var ch = /\s/.test(n.data[i]) ? ' ' : n.data[i];
					if (ch === ' ' && (!text || text[text.length - 1] === ' ')) continue;
					text += ch; at.push([n, i]);
				}
			}
			return { text: text, at: at };
		}
		function find(n) {
			var r = rows['$' + n.row], cell = r && r[n.layer];
			if (!n.quote) return r ? { row: n.row } : null;
			function best(cell) {
				var t = read(cell), i = -1, top = null, score, a, b, k;
				while ((i = t.text.indexOf(n.quote, i + 1)) >= 0) {
					a = t.text.slice(0, i); b = t.text.slice(i + n.quote.length); score = 0;
					for (k = 1; k <= n.prefix.length && a[a.length - k] === n.prefix[n.prefix.length - k]; k++) score++;
					for (k = 0; k < n.suffix.length && b[k] === n.suffix[k]; k++) score++;
					if (!top || score > top.score) top = { score: score, from: t.at[i], to: t.at[i + n.quote.length - 1] };
				}
				return top;
			}
			var hit = cell && best(cell), other = [];
			if (hit) return Object.assign(hit, { row: n.row });
			// moved to another passage: only when one alone has the words
			order.forEach(function(id) { var x = rows['$' + id][n.layer], h = x && best(x); if (h) other.push(Object.assign(h, { row: id })); });
			return other.length === 1 ? other[0] : r ? { row: n.row, lost: true } : null;
		}

		d.querySelectorAll('.facing .col-norm[id]').forEach(function(v) {
			var r = { 'col-norm': v }, vn = v.querySelector('.vn');
			[v.previousElementSibling, v.nextElementSibling].forEach(function(x, i) {
				var k = i ? 'col-trans' : 'col-dipl';
				if (x && x.classList.contains(k) && !x.classList.contains('dipl-block')) r[k] = x;
			});
			r.place = vn ? (vn.dataset.own || vn.textContent).trim() : v.id;
			rows['$' + v.id] = r; order.push(v.id);
		});
		var facing = d.querySelector('.facing'), bar = d.querySelector('.t3-tools');
		if (!order.length || !facing || !bar) return;
		d.head.append(el('style', { textContent: '#t3Notes,.t3-nd,#t3NoteAdd{font:.9rem/1.45 system-ui,sans-serif}#t3Notes{border:1px solid var(--rule,#cbd5e1);border-radius:8px;padding:.6rem .9rem;margin:0 0 1rem}#t3Notes h2{font-size:1rem;margin:0 0 .3rem}#t3Notes ol{list-style:none;margin:.5rem 0;padding:0;max-height:24rem;overflow:auto}#t3Notes li{border-top:1px solid var(--rule,#ddd);padding:.5rem 0}'
			+ '#t3Notes q,.t3-nt{white-space:pre-wrap;overflow-wrap:anywhere}.t3-nt{margin:.2rem 0}#t3Notes p{margin:.3rem 0}#t3Notes button,#t3Notes .t3-file,.t3-nd button,#t3NoteAdd{font:inherit;padding:.25rem .6rem;margin:0 .3rem .3rem 0;border:1px solid #94a3b8;border-radius:4px;background:var(--paper,#fff);color:inherit;cursor:pointer}.t3-warn{color:var(--flag,#a35a00)}'
			+ '#t3NoteAdd{position:absolute;z-index:20;box-shadow:0 2px 6px rgba(0,0,0,.25);margin:0}.t3-nb{font:.75rem/1 system-ui,sans-serif;margin-left:.4rem;padding:.2rem .35rem;border:1px solid var(--hl2-edge,#e0b84a);border-radius:4px;background:var(--hl,#f3e2b8);color:inherit;cursor:pointer}'
			+ '.t3-nd{max-width:34rem;width:calc(100% - 2rem);box-sizing:border-box;border:1px solid #94a3b8;border-radius:8px;max-height:90vh;overflow:auto;background:var(--paper,#fff);color:var(--ink,#222)}.t3-nd h2{margin:.2rem 0 .5rem;font-size:1.1rem}.t3-nd label{display:block;margin:.5rem 0}.t3-nd input,.t3-nd select,.t3-nd textarea{display:block;width:100%;box-sizing:border-box;font:inherit;padding:.3rem}'
			+ '.t3-nd textarea{min-height:7rem}#t3Notes [hidden],.t3-nd [hidden],#t3NoteAdd[hidden],#t3Notes[hidden]{display:none}.t3-file{display:inline-block}#t3Notes a{color:inherit}.t3-file input{position:absolute;opacity:0;width:1px;height:1px}.t3-file:focus-within{outline:2px solid}::highlight(t3-notes){background-color:var(--hl2,#fde68a);color:var(--ink,#222)}@media print{#t3Notes,#t3NoteAdd,.t3-nb{display:none!important}}' }));

		/* ---- the list ---- */
		var open = el('button', { type: 'button', id: 't3NotesOpen', 'aria-expanded': 'false', 'aria-controls': 't3Notes' });
		var list = el('ol'), say = el('p', { id: 't3NotesSay', role: 'status' }), file = el('input', { type: 'file', accept: '.json,application/json' });
		var add = el('button', { type: 'button', id: 't3NoteNew', textContent: 'Add a note' }), save = el('button', { type: 'button', id: 't3NotesSave', textContent: 'Download my notes' });
		var box = el('section', { id: 't3Notes', hidden: true, 'aria-label': 'My notes' }, [el('h2', { textContent: 'My notes' }),
			el('p', { textContent: keeps ? 'Only you can see these. They are kept in this browser and sent nowhere unless you share one. Clearing the browser’s data deletes them, so download a copy of any you want to keep.' : 'This is a preview: notes made here are lost when it closes.' }),
			add, save, el('label', { className: 't3-file' }, ['Open a notes file', file]), say, list]);
		bar.append(open); facing.parentNode.insertBefore(box, facing);
		open.onclick = function() { box.hidden = !box.hidden; open.setAttribute('aria-expanded', String(!box.hidden)); };

		function show(n) {
			var f = find(n), r = f && rows['$' + f.row], v = r && (r[n.layer] || r['col-norm']);
			if (!v) return;
			if (!v.offsetParent) { // a view that hides it
				var vm = n.layer === 'col-dipl' && d.getElementById('vm-both') || d.getElementById('vm-norm');
				if (vm) vm.checked = true;
				if (!v.offsetParent) v = r['col-norm'];
			}
			v.scrollIntoView({ block: 'center' });
		}
		function item(n, f) {
			var b = function(t, fn) { var x = el('button', { type: 'button', textContent: t, 'aria-label': t + ': note on ' + n.place }); x.onclick = fn; return x; };
			var place = f ? el('a', { href: '#' + encodeURIComponent(f.row), textContent: rows['$' + f.row].place }) : el('span', { textContent: n.place });
			if (f) place.onclick = function(e) { e.preventDefault(); show(n); };
			return el('li', { id: 't3note-' + n.id, tabIndex: -1 }, [place, ' · ' + c.layers[n.layer] + ' '].concat(n.quote ? [el('q', { textContent: n.quote, dir: 'auto' })] : [], [el('p', { className: 't3-nt', textContent: n.text, dir: 'auto' })],
				!f ? [el('p', { className: 't3-warn', textContent: 'This passage is not in the current version of the edition.' })] : f.lost ? [el('p', { className: 't3-warn', textContent: 'The words you marked have changed in the current version of the edition.' })] : [],
				n.shared ? [el('p', { textContent: 'Opened for sharing on ' + n.shared.slice(0, 10) + '. Editing or deleting it here does not change what was shared.' })] : [],
				[b('Edit', function() { edit(n); }), b('Share…', function() { share(n); }), b('Delete', function() {
					if (!keeps || confirm('Delete your note on ' + n.place + '? This cannot be undone.')) say.textContent = change(function(l) { return l.filter(function(x) { return x.id !== n.id; }); });
				})]));
		}
		function draw() {
			var l = all(), by = {}, ranges = [];
			open.textContent = 'My notes' + (l.length ? ' (' + l.length + ')' : '');
			save.disabled = !l.length;
			if (bad) say.textContent = bad;
			d.querySelectorAll('.t3-nb').forEach(function(x) { x.remove(); });
			var placed = l.map(function(n) { return { n: n, f: find(n) }; }).sort(function(a, b) { return (a.f ? order.indexOf(a.f.row) : 1e9) - (b.f ? order.indexOf(b.f.row) : 1e9) || (a.n.made < b.n.made ? -1 : 1); });
			list.replaceChildren.apply(list, placed.map(function(x) {
				if (x.f) {
					var r0 = rows['$' + x.f.row], k = x.f.row + ' ' + (r0[x.n.layer] ? x.n.layer : 'col-norm');
					(by[k] = by[k] || []).push(x.n);
					if (x.f.from) { var r = d.createRange(); r.setStart(x.f.from[0], x.f.from[1]); r.setEnd(x.f.to[0], x.f.to[1] + 1); ranges.push(r); }
				}
				return item(x.n, x.f);
			}));
			Object.keys(by).forEach(function(k) {
				var at = k.lastIndexOf(' '), r = rows['$' + k.slice(0, at)], cell = r[k.slice(at + 1)], b = el('button', { type: 'button', className: 't3-nb', textContent: by[k].length + (by[k].length > 1 ? ' notes' : ' note'), 'aria-label': 'Show your notes on ' + r.place });
				b.onclick = function() { box.hidden = false; open.setAttribute('aria-expanded', 'true'); var li = d.getElementById('t3note-' + by[k][0].id); li.scrollIntoView({ block: 'center' }); li.focus({ preventScroll: true }); };
				cell.insertBefore(b, [].filter.call(cell.children, function(x) { return x.classList.contains('mnote'); })[0] || null);
			});
			// painted, not marked up, so the text itself is never touched; a browser without this shows the buttons only
			if (typeof Highlight !== 'undefined' && CSS.highlights) CSS.highlights.set('t3-notes', new (Function.prototype.bind.apply(Highlight, [null].concat(ranges)))());
		}

		/* ---- writing one ---- */
		var fRow = el('select', { id: 't3NoteRow' }), fQuote = el('p', { id: 't3NoteQuote', dir: 'auto' }), fText = el('textarea', { id: 't3NoteText', dir: 'auto' }), fMsg = el('p', { role: 'alert', className: 't3-warn' }), fNo = el('button', { type: 'button', textContent: 'Cancel' });
		var fRowL = el('label', {}, ['Passage', fRow]), form = el('form', { method: 'dialog', noValidate: true }, [el('h2', { textContent: 'Your note' }), fRowL, fQuote, el('label', {}, ['Note', fText]), el('p', { textContent: keeps ? 'Kept in this browser only, until you share it.' : 'This is a preview: the note is not kept.' }), fMsg, el('button', { type: 'submit', textContent: 'Save' }), fNo]);
		var dlg = el('dialog', { id: 't3NoteForm', className: 't3-nd', 'aria-label': 'Your note' }, [form]);
		d.body.append(dlg);
		function uuid() { return crypto.randomUUID ? crypto.randomUUID() : 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2); }
		function edit(n) {
			cur = n; fMsg.textContent = '';
			if (!fRow.options.length) order.forEach(function(id) { fRow.append(el('option', { value: id, textContent: rows['$' + id].place })); });
			fRowL.hidden = !!(n.quote || n.id);
			fRow.value = n.row || order[0];
			fQuote.textContent = n.quote ? n.place + ': “' + n.quote + '”' : n.id ? n.place : ''; fQuote.hidden = !fQuote.textContent;
			fText.value = form0 = n.text || ''; dlg.showModal(); fText.focus();
		}
		function leave() { return !keeps || fText.value === form0 || confirm('Close without saving what you wrote?'); }
		fNo.onclick = function() { if (leave()) dlg.close(); };
		dlg.addEventListener('cancel', function(e) { if (e.target === dlg && !leave()) e.preventDefault(); });
		add.onclick = function() { edit({ layer: 'col-norm', quote: '', prefix: '', suffix: '' }); };
		form.onsubmit = function(e) {
			e.preventDefault();
			var t = fText.value.trim(), now = new Date().toISOString();
			if (!t) { fMsg.textContent = 'Write something first.'; return; }
			var n = Object.assign({}, cur, { text: t, changed: now });
			if (!n.id) { n.id = uuid(); n.made = now; if (!n.row) { n.row = fRow.value; n.place = rows['$' + n.row].place; } }
			// a note edited here and deleted in another tab comes back rather than being lost
			fMsg.textContent = change(function(l) { var i = l.findIndex(function(x) { return x.id === n.id; }); if (i < 0) l.push(n); else l[i] = n; return l; });
			if (!fMsg.textContent) dlg.close();
		};

		/* ---- from words selected in the text ---- */
		var near = el('button', { type: 'button', id: 't3NoteAdd', textContent: 'Add a note', hidden: true }), picked = null, tm = 0;
		d.body.append(near);
		function selected() {
			var s = getSelection();
			if (!s.rangeCount || s.isCollapsed) return null;
			var r = s.getRangeAt(0), a = r.startContainer, from = (a.nodeType === 1 ? a : a.parentElement), cell = from && from.closest('.facing .v'), hit = null;
			if (!cell) return null;
			order.some(function(id) { return Object.keys(c.layers).some(function(k) { if (rows['$' + id][k] !== cell) return false; hit = { row: id, layer: k }; return true; }); });
			if (!hit) return null;
			// a selection that runs on into the next passage is cut at the end of this one
			var t = read(cell), i = 0, j = t.at.length;
			var inside = function(p) { return r.comparePoint(p[0], p[1]); };
			while (i < j && inside(t.at[i]) < 0) i++;
			while (j > i && (inside(t.at[j - 1]) > 0 || (r.endContainer === t.at[j - 1][0] && r.endOffset <= t.at[j - 1][1]))) j--;
			while (i < j && t.text[i] === ' ') i++;
			while (j > i && t.text[j - 1] === ' ') j--;
			if (i >= j) return null;
			return Object.assign(hit, { place: rows['$' + hit.row].place, quote: t.text.slice(i, j), prefix: t.text.slice(Math.max(0, i - 32), i), suffix: t.text.slice(j, j + 32), box: r.getBoundingClientRect() });
		}
		d.addEventListener('selectionchange', function() {
			clearTimeout(tm);
			tm = setTimeout(function() {
				if (dlg.open || give.open) return;
				picked = selected(); near.hidden = !picked;
				if (!picked) return;
				near.style.top = (scrollY + picked.box.bottom + 8) + 'px';
				near.style.left = Math.max(8, Math.min(scrollX + picked.box.left, scrollX + d.documentElement.clientWidth - near.offsetWidth - 8)) + 'px';
			}, 200);
		});
		near.onmousedown = function(e) { e.preventDefault(); }; // keep the selection
		near.onclick = function() { var p = picked; near.hidden = true; if (!p) return; delete p.box; edit(p); };

		/* ---- sharing one ---- */
		var gText = el('textarea', { id: 't3ShareText', dir: 'auto' }), gName = el('input', { id: 't3ShareName', autocomplete: 'name' }), gMsg = el('p', { role: 'alert', className: 't3-warn' }), gNo = el('button', { type: 'button', textContent: 'Cancel' });
		var gHub = el('button', { type: 'button', id: 't3ShareEditor', textContent: 'To the editor, on GitHub' }), gHyp = el('button', { type: 'button', id: 't3ShareHyp', textContent: 'On Hypothes.is' }), gCopy = el('button', { type: 'button', id: 't3ShareCopy', textContent: 'Copy the text' });
		var gNameL = el('label', { hidden: !c.repo }, ['Name to be credited, for the editor (optional)', gName]);
		var give = el('dialog', { id: 't3Share', className: 't3-nd', 'aria-label': 'Share a note' }, [el('h2', { textContent: 'Share this note' }), el('label', {}, ['What will be shared (you can change it)', gText]), gNameL,
			el('p', { hidden: !c.repo, textContent: 'To the editor: opens a filled-in form on GitHub for you to submit. You need a free GitHub account, and what you submit is public.' }),
			el('p', { hidden: !web, textContent: 'On Hypothes.is: copies the text and opens this page there. Select the words, choose Annotate, paste, and pick who may see it. You need a free Hypothes.is account.' }), gMsg, gHub, gHyp, gCopy, gNo]);
		gHub.hidden = !c.repo; gHyp.hidden = !web;
		d.body.append(give);
		function share(n) { cur = n; gMsg.textContent = ''; gText.value = (n.quote ? '“' + n.quote + '”\n\n' : '') + n.text; give.showModal(); gText.focus(); }
		function went() { change(function(l) { l.forEach(function(x) { if (x.id === cur.id) x.shared = new Date().toISOString(); }); return l; }); give.close(); }
		function copy() { return navigator.clipboard ? navigator.clipboard.writeText(gText.value) : Promise.reject(); }
		function go(u) { el('a', { href: u, target: '_blank', rel: 'noopener' }).click(); }
		gNo.onclick = function() { give.close(); };
		gCopy.onclick = function() { copy().then(function() { gMsg.textContent = 'Copied.'; }, function() { gText.select(); gMsg.textContent = 'This browser does not allow copying from here. The text is selected: copy it yourself.'; }); };
		gHub.onclick = function() {
			var t = gText.value.trim();
			if (!t) { gMsg.textContent = 'There is nothing to share.'; return; }
			var parts = [['Kind', 'A reader’s note'], ['Place', cur.place + ' (' + c.layers[cur.layer].toLowerCase() + ')'], ['Information', t], ['Credit as', gName.value.trim()], ['Edition', c.title + (web ? '\n' + page() + '#' + encodeURIComponent(cur.row) : '')]];
			var body = parts.map(function(p) { return '### ' + p[0] + '\n\n' + (p[1].replace(/^[ \t]*#+[ \t]*/gm, '') || '_No response_'); }).join('\n\n');
			var u = 'https://github.com/' + c.repo + '/issues/new?title=' + encodeURIComponent('Note: ' + cur.place.slice(0, 80)) + '&body=' + encodeURIComponent(body);
			if (u.length > 7500) { gMsg.textContent = 'That is too long to send this way. Shorten it, or copy it and paste it into an issue yourself.'; return; }
			go(u); went();
		};
		gHyp.onclick = function() {
			copy().then(function() { go('https://hyp.is/go?url=' + encodeURIComponent(page())); went(); }, function() { gText.select(); gMsg.textContent = 'The note could not be copied for you. Copy the selected text, then open https://hyp.is/go?url=' + page(); });
		};

		/* ---- a copy to keep ---- */
		save.onclick = function() {
			var u = URL.createObjectURL(new Blob([JSON.stringify(notesPage(all(), web ? page() : 'urn:thread3:edition', c.title), null, 1)], { type: 'application/json' }));
			el('a', { href: u, download: 'my-notes.json' }).click(); setTimeout(function() { URL.revokeObjectURL(u); }, 1000);
		};
		file.onchange = function() {
			var f = file.files[0];
			if (!f) return;
			f.text().then(function(t) {
				var got = notesFrom(t), n = 0;
				if (!got.length) throw new Error('none');
				var no = change(function(l) {
					got.forEach(function(g) { var i = l.findIndex(function(x) { return x.id === g.id; }); if (i < 0) { l.push(g); n++; } else if (g.changed > l[i].changed) { l[i] = Object.assign({}, l[i], g); n++; } });
					return l;
				});
				say.textContent = no || (n ? n + (n === 1 ? ' note' : ' notes') + ' added or updated.' : 'You already have these notes.');
			}).catch(function() { say.textContent = 'No notes could be read from that file.'; }).then(function() { file.value = ''; });
		};
		addEventListener('storage', function(e) { if (e.key === KEY || e.key === null) draw(); });
		// transliteration replaces the words on the page
		var tx = d.getElementById('t3Translit');
		if (tx) tx.addEventListener('change', function() { setTimeout(draw, 0); });
		draw();
	}

	function notesScript(repo, title) {
		var c = JSON.stringify({ repo: /^[\w.-]+\/[\w.-]+$/.test(repo || '') ? repo : '', title: String(title || 'Edition').slice(0, 200), layers: LAYERS }).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
		return '<script>(' + reader.toString() + ')(' + c + ', ' + notesPage.toString() + ', ' + notesFrom.toString() + ');</scr' + 'ipt>\n';
	}
	P.notesScript = notesScript; P.notesPage = notesPage; P.notesFrom = notesFrom;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
