/*
	publish/core.js - shared XML/DOM walkers, verse extraction, apparatus,
	commentary notes, front matter, and ODD rendition CSS compiler.
	Part of T3PUB (thread3-publish.js).
*/
(function(P) {
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function kids(n) { var a = []; for (var c = n.firstChild; c; c = c.nextSibling) a.push(c); return a; }
	function els(n, name) { return kids(n).filter(function(c) { return c.nodeType === 1 && (!name || c.localName === name); }); }
	function all(n, name) { var out = []; (function walk(x) { els(x).forEach(function(c) { if (c.localName === name) out.push(c); walk(c); }); })(n); return out; }
	function first(n, name) { return all(n, name)[0] || null; }
	function attr(n, a) { return n && n.getAttribute ? n.getAttribute(a) || '' : ''; }
	function text(n) { return n ? String(n.textContent || '').replace(/\s+/g, ' ').trim() : ''; }

	// writing direction from xml:lang (Hebrew, Syriac, Arabic … run right to left)
	var RTL = /^(hbo|heb|he|arc|syc|syr|ara|arb|ar|fas|per|fa|urd|ur|sam|smp|yid|yi|jpa|tmr)(-|$)/i;
	function isRTL(lang) {
		var l = String(lang || '').trim();
		if (!l) return false;
		return /-(hebr|arab|syrc|samr)\b/i.test(l) || (RTL.test(l) && !/-(latn|grek|cyrl)\b/i.test(l));
	}

	// which layer of the text a reading edition shows, said in one line so a reader need not guess
	function layerNote(d) {
		if (!d) return '';
		var reg = all(d, 'reg').length + all(d, 'expan').length + all(d, 'corr').length;
		return attr(d, 'subtype') === 'normalized' ? 'This text is the normalized layer: spelling and capitals regularised by the editor’s rules; the diplomatic layer keeps the witness as written.'
			: reg ? 'This text shows the editor’s regularised forms where the TEI marks them (reg, expan, corr); the forms as written are kept in the TEI.'
			: 'This text is given as written in the witness.';
	}
	function wits(s) { return String(s || '').split(/\s+/).filter(Boolean).map(function(w) { return w.replace(/^#/, ''); }).join(' '); }

	/*
		Inline TEI to reading HTML. Notes met inside a verse are not printed in
		the line: they are handed to `side` and set beside it. When `dipl` is
		true, abbreviations and original forms are kept instead of expanded.
	*/
	function inline(n, side, dipl) {
		if (n.nodeType === 3) return esc(n.nodeValue);
		if (n.nodeType !== 1) return '';
		var k = n.localName, inner = function() { return kids(n).map(function(c) { return inline(c, side, dipl); }).join(''); };
		// the edition's own display model for this element (O2; set by html() from the approved ODD)
		var md = P.models && P.models[k];
		if (md && md.behaviour === 'omit') return '';
		if (md && md.behaviour === 'inline' && md.cssClass && k !== 'note' && k !== 'lb') return '<span class="' + esc(md.cssClass) + '">' + inner() + '</span>';
		switch (k) {
			case 'note': if (side) { side.push(n); return ''; } return '<span class="note">' + inner() + '</span>';
			case 'lb':
				// a line break is a word break unless break="no" says the word runs on
				var joins = attr(n, 'break') === 'no';
				return dipl && attr(n, 'n') ? (joins ? '' : ' ') + '<span class="ln" data-line="' + esc(attr(n, 'n')) + '">[' + esc(attr(n, 'n')) + ']</span> ' : joins ? '' : ' ';
			case 'cb': case 'milestone': case 'fw': case 'zone': return '';
			case 'pb': return '<span class="pb">' + esc(attr(n, 'n') ? 'p. ' + attr(n, 'n') : '|') + '</span>';
			case 'supplied': return '<span class="supplied">[' + inner() + ']</span>';
			case 'gap': return '<span class="gap" title="' + esc([attr(n, 'reason'), attr(n, 'quantity') || attr(n, 'extent'), attr(n, 'unit')].filter(Boolean).join(' ')) + '">[…]</span>';
			case 'unclear': return '<span class="unclear">' + inner() + '</span>';
			case 'add': return '<span class="add" title="' + esc(['added', attr(n, 'place'), attr(n, 'hand') && 'by ' + attr(n, 'hand').replace(/^#/, '')].filter(Boolean).join(' ')) + '">⸌' + inner() + '⸍</span>';
			// a scribal sign: its character when the TEI gives one, else its name
			case 'g': var gt = inner(); return gt.trim() ? gt : attr(n, 'type') ? '<span class="g">[' + esc(attr(n, 'type')) + ']</span>' : '';
			case 'del': return dipl ? '<del>' + inner() + '</del>' : '';
			case 'choice':
				var pick = dipl
					? (els(n, 'abbr')[0] || els(n, 'orig')[0] || els(n, 'sic')[0] || els(n)[0])
					: (els(n, 'expan')[0] || els(n, 'reg')[0] || els(n, 'corr')[0] || els(n)[0]);
				return pick ? inline(pick, side, dipl) : '';
			case 'app': // an entry inside the text: its lemma is the text, the other readings are not
				var own = els(n, 'lem')[0] || (attr(n, 'from') ? null : els(n, 'rdg')[0]);
				return own ? inline(own, side, dipl) : '';
			case 'w':
				var wid = attr(n, 'xml:id'), lem = attr(n, 'lemma'), msd = attr(n, 'msd') || attr(n, 'ana');
				if (!wid && !lem && !msd) return inner();
				return '<span class="w"' + (wid ? ' data-id="' + esc(wid) + '"' : '') + (lem ? ' data-lemma="' + esc(lem) + '"' : '') + (msd ? ' data-msd="' + esc(msd) + '"' : '') + P.senseAttr(wid)
					+ (function(tl) { return tl ? ' data-translit="' + esc(tl) + '"' : ''; })(P.hebrewTranslit ? P.hebrewTranslit(text(n)) : '')
					+ (lem || msd ? ' tabindex="0" title="' + esc([lem, msd].filter(Boolean).join(' · ')) + '"' : '') + '>' + inner() + '</span>';
			case 'seg':
				var cor = wits(attr(n, 'corresp'));
				return cor ? '<span class="al" data-src="' + esc(cor) + '">' + inner() + '</span>' : inner();
			case 'foreign': case 'term': case 'mentioned': case 'title': case 'emph': return '<i>' + inner() + '</i>';
			case 'hi': return /bold/.test(attr(n, 'rend')) ? '<b>' + inner() + '</b>' : /sup/.test(attr(n, 'rend')) ? '<sup>' + inner() + '</sup>' : '<i>' + inner() + '</i>';
			case 'quote': case 'q': return '“' + inner() + '”';
			case 'persName': case 'placeName': case 'orgName': case 'name':
				var ref = attr(n, 'ref') || attr(n, 'key');
				return '<span class="' + k + '"' + (ref ? ' data-ref="' + esc(ref) + '" title="' + esc(k + ': ' + ref) + '"' : '') + '>' + inner() + '</span>';
			case 'ptr': return '<a href="' + esc(attr(n, 'target')) + '">' + esc(attr(n, 'target')) + '</a>';
			case 'ref': return attr(n, 'target') && /^https?:/.test(attr(n, 'target')) ? '<a href="' + esc(attr(n, 'target')) + '">' + inner() + '</a>' : inner();
			default: return inner();
		}
	}

	/*
		What the reading edition does with each element (opm's coverage
		lesson): INLINE says it for the cases of inline() above, and a test
		keeps the two in step; BLOCK names the elements the page builders lay
		out (units, front and back, apparatus, notes, header). Any other element
		gets no display of its own: its text shows as plain text, or, if it has
		none, nothing at all.
	*/
	var INLINE = {
		note: 'set beside its line', lb: 'line number (diplomatic) or word break', cb: 'left out', milestone: 'left out (it divides the verses)',
		fw: 'left out', zone: 'left out', pb: 'page number', supplied: 'in [brackets]', gap: '[…]', unclear: 'marked unclear',
		add: 'between ⸌ ⸍, place and hand on hover', g: 'its character, or its @type in [brackets]',
		del: 'struck through (diplomatic), left out (normalized)', choice: 'one reading, by layer', w: 'word with lemma and morphology', app: 'its lemma, when it stands inside the text',
		seg: 'aligned segment', foreign: 'italic', term: 'italic', mentioned: 'italic', title: 'italic', emph: 'italic',
		hi: 'bold, superscript or italic by @rend', quote: 'in quotation marks', q: 'in quotation marks',
		persName: 'name, linked to the index', placeName: 'name, linked to the index', orgName: 'name, linked to the index', name: 'name, linked to the index',
		ptr: 'link', ref: 'link when it points to the web'
	};
	var BLOCK = ('TEI teiHeader standOff facsimile surface graphic text front body back group div ab l lg p s head list item label ' +
		'listBibl bibl biblStruct lem rdg rdgGrp wit listWit witness listApp linkGrp link ' +
		// lists of people, places and the like: the name index, not the reading text
		'listPerson person listPlace place listOrg org listEvent event listNym nym listObject object listRelation relation').split(' ');
	// shown as their own text on purpose: nothing to add
	var PLAIN = 'pc num date time measure rs c'.split(' ');
	// the elements of a document's text that get no display of their own: { el: { count, line, empty } }
	function displayGaps(xml) {
		var out = {}, lines = String(xml || '').split('\n'), skip = 0;
		lines.forEach(function(l, i) {
			var re = /<(\/?)([A-Za-z][\w.-]*)\b[^>]*?(\/?)>/g, m;
			while ((m = re.exec(l))) {
				var el = m[2], close = m[1], self = m[3];
				if (el === 'teiHeader' || el === 'standOff' || el === 'facsimile') { if (!self) skip += close ? -1 : 1; continue; }
				if (skip || close || INLINE[el] || BLOCK.indexOf(el) >= 0 || PLAIN.indexOf(el) >= 0) continue;
				var o = out[el] || (out[el] = { count: 0, line: i + 1, empty: 0 });
				o.count++;
				if (self || new RegExp('^<' + el + '\\b[^>]*>\\s*</' + el + '>').test(l.slice(m.index))) o.empty++;
			}
		});
		['abbr', 'expan', 'orig', 'reg', 'sic', 'corr', 'am', 'ex'].forEach(function(k) { if (out[k]) out[k].byChoice = true; });
		return out;
	}
	/*
		The display-rule page (opm's ODD browser): each element the edition's text
		uses, how often, and what the reading edition does with it. opm, when
		given, maps an element to its rule in the opm export's ODD.
		-> [{ el, count, line, display, opm }]
	*/
	function displayRules(xml, opm, models) {
		var seen = {}, lines = String(xml || '').split('\n'), skip = 0, gaps = displayGaps(xml);
		lines.forEach(function(l, i) {
			var re = /<(\/?)([A-Za-z][\w.-]*)\b[^>]*?(\/?)>/g, m;
			while ((m = re.exec(l))) {
				var el = m[2];
				if (el === 'teiHeader' || el === 'standOff' || el === 'facsimile') { if (!m[3]) skip += m[1] ? -1 : 1; continue; }
				if (skip || m[1]) continue;
				(seen[el] || (seen[el] = { el: el, count: 0, line: i + 1 })).count++;
			}
		});
		P.models = models || {};
		return Object.keys(seen).sort().map(function(k) {
			var o = seen[k], g = gaps[k];
			var own = P.models && P.models[k];
			o.display = own && own.behaviour === 'omit' ? 'left out (the edition’s ODD: omit)' : own && own.behaviour === 'inline' && own.cssClass ? 'inline, class ' + own.cssClass + ' (the edition’s ODD)' : INLINE[k] || (BLOCK.indexOf(k) >= 0 ? 'structure (a block, list or apparatus entry)' : PLAIN.indexOf(k) >= 0 ? 'its own text' :
				g && g.byChoice ? 'by its <choice> (one reading per layer)' : g && g.empty === g.count ? 'nothing: it has no text' : 'its text only, no display of its own');
			o.opm = opm && opm[k] || '';
			return o;
		});
	}
	function displayRulesMarkdown(xml, opm, title, models) {
		var r = displayRules(xml, opm, models);
		return '# ' + (title || 'Display rules') + '\n\nEach element the edition\'s text uses (header left out), and how it is shown. Written by THREAD3.\n\n'
			+ '| Element | Times | First at line | THREAD3 reading edition |' + (opm ? ' opm (odd/thread3.odd) |' : '') + '\n|---|---|---|---|' + (opm ? '---|' : '') + '\n'
			+ r.map(function(o) { return '| `<' + o.el + '>` | ' + o.count + ' | ' + o.line + ' | ' + o.display + ' |' + (opm ? ' ' + (o.opm || 'teipublisher.odd default') + ' |' : ''); }).join('\n') + '\n';
	}
	// the same as lines for the Assemble check: what vanishes, and what shows only as plain text
	function displayGapsText(xml) {
		var g = displayGaps(xml), lost = [], plain = [];
		Object.keys(g).forEach(function(k) {
			var o = g[k], at = '<' + k + '> ×' + o.count + ' (first at line ' + o.line + ')';
			if (o.empty === o.count) lost.push(at); else if (!o.byChoice) plain.push(at);
		});
		return { lost: lost, plain: plain };
	}

	function para(n) { return kids(n).map(function(c) { return inline(c, null, false); }).join('').replace(/\s+/g, ' ').trim(); }

	function langOf(node, root) {
		for (var c = node; c && c.nodeType === 1; c = c.parentNode) {
			var l = attr(c, 'xml:lang');
			if (l) return l;
		}
		var lu = root && first(root, 'langUsage');
		var langEl = lu && els(lu, 'language')[0];
		return langEl ? attr(langEl, 'ident') : '';
	}

	// the verse a stand-off note is about: "#Isa.1.16b", "1:16b", "#p175"
	function unitOf(t) {
		var m = String(t || '').match(/(\d+)[.:](\d+[a-z]?)\s*$/);
		// an id made from a verse, with or without a word: s1_18, s1_16b-w8
		if (!m) m = String(t || '').match(/(?:^|\s)#?s(\d+)_(\d+[a-z]?)(?:-w\d+)?\s*$/);
		return m ? m[1] + ':' + m[2] : '';
	}

	// a, b, … z, aa, ab …: the letters of an apparatus note series
	function noteLetter(i) { var t = ''; i++; while (i > 0) { i--; t = String.fromCharCode(97 + i % 26) + t; i = Math.floor(i / 26); } return t; }
	function uniqList(a) { return a.filter(function(x, i) { return x && a.indexOf(x) === i; }); }
	function refsOf(el) { return String(attr(el, 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }); }
	function unitMeta(nodes, container) {
		var ids = [], cor = [];
		function addEl(el) {
			var id = attr(el, 'xml:id');
			if (id) ids.push(id);
			Array.prototype.push.apply(cor, refsOf(el));
			all(el, 's').forEach(function(s) {
				var sid = attr(s, 'xml:id');
				if (sid) ids.push(sid);
				Array.prototype.push.apply(cor, refsOf(s));
			});
		}
		if (container) addEl(container);
		else (nodes || []).forEach(function(n) { if (n && n.nodeType === 1) addEl(n); });
		return { ids: uniqList(ids), corresp: uniqList(cor) };
	}

	function unitNodes(div) {
		var out = [];
		if (!div) return out;
		var head = [];
		function pushUnit(u) {
			u.side = head.slice();
			head = [];
			out.push(u);
		}
		(function walk(x) {
			els(x).forEach(function(c) {
				// a verse line or prose block/sentence is a reading unit
				if (c.localName === 'ab' || c.localName === 'l' || c.localName === 'p' || c.localName === 's') {
					// an unnumbered block that only wraps numbered lines (<ab><l n="1">) is not a unit: its lines are
					if (!attr(c, 'n') && els(c).some(function(k) { return /^(ab|l|p|s)$/.test(k.localName) && attr(k, 'n'); })
						&& !kids(c).some(function(k) { return k.nodeType === 3 && /\S/.test(k.nodeValue); })) { walk(c); return; }
					var ms = all(c, 'milestone').filter(function(m) { return attr(m, 'unit') === 'verse' && attr(m, 'n'); });
					if (!attr(c, 'n') && ms.length) {
						var curN = '', curNodes = [];
						kids(c).forEach(function(k) {
							if (k.nodeType === 1 && k.localName === 'milestone' && attr(k, 'unit') === 'verse' && attr(k, 'n')) {
								if (curN) {
									var m1 = unitMeta(curNodes);
									pushUnit({ n: curN, id: '', ids: m1.ids, corresp: m1.corresp, nodes: curNodes });
								}
								curN = attr(k, 'n'); curNodes = [];
							} else if (curN) {
								curNodes.push(k);
							}
						});
						if (curN) {
							var m2 = unitMeta(curNodes);
							pushUnit({ n: curN, id: '', ids: m2.ids, corresp: m2.corresp, nodes: curNodes });
						}
					} else {
						var mu = unitMeta(null, c);
						pushUnit({ n: attr(c, 'n'), id: attr(c, 'xml:id'), ids: mu.ids, corresp: mu.corresp, node: c });
					}
				}
				else if (c.localName === 'note') head.push(c);
				// lists of people, places and the like belong to the name index, not to the reading text
				else if (/^list(Person|Place|Org|Event|Nym|Object|Relation)$/.test(c.localName)) return;
				else if (c.localName === 'pb') {
					var pbn = attr(c, 'n');
					var pbl = pbn ? 'p. ' + pbn : attr(c, 'facs').replace(/^#/, '').replace(/_/g, ' ');
					if (pbl) out.push({ pb: pbn, pbLabel: pbl, facs: attr(c, 'facs') });
				}
				else walk(c);
			});
		})(div);
		if (head.length) out.push({ n: '', id: '', ids: [], corresp: [], node: null, side: head });
		return out;
	}

	function verses(div, dipl) {
		return unitNodes(div).map(function(u) {
			if (u.pb != null) return u;
			var side = [], body = '';
			if (u.nodes) body = u.nodes.map(function(k) { return inline(k, side, dipl); }).join('').replace(/\s+/g, ' ').trim();
			else if (u.node) body = inline(u.node, side, dipl).replace(/\s+/g, ' ').trim();
			return { n: u.n, id: u.id, ids: u.ids, corresp: u.corresp, html: body, side: (u.side || []).concat(side) };
		});
	}

	function matchUnits(primary, other, opts) {
		var items = new Array(primary.length), count = 0;
		for (var k = 0; k < primary.length; k++) items[k] = null;
		if (!primary.length || !other.length) return { items: items, count: 0 };
		var byN = {}, byId = {}, byCorresp = {};
		other.forEach(function(o) {
			if (o.n && !byN[o.n]) byN[o.n] = o;
			(o.ids || []).forEach(function(id) { if (!byId[id]) byId[id] = o; });
			(o.corresp || []).forEach(function(r) { if (!byCorresp[r]) byCorresp[r] = o; });
		});
		function findByRef(p) {
			if (p.n && byN[p.n]) return byN[p.n];
			var i, ids = p.ids || [], cor = p.corresp || [];
			for (i = 0; i < ids.length; i++) if (byCorresp[ids[i]]) return byCorresp[ids[i]];
			for (i = 0; i < cor.length; i++) if (byId[cor[i]]) return byId[cor[i]];
			for (i = 0; i < ids.length; i++) if (byId[ids[i]]) return byId[ids[i]];
			return null;
		}
		primary.forEach(function(p, i) {
			var m = findByRef(p);
			if (m) { items[i] = m; count++; }
		});
		var hasN = function(xs) { return xs.some(function(x) { return !!x.n; }); };
		if (!count && !hasN(primary) && !hasN(other) && other.length > 0
			&& (!(opts && opts.strictLengthForPositional) || other.length === primary.length)) {
			primary.forEach(function(p, i) {
				if (other[i]) { items[i] = other[i]; count++; }
			});
		}
		return { items: items, count: count };
	}

	function sideHTML(notes) {
		return notes.map(function(n) {
			var where = attr(n, 'place').replace(/^margin-?/, 'margin ');
			return '<div class="mnote"><span class="where">' + esc(where || 'note') + '</span> ' + para(n) + '</div>';
		}).join('');
	}

	function apparatus(div) {
		if (!div) return {};
		var by = {};
		all(div, 'app').forEach(function(a) {
			var n = attr(a, 'loc') || attr(a, 'n') || unitOf(attr(a, 'from'));
			var lem = els(a, 'lem')[0];
			var parts = [(lem ? '<span class="lem">' + para(lem) + '</span> <span class="wit">' + esc(wits(attr(lem, 'wit'))) + '</span>]' : '')];
			all(a, 'rdg').forEach(function(r) { // those inside a <rdgGrp> too, with the group's type
				var body = para(r), t = attr(r, 'type') || (r.parentNode.localName === 'rdgGrp' ? attr(r.parentNode, 'type') : '');
				parts.push((t === 'lac' && !body ? '<i>lac.</i>' : body || '<i>om.</i>') + ' <span class="wit">' + esc(wits(attr(r, 'wit'))) + '</span>' + (t && t !== 'lac' ? ' <span class="type">(' + esc(t) + ')</span>' : ''));
			});
			(by[n] = by[n] || []).push(parts.join(' '));
		});
		return by;
	}

	// the kinds of parallel (T3ED.PARALLEL_TYPES; a published page may be made without T3ED)
	var KINDS = { quotation: 'Quotation', citation: 'Citation', allusion: 'Allusion', echo: 'Echo', verbal: 'Verbal parallel', version: 'Other version' };
	function kindOf(n) {
		var k = attr(n, 'subtype') || attr(n, 'type');
		return Object.prototype.hasOwnProperty.call(KINDS, k) ? k : '';
	}

	function notesBy(div) {
		var by = {}, order = [], parallels = div && attr(div, 'type') === 'parallels';
		if (!div) return { by: by, order: order };
		all(div, 'note').forEach(function(n) {
			if (n.parentNode && n.parentNode.localName === 'note') return;
			var u = unitOf(attr(n, 'target')) || 'general';
			if (!by[u]) { by[u] = []; order.push(u); }
			var bibl = els(n, 'bibl')[0], ref = els(n, 'ref')[0];
			var label = bibl ? para(bibl) : ref ? esc(attr(ref, 'cRef')) || para(ref) : ''; // a <ref> without @cRef still names its passage
			var unverified = bibl && /unverified|memory/.test(attr(bibl, 'source'));
			var body = kids(n).filter(function(c) { return !(c.nodeType === 1 && (c.localName === 'bibl' || c.localName === 'ref') && (c === bibl || c === ref)); })
				.map(function(c) { return inline(c, null); }).join('').replace(/\s+/g, ' ').trim();
			var kind = parallels ? kindOf(n) : '';
			by[u].push((kind ? '<span class="ptype" data-kind="' + kind + '">' + KINDS[kind] + '</span> ' : '') + (label ? '<b>' + label + '</b>' + (unverified ? ' <span class="flag">unverified</span>' : '') + ' ' : '') + body);
		});
		return { by: by, order: order };
	}

	function sectionHTML(div, heading) {
		if (!div) return '';
		var nb = notesBy(div);
		if (nb.order.length) {
			return nb.order.map(function(u) {
				return (u === 'general' ? '' : '<h3>' + esc(u) + '</h3>') + nb.by[u].map(function(p) { return '<p>' + p + '</p>'; }).join('');
			}).join('\n');
		}
		var out = [];
		(function walk(n) {
			els(n).forEach(function(c) {
				var k = c.localName;
				if (k === 'div') { walk(c); return; }
				if (k === 'head') {
					if (text(c).toLowerCase() !== String(heading || '').toLowerCase()) out.push('<h3>' + para(c) + '</h3>');
				}
				else if (k === 'p' || k === 'ab') out.push('<p>' + para(c) + '</p>');
				else if (k === 'list') out.push('<ul>' + els(c, 'item').map(function(it) { return '<li>' + para(it) + '</li>'; }).join('') + '</ul>');
				else if (k === 'listBibl') out.push('<ul>' + els(c, 'bibl').map(function(it) { return '<li>' + para(it) + '</li>'; }).join('') + '</ul>');
			});
		})(div);
		return out.join('\n');
	}

	function biblNodes(root) {
		var bibl = all(root, 'div').filter(function(d) { return attr(d, 'type') === 'bibliography'; })[0] || first(root, 'back');
		return bibl ? all(bibl, 'bibl').filter(function(b) { return b.parentNode && b.parentNode.localName === 'listBibl'; }) : [];
	}

	/*
		Front matter (TEI <front>, written in the Publish phase) and the
		settings that phase chose: title, subtitle, editor, date, licence.
	*/
	function frontParts(root) {
		var fr = first(root, 'front');
		if (!fr) return [];
		var out = [];
		(function walk(n, depth) {
			els(n).forEach(function(c) {
				if (c.localName === 'div') { walk(c, depth + 1); return; }
				if (c.localName === 'head') out.push({ kind: 'head', depth: depth, node: c });
				else if (c.localName === 'p' || c.localName === 'ab') out.push({ kind: 'p', node: c });
				else if (c.localName === 'list') els(c, 'item').forEach(function(it) { out.push({ kind: 'item', node: it }); });
				else if (c.localName === 'listBibl') els(c, 'bibl').forEach(function(it) { out.push({ kind: 'item', node: it }); });
			});
		})(fr, 1);
		return out;
	}
	function frontHTML(root) {
		var parts = frontParts(root), html = '', inList = false;
		parts.forEach(function(x) {
			if (x.kind !== 'item' && inList) { html += '</ul>'; inList = false; }
			if (x.kind === 'head') html += x.depth <= 2 ? '<h2>' + para(x.node) + '</h2>' : '<h3>' + para(x.node) + '</h3>';
			else if (x.kind === 'p') html += '<p>' + para(x.node) + '</p>';
			else { if (!inList) { html += '<ul>'; inList = true; } html += '<li>' + para(x.node) + '</li>'; }
		});
		return html + (inList ? '</ul>' : '');
	}

	function settingsOf(opts) { return (opts && opts.settings) || {}; }

	/*
		Presentation, one source per medium. Defaults are TEI renditions in
		the ODD phase's work, <rendition scheme="css" selector="gap">color:#555</rendition>
		(an @n of web or print limits one to that medium); the editor's
		per-medium overrides come from SETTINGS.style or opts.style, as
		{medium: {selector: css}} or {medium: "selector { css } ..."}. Each
		export compiles the rules for its own medium into its stylesheet: the
		reading page by element class, the TEI view by tei-* element (where
		attribute conditions also apply). LaTeX and .docx have no CSS and do
		not use them; styleRules reports that rather than pretending.
	*/
	var MEDIA = ['web', 'print'];
	// the engine's selector rule (tei.js), looked up when used so load order does not matter
	var SELECTOR = { test: function(x) { return T3ED.RENDITION_SELECTOR.test(x); }, exec: function(x) { return T3ED.RENDITION_SELECTOR.exec(x); } };
	// parsed once, by the engine (tei.js renditions), so the checker and the exports agree
	function renditions(odd) { return T3ED.renditions(odd); }
	function parseRules(t) {
		if (t && typeof t === 'object') return t;
		var o = {}, re = /([^{}]+)\{([^}]*)\}/g, m;
		while ((m = re.exec(String(t || '')))) o[m[1].trim()] = m[2].trim();
		return o;
	}
	// the merged rules for one medium: [{selector, css, from: 'schema'|'override'}], and the selectors that cannot apply
	function styleRules(opts, medium) {
		opts = opts || {};
		var merged = {}, order = [], bad = [];
		function put(sel, css, from) {
			if (!SELECTOR.test(sel)) { bad.push(sel); return; }
			if (!(sel in merged)) order.push(sel);
			merged[sel] = { selector: sel, css: css, from: from };
		}
		renditions(opts.odd).forEach(function(r) { if (r.medium === 'all' || r.medium === medium) put(r.selector, r.css, 'schema'); });
		[(settingsOf(opts).style || {})[medium], (opts.style || {})[medium]].forEach(function(o) {
			o = parseRules(o); Object.keys(o).forEach(function(k) { put(k, o[k], 'override'); });
		});
		return { rules: order.map(function(k) { return merged[k]; }), invalid: bad };
	}
	function cssDecl(css) { return String(css).replace(/[{}<]/g, ''); }
	// a project's look ({accent: '#rrggbb', font}) as CSS for the reading page
	function lookCSS(opts) {
		var lk = (opts && opts.look) || {}, out = '';
		if (/^#[0-9a-f]{6}$/i.test(lk.accent || '')) out += ':root { --accent: ' + lk.accent + '; }\n';
		if (lk.font) out += 'body { font-family: ' + String(lk.font).replace(/[;{}<]/g, '') + '; }\n';
		return out;
	}
	function styleSheet(opts, medium, target) {
		return styleRules(opts, medium).rules.map(function(r) {
			var m = SELECTOR.exec(r.selector);
			if (target === 'tei') return 'tei-' + m[1].toLowerCase() + m[2] + ' { ' + cssDecl(r.css) + ' }';
			return m[2] ? '' : '.' + m[1] + ' { ' + cssDecl(r.css) + ' }';
		}).filter(Boolean).join('\n');
	}

	/*
		Publication design: named semantic styles edited as data
		(P.pubDesign = {base: {global, styles}, print: {global, styles, page}})
		and compiled to CSS. base is the web page and print's starting point;
		print holds only what differs on paper. Values are validated here, so a
		bad value is dropped, never emitted.
	*/
	var DESIGN_STYLES = [
		['title', 'Title', 'header h1'], ['heading', 'Section headings', 'h2'],
		['text', 'Edited text', '.v'], ['translation', 'Translation', '.col-trans'],
		['verseNum', 'Verse numbers', '.vn'], ['lineNum', 'Line numbers', '.ln'],
		['pageBreak', 'Folio and page markers', '.pb'], ['supplied', 'Supplied text', '.supplied'],
		['gap', 'Gaps', '.gap'], ['unclear', 'Unclear text', '.unclear'],
		['names', 'Names', '.persName, .placeName, .orgName, .name'], ['marginal', 'Marginal notes', '.mnote'],
		['apparatus', 'Apparatus', '.app p'], ['lemma', 'Apparatus lemma', '.app .lem'],
		['sigla', 'Sigla and witnesses', '.wit'], ['notes', 'Commentary', '.notes p'],
		['bibliography', 'Bibliography', '.bibl p'], ['meta', 'Front matter', '.meta'], ['footer', 'Footer', 'footer']
	].map(function(a) { return { key: a[0], label: a[1], selector: a[2] }; });
	var DESIGN_SCRIPTS = [['fontGreek', 'Greek', ':lang(grc), :lang(el)'], ['fontHebrew', 'Hebrew', ':lang(he), :lang(hbo)'],
		['fontSyriac', 'Syriac', ':lang(syr), :lang(syc)'], ['fontEthiopic', 'Ethiopic (Ge’ez)', ':lang(gez), :lang(am)'],
		['fontCoptic', 'Coptic', ':lang(cop)'], ['fontArabic', 'Arabic', ':lang(ar)']].map(function(a) { return { key: a[0], label: a[1], selector: a[2] }; });
	var PAGE_SIZES = { A4: 'A4', A5: 'A5', B5: 'B5', Letter: 'letter', Legal: 'legal', '6x9': '6in 9in', Royal: '156mm 234mm' };
	var LEN = /^\d+(\.\d+)?(pt|px|em|rem|%|mm|cm|in)$/, NUM = /^\d+(\.\d+)?$/, HEX = /^#[0-9a-f]{6}$/i;
	function dLen(v) { v = String(v == null ? '' : v).trim(); return LEN.test(v) || v === '0' ? v : ''; }
	function dLine(v) { v = String(v == null ? '' : v).trim(); return NUM.test(v) || LEN.test(v) ? v : ''; }
	function dColor(v) { return HEX.test(String(v || '')) ? v : ''; }
	function dFont(v) { v = String(v || '').replace(/[;{}<>\\]/g, '').trim(); return v.length > 200 ? '' : v; }
	function dText(v) { return String(v || '').replace(/[\\"\n\r{}<>]/g, '').slice(0, 120); }
	function oneOf(v, list) { return list.indexOf(v) >= 0 ? v : ''; }
	// one style's declarations; booleans are tri-state (absent inherits, false removes)
	function styleDecls(s) {
		s = s || {}; var d = [];
		function put(k, v) { if (v) d.push(k + ': ' + v); }
		var f = dFont(s.font); if (f) d.push('font-family: ' + f);
		put('font-size', dLen(s.size)); put('color', dColor(s.color)); put('background-color', dColor(s.background));
		if (s.bold === true) d.push('font-weight: 700'); else if (s.bold === false) d.push('font-weight: 400');
		if (s.italic === true) d.push('font-style: italic'); else if (s.italic === false) d.push('font-style: normal');
		if (s.smallCaps === true) d.push('font-variant: small-caps'); else if (s.smallCaps === false) d.push('font-variant: normal');
		if (s.underline === true || s.strike === true) d.push('text-decoration: ' + [s.underline === true ? 'underline' : '', s.strike === true ? 'line-through' : ''].filter(Boolean).join(' '));
		else if (s.underline === false || s.strike === false) d.push('text-decoration: none');
		var pos = oneOf(s.position, ['sup', 'sub', 'normal']);
		if (pos === 'sup' || pos === 'sub') { d.push('vertical-align: ' + (pos === 'sup' ? 'super' : 'sub')); if (!dLen(s.size)) d.push('font-size: .75em'); } else if (pos === 'normal') d.push('vertical-align: baseline');
		put('letter-spacing', dLen(s.letterSpacing)); put('text-transform', oneOf(s.transform, ['none', 'uppercase', 'lowercase', 'capitalize']));
		put('text-align', oneOf(s.align, ['left', 'right', 'center', 'justify', 'start', 'end'])); put('line-height', dLine(s.lineHeight));
		put('margin-top', dLen(s.spaceBefore)); put('margin-bottom', dLen(s.spaceAfter)); put('margin-left', dLen(s.marginLeft));
		var ind = dLen(s.indent), hang = dLen(s.hanging);
		if (hang) d.push('padding-left: ' + hang, 'text-indent: -' + hang); else if (ind) d.push('text-indent: ' + ind);
		if (s.keepWithNext === true) d.push('break-after: avoid');
		if (s.hidden === true) d.push('display: none');
		return d;
	}
	function globalCSS(g) {
		g = g || {}; var out = [], root = [];
		if (dColor(g.color)) root.push('--ink: ' + g.color); if (dColor(g.accent)) root.push('--accent: ' + g.accent); if (dColor(g.soft)) root.push('--soft: ' + g.soft);
		if (root.length) out.push(':root { ' + root.join('; ') + '; }');
		var b = styleDecls({ font: g.font, size: g.size, lineHeight: g.lineHeight, align: g.align });
		if (dLen(g.width)) b.push('max-width: ' + dLen(g.width));
		if (dColor(g.background)) b.push('background-color: ' + g.background);
		if (b.length) out.push('body { ' + b.join('; ') + '; }');
		DESIGN_SCRIPTS.forEach(function(sc) { var f = dFont(g[sc.key]); if (f) out.push(sc.selector + ' { font-family: ' + f + '; }'); });
		return out;
	}
	function layerCSS(layer) {
		layer = layer || {}; var out = globalCSS(layer.global), st = layer.styles || {};
		DESIGN_STYLES.forEach(function(x) { var d = styleDecls(st[x.key]); if (d.length) out.push(x.selector + ' { ' + d.join('; ') + '; }'); });
		return out;
	}
	function pageCSS(pg) {
		pg = pg || {}; var out = [], d = [];
		var size = PAGE_SIZES[pg.size] || '';
		if (size) d.push('size: ' + size + (pg.orientation === 'landscape' ? ' landscape' : ''));
		else if (pg.orientation === 'landscape') d.push('size: landscape');
		['Top', 'Bottom'].forEach(function(k) { var v = dLen(pg['margin' + k]); if (v) d.push('margin-' + k.toLowerCase() + ': ' + v); });
		var inner = dLen(pg.marginInner), outer = dLen(pg.marginOuter);
		var num = oneOf(pg.pageNumbers, ['none', 'bottom-center', 'bottom-outer', 'top-outer', 'top-center']), head = dText(pg.runningHead);
		var box = function(where, content) { return '@' + where + ' { content: ' + content + '; font-size: 9pt; }'; };
		function side(which) {
			var x = [];
			if (inner || outer) { if (inner) x.push('margin-' + (which === 'left' ? 'right' : 'left') + ': ' + inner); if (outer) x.push('margin-' + which + ': ' + outer); }
			if (num === 'bottom-outer') x.push(box('bottom-' + which, 'counter(page)'));
			if (num === 'top-outer') x.push(box('top-' + which, 'counter(page)'));
			return x;
		}
		var boxes = [];
		if (num === 'bottom-center') boxes.push(box('bottom-center', 'counter(page)'));
		if (num === 'top-center') boxes.push(box('top-center', 'counter(page)'));
		if (head) boxes.push('@top-center { content: "' + head + '"; font-size: 9pt; font-style: italic; }');
		function rule(sel, decls, bx) { return decls.length || bx.length ? sel + ' { ' + decls.map(function(x) { return x + '; '; }).join('') + bx.join(' ') + (bx.length ? ' ' : '') + '}' : ''; }
		out.push(rule('@page', d, boxes));
		['left', 'right'].forEach(function(w) { var x = side(w); out.push(rule('@page :' + w, x.filter(function(y) { return y[0] !== '@'; }), x.filter(function(y) { return y[0] === '@'; }))); });
		out = out.filter(Boolean);
		var cols = parseInt(pg.columns, 10);
		if (cols === 2) out.push('@media print { .notes, .app { column-count: 2; column-gap: 1.5em; } }');
		return out;
	}
	// the design as CSS: the web layer, the print layer inside @media print, and @page
	function designCSS(design) {
		if (!design || typeof design !== 'object') return '';
		var out = layerCSS(design.base), pr = design.print || {};
		var p = layerCSS(pr);
		if (p.length) out.push('@media print {\n' + p.join('\n') + '\n}');
		return out.concat(pageCSS(pr.page)).join('\n') + (out.length || pr.page ? '\n' : '');
	}
	// the effective design for one medium ('web' or 'print'): base with print's own values laid over it
	function designLayer(design, medium) {
		design = design && typeof design === 'object' ? design : {};
		var b = design.base || {}, p = medium === 'print' ? design.print || {} : {};
		var styles = {}, bs = b.styles || {}, ps = p.styles || {};
		DESIGN_STYLES.forEach(function(x) {
			var o = {}, k;
			for (k in bs[x.key] || {}) o[k] = bs[x.key][k];
			for (k in ps[x.key] || {}) o[k] = ps[x.key][k];
			if (Object.keys(o).length) styles[x.key] = o;
		});
		var g = {}, k2;
		for (k2 in b.global || {}) g[k2] = b.global[k2];
		for (k2 in p.global || {}) g[k2] = p.global[k2];
		return { global: g, styles: styles, page: medium === 'print' ? p.page || {} : {} };
	}
	// a design length in points (em, rem and % against the body size); null when invalid
	function lenPt(v, basePt) {
		v = dLen(v); if (!v) return null; if (v === '0') return 0;
		var m = /^(\d+(?:\.\d+)?)(pt|px|em|rem|%|mm|cm|in)$/.exec(v), n = parseFloat(m[1]), b = basePt || 11;
		return { pt: n, px: n * 0.75, em: n * b, rem: n * b, '%': n * b / 100, mm: n * 72 / 25.4, cm: n * 72 / 2.54, in: n * 72 }[m[2]];
	}
	// a page size in points [width, height], portrait
	var PAGE_PT = { A4: [595.3, 841.9], A5: [419.5, 595.3], B5: [498.9, 708.7], Letter: [612, 792], Legal: [612, 1008], '6x9': [432, 648], Royal: [442.2, 663.3] };
	// ready-made designs; Classic is THREAD3's built-in look
	var DESIGN_PRESETS = {
		classic: { label: 'Classic critical edition', design: {} },
		reader: { label: 'Reader’s edition', design: { base: { global: { size: '19px', lineHeight: '1.75', width: '880px' }, styles: { lineNum: { hidden: true }, pageBreak: { hidden: true }, text: { spaceAfter: '1em' }, verseNum: { bold: false, color: '#888888' } } }, print: { global: { size: '12pt' }, page: { size: 'A5', pageNumbers: 'bottom-center' } } } },
		large: { label: 'Large print', design: { base: { global: { size: '24px', lineHeight: '1.8', width: '1000px' }, styles: { verseNum: { size: '1rem' }, apparatus: { size: '1.05rem' } } }, print: { global: { size: '16pt' }, page: { size: 'A4', pageNumbers: 'bottom-center' } } } },
		compact: { label: 'Compact', design: { base: { global: { size: '15px', lineHeight: '1.4' }, styles: { text: { spaceAfter: '.3em' }, apparatus: { size: '.82rem' } } }, print: { global: { size: '9.5pt' }, page: { size: 'A4', marginTop: '1.5cm', marginBottom: '1.5cm', marginInner: '1.5cm', marginOuter: '1.2cm', columns: 2, pageNumbers: 'bottom-outer' } } } },
		manuscript: { label: 'Manuscript-like (rubricated)', design: { base: { global: { accent: '#b0201a' }, styles: { title: { smallCaps: true, color: '#b0201a', align: 'center' }, heading: { smallCaps: true, color: '#b0201a' }, verseNum: { color: '#b0201a', font: 'Georgia, serif', size: '.85rem' }, sigla: { italic: false, smallCaps: true } } }, print: { page: { size: '6x9', pageNumbers: 'bottom-outer', marginInner: '2.2cm', marginOuter: '1.6cm' } } } }
	};
	// the ODD as a file: a bare schemaSpec as it is, a schemaSpec with renditions inside a minimal TEI ODD document
	function oddDocument(work) {
		var w = String(work || '').trim();
		if (!/<rendition\b/.test(w) || /^(<\?xml[^>]*>\s*)?<TEI\b/.test(w)) return w;
		var spec = (w.match(/<schemaSpec\b[\s\S]*<\/schemaSpec>/) || [''])[0];
		var tags = (w.match(/<tagsDecl\b[\s\S]*<\/tagsDecl>/) || [''])[0] || '<tagsDecl>' + (w.match(/<rendition\b[\s\S]*?<\/rendition>/g) || []).join('') + '</tagsDecl>';
		return '<?xml version="1.0" encoding="UTF-8"?>\n<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>Customization</title></titleStmt><publicationStmt><p>Made with THREAD3.</p></publicationStmt><sourceDesc><p>Born digital.</p></sourceDesc></fileDesc><encodingDesc>'
			+ tags + '</encodingDesc></teiHeader><text><body>' + spec + '</body></text></TEI>\n';
	}

	P.esc = esc; P.kids = kids; P.els = els; P.all = all; P.first = first; P.attr = attr; P.text = text;
	P.isRTL = isRTL; P.langOf = langOf; P.layerNote = layerNote; P.wits = wits; P.inline = inline; P.para = para; P.INLINE = INLINE; P.BLOCK = BLOCK; P.PLAIN = PLAIN; P.displayGaps = displayGaps; P.displayGapsText = displayGapsText; P.displayRules = displayRules; P.displayRulesMarkdown = displayRulesMarkdown;
	P.PARALLEL_KINDS = KINDS; P.kindOf = kindOf; P.unitOf = unitOf; P.uniqList = uniqList; P.noteLetter = noteLetter; P.unitNodes = unitNodes; P.verses = verses; P.matchUnits = matchUnits; P.sideHTML = sideHTML; P.apparatus = apparatus; P.notesBy = notesBy; P.sectionHTML = sectionHTML; P.biblNodes = biblNodes;
	P.frontParts = frontParts; P.frontHTML = frontHTML; P.settingsOf = settingsOf;
	P.MEDIA = MEDIA; P.renditions = renditions; P.parseRules = parseRules; P.styleRules = styleRules;
	P.lookCSS = lookCSS; P.styleSheet = styleSheet; P.oddDocument = oddDocument;
	P.designCSS = designCSS; P.DESIGN_STYLES = DESIGN_STYLES; P.DESIGN_SCRIPTS = DESIGN_SCRIPTS; P.DESIGN_PRESETS = DESIGN_PRESETS; P.PAGE_SIZES = PAGE_SIZES;
	P.designLayer = designLayer; P.lenPt = lenPt; P.PAGE_PT = PAGE_PT; P.dFont = dFont; P.dColor = dColor; P.dText = dText; P.dLine = dLine; P.styleDecls = styleDecls;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
