/*
	edition/tei-assemble.js - assembling the edition: provenance/revisionDesc, indexes, publication, OPM export, run report.
	Split from tei.js in the Phase B modularization: blocks moved verbatim;
	cross-part calls go through late(). Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, INFO = E.INFO;   // constants, from parts loaded earlier
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var parseJSON = late('parseJSON'), check = late('check'),
		approved = late('approved'), approvedWork = late('approvedWork'), advance = late('advance'),
		splice = late('splice'), progress = late('progress'), spend = late('spend'), edited = late('edited'),
		markNeedsReview = late('markNeedsReview'), layoutFormat = late('layoutFormat'), layoutTEI = late('layoutTEI'),
		translations = late('translations'), isAlpheios = late('isAlpheios'), readAlpheios = late('readAlpheios'),
		isUgarit = late('isUgarit'), readUgarit = late('readUgarit'), isWebAnnotations = late('isWebAnnotations'),
		readWebAnnotations = late('readWebAnnotations'), isHypothesis = late('isHypothesis'),
		readHypothesis = late('readHypothesis'), anchorQuotes = late('anchorQuotes');
	var oddModels = late('oddModels'), attr = late('attr'), xmlEsc = late('xmlEsc'), plainText = late('plainText');

	function edition(project) {
		var w = approvedWork(project, 'assemble');
		if (!w) return null;
		var x = splice(w, project);
		// the project's editors and what each is responsible for
		var head = (/<teiHeader\b[\s\S]*?<\/teiHeader>/.exec(x) || [''])[0], team = E.teamResp(project, head) + E.suggestionResp(project);
		if (team) x = x.replace(/<\/titleStmt>/, function() { return team + '</titleStmt>'; });
		// provenance: one <change> per approved cycle, unless the edition has its own
		if (!/<revisionDesc\b/.test(x)) { var rd = revisionDesc(project); if (rd) x = x.replace(/<\/teiHeader>/, rd + '</teiHeader>'); }
		var gl = E.glossStandOff(project);
		if (gl) x = x.replace(/<text\b/, function(m) { return gl + m; });
		x = E.addSenseList(E.addReferences(x, project), project);
		return '<?xml version="1.0" encoding="UTF-8"?>\n' + x;
	}

	/*
		Who or what made each approved cycle, when, and how much the editor
		changed before approving: the record that answers "how was this made".
	*/
	/*
		What kind of version a cycle is (FromThePage's AI-tagged versions, C5):
		editor (written by a person), model-draft (a model's text a person approved
		as it was), model-draft-edited (a person changed it before approving),
		machine-approved (Autopilot approved it; no person has checked it),
		pasted (a reply pasted in by hand), draft (not yet approved).
	*/

	var KIND_LABEL = { editor: 'written by a person', 'model-draft': 'model draft, approved by a person as drafted', 'model-draft-edited': 'model draft, edited by a person',
		'machine-approved': 'model draft, machine-approved, not reviewed', pasted: 'pasted reply, approved by a person', draft: 'model draft, not yet approved' };

	function cycleKind(c) {
		var k = c.self ? 'editor' : !c.approved ? 'draft' : c.autopilot ? 'machine-approved' : !c.model ? (c.response ? 'pasted' : 'editor')
			: (c.change && c.change.all != null ? c.change.all > 0 : c.blocks && c.curated && E.curatedChanged ? E.curatedChanged(c) : false) ? 'model-draft-edited' : 'model-draft';
		return { kind: k, label: KIND_LABEL[k] };
	}

	function provenance(project) {
		var out = [];
		STAGES.forEach(function(s) {
			var ph = project.phases[s];
			(ph && ph.cycles || []).forEach(function(c) {
				if (!c.approved) return;
				var rate = c.change && c.change.all != null ? c.change.all : null;
				out.push({ stage: s, label: (INFO[s] || {}).label || s, cycle: c.n, when: c.approved,
					by: c.autopilot ? 'machine-approved by Autopilot (' + c.autopilot + '), not reviewed' : c.self ? 'written by ' + (c.by || 'the editor') : c.model ? 'drafted by ' + c.model : c.response ? 'pasted by hand' : (c.by ? 'by ' + c.by : 'by the editor'),
					changed: rate, kind: cycleKind(c).kind });
			});
		});
		return out.sort(function(a, b) { return a.when < b.when ? -1 : a.when > b.when ? 1 : 0; });
	}

	function revisionDesc(project) {
		var p = provenance(project);
		var out = p.map(function(c) {
			return '<change when="' + xmlEsc(c.when.slice(0, 10)) + '" n="' + xmlEsc(c.stage) + '" type="' + c.kind + '"' + (c.kind === 'machine-approved' ? ' status="unreviewed"' : '') + '>' + xmlEsc(c.label + ', cycle ' + c.cycle + ': ' + c.by + (c.changed != null ? '; the editor changed ' + Math.round(c.changed * 100) + '% before approving' : '') + '.') + '</change>';
		}).join('');
		// phase-level summary: models, cycle counts, sent-back
		// rounds and curator edits per phase, from the same report the
		// "How this edition was made" page renders — recorded in the TEI
		// header itself, beyond the per-cycle changes above
		var rep = null;
		try { rep = report(project); } catch (e) { rep = null; }
		if (rep) rep.phases.forEach(function(ph) {
			if (!ph.drafts) return;
			var bits = [ph.label + ': ' + ph.drafts + ' draft cycle(s)'];
			if (ph.models.length) bits.push('models: ' + ph.models.join(', '));
			if (ph.families && ph.families.length) bits.push('model families: ' + ph.families.join(', '));
			if (ph.sentBack && ph.sentBack.length) bits.push(ph.sentBack.length + ' sent back for redraft');
			if (ph.edited && ph.edited.of) bits.push('the editor changed ' + Math.round(ph.edited.share * 100) + '% of the final draft');
			bits.push('status ' + ph.status);
			var lastWhen = '';
			p.forEach(function(c) { if (c.stage === ph.stage && c.when > lastWhen) lastWhen = c.when.slice(0, 10); });
			out += '<change type="provenance-summary" n="' + xmlEsc(ph.stage) + '"' + (lastWhen ? ' when="' + xmlEsc(lastWhen) + '"' : '') + '>' + xmlEsc(bits.join('; ') + '.') + '</change>';
		});
		if (!out) return '';
		return '<revisionDesc>' + out + '</revisionDesc>';
	}

	/*
		The edition as published: the assembled TEI with the Publish phase's
		front matter, and that phase's settings. Pass the blocks being curated
		to preview them before approval.
	*/
	/*
		Back-matter indexes: passages cited by
		Parallels and Commentary, and words by lemma from Annotate. The site
		shows them as indexes.html; publication() writes them into <back>
		as <div type="index">, so Word, LaTeX and the TEI carry them too.
		SETTINGS.indexes, when given, chooses which ("locorum", "verborum").
	*/
	function indexLocorum(project) {
		if (!project) return [];
		var by = {}, order = [];
		['parallels', 'commentary'].forEach(function(stage) {
			var w = approvedWork(project, stage) || '';
			var put = function(cRef, target, kind) {
				var e = by[cRef];
				if (!e) { e = by[cRef] = { cRef: cRef, places: [] }; order.push(cRef); }
				if (!e.places.some(function(p) { return p.stage === stage && p.target === target; })) e.places.push(kind ? { stage: stage, target: target, kind: kind } : { stage: stage, target: target });
			};
			var rest = w.replace(/<note\b([^>]*)>([\s\S]*?)<\/note>/g, function(m, a, body) {
				var t = (/\btarget="([^"]*)"/.exec(a) || [])[1] || '';
				t = t.split(/\s+/).map(function(x) { return x.replace(/^#/, ''); }).join(' ');
				var kind = stage === 'parallels' ? (E.parallelNotes('<note' + a + '></note>')[0] || {}).kind : '';
				body.replace(/<ref\b[^>]*\bcRef="([^"]+)"/g, function(r, c) { put(c, t, kind); return r; });
				return '';
			});
			rest.replace(/<ref\b[^>]*\bcRef="([^"]+)"/g, function(r, c) { put(c, ''); return r; });
		});
		var books = typeof T3TOOLS !== 'undefined' && T3TOOLS.refBookOrder || [];
		var key = function(c) {
			var m = /^(\S+)\s+(\d+)(?::(\d+))?/.exec(c) || [], b = books.indexOf(m[1]);
			return [b < 0 ? books.length : b, m[1] || c, +(m[2] || 0), +(m[3] || 0)];
		};
		return order.map(function(c) { return by[c]; }).sort(function(a, b) {
			var x = key(a.cRef), y = key(b.cRef);
			for (var i = 0; i < 4; i++) if (x[i] !== y[i]) return typeof x[i] === 'number' ? x[i] - y[i] : String(x[i]).localeCompare(String(y[i]));
			return a.cRef.localeCompare(b.cRef);
		});
	}

	/*
		One form of a word, its markup still inside (as oneForm in tools/core.js). Read once, never run
		together: of a <choice> the edition's form (expan, reg, corr) or, with
		ms, the manuscript's (abbr, orig, sic); of an <app> its lemma; no
		<note>; and struck-out letters only in the manuscript's form.
	*/
	function oneForm(inner, ms) {
		var s = String(inner || '').replace(/<note\b[^>]*?(?:\/>|>[\s\S]*?<\/note>)/g, ''), was;
		var part = function(b, names) {
			for (var i = 0; i < names.length; i++) {
				var m = new RegExp('<' + names[i] + '\\b[^>]*?(?:/>|>([\\s\\S]*?)</' + names[i] + '>)').exec(b);
				if (m) return m[1] || '';
			}
			return b;
		};
		var ed = ['expan', 'reg', 'corr'], wit = ['abbr', 'orig', 'sic'], order = ms ? wit.concat(ed) : ed.concat(wit);
		do {	// innermost first, as one may stand inside another
			was = s;
			s = s.replace(/<(choice|app)\b[^>]*>((?:(?!<(?:choice|app)\b)[\s\S])*?)<\/\1>/g, function(m, el, b) { return part(b, el === 'app' ? ['lem', 'rdg'] : order); });
		} while (s !== was);
		return ms ? s : s.replace(/<del\b[^>]*?(?:\/>|>[\s\S]*?<\/del>)/g, '');
	}

	function indexVerborum(project) {
		if (!project) return [];
		var w = approvedWork(project, 'entities') || approvedWork(project, 'annotate') || '';
		var by = {}, plain = function(t) { return String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); };
		var units = [], ur = /<(ab|l|seg)\b[^>]*\bn="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g, m;
		while ((m = ur.exec(w))) units.push({ n: m[2], body: m[3] });
		if (!units.length) units.push({ n: '', body: w });
		units.forEach(function(u) {
			var wr = /<w\b([^>]*)>([\s\S]*?)<\/w>/g, x;
			while ((x = wr.exec(u.body))) {
				var lem = (/\blemma="([^"]+)"/.exec(x[1]) || [])[1];
				if (!lem) continue;
				var e = by[lem] || (by[lem] = { lemma: lem, forms: [], refs: [], count: 0 }), f = plain(oneForm(x[2]));
				e.count++;
				if (f && e.forms.indexOf(f) < 0) e.forms.push(f);
				if (u.n && e.refs.indexOf(u.n) < 0) e.refs.push(u.n);
			}
		});
		return Object.keys(by).map(function(k) { return by[k]; }).sort(function(a, b) { return a.lemma.localeCompare(b.lemma); });
	}

	function indexDivs(project, settings) {
		var want = Array.isArray(settings && settings.indexes) ? settings.indexes : ['locorum', 'verborum'], out = '';
		var ptrs = function(ts) { return ts.map(function(t) { return /^[\w.-]+$/.test(t) ? '<ref target="#' + xmlEsc(t) + '">' + xmlEsc(t) + '</ref>' : xmlEsc(t); }).join(', '); };
		var loc = want.indexOf('locorum') >= 0 ? indexLocorum(project) : [];
		if (loc.length) out += '<div type="index" subtype="locorum"><head>Index of passages cited</head><list>' + loc.map(function(e) {
			var ts = e.places.map(function(p) { return p.target; }).filter(function(t, i, l) { return t && l.indexOf(t) === i; });
			return '<item><ref cRef="' + xmlEsc(e.cRef) + '">' + xmlEsc(e.cRef) + '</ref>' + (ts.length ? ': ' + ptrs(ts) : '') + '</item>';
		}).join('') + '</list></div>';
		var verb = want.indexOf('verborum') >= 0 ? indexVerborum(project) : [];
		if (verb.length) out += '<div type="index" subtype="verborum"><head>Index of words</head><list>' + verb.map(function(e) {
			var forms = e.forms.filter(function(f) { return f !== e.lemma; });
			return '<item><term>' + xmlEsc(e.lemma) + '</term>' + (forms.length ? ' (' + forms.map(xmlEsc).join(', ') + ')' : '') + (e.refs.length ? ': ' + e.refs.map(xmlEsc).join(', ') : '') + '</item>';
		}).join('') + '</list></div>';
		return out;
	}

	function publication(project, blocks) {
		var x = edition(project);
		if (!x) return null;
		var b = blocks || approved(project, 'publish') || {};
		var settings = {};
		try { if (b.SETTINGS) settings = parseJSON(b.SETTINGS, 'object'); } catch (e) {}
		var front = (b.WORK || '').trim();
		if (front && /<front\b/.test(front) && !/<front\b/.test(x)) x = x.replace(/(<text\b[^>]*>)/, '$1' + front);
		var idx = /<div\b[^>]*type="index"/.test(x) ? '' : indexDivs(project, settings);
		if (idx) x = /<\/back>/.test(x) ? x.replace(/<\/back>/, idx + '</back>') : x.replace(/<\/text>/, '<back>' + idx + '</back></text>');
		if (E.markUnreviewed) x = E.markUnreviewed(x, project);
		return { xml: x, settings: settings, odd: approvedWork(project, 'odd') || '' };
	}

	/*
		The approved edition as a project for e-editiones' Open Processing Model
		(opm, https://opm.e-editiones.org), which renders TEI through the TEI
		Processing Model into a static site, EPUB, Word or PDF. THREAD3 writes
		the files only; opm runs apart (AGPL, Python).
		- odd/thread3.odd: display rules (<model>s) for the markup of a THREAD3
		  edition that opm's packaged teipublisher.odd leaves out (pc, abbr, am,
		  expan, ex, reg, milestone, g, the bibliography), on top of that ODD.
		- data/registers/: the edition's <listPerson> and <listPlace> as opm's
		  registers profile wants them; names point at them by @key.
		- <pb facs>: the page image's address (its IIIF image service when it
		  has one), for the iiif profile's viewer, instead of a material path.
	*/

	var OPM_ODD = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<TEI xmlns="http://www.tei-c.org/ns/1.0" xmlns:pb="http://teipublisher.com/1.0" xml:lang="en">',
		'<teiHeader><fileDesc><titleStmt><title>THREAD3 edition display rules for opm</title></titleStmt>',
		'<publicationStmt><p>Written by THREAD3 (MIT). Builds on opm\'s packaged teipublisher.odd.</p></publicationStmt>',
		'<sourceDesc><p>Born digital.</p></sourceDesc></fileDesc></teiHeader>',
		'<text><body>',
		'<schemaSpec start="TEI" ident="thread3" source="teipublisher.odd">',
		// a choice shows the editor's reading, with the manuscript's in a popover
		'<elementSpec ident="choice" mode="change">',
		'<model output="plain" behaviour="inline"><param name="content" value="(corr, expan, reg)[1]"/></model>',
		'<model predicate="(sic or abbr or orig) and (corr or expan or reg) and not($parameters?mode = (\'print\'))" behaviour="alternate" cssClass="t3-choice">',
		'<param name="default" value="(corr, expan, reg)[1]"/><param name="alternate" value="(sic, abbr, orig)[1]"/></model>',
		'<model behaviour="inline"><param name="content" value="(corr, expan, reg, *)[1]"/></model>',
		'</elementSpec>',
		'<elementSpec ident="abbr" mode="change"><model behaviour="inline" cssClass="t3-abbr"/></elementSpec>',
		'<elementSpec ident="am" mode="change"><model behaviour="inline" cssClass="t3-am"/></elementSpec>',
		'<elementSpec ident="expan" mode="change"><model behaviour="inline"/></elementSpec>',
		// supplied letters of an expansion, in parentheses as Leiden has them
		'<elementSpec ident="ex" mode="change"><model output="plain" behaviour="inline"/><model behaviour="inline" cssClass="t3-ex"><param name="content" value="\'(\' || string(.) || \')\'"/></model></elementSpec>',
		'<elementSpec ident="reg" mode="change"><model behaviour="inline"/></elementSpec>',
		'<elementSpec ident="orig" mode="change"><model behaviour="inline"/></elementSpec>',
		'<elementSpec ident="pc" mode="change"><model behaviour="inline" cssClass="t3-pc"/></elementSpec>',
		// a verse number where the verse begins
		'<elementSpec ident="milestone" mode="change">',
		'<model output="plain" behaviour="omit"/>',
		'<model predicate="@n" behaviour="inline" cssClass="t3-milestone"><param name="content" value="string(@n)"/>',
		'<outputRendition>font-size: 0.7em; vertical-align: super; color: #8a6d3b; margin: 0 0.25em; font-family: sans-serif;</outputRendition></model>',
		'<model behaviour="omit"/>',
		'</elementSpec>',
		// a scribal sign with no character of its own: its name, as THREAD3\'s reading edition shows it
		'<elementSpec ident="g" mode="change">',
		'<model predicate="@type and not(normalize-space(.))" behaviour="inline" cssClass="t3-g"><param name="content" value="\'[\' || @type || \']\'"/>',
		'<outputRendition>font-size: 0.75em; color: #777; font-family: sans-serif;</outputRendition></model>',
		'<model behaviour="inline"/>',
		'</elementSpec>',
		'<elementSpec ident="listBibl" mode="change"><model predicate="head" behaviour="block"/><model behaviour="list"/></elementSpec>',
		'<elementSpec ident="bibl" mode="change"><model predicate="parent::listBibl" behaviour="listItem"/><model behaviour="inline"/></elementSpec>',
		// the edition's own lists of people and places: shown from registers/ instead (the register files have no <div>)
		'<elementSpec ident="listPerson" mode="change"><model predicate="ancestor::div" behaviour="omit"/><model behaviour="block"/></elementSpec>',
		'<elementSpec ident="listPlace" mode="change"><model predicate="ancestor::div" behaviour="omit"/><model behaviour="block"/></elementSpec>',
		'<elementSpec ident="name" mode="change"><model behaviour="inline"/></elementSpec>',
		'</schemaSpec>',
		'</body></text></TEI>', ''
	].join('\n');

	function opmProject(project) {
		var pub = publication(project);
		if (!pub) return null;
		var q = function(s) { return '"' + String(s || '').replace(/[\\"]/g, '\\$&').replace(/\s+/g, ' ').trim() + '"'; };
		var it = project.item || {}, name = it.title || [it.witness, it.section].filter(Boolean).join(' — ') || 'THREAD3 edition';
		var lang = (/<text\b[^>]*\bxml:lang="([^"]+)"/.exec(pub.xml) || /\bxml:lang="([^"]+)"/.exec(pub.xml) || [])[1] || 'en';
		var xml = pub.xml;
		// page images: the IIIF image service (…/full/…/0/default.jpg → its base) or the image's own address
		var images = {}, iiif = false;
		((project && project.materials) || []).forEach(function(m) {
			(m.images || []).forEach(function(im) { if (im.url && /^https?:/.test(im.url)) images[m.id + '/' + im.name] = im.url; });
		});
		xml = xml.replace(/(<pb\b[^>]*\bfacs=")([^"]*)"/g, function(all, head, f) {
			var url = images[f];
			if (!url) return all;
			var svc = /^(https?:\/\/.*)\/full\/[^/]+\/\d+\/default\.(?:jpg|png)$/.exec(url);
			if (svc) iiif = true;
			return head + xmlEsc(svc ? svc[1] : url) + '"';
		});
		// names point at register entries by @key, which opm's id() lookup reads (a ref="#x" is not an id)
		xml = xml.replace(/<(persName|placeName|rs)\b([^>]*?)\sref="#([^"\s]+)"([^>]*)>/g, function(all, el, a, id, b) {
			return /\skey="/.test(a + b) ? all : '<' + el + a + ' ref="#' + id + '" key="' + id + '"' + b + '>';
		});
		// teipublisher.odd finds each register by the id of its list: pb-persons, pb-places
		var register = function(tag, id) {
			var m = new RegExp('<' + tag + '\\b[\\s\\S]*?</' + tag + '>').exec(xml);
			if (m) m = [m[0].replace(new RegExp('^<' + tag + '\\b(?![^>]*xml:id=)'), '<' + tag + ' xml:id="' + id + '"')
				// it shows an entry by its first name of @type main: mark it so, keeping any other type as @subtype
				.replace(/(<(person|place)\b[^>]*>\s*)<(persName|placeName)\b([^>]*)>/g, function(all, open, e, nm, at) {
					if (/\stype="main"/.test(at)) return all;
					var t = /\stype="([^"]*)"/.exec(at);
					at = at.replace(/\stype="[^"]*"/, '');
					return open + '<' + nm + ' type="main"' + (t && !/\ssubtype="/.test(at) ? ' subtype="' + t[1] + '"' : '') + at + '>';
				})];
			return m ? '<?xml version="1.0" encoding="UTF-8"?>\n<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>' + xmlEsc(name) + '</title></titleStmt>' +
				'<publicationStmt><p>From the THREAD3 edition.</p></publicationStmt><sourceDesc><p>data/edition.xml</p></sourceDesc></fileDesc></teiHeader>\n<text><body>\n' + m[0] + '\n</body></text></TEI>\n' : null;
		};
		var persons = register('listPerson', 'pb-persons'), places = register('listPlace', 'pb-places');
		var regs = [persons && 'data/registers/persons.xml', places && 'data/registers/places.xml'].filter(Boolean);
		var profiles = (regs.length ? ['registers'] : []).concat(iiif ? ['iiif'] : []);
		// the edition's own display models (its approved ODD) replace THREAD3's for the same element
		var own = oddModels(pub.odd), opmOdd = OPM_ODD;
		Object.keys(own).forEach(function(el) {
			opmOdd = opmOdd.replace(new RegExp('<elementSpec ident="' + el + '"[^>]*>[\\s\\S]*?<\\/elementSpec>'), '');
			opmOdd = opmOdd.replace('</schemaSpec>', '<!-- from the edition\'s ODD --> ' + own[el].spec + '\n</schemaSpec>');
		});
		var files = {
			'data/edition.xml': xml,
			'odd/thread3.odd': opmOdd,
			'templates/edition.html.tpl': '[# THREAD3 edition page: the transformed section in the opm layout, with the profiles\' columns. #]\n---json\n{\n  "templating": { "extends": "opm/layout.html.tpl" }\n}\n---\n',
			'opm.toml': '# Written by THREAD3 for opm (Open Processing Model, https://opm.e-editiones.org).\n' +
				'[project]\nprofiles = [' + profiles.map(q).join(', ') + ']\n\n' +
				'[transform]\n# THREAD3\'s display rules, on top of opm\'s packaged teipublisher.odd\nodd = "odd/thread3.odd"\n\n' +
				(regs.length ? '[transform.namespaces]\nglobal = "http://teipublisher.com/global"\n\n[transform.variables.global]\nregister-root = "urn:registers"\ndata-default = "urn:edition"\n\n' +
					'[[transform.collections]]\nuri = "urn:registers"\ndocuments = [' + regs.map(q).join(', ') + ']\n\n' +
					'[[transform.collections]]\n# the documents a register entry\'s page lists as mentioning it\nuri = "urn:edition"\ndocuments = ["data/edition.xml"]\n\n' : '') +
				'[transform.web]\nwebcomponents = true\n\n' +
				'[chunking]\n# the section on one page; the facsimile turns at each <pb>. (Not the tei_pb_chunks selector:\n# opm 0.11 hands a run\'s selector to the register pages too, and they come out empty.)\nxpath = "//text"\noutput_dir = "site"\n# without a page template opm 0.11 writes the chunk as bare HTML, without the layout or the profiles\' columns\ntemplate = "templates/edition.html.tpl"\n' +
				(iiif ? '# teipublisher.odd links each <pb facs> to the pb-facsimile viewer\nparameters = { iiif-viewer = "pb-facsimile" }\n' : '') + '\n' +
				'[context]\nsite_name = ' + q(name) + '\ndescription = ' + q([it.witness, it.section].filter(Boolean).join(', ')) + '\nlang = ' + q(lang) + '\n' +
				(regs.length ? '\n[context.menu]\nitems = [\n\t{ label = "Edition", url = "edition.xml/001.html" },\n' + (persons ? '\t{ label = "People", url = "people/index.html" },\n' : '') + (places ? '\t{ label = "Places", url = "places/index.html" },\n' : '') + ']\n' : '') +
				(iiif ? '\n[context.features.iiif]\n# <pb facs> holds each page\'s full IIIF image address\nviewer = "pb-facsimile"\nbase_uri = ""\nlabel = "Facsimile"\n' : ''),
			'README.md': '# ' + name + ' — opm project\n\nThe approved THREAD3 edition (`data/edition.xml`), ready for the Open Processing Model (Python 3.12+):\n\n' +
				'```bash\npip install open-processing-model\nopm transform data/edition.xml --preview              # HTML in the browser\n' +
				'opm transform data/edition.xml -t epub -o edition.epub\nopm transform data/edition.xml -t docx -o edition.docx\n' +
				'opm transform data/edition.xml -t typst -o edition.pdf   # needs typst 0.12 or newer\n' +
				'opm chunk data/edition.xml --force --preview             # a static site in site/, with register pages\n```\n\n' +
				'`odd/thread3.odd` holds THREAD3\'s display rules on top of opm\'s packaged `teipublisher.odd`; `opm odd coverage data/edition.xml` lists any element still without one. ' +
				(regs.length ? 'People and places are in `data/registers/` for the registers profile (a column beside the text, and browse pages); names point at them by `@key`. ' : '') +
				(iiif ? 'Each `<pb facs>` holds the page\'s IIIF image address, for the iiif profile\'s facsimile viewer. ' : '') +
				(pub.odd ? 'The edition\'s schema ODD from THREAD3 is in `odd/edition-schema.odd`; it constrains the markup but has no display rules. ' : '') +
				'`display-rules.md` lists each element the text uses and how THREAD3 and this ODD show it. Text marked unreviewed in THREAD3 keeps its marking in the TEI.\n'
		};
		// the display-rule page: each element used, THREAD3's display, and THREAD3's opm rule where it has one
		var pubNS = typeof T3PUB !== 'undefined' ? T3PUB : typeof require === 'function' ? (function() { try { return require('../thread3-publish.js'); } catch (e) { return null; } })() : null;
		if (pubNS && pubNS.displayRulesMarkdown) {
			var opmRules = {};
			opmOdd.replace(/<elementSpec ident="([\w:.-]+)"[^>]*>([\s\S]*?)<\/elementSpec>/g, function(all, el, body) {
				var bs = []; body.replace(/behaviour="([\w-]+)"/g, function(a, b) { if (bs.indexOf(b) < 0) bs.push(b); });
				opmRules[el] = bs.join(', ') || 'changed';
			});
			files['display-rules.md'] = pubNS.displayRulesMarkdown(xml, opmRules, name + ': display rules', own);
		}
		if (persons) files['data/registers/persons.xml'] = persons;
		if (places) files['data/registers/places.xml'] = places;
		if (pub.odd) files['odd/edition-schema.odd'] = pub.odd;
		return files;
	}

	// propagate @lemma, @pos and @msd from approved Annotate <w xml:id="…"> onto downstream Entities <w xml:id="…">
	function syncWordAttrs(sourceXml, targetXml) {
		var byId = {};
		String(sourceXml || '').replace(/<w\b([^>]*)>/g, function(m, a) {
			var id = attr(a, 'xml:id');
			if (!id) return m;
			byId[id] = { lemma: attr(a, 'lemma'), pos: attr(a, 'pos'), msd: attr(a, 'msd') };
			return m;
		});
		var updated = 0;
		var out = String(targetXml || '').replace(/<w\b([^>]*)>/g, function(m, a) {
			var id = attr(a, 'xml:id'), src = id && byId[id];
			if (!src) return m;
			var next = a, changed = false;
			['lemma', 'pos', 'msd'].forEach(function(k) {
				if (src[k] == null) return;
				var cur = attr(next, k);
				if (cur === src[k]) return;
				var re = new RegExp('(\\s' + k + '=")[^"]*(")');
				next = re.test(next) ? next.replace(re, '$1' + xmlEsc(src[k]) + '$2') : next + ' ' + k + '="' + xmlEsc(src[k]) + '"';
				changed = true;
			});
			if (changed) updated++;
			return '<w' + next + '>';
		});
		return { xml: out, updated: updated };
	}

	// Regex or XPath search over a TEI fragment (Varians-style curation search)
	/*
		A1: the same search over every phase's text (the draft being curated,
		else the approved text), with the page each hit falls on.
	*/
	/*
		C2: an index of names and places (FromThePage's subject index), from
		the Entities phase: each entity once, its authority, the spellings
		the text uses, and the pages it occurs on.
	*/
	// a name as it is read: the expansion or correction and not both, and no gaps where a tag divides a word
	function nameText(x) {
		return plainText(String(x || '').replace(/<note\b[\s\S]*?<\/note>/g, ' ')
			.replace(/<choice\b[^>]*>([\s\S]*?)<\/choice>/g, function(all, c) { return /<(expan|reg|corr)\b/.test(c) ? c.replace(/<(abbr|orig|sic)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/>\s+</g, '><') : all; })
			.replace(/<\/(w|forename|surname|roleName|addName|genName|nameLink)>/g, ' ').replace(/<(?:lb|pb|cb)\b[^>]*\bbreak="no"[^>]*>/g, '').replace(/<(?:lb|pb|cb)\b[^>]*>/g, ' ').replace(/<[^>]+>/g, ''));
	}
	function nameIndex(project) {
		var w = approvedWork(project, 'entities') || '', ents = {}, order = [];
		var reL = /<(person|place|org|object)\b([^>]*\bxml:id="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g, m;
		while ((m = reL.exec(w))) {
			var body = m[4], nm = /<(persName|placeName|orgName|objectName|name)\b[^>]*>([\s\S]*?)<\/\1>/.exec(body);
			var auth = [], ra = /<idno\b[^>]*>([\s\S]*?)<\/idno>/g, a; while ((a = ra.exec(body))) auth.push(plainText(a[1]));
			var ref = /\bref="([^"]+)"/.exec(m[2]) || /\bsameAs="(\w+:[^"]+)"/.exec(m[2]); if (ref) auth = ref[1].split(/\s+/).concat(auth);
			ents[m[3]] = { id: m[3], type: m[1], name: nm ? nameText(nm[2]) : m[3], authority: auth.filter(function(x, i, l) { return x && l.indexOf(x) === i; }), forms: [], pages: [] };
			order.push(m[3]);
		}
		var text = w.replace(/<(listPerson|listPlace|listOrg|listObject)\b[\s\S]*?<\/\1>/g, ''), page = '', reT = /<pb\b[^>]*\bn="([^"]*)"[^>]*>|<(persName|placeName|orgName|name)\b([^>]*)>([\s\S]*?)<\/\2>/g;
		while ((m = reT.exec(text))) {
			if (m[1] != null) { page = m[1]; continue; }
			var r = /\bref="#?([^"\s]+)/.exec(m[3]); if (!r) continue;
			var e = ents[r[1]];
			if (!e) { e = ents[r[1]] = { id: r[1], type: m[2] === 'placeName' ? 'place' : m[2] === 'orgName' ? 'org' : 'person', name: nameText(m[4]), authority: [], forms: [], pages: [] }; order.push(r[1]); }
			var f = nameText(m[4]); if (f && e.forms.indexOf(f) < 0) e.forms.push(f);
			if (page && e.pages.indexOf(page) < 0) e.pages.push(page);
		}
		return order.map(function(id) { return ents[id]; }).sort(function(a, b) { return a.type === b.type ? a.name.localeCompare(b.name) : a.type < b.type ? -1 : 1; });
	}

	function nameIndexCSV(project) {
		var q = function(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
		return ['id,type,name,authority,forms,pages'].concat(nameIndex(project).map(function(e) {
			return [e.id, e.type, e.name, e.authority.join(' '), e.forms.join('; '), e.pages.join('; ')].map(q).join(',');
		})).join('\n') + '\n';
	}

	function nameIndexTEI(project) {
		var x = nameIndex(project), lists = { person: [], place: [], org: [], object: [] }, el = { person: 'persName', place: 'placeName', org: 'orgName', object: 'objectName' };
		x.forEach(function(e) {
			var t = lists[e.type] ? e.type : 'person';
			lists[t].push('<' + t + ' xml:id="' + xmlEsc(e.id) + '"><' + el[t] + '>' + xmlEsc(e.name) + '</' + el[t] + '>'
				+ e.forms.filter(function(f) { return f !== e.name; }).map(function(f) { return '<' + el[t] + ' type="variant">' + xmlEsc(f) + '</' + el[t] + '>'; }).join('')
				+ e.authority.map(function(a) { return '<idno type="URI">' + xmlEsc(a) + '</idno>'; }).join('') + '</' + t + '>');
		});
		var tag = { person: 'listPerson', place: 'listPlace', org: 'listOrg', object: 'listObject' };
		return Object.keys(lists).filter(function(t) { return lists[t].length; }).map(function(t) { return '<' + tag[t] + '>' + lists[t].join('') + '</' + tag[t] + '>'; }).join('\n');
	}

	/*
		What happened in each phase, for the project report: drafts, model,
		time and cost, what the checks raised, what was sent back, how much the
		editor changed before approving.
	*/
	function report(project) {
		var sp = spend(project);
		var phases = STAGES.map(function(s) {
			var ph = project.phases[s], cs = (ph.cycles || []).filter(function(c) { return c.response || c.blocks; });
			var last = cs[cs.length - 1] || null;
			var levels = { error: 0, warn: 0, ok: 0 };
			var raised = {};
			cs.forEach(function(c) { (c.checks || []).forEach(function(k) { if (k.level !== 'ok') raised[k.code] = (raised[k.code] || 0) + 1; }); });
			(last && last.checks || []).forEach(function(k) { levels[k.level] = (levels[k.level] || 0) + 1; });
			var t0 = cs.length && cs[0].started, t1 = last && (last.approved || last.drafted);
			var ed = last && last.blocks && last.curated ? edited(last.blocks.WORK, last.curated.WORK) : null;
			// each model draft scored against the approved text (C3); only once there is one
			var fin = ph.status === 'approved' && last && last.curated && last.curated.WORK;
			var scores = fin && !/^(orient|plan|odd|catalogue|layout|publish)$/.test(s) ? cs.filter(function(c) { return c.blocks && c.blocks.WORK && c.model; }).map(function(c) {
				var sc = late('draftScore')(c.blocks.WORK, fin); return sc && { n: c.n, model: c.model, cer: sc.cer, wer: sc.wer, chars: sc.chars };
			}).filter(Boolean) : [];
			return {
				stage: s, label: INFO[s].label, status: ph.status, skipReason: ph.skipReason || '',
				drafts: cs.length,
				models: cs.map(function(c) { return c.model || (c.response ? 'by hand' : ''); }).filter(function(m, i, a) { return m && a.indexOf(m) === i; }),
				families: cs.map(function(c) { return c.model && E.family ? E.family(c.model) : ''; }).filter(function(m, i, a) { return m && a.indexOf(m) === i; }),
				cls: E.taskClass ? E.taskClass(project, s) : '', tier: E.modelFor ? E.modelFor(project, s, '').tier : '',
				escalated: (project.autopilotLog || []).some(function(x) { return x.kind === 'escalation' && x.phase === s; }),
				modelMs: cs.reduce(function(n, c) { return n + (+c.ms || 0); }, 0),
				span: t0 && t1 ? Date.parse(t1) - Date.parse(t0) : null,
				tokens: sp.byPhase[s].tokens, cost: sp.byPhase[s].cost,
				guidance: cs.map(function(c) { return c.guidance; }).concat([ph.draftGuidance]).filter(Boolean).filter(function(g, i, a) { return a.indexOf(g) === i; }),
				sentBack: cs.filter(function(c) { return c.redrafted; }).map(function(c) { return c.feedback || ''; }),
				raised: raised, finalChecks: levels,
				finalProblems: (last && last.checks || []).filter(function(k) { return k.level !== 'ok'; }).map(function(k) { return { level: k.level, code: k.code, msg: k.msg }; }),
				edited: ed, scores: scores,
				axes: (function() { var n = late('axisCounts')([]); cs.forEach(function(c) { var a = late('axisCounts')(c.checks); Object.keys(a).forEach(function(k) { n[k] += a[k]; }); }); return n; })()
			};
		});
		var pr = progress(project);
		return {
			title: project.item && (project.item.title || project.item.witness) || 'Project', witness: project.item && project.item.witness || '',
			section: project.item && project.item.section || '', scope: project.scope || 'full',
			created: project.created || '', updated: project.updated || '', done: pr.done, total: pr.total,
			spend: sp, phases: phases, provenance: provenance(project), axisLabels: E.AXES || [],
			requests: (project.requests || []).length, materials: (project.materials || []).length
		};
	}

	E.indexLocorum = indexLocorum;
	E.indexVerborum = indexVerborum;
	E.indexDivs = indexDivs;
	E.edition = edition;
	E.publication = publication;
	E.opmProject = opmProject;
	E.syncWordAttrs = syncWordAttrs;
	E.provenance = provenance;
	E.cycleKind = cycleKind;
	E.KIND_LABEL = KIND_LABEL;
	E.revisionDesc = revisionDesc;
	E.nameIndex = nameIndex;
	E.nameIndexCSV = nameIndexCSV;
	E.nameIndexTEI = nameIndexTEI;
	E.report = report;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
