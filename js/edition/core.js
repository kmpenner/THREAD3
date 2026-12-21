/*
	edition/core.js - the stages, the skill, the model's reply blocks, and the
	XML and text helpers every other part uses. Part of T3ED (thread3-edition.js).
*/
(function(E) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var skip = late('skip');

	var STAGES = ['orient', 'plan', 'odd', 'catalogue', 'layout', 'transcribe', 'reread', 'normalize',
		'annotate', 'entities', 'collate', 'constitute', 'apparatus', 'translate', 'parallels', 'commentary', 'assemble', 'review', 'publish'];
	// phases whose output is not a part of the edition's text
	var FRAME = ['orient', 'plan', 'odd', 'assemble', 'review', 'publish'];

	// The kind of task each phase asks for (model-routing plan R1, from editio-bench v2.1
	// evidence): structure tasks are solved by every model; light reasoning over supplied
	// evidence is a cheap-tier job; wide-spread reasoning wants the middle tier; reading
	// page images wants vision models, climbed by ladder; scholarly writing and recall
	// want the top tier. Entities counts as light only when authority candidates are
	// supplied as materials (see taskClass in cycle.js); otherwise it is reasoning.
	var TASK_CLASS = {
		odd: 'structure', assemble: 'structure', publish: 'structure',
		normalize: 'light', annotate: 'light', entities: 'light', translate: 'light',
		plan: 'reasoning', collate: 'reasoning', apparatus: 'reasoning', constitute: 'reasoning',
		layout: 'vision', transcribe: 'vision', reread: 'vision', independent: 'vision',
		orient: 'scholarly', catalogue: 'scholarly', parallels: 'scholarly', commentary: 'scholarly', review: 'scholarly'
	};
	var CLASS_TIER = { structure: 'cheap', light: 'cheap', reasoning: 'middle', scholarly: 'top' };	// vision resolves through the vision tiers

	var INFO = {
		orient:     { label: 'Orient',      blurb: 'Identify the witness and section; set the editorial standards; ask for first materials. A hypothesis — nothing has been delivered yet.' },
		plan:       { label: 'Plan',        blurb: 'Check the identification against the materials delivered and correct it; write a brief for every later phase (switch a phase off here if it does not apply).' },
		odd:        { label: 'Schema',      blurb: 'Customize TEI for this edition (an ODD): the elements, attributes and values it may use, machine-checked on every later phase. The brief’s Goal, set at Plan, says what the schema must serve; the output is always the ODD.' },
		catalogue:  { label: 'Catalogue',   blurb: 'Describe the witness as a physical object (TEI msDesc).' },
		layout:     { label: 'Layout',      blurb: 'Locate the section on the witness: pages, columns, lines, hands, paratext, damage.' },
		transcribe: { label: 'Transcribe',  blurb: 'Diplomatic transcription, letter by letter, from the images.' },
		reread:     { label: 'Reread',      blurb: 'Adjudicate against a blind second reading, line by line, against the image.' },
		normalize:  { label: 'Normalize',   blurb: 'The edited text: regularise only what the standards allow.' },
		annotate:   { label: 'Annotate',    blurb: 'Lemma and morphology for every word.' },
		entities:   { label: 'Entities',    blurb: 'People, places, peoples, works, dates, with authority links.' },
		collate:    { label: 'Collate',     blurb: 'Align against other witnesses of the same text.' },
		constitute: { label: 'Constitute',  blurb: 'Choose the reading at each variation unit, say why, and mark every emendation as one.' },
		apparatus:  { label: 'Apparatus',   blurb: 'Turn the collation into the critical apparatus.' },
		translate:  { label: 'Translate',   blurb: 'Translate this witness’s text, and only it.' },
		parallels:  { label: 'Parallels',   blurb: 'Sources, parallels and reception, each with its provenance.' },
		commentary: { label: 'Commentary',  blurb: 'Notes on readings, corrections, language and translation choices.' },
		assemble:   { label: 'Assemble',    blurb: 'The complete TEI P5 edition, checked for well-formedness and pointers.' },
		review:     { label: 'Review',      blurb: 'Read the assembled edition whole: introduction against apparatus, sigla against witnesses, translation against text, commentary against both. Each finding is fixed in its phase or accepted with a reason.' },
		publish:    { label: 'Publish',     blurb: 'Front matter, then the edition as a website, a web page, LaTeX, Word or PDF.' }
	};

	// the blocks a curator edits in each phase (the rest are shown, not edited)
	function mainBlocks(stage) {
		if (stage === 'orient') return ['IDENTIFICATION', 'STANDARDS'];
		if (stage === 'plan') return ['IDENTIFICATION', 'BRIEFS', 'STANDARDS'];
		if (stage === 'reread') return ['WORK', 'DECISIONS'];
		if (stage === 'annotate') return ['WORK', 'TAGSET'];
		if (stage === 'publish') return ['WORK', 'SETTINGS'];
		return ['WORK'];
	}

	var HUMAN_IN_THE_LOOP = [
		'### Working with a human editor',
		'',
		'In this project the helper is the human editor in charge of the edition, working in THREAD3.',
		'Before each stage they may give you guidance; after it they read your draft, correct it, and',
		'either approve it or return it to you with comments for another draft. What later stages receive',
		'is the version the editor approved, not your draft. Follow the editor’s guidance where it',
		'narrows, corrects or redirects the work; it never licenses breaking the rules on evidence above.',
		'When you are asked to redraft, address every comment, and keep what the editor did not question.'
	].join('\n');

	/* ---- the skill ------------------------------------------------------ */

	function parseSkill(md) {
		md = md.replace(/^---\n[\s\S]*?\n---\n/, '');
		var out = { common: '', stages: {}, independent: '' };
		var parts = md.split(/^## /m);
		parts.forEach(function(p) {
			var nl = p.indexOf('\n');
			var head = p.slice(0, nl).trim(), body = p.slice(nl + 1).trim();
			var m = head.match(/^Stage:\s*(\w+)/);
			if (m) out.stages[m[1]] = body;
			else if (head === 'Common rules') out.common = body;
			else if (head === 'Independent reading') out.independent = body;
		});
		STAGES.forEach(function(s) {
			if (!out.stages[s]) throw new Error('skill has no section for stage ' + s);
		});
		return out;
	}

	/* ---- responses ------------------------------------------------------ */

	var BLOCK = /^===\s*([A-Z][A-Z ]*[A-Z])\s*===\s*$/gm;
	var FENCE = /^```[\w-]*\n([\s\S]*?)\n```$/;

	function parseBlocks(text) {
		var marks = [], m;
		BLOCK.lastIndex = 0;
		while ((m = BLOCK.exec(text))) marks.push({ name: m[1].trim(), start: m.index, end: BLOCK.lastIndex });
		var blocks = {};
		marks.forEach(function(mk, i) {
			var body = text.slice(mk.end, i + 1 < marks.length ? marks[i + 1].start : text.length).trim();
			// a header repeated as a closing marker must not erase the block it closed
			if (!body && blocks[mk.name]) return;
			var f = body.match(FENCE);
			blocks[mk.name] = (f ? f[1] : body).trim();
			// an XML declaration belongs to a file, not to a fragment of one
			if (mk.name === 'WORK') blocks.WORK = blocks.WORK.replace(/^<\?xml\b[^>]*\?>\s*/, '');
		});
		return blocks;
	}

	/*
		The shape of every structured block, defined once. The prompt's reply
		format, the checker's message, the curator's example and the reader
		all come from this table, so they cannot disagree. A shape may also
		normalise a near miss it can repair without guessing (a claim list
		for an object keyed by field); readBlock reports that as a repair the
		curator approves, never silently.
	*/
	function claimsToObject(arr) {
		var o = {}, ok = arr.length > 0;
		arr.forEach(function(c, i) {
			if (!c || typeof c !== 'object' || Array.isArray(c)) { ok = false; return; }
			var key = c.field || c.name || c.key;
			var val = 'value' in c ? c.value : 'claim' in c ? c.claim : undefined;
			if (!key || val === undefined) { ok = false; return; }
			key = String(key).trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
			if (o[key]) key += '_' + (i + 1);
			o[key] = { value: val, confidence: c.confidence || '', verify: c.verify === undefined ? true : !!c.verify };
		});
		return ok ? o : null;
	}
	var BLOCK_SHAPES = {
		IDENTIFICATION: { type: 'object',
			describe: 'one JSON object keyed by field name; each value is {"value": ..., "confidence": "high"|"medium"|"low", "verify": true|false}; include "unknowns"',
			example: '{"witness_shelfmark": {"value": "RG 1 vol. 430 no. 2", "confidence": "medium", "verify": true}, "unknowns": {"value": ["printer"], "confidence": "", "verify": false}}',
			repair: function(v) { return Array.isArray(v) ? claimsToObject(v) : null; } },
		BRIEFS: { type: 'object',
			describe: 'one JSON object keyed by phase name; each value is that phase\'s brief object',
			example: '{"layout": {"goal": "...", "conventions": ["..."]}}' },
		'PLAN CHANGES': { type: 'object',
			describe: 'one JSON object keyed by phase name; each value holds only the brief fields to change',
			example: '{"commentary": {"goal": "..."}}' },
		REQUESTS: { type: 'array',
			describe: 'a JSON array of request objects {"id", "kind", "need", "why"}',
			example: '[{"id": "Q1", "kind": "image", "need": "a 3000 px scan of the page", "why": "line ends are unreadable"}]',
			repair: function(v) { return v && typeof v === 'object' && !Array.isArray(v) && v.need ? [v] : null; } },
		SETTINGS: { type: 'object',
			describe: 'one JSON object with "formats" (an array), "title", optional "views" and optional "style" ({"web"|"print": {selector: css}})',
			example: '{"formats": ["site", "pdf"], "title": "..."}' }
	};
	function blockShape(name) { return BLOCK_SHAPES[name] || null; }
	// read a structured block: { value, error, repaired } where repaired is the fixed text, if a repair applies
	function readBlock(name, text) {
		var sh = BLOCK_SHAPES[name];
		if (!sh) return { value: text, error: null, repaired: null };
		var body = String(text == null ? '' : text).trim();
		if (/^unchanged\.?$/i.test(body)) return { value: null, unchanged: true, error: null, repaired: null };
		var fenced = body.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
		if (fenced) body = fenced[1];
		var expect = 'expected ' + sh.describe + '. Example: ' + sh.example;
		try { return { value: parseJSON(body, sh.type), error: null, repaired: null }; }
		catch (e) {
			// several objects in a row, or JSON with prose around it: merged, shown as a repair
			var several = E.lenientJSON ? E.lenientJSON(body, sh.type) : null;
			if (several) return { value: several, error: null, repaired: JSON.stringify(several, null, 2) };
			var other = null;
			try { other = parseJSON(body, sh.type === 'array' ? 'object' : 'array'); } catch (e2) {}
			if (!other) {
				var bare = !/[\[{]/.test(body);
				return { value: null, repaired: null, error: (bare ? 'the reply holds no JSON (it reads “' + body.slice(0, 40) + (body.length > 40 ? '…' : '') + '”); redraft. ' : e.message + '; ') + expect };
			}
			var fixed = sh.repair ? sh.repair(other) : null;
			if (fixed) return { value: fixed, error: null, repaired: JSON.stringify(fixed, null, 2) };
			return { value: null, repaired: null, error: 'found a JSON ' + (Array.isArray(other) ? 'array' : 'object') + ' but ' + expect };
		}
	}
	// the reply-format lines for a stage's structured blocks, for the prompt
	function shapeNote(blocks) {
		var lines = blocks.filter(function(b) { return BLOCK_SHAPES[b]; }).map(function(b) {
			return '- `=== ' + b + ' ===`: ' + BLOCK_SHAPES[b].describe + '. Example: ' + BLOCK_SHAPES[b].example;
		});
		return lines.length ? '# Reply format for structured blocks\n\nTHREAD3 parses these blocks with exactly these shapes; anything else is rejected.\n\n' + lines.join('\n') : '';
	}

	function parseJSON(body, want) {
		var val;
		try { val = JSON.parse(body); }
		catch (e) {
			var o = want === 'array' ? '[' : '{', c = want === 'array' ? ']' : '}';
			var a = body.indexOf(o), b = body.lastIndexOf(c);
			if (a < 0 || b <= a) throw new Error('not valid JSON (' + want + ' expected)');
			try { val = JSON.parse(body.slice(a, b + 1)); }
			catch (e2) { throw new Error('not valid JSON: ' + e2.message); }
		}
		var isArr = Array.isArray(val);
		if ((want === 'array') !== isArr || typeof val !== 'object' || val === null)
			throw new Error('JSON ' + want + ' expected');
		return val;
	}

	function status(blocks) {
		// the first word: models often explain themselves after it
		var w = String(blocks.STATUS || '').trim().toLowerCase().replace(/^[`*.\s]+/, '').split(/[\s`*.,;:]+/)[0];
		return w || '';
	}

	/* ---- XML ------------------------------------------------------------ */

	var TEI_NS = 'http://www.tei-c.org/ns/1.0';

	function getParser() {
		if (typeof DOMParser === 'undefined') throw new Error('no DOMParser');
		return new DOMParser();
	}

	// parse, returning {doc} or {error}. Browsers report errors with a
	// <parsererror> element; node tests pass a DOMParser that throws.
	function parseXML(src) {
		var doc;
		try { doc = getParser().parseFromString(src, 'application/xml'); }
		catch (e) { return { error: String(e.message || e).split('\n')[0] }; }
		var pe = doc.getElementsByTagName('parsererror');
		if (pe.length) return { error: (pe[0].textContent || 'not well-formed').split('\n').slice(0, 2).join(' ').trim() };
		return { doc: doc };
	}

	function checkXML(fragment, wholeDocument) {
		var src = wholeDocument ? fragment : '<root xmlns="' + TEI_NS + '">' + fragment + '</root>';
		var r = parseXML(src);
		if (r.error) { var t = tagOrder(fragment); return r.error + (t ? ' ' + t : ''); }
		if (wholeDocument) {
			var root = r.doc.documentElement;
			if (root.localName !== 'TEI' || root.namespaceURI !== TEI_NS)
				return 'root element is ' + root.nodeName + ', expected TEI in the TEI namespace';
		}
		return null;
	}

	/*
		for tags closed in the wrong order, say which element is open
		and which close tag should come next.
	*/
	function tagOrder(xml) {
		var stack = [], re = /<(\/?)([A-Za-z_][\w.:-]*)\b[^>]*?(\/?)>/g, m, line = function(i) { return String(xml).slice(0, i).split('\n').length; };
		var src = String(xml || '').replace(/<!--[\s\S]*?-->/g, function(c) { return c.replace(/[^\n]/g, ' '); });
		while ((m = re.exec(src))) {
			if (m[3]) continue;
			if (!m[1]) { stack.push({ name: m[2], line: line(m.index) }); continue; }
			var top = stack[stack.length - 1];
			if (!top) return '</' + m[2] + '> on line ' + line(m.index) + ' closes an element that was never opened.';
			if (top.name !== m[2]) return '</' + m[2] + '> on line ' + line(m.index) + ' comes while <' + top.name + '> (opened on line ' + top.line + ') is still open: close </' + top.name + '> first, closing elements in the reverse order they were opened.';
			stack.pop();
		}
		if (stack.length) { var u = stack[stack.length - 1]; return '<' + u.name + '> opened on line ' + u.line + ' is never closed.'; }
		return '';
	}

	function allElements(node, out) {
		out = out || [];
		for (var c = node.firstChild; c; c = c.nextSibling) {
			if (c.nodeType === 1) { out.push(c); allElements(c, out); }
		}
		return out;
	}

	function xmlIdOf(el) {
		return el.getAttribute('xml:id') || (el.getAttributeNS && el.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'id')) || '';
	}

	function textOf(el, skip) {
		var s = '';
		for (var c = el.firstChild; c; c = c.nextSibling) {
			if (c.nodeType === 3 || c.nodeType === 4) s += c.nodeValue;
			else if (c.nodeType === 1 && !(skip && skip.indexOf(c.localName) >= 0)) s += ' ' + textOf(c, skip) + ' ';
		}
		return s;
	}

	/* ---- the checks the benchmark runner applies, as curator warnings ---- */

	var MARKED_ADDITIONS = ['supplied', 'expan', 'ex', 'reg', 'corr', 'note'];
	var LETTER_FORMS = { 'ϲ': 'σ', 'ς': 'σ', 'ѡ': 'ω', 'ſ': 's' };

	function skeleton(w) {
		return w.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
			.replace(/[ϲςѡſ]/g, function(c) { return LETTER_FORMS[c]; });
	}

	function words(xml, skip) {
		var r = parseXML('<root xmlns="' + TEI_NS + '">' + xml + '</root>');
		if (r.error) return [];
		var t = textOf(r.doc.documentElement, skip);
		return (t.match(/[\p{L}\p{N}_]+/gu) || []).filter(function(w) { return !/^\d+$/.test(w); }).map(skeleton);
	}

	// Ratcliff/Obershelp similarity, as Python's difflib.SequenceMatcher.ratio()
	function similarity(a, b) {
		function matches(a, b) {
			if (!a.length || !b.length) return 0;
			var best = 0, bi = 0, bj = 0;
			for (var i = 0; i < a.length; i++) for (var j = 0; j < b.length; j++) {
				var k = 0;
				while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k++;
				if (k > best) { best = k; bi = i; bj = j; }
			}
			if (!best) return 0;
			return best + matches(a.slice(0, bi), b.slice(0, bj)) + matches(a.slice(bi + best), b.slice(bj + best));
		}
		return 2 * matches(a, b) / (a.length + b.length);
	}

	function wordsNotInWitness(work, diplomatic, window_, most) {
		window_ = window_ || 8; most = most || 4;
		var knownList = words(diplomatic);
		if (!knownList.length) return [];
		var known = {}; knownList.forEach(function(w) { known[w] = true; });
		var stream = knownList.join('');
		var uniq = Object.keys(known);
		function seen(w) {
			return known[w] || stream.indexOf(w) >= 0 || (w.length >= 4 && uniq.some(function(k) {
				return Math.abs(k.length - w.length) <= w.length && similarity(w, k) >= 0.75;
			}));
		}
		var ws = words(work, MARKED_ADDITIONS);
		var fresh = ws.map(function(w) { return !seen(w); });
		var flagged = ws.map(function() { return false; });
		for (var i = 0; i + window_ <= ws.length; i++) {
			var hits = [];
			for (var j = i; j < i + window_; j++) if (fresh[j]) hits.push(j);
			if (hits.length > most) for (j = hits[0]; j <= hits[hits.length - 1]; j++) flagged[j] = true;
		}
		var runs = [], cur = [];
		ws.concat(['']).forEach(function(w, k) {
			if (flagged[k]) cur.push(w);
			else if (cur.length) { runs.push(cur.join(' ')); cur = []; }
		});
		return runs;
	}

	function rootLang(xml) {
		var m = xml.match(/<\w[^>]*?\bxml:lang=["']([^"']+)["']/);
		return m ? m[1].trim().toLowerCase() : '';
	}

	function unsourcedNotes(work, delivered) {
		var r = parseXML('<root xmlns="' + TEI_NS + '">' + work + '</root>');
		if (r.error) return [];
		var bad = [];
		allElements(r.doc.documentElement).forEach(function(n) {
			if (n.localName !== 'note' || (n.parentNode && n.parentNode.localName === 'note')) return;
			var t = textOf(n);
			for (var i = 0; i < n.attributes.length; i++) t += ' ' + n.attributes[i].value;
			var ids = t.match(/\bR\d+\b/g) || [];
			var ok = ids.some(function(id) { return delivered.indexOf(id) >= 0; }) || /from memory/i.test(t)
				|| !!n.getAttribute('source');   // an imported Web Annotation carries its own source URI
			if (!ok) bad.push(n.getAttribute('target') || n.getAttribute('n') || 'note ' + (bad.length + 1));
		});
		return bad;
	}

	function idProblems(doc) {
		var ids = {}, dup = {}, dangling = {};
		var els = [doc.documentElement].concat(allElements(doc.documentElement));
		els.forEach(function(e) {
			var id = xmlIdOf(e);
			if (!id) return;
			if (ids[id]) dup[id] = true;
			ids[id] = true;
		});
		els.forEach(function(e) {
			for (var i = 0; i < e.attributes.length; i++) {
				var a = e.attributes[i];
				if (a.name === 'xmlns' || a.name.indexOf('xmlns:') === 0) continue;
				a.value.split(/\s+/).forEach(function(tok) {
					if (tok.charAt(0) === '#' && tok.length > 1 && !ids[tok.slice(1)]) dangling[tok] = (dangling[tok] || 0) + 1;
				});
			}
		});
		return { duplicates: Object.keys(dup), dangling: Object.keys(dangling) };
	}

	// who the draft names as responsible: the text of respStmt, author, editor and principal
	var MODEL_CREDIT = /\b(Claude|ChatGPT|GPT-?\d[\w.]*|Gemini|Llama|Haiku|Sonnet|Opus|Mistral|Qwen|DeepSeek|Grok|language model|LLM|AI assistant)\b/i;
	function creditText(xml) {
		return (xml.match(/<(respStmt|author|editor|principal|resp|respons)\b[^>]*>[\s\S]*?<\/\1>/g) || []).join(' ').replace(/<[^>]*>/g, ' ');
	}

	/*
		A provider error in plain words: quota spent (429), busy or overloaded
		(503, 529, "overloaded"), gateway failures, else the message itself
		with any JSON stripped. retrying: the call will be tried again.
	*/
	function plainError(err, retrying) {
		var m = String(err && err.message || err || ''), code = +(err && err.status) || +((/\b(4\d\d|5\d\d)\b/.exec(m) || [])[1]) || 0;
		if (code === 402 || /requires more credits|can only afford|insufficient.*credit/i.test(m))
			return 'Not enough credits for this call (HTTP 402). On OpenRouter this can be the API key\'s own spending cap even when your account has balance — check the key limit under Model, or raise/replace the key.';
		if (code === 429 || (err && err.quota) || /quota|rate.?limit|resource.?exhausted|too many requests/i.test(m))
			return 'The model\'s quota is used up for now (HTTP ' + (code || 429) + ')' + (/free/i.test(m) ? ', on the free tier' : '') + '.'
				+ (err && err.resetAt ? ' The provider says it resets at ' + new Date(err.resetAt).toLocaleString() + '.' : '')
				+ (retrying ? '' : ' Wait a while (free tiers reset daily or per minute) and draft again, or choose another model under Model.');
		if (code === 503 || code === 529 || /overload|unavailable|busy/i.test(m))
			return 'The model is busy (HTTP ' + (code || 503) + ').' + (retrying ? '' : ' Draft again in a minute, or choose another model.');
		if (code === 500 || code === 502 || code === 504 || code === 408)
			return 'The provider failed or timed out (HTTP ' + code + ').' + (retrying ? '' : ' Draft again; nothing was lost.');
		var plain = m.replace(/\{[\s\S]*\}/, '').replace(/\s+/g, ' ').trim();
		if (!plain) {
			// the message was only a JSON error body: say what it says instead of nothing
			var inner = (/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(m) || /"error"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(m) || [])[1];
			if (inner) plain = inner.replace(/\\"/g, '"');
			else if (/\{/.test(m)) plain = (plain ? plain + ' ' : '') + m.replace(/\s+/g, ' ').slice(0, 200);
		}
		return (code && plain.indexOf(String(code)) < 0 ? 'HTTP ' + code + ': ' : '') + (plain.slice(0, 240) || 'Unknown error (no message from the provider).');
	}

	E.plainError = plainError;
	// how much model each stage needs, so an agent harness can pick a model of its own provider's for it:
	// high where reading the witness or the scholarship decides the edition, low where the work is mechanical.
	// A judgement, not yet measured (2026-12); a project may override a stage in project.effort.
	var EFFORT = { orient: 'high', plan: 'medium', odd: 'medium', catalogue: 'low', layout: 'low', transcribe: 'high', reread: 'high',
		normalize: 'medium', annotate: 'medium', entities: 'medium', collate: 'medium', apparatus: 'low', translate: 'high',
		parallels: 'medium', commentary: 'high', assemble: 'low', publish: 'low' };
	function effortOf(project, stage) {
		var o = project && project.effort && project.effort[stage];
		return /^(low|medium|high)$/.test(o || '') ? o : EFFORT[stage] || 'medium';
	}
	// Reasoning effort sent with the call, separate from the model tier above. Reading a page is perception, not
	// deliberation: reasoning tokens cost 10x and in line-crop tests (2026-12) bought no accuracy, so the reading
	// stages ask for minimal reasoning. A project may set project.reasoning[stage] ('' leaves the model's default).
	var READING = { transcribe: 1, reread: 1, independent: 1 };
	function reasoningOf(project, stage) {
		var o = project && project.reasoning;
		if (o && Object.prototype.hasOwnProperty.call(o, stage)) return /^(minimal|low|medium|high)?$/.test(o[stage] || '') ? o[stage] || '' : '';
		return READING[stage] ? 'minimal' : '';
	}
	E.EFFORT = EFFORT; E.effortOf = effortOf; E.reasoningOf = reasoningOf;
	E.STAGES = STAGES; E.TASK_CLASS = TASK_CLASS; E.CLASS_TIER = CLASS_TIER; E.FRAME = FRAME; E.INFO = INFO; E.mainBlocks = mainBlocks; E.HUMAN_IN_THE_LOOP = HUMAN_IN_THE_LOOP; E.parseSkill = parseSkill; E.BLOCK = BLOCK; E.FENCE = FENCE; E.parseBlocks = parseBlocks; E.parseJSON = parseJSON; E.BLOCK_SHAPES = BLOCK_SHAPES; E.blockShape = blockShape; E.readBlock = readBlock; E.shapeNote = shapeNote; E.status = status; E.TEI_NS = TEI_NS; E.getParser = getParser; E.parseXML = parseXML; E.checkXML = checkXML; E.tagOrder = tagOrder; E.allElements = allElements; E.xmlIdOf = xmlIdOf; E.textOf = textOf; E.MARKED_ADDITIONS = MARKED_ADDITIONS; E.LETTER_FORMS = LETTER_FORMS; E.skeleton = skeleton; E.words = words; E.similarity = similarity; E.wordsNotInWitness = wordsNotInWitness; E.rootLang = rootLang; E.unsourcedNotes = unsourcedNotes; E.idProblems = idProblems; E.MODEL_CREDIT = MODEL_CREDIT; E.creditText = creditText;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
