/*
	vmr-collate.js - collation: aligning the witnesses to a passage.

	Replaces the CollateX call that lived in the VMR CRE webapp
	(webapp/vmr/api/collate/index.jsp, in the untracked community/ codebase).
	That endpoint ran a Java library offering three algorithms (Dekker, MEDITE,
	Needleman-Wunsch); this implements Needleman-Wunsch, which
	is a well-understood dynamic-programming alignment and a bounded piece of
	work. Dekker-style anchored alignment (unique shared
	tokens first, then Needleman-Wunsch between them) is available with
	{ algorithm: 'dekker' }; the output is the same plain alignment table.

	WHAT COLLATION MEANS HERE
	-------------------------
	Given the same passage transcribed from several manuscripts, line the
	witnesses up word by word so that the places where they disagree become
	visible. The output is a table: one column per aligned position, each column
	holding what every witness reads there (or a gap, where a witness lacks the
	word).

	WHY THE INPUT IS NOT SIMPLY THE TEXT
	-----------------------------------
	Two normalisations have to happen first or the result is nonsense:

	  - Editorially supplied text must be excluded. <supplied> is a modern
	    reconstruction of letters the manuscript does not have; collating it
	    would compare an editor's guess against another manuscript's real words.
	    VMRTEI.collationText() already drops it.

	  - Scribal conventions must be regularised. A scribe writing the nomen
	    sacrum θ̅ς̅ and one writing θεος in full are not disagreeing, and must not
	    be reported as a variant. That is what the REGULARIZATIONRULE table is
	    for.
*/

