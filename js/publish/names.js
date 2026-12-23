/*
	publish/names.js - the spellings of a name, searched together. Part of T3PUB.

	Which spellings belong together is the edition's own say: the names that
	point to one entry (@ref or @key) are one name, and nothing is joined by
	likeness. The people, places and organizations described in the TEI give each
	its headword and its other names. Across the works of a corpus two are one
	only when they share an authority's address (Wikidata, GND, VIAF ...).

	nameTable([{ units, xml, work }]) -> [{ id, name, group, also, forms, urls, at, ref }]
	  units  searchIndex()'s entries; at: the places in all the units, end to end
	  forms  [[spelling in the text, passages]], the commonest first
	  also   other names it can be asked for by; ref false: a name with no entry
*/
(function(P) {
	var GROUP = { person: 'Persons', personGrp: 'Persons', place: 'Places', org: 'Organizations', persName: 'Persons', placeName: 'Places', orgName: 'Organizations' };

	function attrOf(tag, n) { var m = new RegExp('\\s' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(tag); return m ? P.unesc(m[1] != null ? m[1] : m[2]) : ''; }
	function url(u) { return /^https?:\/\/\S+$/.test(u) ? u : ''; }
	// one address for the ways the same one is written
	function sameUrl(u) { return u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').replace(/^wikidata\.org\/(wiki|entity)\//i, 'wikidata.org/').replace(/^([^/]+)/, function(h) { return h.toLowerCase(); }); }

	// the entries of a TEI file: { id: { name, group, also, urls } }
	function nameEntries(xml) {
		var out = {}, re = /<(person|personGrp|place|org|object)\b([^>]*[^>\/])>([\s\S]*?)<\/\1>/g, m;
		while ((m = re.exec(String(xml || '')))) {
			var id = attrOf(m[2], 'xml:id'), names = [], urls = [], n, a;
			if (!id) continue;
			var nre = /<(persName|placeName|orgName|objectName|name)\b[^>]*>([\s\S]*?)<\/\1>/g, ire = /<idno\b[^>]*>([\s\S]*?)<\/idno>/g;
			while ((n = nre.exec(m[3]))) { var t = P.plain(n[2].replace(/></g, '> <')); if (t && names.indexOf(t) < 0) names.push(t); }
			while ((a = ire.exec(m[3]))) urls.push(P.plain(a[1]));
			urls = (attrOf(m[2], 'sameAs') + ' ' + attrOf(m[2], 'ref')).split(/\s+/).concat(urls).filter(function(u, i, l) { return url(u) && l.indexOf(u) === i; });
			out['$' + id] = { name: names[0] || id, group: GROUP[m[1]] || 'Other names', also: names.slice(1), urls: urls };
		}
		return out;
	}

	function nameTable(works) {
		var table = [], byKey = {}, byUrl = {}, base = 0, many = works.length > 1;
		works.forEach(function(w, wi) {
			var entries = nameEntries(w.xml);
			function entity(ref, tag, form) {
				var key = ref ? wi + '|' + ref : '~' + tag + '|' + form;
				if (byKey[key]) return byKey[key];
				var id = ref.replace(/^.*#/, ''), en = entries['$' + id] || {}, urls = en.urls || [ref].filter(url), x = null;
				urls.forEach(function(u) { x = x || byUrl[sameUrl(u)]; });
				if (!x) table.push(x = { id: ref ? id : '', name: en.name || form, group: en.group || GROUP[tag] || 'Other names', also: [], forms: [], urls: [], at: [], ref: !!ref, work: w.work || '' });
				[en.name].concat(en.also || []).forEach(function(n) { if (n && n !== x.name && x.also.indexOf(n) < 0) x.also.push(n); });
				urls.forEach(function(u) { byUrl[sameUrl(u)] = x; if (!x.urls.some(function(v) { return sameUrl(v) === sameUrl(u); })) x.urls.push(u); });
				return (byKey[key] = x);
			}
			w.units.forEach(function(u, ui) {
				(u.names || []).forEach(function(n) {
					(n[2] ? n[2].trim().split(/\s+/) : ['']).forEach(function(ref) {
						var x = entity(ref, n[0], n[1]), f = x.forms.filter(function(y) { return y[0] === n[1]; })[0];
						if (!f) x.forms.push(f = [n[1], 0, -1]);
						if (f[2] !== base + ui) { f[1]++; f[2] = base + ui; }
						if (x.at.indexOf(base + ui) < 0) x.at.push(base + ui);
					});
				});
			});
			base += w.units.length;
		});
		// two of one name are told apart
		var called = {};
		table.forEach(function(x) { var k = x.group + '|' + x.name; (called[k] = called[k] || []).push(x); });
		Object.keys(called).forEach(function(k) {
			if (called[k].length > 1) called[k].forEach(function(x) { if (x.ref) x.name += ' (' + (many && x.work ? x.work + ', ' : '') + x.id + ')'; });
		});
		table.forEach(function(x) { delete x.work; x.forms = x.forms.map(function(f) { return [f[0], f[1]]; }).sort(function(a, b) { return b[1] - a[1]; }); });
		return table;
	}

	/*
		The names that what was typed could mean. words: for each word typed, the
		ways to read it. A name is meant when all its words were typed, in any of
		its spellings, or when the first or last word of its headword was. Runs in
		the reader's browser too, so it uses only what it is handed.
	*/
	function namesMeant(table, words, m) {
		return table.filter(function(x) {
			if (!x.ref) return false;
			var typed = function(w) { return words.some(function(alts) { return alts.some(function(a) { return a.replace(/\*/g, '').length > 1 && m.fit(w, a, 'exact'); }); }); };
			var heads = [x.name.replace(/ \([^)]*\)$/, '')].concat(x.also);
			return heads.concat(/^[a-z]+:|\d/i.test(x.id) ? [] : [x.id.replace(/[-_.]+/g, ' ')], x.forms.map(function(f) { return f[0]; })).some(function(n) { var ts = m.toks(n); return ts.length && ts.every(typed); })
				|| heads.some(function(n) { var ts = m.toks(n); return ts.length > 1 && [ts[0], ts[ts.length - 1]].some(function(t) { return t.length > 2 && typed(t); }); });
		});
	}

	P.nameTable = nameTable; P.namesMeant = namesMeant;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
