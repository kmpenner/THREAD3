/*
	edition/schematron.js - runs the Schematron rules an ODD carries
	(<constraintSpec scheme="schematron">), so that the edition's own
	customization is executable, not only documented (the lesson
	of TEI CAT and the NT_Manuscripts_TEI_Schema: the schema is the contract).

	THREAD3 has no XSLT or XPath engine in the browser that it can rely on in
	node tests, so this evaluates a subset of XPath 2.0 over a light tree:
	paths on the child, descendant, parent, ancestor, sibling, self and
	attribute axes with predicates; and, or, not(); comparisons (= != < <= > >=
	eq ne lt le gt ge); + and -; and the functions count, exists, empty, string,
	number, string-length, normalize-space, contains, starts-with, ends-with,
	matches, concat, lower-case, upper-case, tokenize, name, local-name,
	position, last, boolean, true and false. A rule this subset cannot read is
	reported as unchecked, never as a failure: a false alarm would send a
	redraft chasing a rule nobody broke.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var UNSUPPORTED = 'unsupported';
	function unsupported(why) { var e = new Error(why); e.code = UNSUPPORTED; return e; }
	function unent(s) {
		return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
			.replace(/&#x([0-9a-f]+);/gi, function(_, h) { return String.fromCodePoint(parseInt(h, 16)); })
			.replace(/&#(\d+);/g, function(_, d) { return String.fromCodePoint(+d); }).replace(/&amp;/g, '&');
	}
	function attrsOf(s) {
		var out = {}, re = /([\w.:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, m;
		while ((m = re.exec(s))) out[m[1]] = unent(m[3] !== undefined ? m[3] : m[4]);
		return out;
	}
	function local(n) { var i = n.indexOf(':'); return i < 0 ? n : n.slice(i + 1); }

	// a light tree: {name, attrs, parent, children, tag}; text children are strings
	function xmlTree(xml) {
		var root = { name: '#document', attrs: {}, parent: null, children: [] }, cur = root;
		var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g, m;
		while ((m = re.exec(xml))) {
			if (m[1] !== undefined) { cur.children.push(m[1]); continue; }
			if (m[6] !== undefined) { cur.children.push(unent(m[6])); continue; }
			if (!m[3]) continue;
			if (m[2]) {   // a stray close tag closes the nearest open element of its name, or nothing
				for (var up = cur; up && up.parent; up = up.parent) if (local(up.qname) === local(m[3])) { cur = up.parent; break; }
				continue;
			}
			var node = { name: local(m[3]), qname: m[3], attrs: attrsOf(m[4]), parent: cur, children: [], tag: m[0] };
			cur.children.push(node);
			if (!m[5]) cur = node;
		}
		return root;
	}
	function isNode(x) { return x && typeof x === 'object' && x.children; }
	function isAttr(x) { return x && typeof x === 'object' && x.attr !== undefined; }
	function textOf(n) {
		if (typeof n === 'string') return n;
		if (isAttr(n)) return n.value;
		return n.children.map(textOf).join('');
	}
	function elems(n) { return n.children.filter(isNode); }
	function descendants(n, out) { elems(n).forEach(function(c) { out.push(c); descendants(c, out); }); return out; }

	// ---- tokenizer and parser -------------------------------------------------
	function tokenize(src) {
		var toks = [], re = /\s+|("[^"]*"|'[^']*')|(\d+(?:\.\d*)?|\.\d+)|(\$[\w.-]+)|(::|\/\/|\.\.|!=|<=|>=|[\/\[\]()@,=<>|+*.-])|([A-Za-z_][\w.-]*(?::(?:[A-Za-z_][\w.-]*|\*))?)/g, m, at = 0;
		while (at < src.length) {
			re.lastIndex = at; m = re.exec(src);
			if (!m || m.index !== at) throw unsupported('cannot read "' + src.slice(at, at + 12) + '"');
			at = re.lastIndex;
			if (m[1]) toks.push({ t: 'str', v: m[1].slice(1, -1) });
			else if (m[2]) toks.push({ t: 'num', v: +m[2] });
			else if (m[3]) toks.push({ t: 'var', v: m[3].slice(1) });
			else if (m[4]) toks.push({ t: 'op', v: m[4] });
			else if (m[5]) toks.push({ t: 'name', v: m[5] });
		}
		return toks;
	}
	var AXES = { child: 1, descendant: 1, 'descendant-or-self': 1, parent: 1, ancestor: 1, 'ancestor-or-self': 1, self: 1, 'following-sibling': 1, 'preceding-sibling': 1, attribute: 1 };
	function parse(src) {
		var toks = tokenize(src), i = 0;
		function peek(v) { var t = toks[i]; return t && (v === undefined || t.v === v) && (t.t === 'op' || t.t === 'name') ? t : null; }
		function eat(v) { var t = peek(v); if (!t) throw unsupported('expected ' + v); i++; return t; }
		function bin(next, ops) {
			return function() {
				var l = next();
				for (;;) {
					var t = toks[i];
					if (!t || ops.indexOf(t.v) < 0 || (t.t !== 'op' && t.t !== 'name')) return l;
					i++; l = { k: 'bin', op: t.v, l: l, r: next() };
				}
			};
		}
		var orE = function() { return or(); };
		function primary() {
			var t = toks[i];
			if (!t) throw unsupported('unexpected end');
			if (t.t === 'str') { i++; return { k: 'lit', v: t.v }; }
			if (t.t === 'num') { i++; return { k: 'lit', v: t.v }; }
			if (t.t === 'var') { i++; return { k: 'var', v: t.v }; }
			if (t.v === '(') {
				i++;
				if (peek(')')) { i++; return { k: 'seq', items: [] }; }
				var e = orE(), seq = [e];
				while (peek(',')) { i++; seq.push(orE()); }
				eat(')');
				return seq.length > 1 ? { k: 'seq', items: seq } : e;
			}
			if (t.t === 'name' && toks[i + 1] && toks[i + 1].v === '(' && !/^(node|text|comment|element|attribute)$/.test(t.v)) {
				i += 2; var args = [];
				if (!peek(')')) { args.push(orE()); while (peek(',')) { i++; args.push(orE()); } }
				eat(')');
				return { k: 'fn', name: local(t.v), args: args };
			}
			return null;
		}
		function step() {
			var t = toks[i], axis = 'child', test;
			if (!t) throw unsupported('unexpected end');
			if (t.v === '.') { i++; return { axis: 'self', test: '*node', preds: [] }; }
			if (t.v === '..') { i++; return { axis: 'parent', test: '*node', preds: [] }; }
			if (t.v === '@') { i++; axis = 'attribute'; }
			else if (t.t === 'name' && toks[i + 1] && toks[i + 1].v === '::') {
				if (!AXES[t.v]) throw unsupported('the ' + t.v + ' axis');
				axis = t.v; i += 2;
			}
			var n = toks[i];
			if (!n) throw unsupported('unexpected end');
			if (n.v === '*') { i++; test = '*'; }
			else if (n.t === 'name' && toks[i + 1] && toks[i + 1].v === '(') {
				if (!/^(node|text)$/.test(n.v)) throw unsupported(n.v + '()');
				i += 2; eat(')'); test = '*' + n.v;
			} else if (n.t === 'name') { i++; test = n.v; }
			else throw unsupported('a step');
			var preds = [];
			while (peek('[')) { i++; preds.push(orE()); eat(']'); }
			return { axis: axis, test: test, preds: preds };
		}
		function path() {
			var abs = null, steps = [], start = primary();
			if (start) {
				var preds = [];
				while (peek('[')) { i++; preds.push(orE()); eat(']'); }
				if (preds.length) start = { k: 'filter', e: start, preds: preds };
				if (!peek('/') && !peek('//')) return start;
			} else if (peek('/') || peek('//')) {
				abs = toks[i].v; i++;
				if (abs === '//') steps.push({ axis: 'descendant-or-self', test: '*node', preds: [] });
				else if (!toks[i] || (toks[i].t === 'op' && !/^[@.*]$/.test(toks[i].v) && toks[i].v !== '..')) return { k: 'path', abs: true, from: null, steps: [] };
			}
			if (!start || abs) steps.push(step());
			while (peek('/') || peek('//')) {
				if (toks[i].v === '//') steps.push({ axis: 'descendant-or-self', test: '*node', preds: [] });
				i++; steps.push(step());
			}
			return { k: 'path', abs: !!abs, from: start, steps: steps };
		}
		function union() {
			var l = path();
			while (peek('|')) { i++; l = { k: 'union', l: l, r: path() }; }
			return l;
		}
		function unary() { if (peek('-')) { i++; return { k: 'neg', e: unary() }; } return union(); }
		var mul = bin(unary, ['*', 'div', 'mod']);
		var add = bin(mul, ['+', '-']);
		var cmp = bin(add, ['=', '!=', '<', '<=', '>', '>=', 'eq', 'ne', 'lt', 'le', 'gt', 'ge']);
		var and = bin(cmp, ['and']);
		var or = bin(and, ['or']);
		var ast = or();
		if (i < toks.length) throw unsupported('cannot read "' + toks.slice(i).map(function(t) { return t.v; }).join(' ') + '"');
		return ast;
	}

	// ---- evaluation ----------------------------------------------------------
	function toStr(v) {
		if (Array.isArray(v)) return v.length ? toStr(v[0]) : '';
		if (typeof v === 'boolean') return v ? 'true' : 'false';
		if (typeof v === 'number') return isNaN(v) ? 'NaN' : String(v);
		if (typeof v === 'object') return textOf(v);
		return String(v);
	}
	function toNum(v) { var s = toStr(v).trim(); return s === '' ? NaN : +s; }
	function toBool(v) {
		if (Array.isArray(v)) return v.length > 0;
		if (typeof v === 'number') return v !== 0 && !isNaN(v);
		if (typeof v === 'string') return v.length > 0;
		return !!v;
	}
	function cmpOne(op, a, b) {
		switch (op) {
			case '=': case 'eq': return a === b;
			case '!=': case 'ne': return a !== b;
			case '<': case 'lt': return a < b;
			case '<=': case 'le': return a <= b;
			case '>': case 'gt': return a > b;
			default: return a >= b;
		}
	}
	function compare(op, a, b) {
		var as = Array.isArray(a) ? a : [a], bs = Array.isArray(b) ? b : [b];
		if (typeof a === 'boolean' || typeof b === 'boolean') return cmpOne(op, toBool(a), toBool(b));
		var numeric = typeof a === 'number' || typeof b === 'number' || !/^(=|!=|eq|ne)$/.test(op);
		return as.some(function(x) {
			return bs.some(function(y) {
				return numeric ? cmpOne(op, toNum(x), toNum(y)) : cmpOne(op, toStr(x), toStr(y));
			});
		});
	}
	function nameTest(test, n) {
		if (test === '*node') return true;
		if (test === '*text') return typeof n === 'string';
		if (typeof n === 'string') return false;
		if (test === '*') return true;
		if (/:\*$/.test(test)) return true;
		return n.name === local(test);
	}
	function axisNodes(axis, n) {
		if (isAttr(n)) {
			if (axis === 'self') return [n];
			if (axis === 'parent') return [n.owner];
			if (axis === 'ancestor' || axis === 'ancestor-or-self') { var up = axis === 'ancestor-or-self' ? [n] : [], p = n.owner; while (p && p.name !== '#document') { up.push(p); p = p.parent; } return up; }
			return [];
		}
		if (typeof n === 'string') return axis === 'self' ? [n] : [];
		switch (axis) {
			case 'child': return n.children.slice();
			case 'descendant': return descAll(n, []);
			case 'descendant-or-self': return [n].concat(descAll(n, []));
			case 'self': return [n];
			case 'parent': return n.parent ? [n.parent] : [];
			case 'ancestor': case 'ancestor-or-self':
				var out = axis === 'ancestor-or-self' ? [n] : [], q = n.parent;
				while (q) { out.push(q); q = q.parent; }
				return out;
			case 'following-sibling': case 'preceding-sibling':
				if (!n.parent) return [];
				var sib = n.parent.children, k = sib.indexOf(n);
				return axis === 'following-sibling' ? sib.slice(k + 1) : sib.slice(0, k).reverse();
			case 'attribute':
				return Object.keys(n.attrs).map(function(a) { return { attr: local(a), qname: a, value: n.attrs[a], owner: n }; });
		}
		throw unsupported('the ' + axis + ' axis');
	}
	function descAll(n, out) { n.children.forEach(function(c) { out.push(c); if (isNode(c)) descAll(c, out); }); return out; }
	function applyPreds(items, preds, env) {
		preds.forEach(function(p) {
			var size = items.length;
			items = items.filter(function(it, k) {
				var v = ev(p, { node: it, pos: k + 1, size: size, vars: env.vars, root: env.root });
				return typeof v === 'number' ? v === k + 1 : toBool(v);
			});
		});
		return items;
	}
	function uniq(items) { var seen = []; return items.filter(function(x) { if (seen.indexOf(x) >= 0) return false; seen.push(x); return true; }); }
	var FN = {
		not: function(a) { return !toBool(a[0]); },
		'true': function() { return true; }, 'false': function() { return false; },
		'boolean': function(a) { return toBool(a[0]); },
		count: function(a) { return Array.isArray(a[0]) ? a[0].length : 1; },
		exists: function(a) { return Array.isArray(a[0]) ? a[0].length > 0 : true; },
		empty: function(a) { return Array.isArray(a[0]) ? !a[0].length : false; },
		string: function(a, c) { return toStr(a.length ? a[0] : c.node); },
		number: function(a, c) { return toNum(a.length ? a[0] : c.node); },
		'string-length': function(a, c) { return Array.from(toStr(a.length ? a[0] : c.node)).length; },
		'normalize-space': function(a, c) { return toStr(a.length ? a[0] : c.node).replace(/\s+/g, ' ').trim(); },
		contains: function(a) { return toStr(a[0]).indexOf(toStr(a[1])) >= 0; },
		'starts-with': function(a) { return toStr(a[0]).indexOf(toStr(a[1])) === 0; },
		'ends-with': function(a) { var s = toStr(a[0]), t = toStr(a[1]); return s.slice(s.length - t.length) === t; },
		'lower-case': function(a) { return toStr(a[0]).toLowerCase(); },
		'upper-case': function(a) { return toStr(a[0]).toUpperCase(); },
		concat: function(a) { return a.map(toStr).join(''); },
		matches: function(a) { return xre(a[1], a[2]).test(toStr(a[0])); },
		tokenize: function(a) { var s = toStr(a[0]); if (a.length < 2) return s.trim().split(/\s+/).filter(Boolean); return s.split(xre(a[1], a[2], 'g')); },
		name: function(a, c) { var n = a.length ? (Array.isArray(a[0]) ? a[0][0] : a[0]) : c.node; return n ? (isAttr(n) ? n.qname : n.qname || n.name || '') : ''; },
		'local-name': function(a, c) { var n = a.length ? (Array.isArray(a[0]) ? a[0][0] : a[0]) : c.node; return n ? (isAttr(n) ? n.attr : n.name || '') : ''; },
		position: function(a, c) { return c.pos; }, last: function(a, c) { return c.size; }
	};
	function xre(pat, flags, extra) {
		var f = toStr(flags || ''), p = toStr(pat);
		if (/[^ism]/.test(f)) throw unsupported('regex flag ' + f);
		// XML Schema regexes are anchored by the caller; \i \c and \p{Is…} blocks have no JS equivalent
		if (/\\[icIC]|\\[pP]\{Is/.test(p)) throw unsupported('regex class in ' + p);
		try { return new RegExp(p, f + (extra || '') + 'u'); } catch (e) {
			try { return new RegExp(p, f + (extra || '')); } catch (e2) { throw unsupported('regex ' + p); }
		}
	}
	function ev(x, c) {
		switch (x.k) {
			case 'lit': return x.v;
			case 'var':
				if (!c.vars || !(x.v in c.vars)) throw unsupported('$' + x.v);
				return c.vars[x.v];
			case 'neg': return -toNum(ev(x.e, c));
			case 'seq': return x.items.reduce(function(a, it) { return a.concat(ev(it, c)); }, []);
			case 'fn':
				if (!FN[x.name]) throw unsupported(x.name + '()');
				return FN[x.name](x.args.map(function(a) { return ev(a, c); }), c);
			case 'filter':
				var base = ev(x.e, c);
				return applyPreds(Array.isArray(base) ? base : [base], x.preds, c);
			case 'union':
				var l = ev(x.l, c), r = ev(x.r, c);
				if (!Array.isArray(l) || !Array.isArray(r)) throw unsupported('| on non-nodes');
				return uniq(l.concat(r));
			case 'path':
				var items = x.abs ? [c.root] : x.from ? (function(v) { return Array.isArray(v) ? v : [v]; })(ev(x.from, c)) : [c.node];
				x.steps.forEach(function(s) {
					var next = [];
					items.forEach(function(it) {
						if (typeof it !== 'object' && typeof it !== 'string') throw unsupported('a path from a ' + typeof it);
						var got = axisNodes(s.axis, it).filter(function(n) {
							if (s.axis === 'attribute') return s.test === '*' || n.attr === local(s.test);
							return nameTest(s.test, n);
						});
						next = next.concat(applyPreds(got, s.preds, c));
					});
					items = uniq(next);
				});
				return items;
			case 'bin':
				if (x.op === 'and') return toBool(ev(x.l, c)) && toBool(ev(x.r, c));
				if (x.op === 'or') return toBool(ev(x.l, c)) || toBool(ev(x.r, c));
				var a = ev(x.l, c), b = ev(x.r, c);
				if (x.op === '+') return toNum(a) + toNum(b);
				if (x.op === '-') return toNum(a) - toNum(b);
				if (x.op === '*') return toNum(a) * toNum(b);
				if (x.op === 'div') return toNum(a) / toNum(b);
				if (x.op === 'mod') return toNum(a) % toNum(b);
				return compare(x.op, a, b);
		}
		throw unsupported(x.k);
	}
	// does the expression reach for the document root?
	function absolute(x) {
		if (!x || typeof x !== 'object') return false;
		if (x.k === 'path' && x.abs) return true;
		return [x.l, x.r, x.e, x.from].some(absolute) || (x.args || []).concat(x.items || []).some(absolute) || (x.preds || []).some(absolute)
			|| (x.steps || []).some(function(s) { return s.preds.some(absolute); });
	}
	function xpath(expr, node, vars, root) {
		var r = root || node; while (r.parent) r = r.parent;
		return ev(typeof expr === 'string' ? parse(expr) : expr, { node: node, pos: 1, size: 1, vars: vars || {}, root: r });
	}

	// ---- reading the ODD's constraints ---------------------------------------
	/*
		One entry per <constraintSpec scheme="schematron">: its rules, each with
		a context (from sch:rule, or the enclosing elementSpec/attDef when the
		ODD leaves it implicit), its sch:let variables, and its asserts and
		reports. The ISO and the older 1.5 Schematron namespaces both read.
	*/
	function oddConstraints(odd) {
		var specs = [], ranges = [], re = /<elementSpec\b([^>]*?)(?:\/>|>([\s\S]*?)<\/elementSpec>)/g, m;
		while ((m = re.exec(odd))) ranges.push({ from: m.index, to: m.index + m[0].length, ident: attrsOf(m[1]).ident });
		var cs = /<constraintSpec\b([^>]*)>([\s\S]*?)<\/constraintSpec>/g, k = 0;
		while ((m = cs.exec(odd))) {
			var a = attrsOf(m[1]), at = m.index, owner = ranges.filter(function(r) { return r.from < at && at < r.to; })[0];
			k++;
			if (a.scheme && !/schematron/i.test(a.scheme)) continue;
			if (a.mode === 'delete') continue;
			// an attDef around it: the attribute it constrains
			var before = owner ? odd.slice(owner.from, at) : '', att = null;
			if (owner) { var defs = before.match(/<attDef\b[^>]*>/g) || [], closes = (before.match(/<\/attDef>/g) || []).length; if (defs.length > closes) att = attrsOf(defs[defs.length - 1]).ident; }
			var implicit = owner && owner.ident ? 'tei:' + owner.ident + (att ? '/@' + att : '') : null;
			var spec = { id: a.ident || 'constraint-' + k, element: owner && owner.ident || null, rules: [] };
			var body = m[2].replace(/<desc\b[\s\S]*?<\/desc>/g, ''), rr = /<(?:[\w-]+:)?rule\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?rule>/g, r, found = false;
			while ((r = rr.exec(body))) { found = true; spec.rules.push(ruleOf(attrsOf(r[1]).context || implicit, r[2])); }
			if (!found) spec.rules.push(ruleOf(implicit, body));
			specs.push(spec);
		}
		return specs;
	}
	function ruleOf(context, body) {
		var rule = { context: context, lets: [], tests: [] }, m, A = '((?:[^>"\']|"[^"]*"|\'[^\']*\')*?)';
		var lr = new RegExp('<(?:[\\w-]+:)?let\\b' + A + '\\/?>', 'g');
		while ((m = lr.exec(body))) { var la = attrsOf(m[1]); if (la.name && la.value) rule.lets.push({ name: la.name, value: la.value }); }
		var tr = new RegExp('<(?:[\\w-]+:)?(assert|report)\\b' + A + '(?:\\/>|>([\\s\\S]*?)<\\/(?:[\\w-]+:)?\\1>)', 'g');
		while ((m = tr.exec(body))) {
			var ta = attrsOf(m[2]);
			if (!ta.test) continue;
			rule.tests.push({ kind: m[1], test: ta.test, role: ta.role || '', id: ta.id || '', msg: m[3] || '' });
		}
		return rule;
	}
	// the message, with sch:name and sch:value-of filled in for this node
	function message(t, node, vars, tree) {
		return t.msg.replace(/<(?:[\w-]+:)?name\b[^>]*\/>/g, function() { return isAttr(node) ? node.qname : node.qname || node.name; })
			.replace(/<(?:[\w-]+:)?value-of\b([^>]*)\/>/g, function(_, a) {
				try { return toStr(xpath(attrsOf(a).select, node, vars, tree)); } catch (e) { return '…'; }
			})
			.replace(/<[^>]+>/g, '').replace(/&lt;/g, '\u2039').replace(/&gt;/g, '\u203a').replace(/&[\w#]+;/g, function(x) { return unent(x); })
			.replace(/\u2039/g, '<').replace(/\u203a/g, '>').replace(/\s+/g, ' ').trim() || (t.kind === 'assert' ? 'Assertion failed: ' : 'Reported: ') + t.test;
	}
	// a context pattern is a path matched anywhere; "tei:ab[@n] | tei:l" → each branch from //
	function contextPath(pat) {
		var depth = 0, cut = [0], i;
		for (i = 0; i < pat.length; i++) {
			var ch = pat[i];
			if (ch === '[' || ch === '(') depth++; else if (ch === ']' || ch === ')') depth--;
			else if (ch === '|' && !depth) cut.push(i + 1);
		}
		return cut.map(function(s, j) { var b = pat.slice(s, j + 1 < cut.length ? cut[j + 1] - 1 : pat.length).trim(); return /^\//.test(b) ? b : '//' + b; }).join(' | ');
	}

	/*
		Run the constraints over a document or a phase's fragment.
		opts.fragment: the XML is one phase's piece, so a rule that starts from
		the document root (an absolute path) waits for Assemble rather than
		failing on a piece that was never meant to hold the header.
		Returns {failures: [{id, message, count, find}], unchecked: [{id, test, why}]}.
	*/
	var MAX_NODES = 20000;
	function runSchematron(specs, xml, opts) {
		opts = opts || {};
		var failures = {}, order = [], unchecked = [], tree = null;
		function skip(id, test, why) { unchecked.push({ id: id, test: test, why: why }); }
		specs.forEach(function(spec) {
			var matched = [];   // within one constraint (a pattern), the first rule that fits a node wins
			spec.rules.forEach(function(rule) {
				if (!rule.context) { rule.tests.forEach(function(t) { skip(spec.id, t.test, 'no context'); }); return; }
				if (opts.fragment && (/^\s*\//.test(rule.context) || rule.tests.some(function(t) { try { return absolute(parse(t.test)); } catch (e) { return false; } }))) {
					rule.tests.forEach(function(t) { skip(spec.id, t.test, 'checked on the whole edition, at Assemble'); });
					return;
				}
				var nodes;
				try { tree = tree || xmlTree(xml); nodes = xpath(contextPath(rule.context), tree, {}, tree); }
				catch (e) { if (e.code !== UNSUPPORTED) throw e; rule.tests.forEach(function(t) { skip(spec.id, t.test, 'context: ' + e.message); }); return; }
				if (!Array.isArray(nodes)) return;
				nodes = nodes.filter(function(n) { return matched.indexOf(n) < 0; }).slice(0, MAX_NODES);
				matched = matched.concat(nodes);
				var parsed = [];
				try { rule.tests.forEach(function(t) { parsed.push(parse(t.test)); }); }
				catch (e) { if (e.code !== UNSUPPORTED) throw e; rule.tests.forEach(function(t) { skip(spec.id, t.test, e.message); }); return; }
				var dead = {};
				nodes.forEach(function(n) {
					var vars = {};
					try { rule.lets.forEach(function(l) { vars[l.name] = xpath(l.value, n, vars, tree); }); }
					catch (e) { if (e.code !== UNSUPPORTED) throw e; rule.tests.forEach(function(t, j) { if (!dead[j]) { dead[j] = 1; skip(spec.id, t.test, 'let: ' + e.message); } }); return; }
					rule.tests.forEach(function(t, j) {
						if (dead[j]) return;
						var v;
						try { v = toBool(xpath(parsed[j], n, vars, tree)); }
						catch (e) { if (e.code !== UNSUPPORTED) throw e; dead[j] = 1; skip(spec.id, t.test, e.message); return; }
						if (t.kind === 'assert' ? v : !v) return;
						var msg = message(t, n, vars, tree), key = spec.id + '\u0000' + msg;
						if (!failures[key]) { failures[key] = { id: t.id || spec.id, message: msg, role: t.role, count: 0, find: [] }; order.push(key); }
						failures[key].count++;
						var el = isAttr(n) ? n.owner : n;
						if (el && el.tag && failures[key].find.indexOf(el.tag) < 0 && failures[key].find.length < 6) failures[key].find.push(el.tag);
					});
				});
			});
		});
		// one row per rule a test could not be read for, not one per node
		var seen = {};
		unchecked = unchecked.filter(function(u) { var k = u.id + '\u0000' + u.test; if (seen[k]) return false; seen[k] = 1; return true; });
		return { failures: order.map(function(k) { return failures[k]; }), unchecked: unchecked };
	}

	/*
		EpiDoc's conventions for the two Leiden signs every phase writes, as ODD
		constraints the Schema phase may adopt: <supplied> says why the text was
		supplied, and <gap> says why and how much is missing.
	*/
	var SCH = 'xmlns:sch="http://purl.oclc.org/dsdl/schematron"';
	var EPIDOC_CONSTRAINTS =
		'<constraintSpec ident="epidoc-supplied-reason" scheme="schematron"><desc>EpiDoc: supplied text says why it was supplied.</desc><constraint>'
		+ '<sch:rule ' + SCH + ' context="tei:supplied"><sch:assert test="@reason">&lt;supplied&gt; needs @reason (lost, omitted, illegible, subaudible, undefined).</sch:assert></sch:rule></constraint></constraintSpec>\n'
		+ '<constraintSpec ident="epidoc-gap-extent" scheme="schematron"><desc>EpiDoc: a gap says why text is missing and how much.</desc><constraint>'
		+ '<sch:rule ' + SCH + ' context="tei:gap"><sch:assert test="@reason">&lt;gap&gt; needs @reason (lost, illegible, omitted).</sch:assert>'
		+ '<sch:assert test="@extent or (@unit and (@quantity or (@atLeast and @atMost)))">&lt;gap&gt; needs @unit with @quantity (or @atLeast and @atMost), or @extent.</sch:assert></sch:rule></constraint></constraintSpec>\n';

	E.xmlTree = xmlTree; E.xpath = xpath; E.xpathParse = parse; E.oddConstraints = oddConstraints; E.runSchematron = runSchematron; E.EPIDOC_CONSTRAINTS = EPIDOC_CONSTRAINTS;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
