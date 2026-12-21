/*
	thread3-alignedit.js - linking a translation to the text by clicking.
	The translation's links are <seg corresp="#w1 #w2"> around its words,
	pointing at the text's <w xml:id> (the model of T3ED.alignment). These
	functions work on the translation as a string, as the rest of T3ED does:

	units(xml)            the translation's clickable pieces, in order:
	                      { at, end, kind: 'seg'|'word', text, ids }
	                      'seg' a whole <seg>, 'word' a word outside any seg;
	                      at/end are offsets in xml, and serve as the key.
	canLink(xml, ids, ats), link(xml, ids, ats)
	                      join the text's words ids to the picked units: picked
	                      segs gain the ids; picked loose words, adjacent in one
	                      run of text, are wrapped in a new <seg corresp>.
	canUnlink(xml, ids, ats), unlink(xml, ids, ats)
	                      remove ids from the picked segs (all of their links
	                      when no word of the text is picked); a seg left with
	                      no link and no other attribute is unwrapped.
*/
var T3ALIGN = (function() {
	function attr(a, n) { var m = String(a || '').match(new RegExp('\\b' + n.replace(':', '\\:') + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')')); return m ? (m[2] != null ? m[2] : m[3]) : ''; }
	function idsOf(a) { return attr(a, 'corresp').split(/\s+/).filter(Boolean).map(function(x) { return x.replace(/^#/, ''); }); }
	function plain(x) { return String(x || '').replace(/<note\b[\s\S]*?<\/note>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
	// [start, end) of each <div type="translation">, nesting counted
	function regions(xml) {
		var out = [], re = /<div\b([^>]*?)(\/?)>|<\/div>/g, m, depth = 0, start = -1, open = 0;
		while ((m = re.exec(xml))) {
			if (m[0][1] === '/') { depth--; if (start >= 0 && depth === open) { out.push([start, re.lastIndex]); start = -1; } continue; }
			if (m[2]) continue;
			if (start < 0 && attr(m[1], 'type') === 'translation') { start = m.index; open = depth; }
			depth++;
		}
		return out;
	}
	var PUNCT = /^[\s\p{P}\p{S}]*$/u;
	function units(xml) {
		xml = String(xml || '');
		var out = [];
		regions(xml).forEach(function(r) {
			var body = xml.slice(r[0], r[1]), base = r[0], run = 0;
			var re = /<seg\b([^>]*)>([\s\S]*?)<\/seg>|<note\b[\s\S]*?<\/note>|<!--[\s\S]*?-->|<[^>]+>|([^<]+)/g, m;
			while ((m = re.exec(body))) {
				if (m[1] !== undefined) { out.push({ at: base + m.index, end: base + re.lastIndex, kind: 'seg', text: plain(m[2]), ids: idsOf(m[1]) }); run++; continue; }
				if (m[3] === undefined) { if (!/^<(lb|pb|cb)\b/.test(m[0])) run++; continue; }
				var t = m[3], wre = /[^\s]+/g, w;
				while ((w = wre.exec(t))) {
					var word = w[0].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
					if (PUNCT.test(word)) continue;
					out.push({ at: base + m.index + w.index, end: base + m.index + w.index + w[0].length, kind: 'word', text: word, ids: [], run: run });
				}
			}
		});
		// runs are per region; make them unique across regions
		var k = 0, last = null;
		out.forEach(function(u) { if (u.kind === 'word') { if (u.run !== last) { k++; last = u.run; } u.run = k + ':' + u.run; } else last = null; });
		return out;
	}
	function picked(xml, ats) {
		var want = {}; (ats || []).forEach(function(a) { want[a] = true; });
		return units(xml).filter(function(u) { return want[u.at]; });
	}
	// what a link would do: { segs } to extend, or { wrap: [at, end] } to wrap, or null
	function plan(xml, ids, ats) {
		ids = (ids || []).filter(Boolean);
		var all = units(xml), want = {};
		(ats || []).forEach(function(a) { want[a] = true; });
		var ps = all.filter(function(u) { return want[u.at]; });
		if (!ids.length || !ps.length) return null;
		var segs = ps.filter(function(u) { return u.kind === 'seg'; }), words = ps.filter(function(u) { return u.kind === 'word'; });
		if (segs.length && words.length) return null;
		if (segs.length) return segs.some(function(s) { return ids.some(function(id) { return s.ids.indexOf(id) < 0; }); }) ? { segs: segs } : null;
		var first = all.indexOf(words[0]), lastI = all.indexOf(words[words.length - 1]);
		for (var i = first; i <= lastI; i++) if (all[i].kind !== 'word' || all[i].run !== words[0].run) return null;   // a seg or a tag in between
		return { wrap: [words[0].at, words[words.length - 1].end] };
	}
	function canLink(xml, ids, ats) { return !!plan(xml, ids, ats); }
	function setCorresp(open, ids) {
		var v = ids.map(function(id) { return '#' + id; }).join(' ');
		if (/\bcorresp\s*=/.test(open)) return open.replace(/\bcorresp\s*=\s*("[^"]*"|'[^']*')/, v ? 'corresp="' + v + '"' : '').replace(/\s+>$/, '>').replace(/\s{2,}/g, ' ');
		return v ? open.replace(/^<seg\b/, '<seg corresp="' + v + '"') : open;
	}
	function link(xml, ids, ats) {
		xml = String(xml || '');
		var p = plan(xml, ids, ats);
		if (!p) return xml;
		ids = ids.filter(Boolean);
		if (p.wrap) return xml.slice(0, p.wrap[0]) + '<seg corresp="' + ids.map(function(id) { return '#' + id; }).join(' ') + '">' + xml.slice(p.wrap[0], p.wrap[1]) + '</seg>' + xml.slice(p.wrap[1]);
		p.segs.slice().sort(function(a, b) { return b.at - a.at; }).forEach(function(s) {
			var open = xml.slice(s.at).match(/^<seg\b[^>]*>/)[0];
			var next = s.ids.concat(ids.filter(function(id) { return s.ids.indexOf(id) < 0; }));
			xml = xml.slice(0, s.at) + setCorresp(open, next) + xml.slice(s.at + open.length);
		});
		return xml;
	}
	function unlinkable(xml, ids, ats) {
		ids = (ids || []).filter(Boolean);
		return picked(xml, ats).filter(function(u) { return u.kind === 'seg' && u.ids.length && (!ids.length || u.ids.some(function(id) { return ids.indexOf(id) >= 0; })); });
	}
	function canUnlink(xml, ids, ats) { return unlinkable(xml, ids, ats).length > 0; }
	function unlink(xml, ids, ats) {
		xml = String(xml || '');
		ids = (ids || []).filter(Boolean);
		unlinkable(xml, ids, ats).sort(function(a, b) { return b.at - a.at; }).forEach(function(s) {
			var whole = xml.slice(s.at, s.end), open = whole.match(/^<seg\b[^>]*>/)[0];
			var keep = ids.length ? s.ids.filter(function(id) { return ids.indexOf(id) < 0; }) : [];
			var next = setCorresp(open, keep);
			var rep = /^<seg\s*>$/.test(next) ? whole.slice(open.length, whole.length - '</seg>'.length) : next + whole.slice(open.length);
			xml = xml.slice(0, s.at) + rep + xml.slice(s.end);
		});
		return xml;
	}
	return { units: units, canLink: canLink, link: link, canUnlink: canUnlink, unlink: unlink };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = T3ALIGN;
