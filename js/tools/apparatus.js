/*
	tools/apparatus.js - Apparatus: witness-consistency checks and an apparatus built from the collation.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var attr = late('attr'), units = late('units'), oneForm = late('oneForm'), joinInline = late('joinInline');


	/* ==== apparatus (15.2) ================================================ */

	function witIds(xml) {
		var ids = [];
		String(xml || '').replace(/<witness\b([^>]*)>/g, function(m, a) { var id = attr(a, 'xml:id'); if (id) ids.push(id); return m; });
		return ids;
	}

	/*
		The correction witnesses a <listWit> declares: a <witness> whose
		@corresp points to another declared witness is the corrections in it
		(Ac beside A, as THREAD3's alignment writes them, or 01C2 beside 01
		in an ECM-style list). Where it is not cited it reads with its first
		hand. Returns { correctionId: firstHandId }.
	*/
	function correctors(xml) {
		var ids = witIds(xml), out = {};
		String(xml || '').replace(/<witness\b([^>]*)>/g, function(m, a) {
			var id = attr(a, 'xml:id'), c = (attr(a, 'corresp') || '').split(/\s+/)[0].replace(/^#/, '');
			if (id && c && c !== id && ids.indexOf(c) >= 0) out[id] = c;
			return m;
		});
		return out;
	}

	/* ==== variant transition taxonomy (rdgai-inspired, deterministic) =======
	The transition types a reading can carry in @type, from the most
	mechanical (orthographic) to the open-ended (substantive): the first
	four are what classifyTransition decides on its own; substitution,
	harmonization and scribal-error are for an editor or a model to
	assign by hand, so the full vocabulary is named here.
*/
var TRANSITION_TYPES = ['orthographic', 'omission', 'addition', 'transposition', 'substitution', 'harmonization', 'scribal-error', 'substantive'];
function foldTransitionText(s) {
	return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
/*
	How one reading becomes another, by rule alone: the same text once
	accents, case and spacing are folded is orthographic; a reading
	emptied is an omission, one supplied from nothing an addition; the
	same words in another order a transposition; anything else is
	substantive, left for a person or a model to refine.
*/
function classifyTransition(fromText, toText) {
	var from = foldTransitionText(fromText), to = foldTransitionText(toText);
	if (from === to) return 'orthographic';
	if (!to) return 'omission';
	if (!from) return 'addition';
	var fw = from.split(' '), tw = to.split(' ');
	if (fw.length === tw.length && fw.slice().sort().join(' ') === tw.slice().sort().join(' ')) return 'transposition';
	return 'substantive';
}

/*
	Witness consistency in an apparatus. Besides the cited-but-undeclared,
		cited-twice and never-cited witnesses, two checks after TEI-CAT: a
		witness silent in a unit of a positive apparatus (cited in no reading
		and not marked lacunose, so the reader cannot tell whether it agrees),
		and two readings in one unit with the same text. A witness in
		<witDetail type="lac"> (or <rdg type="lac">) counts as accounted for,
		and a correction witness (see correctors) not cited reads with its
		first hand, so it is neither silent nor unused.
	*/
	function checkApparatus(work) {
		var declared = witIds(work), cor = correctors(work), used = {}, undeclared = {}, duplicated = [], empty = [], twoLems = [], silent = [], identical = [];
		String(work || '').replace(/<app\b([^>]*)>([\s\S]*?)<\/app>/g, function(m, a, body) {
			var n = attr(a, 'n') || attr(a, 'loc') || '?';
			var inApp = {}, texts = {}, positive = false;
			body = body.replace(/<note\b[\s\S]*?<\/note>/g, '');
			var lems = (body.match(/<lem\b/g) || []).length, rdgs = (body.match(/<rdg\b/g) || []).length;
			if (lems > 1) twoLems.push(n);
			if (!rdgs) empty.push(n);
			// readings inside <rdgGrp type="orthographic"> are orthographic-marked, like @type on the reading
			var grpOrth = [];
			body.replace(/<rdgGrp\b([^>]*)>([\s\S]*?)<\/rdgGrp>/g, function(g, ga, gb) { if (attr(ga, 'type') === 'orthographic') grpOrth.push(gb); return g; });
			body.replace(/<(lem|rdg)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)|<witDetail\b([^>]*?)\/?>/g, function(mm, t, a2, inner, wd) {
				var lac = wd !== undefined;
				if (lac && attr(wd, 'type') !== 'lac') return mm;
				var at = lac ? wd : a2, type = lac ? 'lac' : attr(a2, 'type') || '';
				if (t === 'lem' && /\bwit="/.test(a2)) positive = true;
				(attr(at, 'wit') || '').split(/\s+/).filter(Boolean).forEach(function(w) {
					var id = w.replace(/^#/, '');
					used[id] = 1;
					if (declared.indexOf(id) < 0) undeclared[id] = 1;
					if (inApp[id]) duplicated.push({ n: n, wit: id });
					inApp[id] = 1;
				});
				if (!lac && type !== 'lac' && type !== 'subreading') {
					var text = (inner || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFC');
					// two readings of one text are a collision only when neither is marked as intentionally
					// distinct: type="split" (split attestation) or orthographic, on the reading or its rdgGrp
					var marked = type === 'split' || type === 'orthographic' || attr(a2, 'cause') === 'split' || grpOrth.some(function(gb) { return gb.indexOf(mm) >= 0; });
					if (text in texts) {
						if (!texts[text] && !marked) identical.push({ n: n, text: text });
						texts[text] = texts[text] || marked;
					} else texts[text] = marked;
				}
				return mm;
			});
			if (positive) declared.forEach(function(id) { if (!inApp[id] && !cor[id]) silent.push({ n: n, wit: id }); });
			return m;
		});
		return { declared: declared, undeclared: Object.keys(undeclared), duplicated: duplicated, empty: empty, twoLems: twoLems,
			silent: silent, identical: identical, unused: declared.filter(function(id) { return !used[id] && !cor[id]; }) };
	}

	/*
		An apparatus drafted from the approved collation: the same units and
		witnesses, with each unit's orthographic readings gathered into a
		<rdgGrp type="orthographic"> so the substantive variation stands out.
	*/
	function apparatusFromCollation(coll) {
		var listWit = (String(coll).match(/<listWit\b[\s\S]*?<\/listWit>/) || [''])[0];
		var apps = [];
		String(coll).replace(/<app\b[^>]*>[\s\S]*?<\/app>/g, function(app) {
			var orth = [];
			var rest = app.replace(/<rdg\b[^>]*\btype="orthographic"[^>]*?(?:\/>|>[\s\S]*?<\/rdg>)/g, function(r) { orth.push(r); return ''; });
			if (orth.length > 1) rest = rest.replace(/<\/app>$/, '<rdgGrp type="orthographic">' + orth.join('') + '</rdgGrp></app>');
			else if (orth.length) rest = rest.replace(/<\/app>$/, orth[0] + '</app>');
			apps.push('  ' + rest.trim());
			return app;
		});
		var c = checkApparatus(coll);
		var work = '<div type="apparatus">\n' + listWit + '\n' + (apps.length ? apps.join('\n') : '  <p>No variation recorded in the collation.</p>') + '\n</div>';
		var notes = 'Built by THREAD3 from the approved collation, without a model: ' + apps.length + ' unit(s), '
			+ c.declared.length + ' witness(es) declared. Orthographic readings are grouped in <rdgGrp type="orthographic">. '
			+ 'Check each lemma and the order of readings before approving.';
		return '=== WORK ===\n' + work + '\n\n=== NOTES ===\n' + notes + '\n\n=== STATUS ===\n' + (apps.length ? 'done' : 'need_materials') + '\n';
	}

	/*
		PTA / EpiDoc TEI P5 collation export (inspired by PatristicTextArchive/pta-collatio-plus):
		wraps the collation's <listWit> and <app> units in a standalone PTA/EpiDoc TEI document
		with parallel-segmentation <variantEncoding>.
	*/
	function ptaCollationExport(xml, meta) {
		meta = meta || {};
		var escXml = function(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
		var listWit = (String(xml || '').match(/<listWit\b[\s\S]*?<\/listWit>/) || ['<listWit/>'])[0];
		var apps = [];
		String(xml || '').replace(/<app\b[^>]*>[\s\S]*?<\/app>/g, function(a) { apps.push('        ' + a.trim()); return a; });
		if (!apps.length) return '';
		var title = escXml(meta.title || meta.witness || 'Collation');
		var lang = escXml(meta.lang || 'grc');
		return '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<?xml-model href="https://epidoc.stoa.org/schema/latest/tei-epidoc.rng" schematypens="http://relaxng.org/ns/structure/1.0"?>\n'
			+ '<TEI xmlns="http://www.tei-c.org/ns/1.0">\n'
			+ '  <teiHeader>\n'
			+ '    <fileDesc>\n'
			+ '      <titleStmt><title>' + title + '</title></titleStmt>\n'
			+ '      <publicationStmt><p>Exported from THREAD3 (PTA/EpiDoc collation profile), ' + new Date().toISOString().slice(0, 10) + '.</p></publicationStmt>\n'
			+ '      <sourceDesc>\n        ' + listWit + '\n      </sourceDesc>\n'
			+ '    </fileDesc>\n'
			+ '    <encodingDesc>\n'
			+ '      <variantEncoding method="parallel-segmentation" location="internal"/>\n'
			+ '    </encodingDesc>\n'
			+ '  </teiHeader>\n'
			+ '  <text xml:lang="' + lang + '">\n'
			+ '    <body>\n'
			+ '      <div type="edition" xml:space="preserve">\n'
			+ apps.join('\n') + '\n'
			+ '      </div>\n'
			+ '    </body>\n'
			+ '  </text>\n'
			+ '</TEI>\n';
	}

	/*
		Witness text reconstruction (Varians / TEI-CAT style):
		reconstructs the continuous reading text of witness #witId from a collation
		or apparatus XML, choosing the reading whose @wit includes #witId (or falling
		back to <lem> when the witness is not explicitly cited in an <app>). Where
		the witness is lacunose (<witDetail type="lac">) it gives "[lac.]".
		A correction witness not cited in a unit reads with its first hand.
	*/
	function reconstructWitness(xml, witId) {
		var id = String(witId || '').replace(/^#/, '');
		if (!id) return '';
		var parent = correctors(xml)[id] || null;
		var out = joinInline(oneForm(String(xml || '').replace(/<listWit\b[\s\S]*?<\/listWit>/g, ''), false, true));
		out = out.replace(/<app\b[^>]*>([\s\S]*?)<\/app>/g, function(_, body) {
			var found = null, first = null, lem = '';
			body.replace(/<note\b[\s\S]*?<\/note>/g, '').replace(/<(lem|rdg)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)|<witDetail\b([^>]*?)\/?>/g, function(m, tag, a, inner, wd) {
				var lac = wd !== undefined ? attr(wd, 'type') === 'lac' : attr(a, 'type') === 'lac';
				if (wd !== undefined && !lac) return m;
				var text = lac ? '[lac.]' : (inner || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
				if (tag === 'lem' && !lem) lem = text;
				var ws = (attr(wd !== undefined ? wd : a, 'wit') || '').split(/\s+/).map(function(w) { return w.replace(/^#/, ''); });
				if (ws.indexOf(id) >= 0 && found === null) found = text;
				if (parent && ws.indexOf(parent) >= 0 && first === null) first = text;
				return m;
			});
			return found !== null ? found : first !== null ? first : lem;
		});
		return out.replace(/<note\b[\s\S]*?<\/note>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
	}

	/* ==== collation exports and statistics ================================= */

	function xmlEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function unEsc(s) {
		return String(s || '').replace(/&#x([0-9a-f]+);/gi, function(m, h) { return String.fromCodePoint(parseInt(h, 16)); })
			.replace(/&#([0-9]+);/g, function(m, d) { return String.fromCodePoint(+d); })
			.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
	}
	/*
		A reading's words, as a collation tool tokenizes them: a <choice>
		gives its expansion, regularization or correction (not both halves);
		a critical sign (<metamark>) is not text; a tag inside a word
		(<supplied>, <hi>, <ex>) does not split it, and a line break splits
		words unless marked break="no".
	*/
	function readingWords(inner) {
		var s = String(inner || '').replace(/<metamark\b[^>]*?(?:\/>|>[\s\S]*?<\/metamark>)/g, ' ');
		s = s.replace(/<choice\b[^>]*>([\s\S]*?)<\/choice>/g, function(m, b) {
			var pick = b.match(/<(expan|reg|corr)\b[^>]*>([\s\S]*?)<\/\1>/) || b.match(/<(abbr|orig|sic)\b[^>]*>([\s\S]*?)<\/\1>/);
			return pick ? pick[2] : b;
		});
		s = s.replace(/<(?:lb|cb|pb)\b([^>]*?)\/?>/g, function(m, a) { return /break="no"/.test(a) ? '' : ' '; });
		s = s.replace(/<(?:gap|space)\b[^>]*?\/>/g, ' ');
		return unEsc(s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
	}

	/*
		The apparatus as data: the declared witnesses (each with a siglum that
		is one token and unique, for tools that cite by siglum) and each <app>
		with its readings and its lacunose witnesses (<witDetail type="lac">,
		or <rdg type="lac">). In a positive apparatus (a <lem> with @wit) a
		witness cited nowhere in a unit is silent; in a negative one (a <lem>
		without @wit) it is taken to read the lemma, as an apparatus implies.
		A correction witness has `of`, its first hand's id.
	*/
	function parseApps(xml) {
		xml = String(xml || '');
		var wits = [], byId = {}, cor = correctors(xml);
		xml.replace(/<witness\b([^>]*?)(?:\/>|>([\s\S]*?)<\/witness>)/g, function(m, a, body) {
			var id = attr(a, 'xml:id') || attr(a, 'n');
			if (!id || byId[id]) return m;
			var ab = /<abbr\b[^>]*>([\s\S]*?)<\/abbr>/.exec(body || '');
			var label = ab ? unEsc(ab[1].replace(/<[^>]+>/g, '')).trim() : (attr(a, 'n') || id);
			byId[id] = { id: id, label: label };
			if (cor[id]) byId[id].of = cor[id];
			wits.push(byId[id]);
			return m;
		});
		var apps = [];
		xml.replace(/<app\b([^>]*)>([\s\S]*?)<\/app>/g, function(m, a, body) {
			var app = { n: attr(a, 'n') || attr(a, 'loc') || attr(a, 'from') || '', readings: [], lac: [], positive: false };
			var arcs = [], lsConn = '';
			body.replace(/<note\b([^>]*)>([\s\S]*?)<\/note>/g, function(nm, na, nb) {
				if (attr(na, 'type') === 'local-stemma') {
					var txt = unEsc(nb.replace(/<[^>]+>/g, ' ')).trim();
					txt.split(/\s*;\s*/).forEach(function(part) {
						var am = /^([^\s;\[]+)\s*(?:→|->)\s*([^\s;\[]+)(?:\s*\[([^\]]+)\])?$/.exec(part.trim());
						if (am) arcs.push(am[3] && am[3].trim() ? { from: am[1], to: am[2], type: am[3].trim() } : { from: am[1], to: am[2] });
						var cm = /^connectivity\s+(\S+)$/i.exec(part.trim());
						if (cm) lsConn = cm[1];
					});
				} else {
					nb.replace(/<arc\b([^>]*?)\/?>/g, function(x, ar) {
						var fr = attr(ar, 'from'), to = attr(ar, 'to');
						if (fr && to) {
							var arc = { from: fr, to: to };
							if (attr(ar, 'type')) arc.type = attr(ar, 'type');
							if (attr(ar, 'cert')) arc.cert = attr(ar, 'cert');
							arcs.push(arc);
						}
						return x;
					});
					var cm2 = /<f\b[^>]*\bname="connectivity"[^>]*>[\s\S]*?<numeric\b[^>]*\bvalue="([^"]*)"/.exec(nb);
					if (cm2) lsConn = cm2[1];
				}
				return nm;
			});
			if (arcs.length || lsConn) app.localStemma = { arcs: arcs, connectivity: lsConn };
			body = body.replace(/<note\b[\s\S]*?<\/note>/g, '');
			// readings inside <rdgGrp type="orthographic"> are orthographic whatever their own @type
			var grpOrth = [];
			body.replace(/<rdgGrp\b([^>]*)>([\s\S]*?)<\/rdgGrp>/g, function(g, ga, gb) { if (attr(ga, 'type') === 'orthographic') grpOrth.push(gb); return g; });
			body.replace(/<(lem|rdg)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)|<witDetail\b([^>]*?)\/?>/g, function(mm, tag, a2, inner, wd) {
				if (wd !== undefined) {
					if (attr(wd, 'type') === 'lac') app.lac = app.lac.concat((attr(wd, 'wit') || '').split(/\s+/).filter(Boolean).map(function(w) { return w.replace(/^#/, ''); }));
					return mm;
				}
				var hasWit = /\bwit="/.test(a2);
				var ws = (attr(a2, 'wit') || '').split(/\s+/).filter(Boolean).map(function(w) { return w.replace(/^#/, ''); });
				var type = attr(a2, 'type') || '';
				var cause = attr(a2, 'cause') || '';
				if (type === 'lac') { app.lac = app.lac.concat(ws); return mm; }
				if (tag === 'lem' && hasWit) app.positive = true;
				var orth = type === 'orthographic' || grpOrth.some(function(gb) { return gb.indexOf(mm) >= 0; });
				var split = type === 'split' || cause === 'split';
				var text = readingWords(inner);
				app.readings.push({ lem: tag === 'lem', n: attr(a2, 'n') || '', text: text, wits: ws, type: orth ? 'orthographic' : split ? 'split' : type, split: split, cert: attr(a2, 'cert') || '', implied: tag === 'lem' && !hasWit });
				return mm;
			});
			if (!app.readings.some(function(r) { return r.lem; }) && app.readings.length) app.readings[0].lem = true;
			// the lemma first, so it is reading a; two non-split readings with the same text are one reading
			app.readings.sort(function(x, y) { return (y.lem ? 1 : 0) - (x.lem ? 1 : 0); });
			var firstOf = {};
			app.readings.forEach(function(r, i) {
				var t = r.text.normalize('NFC');
				if (r.split) r.same = i;
				else r.same = t in firstOf ? firstOf[t] : (firstOf[t] = i);
			});
			// witnesses cited but not declared still take part
			app.readings.forEach(function(r) { r.wits.forEach(function(w) { if (!byId[w]) { byId[w] = { id: w, label: w }; wits.push(byId[w]); } }); });
			apps.push(app);
			return m;
		});
		// sigla: the <abbr> when it is one unique token, else the xml:id
		var seen = {};
		wits.forEach(function(w) { var t = w.label.replace(/\s+/g, ''); w.useLabel = t && t === w.label && !/[#"<>&]/.test(t); });
		wits.forEach(function(w) { if (w.useLabel) seen[w.label] = (seen[w.label] || 0) + 1; });
		wits.forEach(function(w) { w.siglum = w.useLabel && seen[w.label] === 1 ? w.label : w.id; delete w.useLabel; });
		// unique unit ids: a reference with several units becomes n/1, n/2 …
		var count = {}, k = {};
		apps.forEach(function(a) { count[a.n] = (count[a.n] || 0) + 1; });
		apps.forEach(function(a) { k[a.n] = (k[a.n] || 0) + 1; a.label = count[a.n] > 1 ? a.n + '/' + k[a.n] : a.n; a.part = k[a.n]; a.parts = count[a.n]; });
		return { wits: wits, apps: apps };
	}

	/*
		Which reading (index) each witness has in one unit, readings of the
		same text counted as one: -1 lacunose or silent. A correction witness
		not cited reads with its first hand.
	*/
	function readingOf(app, wits) {
		var out = {}, lac = {}, byId = {};
		app.lac.forEach(function(w) { lac[w] = 1; });
		app.readings.forEach(function(r, i) { r.wits.forEach(function(w) { if (!(w in out)) out[w] = r.same; }); });
		var implied = -1;
		app.readings.forEach(function(r) { if (r.implied) implied = r.same; });
		wits.forEach(function(w) { byId[w.id] = w; });
		function of(w, depth) {
			if (w.id in out) return out[w.id];
			if (lac[w.id]) return (out[w.id] = -1);
			if (w.of && byId[w.of] && depth < 8) return (out[w.id] = of(byId[w.of], depth + 1));
			return (out[w.id] = implied >= 0 && !app.positive ? implied : -1);
		}
		wits.forEach(function(w) { of(w, 0); });
		return out;
	}

	function letter(i) { return i < 26 ? String.fromCharCode(97 + i) : letter(Math.floor(i / 26) - 1) + String.fromCharCode(97 + i % 26); }

	/*
		The collation for open-cbgm (Joey McCollum, after the INTF/IGNTP
		files): <witness n="siglum"/>, readings n="a", "b" … cited by bare
		sigla, the lemma as reading a, orthographic or split readings typed
		(`type="orthographic"` / `type="split"`), a lacunose witness simply not
		cited, and a local stemma (preserved when present, else a starting star
		graph a → every other reading) with the connectivity in <fs>. Arcs carry
		their transition type (preserved where the source had one, else
		classified by classifyTransition) and @cert where given. The lemma
		also stands as witness A, the initial text, unless a witness already has
		that siglum. Correction witnesses are left out unless meta.correctors is
		true: the genealogical analysis compares first hands, as the ECM's does.
	*/
	function openCbgmExport(xml, meta) {
		meta = meta || {};
		var d = parseApps(xml);
		if (!d.apps.length) return '';
		var all = d.wits;
		var dropped = meta.correctors ? [] : all.filter(function(w) { return w.of; });
		d = { apps: d.apps, wits: all.filter(function(w) { return dropped.indexOf(w) < 0; }) };
		var sig = {};
		all.forEach(function(w) { sig[w.id] = w.siglum; });
		var withA = meta.initialText !== false && !d.wits.some(function(w) { return w.siglum === 'A'; });
		var conn = meta.connectivity || 10;
		var safe = function(s) { return String(s).replace(/\s+/g, '_').replace(/[^\w.:\-\/]/g, ''); };
		var groups = [], byN = {};
		d.apps.forEach(function(a) { if (!byN[a.n]) { byN[a.n] = []; groups.push(a.n); } byN[a.n].push(a); });
		var body = groups.map(function(n) {
			return '\t\t\t<ab n="' + xmlEsc(safe(n) || 'unit') + '">\n' + byN[n].map(function(a) {
				var r = readingOf(a, all), cited = {};
				var rdgs = a.readings.map(function(rd, i) {
					if (rd.same !== i) return { wits: [] };
					var ws = d.wits.filter(function(w) { return r[w.id] === i; }).map(function(w) { return sig[w.id]; });
					if (rd.lem && withA) ws.unshift('A');
					return { n: rd.n || '', text: rd.text, wits: ws, orth: rd.type === 'orthographic', split: !!rd.split, cert: rd.cert || '' };
				}).filter(function(x) { return x.wits.length; });
				var usedN = {};
				rdgs.forEach(function(x, i) {
					if (x.n && !usedN[x.n]) usedN[x.n] = 1;
					else { x.n = letter(i); usedN[x.n] = 1; }
				});
				if (!rdgs.length) return '';
				rdgs.forEach(function(x) { x.wits.forEach(function(w) { cited[w] = 1; }); });
				var id = safe(a.n) + (a.parts > 1 ? 'U' + a.part : '');
				var unitConn = (a.localStemma && a.localStemma.connectivity) || conn;
				var unitArcs = (a.localStemma && a.localStemma.arcs && a.localStemma.arcs.length)
					? a.localStemma.arcs.filter(function(ar) { return usedN[ar.from] && usedN[ar.to]; })
					: [];
				var textByN = {};
				rdgs.forEach(function(x) { textByN[x.n] = x.text; });
				var arcLine = function(ar) {
					var t = ar.type || classifyTransition(textByN[ar.from], textByN[ar.to]);
					return '						<arc from="' + xmlEsc(ar.from) + '" to="' + xmlEsc(ar.to) + '" type="' + xmlEsc(t) + '"' + (ar.cert ? ' cert="' + xmlEsc(ar.cert) + '"' : '') + '/>';
				};
				var arcLines = unitArcs.length
					? unitArcs.map(arcLine).join('\n') + '\n'
					: rdgs.slice(1).map(function(x) { return arcLine({ from: rdgs[0].n, to: x.n }); }).join('\n') + (rdgs.length > 1 ? '\n' : '');
				return '\t\t\t\t<app n="' + xmlEsc(id || 'U' + a.part) + '">\n'
					+ rdgs.map(function(x) {
						var rtype = x.orth ? ' type="orthographic"' : x.split ? ' type="split"' : '';
						return '					<rdg n="' + xmlEsc(x.n) + '"' + rtype + (x.cert ? ' cert="' + xmlEsc(x.cert) + '"' : '') + ' wit="' + xmlEsc(x.wits.join(' ')) + '"' + (x.text ? '>' + xmlEsc(x.text) + '</rdg>' : '/>');
					}).join('\n') + '\n'
					+ '\t\t\t\t\t<note>\n\t\t\t\t\t\t<label>' + xmlEsc(a.label) + '</label>\n'
					+ '\t\t\t\t\t\t<fs><f name="connectivity"><numeric value="' + xmlEsc(unitConn) + '"/></f></fs>\n'
					+ '\t\t\t\t\t\t<graph type="directed">\n'
					+ rdgs.map(function(x) { return '\t\t\t\t\t\t\t<node n="' + xmlEsc(x.n) + '"/>'; }).join('\n') + '\n'
					+ arcLines
					+ '\t\t\t\t\t\t</graph>\n\t\t\t\t\t</note>\n\t\t\t\t</app>';
			}).filter(Boolean).join('\n') + '\n\t\t\t</ab>';
		}).join('\n');
		var listWit = (withA ? ['A'] : []).concat(d.wits.map(function(w) { return w.siglum; }))
			.map(function(s) { return '\t\t\t\t\t<witness n="' + xmlEsc(s) + '"/>'; }).join('\n');
		return '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<TEI xmlns="http://www.tei-c.org/ns/1.0">\n'
			+ '\t<teiHeader>\n\t\t<fileDesc>\n'
			+ '\t\t\t<titleStmt><title>' + xmlEsc(meta.title || 'Collation') + '</title></titleStmt>\n'
			+ '\t\t\t<publicationStmt><p>Exported from THREAD3 for open-cbgm, ' + new Date().toISOString().slice(0, 10) + '. Reading a is the lemma'
			+ (withA ? ', also given as witness A (the initial text)' : '') + '; each local stemma is only a starting point (a to every other reading), and the connectivity is ' + xmlEsc(conn) + '. A witness not cited in a unit is lacunose there.'
			+ (dropped.length ? ' The corrections ' + xmlEsc(dropped.map(function(w) { return w.siglum; }).join(', ')) + ' are left out: the witnesses are their first hands.' : '') + '</p></publicationStmt>\n'
			+ '\t\t\t<sourceDesc>\n\t\t\t\t<listWit>\n' + listWit + '\n\t\t\t\t</listWit>\n\t\t\t</sourceDesc>\n'
			+ '\t\t</fileDesc>\n\t</teiHeader>\n'
			+ '\t<text xml:lang="' + xmlEsc(meta.lang || 'grc') + '">\n\t\t<body>\n' + body + '\n\t\t</body>\n\t</text>\n</TEI>\n';
	}

	/*
		The collation as TEI for teiphy (Joey McCollum's TEI → NEXUS/STEMMA
		converter for phylogenetic analysis): witnesses declared by xml:id in
		a <listWit>, each reading grouped by witness and typed with its
		variant transition (a reading's own @type where it is one of
		TRANSITION_TYPES or orthographic/split, else classified from the
		lemma), lacunose witnesses recorded in <witDetail type="lac"/>, and
		each unit's local stemma as a <graph> of typed <arc>s (preserved
		where present, else a star from the lemma). Correction witnesses
		are left out unless meta.correctors is true, as in openCbgmExport.
	*/
	function teiphyExport(xml, meta) {
		meta = meta || {};
		var d = parseApps(xml);
		if (!d.apps.length) return '';
		var dropped = meta.correctors ? [] : d.wits.filter(function(w) { return w.of; });
		var kept = d.wits.filter(function(w) { return dropped.indexOf(w) < 0; });
		var keptIds = {};
		kept.forEach(function(w) { keptIds[w.id] = 1; });
		var listWit = kept.map(function(w) {
			return '\t\t\t\t<witness xml:id="' + xmlEsc(w.id) + '"><abbr>' + xmlEsc(w.siglum) + '</abbr></witness>';
		}).join('\n');
		var body = d.apps.map(function(a) {
			var r = readingOf(a, d.wits);
			var rdgs = a.readings.map(function(rd, i) {
				if (rd.same !== i) return null;
				var ws = kept.filter(function(w) { return r[w.id] === i; }).map(function(w) { return '#' + w.id; });
				return { rd: rd, wits: ws };
			}).filter(Boolean);
			if (!rdgs.length) return '';
			var lemText = rdgs[0].rd.text;
			var rdgType = function(x) {
				var t = x.rd.type || '';
				if (t === 'orthographic' || t === 'split' || TRANSITION_TYPES.indexOf(t) >= 0) return t;
				return classifyTransition(lemText, x.rd.text);
			};
			var lines = rdgs.map(function(x, i) {
				var wit = x.wits.length ? ' wit="' + xmlEsc(x.wits.join(' ')) + '"' : '';
				var cert = x.rd.cert ? ' cert="' + xmlEsc(x.rd.cert) + '"' : '';
				if (i === 0) return '\t\t\t<lem' + wit + cert + (x.rd.text ? '>' + xmlEsc(x.rd.text) + '</lem>' : '/>');
				return '\t\t\t<rdg type="' + xmlEsc(rdgType(x)) + '"' + wit + cert + (x.rd.text ? '>' + xmlEsc(x.rd.text) + '</rdg>' : '/>');
			});
			var lac = (a.lac || []).filter(function(id) { return keptIds[id]; }).map(function(id) { return '#' + id; });
			// a witness cited nowhere in a positive unit is silent, not lacunose: only explicit lacunae are recorded
			if (lac.length) lines.push('\t\t\t<witDetail type="lac" wit="' + xmlEsc(lac.join(' ')) + '"/>');
			if (rdgs.length > 1) {
				var usedN = {}, textByN = {};
				rdgs.forEach(function(x, i) {
					var n = x.rd.n && !usedN[x.rd.n] ? x.rd.n : letter(i);
					usedN[n] = 1;
					textByN[n] = x.rd.text;
					x.n = n;
				});
				var arcs = (a.localStemma && a.localStemma.arcs && a.localStemma.arcs.length)
					? a.localStemma.arcs.filter(function(ar) { return usedN[ar.from] && usedN[ar.to]; })
					: rdgs.slice(1).map(function(x) { return { from: rdgs[0].n, to: x.n }; });
				var graph = '\t\t\t<note type="local-stemma"><graph type="directed">\n'
					+ rdgs.map(function(x) { return '\t\t\t\t<node n="' + xmlEsc(x.n) + '"/>'; }).join('\n') + '\n'
					+ arcs.map(function(ar) {
						var t = ar.type || classifyTransition(textByN[ar.from], textByN[ar.to]);
						return '\t\t\t\t<arc from="' + xmlEsc(ar.from) + '" to="' + xmlEsc(ar.to) + '" type="' + xmlEsc(t) + '"' + (ar.cert ? ' cert="' + xmlEsc(ar.cert) + '"' : '') + '/>';
					}).join('\n') + '\n\t\t\t</graph></note>';
				lines.push(graph);
			}
			return '\t\t<app n="' + xmlEsc(a.label || a.n) + '">\n' + lines.join('\n') + '\n\t\t</app>';
		}).filter(Boolean).join('\n');
		if (!body) return '';
		return '<?xml version="1.0" encoding="UTF-8"?>\n'
			+ '<TEI xmlns="http://www.tei-c.org/ns/1.0">\n'
			+ '\t<teiHeader>\n\t\t<fileDesc>\n'
			+ '\t\t\t<titleStmt><title>' + xmlEsc(meta.title || 'Collation') + '</title></titleStmt>\n'
			+ '\t\t\t<publicationStmt><p>Exported from THREAD3 for teiphy, ' + new Date().toISOString().slice(0, 10) + '. Each reading is typed with its variant transition; a witness not cited in a unit is silent there, and lacunose witnesses are recorded in <witDetail type="lac"/>.</p></publicationStmt>\n'
			+ '\t\t\t<sourceDesc>\n\t\t\t\t<listWit>\n' + listWit + '\n\t\t\t\t</listWit>\n\t\t\t</sourceDesc>\n'
			+ '\t\t</fileDesc>\n\t</teiHeader>\n'
			+ '\t<text xml:lang="' + xmlEsc(meta.lang || 'grc') + '">\n\t\t<body>\n\t\t<div type="collation">\n'
			+ body + '\n\t\t</div>\n\t\t</body>\n\t</text>\n</TEI>\n';
	}

	/*
		One unit's local stemma (or every unit's, clustered) as Graphviz
		.dot: readings are nodes labelled "<letter>: <text>", a split
		reading's node is filled, and each arc is labelled with its
		transition type (preserved, else classified from the two texts).
		unitIndex is a unit's label/<app n> or its 0-based position;
		omitted, every unit is drawn.
	*/
	function localStemmaDOT(xml, unitIndex) {
		var d = parseApps(xml);
		if (!d.apps.length) return '';
		var apps = unitIndex === undefined || unitIndex === null ? d.apps
			: d.apps.filter(function(a, i) { return a.label === String(unitIndex) || a.n === String(unitIndex) || i === unitIndex; });
		if (!apps.length) return '';
		var escDot = function(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim(); };
		var lines = ['digraph "local-stemma" {', '\trankdir="LR";'];
		apps.forEach(function(a, ui) {
			var rdgs = a.readings.filter(function(rd, i) { return rd.same === i; });
			if (!rdgs.length) return;
			var usedN = {}, textByN = {}, splitByN = {};
			rdgs.forEach(function(rd, i) {
				var n = rd.n && !usedN[rd.n] ? rd.n : letter(i);
				usedN[n] = 1;
				textByN[n] = rd.text;
				splitByN[n] = !!rd.split;
				rd._dotN = n;
			});
			var arcs = (a.localStemma && a.localStemma.arcs && a.localStemma.arcs.length)
				? a.localStemma.arcs.filter(function(ar) { return usedN[ar.from] && usedN[ar.to]; })
				: rdgs.slice(1).map(function(rd) { return { from: rdgs[0]._dotN, to: rd._dotN }; });
			lines.push('\tsubgraph cluster_' + ui + ' {');
			lines.push('\t\tlabel="' + escDot(a.label || a.n) + '";');
			rdgs.forEach(function(rd) {
				var label = rd._dotN + (rd.text ? ': ' + rd.text : ' (om.)');
				lines.push('\t\t"u' + ui + '_' + escDot(rd._dotN) + '" [label="' + escDot(label) + '"' + (splitByN[rd._dotN] ? ', style="filled"' : '') + '];');
			});
			arcs.forEach(function(ar) {
				var t = ar.type || classifyTransition(textByN[ar.from], textByN[ar.to]);
				lines.push('\t\t"u' + ui + '_' + escDot(ar.from) + '" -> "u' + ui + '_' + escDot(ar.to) + '" [label="' + escDot(t) + '"];');
			});
			lines.push('\t}');
		});
		lines.push('}');
		return lines.join('\n') + '\n';
	}

	/*
		Rubrics across witnesses (teirubrics-style): every <hi rend="rubric">
		and <rubric> in each document, located by its enclosing <ab>/<div>
		@n, else the current <pb> @n, else its order among the document's
		unlocated rubrics. Rows align rubrics by that location, so the same
		chapter heading or lection rubric stands across the witnesses that
		have it. witnessDocs is [{ siglum (or id), xml }]; a bare string is
		one witness, named by its index. Returns { rows: [{ loc, witnesses:
		{ siglum: text } }], html, csv }.
	*/
	function collateRubrics(witnessDocs) {
		var docs = (witnessDocs || []).map(function(d, i) {
			if (typeof d === 'string') return { siglum: 'W' + (i + 1), xml: d };
			return { siglum: d.siglum || d.id || ('W' + (i + 1)), xml: d.xml || d.text || '' };
		}).filter(function(d) { return d.xml; });
		var escH = function(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
		var rows = [], byLoc = {};
		var rowFor = function(loc) {
			var r = byLoc[loc];
			if (!r) { r = byLoc[loc] = { loc: loc, witnesses: {} }; rows.push(r); }
			return r;
		};
		docs.forEach(function(d) {
			var unit = '', pb = '', unlocated = 0;
			String(d.xml).replace(/<(ab|div|pb)\b([^>]*)>|<(hi|rubric)\b([^>]*)>([\s\S]*?)<\/\3>/g, function(m, locTag, locAttrs, rubTag, rubAttrs, inner) {
				if (locTag === 'pb') { var pn = attr(locAttrs, 'n'); if (pn) pb = pn; return m; }
				if (locTag) { var ln = attr(locAttrs, 'n'); if (ln) unit = ln; return m; }
				if (rubTag === 'hi' && attr(rubAttrs, 'rend') !== 'rubric') return m;
				var text = String(inner || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
				if (!text) return m;
				var loc = unit || pb || ('#' + (++unlocated));
				var r = rowFor(loc);
				// a second rubric at one location in one witness keeps both, in order
				r.witnesses[d.siglum] = r.witnesses[d.siglum] ? r.witnesses[d.siglum] + ' · ' + text : text;
				return m;
			});
		});
		var sigla = docs.map(function(d) { return d.siglum; });
		var html = '<table class="rubrics"><thead><tr><th>Location</th>' + sigla.map(function(s) { return '<th>' + escH(s) + '</th>'; }).join('') + '</tr></thead><tbody>'
			+ rows.map(function(r) {
				return '<tr><td>' + escH(r.loc.charAt(0) === '#' ? '' : r.loc) + '</td>' + sigla.map(function(s) { return '<td>' + escH(r.witnesses[s] || '') + '</td>'; }).join('') + '</tr>';
			}).join('\n') + '</tbody></table>';
		var csv = [['loc'].concat(sigla).map(csvField).join(',')]
			.concat(rows.map(function(r) { return [r.loc.charAt(0) === '#' ? '' : r.loc].concat(sigla.map(function(s) { return r.witnesses[s] || ''; })).map(csvField).join(','); }))
			.join('\r\n') + '\r\n';
		return { rows: rows, html: html, csv: csv };
	}

	function csvField(s) { s = String(s == null ? '' : s); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

	/*
		The alignment as a table (Stemmaweb's tabular input, Symmachus, a
		spreadsheet): one column per witness, headed by its siglum, one row
		per variation unit. An empty cell is an omission; a lacunose or
		silent witness gets the lacuna mark (Stemmaweb's #LACUNA# by default).
	*/
	function alignmentCSV(xml, opts) {
		opts = opts || {};
		var lacMark = opts.lacuna == null ? '#LACUNA#' : opts.lacuna;
		var d = parseApps(xml);
		if (!d.apps.length) return '';
		var rows = [(opts.unitColumn === false ? [] : ['unit']).concat(d.wits.map(function(w) { return w.siglum; }))];
		d.apps.forEach(function(a) {
			var r = readingOf(a, d.wits);
			rows.push((opts.unitColumn === false ? [] : [a.label]).concat(d.wits.map(function(w) { return r[w.id] < 0 ? lacMark : a.readings[r[w.id]].text; })));
		});
		return rows.map(function(row) { return row.map(csvField).join(','); }).join('\r\n') + '\r\n';
	}

	/*
		Each witness as the tokenized JSON the ITSEE Collation Editor reads
		(the format Criticus and transcribEdit save): per witness, tokens with
		index, t (normalized), original, reading and siglum, taken from the
		reading the witness has in each unit. A lacunose unit adds no tokens.
	*/
	function witnessTokens(xml, opts) {
		opts = opts || {};
		var d = parseApps(xml), out = {};
		d.wits.forEach(function(w) { out[w.id] = { _id: (opts.context ? opts.context + '_' : '') + w.label, transcription: w.label, siglum: w.label, context: opts.context || '', witnesses: [{ id: w.label, tokens: [] }] }; });
		d.apps.forEach(function(a) {
			var r = readingOf(a, d.wits);
			d.wits.forEach(function(w) {
				var i = r[w.id]; if (i < 0) return;
				var toks = out[w.id].witnesses[0].tokens;
				String(a.readings[i].text || '').split(/\s+/).filter(Boolean).forEach(function(word) {
					var n = toks.length + 1;
					toks.push({ index: String(n * 2), t: word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), original: word, reading: w.label, siglum: w.label, unit: a.label });
				});
			});
		});
		return d.wits.map(function(w) { return out[w.id]; });
	}

	/*
		Word frequencies, a lesson from Stylo, Lexos and Voyant: how often
		each word occurs in each text, the table stylometry starts from.
		`texts` is [{ label, text }], the text plain or TEI (a <choice> gives
		its expansion, notes and headers are left out). Words are compared
		in NFC lower case without punctuation; opts.fold also drops accents
		and breathings; "[lac.]" is not a word. Returns { labels, totals,
		rows: [{ word, counts, total }] (most frequent first), csv, html }:
		the CSV is one row per word, one column of counts per text (opts.top
		rows in the HTML, default 25).
	*/
	function wordFrequency(texts, opts) {
		opts = opts || {};
		var labels = texts.map(function(t) { return String(t.label); }), freq = {}, order = [];
		var totals = texts.map(function(t, i) {
			var s = String(t.text || '').replace(/<teiHeader\b[\s\S]*?<\/teiHeader>|<listWit\b[\s\S]*?<\/listWit>|<note\b[\s\S]*?<\/note>/g, ' ').replace(/\[lac\.\]/g, ' ');
			var n = 0;
			readingWords(s).split(/\s+/).forEach(function(w) {
				w = w.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
				if (opts.fold) w = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
				if (!w) return;
				if (!freq[w]) { freq[w] = labels.map(function() { return 0; }); order.push(w); }
				freq[w][i]++; n++;
			});
			return n;
		});
		var rows = order.map(function(w, k) { return { word: w, counts: freq[w], total: freq[w].reduce(function(a, b) { return a + b; }, 0), k: k }; })
			.sort(function(a, b) { return b.total - a.total || a.k - b.k; })
			.map(function(r) { return { word: r.word, counts: r.counts, total: r.total }; });
		var q = function(v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
		var csv = ['word'].concat(labels, labels.length > 1 ? ['all'] : []).map(q).join(',') + '\n'
			+ rows.map(function(r) { return [r.word].concat(r.counts, labels.length > 1 ? [r.total] : []).map(q).join(','); }).join('\n') + '\n';
		var top = rows.slice(0, opts.top || 25);
		var html = '<table class="freq"><caption>Most frequent words (' + rows.length + ' distinct; '
			+ labels.map(function(l, i) { return xmlEsc(l) + ' ' + totals[i]; }).join(', ') + ' words)</caption><thead><tr><th>Word</th>'
			+ labels.map(function(l) { return '<th>' + xmlEsc(l) + '</th>'; }).join('') + (labels.length > 1 ? '<th>All</th>' : '') + '</tr></thead><tbody>'
			+ top.map(function(r) { return '<tr><td>' + xmlEsc(r.word) + '</td>' + r.counts.map(function(c) { return '<td>' + c + '</td>'; }).join('') + (labels.length > 1 ? '<td>' + r.total + '</td>' : '') + '</tr>'; }).join('')
			+ '</tbody></table>';
		return { labels: labels, totals: totals, rows: rows, csv: csv, html: html };
	}

	/*
		How often each pair of witnesses agrees, over the units where both
		are extant (pre-genealogical coherence in the CBGM's terms). By
		default an orthographic reading counts with the lemma it spells, and
		correction witnesses are left out (opts.correctors to include them).
	*/
	function witnessAgreement(xml, opts) {
		opts = opts || {};
		var merge = opts.mergeOrthographic !== false;
		var d = parseApps(xml), W = opts.correctors ? d.wits : d.wits.filter(function(w) { return !w.of; });
		var agree = W.map(function() { return W.map(function() { return 0; }); });
		var total = W.map(function() { return W.map(function() { return 0; }); });
		d.apps.forEach(function(a) {
			var r = readingOf(a, d.wits);
			var lemI = a.readings.findIndex(function(x) { return x.lem; });
			var key = function(w) { var i = r[w.id]; return i < 0 ? -1 : merge && a.readings[i].type === 'orthographic' ? lemI : i; };
			W.forEach(function(x, i) {
				var kx = key(x); if (kx < 0) return;
				W.forEach(function(y, j) {
					var ky = key(y); if (ky < 0) return;
					total[i][j]++; if (kx === ky) agree[i][j]++;
				});
			});
		});
		var pct = function(i, j) { return total[i][j] ? Math.round(1000 * agree[i][j] / total[i][j]) / 10 : null; };
		var matrix = W.map(function(x, i) { return W.map(function(y, j) { return { agree: agree[i][j], total: total[i][j], pct: pct(i, j) }; }); });
		var csv = [[''].concat(W.map(function(w) { return w.siglum; }))].concat(W.map(function(x, i) {
			return [x.siglum].concat(W.map(function(y, j) { var p = pct(i, j); return p == null ? '' : String(p); }));
		})).map(function(row) { return row.map(csvField).join(','); }).join('\r\n') + '\r\n';
		var h = function(s) { return xmlEsc(s); };
		var html = '<table class="agreement"><caption>Agreement in ' + d.apps.length + ' variation unit(s), where both witnesses are extant'
			+ (merge ? ' (orthographic readings counted with the lemma)' : '') + '</caption><tr><th></th>'
			+ W.map(function(w) { return '<th scope="col" title="' + h(w.id) + '">' + h(w.siglum) + '</th>'; }).join('') + '</tr>'
			+ W.map(function(x, i) {
				return '<tr><th scope="row" title="' + h(x.id) + '">' + h(x.siglum) + '</th>' + W.map(function(y, j) {
					var p = pct(i, j);
					if (i === j || p == null) return '<td class="self">' + (i === j ? '·' : '–') + '</td>';
					return '<td style="background:rgba(37,99,235,' + (0.08 + 0.72 * p / 100).toFixed(2) + ')" title="' + h(x.siglum + ' and ' + y.siglum + ': ' + agree[i][j] + ' of ' + total[i][j]) + '">' + p + '%</td>';
				}).join('') + '</tr>';
			}).join('') + '</table>';
		return { witnesses: W.map(function(w) { return { id: w.id, siglum: w.siglum }; }), units: d.apps.length, matrix: matrix, csv: csv, html: html };
	}

	/*
		A heat map of variation (after Juxta): the text with each unit's lemma
		shaded by the share of extant witnesses that read otherwise, and the
		readings in its tooltip. Text outside the units is kept as it stands.
		The share counts first hands; a correction is named in the tooltip
		only where it differs from its first hand.
	*/
	function variationHeatmap(xml) {
		var d = parseApps(xml);
		if (!d.apps.length) return '';
		var k = 0, h = function(s) { return xmlEsc(s); };
		var sig = {}; d.wits.forEach(function(w) { sig[w.id] = w.siglum; });
		var body = String(xml || '').replace(/<listWit\b[\s\S]*?<\/listWit>/g, '').replace(/<teiHeader\b[\s\S]*?<\/teiHeader>/g, '').replace(/<note\b[\s\S]*?<\/note>/g, ' ');
		var lastN = null;
		var out = body.replace(/<app\b[^>]*>[\s\S]*?<\/app>|<ab\b([^>]*)>|<[^>]+>/g, function(m, abA) {
			if (/^<app\b/.test(m)) {
				var a = d.apps[k++], r = readingOf(a, d.wits);
				var lemI = a.readings.findIndex(function(x) { return x.lem; });
				var extant = d.wits.filter(function(w) { return r[w.id] >= 0 && !w.of; });
				var differ = extant.filter(function(w) { return r[w.id] !== lemI && a.readings[r[w.id]].type !== 'orthographic'; });
				var share = extant.length ? differ.length / extant.length : 0;
				var tip = a.label + ': ' + differ.length + ' of ' + extant.length + ' witness(es) read otherwise. '
					+ a.readings.map(function(x, i) {
						if (x.same !== i) return '';
						var ws = d.wits.filter(function(w) { return r[w.id] === i && (!w.of || r[w.id] !== r[w.of]); }).map(function(w) { return sig[w.id]; });
						return (x.text || 'om.') + ' ' + ws.join(' ');
					}).filter(Boolean).join(' | ') + (a.lac.length ? ' | lac. ' + a.lac.map(function(w) { return sig[w] || w; }).join(' ') : '');
				var label = a.n !== lastN ? '<b class="heatref">' + h(a.n) + '</b> ' : '';
				lastN = a.n;
				var lem = a.readings[lemI] ? a.readings[lemI].text : '';
				return ' ' + label + '<mark class="heat" style="background:rgba(220,38,38,' + (0.1 + 0.65 * share).toFixed(2) + ')" title="' + h(tip) + '">' + (lem ? h(lem) : '‸') + '</mark> ';
			}
			if (abA !== undefined) { var n = attr(abA, 'n'); lastN = n || lastN; return '\n' + (n ? '<b class="heatref">' + h(n) + '</b> ' : ''); }
			return /^<\/(ab|p|div|l|lg)>/.test(m) ? '\n' : ' ';
		});
		var paras = out.split(/\n+/).map(function(s) { return s.replace(/[ \t]+/g, ' ').trim(); }).filter(Boolean);
		return '<div class="heatmap"><p class="hint">Each unit is shaded by the share of extant witnesses that read otherwise (orthographic readings not counted). Hover for the readings.</p>'
			+ paras.map(function(p) { return '<p>' + p + '</p>'; }).join('') + '</div>';
	}

	/* ==== assemble: Schematron-style rules (10.2) ========================= */

	X.witIds = witIds; X.checkApparatus = checkApparatus; X.apparatusFromCollation = apparatusFromCollation; X.ptaCollationExport = ptaCollationExport; X.reconstructWitness = reconstructWitness;
	X.correctors = correctors; X.parseApps = parseApps; X.openCbgmExport = openCbgmExport; X.alignmentCSV = alignmentCSV; X.witnessTokens = witnessTokens; X.wordFrequency = wordFrequency; X.witnessAgreement = witnessAgreement; X.variationHeatmap = variationHeatmap;
	X.readingOf = readingOf; X.letter = letter;
	X.TRANSITION_TYPES = TRANSITION_TYPES; X.classifyTransition = classifyTransition; X.teiphyExport = teiphyExport; X.localStemmaDOT = localStemmaDOT; X.collateRubrics = collateRubrics;

	var checks = late('checks');
	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.apparatus = function(project, work, add, T, blocks) {
		var ap = checkApparatus(work);
		if (ap.undeclared.length) add('warn', 'undeclared_witness', 'Witnesses cited but not declared in <listWit>: ' + ap.undeclared.join(', ') + '.');
		if (ap.duplicated.length) add('warn', 'witness_twice', 'A witness given two readings in one unit: ' + ap.duplicated.slice(0, 8).map(function(d) { return d.n + ' ' + d.wit; }).join('; ') + '.',
			ap.duplicated.map(function(d) { return { label: d.n, find: 'n="' + d.n + '"' }; }));
		if (ap.twoLems.length) add('warn', 'two_lemmas', 'Units with more than one <lem>: ' + ap.twoLems.join(', ') + '.',
			ap.twoLems.map(function(n) { return { label: n, find: 'n="' + n + '"' }; }));
		// a witness is named by its label and source, not only by an xml:id like "this"
		var witLabel = function(id) { var m = new RegExp('<witness\\b[^>]*xml:id="' + id + '"[^>]*>([\\s\\S]*?)</witness>').exec(work); var t = m ? m[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : ''; return '“' + id + '”' + (t ? ' (' + t.slice(0, 80) + ')' : ''); };
		var noApps = !/<app\b/.test(work), declared = (work.match(/<witness\b/g) || []).length;
		if (ap.unused.length && noApps && declared < 2)
			// one witness and no variation: there is no reading to cite it in, so this is not a decision
			add('ok', 'unused_witness', 'One witness declared, ' + ap.unused.map(witLabel).join(', ') + ', and no variation to cite it in. It is published declared but uncited, as a sole-witness edition should be.');
		else if (ap.unused.length) add('warn', 'unused_witness', 'Declared witnesses never cited: ' + ap.unused.map(witLabel).join(', ') + ' (a <witness> in <listWit> that no wit="#…" points to).'
			+ ' Cite each in a reading with witness evidence, or remove it from <listWit> (the list comes from Collate: reopen Collate to change it). Ticking this records the unused witness as deferred; the apparatus is published with it declared but uncited.');
		if (ap.silent.length) {
			var su = {}; ap.silent.forEach(function(x) { (su[x.n] = su[x.n] || []).push(x.wit); });
			var sk = Object.keys(su);
			add('warn', 'silent_witness', ap.silent.length + ' time(s) a declared witness is silent in a unit whose lemma cites its witnesses, so a reader cannot tell whether it agrees or is missing: '
				+ sk.slice(0, 8).map(function(n) { return n + ' ' + su[n].join(' '); }).join('; ') + (sk.length > 8 ? ' …' : '') + '.'
				+ ' Cite each in the reading it has, or record it as lacunose with <witDetail type="lac" wit="#…"/>. Ticking this records it as deferred.',
				sk.map(function(n) { return { label: n, find: 'n="' + n + '"' }; }));
		}
		if (ap.identical.length) add('warn', 'identical_readings', ap.identical.length + ' unit(s) with two readings of the same text, which should be one reading citing both witnesses: '
			+ ap.identical.slice(0, 8).map(function(x) { return x.n + ' “' + (x.text || 'om.') + '”'; }).join('; ') + '.',
			ap.identical.map(function(x) { return { label: x.n, find: 'n="' + x.n + '"' }; }));
		if (!ap.undeclared.length && !ap.duplicated.length && !ap.twoLems.length) add('ok', 'witnesses', 'Every witness cited is declared, and none has two readings in one unit.');
		if (project.baseline && typeof T3BASE !== 'undefined') {
			var c2 = T3BASE.compare(work, project.baseline);
			var subst = c2.missed.filter(function(m) { return m.type !== 'orthographic'; });
			if (c2.unsupported.length) add('warn', 'unsupported_reading', c2.unsupported.length + ' reading(s) in the apparatus that the witness’s text does not have: '
				+ c2.unsupported.slice(0, 6).map(function(u) { return u.n + ' ' + u.wit + ' “' + u.text + '”'; }).join('; ') + '.',
				c2.unsupported.map(function(u) { return { label: u.n + ' ' + u.wit, find: 'n="' + u.n }; }));
			if (subst.length) add('warn', 'missed_variant', subst.length + ' non-orthographic variant(s) found by the aligner are not in the apparatus: '
				+ subst.slice(0, 6).map(function(m) { return m.n + ' ' + m.lem + ' ] ' + m.text + ' ' + m.wit; }).join('; ') + '.',
				subst.map(function(m) { return { label: m.n, find: 'n="' + m.n }; }));
		}
	};

	/*
		CACCHT C1: witness agreement table and singular readings.
		Compares declared witnesses across every <app>, excluding lacunose
		witnesses (<witDetail type="lac">, <rdg type="lac">) and readings that
		consist solely of <supplied> text. Conjecture <lem> (no @wit) is not a
		witness. Returns { witnesses, pairs, matrix, singular }.
	*/
	function agreement(collationXML) {
		var xml = String(collationXML || '');
		var wits = witIds(xml), pairs = {}, singular = {};
		wits.forEach(function(w) { singular[w] = []; });
		for (var i = 0; i < wits.length; i++) {
			for (var j = i + 1; j < wits.length; j++) {
				pairs[wits[i] + '|' + wits[j]] = { a: wits[i], b: wits[j], extant: 0, agree: 0, pct: null };
			}
		}
		var isSuppliedOnly = function(raw) {
			var s = String(raw || '').replace(/<note\b[\s\S]*?<\/note>/g, '').trim();
			if (!/<supplied\b/.test(s)) return false;
			var outside = s.replace(/<supplied\b[^>]*>[\s\S]*?<\/supplied>/g, '').replace(/<[^>]*>/g, '').trim();
			return !outside;
		};
		xml.replace(/<app\b([^>]*)>([\s\S]*?)<\/app>/g, function(m, a, body) {
			var loc = attr(a, 'n') || attr(a, 'loc') || '?';
			var clean = body.replace(/<note\b[\s\S]*?<\/note>/g, '');
			var byWit = {}, lac = {};
			clean.replace(/<witDetail\b([^>]*)\/?>(?:[\s\S]*?<\/witDetail>)?/g, function(wm, wa) {
				if (/lac/i.test(attr(wa, 'type') || '')) {
					(attr(wa, 'wit') || '').split(/\s+/).forEach(function(x) { var id = x.replace(/^#/, ''); if (id) lac[id] = true; });
				}
				return wm;
			});
			clean.replace(/<(lem|rdg)\b([^>]*)>([\s\S]*?)<\/\1>/g, function(rm, tag, ra, inner) {
				var ws = (attr(ra, 'wit') || '').split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).filter(Boolean);
				if (!ws.length) return rm; // conjecture <lem> without @wit is not a witness
				if (/lac/i.test(attr(ra, 'type') || '') || isSuppliedOnly(inner)) {
					ws.forEach(function(id) { lac[id] = true; });
					return rm;
				}
				var norm = foldTransitionText(inner.replace(/<[^>]*>/g, ' '));
				ws.forEach(function(id) { if (!lac[id]) byWit[id] = norm; });
				return rm;
			});
			var extantWits = wits.filter(function(w) { return Object.prototype.hasOwnProperty.call(byWit, w) && !lac[w]; });
			for (var i = 0; i < extantWits.length; i++) {
				for (var j = i + 1; j < extantWits.length; j++) {
					var aId = extantWits[i], bId = extantWits[j];
					var key = pairs[aId + '|' + bId] ? (aId + '|' + bId) : (bId + '|' + aId);
					if (!pairs[key]) continue;
					pairs[key].extant++;
					if (byWit[aId] === byWit[bId]) pairs[key].agree++;
				}
			}
			// Singular readings: a witness whose reading is shared by no other extant witness in this unit
			if (extantWits.length >= 2) {
				var groups = {};
				extantWits.forEach(function(w) { (groups[byWit[w]] = groups[byWit[w]] || []).push(w); });
				Object.keys(groups).forEach(function(txt) {
					if (groups[txt].length === 1) {
						var sw = groups[txt][0];
						if (singular[sw]) singular[sw].push({ loc: loc, reading: txt || '(om.)' });
					}
				});
			}
			return m;
		});
		Object.keys(pairs).forEach(function(k) {
			var p = pairs[k];
			p.pct = p.extant ? Number(((p.agree / p.extant) * 100).toFixed(1)) : null;
		});
		var matrix = wits.map(function(w1) {
			return wits.map(function(w2) {
				if (w1 === w2) return 100;
				var p = pairs[w1 + '|' + w2] || pairs[w2 + '|' + w1];
				return p ? p.pct : null;
			});
		});
		return { witnesses: wits, pairs: pairs, matrix: matrix, singular: singular };
	}

	function agreementMarkdown(res) {
		if (!res || !res.witnesses || !res.witnesses.length) return '';
		var header = '| Witness | ' + res.witnesses.join(' | ') + ' |';
		var sep = '| --- | ' + res.witnesses.map(function() { return '---:'; }).join(' | ') + ' |';
		var rows = res.witnesses.map(function(w, i) {
			return '| ' + w + ' | ' + res.matrix[i].map(function(v) { return v == null ? '—' : v + '%'; }).join(' | ') + ' |';
		});
		var sing = res.witnesses.filter(function(w) { return res.singular[w] && res.singular[w].length; })
			.map(function(w) { return '- **' + w + '** (' + res.singular[w].length + '): ' + res.singular[w].slice(0, 8).map(function(s) { return s.loc + ' “' + s.reading + '”'; }).join('; '); });
		return [header, sep].concat(rows).concat(sing.length ? ['', '### Singular readings'].concat(sing) : []).join('\n');
	}

	X.agreement = agreement;
	X.agreementMarkdown = agreementMarkdown;

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
