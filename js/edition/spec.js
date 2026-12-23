/*
	edition/spec.js - TEI P5 itself, as THREAD3's tools ask about it: what an
	element is, what it may hold, which attributes it takes and which values
	they allow. The answers come from the spec index compiled from TEI's own
	source (scripts/build-tei-spec.mjs -> data/schema/tei-spec.js), narrowed
	by the project's approved ODD when a project is given. Nothing about TEI
	is written here by hand.

	  specElement(name)                 { name, module, gloss, desc, text, children, required, atts, example }
	  specAllowed(name, project)        is the element in this project's schema?
	  childrenAllowed(parent, project)  the elements <parent> may hold here
	  specAttributes(name, project)     { att: { dt, req, gloss, values, closed } }, ODD lists applied
	  specCheck(xml, project)           children and closed values TEI or the ODD forbid
	  specText(elements, project)       the same facts, as lines for a model's prompt

	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), oddRules = late('oddRules'), xmlTree = late('xmlTree');

	// attributes too general to help a model place an element
	var SKIP = /^(xml:.*|rend|rendition|style|cert|resp|generatedBy|scope|evidence|instant|source|precision|full|status|ana|facs|corresp|sameAs|copyOf|next|prev|exclude|select|change|hand|seq|n)$/;
	var DATA = null;
	function data() {
		if (DATA) return DATA;
		if (typeof T3SPEC_DATA !== 'undefined') DATA = T3SPEC_DATA;   // eslint-disable-line no-undef
		else if (typeof require === 'function') { try { DATA = require('../../data/schema/tei-spec.js'); } catch (e) {} }
		return DATA;
	}
	function specReady() { return !!data(); }

	var cache = {};
	function specElement(name) {
		var d = data(), r = d && d.el[name];
		if (!r) return null;
		if (cache[name]) return cache[name];
		var atts = {};
		Object.keys(r.a || {}).forEach(function(k) { atts[k] = d.atts[r.a[k]]; });
		return (cache[name] = { name: name, module: r.m, gloss: r.g || '', desc: r.d || '', text: !!r.t, any: !!r.any,
			children: r.c == null ? [] : d.sets[r.c], required: r.req || [], atts: atts, example: r.eg || '', classes: r.cls || [] });
	}

	// the approved ODD's rules, read once per ODD text
	var rulesMemo = { odd: null, rules: null };
	function rulesOf(project) {
		var odd = project && project.phases ? approvedWork(project, 'odd') : null;
		if (!odd) return null;
		if (rulesMemo.odd !== odd) { rulesMemo.odd = odd; rulesMemo.rules = oddRules(odd); }
		return rulesMemo.rules;
	}
	function specAllowed(name, project) {
		var el = specElement(name);
		if (!el) return false;
		var r = rulesOf(project);
		if (!r || name === 'TEI') return true;
		if (r.excluded.indexOf(name) >= 0) return false;
		if (r.allowed.indexOf(name) >= 0) return true;
		if (r.closed) return false;
		return r.modules.indexOf(el.module) >= 0;
	}
	function childrenAllowed(parent, project) {
		var el = specElement(parent);
		if (!el) return [];
		return el.children.filter(function(c) { return specAllowed(c, project); });
	}
	function specAttributes(name, project) {
		var el = specElement(name), r = rulesOf(project), out = {};
		if (!el) return out;
		Object.keys(el.atts).forEach(function(k) {
			var a = el.atts[k], o = { dt: a.dt || '', req: !!a.req, gloss: a.g || '' };
			if (a.v) { o.values = a.v.map(function(v) { return v[0]; }); o.glosses = a.v.map(function(v) { return v[1] || ''; }); o.closed = a.vt === 'closed'; }
			var odd = r && r.values[name + '/@' + k];
			if (odd) { o.values = odd; o.glosses = odd.map(function() { return ''; }); o.closed = true; }
			if (r && (r.required[name] || []).indexOf(k) >= 0) o.req = true;
			out[k] = o;
		});
		return out;
	}

	/*
		What TEI or the approved ODD forbids in a piece of markup: an element
		inside a parent whose content model does not admit it, and a value
		outside a closed list. Only elements the index knows are judged; text,
		namespaced attributes and elements outside TEI are left alone, so the
		check never guesses.
	*/
	function specCheck(xml, project) {
		if (!specReady() || !xml) return [];
		var out = [], seen = {}, root;
		try { root = xmlTree(String(xml)); } catch (e) { return []; }
		function note(kind, msg) { if (!seen[msg]) { seen[msg] = 1; out.push({ kind: kind, msg: msg }); } }
		(function walk(n) {
			n.children.forEach(function(c) {
				if (!c || typeof c !== 'object') return;
				var pel = n.name !== '#document' && specElement(n.name), el = specElement(c.name);
				if (pel && el && !pel.any && pel.children.indexOf(c.name) < 0)
					note('child', '<' + c.name + '> cannot go inside <' + n.name + '> (TEI P5)');
				if (el) {
					var atts = specAttributes(c.name, project);
					Object.keys(c.attrs || {}).forEach(function(k) {
						var a = atts[k];
						if (!a || !a.closed || !a.values) return;
						var v = String(c.attrs[k]).trim(), toks = a.dt === 'enumerated' || /^\S+$/.test(v) ? [v] : v.split(/\s+/);
						toks.forEach(function(t) {
							if (t && a.values.indexOf(t) < 0 && (k !== 'type' || v.indexOf(' ') < 0))
								note('value', '<' + c.name + ' ' + k + '="' + t + '">: the schema allows only ' + a.values.join(', '));
						});
					});
				}
				walk(c);
			});
		})(root);
		return out;
	}

	/*
		The prompt's account of each element a phase may write: its gloss, what
		it may hold (among the elements this project allows) and the attributes
		with a fixed or suggested list. A few lines per element, never the spec.
	*/
	function specText(elements, project) {
		if (!specReady()) return '';
		var lines = [];
		(elements || []).forEach(function(e) {
			var el = specElement(e);
			if (!el) return;
			var kids = childrenAllowed(e, project), atts = specAttributes(e, project), parts = [];
			var holds = el.text && kids.length ? 'text and elements' : el.text ? 'text' : kids.length ? 'elements only, no text directly' : 'nothing (empty)';
			parts.push(holds + (kids.length && kids.length <= 24 ? ': ' + kids.join(', ') : kids.length ? ' (' + kids.length + ' kinds)' : ''));
			if (el.required.length) parts.push('requires ' + el.required.join(', '));
			var listed = Object.keys(atts).filter(function(k) { return atts[k].values && atts[k].values.length <= 20 && !SKIP.test(k); })
				.map(function(k) { return '@' + k + (atts[k].closed ? ' one of ' : ' e.g. ') + atts[k].values.join('|'); });
			var req = Object.keys(atts).filter(function(k) { return atts[k].req; }).map(function(k) { return '@' + k; });
			if (req.length) parts.push('must have ' + req.join(', '));
			if (listed.length) parts.push(listed.join('; '));
			lines.push('- ' + e + (el.gloss ? ' (' + el.gloss + ')' : '') + ': ' + parts.join('; '));
		});
		return lines.length ? 'From the TEI P5 ' + data().version + ' specification, narrowed by the approved schema:\n' + lines.join('\n') : '';
	}

	/*
		Attributes a model invented on a TEI element (@indent, @lang on <hi>)
		taken out, @lang turned into @xml:lang. Only elements the index knows
		are touched; namespaced attributes are kept.
	*/
	function repairAttributes(xml, project) {
		var removed = [];
		if (!specReady() || !xml) return { work: xml, removed: removed };
		var work = String(xml).replace(/<([A-Za-z][\w]*)(\s[^<>]*?)(\/?)>/g, function(all, name, attrs, slash) {
			if (!specElement(name)) return all;
			var known = specAttributes(name, project), changed = false;
			var out = attrs.replace(/\s+([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/g, function(a, k, v) {
				if (k.indexOf(':') >= 0 || k === 'xmlns' || known[k]) return a;
				changed = true;
				if (k === 'lang' && !/\sxml:lang\s*=/.test(attrs)) { removed.push('@lang on <' + name + '> → @xml:lang'); return ' xml:lang=' + v; }
				removed.push('@' + k + ' on <' + name + '>');
				return '';
			});
			return changed ? '<' + name + out + slash + '>' : all;
		});
		return { work: work, removed: removed };
	}

	/*
		A note whose prose names a tag ("every <pc> after it", or a quoted
		earlier draft) is not well-formed. Inside each <note> whose own tags do
		not balance, every < and > is written as text, so the words stay and
		the markup is read as words, not as elements.
	*/
	function balanced(s) {
		var st = [], re = /<(\/?)([A-Za-z][\w:.-]*)[^<>]*?(\/?)>/g, m;
		if (/<(?![A-Za-z\/!?])/.test(s)) return false;
		while ((m = re.exec(s))) {
			if (m[3]) continue;
			if (!m[1]) st.push(m[2]); else if (st.pop() !== m[2]) return false;
		}
		return !st.length;
	}
	function escapeNoteMarkup(xml) {
		var fixed = 0;
		var work = String(xml || '').replace(/(<note\b[^<>]*>)([\s\S]*?)(<\/note>)/g, function(all, open, body, close) {
			// a nested note: leave it to the validator
			if (/<note\b/.test(body) || balanced(body)) return all;
			fixed++;
			return open + body.replace(/</g, '&lt;').replace(/>/g, '&gt;') + close;
		});
		return { work: work, fixed: fixed };
	}

	/*
		The edition's own RELAX NG schema: tei_all.rng with every element the
		approved ODD leaves out made <notAllowed/>, so the content models TEI
		gives the remaining elements are checked exactly (an element out of
		place, a required child the ODD dropped), as odd2relax would. Closed
		value lists and required attributes stay with specCheck and oddCheck:
		an element takes most attributes from shared classes, which a schema
		cannot narrow for one element without rewriting the classes.
		Null when the project has no approved ODD.
	*/
	var GLOSS_MARKUP = { standOff: 1, spanGrp: 1, span: 1, classDecl: 1, taxonomy: 1, category: 1, catDesc: 1 }; // THREAD3 writes the interlinear and the senses with these itself, whatever the ODD says
	var schemaMemo = { key: null, rng: null };
	function oddSchema(teiRng, project) {
		var r = rulesOf(project);
		if (!r || !teiRng || !specReady()) return null;
		var key = rulesMemo.odd.length + ':' + teiRng.length;
		if (schemaMemo.key === key && schemaMemo.odd === rulesMemo.odd) return schemaMemo.rng;
		var out = 0;
		var rng = String(teiRng).replace(/(<define name="([^"]+)">)\s*<element name="([^"]+)">[\s\S]*?<\/element>\s*(<\/define>)/g, function(all, open, def, el, close) {
			if (def !== el || GLOSS_MARKUP[el] || specAllowed(el, project) || !specElement(el)) return all;
			out++;
			return open + '<notAllowed/>' + close;
		}).replace(/(<!--\nSchema generated)/, '<!-- THREAD3: narrowed to the ODD "' + (r.ident || '') + '" (' + '%OUT% elements left out) -->$1');
		rng = rng.replace('%OUT%', out);
		schemaMemo = { key: key, odd: rulesMemo.odd, rng: rng };
		return rng;
	}
	/*
		xmllint names the parent where a left-out element stands ("Did not
		expect element ab there"), not the element: put first one error per
		left-out element, at its line, so the editor sees the cause.
	*/
	function schemaErrors(errors, doc, project) {
		var out = [], seen = {}, lines = String(doc || '').split('\n');
		lines.forEach(function(l, i) {
			var re = /<([A-Za-z][\w.-]*)[\s/>]/g, m;
			while ((m = re.exec(l))) {
				var el = m[1];
				if (seen[el] || GLOSS_MARKUP[el] || !specElement(el) || specAllowed(el, project)) continue;
				seen[el] = 1;
				out.push({ line: i + 1, message: '<' + el + '> is not in this edition\'s ODD' });
			}
		});
		return out.concat(errors || []);
	}

	E.oddSchema = oddSchema; E.schemaErrors = schemaErrors;
	E.repairAttributes = repairAttributes; E.escapeNoteMarkup = escapeNoteMarkup;
	E.specReady = specReady; E.specElement = specElement; E.specAllowed = specAllowed; E.childrenAllowed = childrenAllowed;
	E.specAttributes = specAttributes; E.specCheck = specCheck; E.specText = specText;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
