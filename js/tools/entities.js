/*
	tools/entities.js - Entities: the learnt gazetteer, untagged names, authority links, Wikidata labels.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var attr = late('attr'), fold = late('fold'), strip = late('strip'), stripNotes = late('stripNotes'), wordsOf = late('wordsOf'), oneForm = late('oneForm');

	var NAME_TAGS = 'persName|placeName|orgName|geogName|name|rs';
	// titles and offices, which name a role, not a person: <roleName> or untagged, not <persName>
	var OFFICE = /^(his |her |their |sa |son )?(majesty|majeste|excellency|excellence|highness|altesse|king|roi|queen|reine|governor|gouverneur|council|conseil|lordship|seigneurie)$/;
	function uniqOf(a) { return a.filter(function(x, i) { return a.indexOf(x) === i; }); }

	function entities(work) {
		var out = [];
		var re = new RegExp('<(' + NAME_TAGS + ')\\b([^>]*)>([\\s\\S]*?)<\\/\\1>', 'g');
		String(work || '').replace(re, function(m, tag, a, inner) {
			out.push({ tag: tag, type: attr(a, 'type'), ref: attr(a, 'ref') || attr(a, 'key'), text: strip(oneForm(inner)) });
			return m;
		});
		return out;
	}

	function gazetteerFrom(works) {
		var g = {};
		(works || []).forEach(function(w) {
			entities(w).forEach(function(e) {
				wordsOf(e.text).forEach(function(word) {
					if (!/^\p{Lu}/u.test(word)) return;
					var k = fold(word);
					(g[k] = g[k] || {})[e.tag + (e.ref ? ' ' + e.ref : '')] = word;
				});
			});
		});
		return g;
	}

	var AUTHORITIES = [
		[/^https?:\/\/(www\.)?wikidata\.org\/(wiki|entity)\/Q\d+$/, 'Wikidata'],
		[/^https?:\/\/(www\.)?viaf\.org\/viaf\/\d+\/?$/, 'VIAF'],
		[/^https?:\/\/pleiades\.stoa\.org\/places\/\d+\/?$/, 'Pleiades'],
		[/^https?:\/\/(www\.|sws\.)?geonames\.org\/\d+(\/.*)?$/, 'GeoNames'],
		[/^https?:\/\/vocab\.getty\.edu\/(page\/)?tgn\/\d+$/, 'TGN'],
		[/^https?:\/\/id\.loc\.gov\/authorities\/names\/n[a-z]?\d+$/, 'LCNAF'],
		[/^https?:\/\/(d-nb\.info\/gnd|www\.trismegistos\.org\/(person|place)|syriaca\.org\/(person|place))\/[\w-]+$/, 'other'],
		[/^#[A-Za-z_][\w.-]*$/, 'local']
	];

	function checkEntities(work, gazetteer) {
		var ents = entities(work), badRefs = [], refsOf = {};
		ents.forEach(function(e) {
			(e.ref || '').split(/\s+/).filter(Boolean).forEach(function(r) {
				if (!AUTHORITIES.some(function(a) { return a[0].test(r); })) badRefs.push(r);
			});
			if (e.ref) (refsOf[fold(e.text)] = refsOf[fold(e.text)] || {})[e.ref] = e.text;
		});
		var conflicting = Object.keys(refsOf).filter(function(k) { return Object.keys(refsOf[k]).length > 1; })
			.map(function(k) { return { text: refsOf[k][Object.keys(refsOf[k])[0]], refs: Object.keys(refsOf[k]) }; });

		// capitalised words outside any name element, other than at the start of a sentence or unit
		var tagged = {};
		ents.forEach(function(e) { wordsOf(e.text).forEach(function(w) { tagged[fold(w)] = 1; }); });
		var body = oneForm(stripNotes(work)).replace(new RegExp('<(' + NAME_TAGS + ')\\b[\\s\\S]*?<\\/\\1>', 'g'), ' · ');
		var untagged = {}, known = {};
		body.replace(/<ab\b[^>]*>([\s\S]*?)<\/ab>/g, function(m, inner) {
			var text = strip(inner.replace(/<(supplied)\b[\s\S]*?<\/\1>/g, ''));
			var re = /([.;?!]\s*)?([\p{L}\p{M}]+)/gu, x, first = true;
			while ((x = re.exec(text))) {
				var w = x[2], k = fold(w);
				var start = first || x[1];
				first = false;
				if (tagged[k]) continue;
				if (gazetteer && gazetteer[k]) known[w] = Object.keys(gazetteer[k]);
				else if (!start && /^\p{Lu}/u.test(w)) untagged[w] = 1;
			}
			return m;
		});
		var wikidata = [];
		ents.forEach(function(e) { (e.ref || '').replace(/wikidata\.org\/(?:wiki|entity)\/(Q\d+)/g, function(m, q) { if (wikidata.indexOf(q) < 0) wikidata.push(q); return m; }); });
		// tags that are not names as tagged: a title or office as a person, punctuation inside, one name split over several tags
		var offices = uniqOf(ents.filter(function(e) { return e.tag === 'persName' && OFFICE.test(fold(e.text).replace(/['’]s$/, '')); }).map(function(e) { return e.text; }));
		var punct = uniqOf(ents.filter(function(e) { return /^[,.;:]|[,.;:]$/.test(e.text.trim()); }).map(function(e) { return e.text.trim(); }));
		var split = [], sre = new RegExp('<(' + NAME_TAGS + ')\\b[^>]*>([^<]*)<\\/\\1>\\s*<\\1\\b[^>]*>([^<]*)<\\/\\1>', 'g'), sm;
		while ((sm = sre.exec(String(work || '')))) { split.push(strip(sm[2]) + ' + ' + strip(sm[3])); sre.lastIndex -= sm[3].length; }
		var distinct = uniqOf(ents.map(function(e) { return fold(e.text); })).length;
		return { count: ents.length, distinct: distinct, offices: offices, punct: punct, split: uniqOf(split), badRefs: badRefs, conflicting: conflicting, untagged: Object.keys(untagged), known: known, wikidata: wikidata };
	}

	// labels for Wikidata ids; fetchFn is window.fetch (or a stub in tests)
	function wikidataLabels(qids, fetchFn) {
		if (!qids.length) return Promise.resolve({});
		var url = 'https://www.wikidata.org/w/api.php?action=wbgetentities&props=labels&languages=en&format=json&origin=*&ids=' + qids.slice(0, 50).join('|');
		return fetchFn(url).then(function(r) { return r.json(); }).then(function(j) {
			var out = {};
			qids.forEach(function(q) {
				var e = j.entities && j.entities[q];
				out[q] = !e || e.missing !== undefined ? null : (e.labels && e.labels.en ? e.labels.en.value : q);
			});
			return out;
		});
	}

	/* ==== authority candidates (D1/G2/D2) =================================
	   Only the searched name leaves the browser, and only when the editor clicks. */
	var AUTH_SOURCES = {
		wikidata: function(q) { return 'https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&language=en&uselang=en&limit=7&search=' + encodeURIComponent(q); },
		gnd: function(q) { return 'https://lobid.org/gnd/search?format=json&size=7&q=' + encodeURIComponent(q); },
		viaf: function(q) { return 'https://viaf.org/viaf/AutoSuggest?query=' + encodeURIComponent(q); },
		geonames: function(q, o) { return 'https://secure.geonames.org/searchJSON?maxRows=7&username=' + encodeURIComponent(o.geonamesUser) + '&q=' + encodeURIComponent(q); }
	};
	function parseCandidates(source, j) {
		if (source === 'wikidata') return (j.search || []).map(function(x) { return { source: 'wikidata', id: x.id, uri: 'http://www.wikidata.org/entity/' + x.id, label: x.label || x.id, description: x.description || '' }; });
		if (source === 'gnd') return (j.member || []).map(function(x) { var u = x.id || ''; return { source: 'gnd', id: u.replace(/^.*\//, ''), uri: u, label: x.preferredName || u, description: [].concat(x.type || []).filter(function(t) { return t !== 'AuthorityResource'; }).join(', ') + (x.dateOfBirth ? ' ' + [].concat(x.dateOfBirth)[0] : '') }; });
		if (source === 'viaf') return (j.result || []).filter(function(x) { return x.viafid; }).slice(0, 7).map(function(x) { return { source: 'viaf', id: String(x.viafid), uri: 'http://viaf.org/viaf/' + x.viafid, label: x.displayForm || x.term, description: x.nametype || '' }; });
		if (source === 'geonames') return (j.geonames || []).map(function(x) { return { source: 'geonames', id: String(x.geonameId), uri: 'https://sws.geonames.org/' + x.geonameId + '/', label: x.name, description: [x.fcodeName, x.countryName].filter(Boolean).join(', ') }; });
		return [];
	}
	// the project's own authority file first: [{id, type, name, forms, uri}]
	function localCandidates(name, local) {
		var f = fold(name);
		return (local || []).filter(function(e) { return [e.name].concat(e.forms || []).some(function(n) { return n && fold(n) === f; }); })
			.map(function(e) { return { source: 'project', id: e.id, uri: e.uri || '#' + e.id, label: e.name, description: (e.type || '') + ' in this project' }; });
	}
	// opts: {local, sources: ['wikidata','gnd','geonames'], geonamesUser}
	function authorityCandidates(name, opts, fetchFn) {
		opts = opts || {};
		var srcs = (opts.sources || ['wikidata', 'gnd', 'viaf', 'geonames']).filter(function(x) { return AUTH_SOURCES[x] && (x !== 'geonames' || opts.geonamesUser); });
		var local = localCandidates(name, opts.local), errors = [];
		return Promise.all(srcs.map(function(src) {
			return fetchFn(AUTH_SOURCES[src](name, opts), { headers: { Accept: 'application/json' } })
				.then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
				.then(function(j) { return parseCandidates(src, j); })
				.catch(function(e) { errors.push(src + ': ' + e.message); return []; });
		})).then(function(lists) {
			// Pleiades has no CORS search: take its id (P1584) from the Wikidata hits
			var wd = [].concat.apply([], lists).filter(function(c) { return c.source === 'wikidata'; });
			if (opts.pleiades === false || !wd.length) return lists;
			return fetchFn('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims&ids=' + wd.map(function(c) { return c.id; }).join('|'), { headers: { Accept: 'application/json' } })
				.then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
				.then(function(j) {
					var pl = [];
					wd.forEach(function(c) {
						var cl = (((j.entities || {})[c.id] || {}).claims || {}).P1584 || [];
						cl.forEach(function(x) { var v = x.mainsnak && x.mainsnak.datavalue && x.mainsnak.datavalue.value; if (v) pl.push({ source: 'pleiades', id: String(v), uri: 'https://pleiades.stoa.org/places/' + v, label: c.label, description: 'Pleiades, via Wikidata ' + c.id }); });
					});
					return lists.concat([pl]);
				}).catch(function(e) { errors.push('pleiades: ' + e.message); return lists; });
		}).then(function(lists) { return { candidates: local.concat.apply(local, lists), errors: errors }; });
	}
	// G2: the model may only choose from the list, never invent an id
	function authorityPickPrompt(name, context, candidates) {
		return 'A name in a manuscript edition must be linked to an authority record. Choose the ONE candidate below that refers to the same person, place or thing, judging from the context. '
			+ 'Answer with the candidate number only, or NONE if no candidate fits. Do not propose any other identifier.\n\nName: ' + name + '\nContext: ' + (context || '(none)') + '\n\nCandidates:\n'
			+ candidates.map(function(c, i) { return (i + 1) + '. [' + c.source + '] ' + c.label + (c.description ? ' — ' + c.description : '') + ' <' + c.uri + '>'; }).join('\n');
	}
	function authorityPick(reply, candidates) {
		var t = String(reply || '').trim();
		if (/^\W*none\b/i.test(t)) return null;
		var m = /^\W*(\d+)\b/.exec(t);
		if (m) return candidates[+m[1] - 1] || null;
		// a bare uri or id is accepted only if it is in the list
		return candidates.filter(function(c) { return t.indexOf(c.uri) >= 0; })[0] || null;
	}
	// D2: add or update an entry in the project authority file (a list), keyed by id
	function addAuthority(list, entry) {
		list = list || [];
		var old = list.filter(function(e) { return e.id === entry.id; })[0];
		if (old) { Object.assign(old, entry, { forms: uniqOf((old.forms || []).concat(entry.forms || [])) }); }
		else list.push(Object.assign({ forms: [] }, entry));
		return list;
	}
	function authorityTEI(list) {
		var esc = function(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
		var tag = { person: ['listPerson', 'person', 'persName'], place: ['listPlace', 'place', 'placeName'], org: ['listOrg', 'org', 'orgName'] };
		return Object.keys(tag).map(function(t) {
			var es = (list || []).filter(function(e) { return (e.type || 'person') === t; });
			if (!es.length) return '';
			var g = tag[t];
			return '<' + g[0] + '>' + es.map(function(e) {
				return '<' + g[1] + ' xml:id="' + esc(e.id) + '"><' + g[2] + '>' + esc(e.name) + '</' + g[2] + '>'
					+ (e.forms || []).filter(function(f) { return f !== e.name; }).map(function(f) { return '<' + g[2] + ' type="variant">' + esc(f) + '</' + g[2] + '>'; }).join('')
					+ (e.uri && !/^#/.test(e.uri) ? '<idno type="URI">' + esc(e.uri) + '</idno>' : '') + '</' + g[1] + '>';
			}).join('') + '</' + g[0] + '>';
		}).join('\n');
	}

	/* ==== translate: length-based alignment (11.2) ======================== */

	/*
		Candidate mentions (the GLiNER candidate-index lesson): an external NER pass
		produces mentions { text|name, type?, context?, ref?, page? }; THREAD3 clusters
		them by a conservative phonetic key so the editor merges/splits candidates in
		Entities instead of retyping them. Clustering only proposes: equal labels never
		merge records by themselves (the bbaw-dse-mcp identity rule).
	*/
	function phoneticKey(name) {
		var s = fold(String(name || '')).normalize('NFD').replace(/\p{M}/gu, '')
			.replace(/ph/g, 'f').replace(/gh/g, 'g').replace(/^kn/, 'n').replace(/^wr/, 'r')
			.replace(/[^a-zäöüß]/g, '');
		if (!s) return fold(String(name || '')).trim();
		var first = s.charAt(0), rest = s.slice(1)
			.replace(/h/g, '')
			// Germanic devoicing before collapsing doubles: Schmidt and Schmitt are one candidate
			.replace(/d/g, 't').replace(/b/g, 'p').replace(/g/g, 'k').replace(/v/g, 'f').replace(/z/g, 's')
			.replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
		return (first.replace(/y/g, 'i') + rest) || first;
	}
	function clusterMentions(mentions) {
		var by = {}, order = [];
		(mentions || []).forEach(function(m) {
			if (!m) return;
			var text = String(m.text || m.name || '').trim();
			if (!text) return;
			var key = phoneticKey(text), ty = m.type || m.tag || '';
			var k = ty + '|' + key;
			if (!by[k]) { by[k] = { key: key, type: ty, forms: [], mentions: [] }; order.push(k); }
			if (by[k].forms.indexOf(text) < 0) by[k].forms.push(text);
			by[k].mentions.push({ text: text, type: ty, context: m.context || m.ctx || '', ref: m.ref || '', page: m.page || m.unit || '' });
		});
		return order.map(function(k) { var c = by[k]; c.count = c.mentions.length; return c; })
			.sort(function(a, b) { return b.count - a.count || a.key.localeCompare(b.key); });
	}

	/*
		Attribute suggestions by consensus and dissent (the gendertagger lesson): each
		method proposes { attribute, value, method, source?, date? } for a person;
		methods are named and stamped, agreement is shown, dissent is never hidden, and
		nothing is applied until the editor accepts a value (applyAttributes).
	*/
	function attributeSuggestions(suggestions) {
		var byAttr = {};
		(suggestions || []).forEach(function(s) {
			if (!s || !s.attribute || s.value == null || s.value === '') return;
			var attr = String(s.attribute).toLowerCase() === 'gender' ? 'sex' : String(s.attribute).toLowerCase();
			var val = String(s.value).trim();
			byAttr[attr] = byAttr[attr] || {};
			var k = fold(val);
			if (!byAttr[attr][k]) byAttr[attr][k] = { value: val, methods: [] };
			byAttr[attr][k].methods.push({ method: s.method || 'unknown', source: s.source || '', date: s.date || '' });
		});
		var out = {};
		Object.keys(byAttr).forEach(function(attr) {
			var values = Object.keys(byAttr[attr]).map(function(k) { return byAttr[attr][k]; });
			out[attr] = { values: values, dissent: values.length > 1, consensus: values.length === 1,
				verdict: values.length === 1 ? values[0].value : null };
		});
		return out;
	}
	var ATTR_TAGS = { sex: 'sex', floruit: 'floruit', birth: 'birth', death: 'death', occupation: 'occupation', note: 'note' };
	// accepted: [{ attribute|attr, value }] — replace or insert the TEI element in a <person>
	function applyAttributes(personTEI, accepted) {
		var out = String(personTEI || ''), escT = late('esc');
		(accepted || []).forEach(function(a) {
			var attr = String(a.attribute || a.attr || '').toLowerCase() === 'gender' ? 'sex' : String(a.attribute || a.attr || '').toLowerCase();
			var tag = ATTR_TAGS[attr];
			if (!tag || a.value == null || a.value === '') return;
			var el = '<' + tag + '>' + escT(a.value) + '</' + tag + '>';
			var re = new RegExp('<' + tag + '\\b[^>]*>[\\s\\S]*?</' + tag + '>');
			if (re.test(out)) out = out.replace(re, el);
			else if (/<\/person>/.test(out)) out = out.replace(/<\/person>/, el + '</person>');
		});
		return out;
	}

	X.NAME_TAGS = NAME_TAGS; X.entities = entities; X.gazetteerFrom = gazetteerFrom; X.AUTHORITIES = AUTHORITIES; X.checkEntities = checkEntities; X.wikidataLabels = wikidataLabels; X.authorityCandidates = authorityCandidates; X.authorityPickPrompt = authorityPickPrompt; X.authorityPick = authorityPick; X.addAuthority = addAuthority; X.authorityTEI = authorityTEI;
	X.phoneticKey = phoneticKey; X.clusterMentions = clusterMentions; X.attributeSuggestions = attributeSuggestions; X.applyAttributes = applyAttributes;

	var checks = late('checks');
	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.entities = function(project, work, add, T, blocks) {
		var en = checkEntities(work, T.gazetteer);
		if (en.untagged.length) add('warn', 'untagged_name', 'Capitalised words not tagged as names: ' + en.untagged.slice(0, 10).join(', ') + '.',
			en.untagged.map(function(w) { return { label: w, find: w }; }));
		var kn = Object.keys(en.known);
		if (kn.length) add('warn', 'gazetteer', 'Tagged as names in editions you approved before, but not here: '
			+ kn.slice(0, 8).map(function(w) { return w + ' (' + en.known[w].join('; ') + ')'; }).join(', ') + '.',
			kn.map(function(w) { return { label: w, find: w }; }));
		if (en.badRefs.length) add('warn', 'bad_ref', 'Authority links in no recognised form (Wikidata, VIAF, Pleiades, GeoNames, TGN, LCNAF, or #local): ' + en.badRefs.slice(0, 8).join(', ') + '.',
			en.badRefs.map(function(r) { return { label: r, find: r }; }));
		if (en.conflicting.length) add('warn', 'ref_varies', 'The same name linked to different authorities: '
			+ en.conflicting.slice(0, 5).map(function(c) { return c.text + ' → ' + c.refs.join(' / '); }).join('; ') + '.',
			en.conflicting.map(function(c) { return { label: c.text, find: c.refs[1] }; }));
		var wd = T.wikidata || {};
		var gone = en.wikidata.filter(function(q) { return wd[q] === null; });
		if (gone.length) add('warn', 'wikidata_missing', 'Wikidata has no item ' + gone.join(', ') + '.');
		// G2: an identifier a model wrote may be invented; it counts as checked once Wikidata confirms the item, or the editor chose it from the candidates (Find authority)
		var verified = T.verifiedRefs || {}, refs = uniqOf([].concat.apply([], entities(work).map(function(e) { return (e.ref || '').split(/\s+/); })).filter(function(r) { return r && r.charAt(0) !== '#'; }));
		var unchecked = refs.filter(function(r) { var q = /(Q\d+)\b/.exec(r); return !verified[r] && !(q && /wikidata/.test(r) && wd[q[1]]); });
		if (unchecked.length) add('info', 'ref_unchecked', unchecked.length + ' of ' + refs.length + ' authority link' + (refs.length > 1 ? 's' : '') + ' not yet checked against the authority (a model can write an id that does not exist, or the wrong person’s): '
			+ unchecked.slice(0, 6).join(', ') + (unchecked.length > 6 ? ' …' : '') + '. Use Look up Wikidata links, or Find authority to choose from real candidates.', unchecked.slice(0, 6).map(function(r) { return { label: r.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40), find: r }; }));
		else if (refs.length) add('ok', 'ref_unchecked', 'Every authority link (' + refs.length + ') was confirmed by the authority or chosen from its candidates.');
		if (en.offices.length) add('warn', 'office_as_person', 'Titles or offices tagged as persons: ' + en.offices.slice(0, 6).join(', ') + '. Tag a title <roleName> (inside the <persName> it belongs to), or leave it untagged.',
			en.offices.map(function(w) { return { label: w, find: w }; }));
		if (en.punct.length) add('warn', 'entity_punct', 'Punctuation inside a name tag: ' + en.punct.slice(0, 8).map(function(p) { return '“' + p + '”'; }).join(', ') + '. Put commas and stops after the closing tag.',
			en.punct.map(function(p) { return { label: p, find: p }; }));
		if (en.split.length) add('warn', 'entity_split', 'One name split over adjacent tags: ' + en.split.slice(0, 6).join('; ') + '. Tag a whole name once (<persName><forename>…</forename> <surname>…</surname></persName>).',
			en.split.map(function(p) { return { label: p, find: p.split(' + ')[1] }; }));
		if (en.count && !en.untagged.length && !kn.length && !en.badRefs.length && !en.conflicting.length && !en.offices.length && !en.punct.length && !en.split.length)
			add('ok', 'entities', en.count + ' tag(s) on ' + en.distinct + ' distinct name(s). Every capitalised word not at a sentence start is tagged, and every link has a recognised form (the form only; use Look up Wikidata links to check the items exist).');
	};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
