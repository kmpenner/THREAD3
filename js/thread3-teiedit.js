/*
	thread3-teiedit.js - the human's editor for TEI, used at the curate step.

	The model drafts TEI; the editor corrects it. Rather than convert that TEI
	into another editor's model and back (which loses whatever the other model
	lacks), this edits the TEI itself: every element becomes an HTML element
	that remembers its tag and attributes, so serialising walks the same tree
	back out. Markup the editor has no button for still survives untouched.

	The toolbar is chosen per phase: transcription marks (unclear, supplied,
	gap, abbreviation, correction, breaks) for transcribe and reread, names and
	dates for entities, and so on. Clicking any marked text shows its tag and
	attributes for editing, or for removing the markup.

	Usage:
	  var ed = T3TEI.mount(el, { xml: '...', tools: T3TEI.toolsFor('transcribe'), onChange: function(xml) {} });
	  ed.get()        current TEI
	  ed.set(xml)     replace content
	  ed.insert(text) put text (a sign) in at the cursor
	With opts.signs (T3ED.signPalette(project)), a Signs button opens a row of
With opts.allowed(element) tools whose markup the project schema excludes are
hidden; with opts.spec ({element(name), attributes(name)}, from T3ED's spec index)
the inspector glosses the element, offers listed values and adds attributes by name.
	sigla, critical signs and diacritics that go in at the cursor.
*/

