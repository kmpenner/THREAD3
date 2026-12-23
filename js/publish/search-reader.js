/*
	publish/search-reader.js - what search.html does in the reader's browser.
	Part of T3PUB. searchHTML() (site-search.js) writes searchReader into the
	page with searchMatcher(), fold(), translit() and refFind() beside it; nothing else is in scope.

	A search can be cited and checked: the whole of it is in the address, the
	passages found can be saved as a table, and a search that finds nothing, or
	that counts parts of words, says so. Typed:
	  word        as the menus say: contains, starts with, ends with, whole word; * is a wildcard
	  "a phrase"  these whole words in this order, in one passage; any style of quotation marks
	  -word       leaves out passages with this whole word, or a form of this lemma; also -"a phrase"
*/
(function(P) {
	/*
		What a search means, apart from any page: fold() and translit() are handed
		in, so that search.html and the assistant's search_text find the same.
	*/
	function searchMatcher(fold, translit) {
		// words without punctuation, for phrases; a wildcard stays when it was typed
		function toks(t, wild) { return (wild ? String(t).split("*").map(fold).join("*") : fold(t)).replace(/['\u2019\u02bc\u1fbd\u1fbf]/g, "").split(wild ? /[^\p{L}\p{N}\p{M}*]+/u : /[^\p{L}\p{N}\p{M}]+/u).filter(Boolean); }
		// an index entry made ready to be searched
		function prep(e) {
			e.lemOf = {};
			e.lem.forEach(function(p) { e.lemOf[fold(p[0])] = (e.lemOf[fold(p[0])] || "") + " " + fold(p[1]); });
			e.key = fold(e.text + " " + e.trans + " " + e.notes.join(" ") + " " + e.lem.map(function(p) { return p[1]; }).join(" ") + " " + (e.sem || []).map(function(x) { return [x.id, x.label].concat(x.domains.map(function(y) { return y.label; })).join(" "); }).join(" "));
			e.words = e.key.split(/[\s.,;:·;!?\u0387\u05c3]+/).filter(Boolean);
			return e;
		}
		// does a word fit what was typed, under one of the menu's ways of matching?
		function fit(f, t, how) {
			if (t.indexOf("*") >= 0) return new RegExp("^" + t.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(f);
			return how === "starts" ? f.indexOf(t) === 0 : how === "ends" ? f.length >= t.length && f.lastIndexOf(t) === f.length - t.length : how === "exact" ? f === t : f.indexOf(t) >= 0;
		}
		// what was typed, or the Greek it spells in Latin letters
		function alts(t) {
			var wild = t.indexOf("*") >= 0, a = [wild ? t.split("*").map(fold).join("*") : fold(t)], g = wild ? t.split("*").map(function(p) { return fold(translit(p)); }).join("*") : fold(translit(t));
			if (g && g.replace(/\*/g, "") && a.indexOf(g) < 0) a.push(g);
			return a.filter(function(x) { return x && x.replace(/\*/g, ""); });
		}
		function parse(s) {
			var out = [], m, re = /(?:^|\s)([-\u2212\u2013]?)(?:"([^"]*)"|\u201c([^\u201c\u201d]*)[\u201c\u201d]|\u201d([^\u201d]*)\u201d|\u201e([^\u201c\u201d]*)[\u201c\u201d]|\u00ab([^\u00bb]*)\u00bb|\u00bb([^\u00ab]*)\u00ab|(\S+))(?=\s|$)/g;
			while ((m = re.exec(s))) {
				var quoted = m.slice(2, 8).filter(function(x) { return x != null; })[0], not = !!m[1], t = quoted != null ? quoted : m[8].replace(/^["\u201c\u201d\u201e\u00ab\u00bb]+|["\u201c\u201d\u201e\u00ab\u00bb]+$/g, "");
				if (quoted != null || not) {
					var ws = toks(t, true).map(function(w) { var a = alts(w); return a.length ? a : ["*"]; });
					if (ws.some(function(w) { return w[0] !== "*"; })) out.push({ typed: t.trim(), not: not, words: ws, phrase: quoted != null });
				} else { var a = alts(t); if (a.length) out.push({ typed: t, alts: a }); }
			}
			return out;
		}
		// where a phrase stands in a run of words: the index of each word that belongs to it
		function at(ts, words) {
			var on = {};
			for (var i = 0; i + words.length <= ts.length; i++) if (words.every(function(w, k) { return w.some(function(a) { return fit(ts[i + k], a, "exact"); }); })) words.forEach(function(w, k) { on[i + k] = 1; });
			return on;
		}
		function has(e, x) {
			e.runs ||= [e.text, e.trans].concat(e.notes).map(function(t) { return toks(t); });
			return e.runs.some(function(ts) { return Object.keys(at(ts, x.words)).length; })
				|| (x.not && !x.phrase && x.words.length === 1 && e.lem.some(function(p) { return x.words[0].some(function(a) { return fit(fold(p[1]), a, "exact"); }); }));
		}
		function word(e, x, how) { return x.alts.some(function(t) { return t.indexOf("*") < 0 && how === "contains" ? e.key.indexOf(t) >= 0 : e.words.some(function(w) { return fit(w, t, how); }); }); }
		function term(e, x, how) { return x.not ? !has(e, x) : x.words ? has(e, x) : word(e, x, how); }
		return { prep: prep, toks: toks, fit: fit, at: at, parse: parse, has: has, term: term };
	}
	function searchReader(systems, m, names, namesMeant) {
		var prep = m.prep, toks = m.toks, fit = m.fit, at = m.at, parse = m.parse, has = m.has, term = m.term;
		var d = document, $ = function(id) { return d.getElementById(id); };
		var idx = JSON.parse($("idx").textContent), q = $("q"), hits = $("hits"), count = $("count"), why = $("why"), tools = $("tools"), place = $("place"), mode = $("mode"), combine = $("combine"), work = $("work"), facets = $("facets");
		var MORPH = ["Tense", "Voice", "Mood", "Case", "Number", "Gender", "Person"], said2 = $("names"), groups = {}, found = [], missing = [];
		function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
		function sname(y) { return y.label && /\d/.test(y.id) ? y.id + " " + y.label : y.label || y.id; }
		function put(g, v, e) { g = (groups[g] ||= {}); if ((g[v] ||= []).indexOf(e) < 0) g[v].push(e); }
		idx.forEach(function(e) {
			prep(e);
			(e.pos || []).forEach(function(p) { put("Part of speech", p, e); });
			(e.sem || []).forEach(function(x) { x.domains.forEach(function(y) { put("Semantic domain", sname(y), e); }); put("Sense", sname(x), e); });
			(e.wf || []).forEach(function(w) { MORPH.forEach(function(k) { if (w[k]) put(k, w[k], e); }); });
		});
		names.forEach(function(x) { x.at.forEach(function(i) { put(x.group, x.name, idx[i]); }); });
		facets.innerHTML = Object.keys(groups).map(function(g) {
			var vs = Object.keys(groups[g]), many = vs.length > 20;
			return "<fieldset><legend>" + esc(g) + "</legend>" + (many ? "<details><summary>" + vs.length + " to choose from</summary>" : "")
				+ vs.sort(function(a, b) { return groups[g][b].length - groups[g][a].length || a.localeCompare(b); }).map(function(v) { return "<label><input type=\"checkbox\" data-g=\"" + esc(g) + "\" value=\"" + esc(v) + "\"> " + esc(v) + " <span class=\"n\">" + groups[g][v].length + "</span></label>"; }).join(" ")
				+ (many ? "</details>" : "") + "</fieldset>";
		}).join("");
		facets.hidden = !Object.keys(groups).length;
		if ($("filters")) $("filters").hidden = facets.hidden;

		function name(x) { return x.phrase ? "\u201c" + x.typed + "\u201d" : x.typed; }

		function mark(t, terms, e, how) {
			var bits = String(t).split(/(\s+)/), run = [], from = [], on = {};
			bits.forEach(function(b, i) { toks(b).forEach(function(w) { run.push(w); from.push(i); }); });
			terms.forEach(function(x) { if (x.words && !x.not) Object.keys(at(run, x.words)).forEach(function(k) { on[from[k]] = 1; }); });
			return bits.map(function(w, i) {
				var p = /[.,;:·;!?\u0387\u05c3]+$/.exec(w), core = p ? w.slice(0, p.index) : w, f = fold(core), l = e.lemOf[f] || "";
				return f && (on[i] || terms.some(function(x) { return x.alts && x.alts.some(function(a) { return fit(f, a, how) || l.split(" ").some(function(y) { return y && fit(y, a, how); }); }); })) ? "<mark>" + esc(core) + "</mark>" + esc(p ? p[0] : "") : esc(w);
			}).join("");
		}
		// the names ticked, with the spellings the text has; and an offer of those that a word typed could mean
		function boxOf(x) { return [].filter.call(facets.querySelectorAll("input"), function(b) { return b.getAttribute("data-g") === x.group && b.value === x.name; })[0]; }
		function spelled(x) { return x.forms.slice(0, 12).map(function(f) { return "<span class=\"t\">" + esc(f[0]) + "</span> " + f[1]; }).join(", ") + (x.forms.length > 12 ? " and " + (x.forms.length - 12) + " more" : ""); }
		function wordsOf(x) { return x.alts ? [x.alts] : x.words; }
		function toNames(ticked, pos, allowed) {
			if (!said2) return;
			var lines = ticked.filter(function(x) { return x.ref; }).map(function(x) {
				return "<p><b>" + esc(x.name) + "</b> in the text: " + spelled(x) + "." + x.urls.map(function(u) { return " <a href=\"" + esc(u) + "\">" + esc(u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").replace(/\/.*\//, "/").replace("/", " ")) + "</a>"; }).join("") + "</p>";
			});
			var words = [].concat.apply([], pos.map(wordsOf)), meant = namesMeant(names, words, m).filter(function(x) { return ticked.indexOf(x) < 0 && x.at.some(function(i) { return found.indexOf(idx[i]) < 0 && allowed(idx[i]); }); });
			lines = lines.concat(meant.slice(0, 5).map(function(x) {
				return "<p>The name <b>" + esc(x.name) + "</b> is in passages not found here. It is tagged in " + n(x.at.length) + ": " + spelled(x) + ". <button type=\"button\" data-n=\"" + names.indexOf(x) + "\">Find every spelling</button></p>";
			}));
			if (meant.length > 5) lines.push("<p>" + (meant.length - 5) + " more names fit. See the boxes under \u201cNarrow by grammar, names or meaning\u201d.</p>");
			said2.innerHTML = lines.join("") + (lines.length && said2.getAttribute("data-unchecked") ? "<p>No editor has checked which spellings belong to which name.</p>" : "");
		}
		// the name in place of the words that led to it; the rest of the search stays
		function takeName(x) {
			var b = boxOf(x); if (!b) return;
			q.value = parse(q.value).filter(function(t) { return t.not || !wordsOf(t).every(function(w) { return namesMeant([x], [w], m).length || x.forms.concat([[x.name]], x.also.map(function(a) { return [a]; })).some(function(f) { return toks(f[0]).some(function(k) { return w.some(function(a) { return fit(k, a, "exact"); }); }); }); }); })
				.map(function(t) { return (t.not ? "-" : "") + (t.phrase ? "\"" + t.typed + "\"" : t.typed); }).join(" ");
			b.checked = true; var fold2 = b.closest("details"); if (fold2) fold2.open = true;
			changed();
		}
		function toPlace() {
			if (!systems.length || !place) return;
			var t = q.value.trim(), li = !/\d/.test(t) ? [] : systems.map(function(s) {
				var i = refFind(s.units, t); if (!i.length) return "";
				var a = s.units[i[0]], b = s.units[i[i.length - 1]];
				return "<a href=\"index.html#ref=" + s.id + ":" + encodeURIComponent(a[0] + (a === b ? "" : "-" + b[0])) + "\">" + esc(a[1] + (a === b ? "" : " \u2013 " + b[1])) + "</a> (" + esc(s.name) + ")";
			}).filter(Boolean);
			place.innerHTML = li.length ? "Go to " + li.join(" or ") : "";
		}
		function n(k) { return k + (k === 1 ? " passage" : " passages"); }
		function checked() { return [].slice.call(facets.querySelectorAll("input:checked")).map(function(c) { return { g: c.getAttribute("data-g"), v: c.value }; }); }
		function href(e) { return (e.href || "index.html") + "#" + e.id.replace(/ /g, "%20"); }

		function run() {
			toPlace();
			var how = mode ? mode.value : "contains", any = !!combine && combine.value === "any", terms = parse(q.value), boxes = checked(), mo = {}, conds = [];
			var pos = terms.filter(function(x) { return !x.not; }), test = function(x) { return function(e) { return term(e, x, how); }; };
			// each thing asked, on its own, so that an empty result can say which of them is to blame
			if (any && pos.length > 1) conds.push({ say: "the words typed", ok: function(e) { return pos.some(function(x) { return term(e, x, how); }); } });
			else pos.forEach(function(x) { conds.push({ say: name(x), ok: test(x), typed: 1 }); });
			terms.forEach(function(x) { if (x.not) conds.push({ say: "leaving out " + name(x), ok: test(x) }); });
			boxes.forEach(function(b) {
				if (MORPH.indexOf(b.g) >= 0) (mo[b.g] ||= []).push(b.v);
				else conds.push({ say: b.g + ": " + b.v, ok: function(e) { return ((groups[b.g] || {})[b.v] || []).indexOf(e) >= 0; } });
			});
			var mk = Object.keys(mo);
			if (mk.length) conds.push({ say: mk.map(function(k) { return k + ": " + mo[k].join(" or "); }).join(", "), ok: function(e) { return (e.wf || []).some(function(w) { return mk.every(function(k) { return mo[k].indexOf(w[k]) >= 0; }); }); } });
			if (conds.length && work && work.value) conds.push({ say: "the work " + work.value, ok: function(e) { return e.work === work.value; } });
			var having = function(cs) { return idx.filter(function(e) { return cs.every(function(c) { return c.ok(e); }); }); };

			// the boxes may be folded away, so say how many are at work
			if ($("ticked")) $("ticked").textContent = boxes.length ? " (" + boxes.length + " ticked)" : "";
			var ask = [];
			if (q.value.trim()) ask.push("q=" + encodeURIComponent(q.value.trim()));
			if (how !== "contains") ask.push("match=" + how);
			if (any) ask.push("any=1");
			if (work && work.value) ask.push("work=" + encodeURIComponent(work.value));
			boxes.forEach(function(b) { ask.push("f=" + encodeURIComponent(b.g + ":" + b.v)); });
			try { history.replaceState(null, "", ask.length ? "?" + ask.join("&") : location.pathname); } catch (e) { /* a page with no address of its own */ }

			found = conds.length ? having(conds) : [];
			if (tools) tools.hidden = !found.length;
			var said = missing.length ? ["This link also asked for " + missing.join(", ") + ", which this edition does not have."] : [];
			var ticked = names.filter(function(x) { return boxes.some(function(b) { return b.g === x.group && b.v === x.name; }); });
			toNames(ticked, pos, function(e) { return conds.every(function(c) { return c.typed || c.say === "the words typed" || c.ok(e); }); });
			var lit = [].concat.apply([], ticked.map(function(x) { return x.forms.map(function(f) { return { words: toks(f[0]).map(function(w) { return [w]; }) }; }); })).filter(function(x) { return x.words.length; });
			if (!conds.length) { hits.innerHTML = ""; count.textContent = ""; if (why) why.textContent = said.join(" "); return; }
			count.textContent = n(found.length) + (found.length > 300 ? " (the first 300 shown)" : "");
			if (!found.length) {
				var typed = conds.filter(function(c) { return c.typed; });
				if (conds.length > 1 && typed.length) said.push("On its own: " + typed.map(function(c) { return name2(c.say) + " " + having([c]).length; }).join(", ") + ".");
				if (conds.length > 1) conds.forEach(function(c) { var k = having(conds.filter(function(x) { return x !== c; })).length; if (k) said.push("Without " + (c.typed ? name2(c.say) : c.say) + ": " + n(k) + "."); });
				var loose = pos.some(function(x) { return x.words && x.words.length > 1; }) && idx.filter(function(e) { return conds.every(function(c) { return c.typed || c.ok(e); }) && pos.every(function(x) { return x.words ? x.words.every(function(w) { return has(e, { words: [w] }); }) : term(e, x, how); }); }).length;
				if (loose && !any) said.push("With the words of the phrase in any order: " + n(loose) + ".");
				if (how !== "contains" && pos.some(function(x) { return x.alts; })) {
					var wide = idx.filter(function(e) { return conds.every(function(c) { return c.typed || c.say === "the words typed" || c.ok(e); }) && pos[any ? "some" : "every"](function(x) { return term(e, x, "contains"); }); }).length;
					if (wide) said.push("With \u201ccontains\u201d instead: " + n(wide) + ".");
				}
				if (!said.length) said.push(pos.some(function(x) { return x.alts; }) ? "Nothing here has this, even as part of a word. Try fewer letters, or * for the letters you are unsure of." : "No passage has this" + (pos.some(function(x) { return x.phrase; }) ? " phrase, or all its words in another order." : "."));
			} else if (how === "contains" && pos.some(function(x) { return x.alts && x.alts[0].indexOf("*") < 0; })) {
				// finding too much is the quieter mistake: say how many have the words whole
				var whole = found.filter(function(e) { return pos[any ? "some" : "every"](function(x) { return term(e, x, "exact"); }); }).length;
				if (whole < found.length) said.push("Parts of words count too: " + (whole ? n(whole) + (whole === 1 ? " has" : " have") : "none has") + " " + (pos.length > 1 ? "whole words" : "the whole word") + ".");
			}
			if (why) why.textContent = said.join(" ");
			hits.innerHTML = found.slice(0, 300).map(function(e) {
				return "<li><a href=\"" + esc((e.href || "index.html") + "#" + e.id).replace(/ /g, "%20") + "\">" + (e.work ? esc(e.work) + ", " : "") + esc(e.n || e.id) + "</a>" + (e.refs || e.pb ? " <span class=\"pb\">" + esc(e.refs || e.pb) + "</span>" : "") + (e.work && e.unchecked ? " <span class=\"pb\">(" + esc(e.unchecked) + " not checked by an editor)</span>" : "")
					+ "<div class=\"t\"" + (e.lang || d.documentElement && hits.getAttribute && hits.getAttribute("data-lang") ? " lang=\"" + esc(e.lang || hits.getAttribute("data-lang")) + "\"" : "") + ">" + mark(e.text, terms.concat(lit), e, how) + "</div>"
					+ (e.trans ? "<div class=\"tr\">" + mark(e.trans, terms, e, how) + "</div>" : "")
					+ e.notes.map(function(x) { return mark(x, terms.concat(lit), { lemOf: {} }, how); }).filter(function(x) { return x.indexOf("<mark>") >= 0; }).map(function(x) { return "<div class=\"nt\">" + x + "</div>"; }).join("") + "</li>";
			}).join("");
		}
		function name2(t) { return /^\u201c/.test(t) ? t : "\u201c" + t + "\u201d"; }

		function table() {
			var cell = function(t) { t = String(t == null ? "" : t); return /[",\r\n]/.test(t) ? "\"" + t.replace(/"/g, "\"\"") + "\"" : t; };
			var works = idx.some(function(e) { return e.work; }), rows = [(works ? ["work"] : []).concat(["passage", "place", "text", "translation", "notes", "link", "review"])];
			found.forEach(function(e) { rows.push((works ? [e.work] : []).concat([e.n || e.id, e.refs || e.pb, e.text, e.trans, e.notes.join(" | "), new URL(href(e), location.href).href, e.unchecked ? "not checked by an editor: " + e.unchecked : ""])); });
			return "\ufeff" + rows.map(function(r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n";
		}
		if ($("csv")) $("csv").onclick = function() {
			var u = URL.createObjectURL(new Blob([table()], { type: "text/csv" })), a = d.createElement("a");
			a.href = u; a.download = ("search " + (q.value.trim() || "passages")).replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/-$/, "").slice(0, 60) + ".csv";
			d.body.append(a); a.click(); a.remove(); setTimeout(function() { URL.revokeObjectURL(u); }, 10000);
		};
		if ($("copy")) $("copy").onclick = function() {
			var said = $("copied"), show = function() { said.textContent = "Copy it from here: " + location.href; };
			try { navigator.clipboard.writeText(location.href).then(function() { said.textContent = "Copied."; }, show); } catch (e) { show(); }
		};
		function changed() { missing = []; if ($("copied")) $("copied").textContent = ""; run(); }
		q.addEventListener("input", changed);
		if (said2 && said2.addEventListener) said2.addEventListener("click", function(ev) { var b = ev.target.closest("button[data-n]"); if (b) { takeName(names[+b.getAttribute("data-n")]); q.focus(); } });
		[mode, combine, work, facets].forEach(function(x) { if (x) x.addEventListener("change", changed); });

		// a link brings its whole search back
		var asked = String(location.search || "").replace(/^\?/, "").split("&").filter(Boolean).map(function(p) { var i = p.indexOf("="), v = i < 0 ? "" : p.slice(i + 1).replace(/\+/g, " "); try { v = decodeURIComponent(v); } catch (e) { /* as it stands */ } return [i < 0 ? p : p.slice(0, i), v]; });
		asked.forEach(function(p) {
			var pick = function(s, v) { if (s && [].some.call(s.options, function(o) { return o.value === v; })) s.value = v; else return true; };
			if (p[0] === "q") q.value = p[1];
			else if (p[0] === "match") pick(mode, p[1]);
			else if (p[0] === "any") pick(combine, p[1] === "1" ? "any" : "all");
			else if (p[0] === "work") { if (pick(work, p[1])) missing.push("the work " + p[1]); }
			else if (p[0] === "name") {
				var tick = names.filter(function(x) { return x.id === p[1] || x.name === p[1]; }).map(boxOf).filter(Boolean)[0];
				if (tick) { tick.checked = true; var fold3 = tick.closest("details"); if (fold3) fold3.open = true; } else missing.push("the name " + p[1]);
			}
			else if (p[0] === "f") {
				var i = p[1].indexOf(":"), box = [].filter.call(facets.querySelectorAll("input"), function(b) { return b.getAttribute("data-g") === p[1].slice(0, i) && b.value === p[1].slice(i + 1); })[0];
				// an older link has a spelling where the name now stands
				if (!box) names.some(function(x) { return x.group === p[1].slice(0, i) && x.forms.some(function(f) { return f[0] === p[1].slice(i + 1); }) && (box = boxOf(x)); });
				if (box) { box.checked = true; var fold2 = box.closest("details"); if (fold2) fold2.open = true; } else missing.push(p[1].replace(":", ": "));
			}
		});
		if (asked.length) run();
	}
	P.searchReader = searchReader; P.searchMatcher = searchMatcher;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
