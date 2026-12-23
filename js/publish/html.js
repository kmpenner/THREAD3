/*
	publish/html.js - self-contained reading edition HTML, IIIF line links,
	interlinear view, and inline word-morphology/lexicon popup script.
	Part of T3PUB (thread3-publish.js).
*/
(function(P) {
	var UNREVIEWED = /<revisionDesc\b[^>]*status="unreviewed"/, UNREVIEWED_BANNER = '<div class="t3-unreviewed" role="note" style="background:#fef3c7;color:#713f12;border:1px solid #f59e0b;padding:.5rem .8rem;margin:0 0 1rem;font:14px/1.4 sans-serif"><b>Unreviewed machine edition:</b> no editor has checked this text.</div>\n';
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), kids = late('kids'), els = late('els'), all = late('all'),
		first = late('first'), attr = late('attr'), text = late('text'), isRTL = late('isRTL'),
		langOf = late('langOf'), layerNote = late('layerNote'), wits = late('wits'), para = late('para'), inline = late('inline'), unitOf = late('unitOf'),
		verses = late('verses'), matchUnits = late('matchUnits'), sideHTML = late('sideHTML'), apparatus = late('apparatus'),
		notesBy = late('notesBy'), sectionHTML = late('sectionHTML'), biblNodes = late('biblNodes'), frontHTML = late('frontHTML'),
		settingsOf = late('settingsOf'), lookCSS = late('lookCSS'), designCSS = late('designCSS'), styleSheet = late('styleSheet'), citePeople = late('citePeople'), uniqList = late('uniqList'), noteLetter = late('noteLetter');

	/*
		How to cite (the Ed and Wax lesson): a citation in words, as BibTeX,
		and as the citation_* meta tags that Zotero and Google Scholar read.
		Without a web address in the settings, the page fills in its own when
		it is served over http(s); nothing is fetched.
	*/
	function citation(st, title, date) {
		var who = citePeople(st.editor), full = title + (st.subtitle ? ': ' + st.subtitle : ''), url = /^https?:\/\//.test(st.url || '') ? st.url : '';
		var year = (/\d{4}/.exec(date || '') || [])[0] || '', inverted = who.map(function(a) { return [a.particle, a.family].filter(Boolean).join(' ') + (a.given ? ', ' + a.given : ''); });
		var meta = '<meta name="citation_title" content="' + esc(full) + '">' + inverted.map(function(a) { return '<meta name="citation_author" content="' + esc(a) + '">'; }).join('')
			+ (date ? '<meta name="citation_publication_date" content="' + esc(String(date).replace(/-/g, '/')) + '">' : '')
			+ (url ? '<meta name="citation_public_url" content="' + esc(url) + '">' : '') + (st.license ? '<meta name="DC.rights" content="' + esc(st.license) + '">' : '');
		var key = ((who[0] && who[0].family) || full.split(/\s+/)[0] || 'edition').toLowerCase().replace(/[^a-z0-9]+/g, '') + year;
		var bib = '@misc{' + (key || 'edition') + ',\n' + (inverted.length ? '  editor = {' + inverted.join(' and ') + '},\n' : '') + '  title = {' + full + '},\n' + (year ? '  year = {' + year + '},\n' : '')
			+ '  howpublished = {Digital edition}' + (url ? ',\n  url = {' + url + '}' : '') + (st.license ? ',\n  note = {' + st.license + '}' : '') + '\n}';
		var words = (st.editor ? esc(st.editor) + ', ' + (who.length > 1 ? 'eds' : 'ed') + '. ' : '') + '<cite>' + esc(full) + '</cite>. Digital edition' + (date ? ', ' + esc(date) : '') + '.'
			+ (url ? ' ' + esc(url) + '.' : '<span class="cite-url"></span>');
		var block = '<section class="cite" id="cite"><h2>How to cite</h2><p>' + words + '</p><details><summary>BibTeX</summary><pre>' + esc(bib) + '</pre></details></section>\n';
		var script = url ? '' : '<script>(function() { var u = location.href.split("#")[0].split("?")[0]; if (/^https?:/.test(u)) [].forEach.call(document.querySelectorAll(".cite-url"), function(e) { e.textContent = " " + u + "."; }); })();</script>\n';
		return { meta: meta, block: block, script: script };
	}

	/*
		Verse to page image: the line each verse starts on (its <lb n> in the
		diplomatic text, outside the notes), that line's <zone>, and a link to
		that region of the image (with a line of context either side), cut by the IIIF server when the image is
		IIIF and as a #xywh media fragment otherwise.
	*/
	function imagesOf(project) {
		var map = {};
		((project && project.materials) || []).forEach(function(m) {
			(m.images || []).forEach(function(im) { if (im.url && /^https?:/.test(im.url)) map[m.id + '/' + im.name] = im.url; });
		});
		return map;
	}
	// every page image of the materials, in order, for the print plates (data: URLs included)
	function pageImagesOf(project) {
		var out = [];
		((project && project.materials) || []).forEach(function(m) {
			(m.images || []).forEach(function(im) { if (im.url && /^(https?:|data:image\/)/.test(im.url)) out.push({ key: m.id + '/' + im.name, url: im.url }); });
		});
		return out;
	}
	function regionURL(url, z, w, h) {
		// layout zones are approximate: show the line with one line of context above and below
		var lh = z.lry - z.uly;
		z = { ulx: z.ulx, uly: Math.max(0, z.uly - lh), lrx: z.lrx, lry: Math.min(h, z.lry + lh) };
		var pct = [z.ulx / w, z.uly / h, (z.lrx - z.ulx) / w, (z.lry - z.uly) / h].map(function(v) { return +(v * 100).toFixed(2); }).join(',');
		var m = url.match(/^(.*)\/full\/([^/]+)\/0\/default\.(jpg|png)$/);
		if (m) return m[1] + '/pct:' + pct + '/' + (m[2] === 'max' ? 'max' : 'full') + '/0/default.' + m[3];
		return url.replace(/#.*$/, '') + '#xywh=percent:' + pct;
	}
	function verseZones(root, diplDiv, images) {
		var out = {}, surface = first(root, 'surface');
		if (!surface || !diplDiv) return out;
		var w = +attr(surface, 'lrx') || 1000, h = +attr(surface, 'lry') || 1600;
		var g = first(surface, 'graphic'), gurl = attr(g, 'url');
		var url = (images && images[gurl]) || (/^https?:/.test(gurl) ? gurl : '');
		if (!url) return out;
		var zones = {};
		all(surface, 'zone').forEach(function(z) {
			var m = (attr(z, 'xml:id') || attr(z, 'id')).match(/line-(\d+[a-z]?)$/i);
			if (m) zones[m[1]] = { ulx: +attr(z, 'ulx'), uly: +attr(z, 'uly'), lrx: +attr(z, 'lrx'), lry: +attr(z, 'lry') };
		});
		var line = '';
		(function walk(x) {
			els(x).forEach(function(c) {
				if (c.localName === 'note') return;
				if (c.localName === 'lb' && attr(c, 'n')) line = attr(c, 'n');
				else if (c.localName === 'milestone' && attr(c, 'unit') === 'verse' && attr(c, 'n')) { if (zones[line] && !out[attr(c, 'n')]) out[attr(c, 'n')] = { line: line, href: regionURL(url, zones[line], w, h) }; }
				else if ((c.localName === 'ab' || c.localName === 'l' || c.localName === 'p') && attr(c, 'n')) { walk(c); var f = all(c, 'lb').filter(function(l) { return attr(l, 'n'); })[0]; var n = f ? attr(f, 'n') : line; if (zones[n] && !out[attr(c, 'n')]) out[attr(c, 'n')] = { line: n, href: regionURL(url, zones[n], w, h) }; return; }
				walk(c);
			});
		})(diplDiv);
		return out;
	}

	var CSS = [
		':root { color-scheme: light dark; --ink: #222; --soft: #666; --rule: #ddd; --accent: #7a2a1e; --paper: #fff; --hl: #f3e2b8; --hl2: #fde68a; --hl2-edge: #e0b84a; --name: #c8a24a; --flag: #a35a00; --flag-edge: #e0c08a; --tint: rgba(0,0,0,.04); }',
		'@media screen and (prefers-color-scheme: dark) { :root { --ink: #e6e2da; --soft: #a39d93; --rule: #44403a; --accent: #e08f7c; --paper: #1b1a18; --hl: #5a4a22; --hl2: #6b5516; --hl2-edge: #a8862e; --name: #b8913a; --flag: #f0b46a; --flag-edge: #7a5a2a; --tint: rgba(255,255,255,.06); } body { background: var(--paper); } a { color: var(--accent); } img { opacity: .92; } }',
		'body { font: 17px/1.55 "Gentium Plus", "GFS Didot", "Noto Serif", Georgia, serif; color: var(--ink); max-width: 1100px; margin: 2rem auto; padding: 0 1.5rem; }',
		'h1 { font-size: 1.6rem; line-height: 1.25; margin: 0 0 .4rem; } h2 { font-size: 1.15rem; margin: 2.2rem 0 .6rem; border-bottom: 1px solid var(--rule); padding-bottom: .2rem; display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }',
		'.meta { color: var(--soft); font-size: .92rem; } .meta p { margin: .15rem 0; }',
		'.facing { display: grid; grid-template-columns: 1fr 1fr; gap: 0 2.2rem; }',
		'.facing.single { grid-template-columns: 1fr; }',
		'.facing .col-dipl { display: none; }',
		'input.vtog { display: none; }',
		'#vm-dipl:checked ~ .facing .col-dipl { display: block; } #vm-dipl:checked ~ .facing .col-norm { display: none; }',
		'#vm-both:checked ~ .facing { grid-template-columns: 1fr 1fr 1fr; gap: 0 1.5rem; } #vm-both:checked ~ .facing .col-dipl { display: block; }',
		'.vbar { font: .8rem system-ui, sans-serif; color: var(--soft); display: flex; gap: .6rem; margin: 0 0 .6rem; }',
		'.vbar label { cursor: pointer; padding: .15rem .5rem; border: 1px solid var(--rule); border-radius: 4px; }',
		'#vm-norm:checked ~ .vbar label[for="vm-norm"], #vm-dipl:checked ~ .vbar label[for="vm-dipl"], #vm-both:checked ~ .vbar label[for="vm-both"], #vm-inter:checked ~ .vbar label[for="vm-inter"] { border-color: var(--accent); color: var(--accent); font-weight: 600; }',
		'.v { margin: 0 0 .7rem; } .vn { font: 600 .75rem/1 system-ui, sans-serif; color: var(--accent); margin-right: .35rem; }',
		'.facs { font: .75rem/1 system-ui, sans-serif; color: var(--soft); text-decoration: none; margin-right: .35rem; } .facs:hover { color: var(--accent); }',
		'.ln { font: .7rem system-ui, sans-serif; color: var(--soft); margin-right: .25rem; }',
		'.w[title], .iw .w { border-bottom: 1px dotted transparent; cursor: pointer; } .w[title]:hover { border-bottom-color: var(--accent); }',
		'.hl { background: var(--hl); border-radius: 2px; }',
		'.lhl { background: var(--hl2); border-radius: 2px; box-shadow: 0 0 0 1px var(--hl2-edge); }',
		'.wpop .lhb { font: .75rem system-ui, sans-serif; padding: .05rem .4rem; border: 1px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); cursor: pointer; } .wpop .lhb:hover { border-color: var(--accent); color: var(--accent); }',
		'.wpop { position: absolute; z-index: 10; max-width: 22rem; background: var(--paper); border: 1px solid var(--rule); border-left: 3px solid var(--accent); border-radius: 4px; box-shadow: 0 2px 8px rgba(0,0,0,.12); padding: .4rem .7rem; font: .85rem/1.4 system-ui, sans-serif; }',
		'.wpop p { margin: .15rem 0; } .wpop .wf { font: 1.05rem "Gentium Plus", "Noto Serif", Georgia, serif; } .wpop b { color: var(--soft); font-weight: 600; }',
		'.col-plates { display: none; } #vm-plate:checked ~ .facing { grid-template-columns: 1fr; } #vm-plate:checked ~ .facing > * { display: none; } #vm-plate:checked ~ .facing > .col-plates { display: block; }',
		'#vm-plate:checked ~ .vbar label[for="vm-plate"] { border-color: var(--accent); color: var(--accent); font-weight: 600; }',
		'.col-plates .plate { margin: 0 0 2rem; } .col-plates .plate-grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 1.5rem; align-items: start; } .col-plates img { max-width: 100%; height: auto; border: 1px solid var(--rule); } .col-plates .plate-dipl { padding-left: 2.2em; } .col-plates .plate-dipl .ln { display: inline-block; width: 1.8em; margin: 0 .4em 0 -2.2em; text-align: right; }',
		'@media (max-width: 760px) { .col-plates .plate-grid { grid-template-columns: 1fr; } }',
		'.col-inter { display: none; } #vm-inter:checked ~ .facing { grid-template-columns: 1fr; } #vm-inter:checked ~ .facing > .v, #vm-inter:checked ~ .facing > .pbrow { display: none; } #vm-inter:checked ~ .facing .col-inter { display: block; }',
		'.iw { display: inline-flex; flex-direction: column; vertical-align: top; margin: 0 .35rem .5rem 0; } .ig { font: .78rem/1.3 system-ui, sans-serif; color: var(--soft); }',
		'.persName, .placeName, .orgName, .name { border-bottom: 1px dashed var(--name); }',
		'.mnote { font-size: .82rem; color: var(--soft); margin: .25rem 0 .25rem 1rem; border-left: 2px solid var(--rule); padding-left: .5rem; }',
		'.mnote .where { font: .7rem system-ui, sans-serif; text-transform: uppercase; letter-spacing: .04em; }',
		'.pb { font: .72rem system-ui, sans-serif; color: var(--soft); border: 1px solid var(--rule); border-radius: 3px; padding: 0 .3rem; }',
		'.pbrow { grid-column: 1 / -1; margin: .4rem 0; }',
		'.supplied, .gap { color: var(--soft); } .unclear { text-decoration: underline dotted; }',
		'.app { font-size: .9rem; } .app p { margin: .2rem 0; } .app .vn { display: inline-block; min-width: 3rem; }',
		'.wit { font-style: italic; } .type, .flag { font: .72rem system-ui, sans-serif; color: var(--soft); }',
		'.flag { color: var(--flag); border: 1px solid var(--flag-edge); border-radius: 3px; padding: 0 .25rem; }',
		'.notes p { margin: .3rem 0 .6rem; } .notes h3 { font-size: .95rem; margin: 1rem 0 .2rem; color: var(--accent); }',
		'.bibl p { margin: .25rem 0; padding-left: 1.5rem; text-indent: -1.5rem; }',
		'.cite { margin-top: 2.5rem; } .cite p { margin: .3rem 0; } .cite pre { font-size: .8rem; white-space: pre-wrap; background: var(--tint); padding: .5rem; }',
		'footer { margin-top: 3rem; color: var(--soft); font-size: .8rem; border-top: 1px solid var(--rule); padding-top: .5rem; }',
		'@media (max-width: 760px) { .facing, #vm-both:checked ~ .facing { grid-template-columns: 1fr; } }',
		'@media print { body { margin: 0; max-width: none; font-size: 11pt; } h2 { break-after: avoid; } .v { break-inside: avoid; } .vbar, .wpop { display: none; } a { color: inherit; text-decoration: none; } }',
		'@page { margin: 2cm 1.8cm; }'
	].join('\n');

	/*
		The interlinear view: each word of the text with the words of the
		translation aligned to it (<seg corresp="#w…">) set beneath it. A
		phrase rendering several words stands under the first of them.
	*/
	function interlinear(normDiv, transDiv, root) {
		if (!normDiv || !transDiv) return '';
		var gloss = {}, any = false;
		all(transDiv, 'seg').forEach(function(sg) {
			var ids = wits(attr(sg, 'corresp')).split(' ').filter(Boolean);
			if (!ids.length) return;
			any = true;
			(gloss[ids[0]] = gloss[ids[0]] || []).push(text(sg));
			ids.slice(1).forEach(function(id) { if (!gloss[id]) gloss[id] = null; });
		});
		if (!any && root) {
			var srcIds = {};
			all(normDiv, 'w').forEach(function(w) { var id = attr(w, 'xml:id'); if (id) srcIds[id] = 1; });
			var tgtWords = {};
			all(transDiv, 'w').forEach(function(w) { var id = attr(w, 'xml:id'); if (id) tgtWords[id] = text(w); });
			all(root, 'linkGrp').forEach(function(lg) {
				if (attr(lg, 'type') !== 'translation-alignment') return;
				all(lg, 'link').forEach(function(lk) {
					var refs = wits(attr(lk, 'target')).split(' ').filter(Boolean);
					var sIds = refs.filter(function(id) { return srcIds[id]; });
					var tIds = refs.filter(function(id) { return id in tgtWords; });
					if (!sIds.length || !tIds.length) return;
					any = true;
					var phrase = tIds.map(function(id) { return tgtWords[id]; }).join(' ');
					if (phrase) (gloss[sIds[0]] = gloss[sIds[0]] || []).push(phrase);
					sIds.slice(1).forEach(function(id) { if (!gloss[id]) gloss[id] = null; });
				});
			});
		}
		if (!any) return '';
		var rows = [], cur = null;
		(function walk(x) {
			els(x).forEach(function(c) {
				var k = c.localName;
				if ((k === 'ab' || k === 'l' || k === 'p') && (attr(c, 'n') || k === 'p')) { cur = { n: attr(c, 'n'), words: [] }; rows.push(cur); }
				else if (k === 'milestone' && attr(c, 'unit') === 'verse' && attr(c, 'n')) { cur = { n: attr(c, 'n'), words: [] }; rows.push(cur); }
				if (k === 'w') {
					if (!cur) { cur = { n: '', words: [] }; rows.push(cur); }
					var id = attr(c, 'xml:id'), g = id ? gloss[id] : undefined;
					cur.words.push('<span class="iw"><span class="w"' + (id ? ' data-id="' + esc(id) + '"' : '') + (attr(c, 'lemma') ? ' data-lemma="' + esc(attr(c, 'lemma')) + '"' : '') + (attr(c, 'msd') ? ' data-msd="' + esc(attr(c, 'msd')) + '"' : '') + (function(t) { var tl = P.hebrewTranslit(t); return tl ? ' data-translit="' + esc(tl) + '"' : ''; })(text(c)) + ' tabindex="0">' + esc(text(c)) + '</span>'
						+ '<span class="ig">' + (g ? esc(g.join(' … ')) : g === null ? '″' : '&#160;') + '</span></span>');
					return;
				}
				if (k !== 'note') walk(c);
			});
		})(normDiv);
		return rows.filter(function(r) { return r.words.length; }).map(function(r) {
			return '<div class="v">' + (r.n ? '<span class="vn">' + esc(r.n) + '</span>' : '') + r.words.join(' ') + '</div>';
		}).join('\n');
	}

	/*
		Morphology in plain words (the gntreader lesson): a word's @msd read
		from AGLDT/Perseus positional tags (v3saia---), Universal
		Dependencies features (Case=Nom|Number=Sing, POS=VERB), or
		Robinson/SBLGNT-style codes (V-AAI-3S, N-NSM). Returns the features
		by name and a reading such as "verb, aorist active indicative, 3rd
		person singular", or null for a code it does not know. The page
		script carries this function as source, so it must stay
		self-contained.
	*/
	function readMsd(code) {
		var m = String(code || '').trim(), f = {}, pos = '';
		if (!m) return null;
		var POS = { n: 'noun', v: 'verb', t: 'participle', a: 'adjective', d: 'adverb', l: 'article', g: 'particle', c: 'conjunction', r: 'preposition', p: 'pronoun', m: 'numeral', i: 'interjection', e: 'interjection', u: 'punctuation' };
		var V = {
			Person: { 1: '1st person', 2: '2nd person', 3: '3rd person' },
			Number: { s: 'singular', p: 'plural', d: 'dual' },
			Tense: { p: 'present', i: 'imperfect', r: 'perfect', l: 'pluperfect', t: 'future perfect', f: 'future', a: 'aorist' },
			Mood: { i: 'indicative', s: 'subjunctive', o: 'optative', n: 'infinitive', m: 'imperative', p: 'participle', g: 'gerundive', d: 'gerund', u: 'supine' },
			Voice: { a: 'active', p: 'passive', m: 'middle', e: 'middle-passive', d: 'deponent' },
			Gender: { m: 'masculine', f: 'feminine', n: 'neuter', c: 'common' },
			Case: { n: 'nominative', g: 'genitive', d: 'dative', a: 'accusative', v: 'vocative', b: 'ablative', l: 'locative', i: 'instrumental' },
			Degree: { p: 'positive', c: 'comparative', s: 'superlative' }
		};
		var UPOS = { NOUN: 'noun', PROPN: 'proper noun', VERB: 'verb', AUX: 'verb', ADJ: 'adjective', ADV: 'adverb', DET: 'article', PART: 'particle', CCONJ: 'conjunction', SCONJ: 'conjunction', ADP: 'preposition', PRON: 'pronoun', NUM: 'numeral', INTJ: 'interjection', PUNCT: 'punctuation' };
		var UD = {
			Person: { 1: '1st person', 2: '2nd person', 3: '3rd person' }, Number: { Sing: 'singular', Plur: 'plural', Dual: 'dual' },
			Tense: { Pres: 'present', Past: 'past', Fut: 'future', Imp: 'imperfect', Pqp: 'pluperfect' }, Aspect: { Perf: 'perfect', Imp: 'imperfective', Prog: 'progressive' },
			Mood: { Ind: 'indicative', Sub: 'subjunctive', Opt: 'optative', Imp: 'imperative', Cnd: 'conditional', Jus: 'jussive' }, VerbForm: { Inf: 'infinitive', Part: 'participle', Ger: 'gerund', Sup: 'supine' },
			Voice: { Act: 'active', Pass: 'passive', Mid: 'middle', Mp: 'middle-passive' }, Gender: { Masc: 'masculine', Fem: 'feminine', Neut: 'neuter', Com: 'common' },
			Case: { Nom: 'nominative', Gen: 'genitive', Dat: 'dative', Acc: 'accusative', Voc: 'vocative', Abl: 'ablative', Loc: 'locative', Ins: 'instrumental', Cst: 'construct' },
			Degree: { Pos: 'positive', Cmp: 'comparative', Sup: 'superlative' }, State: { Abs: 'absolute', Cons: 'construct', Emph: 'emphatic', Def: 'definite', Ind: 'indefinite' }
		};
		var R = { N: 'noun', V: 'verb', A: 'adjective', T: 'article', ADV: 'adverb', CONJ: 'conjunction', PREP: 'preposition', PRT: 'particle', INJ: 'interjection', P: 'pronoun', R: 'pronoun', C: 'pronoun', D: 'pronoun', K: 'pronoun', I: 'pronoun', X: 'pronoun', Q: 'pronoun', F: 'pronoun', S: 'pronoun' };
		var RT = { P: 'present', I: 'imperfect', F: 'future', A: 'aorist', R: 'perfect', L: 'pluperfect', '2F': 'future', '2A': 'aorist', '2R': 'perfect', '2L': 'pluperfect' }, RV = { A: 'active', M: 'middle', P: 'passive', E: 'middle-passive', D: 'middle', O: 'passive', N: 'middle-passive' }, RM = { I: 'indicative', S: 'subjunctive', O: 'optative', M: 'imperative', N: 'infinitive', P: 'participle' };
		var RC = { N: 'nominative', G: 'genitive', D: 'dative', A: 'accusative', V: 'vocative' }, RN = { S: 'singular', P: 'plural' }, RG = { M: 'masculine', F: 'feminine', N: 'neuter' };
		var r;
		var rob = !/=/.test(m) && (r = /^([A-Z]+)(?:-([A-Z0-9]+))?(?:-([A-Z0-9]+))?(?:-[A-Z]+)?$/.exec(m)) && R[r[1]];
		if (!rob && (/=/.test(m) || /^[A-Z]{3,5}$/.test(m))) {
			m.split(/[|;\s]+/).forEach(function(kv) {
				var p = kv.split('='), k = p[0], v = p[1];
				if (p.length === 1 && UPOS[k]) pos = UPOS[k];
				else if (/^u?pos$/i.test(k) && UPOS[String(v).toUpperCase()]) pos = UPOS[String(v).toUpperCase()];
				else if (UD[k] && UD[k][v]) f[k === 'Aspect' ? 'Tense' : k === 'VerbForm' ? 'Mood' : k] = UD[k][v];
			});
		} else if (/^[a-z-][-a-z0-9]{8}$/.test(m)) {
			pos = POS[m.charAt(0)] || '';
			['Person', 'Number', 'Tense', 'Mood', 'Voice', 'Gender', 'Case', 'Degree'].forEach(function(k, i) { var v = V[k][m.charAt(i + 1)]; if (v) f[k] = v; });
		} else if (rob) {
			pos = R[r[1]];
			var a = r[2] || '', b = r[3] || '';
			if (r[1] === 'V') {
				var t = /^(2?[A-Z])([A-Z])([A-Z])$/.exec(a);
				if (t) { f.Tense = RT[t[1]]; f.Voice = RV[t[2]]; f.Mood = RM[t[3]]; }
				if (/^[123][SP]$/.test(b)) { f.Person = V.Person[b.charAt(0)]; f.Number = RN[b.charAt(1)]; }
				else if (/^[NGDAV][SP][MFN]$/.test(b)) { f.Case = RC[b.charAt(0)]; f.Number = RN[b.charAt(1)]; f.Gender = RG[b.charAt(2)]; }
			} else {
				var c = /^([123])?([NGDAV])([SP])([MFN])?$/.exec(a.replace(/^([123])([NGDAV])/, '$1$2'));
				if (c) { if (c[1]) f.Person = V.Person[c[1]]; f.Case = RC[c[2]]; f.Number = RN[c[3]]; if (c[4]) f.Gender = RG[c[4]]; }
			}
			Object.keys(f).forEach(function(k) { if (!f[k]) delete f[k]; });
		} else return null;
		if (pos === 'participle') { pos = 'verb'; f.Mood = f.Mood || 'participle'; }
		var verbal = [f.Tense, f.Voice, f.Mood].filter(Boolean).join(' '), pn = [f.Person, f.Number].filter(Boolean).join(' ');
		var nominal = [f.Case, !f.Person ? f.Number : '', f.Gender, f.Degree, f.State].filter(Boolean).join(' ');
		var parts = [pos, verbal, f.Person ? pn : '', nominal].filter(Boolean);
		if (!parts.length) return null;
		return { pos: pos, features: f, text: parts.join(', ') };
	}

	// clicking a word shows its lemma, morphology and translation; pointing at a word or its rendering lights up the other
	// dictionaries to look a lemma up in, by language (ISO 639 prefix of the nearest lang); extend for other languages
	var DICTS = {
		grc: [['Logeion', 'https://logeion.uchicago.edu/{lemma}'], ['LSJ', 'https://lsj.gr/wiki/{lemma}']],
		la: [['Logeion', 'https://logeion.uchicago.edu/{lemma}']]
	};
	DICTS.el = DICTS.grc; DICTS.lat = DICTS.la;
	var SCRIPT = "(function(){" + readMsd.toString().replace(/\n\s*/g, ' ') + "var pop=document.createElement('div');pop.className='wpop';pop.hidden=true;document.body.appendChild(pop);var DICT=" + JSON.stringify(DICTS) + ";"
		+ "function q(s){return Array.prototype.slice.call(document.querySelectorAll(s));}"
		+ "function als(id){return q('.al').filter(function(a){return (' '+a.getAttribute('data-src')+' ').indexOf(' '+id+' ')>=0;});}"
		+ "function mark(el,on){var ids=el.classList.contains('al')?el.getAttribute('data-src').split(' '):[el.getAttribute('data-id')];"
		+ "ids.forEach(function(id){if(!id)return;q('.w[data-id=\"'+id+'\"]').concat(als(id)).forEach(function(x){x.classList.toggle('hl',on);});});}"
		+ "document.addEventListener('mouseover',function(e){var t=e.target.closest('.w[data-id],.al');if(t)mark(t,true);});"
		+ "document.addEventListener('mouseout',function(e){var t=e.target.closest('.w[data-id],.al');if(t)mark(t,false);});"
		+ "function show(w){var l=w.getAttribute('data-lemma'),m=w.getAttribute('data-msd'),tl=w.getAttribute('data-translit'),id=w.getAttribute('data-id'),tr=id?als(id).map(function(a){return a.textContent;}):[];"
		+ "if(!l&&!m&&!tl&&!tr.length)return;pop.innerHTML='';function row(k,v){if(!v)return;var p=document.createElement('p');var b=document.createElement('b');b.textContent=k+' ';p.appendChild(b);p.appendChild(document.createTextNode(v));pop.appendChild(p);}"
		+ "var h=document.createElement('p');h.className='wf';h.textContent=w.textContent;pop.appendChild(h);row('Transliteration',tl);row('Lemma',l);if(m){var rm=readMsd(m);row('Morphology',rm?rm.text:m);if(rm)pop.lastChild.title=m;}row('Translation',tr.filter(function(x,i){return tr.indexOf(x)===i;}).join('; '));if(l){var col=(w.closest('[class*=\"col-\"]')||document.body),cc=(col.className.match(/\\bcol-[a-z]+/)||[''])[0],same=q((cc?'.'+cc+' ':'')+'.w[data-lemma]').filter(function(x){return x.getAttribute('data-lemma')===l;});var op=document.createElement('p');op.className='occ';var ob=document.createElement('b');ob.textContent='Occurrences ';op.appendChild(ob);op.appendChild(document.createTextNode(same.length+' in this text'));if(document.querySelector('a[href=\"search.html\"]')){var sa=document.createElement('a');sa.href='search.html?q='+encodeURIComponent(l);sa.textContent='list them';op.appendChild(document.createTextNode(' · '));op.appendChild(sa);}if(same.length>1){var hb=document.createElement('button');hb.type='button';hb.className='lhb';var on=same[0].classList.contains('lhl');hb.textContent=on?'Clear highlight':'Highlight all';hb.addEventListener('click',function(ev){ev.stopPropagation();q('.lhl').forEach(function(x){x.classList.remove('lhl');});if(!on)same.forEach(function(x){x.classList.add('lhl');});on=!on;hb.textContent=on?'Clear highlight':'Highlight all';});op.appendChild(document.createTextNode(' '));op.appendChild(hb);}pop.appendChild(op);}var lg=(w.closest('[lang]')||{getAttribute:function(){return '';}}).getAttribute('lang').split('-')[0].toLowerCase(),ds=l?(DICT[lg]||[]):[];if(ds.length){var dp=document.createElement('p');dp.className='dict';ds.forEach(function(d,i){var a=document.createElement('a');a.href=d[1].replace('{lemma}',encodeURIComponent(l.split(/[\\s|]/)[0]));a.target='_blank';a.rel='noopener';a.textContent=d[0];if(i)dp.appendChild(document.createTextNode(' · '));dp.appendChild(a);});pop.appendChild(dp);}"
		+ "var r=w.getBoundingClientRect();pop.hidden=false;pop.style.top=(window.scrollY+r.bottom+6)+'px';pop.style.left=Math.max(8,Math.min(window.scrollX+r.left,window.scrollX+document.documentElement.clientWidth-pop.offsetWidth-8))+'px';}"
		+ "document.addEventListener('click',function(e){var w=e.target.closest('.w');if(w&&!pop.contains(e.target)){show(w);e.stopPropagation();}else if(!pop.contains(e.target))pop.hidden=true;});"
		+ "document.addEventListener('keydown',function(e){if(e.key==='Escape')pop.hidden=true;else if(e.key==='Enter'&&document.activeElement.classList.contains('w'))show(document.activeElement);});})();";

	function html(xml, opts) {
		opts = opts || {};
		P.models = typeof T3ED !== 'undefined' && T3ED.oddModels ? T3ED.oddModels(opts.odd) : {};
		var DP = opts.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
		var doc = new DP().parseFromString(xml, 'application/xml');
		var root = doc.documentElement;
		var divs = all(root, 'div');
		var div = function(type, sub) { return divs.filter(function(d) { return attr(d, 'type') === type && (!sub || attr(d, 'subtype') === sub); })[0] || null; };

		var st = settingsOf(opts);
		var title = st.title || text(first(first(root, 'titleStmt') || root, 'title')) || 'Edition';
		var cite = citation(st, title, st.date || opts.date || '');
		// a respStmt with no real name (empty, or the role repeated) says nothing: leave it out rather than print "editor editor"
		var resp = all(root, 'respStmt').map(function(r) { var role = text(els(r, 'resp')[0]), who = text(els(r, 'name')[0] || els(r, 'persName')[0]); return who && who.toLowerCase() !== role.toLowerCase() ? role + ' ' + who : ''; }).filter(Boolean);
		var ms = first(root, 'msIdentifier');
		var msLine = ms ? ['settlement', 'repository', 'idno'].map(function(k) { return text(first(ms, k)); }).filter(Boolean).join(', ') : '';
		var witList = all(root, 'witness').map(function(w) {
			var id = attr(w, 'xml:id') || attr(w, 'id');
			var desc = kids(w).filter(function(c) { return !(c.nodeType === 1 && c.localName === 'abbr'); }).map(function(c) { return c.textContent; }).join(' ').replace(/\s+/g, ' ').trim();
			return '<b>' + esc(id) + '</b> ' + esc(desc.indexOf(id + ' ') === 0 ? desc.slice(id.length + 1) : desc);
		});

		var normDiv = div('edition', 'normalized') || div('edition');
		var diplDivRaw = div('edition', 'diplomatic');
		var transDiv = div('translation');
		var text1 = verses(normDiv, false);
		var diplVerses = (diplDivRaw || normDiv) ? verses(diplDivRaw || normDiv, true) : [];
		var text1C = text1.filter(function(v) { return v.pb == null; });
		var diplC = diplVerses.filter(function(v) { return v.pb == null; });
		var diplMatch = matchUnits(text1C, diplC, { strictLengthForPositional: true }), diplBlock = '';
		// a diplomatic text kept by page and manuscript line (a poem, say) shares no units with the normalized text: show it whole
		if (diplDivRaw && !diplMatch.count && diplC.length) {
			diplBlock = diplVerses.map(function(v) {
				if (v.pb != null) return '<div class="pbrow"><span class="pb">' + esc(v.pbLabel || ('p. ' + v.pb)) + '</span></div>';
				return '<div>' + v.html.replace(/<span class="ln"/g, '<br><span class="ln"').replace(/^<br>/, '') + sideHTML(v.side) + '</div>';
			}).join('\n');
			diplMatch = { items: text1C.map(function() { return null; }), count: 0 };
		}
		else if (!diplDivRaw && !diplMatch.count && normDiv) {
			diplVerses = verses(normDiv, true);
			diplC = diplVerses.filter(function(v) { return v.pb == null; });
			diplMatch = matchUnits(text1C, diplC, { strictLengthForPositional: true });
		}
		var zBy = verseZones(root, div('edition', 'diplomatic'), opts.images);
		var facs = function(n) { var z = zBy[n]; return z ? '<a class="facs" href="' + esc(z.href) + '" title="Page image, line ' + esc(z.line) + '" target="_blank" rel="noopener">&#x29C9;</a>' : ''; };
		var hasDipl = !!diplDivRaw && (diplMatch.count > 0 || !!diplBlock);
		var trans = verses(transDiv, false);
		var transC = trans.filter(function(v) { return v.pb == null; });
		var transMatch = matchUnits(text1C, transC);
		var single = !transC.length;
		var dirOf = function(d, useHeader) {
			var l = d ? langOf(d, useHeader ? root : null) : '';
			if (!l) return '';
			return ' lang="' + esc(l) + '"' + (isRTL(l) ? ' dir="rtl"' : '');
		};
		var normDir = dirOf(normDiv, true), diplDir = dirOf(diplDivRaw || normDiv, true), transDir = dirOf(transDiv, false);
		var print = opts.medium === 'print';
		// print: notes aimed at one unit or word become footnotes under that unit ("lemma] note")
		var fnBy = {}, fnN = 0;
		if (print) {
			var byId = {};
			(function walk(x) { els(x).forEach(function(e) { var id = attr(e, 'xml:id'); if (id) byId[id] = e; walk(e); }); })(root);
			var rowOf = function(t) {
				var u = unitOf(t);
				if (u) return u.split(':')[1];
				var id = String(t || '').split(/\s+/)[0].replace(/^#/, '');
				for (var e = byId[id]; e; e = e.parentNode) {
					var eid = e.nodeType === 1 && attr(e, 'xml:id');
					if (eid && text1.some(function(v) { return v.id === eid || v.n === eid || (v.ids || []).indexOf(eid) >= 0; })) return eid;
				}
				return '';
			};
			['commentary', 'notes', 'annotation'].forEach(function(type) {
				divs.filter(function(d) { return attr(d, 'type') === type; }).forEach(function(d) {
					all(d, 'note').forEach(function(n) {
						if (n.parentNode && n.parentNode.localName === 'note') return;
						var t = attr(n, 'target'), key = t && rowOf(t);
						if (!key) return;
						var ids = t.split(/\s+/).map(function(x) { return x.replace(/^#/, ''); });
						var q = els(n, 'quote')[0];
						var lemma = (q && text(q)) || attr(n, 'n') || ids.map(function(x) { return byId[x] && !/^s\d+$/.test(x) ? text(byId[x]) : ''; }).filter(Boolean).join(' ');
						var body = kids(n).filter(function(c) { return c !== q; }).map(function(c) { return inline(c, null); }).join('').replace(/\s+/g, ' ').trim();
						(fnBy[key] = fnBy[key] || []).push({ k: ++fnN, html: (lemma ? '<b>' + esc(lemma) + '</b>] ' : '') + body });
						n.parentNode.removeChild(n);
					});
				});
			});
		}
		/*
			print: two series of notes under each unit, as critical editions set
			them (opm's footnote_order lesson): the apparatus entries for the
			unit first, lettered a, b, c … through the edition, then the
			commentary notes, numbered 1, 2, 3. The apparatus section after the
			text keeps only the entries no unit took.
		*/
		var appAll = print ? apparatus(div('apparatus')) : {}, appUsed = {}, appN = 0;
		// print: each page of the witness as a plate, its image beside its diplomatic text
		var plates = '', plateList = [], webPlates = '';
		// web too (C10): the same plates, as a view of their own beside the others
		if (diplDivRaw && (print || opts.facingView !== false)) {
			var pimgs = opts.pageImages || [], pages = [[]], pbs = [null];
			diplVerses.forEach(function(v) { if (v.pb != null) { if (pages[pages.length - 1].length || pbs[pbs.length - 1]) { pages.push([]); pbs.push(null); } pbs[pbs.length - 1] = v; } else pages[pages.length - 1].push(v); });
			var surf = {};
			all(root, 'surface').forEach(function(su) { var g = first(su, 'graphic'); surf[attr(su, 'xml:id')] = g ? attr(g, 'url') : ''; });
			// the page's lines as the witness has them: a new line only at each <lb>, its number in the left margin; sentences run on within a line
			var plateLines = function(pg) {
				var h = pg.map(function(v) { return v.html; }).join(' ');
				h = h.replace(/<span class="ln" data-line="([^"]*)">\[[^\]]*\]<\/span>\s*/g, function(m, n) { return '<br><span class="ln">' + n + '</span>'; });
				return h.replace(/^\s*<br>/, '');
			};

			plates = pages.map(function(pg, i) {
				if (!pg.length) return '';
				var pb = pbs[i], g = pb && pb.facs ? surf[String(pb.facs).replace(/^#/, '')] : '';
				// a <pb facs="R3/p175.jpg"> names the material image itself, not a <surface> (Marchalianus Autopilot run: the plate showed R2's contact sheet)
				if (!g && pb && pb.facs && !/^#/.test(pb.facs)) g = String(pb.facs);
				var byKey = g && pimgs.filter(function(im) { return im.key === g; })[0];
				var src = (g && ((opts.images && opts.images[g]) || (byKey && byKey.url) || (/^(https?:|data:)/.test(g) ? g : ''))) || (pimgs[i] && pimgs[i].url) || '';
				var label = pb ? (pb.pbLabel || ('p. ' + pb.pb)) : '';
				return '<section class="plate" style="grid-column:1/-1">' + (label ? '<h3>' + esc(label) + '</h3>' : '')
					+ '<div class="plate-grid">' + (src ? '<figure><img src="' + esc(src) + '" alt="Page image' + (label ? ', ' + esc(label) : '') + '"></figure>' : '')
					+ '<div class="plate-dipl"' + diplDir + '>' + plateLines(pg) + '</div></div></section>';
			});
			if (!print) { webPlates = plates.filter(function(h) { return /<img /.test(h); }).join('\n'); plates = ''; }
			else plateList = plates.filter(Boolean);
			if (plateList.length) plateList[0] = plateList[0].replace('class="plate"', 'class="plate first"'); if (print) plates = plateList.join('\n');
		}
		// print: each page's plate (image beside diplomatic) comes just before that page's normalized text and translation
		var ci = 0, pj = 0, pbCount = text1.filter(function(v) { return v.pb != null; }).length;
		var lead = plateList.length && plateList.length > pbCount ? plateList.slice(0, plateList.length - pbCount).join('\n') : '';
		if (lead) plateList = plateList.slice(plateList.length - pbCount);
		var rows = lead + text1.map(function(v) {
			if (v.pb != null && plateList.length) return plateList[pj++] || '';
			if (v.pb != null) return '<div class="pbrow"><span class="pb">' + esc(v.pbLabel || ('p. ' + v.pb)) + '</span></div>';
			var d = diplMatch.items[ci], t = transMatch.items[ci];
			ci++;
			var nid = v.n ? ' id="v' + esc(v.n) + '"' : v.id ? ' id="' + esc(v.id) + '"' : '';
			var diplCol = hasDipl && !diplBlock ? '<div class="v col-dipl"' + diplDir + '>' + (d ? (v.n ? '<span class="vn">' + esc(v.n) + '</span>' + facs(v.n) : '') + d.html + sideHTML(d.side) : '') + '</div>' : '';
			var left = '<div class="v col-norm"' + nid + normDir + '>' + (v.n ? '<span class="vn">' + esc(v.n) + '</span>' + facs(v.n) : '') + v.html + sideHTML(v.side) + '</div>';
			var keys = uniqList([v.n, v.id].concat(v.ids || []));
			var fns = print && keys.reduce(function(acc, k) { return fnBy[k] ? acc.concat(fnBy[k]) : acc; }, []); if (fns && !fns.length) fns = null;
			var apps = print ? keys.reduce(function(acc, k) {
				if (!appAll[k] || appUsed[k]) return acc;
				appUsed[k] = 1;
				return acc.concat(appAll[k].map(function(h) { return { k: noteLetter(appN++), html: h }; }));
			}, []) : [];
			var refs = apps.map(function(f) { return f.k; }).concat(fns ? fns.map(function(f) { return f.k; }) : []);
			if (refs.length) left = left.replace(/<\/div>$/, '<sup class="fnref">' + refs.join(',') + '</sup></div>');
			var fnRow = refs.length ? '<div class="fn-row" style="grid-column:1/-1">'
				+ apps.map(function(f) { return '<p class="fn app"><sup>' + f.k + '</sup> ' + f.html + '</p>'; }).join('')
				+ (fns || []).map(function(f) { return '<p class="fn"><sup>' + f.k + '</sup> ' + f.html + '</p>'; }).join('') + '</div>' : '';
			// the notes come before the single-column return: a text without a translation used to lose its unit notes in print
			if (single) return diplCol + left + fnRow;
			var right = '<div class="v col-trans"' + transDir + '>' + (t ? (v.n ? '<span class="vn">' + esc(v.n) + '</span>' : '') + t.html + sideHTML(t.side) : '') + '</div>';
			if (!v.n && !t) right = '<div class="v col-trans">' + sideHTML((trans.filter(function(x) { return !x.n && x.side; })[0] || { side: [] }).side) + '</div>';
			return diplCol + left + right + fnRow;
		}).join('\n');
		if (diplBlock) rows = '<div class="v col-dipl dipl-block"' + diplDir + ' style="grid-column: 1 / -1">' + diplBlock + '</div>\n' + rows;
		var inter = interlinear(normDiv, transDiv, root);
		if (inter) rows += '\n<div class="col-inter" style="grid-column: 1 / -1">' + inter + '</div>';
		if (webPlates) rows += '\n<div class="col-plates" style="grid-column: 1 / -1">' + webPlates + '</div>';
		var viewBar = hasDipl || inter || webPlates
			? '<input type="radio" name="t3vm" id="vm-norm" class="vtog" checked>'
				+ (hasDipl ? '<input type="radio" name="t3vm" id="vm-dipl" class="vtog">'
				+ '<input type="radio" name="t3vm" id="vm-both" class="vtog">' : '')
				+ (inter ? '<input type="radio" name="t3vm" id="vm-inter" class="vtog">' : '')
				+ (webPlates ? '<input type="radio" name="t3vm" id="vm-plate" class="vtog">' : '')
				+ '<div class="vbar"><span>View:</span><label for="vm-norm">' + (hasDipl ? 'Normalized' : 'Text' + (single ? '' : ' and translation')) + '</label>'
				+ (hasDipl ? '<label for="vm-dipl">Diplomatic</label><label for="vm-both">Diplomatic + Normalized' + (single ? '' : ' + Translation') + '</label>' : '')
				+ (inter ? '<label for="vm-inter">Interlinear</label>' : '') + (webPlates ? '<label for="vm-plate" title="Each page image beside its diplomatic text">Page images</label>' : '') + '</div>\n'
			: '';
		var hasWords = /class="w"/.test(rows);

		var app = apparatus(div('apparatus'));
		var appHTML = Object.keys(app).filter(function(n) { return !appUsed[n]; }).map(function(n) {
			return '<p><span class="vn">' + esc(n) + '</span>' + app[n].join(' <b>|</b> ') + '</p>';
		}).join('\n');

		// further translations (a published one beside the editor's), each whole after the text
		var otherTrans = divs.filter(function(d) { return attr(d, 'type') === 'translation'; }).slice(1).map(function(d) {
			var head = attr(d, 'resp') || attr(d, 'source') || attr(d, 'xml:lang') || '';
			return '<h2>Translation' + (head ? ' (' + esc(head.replace(/^#/, '')) + ')' : '') + '</h2><div class="notes"' + dirOf(d) + '>'
				+ verses(d, false).map(function(v) { return v.pb != null ? '' : '<p>' + (v.n ? '<span class="vn">' + esc(v.n) + '</span>' : '') + v.html + '</p>'; }).join('\n') + '</div>\n';
		}).join('');
		var section = function(type, head) {
			var body = sectionHTML(div(type), head);
			return body ? '<h2>' + head + '</h2>' + (type === 'parallels' ? kindFilter(body) : '') + '<div class="notes"' + (type === 'parallels' ? ' id="t3-parallels"' : '') + '>' + body + '</div>' : '';
		};
		// readers can show one kind of parallel; offered when the edition has more than one
		var kindFilter = function(body) {
			var KINDS = P.PARALLEL_KINDS, n = {}, total = (body.match(/<p>/g) || []).length;
			body.replace(/class="ptype" data-kind="(\w+)"/g, function(m, k) { n[k] = (n[k] || 0) + 1; return m; });
			var ks = Object.keys(KINDS).filter(function(k) { return n[k]; }), typed = ks.reduce(function(a, k) { return a + n[k]; }, 0);
			if (!ks.length || (ks.length === 1 && typed === total)) return '';
			return '<p class="kindbar"><label>Show <select id="t3Kind"><option value="">all kinds (' + total + ')</option>'
				+ ks.map(function(k) { return '<option value="' + k + '">' + KINDS[k] + ' (' + n[k] + ')</option>'; }).join('')
				+ (typed < total ? '<option value="-">Not classified (' + (total - typed) + ')</option>' : '') + '</select></label> <span id="t3KindN" role="status"></span></p>';
		};
		// commentary on the page as a whole is addressed to it ("#p175")
		var com = div('commentary');
		if (com) all(com, 'note').forEach(function(n) { if (!unitOf(attr(n, 'target')) && attr(n, 'target')) n.setAttribute('target', ''); });

		var biblHTML = biblNodes(root).map(function(b) { return '<p>' + para(b) + '</p>'; }).join('\n');

		var toolsBar = '<div class="t3-tools">'
			+ (single ? '' : '<button type="button" id="t3ToggleTrans">Hide translation</button>')
			+ '<label><input type="checkbox" id="t3ShowIds"> Show xml:ids</label>'
			+ (rows.indexOf('data-translit') >= 0 ? '<label><input type="checkbox" id="t3Translit" title="Show each transliterated word in transliteration instead of its script (the Ginza toggle; words carry data-translit from the transliteration layer)"> Transliteration</label>' : '')
			+ '<label title="Presentation: Content hides apparatus, marginal notes and page furniture; Structure hides the apparatus; Form (the default) shows the text as encoded, lineation and gaps included">Presentation <select id="t3Pres"><option value="form">Form</option><option value="structure">Structure</option><option value="content">Content</option></select></label>'
			+ '<button type="button" onclick="window.print()">Print / PDF</button></div>\n';
		var viewerCSS = '\n.t3-tools{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.5rem 0 1rem;font-size:.82rem}'
			+ '.t3-tools button{padding:.25rem .6rem;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer;font-size:.82rem}'
			+ '.ptype{font:600 .72rem system-ui,sans-serif;border:1px solid currentColor;border-radius:3px;padding:.05rem .35rem;opacity:.8;margin-right:.2rem;white-space:nowrap}.kindbar{font:.85rem system-ui,sans-serif}@media print{.kindbar{display:none}}'
			+ '.t3-id{display:none;font-family:monospace;font-size:.72em;color:#64748b;margin-right:.3rem}'
			+ 'body.t3-ids .t3-id{display:inline}'
			+ 'body.t3-no-trans .col-trans{display:none}body.t3-no-trans .facing{grid-template-columns:1fr}'
			+ 'body.t3-pres-structure .fn-row,body.t3-pres-content .fn-row{display:none}'
			+ 'body.t3-pres-content .pbrow,body.t3-pres-content .mnote{display:none}'
			+ '.v.sync-hi{background:#fef9c3;border-radius:3px}'
			+ '.plate-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:1.5rem;align-items:start}.plate figure{margin:0}.plate img{max-width:100%;height:auto;border:1px solid #ddd}.plate-dipl{font-size:.92rem;padding-left:2.2em}.plate-dipl .ln{display:inline-block;width:1.8em;margin:0 .4em 0 -2.2em;text-align:right;font-size:.75em}.plate-dipl *{border:0!important;text-decoration:none!important;background:none!important;color:inherit!important}.plate-dipl .ln{color:#888!important}'
			+ '.fn-row{border-top:1px solid #ddd;margin:.2rem 0 .8rem;font-size:.8rem}.fn-row p{margin:.15rem 0}.fn-row p.app sup{font-style:italic}.fn-row p.app+p:not(.app){margin-top:.35rem}sup.fnref{font-size:.7em;margin-left:.1em}'
			+ '@media print{.cite details{display:none}h2.text-h{break-before:page}.plate:not(.first){break-before:page}.plate h3{break-after:avoid}.plate{break-after:page}.plate img{max-height:18cm}.plate-grid{grid-template-columns:1fr 1.15fr;gap:1rem}.plate-dipl{font-size:.76rem;line-height:1.25}.fn-row{break-before:avoid}h2{break-after:avoid}'
			+ '.vbar,.vtog,.t3-tools,.facs,.wpop{display:none!important}.facing:not(.single){grid-template-columns:1fr 1fr;gap:1.2rem}body.t3-no-trans .facing{grid-template-columns:1fr}.v{break-inside:avoid}}';
		var viewerJS = '(function(){'
			+ 'var b=document.body,tt=document.getElementById("t3ToggleTrans"),ti=document.getElementById("t3ShowIds");'
			+ 'if(tt)tt.onclick=function(){var h=b.classList.toggle("t3-no-trans");tt.textContent=h?"Show translation":"Hide translation";};'
			+ 'if(ti)ti.onchange=function(){b.classList.toggle("t3-ids",ti.checked);};'
			+ 'var tp=document.getElementById("t3Pres");if(tp)tp.onchange=function(){b.classList.remove("t3-pres-form","t3-pres-structure","t3-pres-content");b.classList.add("t3-pres-"+tp.value);};'
			+ 'var tx=document.getElementById("t3Translit");if(tx)tx.onchange=function(){document.querySelectorAll(".w[data-translit]").forEach(function(w){if(w.dataset.orig===undefined)w.dataset.orig=w.textContent;w.textContent=tx.checked?w.getAttribute("data-translit"):w.dataset.orig;});};'
			+ 'var rn=0;document.querySelectorAll(".facing .v").forEach(function(el){if(el.classList.contains("col-norm")&&el.id){var s=document.createElement("span");s.className="t3-id";s.textContent=el.id;el.insertBefore(s,el.firstChild);}if(el.classList.contains("col-dipl")||(el.classList.contains("col-norm")&&!el.previousElementSibling?.classList.contains("col-dipl")))rn++;el.dataset.row=rn;});'
			+ 'document.addEventListener("mouseover",function(e){var v=e.target.closest("[data-row]");if(!v)return;document.querySelectorAll("[data-row=\\""+v.dataset.row+"\\"]").forEach(function(el){el.classList.add("sync-hi");});});'
			+ 'document.addEventListener("mouseout",function(e){var v=e.target.closest("[data-row]");if(!v)return;document.querySelectorAll("[data-row=\\""+v.dataset.row+"\\"]").forEach(function(el){el.classList.remove("sync-hi");});});'
			+ 'var kd=document.getElementById("t3Kind"),kb=document.getElementById("t3-parallels");if(kd&&kb)kd.onchange=function(){var h=null,n=0;[].slice.call(kb.children).forEach(function(c){if(c.tagName==="H3"){h=c;h.hidden=!!kd.value;return;}'
			+ 'var s=c.querySelector(".ptype"),k=s?s.getAttribute("data-kind"):"-";c.hidden=!!kd.value&&k!==kd.value;if(!c.hidden){n++;if(h)h.hidden=false;}});document.getElementById("t3KindN").textContent=kd.value?n+" shown":"";};'
			+ 'if(typeof IntersectionObserver!=="undefined"){var units=[].slice.call(document.querySelectorAll(".facing .v.col-norm[id]")),seen=new Set(),tm=0;'
			+ 'if(units.length){var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting)seen.add(x.target);else seen.delete(x.target);});'
			+ 'clearTimeout(tm);tm=setTimeout(function(){var top=units.find(function(u){return seen.has(u);});if(top&&top.id&&location.hash!=="#"+top.id){try{history.replaceState(null,"","#"+encodeURIComponent(top.id));}catch(e){}}},250);},{rootMargin:"0px 0px -75% 0px"});'
			+ 'units.forEach(function(u){io.observe(u);});}}'
			+ '})();';

		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
			+ '<title>' + esc(title) + '</title>' + cite.meta + '<style>' + CSS + viewerCSS + '\n' + lookCSS(opts) + designCSS(opts && opts.design) + styleSheet(opts, (opts && opts.medium) || 'web', 'class') + '</style></head><body>\n'
			+ (UNREVIEWED.test(xml) ? UNREVIEWED_BANNER : '')
			+ '<header><h1>' + esc(title) + '</h1>' + (st.subtitle ? '<p class="sub">' + esc(st.subtitle) + '</p>' : '') + '<div class="meta">'
			+ (st.editor ? '<p>Edited by ' + esc(st.editor) + '</p>' : '')
			+ (msLine ? '<p>' + esc(msLine) + '</p>' : '')
			+ resp.map(function(r) { return '<p>' + esc(r.trim()) + '</p>'; }).join('')
			+ (witList.length ? '<p>Witnesses: ' + witList.join('; ') + '</p>' : '')
			+ '</div></header>\n'
			+ frontHTML(root) + '\n'
			+ '<h2' + (plates ? ' class="text-h"' : '') + '>' + (single ? 'Text' : 'Text and translation') + '</h2>\n' + (hasDipl && !plates ? '' : '<p class="layer"><i>' + esc(layerNote(div('edition', 'normalized') || div('edition'))) + '</i></p>\n') + viewBar + toolsBar + '<div class="facing' + (single ? ' single' : '') + '">' + rows + '</div>\n'
			+ otherTrans
			+ (appHTML ? '<h2>Apparatus</h2><div class="app">' + appHTML + '</div>\n' : '')
			+ section('parallels', 'Parallels and reception')
			+ section('commentary', 'Commentary')
			+ (biblHTML ? '<h2>Bibliography</h2><div class="bibl">' + biblHTML + '</div>\n' : '')
			+ cite.block
			+ '<footer>' + (st.license ? esc(st.license) + '. ' : '') + 'Generated from the TEI edition by THREAD3' + (opts.date ? ' on ' + esc(opts.date) : '') + '. Readings in square brackets are supplied; […] marks a gap.</footer>\n'
			+ (hasWords ? '<script>' + SCRIPT + '</script>\n' : '')
			+ '<script>' + viewerJS + '</script>\n' + (print ? '' : (appHTML ? P.apparatusScript(root, div('apparatus')) : '') + P.suggestScript(opts.suggestTo || (opts.project && opts.project.suggestTo), title)) + cite.script
			+ '</body></html>\n';
	}

	/*
		SBL transliteration of a pointed Hebrew word, from Loder's
		hebrew-transliteration (js/lib/hebrew-translit, global HEBTR), when
		the page has loaded it. Unpointed Hebrew is not transliterated: the
		vowels would be guesses.
	*/
	function hebrewTranslit(t) {
		var H = typeof HEBTR !== 'undefined' ? HEBTR : null;
		t = String(t || '');
		if (!H || !/[\u05D0-\u05EA]/.test(t) || !/[\u05B0-\u05BB\u05C7]/.test(t)) return '';
		try { return H.transliterate(t); } catch (e) { return ''; }
	}
	P.hebrewTranslit = hebrewTranslit; P.readMsd = readMsd; P.CSS = CSS; P.imagesOf = imagesOf; P.pageImagesOf = pageImagesOf; P.html = html;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