var T3TEI = (function() {

	var TEI_NS = 'http://www.tei-c.org/ns/1.0';

	// elements laid out as blocks; everything else flows inline
	var BLOCK = /^(TEI|teiHeader|fileDesc|titleStmt|publicationStmt|sourceDesc|encodingDesc|profileDesc|revisionDesc|text|front|body|back|div|ab|p|head|lg|l|note|listApp|app|listBibl|bibl|listPerson|person|listPlace|place|listOrg|org|msDesc|msIdentifier|msContents|msItem|physDesc|objectDesc|supportDesc|layoutDesc|layout|handDesc|handNote|decoDesc|history|origin|provenance|acquisition|additional|summary|list|item|table|row|cell|listWit|witness|standOff|facsimile|surface|zone|linkGrp|spanGrp|interpGrp|interp|castList|sp|quote|cit|linkGrp)$/;
	// shown as a labelled chip, never edited as text
	// a bracketed line number, so "3" before "2 Salt" never reads as "32 Salt"
	function lnLabel(n) { return n ? '[' + esc(n) + ']' : ''; }
	var CHIP = /^(lb|pb|cb|milestone|gap|space|anchor|ptr|link|graphic|handShift|caesura|fw)$/;

	function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
	function escAttr(s) { return esc(s).replace(/"/g, '&quot;'); }
	function ask(msg, def, opts) {
		if (typeof T3 !== 'undefined' && T3.prompt) return T3.prompt(msg, Object.assign({ defaultValue: def || '' }, opts));
		return Promise.resolve(window.prompt(msg, def || ''));
	}
	function askForm(title, fields, opts) {
		if (typeof T3 !== 'undefined' && T3.formDialog) return T3.formDialog(title, fields, opts);
		var out = {};
		for (var i = 0; i < fields.length; i++) {
			var v = window.prompt(fields[i].label, fields[i].value || '');
			if (v === null) return Promise.resolve(null);
			out[fields[i].name] = v;
		}
		return Promise.resolve(out);
	}
	function thenVal(val, fn) {
		if (val && typeof val.then === 'function') val.then(fn); else fn(val);
	}

	/* ---------- TEI -> editable HTML ---------- */

	function parse(xml) {
		var src = String(xml || '').replace(/^\s*<\?xml[^>]*\?>/, '');
		var doc = new DOMParser().parseFromString('<t3root xmlns="' + TEI_NS + '">' + src + '</t3root>', 'application/xml');
		var err = doc.getElementsByTagName('parsererror')[0];
		if (err) throw new Error(err.textContent.split('\n')[0]);
		return doc.documentElement;
	}

	function chipLabel(t, a) {
		switch (t) {
		case 'lb': return a.n || '';
		case 'pb': return 'page ' + (a.n || '');
		case 'cb': return 'col ' + (a.n || '');
		case 'milestone': return (a.unit || 'milestone') + ' ' + (a.n || '');
		case 'gap': return '[' + (a.quantity ? a.quantity + ' ' + (a.unit || '').replace(/character/, 'ch') : '…') + (a.reason ? ' ' + a.reason : '') + ']';
		case 'space': return '␣';
		default: return t + (a.n ? ' ' + a.n : '');
		}
	}

	var RTL_LANG = /^(he|hbo|arc|syc|syr|ar|fa|ur|sam|smp|yi|jpa|tmr)(-|$)/i;
	function toHTML(node, doc) {
		if (node.nodeType === 3) return doc.createTextNode(node.nodeValue);
		if (node.nodeType === 8) { var c = doc.createElement('span'); c.className = 't3x-raw'; c.contentEditable = 'false'; c.dataset.raw = '<!--' + node.nodeValue + '-->'; if (node.nodeValue.trim()) { c.textContent = '‹…›'; c.title = 'Comment: ' + node.nodeValue.trim(); } else c.className += ' t3x-raw-empty'; return c; }
		if (node.nodeType === 7) { var p = doc.createElement('span'); p.className = 't3x-raw'; p.contentEditable = 'false'; p.dataset.raw = '<?' + node.target + ' ' + node.data + '?>'; p.textContent = '<?' + node.target + '?>'; return p; }
		if (node.nodeType !== 1) return null;
		var t = node.localName === node.nodeName ? node.localName : node.nodeName;
		var attrs = {};
		for (var i = 0; i < node.attributes.length; i++) attrs[node.attributes[i].name] = node.attributes[i].value;
		var el = doc.createElement(BLOCK.test(node.localName) ? 'div' : 'span');
		el.className = 't3x t3x-' + node.localName;
		el.dataset.t = t;
		el.dataset.a = JSON.stringify(attrs);
		// a line or passage in another script runs in its own direction (Hebrew in a Greek text, Greek in a Syriac one)
		if (attrs['xml:lang']) el.dir = RTL_LANG.test(attrs['xml:lang']) ? 'rtl' : 'ltr';
		if (node.localName === 'note' && node.parentNode && /^(ab|l|p|seg)$/.test(node.parentNode.localName)) el.classList.add('t3x-inline-note');
		if (node.localName === 'w' && attrs.cert === 'low') { el.classList.add('t3x-lowconf'); el.title = 'read at low confidence' + (attrs.facs ? ' · ' + attrs.facs : ''); }
		if (CHIP.test(node.localName) && !node.firstChild) {
			el.contentEditable = 'false';
			el.dataset.e = '1';
			el.classList.add('t3x-chip');
			if (node.localName === 'lb') el.innerHTML = '<br><i class="t3x-ln">' + lnLabel(chipLabel('lb', attrs)) + '</i>';
			else el.textContent = chipLabel(node.localName, attrs);
			return el;
		}
		if (!node.firstChild) el.dataset.e = '1';
		for (var c2 = node.firstChild; c2; c2 = c2.nextSibling) { var h = toHTML(c2, doc); if (h) el.appendChild(h); }
		decorate(el);
		return el;
	}

	// a visible tag for elements whose name matters to the reader
	function decorate(el) {
		var t = el.dataset.t, a = JSON.parse(el.dataset.a || '{}');
		var tip = t + Object.keys(a).filter(function(k) { return !/^xmlns/.test(k); }).map(function(k) { return ' ' + k + '="' + a[k] + '"'; }).join('');
		el.title = tip;
		if (el.tagName === 'DIV' && !/^(TEI|text|body)$/.test(t)) {
			var lab = [t, a.type, a.subtype, a.n, a.place].filter(Boolean).join(' · ');
			el.dataset.label = lab;
		}
	}

	/* ---------- editable HTML -> TEI ---------- */

	function serialize(node) {
		var out = '';
		for (var c = node.firstChild; c; c = c.nextSibling) out += ser(c);
		return out;
	}

	function ser(n) {
		if (n.nodeType === 3) return esc(n.nodeValue.replace(/ /g, ' '));
		if (n.nodeType !== 1) return '';
		if (n.dataset && n.dataset.raw) return n.dataset.raw;
		if (!n.dataset || !n.dataset.t) {
			// browser-inserted markup: a typed line break becomes <lb/>, the rest is unwrapped
			if (n.tagName === 'BR') return '';
			if (n.tagName === 'DIV' || n.tagName === 'P') return '<lb/>' + serialize(n);
			return serialize(n);
		}
		var t = n.dataset.t, a = JSON.parse(n.dataset.a || '{}');
		var open = '<' + t + Object.keys(a).map(function(k) { return ' ' + k + '="' + escAttr(a[k]) + '"'; }).join('');
		if (n.dataset.e === '1' && (n.classList.contains('t3x-chip') || !n.textContent)) return open + '/>';
		return open + '>' + serialize(n) + '</' + t + '>';
	}

	/* ---------- toolbars ---------- */

	var TOOLS = {
		unclear:  { label: 'Unclear', key: 'u', title: 'Letters that are damaged or hard to read', wrap: { t: 'unclear' } },
		supplied: { label: '[Supplied]', title: 'Letters lost from the witness and restored by the editor', wrap: { t: 'supplied', a: { reason: 'lost' } } },
		gap:      { label: 'Gap […]', title: 'Letters that cannot be read or restored', insert: function() {
			return ask('How many characters are lost? (blank if unknown)', '', { title: 'Gap' }).then(function(q) {
				if (q === null) return null;
				var a = { reason: 'illegible', unit: 'character' };
				if (q.trim()) a.quantity = q.trim(); else a.extent = 'unknown';
				return { t: 'gap', a: a };
			});
		} },
		abbr:     { label: 'Abbreviation', title: 'Mark the selection as an abbreviation and give its expansion', choice: ['abbr', 'expan', 'Expansion:'] },
		nomsac:   { label: 'Nomen sacrum', title: 'An overlined contraction such as θ̅ς̅', choice: ['abbr', 'expan', 'Expansion:'], abbrType: 'nomSac' },
		corr:     { label: 'Correction', title: 'The witness’s reading and the editor’s correction', choice: ['sic', 'corr', 'Corrected reading:'] },
		del:      { label: 'Deleted', title: 'Struck out in the witness', wrap: { t: 'del' } },
		add:      { label: 'Added', title: 'Added by a scribe or corrector', wrap: function() {
			return ask('Where is the addition?', 'above', { title: 'Added text', list: ['above', 'below', 'margin', 'inline'] })
				.then(function(p) { return p === null ? null : { t: 'add', a: { place: p || 'above' } }; });
		} },
		hi:       { label: 'Highlight', title: 'Enlarged, coloured or otherwise set-off letters', wrap: function() {
			return ask('How is it set off?', 'enlarged', { title: 'Highlight', list: ['enlarged', 'rubric', 'overline', 'italic'] })
				.then(function(r) { return r === null ? null : { t: 'hi', a: { rend: r || 'enlarged' } }; });
		} },
		note:     { label: 'Note', title: 'Insert an editorial note', insert: function() {
			return ask('Note text:', '', { title: 'Editorial note' })
				.then(function(tx) { return tx ? { t: 'note', a: { resp: '#editor' }, text: tx } : null; });
		} },
		lb:       { label: 'Line ↵', key: 'Enter', title: 'Line break (Enter). Shift+Enter breaks inside a word.', insert: function(ed) { return { t: 'lb', a: nextN(ed, 'lb') }; } },
		cb:       { label: 'Column', title: 'Column break', insert: function(ed) { return { t: 'cb', a: nextN(ed, 'cb') }; } },
		pb:       { label: 'Page', title: 'Page break', insert: function() {
			return ask('Page or folio number:', '', { title: 'Page break' })
				.then(function(n) { return n === null ? null : { t: 'pb', a: n ? { n: n } : {} }; });
		} },
		persName: { label: 'Person', title: 'A person’s name', wrap: { t: 'persName' } },
		placeName:{ label: 'Place', title: 'A place name', wrap: { t: 'placeName' } },
		orgName:  { label: 'Group', title: 'A people, group or institution', wrap: { t: 'orgName' } },
		date:     { label: 'Date', title: 'A date or time expression', wrap: { t: 'date' } },
		term:     { label: 'Term', title: 'A technical or key term', wrap: { t: 'term' } },
		foreign:  { label: 'Foreign', title: 'Words in another language', wrap: function() {
			return ask('Language code (e.g. grc, la, he, syc):', '', { title: 'Foreign language', list: ['grc', 'la', 'he', 'syc', 'ar', 'cop'] })
				.then(function(l) { return l === null ? null : { t: 'foreign', a: l ? { 'xml:lang': l } : {} }; });
		} },
		quote:    { label: 'Quotation', title: 'Quoted text', wrap: { t: 'quote' } },
		ref:      { label: 'Reference', title: 'A pointer to a source or passage', wrap: function() {
			return ask('Target (URL, #id or citation):', '', { title: 'Reference' })
				.then(function(r) { return r === null ? null : { t: 'ref', a: { target: r } }; });
		} },
		app:      { label: 'Variant', title: 'An apparatus entry: the base reading and a variant', app: true },
		seg:      { label: 'Segment', title: 'Wrap the selection in <seg>', wrap: function() {
			return ask('Segment type (optional):', '', { title: 'Segment' })
				.then(function(ty) { return ty === null ? null : { t: 'seg', a: ty ? { type: ty } : {} }; });
		} }
	};

	// the elements each tool writes, for hiding the ones a project's schema excludes
	var TOOL_ELEMENTS = { abbr: ['choice', 'abbr', 'expan'], nomsac: ['choice', 'abbr', 'expan'], corr: ['choice', 'sic', 'corr'], app: ['app', 'lem', 'rdg'] };
	Object.keys(TOOLS).forEach(function(k) { if (!TOOL_ELEMENTS[k]) TOOL_ELEMENTS[k] = [TOOLS[k].wrap && TOOLS[k].wrap.t || k]; });

	var SETS = {
		transcription: ['lb', 'cb', 'pb', '|', 'unclear', 'supplied', 'gap', '|', 'abbr', 'nomsac', 'corr', 'del', 'add', 'hi', '|', 'note'],
		normalize: ['abbr', 'nomsac', 'corr', 'supplied', 'unclear', '|', 'note', 'seg'],
		annotate: ['seg', 'term', 'foreign', 'quote', 'ref', '|', 'note'],
		entities: ['persName', 'placeName', 'orgName', 'date', 'term', '|', 'note'],
		apparatus: ['app', '|', 'note', 'ref'],
		translation: ['note', 'foreign', 'term', 'quote'],
		general: ['seg', 'note', 'ref', 'term', 'foreign', 'quote']
	};

	function toolsFor(stage) {
		return SETS[{ layout: 'transcription', transcribe: 'transcription', reread: 'transcription', normalize: 'normalize',
			annotate: 'annotate', entities: 'entities', collate: 'apparatus', apparatus: 'apparatus', translate: 'translation',
			parallels: 'annotate', commentary: 'annotate' }[stage] || 'general'];
	}

	function nextN(ed, tag) {
		var last = null, sel = window.getSelection();
		var all = ed.root.querySelectorAll('[data-t="' + tag + '"]');
		for (var i = 0; i < all.length; i++) {
			if (sel.rangeCount && sel.getRangeAt(0).comparePoint(all[i], 0) <= 0) last = all[i];
		}
		var n = last ? JSON.parse(last.dataset.a || '{}').n : null;
		return n && /^\d+$/.test(n) ? { n: String(+n + 1) } : {};
	}

	/* ---------- the editor ---------- */

	// the palette row (T3ED.signPalette): one row of buttons per group, hidden
	// until the Signs button opens it; a combining mark is shown on a dotted circle
	function signsHTML(groups, shown) {
		return '<div class="t3x-signs"' + (shown ? '' : ' hidden') + '>' + groups.map(function(g) {
			return '<div class="t3x-sgroup" data-group="' + escAttr(g.id) + '"><span class="t3x-slabel">' + esc(g.label) + '</span>' + g.chars.map(function(c) {
				return '<button type="button" data-sign="' + escAttr(c.ch) + '" title="' + escAttr(c.name) + '" aria-label="' + escAttr(c.name) + '">' + esc(g.combining ? '\u25CC' + c.ch : c.ch) + '</button>';
			}).join('') + '</div>';
		}).join('') + '</div>';
	}

	function mount(host, opts) {
		opts = opts || {};
		var doc = host.ownerDocument;
		host.innerHTML = '';
		host.classList.add('t3x-editor');
		var bar = doc.createElement('div'); bar.className = 't3x-bar';
		var root = doc.createElement('div'); root.className = 't3x-root tei'; root.contentEditable = 'true'; root.spellcheck = false;
		var insp = doc.createElement('div'); insp.className = 't3x-insp';
		host.appendChild(bar); host.appendChild(root); host.appendChild(insp);

		var ed = { root: root, undo: [] };
		var tools = opts.tools || SETS.general;
		// with opts.allowed(element), a tool whose markup the project's schema excludes is not offered
		if (opts.allowed) tools = tools.filter(function(k) { return k === '|' || !TOOL_ELEMENTS[k] || TOOL_ELEMENTS[k].every(opts.allowed); })
			.filter(function(k, i, l) { return k !== '|' || (i > 0 && l[i - 1] !== '|' && i < l.length - 1); });
		bar.innerHTML = tools.map(function(k) {
			if (k === '|') return '<span class="t3x-sep"></span>';
			var t = TOOLS[k];
			return '<button type="button" data-tool="' + k + '" title="' + escAttr(t.title) + '">' + esc(t.label) + '</button>';
		}).join('') + '<span class="t3x-sp"></span>'
			+ (opts.signs && opts.signs.length ? '<button type="button" data-tool="_signs" aria-expanded="false" title="Sigla, critical signs and diacritics to insert at the cursor">Signs</button>' : '')
			+ '<button type="button" data-tool="_undo" title="Undo the last markup change">Undo</button>'
			+ (opts.signs && opts.signs.length ? signsHTML(opts.signs) : '');

		function set(xml) {
			var r = parse(xml);
			root.innerHTML = '';
			for (var c = r.firstChild; c; c = c.nextSibling) { var h = toHTML(c, doc); if (h) root.appendChild(h); }
			insp.innerHTML = '<span class="hint">Click marked-up text to see or change its markup.</span>';
		}
		function get() { return serialize(root); }
		function changed() { if (opts.onChange) opts.onChange(get()); }
		function snapshot() { ed.undo.push(get()); if (ed.undo.length > 50) ed.undo.shift(); }

		function selRange() {
			var s = window.getSelection();
			if (!s.rangeCount) return null;
			var r = s.getRangeAt(0);
			return root.contains(r.commonAncestorContainer) ? r : null;
		}
		function mk(spec, text) {
			var tmp = parse('<' + spec.t + Object.keys(spec.a || {}).map(function(k) { return ' ' + k + '="' + escAttr(spec.a[k]) + '"'; }).join('')
				+ (text != null ? '>' + esc(text) + '</' + spec.t + '>' : '/>'));
			return toHTML(tmp.firstChild, doc);
		}
		function wrapRange(r, spec) {
			var el = mk(spec, '');
			el.removeAttribute('data-e');
			el.appendChild(r.extractContents());
			r.insertNode(el);
			return el;
		}

		// a sign from the palette goes in at the cursor as text, like a typed letter
		function insertText(tx) {
			var r = selRange();
			if (!r) { flash('Place the cursor in the text first.'); return false; }
			snapshot();
			r.deleteContents();
			var t = doc.createTextNode(tx);
			r.insertNode(t);
			var s = window.getSelection(), after = doc.createRange();
			after.setStartAfter(t); after.collapse(true); s.removeAllRanges(); s.addRange(after);
			changed();
			return true;
		}

		function apply(key) {
			if (key === '_undo') { if (ed.undo.length) { set(ed.undo.pop()); changed(); } return; }
			if (key === '_signs') {
				var p = bar.querySelector('.t3x-signs'), b = bar.querySelector('[data-tool="_signs"]');
				if (p) { p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); }
				return;
			}
			var tool = TOOLS[key], r = selRange();
			if (!r) { flash('Place the cursor in the text first.'); return; }
			var saved = r.cloneRange();
			function restore() {
				root.focus({ preventScroll: true });
				var s = window.getSelection(); s.removeAllRanges(); s.addRange(saved);
				return saved;
			}
			function finish(el) {
				var s = window.getSelection(); s.removeAllRanges();
				var after = doc.createRange(); after.setStartAfter(el); after.collapse(true); s.addRange(after);
				inspect(el);
				changed();
			}
			if (tool.insert) {
				thenVal(tool.insert(ed), function(spec) {
					if (!spec) { restore(); return; }
					var rg = restore();
					snapshot();
					rg.collapse(false);
					var el = mk(spec, spec.text);
					rg.insertNode(el);
					finish(el);
				});
			} else if (tool.choice) {
				if (r.collapsed) { flash('Select the letters first.'); return; }
				ask(tool.choice[2], tool.abbrType ? '' : r.toString(), { title: tool.label }).then(function(other) {
					if (other === null) { restore(); return; }
					var rg = restore();
					snapshot();
					var ch = mk({ t: 'choice' }, '');
					ch.removeAttribute('data-e');
					var first = mk({ t: tool.choice[0], a: tool.abbrType ? { type: tool.abbrType } : {} }, '');
					first.removeAttribute('data-e');
					if (tool.abbrType) {
						var hi = mk({ t: 'hi', a: { rend: 'overline' } }, '');
						hi.removeAttribute('data-e');
						hi.appendChild(rg.extractContents());
						first.appendChild(hi);
					} else first.appendChild(rg.extractContents());
					ch.appendChild(first);
					ch.appendChild(mk({ t: tool.choice[1] }, other));
					rg.insertNode(ch);
					finish(ch);
				});
			} else if (tool.app) {
				if (r.collapsed) { flash('Select the base reading first.'); return; }
				askForm('Variant unit', [
					{ name: 'wit', label: 'Witnesses for the base reading (e.g. #Q)', value: '' },
					{ name: 'rdg', label: 'The variant reading (blank for an omission)', value: '' },
					{ name: 'rwit', label: 'Witnesses for the variant (e.g. #B)', value: '' }
				], { okLabel: 'Insert variant' }).then(function(v) {
					if (!v) { restore(); return; }
					var rg = restore();
					snapshot();
					var app = mk({ t: 'app' }, ''); app.removeAttribute('data-e');
					var lem = mk({ t: 'lem', a: v.wit ? { wit: v.wit } : {} }, ''); lem.removeAttribute('data-e');
					lem.appendChild(rg.extractContents());
					app.appendChild(lem);
					app.appendChild(mk({ t: 'rdg', a: v.rwit ? { wit: v.rwit } : {} }, v.rdg));
					rg.insertNode(app);
					finish(app);
				});
			} else {
				if (r.collapsed) { flash('Select the text to mark first.'); return; }
				thenVal(typeof tool.wrap === 'function' ? tool.wrap() : tool.wrap, function(spec) {
					if (!spec) { restore(); return; }
					var rg = restore();
					snapshot();
					finish(wrapRange(rg, spec));
				});
			}
		}

		function flash(msg) {
			insp.innerHTML = '<span class="t3x-warn">' + esc(msg) + '</span>';
		}

		// the element path at the caret, with the innermost element's attributes editable
		function inspect(el) {
			var chain = [];
			for (var n = el; n && n !== root; n = n.parentNode) if (n.dataset && n.dataset.t) chain.unshift(n);
			if (!chain.length) { insp.innerHTML = '<span class="hint">Plain text.</span>'; return; }
			var cur = chain[chain.length - 1], a = JSON.parse(cur.dataset.a || '{}'), t = cur.dataset.t;
			// with opts.spec (T3ED's spec index, narrowed by the project's ODD) each field
			// offers the values TEI or the ODD lists, and the element's other attributes
			var kids, sp = opts.spec, el = sp && sp.element(t), defs = sp ? sp.attributes(t) : {};
			function field(k) {
				var d = defs[k], v = a[k] == null ? '' : a[k], lbl = '<label' + (d && d.gloss ? ' title="' + escAttr(d.gloss) + '"' : '') + (d && d.req && v === '' ? ' class="t3x-req"' : '') + '>' + esc(k) + ' ';
				if (d && d.values && d.closed) return lbl + '<select data-k="' + escAttr(k) + '"><option value="">(none)</option>'
					+ (v && d.values.indexOf(v) < 0 ? '<option selected>' + esc(v) + '</option>' : '')
					+ d.values.map(function(x, i) { return '<option' + (x === v ? ' selected' : '') + (d.glosses[i] ? ' title="' + escAttr(d.glosses[i]) + '"' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label>';
				var dl = d && d.values ? 't3x-dl-' + t + '-' + k.replace(/\W/g, '_') : '';
				return lbl + '<input data-k="' + escAttr(k) + '" value="' + escAttr(v) + '"' + (dl ? ' list="' + dl + '"' : '') + '>'
					+ (dl ? '<datalist id="' + dl + '">' + d.values.map(function(x) { return '<option value="' + escAttr(x) + '">'; }).join('') + '</datalist>' : '') + '</label>';
			}
			var have = Object.keys(a).filter(function(k) { return !/^xmlns/.test(k); });
			var more = Object.keys(defs).filter(function(k) { return have.indexOf(k) < 0; }).sort(function(x, y) { return (defs[y].req ? 1 : 0) - (defs[x].req ? 1 : 0) || (x < y ? -1 : 1); });
			insp.innerHTML = '<div class="t3x-path">' + chain.map(function(c, i) { return '<a href="#" data-i="' + i + '">' + esc(c.dataset.t) + '</a>'; }).join(' › ')
				+ (el && el.gloss ? ' <span class="hint" title="' + escAttr(el.desc) + '">' + esc(el.gloss) + '</span>' : '') + '</div>'
				+ '<div class="t3x-attrs">' + have.map(field).join('')
				+ (more.length ? '<label class="t3x-new">+ <select data-addattr><option value="">add an attribute…</option>' + more.map(function(k) { return '<option value="' + escAttr(k) + '"' + (defs[k].gloss ? ' title="' + escAttr(defs[k].gloss) + '"' : '') + '>' + esc(k) + (defs[k].req ? ' (required)' : '') + '</option>'; }).join('') + '</select></label>'
					: '<label class="t3x-new">+ <input data-new placeholder="attribute=value"></label>') + '</div>'
				+ (sp && sp.children && !cur.classList.contains('t3x-chip') && (kids = sp.children(t)).length ? '<div class="t3x-attrs"><label class="t3x-new">+ <select data-addchild><option value="">add inside &lt;' + esc(t) + '&gt;…</option>'
					+ kids.map(function(k) { var ke = sp.element(k); return '<option value="' + escAttr(k) + '"' + (ke && ke.gloss ? ' title="' + escAttr(ke.gloss) + '"' : '') + '>' + esc(k) + (ke && ke.gloss && ke.gloss !== k ? ' — ' + esc(ke.gloss) : '') + '</option>'; }).join('') + '</select></label></div>' : '')
				+ '<div class="t3x-acts"><button type="button" data-act="unwrap">Remove &lt;' + esc(t) + '&gt; markup</button>'
				+ (cur.dataset.e === '1' || cur.classList.contains('t3x-chip') ? '<button type="button" data-act="delete">Delete</button>' : '') + '</div>';
			insp._chain = chain;
			insp._cur = cur;
		}

		bar.addEventListener('mousedown', function(e) { if (e.target.closest('button')) e.preventDefault(); });
		bar.addEventListener('click', function(e) {
			var g = e.target.closest('button[data-sign]');
			if (g) { insertText(g.dataset.sign); return; }
			var b = e.target.closest('button[data-tool]'); if (b) apply(b.dataset.tool);
		});
		root.addEventListener('click', function(e) {
			var t = e.target.closest('[data-t]');
			if (t && root.contains(t)) inspect(t); else inspect(root);
		});
		root.addEventListener('keyup', function(e) {
			if (/^Arrow/.test(e.key)) { var r = selRange(); if (r) inspect(r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode); }
		});
		root.addEventListener('keydown', function(e) {
			if (e.key === 'Enter') {
				e.preventDefault();
				var r = selRange(); if (!r) return;
				snapshot();
				r.deleteContents();
				var a = nextN(ed, 'lb');
				if (e.shiftKey) a['break'] = 'no';
				var el = mk({ t: 'lb', a: a });
				r.insertNode(el);
				var s = window.getSelection(); s.removeAllRanges();
				var after = doc.createRange(); after.setStartAfter(el); after.collapse(true); s.addRange(after);
				changed();
			} else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z' && ed.undo.length) {
				e.preventDefault(); apply('_undo');
			}
		});
		root.addEventListener('input', function() { changed(); });
		root.addEventListener('paste', function(e) {
			// paste as text: markup comes from the toolbar, not the clipboard
			e.preventDefault();
			var tx = (e.clipboardData || window.clipboardData).getData('text/plain');
			var r = selRange(); if (!r) return;
			snapshot();
			r.deleteContents(); r.insertNode(doc.createTextNode(tx)); r.collapse(false);
			changed();
		});

		insp.addEventListener('click', function(e) {
			var p = e.target.closest('[data-i]');
			if (p) { e.preventDefault(); inspect(insp._chain[+p.dataset.i]); return; }
			var b = e.target.closest('[data-act]'), cur = insp._cur;
			if (!b || !cur) return;
			snapshot();
			if (b.dataset.act === 'unwrap') {
				var par = cur.parentNode;
				if (cur.classList.contains('t3x-chip')) par.removeChild(cur);
				else {
					// a <choice> keeps the witness's own reading
					var keep = cur;
					if (cur.dataset.t === 'choice') keep = cur.querySelector('[data-t="abbr"],[data-t="sic"],[data-t="orig"]') || cur;
					if (keep !== cur) while (keep.firstChild) par.insertBefore(keep.firstChild, cur);
					else while (cur.firstChild) par.insertBefore(cur.firstChild, cur);
					par.removeChild(cur);
				}
			} else if (b.dataset.act === 'delete') cur.parentNode.removeChild(cur);
			inspect(root);
			changed();
		});
		insp.addEventListener('change', function(e) {
			var cur = insp._cur; if (!cur) return;
			var a = JSON.parse(cur.dataset.a || '{}');
			snapshot();
			if (e.target.hasAttribute('data-addchild')) {
				var nk = e.target.value; if (!nk) return;
				// the new element, with the children TEI requires in it, one level down
				var build = function(name, depth) {
					var se = opts.spec.element(name) || {}, n = mk({ t: name }, se.text ? '' : null);
					(depth < 2 ? se.required || [] : []).forEach(function(r) { n.appendChild(build(r, depth + 1)); });
					if (n.firstChild) delete n.dataset.e;
					return n;
				};
				var made = build(nk, 0);
				cur.appendChild(made);
				if (cur.dataset.e === '1') delete cur.dataset.e;
				changed();
				inspect(made);
				var sel = window.getSelection(), rg = doc.createRange(); rg.selectNodeContents(made); rg.collapse(true); sel.removeAllRanges(); sel.addRange(rg);
				return;
			}
			if (e.target.hasAttribute('data-addattr')) {
				if (!e.target.value) return;
				a[e.target.value] = '';
				cur.dataset.a = JSON.stringify(a);
				var k = e.target.value;
				inspect(cur);
				var f = insp.querySelector('[data-k="' + k + '"]'); if (f) f.focus();
				return;
			}
			if (e.target.dataset.k) {
				if (e.target.value === '') delete a[e.target.dataset.k]; else a[e.target.dataset.k] = e.target.value;
			} else if (e.target.hasAttribute('data-new')) {
				var m = e.target.value.match(/^\s*([\w:.-]+)\s*=\s*"?([^"]*)"?\s*$/);
				if (!m) { flash('Write it as name=value.'); return; }
				a[m[1]] = m[2];
			}
			cur.dataset.a = JSON.stringify(a);
			if (cur.classList.contains('t3x-chip')) {
				if (cur.dataset.t === 'lb') cur.innerHTML = '<br><i class="t3x-ln">' + lnLabel(chipLabel('lb', a)) + '</i>';
				else cur.textContent = chipLabel(cur.dataset.t, a);
			}
			decorate(cur);
			var nl = JSON.parse(cur.dataset.a || '{}')['xml:lang'];
			if (nl) cur.dir = RTL_LANG.test(nl) ? 'rtl' : 'ltr'; else cur.removeAttribute('dir');
			inspect(cur);
			changed();
		});

		set(opts.xml || '');
		return { get: get, set: set, root: root, apply: apply, insert: insertText };
	}

	return { mount: mount, signsHTML: signsHTML, toolsFor: toolsFor, TOOLS: TOOLS, SETS: SETS, _parse: parse, _serialize: serialize, _toHTML: toHTML };
})();
