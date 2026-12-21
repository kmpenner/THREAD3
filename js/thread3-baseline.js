/*
	thread3-baseline.js - the deterministic collation baseline.

	The benchmark's third finding is that a language model's priors overwrite
	the ink: asked to collate, it can report the reading it expects a witness
	to have rather than the one the witness has. Aligning words needs no
	judgement, so THREAD3 does it without a model. This witness's approved
	text is aligned, reference unit by reference unit, with every other
	witness the project holds (a material carrying TEI <ab n="...">, such as
	a witness the editor adds in Collate), by VMRCOLLATE's
	Needleman-Wunsch aligner.

	The result serves three ways:
	  - as a draft in its own right ("Align algorithmically"), in the same TEI
	    the collation editor edits;
	  - as an input to the model's draft, so the model classifies and explains
	    variants instead of recalling them;
	  - as the yardstick for the curator's checks: readings the model gives a
	    witness that the witness's text does not contain, and variants the
	    alignment finds that the model's draft leaves out.

	Nothing here calls a model, and the same input always gives the same
	output.

	Depends on VMRCOLLATE (vmr-collate.js).
*/

var T3BASE = (function() {

	// --- reference units ---------------------------------------------------

	// "1:16", "1:16b", "Isa 1:16", "1:16-17" and "T1B23K1V16" all name 1:16
	function unitKey(n) {
		n = String(n || '').trim();
		var m = n.match(/K(\d+)V(\d+)$/);
		if (m) return +m[1] + ':' + +m[2];
		m = n.match(/(\d+)[:.](\d+)/);
		return m ? +m[1] + ':' + +m[2] : n;
	}

	function decode(s) {
		return s.replace(/&#x([0-9a-f]+);/gi, function(m, h) { return String.fromCodePoint(parseInt(h, 16)); })
			.replace(/&#(\d+);/g, function(m, d) { return String.fromCodePoint(+d); })
			.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
	}

	/*
		A corrected witness holds two texts: the first hand's, as the scribe
		wrote it (the ECM's "*"), and the text after every correction.
		HyperCollate collates the two as layers of one witness; THREAD3
		collates the first hand under the witness's own siglum and the
		corrections as a witness of their own (see build). layer 'orig' (the
		default) or 'corr' picks one text out of <subst>, <del>, <add> and an
		IGNTP-style <app> of first hand and corrector. Run together, as they
		used to be, the two texts make words no hand wrote (λογοςλογον).

		An <add> in another language, typed as a gloss, or in the margin
		without a hand or type="correction" is a gloss: in neither text.
	*/
	function isGloss(attrs) {
		return /\btype="gloss"/.test(attrs) || /\bxml:lang=/.test(attrs)
			|| (/\bplace="[^"]*margin/.test(attrs) && !/\bhand=|\btype="correction"/.test(attrs));
	}
	function layerText(s, layer) {
		var corr = layer === 'corr';
		return s
			.replace(/<app\b[^>]*>([\s\S]*?)<\/app>/g, function(m, body) {
				var rs = [];
				body.replace(/<(lem|rdg)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g, function(mm, tag, attrs, inner) { rs.push({ attrs: attrs, inner: inner || '' }); return mm; });
				if (!rs.length) return ' ';
				var first = rs.filter(function(r) { return /\btype="orig"|\bhand="#?(?:firsthand|\*)"/.test(r.attrs); })[0] || rs[0];
				var later = rs.filter(function(r) { return r !== first; });
				return (corr && later.length ? later[later.length - 1] : first).inner;
			})
			.replace(/<subst\b[^>]*>([\s\S]*?)<\/subst>/g, function(m, body) {
				if (corr) return body.replace(/<del\b[^>]*\/>|<del\b[^>]*>[\s\S]*?<\/del>/g, '').replace(/<\/?add\b[^>]*>/g, '');
				return body.replace(/<add\b[^>]*\/>|<add\b[^>]*>[\s\S]*?<\/add>/g, '')
					// a first hand erased past reading leaves its word unknown: lacunose, as a supplied word is
					.replace(/<del\b[^>]*>(?:(?!<\/del>)[\s\S])*<gap\b(?:(?!<\/del>)[\s\S])*<\/del>/g, '<supplied></supplied>')
					.replace(/<\/?del\b[^>]*>/g, '');
			})
			.replace(/<add\b([^>]*)>([\s\S]*?)<\/add>/g, function(m, attrs, inner) { return isGloss(attrs) ? ' ' : corr ? inner : ''; })
			.replace(/<(?:add|del)\b[^>]*\/>/g, '')
			.replace(corr ? /<del\b[^>]*>[\s\S]*?<\/del>/g : /<\/?del\b[^>]*>/g, '');
	}

	// the hands named by the corrections in a stretch of text
	function handsIn(s) {
		var out = [];
		String(s || '').replace(/<(add|del|subst|rdg|lem|mod|restore)\b([^>]*)>/g, function(m, tag, attrs) {
			var h = attrs.match(/\bhand="#?([^"]+)"/);
			if (h && !/^(?:firsthand|\*|orig)$/i.test(h[1]) && !(tag === 'add' && isGloss(attrs)) && out.indexOf(h[1]) < 0) out.push(h[1]);
			return m;
		});
		return out;
	}

	/*
		The words of one unit as the collation compares them: the running text
		of one layer (above) with marginalia, notes and editorial supplements
		removed, expansions and regularisations preferred, words joined across
		a break="no".
	*/
	function unitWords(inner, layer) {
		var s = layerText(String(inner || '').replace(/<(note|fw|metamark)\b[\s\S]*?<\/\1>/g, ' '), layer)
			// a word partly supplied is a word the witness only partly has: it is
			// lacunose there, so the whole word drops out, not just the letters
			.replace(/<w\b[^>]*>(?:(?!<\/w>)[\s\S])*?<supplied\b[\s\S]*?<\/w>/g, ' ')
			.replace(/[^\s<>]*(?:<(?!supplied)[^>]*>[^\s<>]*)*<supplied\b[\s\S]*?<\/supplied>[^\s<>·,;.:]*/g, ' ')
			.replace(/<choice>([\s\S]*?)<\/choice>/g, function(c, body) {
				var pick = body.match(/<(expan|reg|corr)\b[^>]*>([\s\S]*?)<\/\1>/);
				return pick ? pick[2] : body;
			})
			.replace(/<(lb|cb|pb|milestone)\b[^>]*break="no"[^>]*\/>/g, '')
			.replace(/<(lb|cb|pb|milestone|gap|space)\b[^>]*\/>/g, ' ')
			.replace(/<\/?w\b[^>]*>/g, ' ')
			.replace(/<[^>]+>/g, '');
		return decode(s).replace(/[·,;.:··]/g, ' ').split(/\s+/).filter(Boolean);
	}

	/*
		{ "1:16": [words], ... } from TEI with <ab n="...">, or CTS/CLLG
		<div type="textpart" n="..."> or <div n="...">. units is the first hand;
		corrAll is the corrected text of every unit, corr only of the units a
		correction changes, and hands the correctors named there.
	*/
	function unitsOf(xml) {
		var out = {}, order = [], all = {}, hands = [], lemmas = {};
		function put(k, inner) {
			var w = unitWords(inner);
			if (!w.length) return;
			// each word's @lemma, kept only where the <w> elements line up one to one with the words
			var lm = [], lr = /<w\b([^>]*)>/g, x;
			while ((x = lr.exec(inner))) { var a = /\blemma="([^"]*)"/.exec(x[1]); lm.push(a ? a[1] : ''); }
			lemmas[k] = (lemmas[k] || []).concat(lm.length === w.length ? lm : w.map(function() { return ''; }));
			var c = unitWords(inner, 'corr');
			if (!out[k]) { out[k] = []; all[k] = []; order.push(k); }
			out[k] = out[k].concat(w);
			all[k] = all[k].concat(c);
			if (c.join(' ') !== w.join(' ')) handsIn(inner).forEach(function(h) { if (hands.indexOf(h) < 0) hands.push(h); });
		}
		var text = String(xml || '');
		if (/<ab\b[^>]*\bn=/.test(text)) {
			text.replace(/<ab\b([^>]*)>([\s\S]*?)<\/ab>/g, function(m, attrs, inner) {
				var n = attrs.match(/\bn="([^"]*)"/);
				if (n) put(unitKey(n[1]), inner);
				return m;
			});
		} else if (/<div\b[^>]*\bn=/.test(text)) {
			// CTS/CLLG textparts, nested (<div n="1"><div n="16">) or flat (<div n="1:16">);
			// text belongs to the innermost numbered div, keyed by the numbers of all its ancestors
			var stack = [], parts = text.split(/(<\/?div\b[^>]*>)/);
			parts.forEach(function(p) {
				if (/^<div\b/.test(p)) { var n = p.match(/\bn="([^"]*)"/); if (!/\/>$/.test(p)) stack.push(n ? n[1] : null); return; }
				if (/^<\/div/.test(p)) { stack.pop(); return; }
				var path = stack.filter(function(n) { return n !== null; });
				if (path.length) put(unitKey(path.join(':')), p);
			});
			// a chapter's own text (a heading) is not a unit when the chapter has numbered verses in it
			order = order.filter(function(k) {
				var sub = order.some(function(o) { return o !== k && o.indexOf(k + ':') === 0; });
				if (sub) { delete out[k]; delete all[k]; }
				return !sub;
			});
		}
		var corr = {};
		order.forEach(function(k) { if (all[k].join(' ') !== out[k].join(' ')) corr[k] = all[k]; });
		return { units: out, order: order, corr: corr, corrAll: all, hands: hands, lemmas: lemmas };
	}

	// --- orthographic hint -------------------------------------------------

	/*
		A rule-based guess, offered for the curator to confirm: two readings
		that differ only by movable nu, iotacism or a common vowel interchange
		are marked type="orthographic". The guess never removes a variant.
	*/
	function skeleton(s) {
		return VMRCOLLATE.normalizeToken(s)
			.replace(/ς/g, 'σ')
			.replace(/ν(?=\s|$)/g, '')
			.replace(/ει|οι|υι|η|υ/g, 'ι')
			.replace(/αι/g, 'ε')
			.replace(/ω/g, 'ο');
	}

	// --- the baseline ------------------------------------------------------

	function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function xmlId(s) { var t = String(s).replace(/[^A-Za-z0-9_.-]/g, ''); return /^[A-Za-z_]/.test(t) ? t : 'w' + t; }

	/*
		self:   { id, label, xml }                     this witness
		others: [ { id, label, desc, source, xml } ]   the comparison witnesses
		returns { xml, apps, witnesses, units, unshared }

		units keeps every witness's words per unit, so the checks can later ask
		whether a reading the model reports is really in the witness.
	*/
	function build(self, others, opts) {
		opts = opts || {};
		var ruled = opts.rules && opts.rules.length && typeof T3TOOLS !== 'undefined'
			? function(t) { return T3TOOLS.applyRulesText(t, opts.rules); } : null;
		// spelling-variant dictionary (collationSettings.variantDict): formal variants
		// compare as their normalized form; readings it makes equal are orthographic
		var vdict = opts.variantDict && typeof T3TOOLS !== 'undefined' && T3TOOLS.parseVariantDict
			? T3TOOLS.parseVariantDict(opts.variantDict) : (Array.isArray(opts.variantDict) ? opts.variantDict : []);
		var dicted = vdict.length && typeof T3TOOLS !== 'undefined' && T3TOOLS.variantForm
			? function(t) { return T3TOOLS.variantForm(t, vdict); } : null;
		var me = { id: xmlId(self.id || 'this'), label: self.label || 'this witness', desc: self.desc || '', parsed: unitsOf(self.xml) };
		var wits = (others || []).map(function(o) {
			return { id: xmlId(o.id), label: o.label || o.id, desc: o.desc || '', source: o.source || '', parsed: o.units ? { units: o.units, order: Object.keys(o.units) } : unitsOf(o.xml) };
		}).filter(function(w) { return w.id !== me.id && w.parsed.order.length; });

		/*
			A corrected witness's corrections, as a witness of their own beside
			its first hand (Ac beside A, linked by corresp="#A"). It is collated
			only in the units a correction changes, and cited only where it
			differs from the first hand: an uncited correction witness reads
			with its first hand, as in the ECM.
		*/
		var taken = {}, subs = [];
		[me].concat(wits).forEach(function(w) { taken[w.id] = 1; });
		[me].concat(wits).forEach(function(w) {
			var corr = w.parsed.corr;
			if (!corr || !Object.keys(corr).length) return;
			var id = xmlId(w.id + 'c');
			while (taken[id]) id += 'c';
			taken[id] = 1;
			var hands = w.parsed.hands || [];
			subs.push({ id: id, of: w.id, label: /\s/.test(w.label) ? w.label + ' (corr.)' : w.label + 'c',
				desc: 'corrections in ' + w.label + (hands.length ? ' (' + hands.join(', ') + ')' : ''), source: '',
				parsed: { units: corr, order: Object.keys(corr) }, all: w.parsed.corrAll });
		});

		var apps = [], unshared = [];
		me.parsed.order.forEach(function(n) {
			var present = wits.filter(function(w) { return w.parsed.units[n]; });
			if (!present.length) { unshared.push(n); return; }
			// a witness without this unit (a lost leaf) is lacunose in every variation unit of it
			var absent = wits.filter(function(w) { return !w.parsed.units[n]; }).map(function(w) { return w.id; });
			var here = [me].concat(present);
			here = here.concat(subs.filter(function(s) { return s.parsed.units[n] && here.some(function(w) { return w.id === s.of; }); }));
			var table = VMRCOLLATE.collate(here.map(function(w) {
				var lm = opts.match === 'lemma' && w.parsed.lemmas && w.parsed.lemmas[n];
				return { id: w.id, label: w.label, words: lm && lm.length === w.parsed.units[n].length ? w.parsed.units[n].map(function(t, i) { return lm[i] ? { text: t, lemma: lm[i] } : t; }) : w.parsed.units[n] };
			}), { base: me.id, algorithm: opts.algorithm, match: opts.match, variantDict: vdict });
			apps = apps.concat(unitApps(n, table, here, ruled, dicted).map(function(a) { a.lac = absent.concat(a.lac); return a; }));
		});
		// the collation's discounted list: variant types the editor has chosen not to record
		var ignore = opts.ignore || [];
		var ignored = 0;
		if (ignore.length) apps = apps.filter(function(a) {
			a.rdgs = a.rdgs.filter(function(r) { var drop = ignore.indexOf(r.type) >= 0; if (drop) ignored++; return !drop; });
			if (ignore.indexOf('lacuna') >= 0 && a.lac.length) { ignored += a.lac.length; a.lac = []; }
			return a.rdgs.length;
		});

		var units = {};
		[me].concat(wits).forEach(function(w) { units[w.id] = w.parsed.units; });
		// the full corrected text, so a reading claimed for the corrections can be checked in any unit
		subs.forEach(function(s) { units[s.id] = s.all; });

		// each witness followed by its corrections; corrections never cited are not declared
		var cited = {};
		apps.forEach(function(a) { [a.lem].concat(a.rdgs).forEach(function(r) { r.wits.forEach(function(id) { cited[id] = 1; }); }); });
		var all = [], listed = [];
		[me].concat(wits).forEach(function(w) {
			all.push(w); listed.push(w);
			subs.forEach(function(s) { if (s.of === w.id) { all.push(s); if (cited[s.id]) listed.push(s); } });
		});

		var xml = '<listWit>\n'
			+ listed.map(function(w) {
				return '  <witness xml:id="' + esc(w.id) + '"' + (w.of ? ' corresp="#' + esc(w.of) + '"' : '') + (w.source ? ' source="' + esc(w.source) + '"' : '') + '>'
					+ '<abbr type="siglum">' + esc(w.label) + '</abbr>' + (w.desc ? ' ' + esc(w.desc) : '') + '</witness>';
			}).join('\n')
			+ '\n</listWit>\n<div type="collation" resp="#thread3-aligner">\n'
			+ (apps.length ? apps.map(appXML).join('\n') : '  <p>No variation between the witnesses compared.</p>')
			+ '\n</div>';

		return { xml: xml, apps: apps, units: units, unshared: unshared, ignored: ignored, ignore: ignore,
			witnesses: all.map(function(w) {
				var o = { id: w.id, label: w.label, source: w.source };
				if (w.of) { o.of = w.of; o.cited = !!cited[w.id]; }
				return o;
			}) };
	}

	/*
		The variation units within one reference unit: runs of adjacent
		columns where the witnesses disagree. A witness that starts late or
		stops early (a verse divided across a page) is lacunose at the edges,
		not omitting, so it takes no part in those columns.
	*/
	function unitApps(n, table, wits, ruled, dicted) {
		var span = {};
		wits.forEach(function(w) {
			var first = -1, last = -1;
			table.columns.forEach(function(c, i) { if (c.readings[w.id]) { if (first < 0) first = i; last = i; } });
			span[w.id] = [first, last];
		});
		// corrections and the hand they correct cover the same stretch: a word erased
		// at the end is an omission by the corrector, a word added there one by the first hand
		var parentOf = {};
		wits.forEach(function(w) {
			if (!w.of || !span[w.of]) return;
			parentOf[w.id] = w.of;
			var a = span[w.of], b = span[w.id];
			var u = a[0] < 0 ? b : b[0] < 0 ? a : [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
			span[w.of] = u.slice(); span[w.id] = u.slice();
		});
		function inSpan(id, i) { return i >= span[id][0] && i <= span[id][1]; }
		var meId = wits[0].id;

		var varies = table.columns.map(function(c, i) {
			if (!inSpan(meId, i)) return false;
			var forms = {};
			wits.forEach(function(w) {
				if (!inSpan(w.id, i)) return;
				var r = c.readings[w.id];
				forms[r ? r.compare : ''] = 1;
			});
			return Object.keys(forms).length > 1;
		});

		var out = [];
		for (var i = 0; i < varies.length; ++i) {
			if (!varies[i]) continue;
			var j = i;
			while (j + 1 < varies.length && varies[j + 1]) ++j;
			var readings = {}, order = [];
			wits.forEach(function(w) {
				if (!inSpan(w.id, i) || !inSpan(w.id, j)) return;
				var toks = table.columns.slice(i, j + 1).map(function(c) { return c.readings[w.id]; }).filter(Boolean);
				var key = toks.map(function(t) { return t.compare; }).join(' ');
				if (!readings[key]) { readings[key] = { text: toks.map(function(t) { return t.text; }).join(' '), compare: key, wits: [] }; order.push(key); }
				readings[key].wits.push(w.id);
			});
			if (order.length > 1) {
				var lemKey = order.filter(function(k) { return readings[k].wits.indexOf(meId) >= 0; })[0];
				var lem = readings[lemKey];
				// where the unit stands in this witness's words, as the ITSEE collation editor counts:
				// word k is position 2k, and an addition after word k the gap 2k+1
				var before = 0, inside = 0;
				table.columns.forEach(function(c, ci) { if (c.readings[meId]) { if (ci < i) before++; else if (ci <= j) inside++; } });
				out.push({
					n: n,
					from: inside ? 2 * (before + 1) : 2 * before + 1,
					to: inside ? 2 * (before + inside) : 2 * before + 1,
					lem: lem,
					// begun late or ended early: lacunose here, which is not the same as omitting
					lac: wits.filter(function(w) { return !inSpan(w.id, i) || !inSpan(w.id, j); }).map(function(w) { return w.id; }),
					rdgs: order.filter(function(k) { return k !== lemKey; }).map(function(k) {
						var r = readings[k];
						r.type = !r.text ? 'omission' : !lem.text ? 'addition'
							: skeleton(r.text) === skeleton(lem.text) || (ruled && ruled(r.text) === ruled(lem.text)) || (dicted && dicted(r.text) === dicted(lem.text)) ? 'orthographic' : 'substantive';
						return r;
					})
				});
			}
			i = j;
		}
		// corrections are cited only where they differ from the first hand
		if (Object.keys(parentOf).length) out = out.filter(function(a) {
			[a.lem].concat(a.rdgs).forEach(function(r) {
				r.wits = r.wits.filter(function(id) { return !parentOf[id] || r.wits.indexOf(parentOf[id]) < 0; });
			});
			a.rdgs = a.rdgs.filter(function(r) { return r.wits.length; });
			a.lac = a.lac.filter(function(id) { return !parentOf[id]; });
			return a.rdgs.length;
		});
		// an addition and an omission of the same words in one unit is a transposition
		var moved = [];
		out.forEach(function(a) {
			a.rdgs.forEach(function(r) {
				var words = r.type === 'addition' ? r.compare : r.type === 'omission' ? a.lem.compare : null;
				if (!words) return;
				var mate = out.some(function(b) {
					return b !== a && b.rdgs.some(function(q) {
						return q.wits.join() === r.wits.join() && (r.type === 'addition' ? q.type === 'omission' && b.lem.compare === words : q.type === 'addition' && q.compare === words);
					});
				});
				if (mate) moved.push(r);
			});
		});
		moved.forEach(function(r) { r.type = 'transposition'; });
		return out;
	}

	function appXML(a) {
		function wit(ids) { return ids.map(function(id) { return '#' + id; }).join(' '); }
		return '  <app n="' + esc(a.n) + '">'
			+ '<lem wit="' + wit(a.lem.wits) + '"' + (a.lem.text ? '>' + esc(a.lem.text) + '</lem>' : '/>')
			+ a.rdgs.map(function(r) {
				return '<rdg wit="' + wit(r.wits) + '" type="' + r.type + '"' + (r.text ? '>' + esc(r.text) + '</rdg>' : '/>');
			}).join('')
			// TEI-CAT: every witness is accounted for in every unit, so a lacuna is said, not left silent
			+ (a.lac && a.lac.length ? '<witDetail type="lac" wit="' + wit(a.lac) + '"/>' : '')
			+ '</app>';
	}

	// --- comparing a draft with the baseline --------------------------------

	function compareForm(text) {
		return unitWords(text).map(VMRCOLLATE.normalizeToken).filter(Boolean).join(' ');
	}

	function siglaOf(xml) {
		// the draft's own witness ids, each with the siglum or label it gives
		var map = {};
		String(xml || '').replace(/<witness\b([^>]*)>([\s\S]*?)<\/witness>/g, function(m, attrs, body) {
			var id = attrs.match(/xml:id="([^"]+)"/);
			if (!id) return m;
			var ab = body.match(/<abbr\b[^>]*>([\s\S]*?)<\/abbr>/) || body.match(/<idno\b[^>]*>([\s\S]*?)<\/idno>/);
			map[id[1]] = [id[1]].concat(ab ? [decode(ab[1].replace(/<[^>]+>/g, '')).trim()] : []);
			return m;
		});
		return map;
	}

	/*
		How a draft collation stands against the baseline.
		  unsupported: a reading the draft gives a witness THREAD3 has text for,
		               which that witness's text for the unit does not contain
		  missed:      a baseline variant with no app in the draft giving that
		               witness that reading
		  unverifiable: witnesses the draft cites that THREAD3 has no text for
	*/
	function compare(draftXML, base) {
		var known = {};
		base.witnesses.forEach(function(w) {
			known[w.id.toLowerCase()] = w.id; known[String(w.label).toLowerCase()] = w.id;
			// "A*" is A's first hand, which is what A is collated as
			if (!w.of) known[String(w.label).toLowerCase() + '*'] = known[w.id.toLowerCase() + '*'] = w.id;
		});
		var meId = base.witnesses[0].id;
		var sigla = siglaOf(draftXML);
		function resolve(tok) {
			var id = tok.replace(/^#/, '');
			var names = sigla[id] || [id];
			for (var k = 0; k < names.length; ++k) {
				var hit = known[String(names[k]).toLowerCase()];
				if (hit) return hit;
			}
			return /^(this|self|base)$/i.test(id) ? meId : null;
		}

		var claims = [], unverifiable = {};
		String(draftXML || '').replace(/<app\b([^>]*)>([\s\S]*?)<\/app>/g, function(m, attrs, body) {
			var nAttr = attrs.match(/\bn="([^"]*)"/);
			var n = nAttr ? unitKey(nAttr[1]) : '';
			body.replace(/<(lem|rdg)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g, function(mm, tag, a2, inner) {
				var w = a2.match(/\bwit="([^"]*)"/);
				// an emendation (Constitute) is no witness's reading: it is not attributed to the base witness
				var toks = w ? w[1].trim().split(/\s+/) : (tag === 'lem' && !/\btype="(conjecture|emendation)"/.test(a2) ? ['#' + meId] : []);
				toks.forEach(function(t) {
					var id = resolve(t);
					if (!id) { unverifiable[t.replace(/^#/, '')] = 1; return; }
					claims.push({ n: n, wit: id, text: decode((inner || '').replace(/<[^>]+>/g, '')).trim(), form: compareForm(inner || ''), tag: tag });
				});
				return mm;
			});
			return m;
		});

		var unsupported = [];
		claims.forEach(function(c) {
			if (!c.form) return;   // an omission says nothing checkable about words
			var words = base.units[c.wit] && base.units[c.wit][c.n];
			if (!words) {
				unsupported.push({ n: c.n, wit: c.wit, text: c.text, why: 'no text for ' + c.n + ' in ' + c.wit });
				return;
			}
			var hay = ' ' + words.map(VMRCOLLATE.normalizeToken).join(' ') + ' ';
			if (hay.indexOf(' ' + c.form + ' ') < 0) unsupported.push({ n: c.n, wit: c.wit, text: c.text, why: 'not in ' + c.wit + '’s text of ' + c.n });
		});

		/*
			A draft may cut its units wider than the aligner (καὶ δεῦτε διελεγχθῶμεν
			for an omitted καὶ), so a variant counts as recorded when the draft
			gives that witness, in that unit, a reading containing it (or, for an
			omission, any reading of its own).
		*/
		var missed = [];
		base.apps.forEach(function(a) {
			a.rdgs.forEach(function(r) {
				r.wits.forEach(function(w) {
					var found = claims.some(function(c) {
						return c.n === a.n && c.wit === w && c.tag === 'rdg'
							&& (r.compare ? (' ' + c.form + ' ').indexOf(' ' + r.compare + ' ') >= 0 : true);
					});
					if (!found) missed.push({ n: a.n, wit: w, text: r.text || 'om.', lem: a.lem.text || 'om.', type: r.type });
				});
			});
		});

		return { unsupported: unsupported, missed: missed, unverifiable: Object.keys(unverifiable) };
	}

	// --- the response a deterministic draft hands to the Guided Edition ----

	function response(base, opts) {
		opts = opts || {};
		var names = base.witnesses.slice(1).filter(function(w) { return !w.of; }).map(function(w) { return w.label; });
		var corrs = base.witnesses.filter(function(w) { return w.of && w.cited; }).map(function(w) { return w.label; });
		var counts = { substantive: 0, orthographic: 0, omission: 0, addition: 0, transposition: 0 };
		var lacs = 0;
		base.apps.forEach(function(a) { a.rdgs.forEach(function(r) { counts[r.type]++; }); if (a.lac && a.lac.length) lacs++; });
		var notes = 'Aligned by THREAD3’s Needleman–Wunsch aligner, without a model, against '
			+ (names.length ? names.join(', ') : 'no other witness') + '. '
			+ base.apps.length + ' variation unit(s): ' + counts.substantive + ' substantive, ' + counts.orthographic
			+ ' probably orthographic, ' + counts.omission + ' omission(s), ' + counts.addition + ' addition(s), '
			+ counts.transposition + ' reading(s) in a transposition. '
			+ 'type="orthographic" is a rule-based guess (movable nu, iotacism, vowel interchange, and the project’s regularisation rules) for you to confirm. '
			+ (base.ignored ? base.ignored + ' reading(s) of type ' + base.ignore.join(', ') + ' left out, as the collation settings ask. ' : '')
			+ 'Editorially supplied text is excluded; a witness that begins or ends inside a unit is lacunose there, not omitting'
			+ (lacs ? ', and is recorded with <witDetail type="lac"> (' + lacs + ' unit(s))' : '') + '.'
			+ (corrs.length ? ' A corrected witness is collated as its first hand, under its own siglum, and its corrections as a witness of their own ('
				+ corrs.join(', ') + ', with corresp to the first hand), cited only where they differ from the first hand.' : '')
			+ (base.unshared.length ? ' No other witness has ' + base.unshared.join(', ') + '.' : '')
			+ (base.otherScript && base.otherScript.length ? ' Not collated, being in another script: ' + base.otherScript.join(', ') + ' (use them in Parallels).' : '');
		return '=== WORK ===\n' + base.xml + '\n\n=== NOTES ===\n' + notes + '\n\n=== STATUS ===\n' + (names.length ? 'done' : 'need_materials') + '\n';
	}

	// --- gathering the witnesses -------------------------------------------

	function squash(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

	/*
		This witness and every comparison witness the project holds: each
		material carrying TEI <ab n="...">, including the witnesses the editor
		adds in Collate (witnessTEI). Nothing comes from outside the project.

		v11n is VMRV11N, used only to read the section's first reference.
		Resolves to null when this witness has no approved text to collate yet.
	*/
	function liteV11n() {
		return {
			parse: function(s) {
				var m = /([A-Za-z0-9\s]+?)\s+(\d+):(\d+)/.exec(String(s || ''));
				if (!m) return null;
				var code = m[1].trim() + ' ' + (+m[2]) + ':' + (+m[3]);
				return { start: code };
			},
			format: function(v) { return String(v || ''); }
		};
	}
	// the script most of a text's letters are in: 'Hebr', 'Grek', 'Syrc', 'Latn' ... or null
	function scriptOf(xml) {
		var t = String(xml || '').replace(/<[^>]*>/g, ' '), n = {}, best = null;
		[['Hebr', /[\u05D0-\u05EA]/g], ['Grek', /[\u0370-\u03FF\u1F00-\u1FFF]/g], ['Syrc', /[\u0710-\u074F]/g], ['Arab', /[\u0620-\u064A]/g], ['Copt', /[\u2C80-\u2CFF\u03E2-\u03EF]/g], ['Ethi', /[\u1200-\u137F]/g], ['Armn', /[\u0531-\u0587]/g], ['Latn', /[A-Za-z]/g]].forEach(function(p) { n[p[0]] = (t.match(p[1]) || []).length; });
		Object.keys(n).forEach(function(k) { if (n[k] > 20 && (!best || n[k] > n[best])) best = k; });
		return best;
	}

	function gather(project, v11n) {
		v11n = v11n || liteV11n();
		var ph = project.phases || {};
		var selfXML = ['normalize', 'reread', 'transcribe'].map(function(s) {
			return ph[s] && ph[s].status === 'approved' && ph[s].approved ? ph[s].approved.WORK : '';
		}).filter(Boolean)[0];
		if (!selfXML) return Promise.resolve(null);

		var item = project.item || {};
		var ref = null;
		// the first "Book ch:v" in the section, so "p. 175 (Isaiah 1:16b–24a)" reads as Isaiah 1:16
		var m = /((?:[1-4]\s*)?[A-Za-z][A-Za-z.]*(?:\s+[A-Za-z][A-Za-z.]*)*)\s+(\d+[:.]\d+)/.exec(String(item.section || ''));
		try { ref = v11n && m && v11n.parse(m[1] + ' ' + m[2]); } catch (e) {}
		var book = ref ? v11n.format(ref.start).replace(/\s*\d+:\d+$/, '') : null;

		// a witness in another script (a Hebrew scroll beside a Greek manuscript) is a parallel, not a witness to collate
		var mine = scriptOf(selfXML), skipped = [];
		var others = (project.materials || []).filter(function(m) {
			if (!/<ab\b[^>]*\bn="/.test(m.text || '')) return false;
			var sc = scriptOf(m.text);
			if (mine && sc && sc !== mine) { skipped.push(m.siglum || m.label || m.id); return false; }
			return true;
		}).map(function(m) { return { id: m.siglum || m.id, label: m.siglum || m.label || m.id, source: '#' + m.id, xml: m.text }; });

		var ident = {};
		try { ident = JSON.parse(project.identification || '{}'); } catch (e) {}
		var me = ident.witness_siglum && ident.witness_siglum.value ? String(ident.witness_siglum.value).split(/\s+/)[0] : 'this';
		return Promise.resolve({ self: { id: me, label: me === 'this' ? 'this witness' : me, xml: selfXML }, others: others, book: book, skipped: skipped });
	}

	// gather + build, stamped with what it was built from
	function compute(project, v11n) {
		return gather(project, v11n).then(function(g) {
			if (!g) return null;
			var set = project.collationSettings || {};
			var b = build(g.self, g.others, { rules: (project.rules || []).filter(function(r) { return r.on !== false; }), ignore: set.ignore || [], algorithm: set.algorithm, match: set.match, variantDict: set.variantDict });
			b.at = new Date().toISOString();
			b.book = g.book;
			b.otherScript = g.skipped;
			return b;
		});
	}

	/*
		A witness brought in by hand: text the editor pastes or loads, one verse
		to a line ("Isa 1:16 …", "1:16 …"; a line without a reference continues
		the verse before), or TEI with <ab n="…">. witnessTEI turns it into a
		project material.
	*/
	function readWitness(text, v11n, book) {
		v11n = v11n || liteV11n();
		var out = [], cur = null;
		var push = function(ch, vs, words) {
			var n = null;
			try { n = v11n.parse(book + ' ' + ch + ':' + vs); n = n && n.start; } catch (e) {}
			if (!n) return null;
			cur = { verse: n, words: words };
			out.push(cur);
			return cur;
		};
		text = String(text || '').replace(/⚠ ?/g, '');   // OCR's marks for checking
		// collation units (the Standalone Collation Editor's, transcribEdit's): the first witness in them
		var TT = typeof T3TOOLS !== 'undefined' ? T3TOOLS : null;
		if (TT && TT.isCollationUnits && TT.isCollationUnits(text)) text = TT.readCollationUnits(text).witnesses[0].text;
		if (/<ab\b[^>]*\bn="/.test(text) || /<div\b[^>]*\bn="/.test(text)) {
			var u = unitsOf(text);
			u.order.forEach(function(n) {
				var k = n.split(':');
				var v = push(k[0], k[1], u.units[n].join(' '));
				// the corrected text goes along, so the corrections are not lost with the markup
				if (v && u.corr[n]) v.corr = u.corr[n].join(' ');
			});
			return out.filter(function(v) { return v.words; });
		}
		// a printed edition numbers verses within the chapter ("16 λούσασθε …"):
		// a bare number counts as a verse when it follows the last one, in the
		// chapter given with the book ("Isa 1") or the last full reference
		var bc = String(book).match(/^(.*?)\s+(\d+)$/), chapter = bc ? +bc[2] : null, last = 0;
		if (bc) book = bc[1];
		text.split(/\r?\n/).forEach(function(line) {
			var m = line.match(/^\s*(?:(?:[1-4]\s*)?[A-Za-z][A-Za-z.]*\s+)?(\d+)[:.](\d+)[a-z]?\s+(.*)$/);
			var b = !m && chapter && line.match(/^\s*(\d+)\s+(\S.*)$/);
			if (b && last && (+b[1] <= last || +b[1] > last + 3)) b = null;
			if (m) { chapter = +m[1]; last = +m[2]; push(m[1], m[2], m[3].trim()); }
			else if (b) { last = +b[1]; push(chapter, b[1], b[2].trim()); }
			else if (cur && line.trim()) cur.words += ' ' + line.trim();
		});
		return out.filter(function(v) { return v.words; });
	}

	function xmlEsc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

	/*
		A witness the editor brings in, as TEI with one <ab n="…"> per verse, for
		a project material. Rejects text with no verse references.
	*/
	function witnessTEI(w, v11n) {
		v11n = v11n || liteV11n();
		var verses = readWitness(w.text, v11n, w.book);
		if (!verses.length) throw new Error('No verses found. Begin each verse with its reference, such as “1:16”, or paste TEI with <ab n="…">.');
		if (!w.siglum) throw new Error('Give the witness a siglum.');
		function toks(words) {
			return words.map(function(x) {
				return /^[·,;.:⁘]+$/.test(x) ? '<pc>' + xmlEsc(x) + '</pc>' : '<w>' + xmlEsc(x) + '</w>';
			}).join(' ');
		}
		return { verses: verses.length, xml: verses.map(function(v) {
			var a = v.words.split(/\s+/).filter(Boolean);
			if (v.corr == null) return '<ab n="' + v11n.format(v.verse) + '">' + toks(a) + '</ab>';
			// first hand and corrections, IGNTP-style, around the words they disagree on
			var b = v.corr.split(/\s+/).filter(Boolean), pre = 0, suf = 0;
			while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
			while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
			function rdg(type, w) { return w.length ? '<rdg type="' + type + '">' + toks(w) + '</rdg>' : '<rdg type="' + type + '"/>'; }
			return '<ab n="' + v11n.format(v.verse) + '">' + [toks(a.slice(0, pre)),
				'<app>' + rdg('orig', a.slice(pre, a.length - suf)) + rdg('corr', b.slice(pre, b.length - suf)) + '</app>',
				toks(a.slice(a.length - suf))].filter(Boolean).join(' ') + '</ab>';
		}).join('\n') };
	}

	return { readWitness: readWitness, witnessTEI: witnessTEI,
		unitKey: unitKey, unitWords: unitWords, unitsOf: unitsOf, skeleton: skeleton,
		build: build, compare: compare, response: response, gather: gather, compute: compute };
})();

if (typeof module !== 'undefined') module.exports = T3BASE;
