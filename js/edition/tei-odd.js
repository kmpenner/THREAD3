/*
	edition/tei-odd.js - The ODD and its modules: module tables, schema narrowing, placement rules, renditions.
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
	var edition = late('edition'), provenance = late('provenance'), revisionDesc = late('revisionDesc'), elements = late('elements');

	// the TEI P5 module of each element THREAD3 editions are likely to use
	var TEI_MODULES = {
		core: 'p foreign emph hi distinct mentioned soCalled gloss term q quote cit said sic corr choice reg orig gap add del unclear name rs email address addrLine street postCode postBox num measure measureGrp unit date time abbr expan ptr ref list item label head headLabel headItem note noteGrp index media graphic binaryObject milestone gb pb lb cb analytic monogr series author editor respStmt resp title meeting imprint publisher biblScope citedRange pubPlace bibl biblStruct listBibl relatedItem l lg sp speaker stage teiCorpus divGen desc textLang ellipsis',
		header: 'teiHeader fileDesc titleStmt sponsor funder principal editionStmt edition extent publicationStmt distributor authority idno availability licence seriesStmt notesStmt sourceDesc biblFull encodingDesc schemaRef projectDesc samplingDecl editorialDecl correction normalization quotation hyphenation segmentation stdVals interpretation punctuation tagsDecl tagUsage namespace rendition styleDefDecl refsDecl citeStructure citeData cRefPattern prefixDef listPrefixDef classDecl taxonomy category catDesc geoDecl unitDecl unitDef appInfo application profileDesc handNote abstract creation langUsage language textClass keywords classCode catRef calendarDesc calendar correspDesc xenoData revisionDesc change scriptNote listChange',
		textstructure: 'TEI text body group floatingText div div1 div2 div3 div4 div5 div6 div7 trailer byline dateline argument epigraph opener closer salute signed postscript titlePage docTitle titlePart docAuthor imprimatur docEdition docImprint docDate front back',
		msdescription: 'msDesc catchwords dimensions dim height depth width heraldry locus locusGrp material objectType origDate origPlace secFol signatures stamp watermark msIdentifier institution repository collection altIdentifier msName colophon explicit filiation finalRubric incipit msContents msItem msItemStruct rubric summary physDesc objectDesc supportDesc support collation foliation condition layoutDesc layout handDesc scriptDesc typeDesc typeNote decoDesc decoNote musicNotation additions bindingDesc binding sealDesc seal accMat history origin provenance acquisition additional adminInfo recordHist source custodialHist custEvent surrogates msPart msFrag',
		transcr: 'facsimile sourceDoc surface surfaceGrp zone path addSpan handShift damage damageSpan delSpan ex fw listTranspose metamark mod redo restore retrace secl space subst substJoin supplied surplus undo line transpose am',
		textcrit: 'app lem rdg rdgGrp witDetail wit listWit witness witStart witEnd lacunaStart lacunaEnd variantEncoding listApp',
		namesdates: 'objectName orgName persName surname forename genName nameLink addName roleName placeName bloc country region settlement district offset geogName geogFeat affiliation age birth death education event faith floruit gender langKnowledge langKnown listOrg listEvent listPerson listPlace listRelation nationality occupation org person personGrp persona residence sex socecStatus state trait location population relation climate terrain object listObject objectIdentifier eventName place',
		linking: 'ab anchor seg link linkGrp join joinGrp alt altGrp timeline when standOff listAnnotation annotation',
		analysis: 'w c pc s cl phr m span spanGrp interp interpGrp',
		figures: 'figure figDesc table row cell formula notatedMusic',
		verse: 'metDecl metSym caesura rhyme',
		gaiji: 'g char glyph charDecl mapping localProp unicodeProp unihanProp'
	};

	var MODULE_OF = {};
	Object.keys(TEI_MODULES).forEach(function(m) { TEI_MODULES[m].split(' ').forEach(function(e) { MODULE_OF[e] = m; }); });

	// what each later phase will need the schema to allow, if the phase is in scope
	var NEEDS = {
		transcribe: 'div ab lb pb hi abbr am gap unclear del add subst note',
		normalize: 'choice abbr expan ex reg orig sic corr',
		catalogue: 'msDesc msIdentifier settlement repository idno msContents msItem physDesc history',
		layout: 'div p list item label measure',
		collate: 'app lem rdg listWit witness',
		apparatus: 'app lem rdg listWit witness',
		// the entity lists the Entities prompt asks for (Armenicus trial, 2026-12)
		entities: 'persName placeName listPerson person listPlace place',
		annotate: 'w pc',
		commentary: 'div note quote',
		// every edition is a TEI document with a header naming who did what
		assemble: 'TEI teiHeader fileDesc titleStmt title respStmt resp name publicationStmt sourceDesc encodingDesc editorialDecl refsDecl schemaRef profileDesc langUsage language listBibl bibl text body',
		// the front matter Publish writes
		publish: 'front div head p quote'
	};

	// the div types each phase writes, which a closed div/@type list must keep
	var DIV_TYPES = {
		layout: 'layout', transcribe: 'edition', normalize: 'edition', translate: 'translation', collate: 'collation',
		constitute: 'constitution', apparatus: 'apparatus', parallels: 'parallels', commentary: 'commentary', assemble: 'introduction sigla'
	};

	// the elements a module brings in, as the ODD writes them
	function oddModules(odd) {
		var attrOf = function(tag, a) { var m = new RegExp('\\s' + a + '="([^"]*)"').exec(tag); return m ? m[1] : null; };
		return (odd.match(/<moduleRef\b[^>]*>/g) || []).map(function(t) {
			return { key: attrOf(t, 'key'), include: (attrOf(t, 'include') || '').split(/\s+/).filter(Boolean), except: (attrOf(t, 'except') || '').split(/\s+/).filter(Boolean), url: attrOf(t, 'url') };
		}).filter(function(m) { return m.key; });
	}

	/*
		Move each element listed under the wrong module to its own module, by
		the table above: into that module's include (or except) list, or a new
		moduleRef when the ODD has none for it. A module included whole needs
		nothing added. Nothing is guessed: unknown names stay where they are.
	*/
	function fixOddModules(odd) {
		var move = { include: {}, except: {} }, setAttr = function(tag, a, list) {
			var re = new RegExp('\\s' + a + '="[^"]*"');
			if (!list.length) return tag.replace(re, '');
			return re.test(tag) ? tag.replace(re, ' ' + a + '="' + list.join(' ') + '"') : tag.replace(/\s*\/?>$/, function(end) { return ' ' + a + '="' + list.join(' ') + '"' + end; });
		};
		var out = odd.replace(/<moduleRef\b[^>]*>/g, function(tag) {
			var m = oddModules(tag)[0];
			if (!m) return tag;
			['include', 'except'].forEach(function(a) {
				var keep = m[a].filter(function(e) {
					if (!MODULE_OF[e] || MODULE_OF[e] === m.key) return true;
					(move[a][MODULE_OF[e]] = move[a][MODULE_OF[e]] || []).push(e);
					return false;
				});
				if (keep.length !== m[a].length) tag = setAttr(tag, a, keep);
			});
			return tag;
		});
		var targets = {};
		['include', 'except'].forEach(function(a) { Object.keys(move[a]).forEach(function(k) { targets[k] = 1; }); });
		Object.keys(targets).forEach(function(k) {
			var re = new RegExp('<moduleRef\\b[^>]*\\skey="' + k + '"[^>]*>'), hit = re.exec(out);
			if (hit) {
				var m = oddModules(hit[0])[0], tag = hit[0];
				if (!m.include.length && !m.except.length) return;   // the whole module: already allowed
				['include', 'except'].forEach(function(a) {
					if (move[a][k] && (a === 'include' ? m.include.length : m.except.length)) tag = setAttr(tag, a, m[a].concat(move[a][k].filter(function(e) { return m[a].indexOf(e) < 0; })));
				});
				out = out.replace(hit[0], tag);
			} else if (move.include[k]) {
				var last = out.match(/<moduleRef\b[^>]*>(?:\s*<\/moduleRef>)?/g);
				var add = '<moduleRef key="' + k + '" include="' + move.include[k].join(' ') + '"/>';
				if (last) { var at = out.lastIndexOf(last[last.length - 1]) + last[last.length - 1].length, ind = (/\n([ \t]*)<moduleRef[^\n]*$/.exec(out.slice(0, at)) || [, ''])[1]; out = out.slice(0, at) + '\n' + ind + add + out.slice(at); }
			}
		});
		return out;
	}

	// problems with the ODD's own module lists: elements in the wrong module, names that are not elements, needed elements left out
	function oddModuleProblems(project, odd) {
		var wrong = [], unknown = [], rules = oddRules(odd);
		oddModules(odd).forEach(function(m) {
			m.include.concat(m.except).forEach(function(e) {
				if (!MODULE_OF[e]) unknown.push(e + ' (in ' + m.key + ')');
				else if (MODULE_OF[e] !== m.key) wrong.push(e + ' belongs to the ' + MODULE_OF[e] + ' module, not ' + m.key);
			});
		});
		var missing = [];
		if (rules.closed) {
			Object.keys(NEEDS).forEach(function(st) {
				if (project.phases[st] && project.phases[st].status === 'skipped') return;
				NEEDS[st].split(' ').forEach(function(e) {
					if ((rules.allowed.indexOf(e) < 0 || rules.excluded.indexOf(e) >= 0) && missing.indexOf(e) < 0) missing.push(e);
				});
			});
		}
		var divs = rules.values['div/@type'];
		if (divs) Object.keys(DIV_TYPES).forEach(function(st) {
			if (project.phases[st] && project.phases[st].status === 'skipped') return;
			DIV_TYPES[st].split(' ').forEach(function(t) {
				var e = 'div/@type="' + t + '"';
				if (divs.indexOf(t) < 0 && missing.indexOf(e) < 0) missing.push(e);
			});
		});
		return { wrong: wrong, unknown: unknown, missing: missing };
	}

	/*
		The ODD as later prompts carry it: modules, the elements allowed and
		the closed value lists, not the whole customization with its prose.
	*/
	function oddSummary(odd) {
		var r = oddRules(odd), lines = ['Customization “' + r.ident + '”.'];
		oddModules(odd).forEach(function(m) {
			lines.push('- module ' + m.key + ': ' + (m.include.length ? m.include.join(' ') : m.key === 'tei' ? '(classes and datatypes)' : 'all its elements')
				+ (m.except.length ? ', except ' + m.except.join(' ') : ''));
		});
		var added = [], re = /<elementSpec\b[^>]*\bident="([^"]*)"[^>]*\bmode="(add|replace)"/g, m;
		while ((m = re.exec(odd))) added.push(m[1]);
		if (added.length) lines.push('- elements added or replaced: ' + added.join(' '));
		if (r.excluded.length) lines.push('- removed: ' + r.excluded.join(' '));
		Object.keys(r.values).forEach(function(k) { lines.push('- ' + k + ' only: ' + r.values[k].join(', ')); });
		lines.push(r.closed ? 'No other element is allowed.' : 'Modules without an include list allow all their elements.');
		return lines.join('\n');
	}

	var PUBLISH_FORMATS = ['site', 'html', 'pdf', 'latex', 'docx'];

	function oddRules(odd) {
		var attrOf = function(tag, a) { var m = new RegExp('\\s' + a + '="([^"]*)"').exec(tag); return m ? m[1] : null; };
		var words = function(x) { return String(x || '').split(/\s+/).filter(Boolean); };
		var spec = /<schemaSpec\b[^>]*>/.exec(odd);
		var out = { ident: spec ? attrOf(spec[0], 'ident') : '', modules: [], closed: true, allowed: [], excluded: [], values: {}, required: {} };
		(odd.match(/<moduleRef\b[^>]*>/g) || []).forEach(function(t) {
			var key = attrOf(t, 'key'), inc = attrOf(t, 'include'), exc = attrOf(t, 'except');
			if (!key) return;   // a moduleRef by url brings in another schema
			out.modules.push(key);
			// the tei module holds the classes and datatypes, no elements of its own
			if (inc) out.allowed = out.allowed.concat(words(inc)); else if (key !== 'tei') out.closed = false;
			if (exc) out.excluded = out.excluded.concat(words(exc));
		});
		(odd.match(/<elementRef\b[^>]*>/g) || []).forEach(function(t) { if (attrOf(t, 'key')) out.allowed.push(attrOf(t, 'key')); });
		var re = /<elementSpec\b([^>]*?)(\/>|>([\s\S]*?)<\/elementSpec>)/g, m;
		while ((m = re.exec(odd))) {
			var tag = '<x' + m[1] + '>', id = attrOf(tag, 'ident'), md = attrOf(tag, 'mode') || 'add';
			if (!id) continue;
			if (md === 'delete') { out.excluded.push(id); continue; }
			if (md === 'add' || md === 'replace') out.allowed.push(id);
			var body = m[3] || '', ra = /<attDef\b([^>]*?)(?:\/>|>([\s\S]*?)<\/attDef>)/g, a;
			while ((a = ra.exec(body))) {
				var atag = '<x' + a[1] + '>', at = attrOf(atag, 'ident'), vl = /<valList\b([^>]*)>([\s\S]*?)<\/valList>/.exec(a[2] || '');
				// usage="req": every <id> must carry the attribute
				if (at && attrOf(atag, 'usage') === 'req' && attrOf(atag, 'mode') !== 'delete') (out.required[id] = out.required[id] || []).push(at);
				if (!at || !vl || attrOf('<x' + vl[1] + '>', 'type') !== 'closed') continue;
				out.values[id + '/@' + at] = (vl[2].match(/<valItem\b[^>]*\bident="([^"]*)"/g) || []).map(function(x) { return /ident="([^"]*)"/.exec(x)[1]; });
			}
		}
		if (!out.modules.length) out.closed = false;
		out.excluded = out.excluded.filter(function(e) { return out.allowed.indexOf(e) < 0 || !out.closed; });
		return out;
	}

	/*
		What the approved schema lets one phase write, from the same rules
		oddCheck enforces: the elements the phase needs and every element its
		brief names, each with its module and whether it is allowed. The
		brief is checked against this before a paid draft, and the prompt
		carries the table, so the model never has to guess.
	*/
	function briefElements(brief) {
		var txt = typeof brief === 'string' ? brief : JSON.stringify(brief || {}), seen = {}, out = [], m;
		var re = /<\/?([A-Za-z][\w.-]*)|`([A-Za-z][\w.-]*)`|\b([A-Za-z][\w.-]*)\/@/g;
		while ((m = re.exec(txt))) {
			var e = m[1] || m[2] || m[3];
			if (MODULE_OF[e] && !seen[e]) { seen[e] = 1; out.push(e); }
		}
		return out;
	}

	function allowedBy(rules, e) {
		return rules.excluded.indexOf(e) < 0 && (!rules.closed || rules.allowed.indexOf(e) >= 0 || e === 'TEI');
	}

	function phaseSchema(project, stage) {
		var odd = approvedWork(project, 'odd');
		if (!odd) return null;
		var rules = oddRules(odd), named = briefElements(project.briefs && project.briefs[stage]);
		var needs = (NEEDS[stage] || '').split(' ').filter(Boolean), rows = [], seen = {};
		needs.concat(named).forEach(function(e) {
			if (seen[e]) return; seen[e] = 1;
			rows.push({ element: e, module: MODULE_OF[e] || '?', allowed: allowedBy(rules, e), needed: needs.indexOf(e) >= 0, named: named.indexOf(e) >= 0 });
		});
		var divs = rules.values['div/@type'], types = (DIV_TYPES[stage] || '').split(' ').filter(Boolean);
		return { rows: rows, conflicts: rows.filter(function(r) { return !r.allowed && (r.named || r.needed); }),
			divTypes: types.map(function(t) { return { type: t, allowed: !divs || divs.indexOf(t) >= 0 }; }), values: rules.values };
	}
	/*
		Where the common elements may go and what they may hold, from TEI P5
		(tei_all): enough for a model to place an element without guessing, and
		for a check to catch prose typed straight into an element-only container.
	*/

	var CONTENT_RULES = {
		msDesc: 'holds msIdentifier first, then msContents, physDesc, history, additional; no text directly',
		msIdentifier: 'holds country, region, settlement, institution, repository, collection, idno (in that order); no text directly',
		msContents: 'holds summary, msItem or p; no text directly',
		msItem: 'holds locus, author, title, incipit, explicit, colophon, note, textLang and further msItem; no text directly (wrap prose in note or p)',
		physDesc: 'holds objectDesc, handDesc, decoDesc, additions, bindingDesc or p; no text directly',
		objectDesc: 'holds supportDesc and layoutDesc, or p; no text directly',
		supportDesc: 'holds support, extent, foliation, collation, condition, or p',
		layoutDesc: 'holds layout or p',
		handDesc: 'holds handNote or p',
		history: 'holds origin, provenance, acquisition, or p; no text directly',
		additional: 'holds adminInfo, surrogates, listBibl; no text directly',
		listBibl: 'holds bibl, biblStruct, listBibl; no text directly',
		app: 'holds lem (at most one, first) and rdg or rdgGrp; no text directly',
		choice: 'holds pairs such as orig/reg, sic/corr, abbr/expan; no text directly',
		subst: 'holds del and add; no text directly',
		lb: 'empty; goes inside p, ab, l, head and other text containers, never between them',
		pb: 'empty; may stand between or inside text containers',
		ab: 'holds text and phrase-level elements (lb, hi, choice, app, gap, unclear, seg); not p or div',
		p: 'holds text and phrase-level elements; not p, ab or div',
		div: 'holds head, then p, ab, lg, div; no text directly',
		lg: 'holds l and lg; no text directly',
		listWit: 'holds witness and listWit; no text directly',
		linkGrp: 'holds link and ptr; no text directly'
	};

	var ELEMENT_ONLY = ['msDesc', 'msIdentifier', 'msContents', 'msItem', 'physDesc', 'objectDesc', 'history', 'additional', 'listBibl', 'app', 'choice', 'subst', 'div', 'lg', 'listWit', 'linkGrp'];

	// element-only containers that hold bare text: [{element, text}] (string-based, like the rest of this part)
	function textInElementOnly(xml) {
		var out = [], seen = {};
		ELEMENT_ONLY.forEach(function(el) {
			var re = new RegExp('<' + el + '\\b[^>]*?(?<!/)>([\\s\\S]*?)</' + el + '>', 'g'), m;
			while ((m = re.exec(String(xml || '')))) {
				// drop the children (to depth: repeatedly remove innermost elements), keep what is left directly inside
				var t = m[1].replace(/<!--[\s\S]*?-->/g, ''), prev; // comments first: one inside a child would keep that child from being dropped
				do { prev = t; t = t.replace(/<([A-Za-z][\w.:-]*)\b[^>]*\/>/g, '').replace(/<([A-Za-z][\w.:-]*)\b[^>]*>[^<]*<\/\1>/g, ''); } while (t !== prev);
				t = t.replace(/<[^>]+>/g, '').trim();
				if (t && !seen[el]) { seen[el] = 1; out.push({ element: el, text: t.slice(0, 40) }); }
			}
		});
		return out;
	}
	/*
		wrap each run of text typed straight into an element-only
		element in <p>, leaving its children where they are. String-based:
		walks the content tracking depth, so only top-level text is wrapped.
	*/
	/*
		Where an element may not stand, as data: one rule per parent, listing
		the children TEI P5 forbids directly inside it and what to do instead.
		misplacedElements() walks any fragment against these rules, so a new
		placement error is one line here, not a new check. Most are TEI's own
		content models; ab in ab, lg in ab or p, and app in lem are house rules
		(TEI allows them; THREAD3 asks for the plainer encoding). spec.js checks
		the rest of TEI, and test/spec.test.mjs keeps the two in step.
	*/

	var NOT_INSIDE = {
		ab: { children: ['p', 'ab', 'div', 'head', 'lg'], fix: { head: 'put the heading before the <ab> (in the enclosing <div>), or use <fw type="header"> for a running head', p: 'use <lb/> for line breaks, or split into separate <ab> elements', _: 'close the <ab> first, or use a phrase-level element' } },
		p: { children: ['p', 'ab', 'div', 'head', 'lg'], fix: { head: 'put the heading before the <p>, in the enclosing <div>', _: 'close the <p> first, or use a phrase-level element' } },
		l: { children: ['l', 'p', 'ab', 'div', 'head'], fix: { _: 'close the <l> first' } },
		head: { children: ['p', 'ab', 'div', 'head'], fix: { _: 'close the <head> first' } },
		lem: { children: ['rdg', 'lem', 'app'], fix: { _: 'close the <lem>; readings are siblings inside <app>' } },
		rdg: { children: ['rdg', 'lem'], fix: { _: 'close the <rdg>; readings are siblings inside <app>' } }
	};

	// [{parent, child, fix}] for each forbidden parent/child pair, once each
	function misplacedElements(xml) {
		var out = [], seen = {}, stack = [], re = /<(\/?)([A-Za-z][\w.:-]*)\b[^>]*?(\/?)>/g, m;
		var src = String(xml || '').replace(/<!--[\s\S]*?-->/g, '');
		while ((m = re.exec(src))) {
			var name = m[2].replace(/^.*:/, '');
			if (m[1]) { var i = stack.lastIndexOf(name); if (i >= 0) stack.length = i; continue; }
			var parent = stack[stack.length - 1], rule = parent && NOT_INSIDE[parent];
			if (rule && rule.children.indexOf(name) >= 0 && !seen[parent + '>' + name]) {
				seen[parent + '>' + name] = 1;
				out.push({ parent: parent, child: name, fix: rule.fix[name] || rule.fix._ });
			}
			if (!m[3]) stack.push(name);
		}
		return out;
	}

	function wrapBareText(xml) {
		var out = String(xml || '');
		ELEMENT_ONLY.forEach(function(el) {
			if (el === 'app' || el === 'choice' || el === 'subst') return;	// <p> does not belong there
			var re = new RegExp('(<' + el + '\\b[^>]*?(?<!/)>)([\\s\\S]*?)(</' + el + '>)', 'g');
			out = out.replace(re, function(all, open, body, close) {
				var parts = body.split(/(<[^>]+>)/), depth = 0, res = '';
				parts.forEach(function(t) {
					if (!t) return;
					if (t.charAt(0) === '<') {
						if (/^<\//.test(t)) depth--; else if (!/\/>$/.test(t) && !/^<[!?]/.test(t)) depth++;
						res += t;
					} else if (depth === 0 && t.trim()) {
						var lead = t.match(/^\s*/)[0], trail = t.match(/\s*$/)[0];
						res += lead + '<p>' + t.trim() + '</p>' + trail;
					} else res += t;
				});
				return open + res + close;
			});
		});
		return out;
	}

	// attribute datatypes (TEI P5) the drafts most often get wrong
	var ATTR_TYPES = [
		['xml:id', 'an XML name: starts with a letter or underscore, no spaces, no colon; unique in the document'],
		['corresp, target, ref, facs, wit, hand, resp, source', 'one or more URIs separated by spaces; a pointer inside the document is #id, and the id must exist'],
		['when, notBefore, notAfter, from, to', 'a W3C date: YYYY, YYYY-MM or YYYY-MM-DD (never "c. 1867" or "Feb 13"); put uncertainty in cert or a note'],
		['cert', 'one of high, medium, low (or unknown)'],
		['quantity, atLeast, atMost, min, max, extent@n', 'a number'],
		['n', 'free text, but keep one numbering scheme through the document'],
		['type, subtype, unit, rend, place, reason', 'one token from the schema’s closed list where it has one; otherwise a single word, no spaces']
	];

	function contentRulesText(elements) {
		var rows = (elements || []).filter(function(e) { return CONTENT_RULES[e]; });
		var out = [];
		if (rows.length) out.push('Where these elements go (TEI P5 content models; the approved schema above decides which are allowed at all):\n'
			+ rows.map(function(e) { return '- ' + e + ': ' + CONTENT_RULES[e]; }).join('\n'));
		if ((elements || []).length) out.push('Attribute values (TEI P5 datatypes):\n' + ATTR_TYPES.map(function(a) { return '- @' + a[0].replace(/, /g, ', @') + ': ' + a[1]; }).join('\n'));
		return out.join('\n\n');
	}

	function phaseSchemaText(ps, project) {
		if (!ps || !ps.rows.length) return '';
		var ok = ps.rows.filter(function(r) { return r.allowed; }), no = ps.rows.filter(function(r) { return !r.allowed; });
		var lines = ['# Elements for this phase (from the approved schema)', '',
			'Allowed: ' + (ok.map(function(r) { return r.element + ' (' + r.module + ')'; }).join(', ') || 'none of those this phase usually needs') + '.'];
		if (no.length) lines.push('Not allowed, even where the brief names them: ' + no.map(function(r) { return r.element; }).join(', ')
			+ '. Do not use them; express the same thing with an allowed element, or say in NOTES that the schema needs it.');
		var bad = ps.divTypes.filter(function(d) { return !d.allowed; });
		if (bad.length) lines.push('div/@type values this phase would write but the schema does not list: ' + bad.map(function(d) { return d.type; }).join(', ') + '.');
		var cr = contentRulesText(ok.map(function(r) { return r.element; }));
		if (cr) lines.push('', cr);
		var st = E.specText ? E.specText(ok.map(function(r) { return r.element; }), project) : '';
		if (st) lines.push('', st);
		return lines.join('\n');
	}

	// the ODD's presentation defaults: <rendition scheme="css" selector="…" n="web|print">css</rendition>
	// a rendition selector: one TEI element, optionally with attribute conditions
	var RENDITION_SELECTOR = /^([A-Za-z][\w.-]*)((?:\[[\w:.-]+(?:="[^"]*"|='[^']*')?\])*)$/;

	/*
		Display rules written in the edition's own ODD (O2): an <elementSpec> with
		<model> children, as in TEI Processing Model ODDs (teipublisher.odd, opm).
		THREAD3's reading edition follows the first model without a predicate
		for the behaviours omit and inline (with its @cssClass); the opm export
		takes every such elementSpec as it is. -> { el: { behaviour, cssClass, spec } }
	*/
	function oddModels(odd) {
		var out = {}, re = /<elementSpec\b([^>]*)>([\s\S]*?)<\/elementSpec>/g, m;
		while ((m = re.exec(String(odd || '')))) {
			var id = (/\sident="([^"]+)"/.exec(m[1]) || [])[1];
			if (!id || !/<model\b/.test(m[2])) continue;
			var models = m[2].match(/<model\b[^>]*>/g) || [], plain = models.filter(function(t) { return !/\spredicate=/.test(t); })[0] || models[0];
			var at = function(n) { return (new RegExp('\\s' + n + '="([^"]*)"').exec(plain) || [])[1] || ''; };
			// the spec for opm: kept whole, as a change to teipublisher.odd
			var spec = '<elementSpec ident="' + id + '" mode="change">' + (m[2].match(/<model\b[\s\S]*?(?:\/>|<\/model>)|<modelSequence\b[\s\S]*?<\/modelSequence>|<modelGrp\b[\s\S]*?<\/modelGrp>/g) || []).join('') + '</elementSpec>';
			out[id] = { behaviour: at('behaviour'), cssClass: at('cssClass'), spec: spec };
		}
		return out;
	}

	function renditions(odd) {
		var out = [], re = /<rendition\b([^>]*)>([\s\S]*?)<\/rendition>/g, m;
		while ((m = re.exec(String(odd || '')))) {
			var a = function(n) { var x = new RegExp('\\s' + n + '="([^"]*)"').exec(m[1]); return x ? x[1] : ''; };
			if (a('scheme') && a('scheme') !== 'css') continue;
			if (!a('selector')) continue;
			out.push({ selector: a('selector').trim(), css: m[2].trim(), medium: a('n') || 'all', id: a('xml:id') });
		}
		return out;
	}

	function oddCheck(rules, xml) {
		var bad = {}, vals = {}, miss = {}, req = rules.required || {}, re = /<([A-Za-z][\w.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>/g, m;
		var allowed = {}; rules.allowed.forEach(function(e) { allowed[e] = 1; });
		var excluded = {}; rules.excluded.forEach(function(e) { excluded[e] = 1; });
		// THREAD3's own placeholder, and the parts every document has
		var always = { include: 1, TEI: 1 };
		while ((m = re.exec(xml))) {
			var el = m[1];
			if (always[el] || el.indexOf(':') >= 0) continue;
			if (excluded[el] || (rules.closed && !allowed[el])) bad[el] = 1;
			Object.keys(rules.values).forEach(function(k) {
				var parts = k.split('/@');
				if (parts[0] !== el) return;
				var v = new RegExp('\\s' + parts[1].replace(/[.:]/g, '\\$&') + '="([^"]*)"').exec(m[2]);
				if (v && v[1].split(/\s+/).some(function(x) { return x && rules.values[k].indexOf(x) < 0; })) vals[el + '/@' + parts[1] + '="' + v[1] + '"'] = 1;
			});
			(req[el] || []).forEach(function(a) {
				if (new RegExp('\\s' + a.replace(/[.:]/g, '\\$&') + '\\s*=').test(m[2])) return;
				var k = el + '/@' + a;
				miss[k] = miss[k] || { element: el, attribute: a, count: 0, find: [] };
				miss[k].count++;
				if (miss[k].find.length < 6 && miss[k].find.indexOf(m[0]) < 0) miss[k].find.push(m[0]);
			});
		}
		// missing: elements that lack an attribute the schema marks usage="req"
		return { elements: Object.keys(bad), values: Object.keys(vals), missing: Object.keys(miss).map(function(k) { return miss[k]; }) };
	}

	E.TEI_MODULES = TEI_MODULES;
	E.MODULE_OF = MODULE_OF;
	E.NEEDS = NEEDS;
	E.NOT_INSIDE = NOT_INSIDE;
	E.misplacedElements = misplacedElements;
	E.DIV_TYPES = DIV_TYPES;
	E.oddModules = oddModules;
	E.oddModuleProblems = oddModuleProblems;
	E.fixOddModules = fixOddModules;
	E.oddSummary = oddSummary;
	E.PUBLISH_FORMATS = PUBLISH_FORMATS;
	E.oddRules = oddRules;
	E.oddCheck = oddCheck;
	E.renditions = renditions;
	E.oddModels = oddModels;
	E.RENDITION_SELECTOR = RENDITION_SELECTOR;
	E.briefElements = briefElements;
	E.phaseSchema = phaseSchema;
	E.phaseSchemaText = phaseSchemaText;
	E.textInElementOnly = textInElementOnly;
	E.wrapBareText = wrapBareText;
	E.contentRulesText = contentRulesText;
	E.CONTENT_RULES = CONTENT_RULES;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
