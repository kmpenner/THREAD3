/*
	tools/parallels.js - Parallels: multi-channel Tesserae-v6-style text-reuse
	search (exact, lemma, quotation, rare/hapax, sound trigrams, edit distance)
	with language-adaptive stoplists, genre fusion profiles, cross-lingual
	translation routing, and Tesserae v6 result import / optional REST query.
	Part of T3TOOLS (thread3-tools.js).
*/
(function(X) {
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return X[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), escRe = late('escRe'), fold = late('fold'), lev = late('lev'),
		strip = late('strip'), stripNotes = late('stripNotes'), tokens = late('tokens'), unitKey = late('unitKey'),
		units = late('units'), wordsOf = late('wordsOf');

	/* ---- language-adaptive stoplists ------------------------------------ */

	var STOP = ('ο η το του της τω τη τον την τα των τοις ταις τους τας οι αι και δε τε γαρ εν εισ εκ εξ απο προσ επι δια κατα μετα υπο παρα περι '
		+ 'ωσ ου ουκ ουχ μη ινα οτι εαν ει αλλα αυτοσ αυτου αυτω αυτον αυτων αυτοισ αυτουσ αυτη αυτησ αυτην υμων υμεισ υμιν υμασ μου μοι με εγω συ σου σοι σε '
		+ 'ημων ημιν ημασ ουτοσ τουτο ταυτα εστιν εστι ην ειναι μεν ουν αν δη ουδε μηδε ωσπερ οσ ου ων').split(' ');
	var STOPSET = {};
	STOP.forEach(function(w) { STOPSET[w] = 1; });

	var STOPS = {
		grc: STOPSET,
		lat: makeSet('et in non est ut ad cum de per ex ab a ac atque sed si nec neque qui quae quod quam quo qua quos quas cui cuius quem quid quis hic haec hoc ille illa illud is ea id ipse se sibi suus sum es sunt erat fuit esse iam nunc tamen autem enim vero vel aut nam quia sub super inter pro sine'),
		heb: makeSet('את אל על מן כי לא כל אשר הוא היא הם הן זה זאת אלה עם גם אם או עד בן בת יום איש מלך בית יד פנים דבר אמר היה עשה בוא הלך נתן ראה שמע לקח ידע'),
		eng: makeSet('the and of to in a is that for it on as with was by be are this from or at an not but have had has were they their them his her she he you we our who which what when where why how all one two more no so if out up into about over after thy thee thou shall unto hath'),
		fra: makeSet('le la les un une des de du au aux et ou mais donc car ni que qui dont quoi est sont etait fut etre avoir ont par pour dans sur sous avec sans pas plus ne se ce cet cette ces mon ton son notre votre leur nous vous ils elles lui elle')
	};
	function makeSet(str) {
		var o = {};
		str.split(' ').forEach(function(w) { if (w) o[fold(w)] = 1; });
		return o;
	}
	function langKey(lang) {
		var s = String(lang || '').toLowerCase();
		if (/greek|grc|\bel\b|koine|septuagint/.test(s)) return 'grc';
		if (/latin|\blat\b|\bla\b/.test(s)) return 'lat';
		if (/hebrew|aramaic|\bheb\b|\bhe\b|\bhbo\b/.test(s)) return 'heb';
		if (/english|\beng\b|\ben\b/.test(s)) return 'eng';
		if (/french|fran[cç]ais|\bfra\b|\bfr\b/.test(s)) return 'fra';
		return '';
	}
	function stopFor(lang) {
		var k = langKey(lang);
		return k && STOPS[k] ? STOPS[k] : (lang ? {} : STOPSET);
	}

	/* ---- genre-weighted fusion profiles (Tesserae v6) ------------------- */

	var PROFILES = {
		default:  { exact: 1.0, lemma: 1.15, quotation: 1.5,  rare: 0.9,  sound: 0.6,  edit: 0.8 },
		poetry:   { exact: 1.0, lemma: 1.1,  quotation: 1.35, rare: 0.95, sound: 1.0,  edit: 0.85 },
		biblical: { exact: 1.0, lemma: 1.25, quotation: 1.75, rare: 1.0,  sound: 0.45, edit: 0.8 }
	};
	function profileFor(genre) {
		var g = String(genre || '').toLowerCase();
		if (g === 'poetry' || /epic|lyric|hymn|psalm|poem|poetry|verse|hexameter|eleg/.test(g)) return 'poetry';
		if (g === 'biblical' || /bibl|scriptur|prophe|gospel|epistle|commentar|homil|patristic|sermon|prose/.test(g)) return 'biblical';
		return 'default';
	}

	/* ---- sub-lexical & sequence helpers --------------------------------- */

	function trigrams(words) {
		var set = {};
		words.forEach(function(w) {
			if (w.length < 3) return;
			for (var i = 0; i <= w.length - 3; i++) set[w.slice(i, i + 3)] = 1;
		});
		return set;
	}
	function trigramJaccard(a, b) {
		var ka = Object.keys(a), kb = Object.keys(b);
		if (ka.length < 4 || kb.length < 4) return 0;
		var inter = 0;
		ka.forEach(function(k) { if (b[k]) inter++; });
		return inter / (ka.length + kb.length - inter);
	}
	function longestRun(a, b) {
		if (!a.length || !b.length) return { len: 0, tokens: [] };
		var best = 0, end = 0, prev = new Array(b.length + 1).fill(0);
		for (var i = 1; i <= a.length; i++) {
			var cur = new Array(b.length + 1).fill(0);
			for (var j = 1; j <= b.length; j++) {
				if (a[i - 1] && a[i - 1] === b[j - 1]) {
					cur[j] = prev[j - 1] + 1;
					if (cur[j] > best) { best = cur[j]; end = i; }
				}
			}
			prev = cur;
		}
		return { len: best, tokens: best ? a.slice(end - best, end) : [] };
	}

	/*
		Multi-channel Tesserae-style text-reuse search.

		Each unit in source/corpus: { ref, label?, words, lemmas? }
		opts: { lang?, genre?, profile?, topStop?, max?, channels?, exclude? }

		Channels:
		  exact      >=2 shared non-stopword folded surface forms (Tesserae v3 score)
		  lemma      >=2 shared non-stopword folded lemmas (when lemmas are present)
		  quotation  consecutive run of >=3 matching surface tokens or lemmas
		  rare       single shared rare token/lemma (length >=6, corpus freq === 2)
		  edit       fuzzy Levenshtein pairs (len >=5, sim >=0.75) bringing >=2 matches
		  sound      character-trigram Jaccard >=0.35 over content words

		Active channel scores are combined via the genre's fusion weight profile.
	*/
	function reuse(source, corpus, opts) {
		opts = opts || {};
		var baseStop = stopFor(opts.lang);
		var profName = PROFILES[opts.profile] ? opts.profile : profileFor(opts.genre);
		var weights = PROFILES[profName];
		var allowed = opts.channels ? makeSet(opts.channels.join(' ')) : null;
		function on(ch) { return !allowed || !!allowed[ch]; }

		var freq = {}, lfreq = {};
		var all = source.concat(corpus);
		all.forEach(function(u) {
			u.f = (u.words || []).map(fold);
			u.f.forEach(function(w) { if (w) freq[w] = (freq[w] || 0) + 1; });
			u.lf = u.lemmas && u.lemmas.length ? u.lemmas.map(fold) : null;
			if (u.lf) u.lf.forEach(function(w) { if (w) lfreq[w] = (lfreq[w] || 0) + 1; });
		});

		var top = Object.keys(freq).sort(function(x, y) { return freq[y] - freq[x]; })
			.slice(0, opts.topStop != null ? opts.topStop : Math.min(20, Math.floor(Object.keys(freq).length / 10)));
		var stop = Object.assign({}, baseStop);
		top.forEach(function(w) { stop[w] = 1; });

		function content(arr) {
			var o = {};
			arr.forEach(function(w, i) { if (w && !stop[w] && w.length > 2) (o[w] = o[w] || []).push(i); });
			return o;
		}
		function tessScore(shared, cs, ct, ftab) {
			var sorted = shared.slice().sort(function(x, y) { return (ftab[x] || 1) - (ftab[y] || 1); });
			var two = sorted.slice(0, 2);
			function dist(c) { return Math.max(1, Math.abs(c[two[0]][0] - c[two[1]][0])); }
			var rarity = shared.reduce(function(sum, w) { return sum + 2 / (ftab[w] || 1); }, 0);
			return Math.max(0.1, Math.log(rarity / (dist(cs) + dist(ct)) * 100));
		}

		var out = [];
		source.forEach(function(s) {
			var cs = content(s.f), clS = s.lf ? content(s.lf) : null;
			var sContentWords = Object.keys(cs), sTri = on('sound') ? trigrams(sContentWords) : null;
			corpus.forEach(function(t) {
				if (opts.exclude && opts.exclude(s, t)) return;
				var ct = content(t.f), clT = t.lf ? content(t.lf) : null;
				var chScores = {}, channels = [], sharedDisplay = [], seenDisp = {};
				function addDisp(w) { var k = fold(w); if (k && !seenDisp[k]) { seenDisp[k] = 1; sharedDisplay.push(w); } }

				// 1. Exact surface-form channel
				var sharedExact = Object.keys(cs).filter(function(w) { return ct[w]; });
				if (on('exact') && sharedExact.length >= 2) {
					chScores.exact = tessScore(sharedExact, cs, ct, freq);
					channels.push('exact');
					sharedExact.forEach(function(w) { addDisp(t.words[t.f.indexOf(w)] || w); });
				}

				// 2. Lemma channel (when both sides carry lemmas)
				var sharedLemma = (on('lemma') && clS && clT) ? Object.keys(clS).filter(function(w) { return clT[w]; }) : [];
				if (sharedLemma.length >= 2) {
					chScores.lemma = tessScore(sharedLemma, clS, clT, lfreq);
					channels.push('lemma');
					sharedLemma.forEach(function(w) { addDisp(w); });
				}

				// 3. Quotation channel (consecutive run >= 3)
				if (on('quotation')) {
					var run = longestRun(s.f, t.f);
					var lrun = (s.lf && t.lf) ? longestRun(s.lf, t.lf) : { len: 0, tokens: [] };
					var bestRun = lrun.len > run.len ? lrun : run;
					if (bestRun.len >= 3) {
						chScores.quotation = Math.log(bestRun.len * 10);
						channels.push('quotation');
						bestRun.tokens.forEach(function(w) { if (!stop[w]) addDisp(w); });
					}
				}

				// 4. Rare / hapax channel (single word/lemma of len >= 6 appearing only in this pair)
				if (on('rare')) {
					var rareExact = sharedExact.filter(function(w) { return w.length >= 6 && freq[w] === 2; });
					var rareLemma = sharedLemma.filter(function(w) { return w.length >= 6 && lfreq[w] === 2; });
					var rares = rareExact.length ? rareExact : rareLemma;
					if (rares.length) {
						chScores.rare = Math.log(rares.length * 15);
						channels.push('rare');
						rares.forEach(function(w) {
							var idx = t.f.indexOf(w);
							addDisp(idx >= 0 ? t.words[idx] : w);
						});
					}
				}

				// 5. Edit-distance fuzzy channel (orthographic/itacistic variants, len >= 5, sim >= 0.75)
				if (on('edit')) {
					var tContentWords = Object.keys(ct), fuzzyPairs = [];
					sContentWords.forEach(function(sw) {
						if (sw.length < 5 || ct[sw]) return;
						for (var j = 0; j < tContentWords.length; j++) {
							var tw = tContentWords[j];
							if (tw.length < 5 || cs[tw] || Math.abs(sw.length - tw.length) > 2) continue;
							var d = lev(sw, tw), sim = 1 - d / Math.max(sw.length, tw.length);
							if (sim >= 0.75) { fuzzyPairs.push({ sw: sw, tw: tw, sim: sim }); break; }
						}
					});
					if (fuzzyPairs.length && (sharedExact.length + fuzzyPairs.length) >= 2) {
						var avgSim = fuzzyPairs.reduce(function(a, p) { return a + p.sim; }, 0) / fuzzyPairs.length;
						chScores.edit = Math.log((sharedExact.length + fuzzyPairs.length) * avgSim * 12);
						channels.push('edit');
						sharedExact.forEach(function(w) { addDisp(t.words[t.f.indexOf(w)] || w); });
						fuzzyPairs.forEach(function(p) { addDisp(t.words[t.f.indexOf(p.tw)] || p.tw); });
					}
				}

				// 6. Sound channel (character trigram Jaccard >= 0.35)
				if (on('sound')) {
					var jac = trigramJaccard(sTri, trigrams(Object.keys(ct)));
					if (jac >= 0.35) {
						chScores.sound = Math.log(jac * 40);
						channels.push('sound');
						if (!sharedDisplay.length) sharedExact.forEach(function(w) { addDisp(t.words[t.f.indexOf(w)] || w); });
					}
				}

				if (!channels.length) return;
				var fusion = 0, rounded = {};
				channels.forEach(function(ch) {
					var v = Math.round(chScores[ch] * 100) / 100;
					rounded[ch] = v;
					fusion += v * (weights[ch] || 1);
				});
				out.push({
					source: s.ref,
					target: t.ref,
					label: t.label || '',
					score: Math.round(fusion * 100) / 100,
					shared: sharedDisplay,
					channels: channels,
					profile: profName,
					channelScores: rounded
				});
			});
		});
		out.sort(function(x, y) { return y.score - x.score; });
		return out.slice(0, opts.max || 25);
	}

	/* ---- project helpers: identification, lemmas & cross-lingual -------- */

	function identField(project, field) {
		var id = project && project.identification;
		if (!id) return '';
		if (typeof id === 'string') {
			try { id = JSON.parse(id); } catch (e) { return ''; }
		}
		var v = id && id[field];
		return (v && typeof v === 'object' ? v.value : v) || '';
	}
	function unitLemmas(xml) {
		var out = {};
		String(xml || '').replace(/<ab\b([^>]*)>([\s\S]*?)<\/ab>/g, function(m, a, inner) {
			var n = X.attr ? X.attr(a, 'n') : null;
			if (n == null) return m;
			var k = unitKey(n);
			var ls = tokens(inner).map(function(t) { return t.lemma || t.form; }).filter(Boolean);
			if (ls.length) out[k] = (out[k] || []).concat(ls);
			return m;
		});
		return out;
	}

	/*
		The corpus: this project's materials and the approved texts of the
		editor's other projects in this browser. Nothing comes from a built-in
		corpus, so the search suits any text and only finds what the editor
		supplied.

		Uses approved Annotate lemmas when present, adapts stoplist & fusion
		profile to language/genre from Orient, and runs cross-lingual search
		when an approved Translate phase exists.
	*/
	function gatherReuse(project, projects) {
		var self = approvedWork(project, 'annotate') || approvedWork(project, 'normalize') || approvedWork(project, 'reread');
		if (!self) return Promise.resolve(null);
		var lang = identField(project, 'language') || (project.item && project.item.language) || '';
		var genre = identField(project, 'genre') || '';
		var targetLang = (project.item && project.item.target_language) || 'English';
		var profName = profileFor(genre);

		var su = units(stripNotes(self));
		var sLem = /lemma="/.test(self) ? unitLemmas(self) : {};
		var source = su.order.map(function(k) {
			return { ref: k, words: wordsOf(strip(su.text[k])), lemmas: sLem[k] || null };
		});

		var corpus = [];
		function add(xml, label, id, material) {
			var mu = units(stripNotes(xml || ''));
			var mLem = /lemma="/.test(xml || '') ? unitLemmas(xml) : {};
			if (mu.order.length) {
				mu.order.forEach(function(k) {
					corpus.push({ ref: id + ' ' + k, key: unitKey(k), label: label,
						words: wordsOf(strip(mu.text[k])), lemmas: mLem[k] || null, material: material });
				});
			} else if (material && xml && strip(xml)) {
				// plain-text material without <ab n>: split by non-empty lines so supplied prose/translations are searchable
				String(xml).split(/\r?\n/).forEach(function(line, idx) {
					var ws = wordsOf(strip(line));
					if (ws.length >= 3) corpus.push({ ref: id + ' L' + (idx + 1), key: 'L' + (idx + 1), label: label, words: ws, lemmas: null, material: true });
				});
			}
		}
		(project.materials || []).forEach(function(m) { add(m.text, m.label || m.id, m.id, true); });
		(projects || []).forEach(function(p) {
			if (p.id === project.id) return;
			var w = approvedWork(p, 'annotate') || approvedWork(p, 'normalize') || approvedWork(p, 'reread');
			if (w) add(w, (p.item && (p.item.title || p.item.witness)) || p.id, p.item && p.item.title || p.id, false);
		});

		var excludeSame = function(s, t) { return !t.material && t.key === unitKey(s.ref); };
		var hits = reuse(source, corpus, { lang: lang, genre: genre, exclude: excludeSame });

		// Cross-lingual routing: if Translate is approved, also search via aligned translation units
		var transWork = approvedWork(project, 'translate'), crossLingualCount = 0;
		if (transWork && langKey(targetLang) !== langKey(lang)) {
			var tu = units(stripNotes(transWork));
			var tSource = tu.order.map(function(k) { return { ref: k, words: wordsOf(strip(tu.text[k])) }; });
			var tHits = reuse(tSource, corpus, { lang: targetLang, genre: genre, exclude: excludeSame, max: 15 });
			var byPair = {};
			hits.forEach(function(h) { byPair[h.source + '\t' + h.target] = h; });
			tHits.forEach(function(th) {
				var key = th.source + '\t' + th.target;
				th.crossLingual = true;
				if (th.channels.indexOf('translation') < 0) th.channels.push('translation');
				if (byPair[key]) {
					if (byPair[key].channels.indexOf('translation') < 0) byPair[key].channels.push('translation');
					byPair[key].crossLingual = true;
					byPair[key].score = Math.round((byPair[key].score + th.score * 0.5) * 100) / 100;
				} else {
					hits.push(th);
					byPair[key] = th;
					crossLingualCount++;
				}
			});
			hits.sort(function(x, y) { return y.score - x.score; });
			hits = hits.slice(0, 25);
		}

		var activeChannels = ['exact', 'quotation', 'rare', 'edit', 'sound'];
		if (Object.keys(sLem).length) activeChannels.splice(1, 0, 'lemma');
		if (transWork) activeChannels.push('translation');

		return Promise.resolve({
			at: new Date().toISOString(),
			corpus: corpus.length,
			profile: profName,
			language: lang || 'auto',
			channels: activeChannels,
			crossLingual: crossLingualCount,
			sources: corpus.map(function(u) { return u.label; }).filter(function(l, i, a) { return l && a.indexOf(l) === i; }),
			hits: hits
		});
	}

	/* ---- Tesserae v6 result import & optional REST query ---------------- */

	function parseCSVLine(line, sep) {
		var out = [], cur = '', inQ = false;
		for (var i = 0; i < line.length; i++) {
			var c = line[i];
			if (inQ) {
				if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
				else if (c === '"') inQ = false;
				else cur += c;
			} else if (c === '"') inQ = true;
			else if (c === sep) { out.push(cur.trim()); cur = ''; }
			else cur += c;
		}
		out.push(cur.trim());
		return out;
	}

	// Parse Tesserae v6 JSON or CSV/TSV export into normalized parallel hits
	function parseTesseraeResults(raw) {
		var str = typeof raw === 'string' ? raw.trim() : '';
		var rows = [];
		if (raw && typeof raw === 'object') {
			rows = Array.isArray(raw) ? raw : (raw.results || raw.matches || raw.data || []);
		} else if (/^[\[{]/.test(str)) {
			var parsed = JSON.parse(str);
			rows = Array.isArray(parsed) ? parsed : (parsed.results || parsed.matches || parsed.data || []);
		} else if (str) {
			var lines = str.split(/\r?\n/).filter(function(l) { return l.trim() && !/^#/.test(l.trim()); });
			if (lines.length < 2) return [];
			var sep = lines[0].indexOf('\t') >= 0 ? '\t' : ',';
			var hdr = parseCSVLine(lines[0], sep).map(function(h) { return h.toLowerCase().replace(/[^a-z0-9]+/g, '_'); });
			for (var i = 1; i < lines.length; i++) {
				var cols = parseCSVLine(lines[i], sep), obj = {};
				hdr.forEach(function(h, idx) { obj[h] = cols[idx] != null ? cols[idx] : ''; });
				rows.push(obj);
			}
		}
		return rows.map(function(r) {
			var src = r.source_tag || r.source_locus || r.source_ref || r.source || r.src_tag || '';
			var tgt = r.target_tag || r.target_locus || r.target_ref || r.target || r.tgt_tag || '';
			var score = parseFloat(r.score != null ? r.score : (r.fusion_score != null ? r.fusion_score : r.rank));
			var rawShared = r.matched_words || r.matched_features || r.shared || r.features || r.lemmas || '';
			var shared = Array.isArray(rawShared) ? rawShared.map(String)
				: String(rawShared).split(/[;,|\s]+/).map(function(x) { return x.trim(); }).filter(Boolean);
			var rawCh = r.channels || r.match_types || r.channel || '';
			var channels = Array.isArray(rawCh) ? rawCh.map(String)
				: String(rawCh).split(/[;,|\s]+/).map(function(x) { return x.trim(); }).filter(Boolean);
			return {
				source: String(src),
				target: String(tgt),
				score: isNaN(score) ? 0 : Math.round(score * 100) / 100,
				shared: shared,
				channels: channels,
				sourceSnippet: String(r.source_snippet || r.source_text || ''),
				targetSnippet: String(r.target_snippet || r.target_text || '')
			};
		}).filter(function(h) { return h.target || h.targetSnippet; });
	}

	function formatTesseraeMaterial(hits, sourceLabel) {
		return '# Tesserae v6 parallel results' + (sourceLabel ? ' (' + sourceLabel + ')' : '') + '\n\n'
			+ hits.map(function(h) {
				var meta = [];
				if (h.score) meta.push('score ' + h.score);
				if (h.channels && h.channels.length) meta.push('channels: ' + h.channels.join(', '));
				return '- ' + (h.source || '?') + ' ~ ' + (h.target || '?')
					+ (h.shared.length ? ': ' + h.shared.join(', ') : '')
					+ (meta.length ? ' [' + meta.join('; ') + ']' : '')
					+ (h.targetSnippet ? '\n  ' + h.targetSnippet : '');
			}).join('\n');
	}

	// Optional opt-in query against a user-configured Tesserae v6 REST backend
	function queryTesserae(endpoint, sourceText, opts, fetchFn) {
		opts = opts || {};
		var fn = fetchFn || (typeof fetch === 'function' ? fetch : null);
		if (!fn) return Promise.reject(new Error('fetch is not available'));
		var url = String(endpoint || '').trim().replace(/\/+$/, '');
		if (!url) return Promise.reject(new Error('Tesserae endpoint URL is required'));
		if (!/\/search\/?$/.test(url)) url += '/api/search';
		var body = {
			source_text: String(sourceText || ''),
			language: langKey(opts.language) || 'grc',
			profile: profileFor(opts.genre),
			max_results: opts.max || 25
		};
		return fn(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
			body: JSON.stringify(body)
		}).then(function(res) {
			if (!res.ok) throw new Error('Tesserae API returned HTTP ' + res.status);
			return res.json();
		}).then(function(data) {
			return parseTesseraeResults(data);
		});
	}

	function mentions(work, ref) {
		var m = String(ref).match(/(\d+):(\d+)/);
		if (!m) return String(work).indexOf(ref) >= 0;
		var book = String(ref).replace(/\s*\d+:\d+.*$/, '').replace(/^R\d+\s*/, '');
		var re = new RegExp((book ? escRe(book.slice(0, 3)) + '[\\w.]*\\s*' : '') + m[1] + '[:.]' + m[2] + '(?!\\d)', 'i');
		return re.test(work);
	}

	X.STOP = STOP; X.STOPSET = STOPSET; X.STOPS = STOPS; X.stopFor = stopFor;
	X.PROFILES = PROFILES; X.profileFor = profileFor;
	X.reuse = reuse; X.gatherReuse = gatherReuse; X.mentions = mentions;
	X.parseTesseraeResults = parseTesseraeResults; X.formatTesseraeMaterial = formatTesseraeMaterial; X.queryTesserae = queryTesserae;

	// this phase's checks, run by checks() in phases.js
	X.checksFor = X.checksFor || {};
	X.checksFor.parallels = function(project, work, add, T, blocks) {
		if (!T.reuse || !T.reuse.hits) return;
		var miss = T.reuse.hits.slice(0, 10).filter(function(h) { return !mentions(work, h.target); });
		if (miss.length) add('warn', 'reuse', 'Passages THREAD3’s text-reuse search found that the draft does not mention: '
			+ miss.slice(0, 6).map(function(h) {
				var ch = h.channels && h.channels.length ? ' [' + h.channels.join('+') + ']' : '';
				return h.source + ' ~ ' + h.target + ' (' + h.shared.join(', ') + ')' + ch;
			}).join('; ') + '. Dismiss them or discuss them.');
		else if (T.reuse.hits.length) add('ok', 'reuse', 'Every strong text-reuse candidate is discussed.');
	};

})((typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {})));
