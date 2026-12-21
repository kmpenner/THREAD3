/*
	tools/normalize.js - Normalize: the rule ledger, learnt from the editor's regularisations and scored.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var escRe = late('escRe'), fold = late('fold'), note = late('note'), strip = late('strip'), stripNotes = late('stripNotes'), wordsOf = late('wordsOf');

	function compile(rule) {
		try { return new RegExp(rule.find, 'gu'); } catch (e) { return null; }
	}
	/*
		Capitalising a word is a choice by position (a sentence start), not by
		word: a rule that only capitalises applies at a sentence start alone.
		Older ledgers hold such rules as plain literals, so they are recognised
		from their shape as well as from position: 'initial'.
	*/
	function capOf(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
	function isCapitalisation(orig, reg) { return !!orig && reg !== orig && reg === capOf(orig); }
	function initialOnly(r) {
		if (r.position === 'initial') return true;
		var m = /^\^(.*)\$$/.exec(r.find || '');
		return !!m && isCapitalisation(m[1].replace(/\\(.)/g, '$1'), r.replace);
	}
	function applyRulesWord(w, rules, initial) {
		(rules || []).forEach(function(r) {
			if (r.on === false) return;
			if (!initial && initialOnly(r)) return;
			var re = r._re || compile(r);
			if (re) { re.lastIndex = 0; w = w.replace(re, r.replace); }
		});
		return w;
	}
	function applyRulesText(t, rules) {
		var live = (rules || []).filter(function(r) { return r.on !== false; }).map(function(r) { return Object.assign({}, r, { _re: compile(r) }); });
		var start = true;
		return wordsOf(t).map(function(w) { var out = applyRulesWord(w, live, start); start = /[.!?]$/.test(w); return fold(out); }).join(' ');
	}

	/*
		The editor's decisions in a normalized text: each <choice> pairs what
		the witness has (orig, sic, abbr) with what the edition reads (reg,
		corr, expan). Words outside any <choice> were left as they are.
	*/
	function decisions(work) {
		var pairs = [], plain = [];
		var body = stripNotes(work).replace(/<choice\b[^>]*>([\s\S]*?)<\/choice>/g, function(m, inner) {
			var from = inner.match(/<(orig|sic|abbr)\b[^>]*>([\s\S]*?)<\/\1>/);
			var to = inner.match(/<(reg|corr|expan)\b[^>]*>([\s\S]*?)<\/\1>/);
			if (from && to) pairs.push({ orig: strip(from[2]), reg: strip(to[2]), kind: to[1] });
			return ' ';
		});
		body = body.replace(/<(supplied|gap|del|surplus)\b[\s\S]*?<\/\1>|<(gap|space)\b[^>]*\/>/g, ' ');
		plain = wordsOf(strip(body));
		return { pairs: pairs, plain: plain };
	}

	function learnRules(work, existing) {
		var d = decisions(work), seen = {}, out = [];
		(existing || []).forEach(function(r) { seen[r.find + '\u0000' + r.replace] = r; });
		var outcomes = {};
		d.pairs.forEach(function(p) {
			if (!p.orig || p.orig === p.reg) return;
			(outcomes[p.orig] = outcomes[p.orig] || {})[p.reg] = ((outcomes[p.orig] || {})[p.reg] || 0) + 1;
		});
		Object.keys(outcomes).forEach(function(orig) {
			var regs = Object.keys(outcomes[orig]);
			if (regs.length !== 1) return;   // the editor decided differently in different places: no rule
			var find = '^' + escRe(orig) + '$', key = find + '\u0000' + regs[0];
			if (seen[key]) return;
			var cap = isCapitalisation(orig, regs[0]);
			out.push({ id: 'r' + (Object.keys(seen).length + out.length + 1), find: find, replace: regs[0], on: true, source: 'learned', position: cap ? 'initial' : undefined,
				count: outcomes[orig][regs[0]], note: d.pairs.filter(function(p) { return p.orig === orig; })[0].kind + ': ' + orig + ' → ' + regs[0] + (cap ? ' (at a sentence start only)' : '') });
		});
		return out;
	}

	/*
		Precision and recall of the ledger against one text's decisions: a rule
		that turns orig into the editor's reg is a true positive; a rule that
		changes a word the editor left alone, or changes it to something else,
		is a false positive; a regularisation no rule makes is a false negative.
	*/
	function scoreRules(rules, work) {
		var live = (rules || []).filter(function(r) { return r.on !== false; }).map(function(r) { return Object.assign({}, r, { _re: compile(r) }); });
		var d = decisions(work), tp = 0, fp = 0, fn = 0, misses = [], wrong = [];
		d.pairs.forEach(function(p) {
			if (p.orig === p.reg) return;
			// where the editor capitalised, the word stood at a sentence start
			var out = applyRulesWord(p.orig, live, isCapitalisation(p.orig, p.reg));
			if (out === p.reg) tp++;
			else { fn++; misses.push(p); if (out !== p.orig) { fp++; wrong.push({ word: p.orig, rule: out, editor: p.reg }); } }
		});
		d.plain.forEach(function(w) {
			var out = applyRulesWord(w, live);
			if (out !== w) { fp++; wrong.push({ word: w, rule: out, editor: w }); }
		});
		return { tp: tp, fp: fp, fn: fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null, misses: misses, wrong: wrong };
	}

	// the same word regularised two ways, or regularised in one place and left in another
	function inconsistencies(work) {
		var d = decisions(work), by = {}, out = [];
		d.pairs.forEach(function(p) { if (p.kind !== 'expan') (by[p.orig] = by[p.orig] || {})[p.reg] = 1; });
		var plainSet = {};
		d.plain.forEach(function(w) { plainSet[w] = 1; });
		Object.keys(by).forEach(function(orig) {
			var regs = Object.keys(by[orig]).filter(function(r) { return r !== orig; });
			// capitalised at a sentence start and left alone elsewhere: a choice by position, not an inconsistency
			if (regs.length === 1 && isCapitalisation(orig, regs[0])) return;
			if (regs.length > 1) out.push({ word: orig, why: 'regularised as ' + regs.join(' and ') });
			else if (regs.length && plainSet[orig]) out.push({ word: orig, why: 'regularised as ' + regs[0] + ' in one place, left as it is in another' });
		});
		return out;
	}

	/*
		Spelling-variant dictionary (Spadini's collation strategies, manual-dictionary
		arm): formal variants ⇄ a normalized form, for collation only. An entry is
		{ from, to } (also { variant, normalized }); text form is one entry per line or
		semicolon/comma-separated "from = to" / "from -> to" / "from : to". Matching is
		on fold()ed words, so case and accents do not matter; both sides map to `to`.
	*/
	function parseVariantDict(input) {
		// like fold(), but without fold()'s ſ→s: the dictionary exists precisely to
		// distinguish such forms, so ſ and s must not fold together here.
		var vfold = function(w) { return String(w || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); };
		var out = [], seen = {};
		function add(from, to) {
			from = String(from || '').trim(); to = String(to || '').trim();
			if (!from || !to || vfold(from) === vfold(to)) return;
			var k = vfold(from);
			if (seen[k]) return;
			seen[k] = 1; out.push({ from: from, to: to });
		}
		if (Array.isArray(input)) input.forEach(function(e) {
			if (typeof e === 'string') add.apply(null, e.split(/\s*(?:->|=|:)\s*/, 2));
			else if (e) add(e.from || e.variant || e.form, e.to || e.normalized || e.normalised || e.standard);
		});
		else String(input || '').split(/[;\n]/).forEach(function(chunk) {
			chunk.split(/,(?=\s*[^,=]+(?:->|=|:))/g).forEach(function(line) {
				var m = /^\s*([^=:	,]+?)\s*(?:->|=|:|	|,)\s*(.+?)\s*$/.exec(line);
				if (m) add(m[1], m[2]);
			});
		});
		return out;
	}
	function variantDictWord(w, dict) {
		var f = String(w || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
		for (var i = 0; i < (dict || []).length; i++) {
			var from = String(dict[i].from || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
			var to = String(dict[i].to || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
			if (from === f || to === f) return dict[i].to;
		}
		return w;
	}
	function variantForm(text, dict) {
		return wordsOf(String(text || '')).map(function(w) { return variantDictWord(w, dict).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); }).join(' ');
	}
	// 'exact' (same word), 'formal' (same after the dictionary), else 'substantive'
	function classifyVariant(a, b, dict) {
		a = String(a || ''); b = String(b || '');
		if (!a.trim() || !b.trim()) return 'omission/addition';
		var vf = function(t) { return t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); };
		if (vf(a) === vf(b)) return 'exact';
		if (dict && dict.length && variantForm(a, dict) === variantForm(b, dict)) return 'formal';
		return 'substantive';
	}

	X.compile = compile; X.capOf = capOf; X.isCapitalisation = isCapitalisation; X.initialOnly = initialOnly; X.applyRulesWord = applyRulesWord; X.applyRulesText = applyRulesText; X.decisions = decisions; X.learnRules = learnRules; X.scoreRules = scoreRules; X.inconsistencies = inconsistencies;
	X.parseVariantDict = parseVariantDict; X.variantDictWord = variantDictWord; X.variantForm = variantForm; X.classifyVariant = classifyVariant;

	var checks = late('checks'), pct = late('pct');
	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.normalize = function(project, work, add, T, blocks) {
		var inc = inconsistencies(work);
		if (inc.length) add('warn', 'inconsistent_regularization', 'Regularised inconsistently: '
			+ inc.slice(0, 8).map(function(i) { return '“' + i.word + '” ' + i.why; }).join('; ') + '.',
			inc.map(function(i) { return { label: i.word, find: i.word }; }));
		var rules = (project.rules || []).filter(function(r) { return r.on !== false; });
		if (rules.length) {
			var sc = scoreRules(rules, work);
			if (sc.wrong.length) add('warn', 'rule_disagrees', 'The rule ledger would change ' + sc.wrong.length + ' word(s) differently from this text: '
				+ sc.wrong.slice(0, 6).map(function(w) { return w.word + ' → ' + w.rule + (w.editor !== w.word ? ' (here ' + w.editor + ')' : ' (here unchanged)'); }).join('; ') + '.',
				sc.wrong.map(function(w) { return { label: w.word, find: w.word }; }));
			else add('ok', 'rules', 'Agrees with the rule ledger (precision ' + pct(sc.precision) + ', recall ' + pct(sc.recall) + ').');
		}
	};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