var VMRCOLLATE = (function() {

	/*
		Combining marks (the overline of a nomen sacrum, U+0304/U+0305 and
		friends) are presentation, not spelling. They are stripped for comparison
		so that a rule written against υ̅ν̅ matches text extracted as υν, and so
		that two witnesses differing only in overlining are not counted as
		variants.
	*/
	function stripMarks(s) {
		return String(s === null || s === undefined ? '' : s)
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.normalize('NFC');
	}

	// The form two readings are compared in. Kept separate from the reading
	// itself, which is always displayed as the manuscript has it.
	function normalizeToken(t) {
		return stripMarks(t).toLowerCase().replace(/[.,;:·’'"()\[\]]/g, '').trim();
	}

	// --- regularisation ----------------------------------------------------

	/*
		Rule scope, read out of RegularizationRule in crosswire-community.jar
		rather than inferred. Getting this wrong is silent and consequential:
		treating a global rule as verse-scoped simply stops it applying, and the
		nomina sacra rules - the ones that matter most, since they stop θ̅ς̅ and
		θεος being reported as a disagreement - are global while carrying a
		CONTEXTVERSE that looks meaningful but is not.
	*/
	var SCOPE_GLOBAL = 0, SCOPE_VERSE = 1, SCOPE_ONCE = 2;

	/*
		Build a regulariser from REGULARIZATIONRULE rows.

		A rule maps a source form to a target form. Sources may be several words
		("νομος του πνς της ζωης"), so rules are applied longest-first over the
		token sequence rather than token by token.
	*/
	function buildRegularizer(rules) {
		var prepared = (rules || []).map(function(r) {
			var source = normalizeToken(r.SOURCEWORD || '');
			var scope = (r.SCOPE === undefined || r.SCOPE === null) ? SCOPE_GLOBAL : Number(r.SCOPE);
			return {
				source: source,
				tokens: source.split(/\s+/).filter(Boolean),
				target: String(r.TARGETWORD || ''),
				scope:  scope,
				// only a verse-scoped rule is limited to its context verse
				verse:  (scope === SCOPE_VERSE || scope === SCOPE_ONCE) ? (r.CONTEXTVERSE || null) : null
			};
		}).filter(function(r) { return r.tokens.length; });

		// longest source first, so a multi-word rule wins over a single word
		prepared.sort(function(a, b) { return b.tokens.length - a.tokens.length; });

		return {
			rules: prepared,

			/*
				Apply to a token list, returning a new list. Each output token
				keeps the text the manuscript actually reads, so display is
				unaffected; only the comparison form changes.
			*/
			apply: function(tokens, verse) {
				var out = [];
				var i = 0;

				while (i < tokens.length) {
					var matched = null;

					for (var r = 0; r < prepared.length; ++r) {
						var rule = prepared[r];
						if (rule.verse && verse && rule.verse !== verse) continue;
						if (i + rule.tokens.length > tokens.length) continue;

						var ok = true;
						for (var k = 0; k < rule.tokens.length; ++k) {
							if (normalizeToken(tokens[i + k].text) !== rule.tokens[k]) { ok = false; break; }
						}
						if (ok) { matched = rule; break; }
					}

					if (matched) {
						out.push({
							text:      tokens.slice(i, i + matched.tokens.length)
											.map(function(t) { return t.text; }).join(' '),
							compare:   normalizeToken(matched.target),
							regularized: true
						});
						i += matched.tokens.length;
					}
					else {
						out.push({
							text:    tokens[i].text,
							// a tokenize-time comparison form (lemma/variant-dictionary) survives the regularizer
							compare: tokens[i].compare || normalizeToken(tokens[i].text),
							lemma:   tokens[i].lemma || null,
							msd:     tokens[i].msd || null,
							vdict:   !!tokens[i].vdict,
							regularized: false
						});
						++i;
					}
				}
				return out;
			}
		};
	}

	/*
		A word is a string, or an object { text, lemma, msd } read from a
		<w lemma msd> transcription. The lemma and the morphology travel with
		the token so that matching by lemma (below) can use them.
	*/
	function tokenize(words, opts) {
		// a spelling-variant dictionary ({from,to} entries, Spadini's manual-dictionary
		// strategy): formal variants compare as their normalized form, flagged vdict so
		// matchRule can say why they matched. Both sides map to `to`.
		var dict = {}, hasDict = !!(opts && opts.variantDict && opts.variantDict.length);
		if (hasDict) (opts.variantDict || []).forEach(function(e) {
			if (!e) return;
			var from = normalizeToken(e.from || e.variant || ''), to = normalizeToken(e.to || e.normalized || '');
			if (from && to) { dict[from] = to; dict[to] = to; }
		});
		return (words || []).map(function(w) {
			if (w && typeof w === 'object') {
				var raw = normalizeToken(w.text), comp = hasDict && dict[raw] ? dict[raw] : raw;
				return { text: String(w.text || ''), compare: comp, vdict: comp !== raw,
					lemma: w.lemma ? normalizeToken(w.lemma) : null, msd: w.msd || null, regularized: false };
			}
			var raw2 = normalizeToken(w), comp2 = hasDict && dict[raw2] ? dict[raw2] : raw2;
			return { text: w, compare: comp2, vdict: comp2 !== raw2, regularized: false };
		});
	}

	/*
		Why two tokens match, the CollateX and Juxta lesson: an editor should
		see which rule made two readings "the same". Returns 'exact',
		'regularized' (a REGULARIZATIONRULE applied), 'lemma' (different forms
		of one lexeme, when matching by lemma), or null for no match.
	*/
	function matchRule(x, y, opts) {
		if (!x || !y) return null;
		if (x.compare === y.compare) {
			if (x.regularized || y.regularized) return 'regularized';
			if ((x.vdict || y.vdict) && normalizeToken(x.text) !== normalizeToken(y.text)) return 'variant-dict';
			return 'exact';
		}
		if (opts && opts.match === 'lemma' && x.lemma && y.lemma && x.lemma === y.lemma) return 'lemma';
		return null;
	}

	// --- Needleman-Wunsch --------------------------------------------------

	var MATCH = 1, MISMATCH = -1, GAP = -1;

	/*
		Align two sequences, returning a list of [aIndex, bIndex] pairs where
		either may be null for a gap.

		Standard Needleman-Wunsch: fill a scoring matrix where each cell is the
		best of (diagonal + match/mismatch), (up + gap), (left + gap), then walk
		back from the corner. O(n*m) in time and space, which is fine for a
		verse - the sequences here are tens of words, not thousands.

		`equals` decides whether two elements match, so the same routine serves
		both witness-to-witness and witness-to-table alignment.
	*/
	function align(a, b, equals) {
		equals = equals || function(x, y) { return x.compare === y.compare; };

		var n = a.length, m = b.length;
		var score = new Array(n + 1);
		var i, j;

		for (i = 0; i <= n; ++i) {
			score[i] = new Array(m + 1).fill(0);
			score[i][0] = i * GAP;
		}
		for (j = 0; j <= m; ++j) score[0][j] = j * GAP;

		for (i = 1; i <= n; ++i) {
			for (j = 1; j <= m; ++j) {
				var diag = score[i - 1][j - 1] + (equals(a[i - 1], b[j - 1]) ? MATCH : MISMATCH);
				var up   = score[i - 1][j] + GAP;
				var left = score[i][j - 1] + GAP;
				score[i][j] = Math.max(diag, up, left);
			}
		}

		var pairs = [];
		i = n; j = m;
		while (i > 0 || j > 0) {
			if (i > 0 && j > 0
				&& score[i][j] === score[i - 1][j - 1] + (equals(a[i - 1], b[j - 1]) ? MATCH : MISMATCH)) {
				pairs.push([i - 1, j - 1]); --i; --j;
			}
			else if (i > 0 && score[i][j] === score[i - 1][j] + GAP) {
				pairs.push([i - 1, null]); --i;
			}
			else {
				pairs.push([null, j - 1]); --j;
			}
		}
		pairs.reverse();
		return pairs;
	}

	/*
		Dekker-style anchored alignment (CollateX's default aligner). First
		find the tokens that occur exactly once on each side and match each
		other: these are unambiguous anchors. Keep the longest run of anchors
		that stays in order (a transposed anchor is dropped, not allowed to
		drag the rest out of line), then align only the stretches between
		anchors with Needleman-Wunsch. A short or fragmentary witness then
		cannot slide a common word into the wrong column: its unique words pin
		it in place first.
	*/
	function anchoredAlign(a, b, equals) {
		var hits = [];
		for (var j = 0; j < b.length; ++j) {
			var ia = [], jb = 0;
			for (var i = 0; i < a.length; ++i) if (equals(a[i], b[j])) ia.push(i);
			if (ia.length !== 1) continue;
			for (var k = 0; k < b.length; ++k) if (equals(a[ia[0]], b[k])) ++jb;
			if (jb === 1) hits.push([ia[0], j]);
		}
		// longest increasing subsequence of the a-indices (hits are in b order)
		var len = [], prev = [];
		hits.forEach(function(h, x) {
			len[x] = 1; prev[x] = -1;
			for (var y = 0; y < x; ++y) if (hits[y][0] < h[0] && len[y] + 1 > len[x]) { len[x] = len[y] + 1; prev[x] = y; }
		});
		var best = -1;
		len.forEach(function(l, x) { if (best < 0 || l > len[best]) best = x; });
		var anchors = [];
		for (var z = best; z >= 0; z = prev[z]) anchors.unshift(hits[z]);
		anchors.push([a.length, b.length]);

		var pairs = [], ai = 0, bi = 0;
		anchors.forEach(function(an, n) {
			align(a.slice(ai, an[0]), b.slice(bi, an[1]), equals).forEach(function(p) {
				pairs.push([p[0] === null ? null : p[0] + ai, p[1] === null ? null : p[1] + bi]);
			});
			if (n < anchors.length - 1) pairs.push([an[0], an[1]]);
			ai = an[0] + 1; bi = an[1] + 1;
		});
		return pairs;
	}

	// --- collation ---------------------------------------------------------

	/*
		Collate several witnesses by progressive alignment: start from the first
		witness, then align each further witness against the table built so far.

		This is the usual way to extend a pairwise aligner to many sequences. It
		is order-dependent - a different base can give a different table - which
		is one of the things Dekker's variant-graph approach avoids. Witnesses
		are therefore aligned longest-first by default, since the fullest text
		makes the most stable base.

		witnesses: [ { id, label, words: [string], verse } ]
		returns:   { columns: [ { readings: {id: token|null} } ], witnesses: [...] }
	*/
	function collate(witnesses, opts) {
		opts = opts || {};
		var regularizer = opts.regularizer || buildRegularizer([]);

		var prepared = (witnesses || []).map(function(w) {
			var tokens = regularizer.apply(tokenize(w.words, opts), w.verse);
			return { id: w.id, label: w.label || String(w.id), tokens: tokens };
		}).filter(function(w) { return w.tokens.length; });

		if (!prepared.length) return { columns: [], witnesses: [] };

		var order = prepared.slice();
		if (opts.base !== undefined && opts.base !== null) {
			// caller named a base witness: put it first, keep the rest in order
			order.sort(function(a, b) {
				if (a.id === opts.base) return -1;
				if (b.id === opts.base) return 1;
				return 0;
			});
		}
		else {
			order.sort(function(a, b) { return b.tokens.length - a.tokens.length; });
		}

		// the table starts as the base witness, one column per word
		var columns = order[0].tokens.map(function(t) {
			var readings = {};
			readings[order[0].id] = t;
			return { readings: readings };
		});

		for (var w = 1; w < order.length; ++w) {
			var witness = order[w];

			/*
				A column matches a token when any witness already in that column
				reads the same thing. "Any" rather than "most" keeps a witness
				from being pushed out of alignment by a column that happens to
				be dominated by a different reading.
			*/
			var colMatch = function(col, token) {
				var ids = Object.keys(col.readings);
				for (var k = 0; k < ids.length; ++k) {
					if (matchRule(col.readings[ids[k]], token, opts)) return true;
				}
				return false;
			};
			var pairs = opts.algorithm === 'dekker'
				? anchoredAlign(columns, witness.tokens, colMatch)
				: align(columns, witness.tokens, colMatch);

			var rebuilt = [];
			pairs.forEach(function(p) {
				var colIndex = p[0], tokIndex = p[1];

				if (colIndex !== null && tokIndex !== null) {
					columns[colIndex].readings[witness.id] = witness.tokens[tokIndex];
					rebuilt.push(columns[colIndex]);
				}
				else if (colIndex !== null) {
					// the new witness has nothing here
					columns[colIndex].readings[witness.id] = null;
					rebuilt.push(columns[colIndex]);
				}
				else {
					// the new witness has a word no existing column covers
					var readings = {};
					readings[witness.id] = witness.tokens[tokIndex];
					rebuilt.push({ readings: readings });
				}
			});
			columns = rebuilt;
		}

		/*
			Refinement, after multiple-sequence alignment and the CollateX
			variant graph: progressive alignment depends on the order the
			witnesses were added. With { refine: n } (or algorithm 'graph'),
			each witness in turn is taken out and aligned again against the
			table of all the others, n times over; then two adjacent columns
			whose witnesses do not overlap (one witness's word next to
			another's, each blank in the other column) become one column, a
			single place of variation rather than an addition and an omission.
		*/
		var passes = opts.refine != null ? +opts.refine : opts.algorithm === 'graph' ? 1 : 0;
		var colMatchAll = function(col, token) {
			for (var k in col.readings) if (col.readings[k] && matchRule(col.readings[k], token, opts)) return true;
			return false;
		};
		for (var pass = 0; pass < passes; ++pass) {
			for (var wi = 0; wi < order.length; ++wi) {
				var wit = order[wi];
				var rest = columns.map(function(c) { var r = {}; for (var k in c.readings) if (k !== String(wit.id)) r[k] = c.readings[k]; return { readings: r }; })
					.filter(function(c) { for (var k in c.readings) if (c.readings[k]) return true; return false; });
				var pr = (opts.algorithm === 'needleman-wunsch' ? align : anchoredAlign)(rest, wit.tokens, colMatchAll);
				var out = [];
				pr.forEach(function(p) {
					if (p[0] !== null) { rest[p[0]].readings[wit.id] = p[1] !== null ? wit.tokens[p[1]] : null; out.push(rest[p[0]]); }
					else { var r = {}; r[wit.id] = wit.tokens[p[1]]; out.push({ readings: r }); }
				});
				columns = out;
			}
		}
		if (passes > 0) {
			var present = function(c) { var o = []; for (var k in c.readings) if (c.readings[k]) o.push(k); return o; };
			var merged = [];
			columns.forEach(function(c) {
				var prev = merged[merged.length - 1];
				if (prev) {
					var a = present(prev), b = present(c);
					var disjoint = b.every(function(k) { return a.indexOf(k) < 0; });
					var allPresent = order.every(function(w) { return a.indexOf(String(w.id)) >= 0 || b.indexOf(String(w.id)) >= 0; });
					if (disjoint && allPresent && a.length && b.length && a.length + b.length === order.length && !prev.merged) {
						b.forEach(function(k) { prev.readings[k] = c.readings[k]; });
						prev.merged = true;
						return;
					}
				}
				merged.push(c);
			});
			columns = merged.map(function(c) { delete c.merged; return c; });
		}

		// every witness must have an entry in every column, gap included
		var ids = order.map(function(w) { return w.id; });
		columns.forEach(function(col) {
			ids.forEach(function(id) {
				if (col.readings[id] === undefined) col.readings[id] = null;
			});
		});

		return {
			columns: columns,
			witnesses: order.map(function(w) { return { id: w.id, label: w.label }; })
		};
	}

	/*
		The columns where the witnesses disagree.

		A column is a variant when the witnesses present do not all read the same
		thing. `includeGaps` decides whether a witness lacking the word counts as
		disagreement: for an apparatus it usually does (an omission is a
		variant), but when witnesses simply do not overlap - one manuscript is
		fragmentary - it is noise. Callers that collate partially-preserved
		witnesses should leave it off.
	*/
	function variants(table, includeGaps) {
		var out = [];

		table.columns.forEach(function(col, i) {
			var forms = {};
			var present = 0, gaps = 0;

			table.witnesses.forEach(function(w) {
				var r = col.readings[w.id];
				if (!r) { ++gaps; return; }
				++present;
				(forms[r.compare] ||= []).push(w.id);
			});

			var distinct = Object.keys(forms).length;
			var isVariant = distinct > 1 || (includeGaps && gaps > 0 && present > 0);
			if (!isVariant) return;

			out.push({
				index: i,
				readings: Object.keys(forms).map(function(form) {
					return {
						form: form,
						// display the reading as the first witness writes it
						text: col.readings[forms[form][0]].text,
						witnesses: forms[form]
					};
				}),
				omitted: table.witnesses
					.filter(function(w) { return !col.readings[w.id]; })
					.map(function(w) { return w.id; })
			});
		});

		return out;
	}

	// A witness's text as aligned, for display beneath the table.
	function witnessText(table, id) {
		return table.columns
			.map(function(c) { return c.readings[id] ? c.readings[id].text : null; })
			.filter(Boolean)
			.join(' ');
	}

	/*
		The same witnesses as CollateX's JSON input
		(https://collatex.net/doc/#json-input), so a passage collated here can be
		re-collated with CollateX's Dekker or MEDITE aligners, or opened in tools
		that read that format (ChrysoCollate, for one). Each token keeps the
		manuscript's text in t and the regularised comparison form in n, which is
		the field CollateX matches on.
	*/
	function collatexInput(witnesses, opts) {
		opts = opts || {};
		var regularizer = opts.regularizer || buildRegularizer([]);
		return {
			witnesses: (witnesses || []).map(function(w) {
				var tokens = regularizer.apply(tokenize(w.words, opts), w.verse);
				return {
					id: String(w.label || w.id),
					tokens: tokens.map(function(t) { return { t: t.text, n: t.compare }; })
				};
			}).filter(function(w) { return w.tokens.length; })
		};
	}

	/*
		The Versioning Machine / TEI-CAT parallel view: one column per witness,
		one row per aligned position, variant rows marked. Each cell says which
		rule joined it to the first witness's reading (exact, regularized,
		lemma), so an editor can see why two forms were not reported.
	*/
	function parallelColumns(table, opts) {
		var esc = function(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
		var ws = table.witnesses;
		var rows = table.columns.map(function(col) {
			var first = null;
			ws.forEach(function(w) { if (!first && col.readings[w.id]) first = col.readings[w.id]; });
			var forms = {};
			ws.forEach(function(w) { var r = col.readings[w.id]; forms[r ? r.compare : '\u0000'] = 1; });
			var variant = Object.keys(forms).length > 1;
			return '<tr' + (variant ? ' class="variant"' : '') + '>' + ws.map(function(w) {
				var r = col.readings[w.id];
				if (!r) return '<td class="gap">–</td>';
				var why = matchRule(first, r, opts) || 'differs';
				return '<td data-rule="' + why + '" title="' + esc(why + (r.lemma ? '; lemma ' + r.lemma : '') + (r.msd ? '; ' + r.msd : '')) + '">' + esc(r.text) + '</td>';
			}).join('') + '</tr>';
		});
		return '<table class="parallel-columns"><thead><tr>' + ws.map(function(w) { return '<th>' + esc(w.label) + '</th>'; }).join('')
			+ '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
	}

	/*
		Transpositions, as the CollateX variant graph reports them: a word one
		witness reads in a column where the others are blank, and that the
		others read (matching it) in another column where this witness is
		blank. Alignment shows that as an addition plus an omission; this
		names it as one moved word. Returns [{ witness, word, from, to }],
		from = the column where the others have it, to = where this witness does.
	*/
	function transpositions(table, opts) {
		var out = [], cols = (table && table.columns) || [];
		var ids = ((table && table.witnesses) || []).map(function(w) { return String(w.id); });
		var lonely = function(c, id) { return c.readings[id] && ids.every(function(k) { return k === id || !c.readings[k]; }); };
		cols.forEach(function(c, j) {
			ids.forEach(function(id) {
				if (!lonely(c, id)) return;
				var tok = c.readings[id];
				for (var i = 0; i < cols.length; ++i) {
					if (i === j || cols[i].readings[id]) continue;
					var others = ids.filter(function(k) { return k !== id && cols[i].readings[k]; });
					if (others.length && others.every(function(k) { return matchRule(cols[i].readings[k], tok, opts || {}); })) {
						// the same move seen from the other side is one transposition
						if (!out.some(function(o) { return o.from === j && o.to === i; })) out.push({ witness: id, word: tok.text, from: i, to: j });
						break;
					}
				}
			});
		});
		return out;
	}

	return {
		transpositions: transpositions,
		matchRule: matchRule,
		anchoredAlign: anchoredAlign,
		parallelColumns: parallelColumns,
		stripMarks: stripMarks,
		normalizeToken: normalizeToken,
		buildRegularizer: buildRegularizer,
		tokenize: tokenize,
		align: align,
		collate: collate,
		variants: variants,
		witnessText: witnessText,
		collatexInput: collatexInput
	};
})();
