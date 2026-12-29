/*
	edition/pages.js - work done page by page: the pages of a section, merging
	page replies, and how much the editor changed a draft (per page, with the
	advice from a checked sample). Part of T3ED (thread3-edition.js).
*/
(function(E) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var parseBlocks = late('parseBlocks'), pageKey = late('pageKey'), inputsFor = late('inputsFor'),
		blocksToText = late('blocksToText'), inner = late('inner'), approved = late('approved');


	/*
		Page by page. The image phases can be drafted one page image at a time,
		so that no reply has to hold the whole section and the model looks at
		one page closely. The replies are merged into one draft, curated as usual.
	*/
	var PAGE_STAGES = ['layout', 'transcribe', 'reread'];
	var TEXT_PAGE_STAGES = ['normalize', 'annotate', 'entities', 'translate'];

	function splitByPb(work) {
		var re = /<pb\b[^>]*\/?>/gi, hits = [], m;
		while ((m = re.exec(work))) hits.push({ idx: m.index, tag: m[0] });
		if (hits.length < 2) return [];
		return hits.map(function(h, i) {
			var end = i + 1 < hits.length ? hits[i + 1].idx : work.length;
			var nMatch = /\bn\s*=\s*["']([^"']+)["']/.exec(h.tag);
			return { label: nMatch ? nMatch[1] : 'p' + (i + 1), text: work.slice(h.idx, end).trim() };
		});
	}

	function pages(project, stage) {
		if (TEXT_PAGE_STAGES.indexOf(stage) >= 0) {
			var inpStages = inputsFor(project, stage).stages || [];
			for (var i = 0; i < inpStages.length; i++) {
				var a = approved(project, inpStages[i]);
				if (a && a.WORK) {
					var chunks = splitByPb(a.WORK);
					if (chunks.length >= 2) {
						return chunks.map(function(c, j) {
							return { id: 'pb', file: c.label, chunkText: c.text, sourceStage: inpStages[i], index: j + 1, total: chunks.length };
						});
					}
				}
			}
			return [];
		}
		if (PAGE_STAGES.indexOf(stage) < 0) return [];
		var out = [], refs = inputsFor(project, stage === 'reread' ? 'transcribe' : stage).materials,
			ids = refs.map(function(r) { return r.id; });
		refs.forEach(function(ref) {
			var m = project.materials.filter(function(x) { return x.id === ref.id; })[0];
			// another image of a sheet already in the list is not a page of its own
			if (m && m.sameSheetAs && ids.indexOf(m.sameSheetAs) >= 0) return;
			(m && m.images || []).forEach(function(im) {
				if (ref.files && ref.files.indexOf(im.name) < 0) return;
				var pg = { id: m.id, file: im.name }, px = imagePixels(im.url);
				if (px) pg.px = px;
				out.push(pg);
			});
		});
		// an image the approved Layout records as "not a page" (a margin crop, a printed edition) is not drafted as a page
		if (stage !== 'layout') {
			var skip = notPages(project);
			if (skip.length) {
				var kept = out.filter(function(p) { return !skip.some(function(n) { return n === p.id + '/' + p.file || n === p.file; }); });
				if (kept.length) out = kept;
			}
		}
		var mats = {}; project.materials.forEach(function(m) { mats[m.id] = m; });
		var real = out.filter(function(p) { return !isOverview(mats[p.id], p.file); });
		if (real.length) out = real;
		out.forEach(function(p, i) { p.index = i + 1; p.total = out.length; });
		return out;
	}

	// the images the approved Layout recorded as not a page of the witness, as "R4/m-top.jpg" or "m-top.jpg"
	function notPages(project) {
		var lay = project.phases && project.phases.layout;
		if (!lay || lay.status !== 'approved') return [];
		var rec = '';
		(lay.cycles || []).forEach(function(c) { if (c.record && (c.approved || !rec)) rec = c.record; });
		if (!rec) (lay.cycles || []).forEach(function(c) { if (c.record) rec = c.record; });
		return parseLayoutRecord(rec).filter(function(r) { return !r.page && r.image && r.notPage; })
			.map(function(r) { return String(r.image).replace(/`/g, '').trim(); });
	}

	/*
		C1: one cell per page per page phase (FromThePage's progress grid):
		'approved', 'drafted', 'review' (flagged by the editor) or '' (not yet).
		Pages come from the page texts' <pb n> and from the images.
	*/
	function pageStatus(project) {
		var order = [], seen = {}, cells = {};
		function addPage(k) { if (k && !seen[k]) { seen[k] = 1; order.push(k); } }
		PAGE_STAGES.forEach(function(s) {
			var ph = project.phases[s] || { cycles: [] }, a = approved(project, s), c = (ph.cycles || [])[ph.cycles.length - 1];
			var done = a && a.WORK ? byPageText(a.WORK) : {}, draft = c ? byPageText((c.curated && c.curated.WORK) || (c.blocks && c.blocks.WORK) || '') : {};
			Object.keys(done).concat(Object.keys(draft)).forEach(addPage);
			var row = cells[s] = {};
			Object.keys(draft).forEach(function(k) { row[k] = 'drafted'; });
			if (ph.status === 'approved') Object.keys(done).forEach(function(k) { row[k] = 'approved'; });
			Object.keys(ph.pageReview || {}).forEach(function(k) { addPage(k); row[k] = 'review'; });
		});
		pages(project, 'transcribe').forEach(function(p) { addPage(pageKey(String(p.file).replace(/\.[a-z0-9]+$/i, ''))); });
		var count = { approved: 0, drafted: 0, review: 0, '': 0 };
		PAGE_STAGES.forEach(function(s) { order.forEach(function(k) { cells[s][k] = cells[s][k] || ''; count[cells[s][k]]++; }); });
		return { stages: PAGE_STAGES.slice(), pages: order, cells: cells, count: count };
	}
	// the per-page review flag: a note on one page of one phase, or none to clear it
	function flagPage(project, stage, page, note) {
		var ph = project.phases[stage]; if (!ph) return;
		ph.pageReview = ph.pageReview || {};
		var k = pageKey(page);
		if (note) ph.pageReview[k] = String(note); else delete ph.pageReview[k];
	}

	function pageNote(page) {
		if (page && page.chunkText) {
			var abList = [], m, re = /<ab\b[^>]*\bn\s*=\s*["']([^"']+)["']/gi;
			while ((m = re.exec(page.chunkText))) abList.push(m[1]);
			return '# This reply covers one page\n\nThe section is being drafted one page at a time. This is page '
				+ page.index + ' of ' + page.total + ' (' + page.file + '). '
				+ 'Return the blocks for this page alone: WORK holds only this page, beginning with its <pb/>.'
				+ (abList.length ? ' Include every <ab> unit in this page: ' + abList.join(', ') + '.' : '');
		}
		return '# This reply covers one page\n\nThe section is being drafted one page image at a time. This is page '
			+ page.index + ' of ' + page.total + ' (' + page.id + '/' + page.file + '), the only image attached. '
			+ 'Return the blocks for this page alone: WORK holds only what is on this page, beginning with its <pb/> '
			+ 'and keeping the line numbers the page has. Keep <pb n="…"/> faithful to this image alone—never copy another page\'s <pb/> from an earlier draft or guidance. '
			+ 'On a multi-column page, mark each column with <cb/> inside its own <ab> (e.g. <ab n="a"><cb n="a"/>…</ab><ab n="b"><cb n="b"/>…</ab>) and never place <lb/> or <hi> directly inside <div>. '
			+ 'Where text runs on from the previous page or into the next, '
			+ 'say so in NOTES. Wherever the instructions above speak of the section, read "this page". '
			+ 'This holds for the editor\'s guidance and any earlier draft too: where they speak of all the pages, apply them to this image alone, and never describe or transcribe a page this image does not show. '
			+ 'The replies for all the pages will be joined in order into one draft.'
			+ (page.previous ? '\n\nThe draft so far ends:\n\n' + page.previous : '');
	}

	// the top-level elements of an XML fragment, with what lies between them
	function topLevel(xml) {
		var out = [], depth = 0, start = -1, open = '', re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g, m, last = 0;
		while ((m = re.exec(xml))) {
			if (!m[2]) continue;
			if (m[1]) {
				depth--;
				if (depth === 0) { out.push({ key: key(open), open: open, inner: xml.slice(start, m.index), close: m[0] }); last = re.lastIndex; }
			}
			else if (m[4]) { if (depth === 0) { out.push({ key: null, whole: m[0] }); last = re.lastIndex; } }
			else { if (depth === 0) { open = m[0]; start = re.lastIndex; } depth++; }
		}
		if (depth !== 0) return null;
		out.tail = xml.slice(last);
		return out;
		function key(tag) {
			var t = /^<([\w:.-]+)/.exec(tag)[1], ty = /\stype="([^"]*)"/.exec(tag);
			return t + (ty ? '#' + ty[1] : '');
		}
	}

	// join the pages' WORK: elements of the same name and type are merged, page after page
	function mergeWork(works) {
		var merged = [], byKey = {}, loose = [];
		for (var i = 0; i < works.length; i++) {
			var els = topLevel(works[i] || '');
			if (!els) return works.join('\n');
			els.forEach(function(e) {
				if (!e.key) { loose.push(e.whole); return; }
				if (byKey[e.key]) byKey[e.key].inner += '\n' + e.inner.replace(/^\s+|\s+$/g, '');
				else { byKey[e.key] = { open: e.open, inner: e.inner.replace(/\s+$/, ''), close: e.close }; merged.push(e.key); }
			});
			if (els.tail.trim()) loose.push(els.tail.trim());
		}
		return merged.map(function(k) { var e = byKey[k]; return e.open + e.inner + '\n' + e.close; }).concat(loose).join('\n');
	}

	// the text lines of a WORK fragment, markup stripped, for comparing pages
	function textLines(work) {
		return String(work || '').split(/<lb\b[^>]*>|\n/).map(function(l) {
			return l.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
		}).filter(function(l) { return l.length > 3; });
	}
	/*
		A page whose lines mostly repeat an earlier page (two images of one
		sheet, or a model that returned the whole text again) is dropped from
		the merge, and NOTES says so. Returns the indexes of the pages kept.
	*/

	/*
		Layout as a record, not as TEI. The model fills a few fields per page;
		THREAD3 writes the markup, so the draft cannot be invalid, and the
		checks see facts (a page, its columns, its lines) instead of prose.

		  page: 43v
		  read from: ink numeral "xliij", upper left
		  columns: 2
		  lines: 39, 39
		  starts: col. a, line 1, "In principio"
		  ends: continues on the next page
		  paratext: rubric, col. a line 20; note in lower margin, later hand
		  damage: lower-left corner torn away, no text lost
		  note: anything else, in one sentence

		An image that is not a page takes "image: <name>" and "not a page: why".
	*/
	var REC_KEYS = { 'page': 'page', 'read from': 'from', 'columns': 'cols', 'lines': 'lines', 'starts': 'starts', 'start': 'starts',
		'ends': 'ends', 'end': 'ends', 'paratext': 'paratext', 'damage': 'damage', 'note': 'note', 'notes': 'note', 'image': 'image', 'not a page': 'notPage' };
	function isLayoutRecord(work) {
		var w = String(work || '').trim();
		return !!w && w.charAt(0) !== '<' && /^\s*[-*]?\s*(page|image)\s*:/im.test(w);
	}
	function parseLayoutRecord(work) {
		var recs = [], cur = null;
		String(work || '').replace(/```\w*/g, '').split('\n').forEach(function(raw) {
			var line = raw.replace(/^\s*[-*]\s*/, '').replace(/\*\*/g, ''), m = /^\s*([A-Za-z][A-Za-z ]*?)\s*:\s*(.*)$/.exec(line);
			if (!m) { if (cur && line.trim()) cur.note = (cur.note ? cur.note + ' ' : '') + line.trim(); return; }
			var k = REC_KEYS[m[1].toLowerCase()];
			if (!k) { if (cur) cur.note = (cur.note ? cur.note + ' ' : '') + line.trim(); return; }
			if (k === 'page' || k === 'image') { cur = {}; recs.push(cur); }
			if (!cur) { cur = {}; recs.push(cur); }
			cur[k] = m[2].trim();
		});
		recs.forEach(function(r) {
			if (r.page) r.page = r.page.replace(/^(folio|fol|ff?|page|pp?)\.?\s*/i, '').trim();
			r.counts = (String(r.lines || '').match(/\d+/g) || []).map(Number);
			var c = /\d+/.exec(r.cols || ''); r.columns = c ? +c[0] : r.counts.length || 1;
		});
		return recs;
	}
	/*
		Columns on a page image, from Layout: the record that names this image,
		else the count most pages have, else the approved TEI's "N columns".
		0 when Layout has not been run.
	*/
	function layoutColumns(project, page) {
		var lay = project.phases && project.phases.layout, recs = [];
		(lay && lay.cycles || []).forEach(function(c) { if (c.record) recs = parseLayoutRecord(c.record); });
		var file = page && page.file ? String(page.file) : '';
		var hit = file && recs.filter(function(r) { return r.page && r.image && r.image.indexOf(file) >= 0; })[0];
		if (hit) return hit.columns || 1;
		var counts = recs.filter(function(r) { return r.page; }).map(function(r) { return r.columns || 1; });
		if (!counts.length) {
			var w = lay && lay.approved && lay.approved.WORK || '', m, re = /\b(\d+) columns\b|\bOne column\b/g;
			while ((m = re.exec(w))) counts.push(m[1] ? +m[1] : 1);
		}
		if (!counts.length) return 0;
		var tally = {}; counts.forEach(function(n) { tally[n] = (tally[n] || 0) + 1; });
		return +Object.keys(tally).sort(function(a, b) { return tally[b] - tally[a]; })[0];
	}

	function layoutRecordToTEI(work) {
		var x = E.xmlEsc || function(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
		function clean(t) { return x(String(t || '').replace(/`/g, '').trim()); }
		var out = ['<div type="layout">'];
		parseLayoutRecord(work).forEach(function(r) {
			if (!r.page) {
				out.push('  <p>' + clean((r.image ? r.image + ': ' : '') + (r.notPage || r.note || 'not a page of the witness')) + '</p>');
				return;
			}
			var n = clean(r.page), cs = r.counts, same = cs.length && cs.every(function(c) { return c === cs[0]; });
			var q = !cs.length ? null : same ? cs[0] : cs.reduce(function(a, b) { return a + b; }, 0);
			var desc = 'Page ' + n + (r.from ? ', identified by ' + clean(r.from) : '') + '. '
				+ (r.columns > 1 ? r.columns + ' columns' : 'One column')
				+ (q != null ? ', <measure unit="lines" quantity="' + q + '" n="' + n + '"/>' + (same && r.columns > 1 ? ' lines in each' : ' lines') + (!same && cs.length > 1 ? ' (' + cs.join(' + ') + ')' : '') : ', lines not counted') + '.';
			out.push('  <p><pb n="' + n + '"/>' + desc + (r.note ? ' ' + clean(r.note) : '') + '</p>');
			var items = [];
			if (r.starts) items.push(['Section starts', r.starts]);
			if (r.ends) items.push(['Section ends', r.ends]);
			if (r.paratext && !/^(none|no)\b/i.test(r.paratext)) items.push(['Paratext', r.paratext]);
			if (r.damage && !/^(none|no)\b/i.test(r.damage)) items.push(['Damage', r.damage]);
			if (items.length) out.push('  <list>\n' + items.map(function(it) { return '    <item>' + it[0] + ': ' + clean(it[1]) + '</item>'; }).join('\n') + '\n  </list>');
		});
		out.push('</div>');
		return out.join('\n');
	}
	function pbNames(w) {
		if (isLayoutRecord(w)) return parseLayoutRecord(w).filter(function(r) { return r.page; }).map(function(r) { return r.page.toLowerCase().replace(/\s+/g, ''); });
		return (String(w || '').match(/<pb\b[^>]*\sn="[^"]*"/g) || []).map(function(t) {
			return /\sn="([^"]*)"/.exec(t)[1].toLowerCase().replace(/^(folio|fol|ff?|page|pp?)\.?\s*/, '').replace(/\s+/g, '');
		});
	}
	/*
		A contact sheet, a set of thumbnails or an overview shows no page that
		can be read. It is not drafted as a page when real page images exist.
	*/
	var OVERVIEW = /contact[ _-]?sheet|thumb|overview|mosaic|montage|gallery|grid/i;
	function isOverview(m, file) { return !!(m && (m.overview || OVERVIEW.test(m.label || ''))) || OVERVIEW.test(file || ''); }

	// width × height read from the header of a PNG or JPEG data: URL; 0 when it cannot be told
	var PIXELS = {};
	function imagePixels(url) {
		var m = /^data:image\/[\w.+-]+;base64,/.exec(String(url || '').slice(0, 60));
		if (!m) return 0;
		var key = url.length + ':' + url.substr(m[0].length, 60) + url.slice(-60);
		if (PIXELS[key] == null) PIXELS[key] = headerPixels(url.substr(m[0].length, 700000));
		return PIXELS[key];
	}
	function headerPixels(b64) {
		var s;
		b64 = b64.replace(/=+$/, '');
		try { s = atob(b64.slice(0, b64.length - b64.length % 4)); } catch (e) { return 0; }
		function u16(i) { return (s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)) || 0; }
		if (s.slice(1, 4) === 'PNG') return (u16(16) * 65536 + u16(18)) * (u16(20) * 65536 + u16(22));
		if (u16(0) !== 0xFFD8) return 0;
		for (var i = 2; i + 9 <= s.length;) {
			if (s.charCodeAt(i) !== 0xFF) return 0;
			var k = s.charCodeAt(i + 1);
			if (k === 0xFF) { i++; continue; }
			// a start-of-frame segment holds the size; C4, C8 and CC are other tables
			if (k >= 0xC0 && k <= 0xCF && k !== 0xC4 && k !== 0xC8 && k !== 0xCC) return u16(i + 5) * u16(i + 7);
			i += 2 + u16(i + 2);
		}
		return 0;
	}

	/*
		The replies to keep, one per page. Of two readings of one page the first
		is kept, unless the later was made from a clearly larger image and reads
		as much of the page: then it takes the first one's place. sizes: the
		pixel count of each reply's image, where known.
	*/
	function distinctPages(works, sizes) {
		var seen = {}, seenPb = {}, keep = [], dropped = [], info = [];
		sizes = sizes || [];
		function repeat(i) {
			var me = info[i], pos = -1;
			keep.forEach(function(k, j) {
				if (pos < 0 && info[k].names === me.names && (me.names || info[k].lines.some(function(l) { return me.lines.indexOf(l) >= 0; }))) pos = j;
			});
			var was = keep[pos];
			if (pos >= 0 && sizes[i] > 1.2 * sizes[was] && me.lines.length >= 0.8 * info[was].lines.length && me.chars >= 0.8 * info[was].chars) {
				keep[pos] = i; dropped.push(was);
				me.lines.forEach(function(l) { seen[l] = 1; });
			} else dropped.push(i);
		}
		works.forEach(function(w, i) {
			var ls = textLines(w), rep = ls.filter(function(l) { return seen[l]; }).length, ns = pbNames(w);
			info[i] = { lines: ls, names: ns.slice().sort().join('|'), chars: ls.join('').length };
			// Layout describes a page and does not quote it: pages laid out alike read alike, so there only the page's name can repeat
			var layout = ns.length && (isLayoutRecord(w) || /<div\b[^>]*\stype\s*=\s*["']layout["']/.test(w));
			if (!layout && ls.length >= 5 && rep / ls.length >= 0.6) { repeat(i); return; }
			if (ns.length && ns.every(function(n) { return seenPb[n]; })) { repeat(i); return; }
			ns.forEach(function(n) { seenPb[n] = 1; });
			ls.forEach(function(l) { seen[l] = 1; });
			keep.push(i);
		});
		return { keep: keep, dropped: dropped };
	}

	// JSON from a page reply, tolerating prose or fences around it and several
	// objects (or arrays) in a row, which are merged; null when none parses
	function lenientJSON(v, type) {
		try { return E.parseJSON(v, type); } catch (e) {}
		// an array where an object is wanted (or the reverse) is a shape to repair, not objects to merge
		var first = /[\[{]/.exec(v);
		if (!first || first[0] !== (type === 'array' ? '[' : '{')) return null;
		var o = type === 'array' ? '[' : '{', c = type === 'array' ? ']' : '}', parts = [], depth = 0, start = -1, str = false, esc = false;
		for (var i = 0; i < v.length; i++) {
			var ch = v[i];
			if (str) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') str = false; continue; }
			if (ch === '"' && depth) { str = true; continue; }
			if (ch === o) { if (!depth) start = i; depth++; }
			else if (ch === c && depth) { if (!--depth) { try { parts.push(JSON.parse(v.slice(start, i + 1))); } catch (e) {} } }
		}
		if (!parts.length) return null;
		return type === 'array' ? [].concat.apply([], parts) : parts.reduce(function(a, p) { return Object.assign(a, p); }, {});
	}

	function mergePageReplies(replies, pageList) {
		var blocks0 = replies.map(parseBlocks), d = distinctPages(blocks0.map(function(b) { return b.WORK; }), (pageList || []).map(function(p) { return p && p.px; })),
			blocks = d.keep.map(function(i) { return blocks0[i]; }), out = {}, names = [], dropped = [];
		var all = pageList || [];
		var droppedNote = d.dropped.length ? 'Dropped from the merge because another image of the same sheet gives the page too (the reading from the clearly larger image is kept, otherwise the first): '
			+ d.dropped.map(function(i) { return all[i] ? all[i].id + '/' + all[i].file : 'page ' + (i + 1); }).join(', ')
			+ '. Mark one material as the same sheet as the other to stop drafting it twice.' : '';
		pageList = d.keep.map(function(i) { return all[i] || { id: '?', file: '?' }; });
		blocks.forEach(function(b) { Object.keys(b).forEach(function(k) { if (names.indexOf(k) < 0) names.push(k); }); });
		names.forEach(function(k) {
			var vals = blocks.map(function(b) { return b[k]; });
			if (k === 'WORK') { out.WORK = mergeWork(vals.map(function(v) { return v || ''; })); return; }
			if (k === 'GLOSSES' || k === 'SENSES') { out[k] = vals.filter(Boolean).join('\n'); return; }
			if (k === 'STATUS') {
				var bad = vals.filter(function(v) { return v && !/^done\b/i.test(v.trim()); });
				out.STATUS = bad.length ? bad[0] : 'done';
				return;
			}
			var shape = E.BLOCK_SHAPES && E.BLOCK_SHAPES[k];
			if (shape) {
				// a JSON block: read each page's on its own; one bad page loses only its own entries
				var got = [], bad = [];
				vals.forEach(function(v, i) {
					if (!v || !v.trim() || /^(none|unchanged)\.?$/i.test(v.trim())) return;
					var p = lenientJSON(v, shape.type);
					if (p == null) bad.push(pageList[i] ? pageList[i].id + '/' + pageList[i].file : 'page ' + (i + 1)); else got.push(p);
				});
				if (got.length) out[k] = JSON.stringify(shape.type === 'array' ? [].concat.apply([], got) : got.reduce(function(a, p) { return Object.assign(a, p); }, {}), null, 2);
				else out[k] = vals.filter(Boolean)[0] && !bad.length ? vals.filter(Boolean)[0] : '';
				if (bad.length) dropped.push(k + ' from ' + bad.join(', ') + ' (not JSON)');
				return;
			}
			var arr = null, obj = null;
			try {
				var parsed = vals.filter(function(v) { return v && !/^(none|unchanged)\.?$/i.test(v.trim()); }).map(function(v) { return JSON.parse(v.trim()); });
				if (parsed.length && parsed.every(Array.isArray)) arr = [].concat.apply([], parsed);
				else if (parsed.length && parsed.every(function(p) { return p && typeof p === 'object' && !Array.isArray(p); }))
					obj = parsed.reduce(function(a, p) { return Object.assign(a, p); }, {});
			} catch (e) {}
			if (arr) out[k] = JSON.stringify(arr, null, 2);
			else if (obj) out[k] = JSON.stringify(obj, null, 2);
			else out[k] = vals.map(function(v, i) {
				return v && v.trim() && !/^(none|unchanged)\.?$/i.test(v.trim()) ? '[' + pageList[i].id + '/' + pageList[i].file + ']\n' + v.trim() : '';
			}).filter(Boolean).join('\n\n') || vals.filter(Boolean)[0] || '';
		});
		if (dropped.length) droppedNote = (droppedNote ? droppedNote + '\n' : '') + 'Left out of the merge: ' + dropped.join('; ') + '.';
		if (droppedNote) out.NOTES = (out.NOTES && out.NOTES.trim() ? out.NOTES.trim() + '\n\n' : '') + droppedNote;
		return blocksToText(out);
	}

	// Line-by-line diff between two texts (e.g. raw model draft vs curated
	// text, or an earlier cycle vs the current one).
	/*
		How much the editor changed the model's draft: the share of words (and
		tags) edited, from the shortest edit script between the two (Myers).
		Replacing k of n words scores k/n. Recorded on approval per phase and,
		where the work has page breaks, per page; it is the model's measured
		error rate for that phase. Past half the text it stops counting (0.5+).
	*/
	function tokens(x) { return String(x || '').match(/<[^>]+>|[^\s<]+/g) || []; }
	function changeRate(a, b) {
		var x = tokens(a), y = tokens(b), n = x.length, m = y.length;
		if (!n && !m) return 0;
		var max = Math.ceil((n + m) / 2), v = { 1: 0 };
		for (var d = 0; d <= max; d++) {
			for (var k = -d; k <= d; k += 2) {
				var i = k === -d || (k !== d && v[k - 1] < v[k + 1]) ? v[k + 1] : v[k - 1] + 1, j = i - k;
				while (i < n && j < m && x[i] === y[j]) { i++; j++; }
				v[k] = i;
				if (i >= n && j >= m) return d / (n + m);
			}
		}
		return 0.5;
	}
	function byPageText(xml) {
		var out = {}, parts = String(xml || '').split(/(?=<pb\b)/);
		parts.forEach(function(t) { var n = /^<pb\b[^>]*\sn="([^"]*)"/.exec(t); if (n) out[pageKey(n[1])] = (out[pageKey(n[1])] || '') + t; });
		return out;
	}
	function changeByPage(draft, final) {
		var a = byPageText(draft), b = byPageText(final), out = {};
		Object.keys(b).forEach(function(pg) { out[pg] = changeRate(a[pg] || '', b[pg]); });
		return out;
	}
	/*
		Checking a sample (after FromThePage's quality sampling): once the
		editor has checked a few pages against the image, the correction rate on
		them says whether the rest can be skimmed or must each be read closely.
	*/
	var SAMPLE_MIN = 3, SKIM_BELOW = 0.02;
	function sampleAdvice(rates, checked) {
		var pgs = Object.keys(rates), done = pgs.filter(function(p) { return checked && checked[p]; });
		if (pgs.length < SAMPLE_MIN + 1) return null;
		if (done.length < SAMPLE_MIN) return { level: 'pending', done: done.length, of: pgs.length, msg: 'Check ' + (SAMPLE_MIN - done.length) + ' more page(s) closely against the image; their corrections will tell whether the rest can be skimmed.' };
		var mean = done.reduce(function(a, p) { return a + rates[p]; }, 0) / done.length, pc = Math.round(mean * 1000) / 10;
		return mean < SKIM_BELOW
			? { level: 'skim', rate: mean, done: done.length, of: pgs.length, msg: 'On the ' + done.length + ' pages checked you changed ' + pc + '% of the words. The model is reliable here: the remaining pages may be read more quickly.' }
			: { level: 'close', rate: mean, done: done.length, of: pgs.length, msg: 'On the ' + done.length + ' pages checked you changed ' + pc + '% of the words. Read every remaining page closely against the image.' };
	}

	function diffLines(a, b) {
		var x = String(a || '').split('\n'), y = String(b || '').split('\n');
		var n = x.length, m = y.length;
		var dp = [];
		for (var i = 0; i <= n; i++) dp[i] = new Array(m + 1).fill(0);
		for (i = n - 1; i >= 0; i--) {
			for (var j = m - 1; j >= 0; j--) {
				dp[i][j] = x[i] === y[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
			}
		}
		var out = [], added = 0, removed = 0;
		i = 0; j = 0;
		while (i < n && j < m) {
			if (x[i] === y[j]) { out.push({ op: 'same', text: x[i], line: x[i] }); i++; j++; }
			else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ op: 'del', text: x[i], line: x[i] }); i++; removed++; }
			else { out.push({ op: 'add', text: y[j], line: y[j] }); j++; added++; }
		}
		while (i < n) { out.push({ op: 'del', text: x[i], line: x[i] }); i++; removed++; }
		while (j < m) { out.push({ op: 'add', text: y[j], line: y[j] }); j++; added++; }
		return { changed: added > 0 || removed > 0, added: added, removed: removed, lines: out };
	}

	E.PAGE_STAGES = PAGE_STAGES; E.isLayoutRecord = isLayoutRecord; E.parseLayoutRecord = parseLayoutRecord; E.layoutRecordToTEI = layoutRecordToTEI; E.isOverview = isOverview; E.pageStatus = pageStatus; E.flagPage = flagPage; E.pages = pages; E.pageNote = pageNote; E.topLevel = topLevel; E.mergeWork = mergeWork; E.mergePageReplies = mergePageReplies; E.lenientJSON = lenientJSON; E.layoutColumns = layoutColumns; E.distinctPages = distinctPages; E.tokens = tokens; E.changeRate = changeRate; E.byPageText = byPageText; E.changeByPage = changeByPage; E.SAMPLE_MIN = SAMPLE_MIN; E.sampleAdvice = sampleAdvice; E.diffLines = diffLines;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
