/*
	publish/apparatus-entry.js - what one <app> says, read once for every output:
	the page, print, Word, LaTeX, the variation units, the JSON and USFM.
	Part of T3PUB.

	appEntry(app) -> { n, r: [reading], lac: [siglum], notes: [note] }
	  reading: { el, lem, h, text, w: [siglum], s: [source], t, notes: [note] }
	  source:  { id, h, text, full }   who proposed or printed the reading
	  note:    { h, text }
	A reading's sources are its @source; its @resp counts only where it names
	neither witness nor source, as that is then the conjecture's author. The name
	is the one the edition gives: the <abbr type="siglum"> of the <bibl>, <person>
	or <witness> pointed at, else its author and date, else the pointer itself.
	A note goes with the reading its @target names, else with the one before it.
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var all = late('all'), els = late('els'), attr = late('attr'), text = late('text'), para = late('para'), wits = late('wits'), unitOf = late('unitOf'), esc = late('esc'), uniqList = late('uniqList');

	var NAMED = /^(bibl|biblStruct|biblFull|person|persName|name|witness|org|orgName|respStmt|editor|author)$/;
	var cache = { doc: null, by: null };
	function idOf(n) { return attr(n, 'xml:id') || attr(n, 'id'); }
	function named(node, id) {
		var doc = node.ownerDocument || node;
		if (cache.doc !== doc) {
			cache = { doc: doc, by: {} };
			[].slice.call(doc.getElementsByTagName('*')).forEach(function(e) { var i = NAMED.test(e.localName) && idOf(e); if (i && !cache.by['$' + i]) cache.by['$' + i] = e; });
		}
		return cache.by['$' + id];
	}
	function squash(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

	// the full description, without its siglum; a <ptr> gives its address, and parts run together in the TEI are kept apart
	function describe(e, sig) {
		return squash((function walk(n) {
			return P.kids(n).map(function(c) {
				if (c.nodeType === 3) return c.nodeValue;
				if (c.nodeType !== 1 || c === sig) return '';
				if (c.localName === 'ptr') return attr(c, 'target');
				return walk(c) + (/^(title|editor|author|persName|note)$/.test(c.localName) ? ' ' : '');
			}).join('');
		})(e)).replace(/ ([.,;:])/g, '$1').replace(/^[\s=.,:]+/, '');
	}
	function sourceOf(node, ref) {
		var id = ref.replace(/^#/, ''), e = ref.charAt(0) === '#' ? named(node, id) : null, web = /^https?:/.test(ref);
		if (!e) return { id: id, h: web ? '<a href="' + esc(ref) + '">' + esc(ref) + '</a>' : esc(id), text: id, full: '' };
		var sig = all(e, 'abbr').filter(function(a) { return attr(a, 'type') === 'siglum'; })[0], full = describe(e, sig);
		if (sig) return { id: id, h: para(sig), text: squash(text(sig)), full: full };
		var who = /^(bibl|biblStruct|biblFull)$/.test(e.localName) ? all(e, 'author')[0] || all(e, 'editor')[0] : e.localName === 'respStmt' ? all(e, 'name')[0] || all(e, 'persName')[0] || all(e, 'orgName')[0]
			: e.localName === 'person' ? all(e, 'persName')[0] : /^(persName|name|orgName|editor|author)$/.test(e.localName) ? e : null;
		var last = who && (all(who, 'surname')[0] || who), when = who && /^bibl/.test(e.localName) ? all(e, 'date')[0] : null;
		var name = last ? squash(text(last)).split(',')[0] : '';
		if (!name) return { id: id, h: esc(id), text: id, full: full === id ? '' : full };
		if (when) name += ' ' + squash(attr(when, 'when') || text(when));
		return { id: id, h: esc(name), text: name, full: full === name ? '' : full };
	}
	function refs(s) { return String(s || '').split(/\s+/).filter(Boolean); }

	function appEntry(a) {
		var lem = els(a, 'lem')[0];
		var out = { n: attr(a, 'loc') || attr(a, 'n') || unitOf(attr(a, 'from')) || '', lac: [], notes: [], r: (lem ? [lem] : []).concat(all(a, 'rdg')).map(function(x) {
			var w = refs(wits(attr(x, 'wit'))), s = refs(attr(x, 'source'));
			if (!s.length && !w.length) s = refs(attr(x, 'resp'));
			var t = x === lem ? '' : attr(x, 'type') || (x.parentNode.localName === 'rdgGrp' ? attr(x.parentNode, 'type') : '');
			return { el: x, lem: x === lem, h: para(x), text: squash(text(x)), w: w, s: uniqList(s).map(function(r) { return sourceOf(x, r); }), t: t || '', notes: [] };
		}) };
		out.r.forEach(function(r) { if (r.t === 'lac') out.lac = out.lac.concat(r.w); });
		var last = null, by = {};
		out.r.forEach(function(r) { if (idOf(r.el)) by['$' + idOf(r.el)] = r; });
		(function walk(n) {
			els(n).forEach(function(c) {
				if (c.localName === 'rdgGrp') { walk(c); return; }
				var own = out.r.filter(function(r) { return r.el === c; })[0];
				if (own) { last = own; return; }
				if (c.localName !== 'note' && c.localName !== 'witDetail') return;
				if (c.localName === 'witDetail' && attr(c, 'type') === 'lac') { out.lac = out.lac.concat(refs(wits(attr(c, 'wit')))); return; }
				if (!squash(text(c))) return; // only a pointer, or nothing
				var to = refs(attr(c, 'target')).map(function(r) { return by['$' + r.replace(/^#/, '')]; }).filter(Boolean)[0] || last, sig = c.localName === 'witDetail' ? wits(attr(c, 'wit')) : '';
				(to || out).notes.push({ h: (sig ? esc(sig) + ': ' : '') + para(c), text: (sig ? sig + ': ' : '') + squash(text(c)) });
			});
		})(a);
		return out;
	}

	// a note in brackets, unless the editor wrote it in brackets or as the end of a sentence (", which Klotz defends")
	function bracket(t, plain) { return /^\(.*\)[.,;]?$|^[,;:]/.test(plain) ? t : '(' + t + ')'; }
	function notesHTML(ns) { return ns.map(function(n) { return (/^[,;:]/.test(n.text) ? '' : ' ') + '<span class="appnote">' + bracket(n.h, n.text) + '</span>'; }).join(''); }
	function sourcesHTML(s) { return s.length ? ' <span class="src">' + s.map(function(x) { return x.h; }).join(', ') + '</span>' : ''; }
	// after a reading in plain text: who, then what is said of it
	function appTail(r) { return (r.s.length ? ' ' + r.s.map(function(x) { return x.text; }).join(', ') : '') + r.notes.map(function(n) { return (/^[,;:]/.test(n.text) ? '' : ' ') + bracket(n.text, n.text); }).join(''); }

	// { passage: [entry as HTML] }
	function apparatus(div) {
		var by = {};
		if (div) all(div, 'app').forEach(function(a) {
			var e = appEntry(a);
			var parts = e.r.map(function(r) {
				var who = (r.w.length ? ' <span class="wit">' + esc(r.w.join(' ')) + '</span>' : '') + sourcesHTML(r.s);
				if (r.lem) return '<span class="lem">' + r.h + '</span>' + who + notesHTML(r.notes) + ']';
				return (r.t === 'lac' && !r.h ? '<i>lac.</i>' : r.h || '<i>om.</i>') + who + (r.t && r.t !== 'lac' ? ' <span class="type">(' + esc(r.t) + ')</span>' : '') + notesHTML(r.notes);
			});
			(by[e.n] = by[e.n] || []).push((parts.join(' ') + notesHTML(e.notes)).trim());
		});
		return by;
	}

	// the scholars and editions an apparatus cites, in full, in order of name; none that the bibliography already lists
	function sourcesCited(root, div) {
		var seen = {}, out = [], listed = P.biblNodes(root).map(idOf);
		if (div) all(div, 'app').forEach(function(a) { appEntry(a).r.forEach(function(r) { r.s.forEach(function(s) {
			if (seen['$' + s.id] || !s.full || listed.indexOf(s.id) >= 0) return;
			seen['$' + s.id] = 1; out.push(s);
		}); }); });
		return out.sort(function(a, b) { return a.text.localeCompare(b.text); });
	}
	function sourcesList(root, div) { return sourcesCited(root, div).map(function(s) { return '<p><b>' + s.h + '</b> ' + esc(s.full) + '</p>'; }).join('\n'); }

	P.appEntry = appEntry; P.appTail = appTail; P.apparatus = apparatus; P.sourcesCited = sourcesCited; P.sourcesList = sourcesList; P.appNotesHTML = notesHTML; P.appSourcesHTML = sourcesHTML;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
