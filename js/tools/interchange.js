/*
	tools/interchange.js - the collation in the ITSEE formats, so that work done
	here can go on in the collation editors that the IGNTP, the INTF and
	Apatosaurus use, and come back.

	  itseeExport         the classic TEI the ITSEE collation editor exports
	                      and Apatosaurus imports: one <ab> per verse holding
	                      the base text, then <app from to> whose positions
	                      count the base text's words (word k is 2k, the gap
	                      after it 2k+1), readings a, b, c … cited by siglum
	  readITSEE           that TEI read back as a THREAD3 collation
	  collationUnits      each witness's verses as tokens, the collation-unit
	                      JSON the Standalone Collation Editor and
	                      transcribEdit exchange
	  readCollationUnits  that JSON read as a witness, one <ab n> a verse

	Part of T3TOOLS (thread3-tools.js). No model, no DOM.
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var attr = late('attr'), fold = late('fold'), letter = late('letter'), parseApps = late('parseApps'), readingOf = late('readingOf'), strip = late('strip'), oneForm = late('oneForm'), unitKey = late('unitKey');

	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function words(s) { return String(s || '').split(/\s+/).filter(Boolean); }
	function norm(s) { return words(fold(s)).join(' '); }
	// an XML name: no spaces or colons, and a letter first
	function ncname(s, pre) {
		s = String(s || '').trim().replace(/\s+/g, '_').replace(/:/g, '.').replace(/[^\w.\-]/g, '');
		return /^[A-Za-z_]/.test(s) ? s : (pre || 'U') + s;
	}
	// the verse a unit id names: "Jn_1.1", "B04K1V1", "NT_GRC_1_John.6.23" → "1:1" …
	function verseOf(id) {
		var m = /K(\d+)V(\d+)$/.exec(id) || /(\d+)[.:_](\d+)$/.exec(id);
		return m ? +m[1] + ':' + +m[2] : String(id || '');
	}
	function unitId(n, book) {
		var k = String(n);
		return ncname(book && !/[A-Za-z]/.test(k) ? book + '_' + k : k);
	}
	// language detection from XML (copied from alignment.js)
	var RTL = ['hbo', 'heb', 'he', 'arc', 'syc', 'syr', 'ara', 'arb', 'ar', 'fas', 'per', 'fa', 'urd', 'ur', 'sam', 'smp', 'yid', 'yi', 'cop-arab', 'jpa', 'tmr'];
	function rootLang(x) { var m = String(x).match(/^<[^>]*?\bxml:lang=["']([^"']+)["']/); return m ? m[1] : ''; }
	function textDir(lang) {
		lang = String(lang || '').toLowerCase();
		if (/-(latn|grek|cyrl|copt)\b/.test(lang)) return 'ltr';
		if (/-(hebr|arab|syrc|samr|thaa|nkoo)\b/.test(lang)) return 'rtl';
		return RTL.indexOf(lang) >= 0 || RTL.indexOf(lang.split('-')[0]) >= 0 ? 'rtl' : 'ltr';
	}
	// the text's words: [{ id, word, n (the ab/l it is in) }]
	function sourceWords(xml) {
		var out = [], n = '', re = /<(ab|l|milestone)\b([^>]*)>|<w\b([^>]*)>([\s\S]*?)<\/w>/g, m;
		while ((m = re.exec(String(xml || '')))) {
			if (m[1]) { if (attr(m[2], 'n') && (m[1] !== 'milestone' || attr(m[2], 'unit') === 'verse')) n = attr(m[2], 'n'); continue; }
			out.push({ id: attr(m[3], 'xml:id'), word: plainText(oneForm(m[4])), n: n, lemma: attr(m[3], 'lemma'), msd: attr(m[3], 'msd'), pos: attr(m[3], 'pos') });
		}
		return out;
	}
	// every translation in a WORK (or a whole file): [{ lang, xml }]
	function translations(xml) {
		var out = [], rest = String(xml || ''), d;
		while ((d = findElement(rest, 'div', function(a) { return attr(a, 'type') === 'translation'; }))) {
			out.push({ lang: rootLang(d), xml: d });
			rest = rest.slice(rest.indexOf(d) + d.length);
		}
		return out;
	}
	// find first element matching predicate (copied from tei.js)
	function findElement(xml, tag, pred) {
		var re = new RegExp('<' + tag + '\\b([^>]*)>([\\s\\S]*?)<\\/' + tag + '>', 'g'), m;
		while ((m = re.exec(String(xml || '')))) {
			if (!pred || pred(m[1])) return m[0];
		}
		return null;
	}
	// plain text of XML content
	function plainText(s) { return String(s || '').replace(/<[^>]+>/g, '').replace(/\\s+/g, ' ').trim(); }

	/*
		Where each unit of a collation stands in the base text. The aligner's
		own units carry their positions (baseline apps, from and to); a unit
		the editor made or changed is found by its lemma, searched in the base
		text's words from where the last unit ended. An addition with no
		aligned unit to go by goes in the gap after the last unit placed, and
		is reported as guessed. Without the aligned base text the lemmas,
		in order, stand for it.
	*/
	function placeUnits(d, base) {
		var self = base && base.witnesses && base.witnesses[0] ? base.witnesses[0].id : null;
		var selfWords = self && base.units && base.units[self] || {};
		var pool = {};
		(base && base.apps || []).forEach(function(b) { if (b.from != null) (pool[unitKey(b.n)] = pool[unitKey(b.n)] || []).push({ b: b, used: false }); });
		var order = [], byN = {};
		d.apps.forEach(function(a) { var k = unitKey(a.n); if (!byN[k]) { byN[k] = []; order.push(k); } byN[k].push(a); });
		var out = [], unplaced = [], guessed = [], noBase = [];
		order.forEach(function(k) {
			var w = selfWords[k] ? selfWords[k].slice() : null, built = w ? null : [], cursor = 0, placed = [];
			if (!w) noBase.push(k);
			byN[k].forEach(function(a) {
				var lem = a.readings[0] ? a.readings[0].text : '', lw = words(lem), from = null, to = null;
				var hit = (pool[k] || []).filter(function(p) { return !p.used && norm(p.b.lem.text) === norm(lem); })[0];
				if (hit) { hit.used = true; from = hit.b.from; to = hit.b.to; }
				else if (built) {
					if (lw.length) { from = 2 * (built.length + 1); built.push.apply(built, lw); to = 2 * built.length; }
					else from = to = 2 * built.length + 1;
				}
				else if (lw.length) {
					var f = lw.map(fold), find = function(start) {
						for (var i = start; i + f.length <= w.length; i++) {
							var ok = true;
							for (var j = 0; j < f.length && ok; j++) ok = fold(w[i + j]) === f[j];
							if (ok) return i;
						}
						return -1;
					};
					var i = find(cursor);
					if (i < 0) i = find(0);
					if (i >= 0) { from = 2 * (i + 1); to = 2 * (i + lw.length); }
				}
				else { from = to = 2 * cursor + 1; guessed.push(a.label); }
				if (from == null) { unplaced.push(a.label); return; }
				cursor = Math.floor(to / 2);
				placed.push({ app: a, from: from, to: to });
			});
			placed.sort(function(x, y) { return x.from - y.from || x.to - y.to; });
			out.push({ n: k, words: w || built, apps: placed });
		});
		return { units: out, unplaced: unplaced, guessed: guessed, noBase: noBase };
	}

	/*
		The classic ITSEE TEI. `xml` is the collation (the aligner's, or the
		editor's), `base` the aligner's result, for the base text and the
		positions. Witnesses are cited by siglum without '#'; reading a is the
		lemma; an empty reading is typed om, an orthographic one orth, any
		other '-'; a lacunose witness is a reading typed lac. A correction
		witness is cited only where the apparatus cites it, as the ITSEE
		editor cites a corrector. Returns { xml, unplaced, guessed, noBase }.
	*/
	function itseeExport(xml, base, meta) {
		meta = meta || {};
		var d = parseApps(xml);
		// the aligner's witnesses, for an apparatus that does not declare them
		var known = {}, bw = base && base.witnesses || [], pos = {};
		d.wits.forEach(function(w) { known[w.id] = w; });
		bw.forEach(function(w, i) {
			pos[w.id] = i;
			// a corrector the apparatus cites without declaring it is still a corrector
			if (known[w.id] && w.of && !known[w.id].of) known[w.id].of = w.of;
			if (known[w.id]) return;
			var lab = String(w.label || w.id), one = lab.replace(/\s+/g, '');
			var x = { id: w.id, label: lab, siglum: one === lab && !d.wits.some(function(v) { return v.siglum === lab; }) ? lab : w.id };
			if (w.of) x.of = w.of;
			d.wits.push(x); known[w.id] = x;
		});
		// with no witness list of its own, the apparatus lists them in the aligner's order
		if (!/<listWit\b/.test(xml)) d.wits.sort(function(a, b) { return (a.id in pos ? pos[a.id] : 1e6) - (b.id in pos ? pos[b.id] : 1e6); });
		var sig = {};
		d.wits.forEach(function(w) { sig[w.id] = String(w.siglum).replace(/\s+/g, '_'); });
		var placed = placeUnits(d, base);
		// a book named in the collation's own references (n="Isa 1:16") serves when none is given
		var bk = meta.book || ((xml.match(/\sn="([^"\d][^"]*?)\s*\d+[:.]\d+"/) || [])[1] || '').trim();
		var body = placed.units.map(function(u) {
			var id = unitId(u.n, bk);
			return '<ab xml:id="' + esc(id) + '" n="' + esc(u.n) + '">' + esc(u.words.join(' ')) + u.apps.map(function(p) {
				var a = p.app, r = readingOf(a, d.wits), cited = {};
				a.readings.forEach(function(rd) { rd.wits.forEach(function(w) { cited[w] = 1; }); });
				var rdgs = [];
				a.readings.forEach(function(rd, i) {
					if (rd.same !== i) return;
					var ws = d.wits.filter(function(w) { return r[w.id] === i && (!w.of || cited[w.id]); }).map(function(w) { return sig[w.id]; });
					if (i && !ws.length) return;
					rdgs.push({ text: rd.text, wits: ws, type: !rd.text ? 'om' : rd.type === 'orthographic' ? 'orth' : '-' });
				});
				var lac = d.wits.filter(function(w) { return r[w.id] === -1 && a.lac.indexOf(w.id) >= 0; }).map(function(w) { return sig[w.id]; });
				return '<app type="main" n="' + esc(id) + '" from="' + p.from + '" to="' + p.to + '">'
					+ rdgs.map(function(x, i) {
						return '<rdg n="' + letter(i) + '" type="' + x.type + '" wit="' + esc(x.wits.join(' ')) + '"' + (x.text ? '>' + esc(x.text) + '</rdg>' : '/>');
					}).join('')
					+ (lac.length ? '<rdg n="zz" type="lac" wit="' + esc(lac.join(' ')) + '"/>' : '')
					+ '</app>';
			}).join('') + '</ab>';
		}).join('\n');
		var listWit = d.wits.map(function(w) {
			var desc = w.of ? 'corrections in ' + (sig[w.of] || w.of) : w.label !== sig[w.id] ? w.label : '';
			return '<witness n="' + esc(sig[w.id]) + '"' + (desc ? '>' + esc(desc) + '</witness>' : '/>');
		}).join('\n');
		var note = 'Exported from THREAD3, ' + new Date().toISOString().slice(0, 10) + ', in the classic TEI of the ITSEE collation editor. '
			+ 'Each <ab> holds the base text (this witness); in each <app>, word k of it is position 2k and the gap after it 2k+1. Reading a is the lemma. '
			+ 'A correction witness is cited only where it differs from its first hand.'
			+ (placed.noBase.length ? ' No aligned base text for ' + placed.noBase.join(', ') + ': there the lemmas, in order, stand for it.' : '')
			+ (placed.guessed.length ? ' Placed by guess (an addition with no aligned unit): ' + placed.guessed.join(', ') + '.' : '')
			+ (placed.unplaced.length ? ' Left out, the lemma not found in the base text: ' + placed.unplaced.join(', ') + '.' : '');
		var out = '<?xml version="1.0" encoding="UTF-8"?>\n<TEI xmlns="http://www.tei-c.org/ns/1.0">\n<teiHeader><fileDesc>'
			+ '<titleStmt><title>' + esc(meta.title || 'Collation') + '</title></titleStmt>'
			+ '<publicationStmt><p>' + esc(meta.publisher || 'THREAD3') + '</p></publicationStmt>'
			+ '<notesStmt><note>' + esc(note) + '</note></notesStmt>'
			+ '<sourceDesc><listWit>\n' + listWit + '\n</listWit></sourceDesc></fileDesc></teiHeader>\n'
			+ body + '\n</TEI>\n';
		return { xml: out, unplaced: placed.unplaced, guessed: placed.guessed, noBase: placed.noBase };
	}

	/*
		The classic ITSEE TEI (from the collation editor, or Apatosaurus) as a
		THREAD3 collation: declared witnesses, and one <app n> per unit with
		the first reading as the lemma. A siglum with a trailing * is the
		first hand, the bare siglum; one that is a declared siglum plus C, c
		and a number is that witness's corrections (corresp). om is an
		omission, orth and ns orthographic, lac a lacunose witness; other ITSEE
		types (err, def …) are kept in @cause. A declared witness a unit does
		not cite is lacunose there. An ambiguous witness and the
		local stemma, which THREAD3 does not model, are kept as notes.
	*/
	function readITSEE(xml) {
		xml = String(xml || '');
		if (!/<ab\b/.test(xml) || !/<app\b[^>]*\b(?:from|n)="/.test(xml)) throw new Error('No ITSEE units (<ab> with <app from="…" to="…"> or <app n="…">) found.');
		var order = [], desc = {};
		function bare(s) { return String(s).replace(/\*$/, ''); }
		function add(s, dsc) { s = bare(s); if (!s) return; if (!(s in desc)) { desc[s] = dsc || ''; order.push(s); } else if (dsc && !desc[s]) desc[s] = dsc; }
		xml.replace(/<witness\b([^>]*?)(?:\/>|>([\s\S]*?)<\/witness>)/g, function(m, a, body) { add(attr(a, 'n') || attr(a, 'xml:id') || '', strip(body || '')); return m; });
		xml.replace(/<rdg\b([^>]*?)\bwit="([^"]*)"/g, function(m, a, w) { words(w).forEach(function(s) { add(s.replace(/^#/, '')); }); return m; });
		var ids = {}, used = {};
		order.forEach(function(s) { var id = ncname(s, 'W'), k = id, i = 2; while (used[k]) k = id + '_' + i++; used[k] = 1; ids[s] = k; });
		function ref(s) { return '#' + ids[bare(s.replace(/^#/, ''))]; }
		var corr = {};
		order.forEach(function(s) { var m = /^(.+?)[Cc]\d*$/.exec(s); if (m && m[1] in desc && m[1] !== s) corr[s] = m[1]; });
		var apps = [], units = 0;
		xml.replace(/<ab\b([^>]*)>([\s\S]*?)<\/ab>/g, function(m, a, body) {
			units++;
			var n = attr(a, 'n') || verseOf(attr(a, 'xml:id') || '');
			var base = words(strip(body.replace(/<app\b[\s\S]*?<\/app>/g, ' ')));
			body.replace(/<app\b([^>]*)>([\s\S]*?)<\/app>/g, function(mm, aa, ab) {
				var from = +attr(aa, 'from'), to = +attr(aa, 'to');
				var lemText = base.filter(function(w, k) { return from <= 2 * (k + 1) && 2 * (k + 1) <= to; }).join(' ');
				var rdgs = [], lac = [], notes = [];
				ab.replace(/<note\b[\s\S]*?<\/note>/g, function(nn) {
					var arcs = [];
					nn.replace(/<arc\b([^>]*?)\/?>/g, function(x, ar) { var at = attr(ar, 'type'); arcs.push(attr(ar, 'from') + ' → ' + attr(ar, 'to') + (at ? ' [' + at + ']' : '')); return x; });
					var c = /<numeric\b[^>]*\bvalue="([^"]*)"/.exec(nn);
					if (arcs.length || c) notes.push('<note type="local-stemma">' + esc(arcs.join('; ') + (c ? (arcs.length ? '; ' : '') + 'connectivity ' + c[1] : '')) + '</note>');
					return nn;
				}).replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<rdg\b([^>]*?)(?:\/>|>([\s\S]*?)<\/rdg>)/g, function(x, ra, inner) {
					var ws = words(attr(ra, 'wit'));
					if (attr(ra, 'type') === 'lac') { lac = lac.concat(ws); return x; }
					rdgs.push({ n: attr(ra, 'n') || '', type: attr(ra, 'type') || '-', wits: ws, text: strip(inner || '') });
					return x;
				}).replace(/<witDetail\b([^>]*?)\/?>/g, function(x, wa) {
					var t = attr(wa, 'type');
					if (t === 'lac') lac = lac.concat(words(attr(wa, 'wit')));
					else notes.push('<note type="' + esc(t || 'witDetail') + '">' + esc(words(attr(wa, 'wit')).join(' ') + ': ' + (t || '') + ' between readings ' + words(attr(wa, 'target')).join(', ')) + '</note>');
					return x;
				});
				if (!rdgs.length) return mm;
				// a declared witness the unit does not cite is lacunose there (as open-cbgm reads it); a corrector reads with its first hand
				var cited = {};
				rdgs.forEach(function(r) { r.wits.forEach(function(w) { cited[bare(w)] = 1; }); });
				lac.forEach(function(w) { cited[bare(w)] = 1; });
				order.forEach(function(s) { if (!cited[s] && !corr[s]) lac.push(s); });
				var lem = rdgs[0], lemT = lem.text || (lem.type === 'om' ? '' : lemText);
				function wit(ws) { return ws.length ? ' wit="' + esc(ws.map(ref).join(' ')) + '"' : ''; }
				var letter = function(i) { return i < 26 ? String.fromCharCode(97 + i) : letter(Math.floor(i / 26) - 1) + String.fromCharCode(97 + i % 26); };
				var nAttr = function(rn, i) { return rn && rn !== letter(i) ? ' n="' + esc(rn) + '"' : ''; };
				var out = '<app n="' + esc(n) + '">' + (lemT ? '<lem' + nAttr(lem.n, 0) + wit(lem.wits) + '>' + esc(lemT) + '</lem>' : '<lem' + nAttr(lem.n, 0) + wit(lem.wits) + '/>');
				rdgs.slice(1).forEach(function(r, idx) {
					var type = r.type === 'orth' || r.type === 'ns' || r.type === 'orthographic' ? 'orthographic' : r.type === 'split' ? 'split' : !r.text ? 'omission' : !lemT ? 'addition' : 'substantive';
					var cause = ['-', 'om', 'orth', 'ns', 'orthographic', 'split', 'lac', ''].indexOf(r.type) < 0 ? ' cause="' + esc(r.type) + '"' : '';
					out += '<rdg' + nAttr(r.n, idx + 1) + wit(r.wits) + ' type="' + type + '"' + cause + (r.text ? '>' + esc(r.text) + '</rdg>' : '/>');
				});
				if (lac.length) out += '<witDetail type="lac"' + wit(lac) + '/>';
				apps.push(out + notes.join('') + '</app>');
				return mm;
			});
			return m;
		});
		if (!apps.length) throw new Error('No variant units found in the ITSEE file.');
		var list = order.map(function(s) {
			var d = corr[s] ? 'corrections in ' + corr[s] : desc[s];
			return '  <witness xml:id="' + ids[s] + '"' + (corr[s] ? ' corresp="#' + ids[corr[s]] + '"' : '') + '><abbr type="siglum">' + esc(s) + '</abbr>' + (d && d !== s ? ' ' + esc(d) : '') + '</witness>';
		});
		return {
			xml: '<listWit>\n' + list.join('\n') + '\n</listWit>\n<div type="collation" resp="#itsee-import">\n  ' + apps.join('\n  ') + '\n</div>',
			units: units, apps: apps.length, witnesses: order
		};
	}

	/*
		Each witness's verses as collation units, as the Standalone Collation
		Editor reads them and transcribEdit writes them: tokens indexed 2, 4,
		6 …, `original` as written and `t` without punctuation. Where a
		witness's corrections differ from it in a verse, the corrector is a
		second entry in that unit's witnesses. `base` is the aligner's result.
	*/
	function collationUnits(base, meta) {
		meta = meta || {};
		var wits = (base && base.witnesses || []), out = [];
		function toks(ws, sg) {
			return ws.map(function(w, i) {
				var t = w.replace(/[^\p{L}\p{M}\p{N}]/gu, '');
				return { index: String(2 * (i + 1)), t: t, rule_match: [t], reading: sg, original: w };
			}).filter(function(x) { return x.t; });
		}
		var sig = {};
		wits.forEach(function(w) { var l = String(w.label || w.id); sig[w.id] = /\s/.test(l) ? w.id : l; });
		wits.filter(function(w) { return !w.of; }).forEach(function(w) {
			var units = base.units[w.id] || {}, cor = wits.filter(function(c) { return c.of === w.id; });
			Object.keys(units).forEach(function(n) {
				var ctx = (meta.book ? meta.book + '.' : '') + String(n).replace(/:/g, '.');
				var entry = { id: ctx + '_' + sig[w.id], context: ctx, transcription: sig[w.id], siglum: sig[w.id], witnesses: [{ id: sig[w.id], tokens: toks(units[n], sig[w.id]) }] };
				cor.forEach(function(c) {
					var cw = base.units[c.id] && base.units[c.id][n];
					if (cw && cw.join(' ') !== units[n].join(' ')) entry.witnesses.push({ id: sig[c.id], tokens: toks(cw, sig[c.id]) });
				});
				out.push(entry);
			});
		});
		return out;
	}

	/*
		Collation units (one object, an array, or one object a line) as the
		text of witnesses, one <ab n> a verse. A unit's second witness is its
		corrections, kept as IGNTP orig and corr readings.
	*/
	function readCollationUnits(text) {
		var s = String(text || '').trim(), list;
		try { list = JSON.parse(s); }
		catch (e) { list = s.split(/\r?\n/).filter(function(l) { return l.trim(); }).map(function(l) { return JSON.parse(l); }); }
		if (!Array.isArray(list)) list = list && Array.isArray(list.units) ? list.units : [list];
		var bySig = {}, order = [];
		list.forEach(function(u) {
			if (!u || !Array.isArray(u.witnesses) || !u.witnesses.length) return;
			var first = u.witnesses[0], sg = String(u.siglum || first.id || u.transcription || '').replace(/\*$/, '');
			var n = verseOf(u.context || u.id || u._id || '');
			function line(w) { return (w.tokens || []).map(function(t) { return esc(t.original != null ? t.original : t.t); }).join(' '); }
			var a = line(first), c = u.witnesses[1] ? line(u.witnesses[1]) : null;
			if (!bySig[sg]) { bySig[sg] = []; order.push(sg); }
			bySig[sg].push('<ab n="' + esc(n) + '">' + (c != null && c !== a ? '<app><rdg type="orig">' + a + '</rdg><rdg type="corr">' + c + '</rdg></app>' : a) + '</ab>');
		});
		if (!order.length) throw new Error('No collation units (objects with witnesses and tokens) found.');
		return { witnesses: order.map(function(sg) { return { siglum: sg, text: bySig[sg].join('\n'), verses: bySig[sg].length }; }) };
	}
	function isCollationUnits(text) { return /^\s*[\[{]/.test(String(text || '')) && /"tokens"\s*:/.test(text) && /"witnesses"\s*:/.test(text); }

	/* ===== Phase 1 (hexapla-inspired): export bundle for hexapla ===== */
	// hexapla's expected directory layout: config.yaml, source.xml, source.conllu, links.tsv
	// srcXml: the normalized text with word ids (from T3ED.alignedSource)
	// transXml: the translation div (from T3ED.translations(...)[0].xml)
	function hexaplaExport(srcXml, transXml, opts) {
		if (!srcXml || !transXml) return null;
		opts = opts || {};
		var t = transXml;
		// config.yaml (titles/languages come from the caller: this part sees only the two XML strings)
		var title = opts.title || 'text';
		var lang = opts.lang || rootLang(String(srcXml).replace(/^\s+/, '')) || '';
		var tlang = opts.targetLang || rootLang(String(t).replace(/^\s+/, '')) || '';
		var config = 'source_text: "' + esc(title) + '"\nsource_language: "' + esc(lang) + '"\ntarget_text: "' + esc(opts.targetTitle || tlang || 'translation') + '"\ntarget_language: "' + esc(tlang) + '"\n';
		// source.xml: wrap the edition div in a minimal TEI document, whatever its attribute order
		var norm = String(srcXml), wrapped = false;
		norm = norm.replace(/^\s*<div\b[^>]*>/, function(m) { wrapped = true; return '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>' + esc(title) + '</title></titleStmt></fileDesc></teiHeader><text><body>'; });
		if (wrapped) norm = norm.replace(/<\/div>\s*$/, '</body></text></TEI>');
		else if (!/^<TEI\b/.test(norm.replace(/^\s+/, ''))) norm = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>' + esc(title) + '</title></titleStmt></fileDesc></teiHeader><text><body>' + norm + '</body></text></TEI>';
		// source.conllu (CoNLL-U from the text's words: @pos as UPOS where present, @msd as features)
		var conlluLines = ['# newdoc id = ' + esc(title), '# newpar'];
		sourceWords(srcXml).filter(function(w) { return w.id; }).forEach(function(w, i) {
			var upos = (w.pos || '').split(/[.|]/)[0] || 'X';
			conlluLines.push([i + 1, w.word, w.lemma || '_', upos, '_', (w.msd || '_').replace(/\t/g, ' '), '0', 'root', '_', '_'].join('\t'));
		});
		var conllu = conlluLines.join('\n') + '\n';
		// links.tsv (source_id target_id cert): cartesian within each seg, as in
		// T3ED.alignmentLinks — every target token of a seg links to every source
		// word the seg renders; cert="low" segs link as 'possible'.
		var known = {};
		sourceWords(srcXml).filter(function(w) { return w.id; }).forEach(function(w) { known[w.id] = true; });
		var links = ['source_id\ttarget_id\tcert'], re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>/g, m, k = 0;
		while ((m = re.exec(t))) {
			var ids = (attr(m[1], 'corresp') || '').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }).filter(function(x) { return known[x]; });
			if (!ids.length) continue;
			var cert = attr(m[1], 'cert') === 'low' ? 'possible' : 'sure';
			plainText(m[2]).split(' ').filter(Boolean).forEach(function() {
				var tid = 't' + (k++);
				ids.forEach(function(sid) { links.push(sid + '\t' + tid + '\t' + cert); });
			});
		}
		var linksTsv = links.join('\n') + '\n';
		return { 'config.yaml': config, 'source.xml': norm, 'source.conllu': conllu, 'links.tsv': linksTsv };
	}

	X.itseeExport = itseeExport; X.readITSEE = readITSEE; X.collationUnits = collationUnits; X.readCollationUnits = readCollationUnits; X.isCollationUnits = isCollationUnits; X.hexaplaExport = hexaplaExport;
	})(typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {}));
