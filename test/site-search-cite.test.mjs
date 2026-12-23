/*
	Lessons from staticSearch (a prebuilt index searched in the browser, no
	server) and from Ed and Wax (a "how to cite" block and a machine-readable
	citation) applied to the published site.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;

const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
const pub = T3ED.publication(P);
const settings = { title: 'Isaiah', subtitle: 'Codex Marchalianus, p. 175', editor: 'Ken M. Penner', date: '2026-11-30', license: 'CC BY 4.0' };
const files = T3PUB.siteFiles(pub.xml, { DOMParser, settings });
const code = page => /<script>([\s\S]*?)<\/script>/.exec(page)[1];
const file = name => (files.find(f => f.name === name) || {}).data;

test('the site has a search page and a CITATION.cff, with README.txt still last', () => {
	const names = files.map(f => f.name);
	assert.deepEqual(names.slice(0, 4), ['index.html', 'edition.xml', 'search.html', 'CITATION.cff']);
	assert.equal(names.at(-1), 'README.txt');
	assert.match(file('README.txt'), /search\.html a search of the text, translation, marginal notes and lemmas that needs no server/);
	assert.match(file('README.txt'), /CITATION\.cff how to cite the edition/);
	const footer = /<footer>[\s\S]*?<\/footer>/.exec(file('index.html'))[0];
	assert.match(footer, /<a href="search\.html">Search<\/a>/);
	assert.match(footer, /<a href="CITATION\.cff">citation \(CFF\)<\/a>/);
});

test('the search index holds each verse with its page, text, translation, notes and lemmas', () => {
	const idx = T3PUB.searchIndex(file('index.html'));
	assert.ok(idx.length > 3);
	const v = idx.find(e => e.id === 'v1:16b');
	assert.equal(v.n, '1:16b');
	assert.equal(v.pb, 'p. 175');
	assert.match(v.text, /^\[καθα\]ροὶ γένεσθε· ἀφέλετε/);
	assert.doesNotMatch(v.text, /1:16b|ἐπιστῆσαί/, 'no verse number or marginal note in the text');
	assert.match(v.trans, /^\[become cl\]ean; remove the evil deeds/);
	assert.ok(v.notes.some(n => /^margin top: ἐπιστῆσαί/.test(n)), v.notes.join(' | '));
	assert.ok(v.lem.some(([w, l]) => w === 'γένεσθε' && l === 'γίγνομαι'), JSON.stringify(v.lem.slice(0, 6)));
	assert.ok(!v.lem.some(([, l]) => l === '_'));
	// every entry links to an anchor the reading page has
	for (const e of idx) assert.match(file('index.html'), new RegExp('id="' + e.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'));
});

test('search folding ignores accents, breathings, vowel points, final forms and brackets', () => {
	const f = T3PUB.searchFold;
	assert.equal(f('[καθα]ροὶ'), 'καθαροι');
	assert.equal(f('Ἀφέλετε ψυχῶν'), 'αφελετε ψυχων');
	assert.equal(f('λόγος ϲοφόϲ'), 'λογοσ σοφοσ');
	assert.equal(f('שָׁלוֹם'), 'שלומ');
	assert.equal(f('ܡܠܟܳܐ'), 'ܡܠܟܐ');
});

test('the search page carries its own index and script and calls no other site', () => {
	const s = file('search.html');
	assert.doesNotMatch(s, /<script[^>]+src=/);
	assert.doesNotMatch(s, /<link[^>]+href="https?:/);
	assert.doesNotMatch(s.replace(/<a [^>]*>/g, '').replace(/"urls":\[[^\]]*\]/g, ''), /https?:\/\//);
	const idx = JSON.parse(/<script type="application\/json" id="idx">([\s\S]*?)<\/script>/.exec(s)[1]);
	assert.deepEqual(idx.map(({ refs, ...e }) => e), T3PUB.searchIndex(file('index.html')));
	assert.match(s, /<label for="q">Search Isaiah<\/label>/);
	assert.match(code(s), /e\.href \|\| "index\.html"/);
	assert.equal(T3PUB.searchPage('<html><body><p>no verses</p></body></html>'), null);
});

test('the search page script finds a word without its accents and links to the verse', () => {
	const s = file('search.html');
	const run = code(s);
	let listener;
	const els = {
		q: { value: '', addEventListener: (ev, fn) => { assert.equal(ev, 'input'); listener = fn; } },
		count: { textContent: '' }, hits: { innerHTML: '' },
		facets: { innerHTML: '', hidden: true, addEventListener() {}, querySelectorAll: () => [] },
		idx: { textContent: /<script type="application\/json" id="idx">([\s\S]*?)<\/script>/.exec(s)[1] }
	};
	const ctx = {
		document: { getElementById: id => els[id] },
		location: { search: '', pathname: '/search.html' },
		history: { replaceState() {} }
	};
	vm.runInNewContext(run, ctx);
	els.q.value = 'καθαροι'; listener();
	assert.equal(els.count.textContent, '1 passage');
	assert.match(els.hits.innerHTML, /href="index\.html#v1:16b"/);
	assert.match(els.hits.innerHTML, /<mark>\[καθα\]ροὶ<\/mark>/);
	// a lemma finds its inflected form; two words must both occur
	els.q.value = 'γιγνομαι'; listener();
	assert.match(els.hits.innerHTML, /<mark>γένεσθε<\/mark>/);
	els.q.value = 'καθαροι zzz'; listener();
	assert.equal(els.count.textContent, '0 passages');
	// a word only in a marginal note shows the note
	els.q.value = 'επιστησαι'; listener();
	assert.match(els.hits.innerHTML, /<div class="nt">margin top: <mark>ἐπιστῆσαί<\/mark>/);
});

test('CITATION.cff is CFF 1.2.0 with the editor split into names and the licence as SPDX', () => {
	assert.equal(file('CITATION.cff'), [
		'cff-version: 1.2.0',
		'message: "If you use this edition, please cite it as below."',
		'type: dataset',
		'title: "Isaiah: Codex Marchalianus, p. 175"',
		'authors:',
		'  - family-names: "Penner"',
		'    given-names: "Ken M."',
		'date-released: 2026-11-30',
		'license: CC-BY-4.0',
		'keywords:',
		'  - "digital scholarly edition"',
		'  - "TEI"',
		''
	].join('\n'));
	assert.equal(T3PUB.citationCff(pub.xml, { settings: {} }), null, 'no CFF without an editor');
	assert.match(T3PUB.citationCff(pub.xml, { settings: { editor: 'A. B', url: 'https://example.org/ed/' } }), /\nurl: "https:\/\/example\.org\/ed\/"\n/);
});

test('licence names map to SPDX identifiers and editor names to family and given names', () => {
	const s = T3PUB.spdx;
	assert.equal(s('CC BY 4.0'), 'CC-BY-4.0');
	assert.equal(s('CC BY-NC-SA 4.0'), 'CC-BY-NC-SA-4.0');
	assert.equal(s('Creative Commons Attribution-ShareAlike 4.0 International'), 'CC-BY-SA-4.0');
	assert.equal(s('CC0 1.0'), 'CC0-1.0');
	assert.equal(s('MIT'), 'MIT');
	assert.equal(s('All rights reserved'), '');
	const p = T3PUB.citePeople;
	assert.deepEqual(p('Penner, Ken M.'), [{ family: 'Penner', given: 'Ken M.' }]);
	assert.deepEqual(p('Ludwig van Beethoven'), [{ family: 'Beethoven', given: 'Ludwig', particle: 'van' }]);
	assert.deepEqual(p('Ann Smith and Bo Lee').map(x => x.family), ['Smith', 'Lee']);
	assert.deepEqual(p('Ann Smith; Bo Lee & Cy Wu').map(x => x.family), ['Smith', 'Lee', 'Wu']);
});

test('the reading page has a how-to-cite block, BibTeX and citation meta tags for Zotero', () => {
	const h = file('index.html');
	assert.match(h, /<meta name="citation_title" content="Isaiah: Codex Marchalianus, p\. 175">/);
	assert.match(h, /<meta name="citation_author" content="Penner, Ken M\.">/);
	assert.match(h, /<meta name="citation_publication_date" content="2026\/11\/30">/);
	assert.match(h, /<meta name="DC\.rights" content="CC BY 4\.0">/);
	assert.match(h, /<section class="cite" id="cite"><h2>How to cite<\/h2><p>Ken M\. Penner, ed\. <cite>Isaiah: Codex Marchalianus, p\. 175<\/cite>\. Digital edition, 2026-11-30\./);
	assert.match(h, /@misc\{penner2026,\n {2}editor = \{Penner, Ken M\.\},/);
	// without a URL setting the page fills in its own address, only when served over http(s)
	assert.match(h, /<span class="cite-url"><\/span>/);
	assert.match(h, /if \(\/\^https\?:\/\.test\(u\)\)/);
	// with one, the URL is printed and no script is needed
	const withUrl = T3PUB.siteFiles(pub.xml, { DOMParser, settings: { ...settings, url: 'https://example.org/isaiah/' } }).find(f => f.name === 'index.html').data;
	assert.match(withUrl, /<meta name="citation_public_url" content="https:\/\/example\.org\/isaiah\/">/);
	assert.match(withUrl, /Digital edition, 2026-11-30\. https:\/\/example\.org\/isaiah\/\./);
	assert.doesNotMatch(withUrl, /cite-url/);
});

test('the site carries RO-Crate metadata describing every file and the approved phases', () => {
	const fs2 = T3PUB.siteFiles(pub.xml, { DOMParser, settings, project: P });
	const names = fs2.map(f => f.name);
	assert.equal(names.at(-1), 'README.txt');
	const crate = JSON.parse(fs2.find(f => f.name === 'ro-crate-metadata.json').data);
	const g = id => crate['@graph'].find(e => e['@id'] === id);
	assert.equal(g('ro-crate-metadata.json').conformsTo['@id'], 'https://w3id.org/ro/crate/1.1');
	const root = g('./');
	assert.equal(root.name, 'Isaiah');
	assert.equal(root.license['@id'], 'https://spdx.org/licenses/CC-BY-4.0');
	assert.equal(root.mainEntity['@id'], 'edition.xml');
	for (const n of names.filter(n => n !== 'ro-crate-metadata.json')) assert.ok(root.hasPart.some(p => p['@id'] === n), n);
	assert.equal(g('edition.xml').encodingFormat, 'application/tei+xml');
	assert.equal(g('#editor-1').name, 'Ken M. Penner');
	assert.ok(crate['@graph'].some(e => e['@type'] === 'CreateAction'), 'approved phases are provenance');
	assert.match(fs2.at(-1).data, /ro-crate-metadata\.json describes the whole folder/);
});

test('search facets: part of speech from any tagset, and the names in each unit', () => {
	assert.equal(T3PUB.posOf('n-s---mn-'), 'noun');
	assert.equal(T3PUB.posOf('v3siia---'), 'verb');
	assert.equal(T3PUB.posOf('POS=PROPN|Case=Nom'), 'proper noun');
	assert.equal(T3PUB.posOf('ADP'), 'preposition');
	assert.equal(T3PUB.posOf('conjunction'), 'conjunction');
	assert.equal(T3PUB.posOf(''), '');
	const page = '<div class="v col-norm" id="v1"><span class="vn">1</span><span class="iw"><span class="w" data-lemma="λέγω" data-msd="v3siia---">εἶπεν</span></span> <span class="persName">Ἰησοῦς</span> <span class="iw"><span class="w" data-msd="r--------">ἐν</span></span> <span class="placeName">Καφαρναούμ</span></div>';
	const [e] = T3PUB.searchIndex(page);
	assert.deepEqual(e.pos, ['verb', 'preposition']);
	assert.deepEqual(e.names, [['persName', 'Ἰησοῦς'], ['placeName', 'Καφαρναούμ']]);
	const s = T3PUB.searchPage(page, {});
	const run = /<script>([\s\S]*?)<\/script>/.exec(s)[1];
	let checked = [], listener;
	const els = {
		q: { value: '', addEventListener: (ev, fn) => { listener = fn; } }, count: { textContent: '' }, hits: { innerHTML: '' },
		facets: { innerHTML: '', hidden: true, addEventListener() {}, querySelectorAll: () => checked },
		idx: { textContent: /<script type="application\/json" id="idx">([\s\S]*?)<\/script>/.exec(s)[1] }
	};
	vm.runInNewContext(run, { document: { getElementById: id => els[id] }, location: { search: '', pathname: '/' }, history: { replaceState() {} } });
	assert.equal(els.facets.hidden, false);
	assert.match(els.facets.innerHTML, /<legend>Part of speech<\/legend>.*value="verb"> verb <span class="n">1<\/span>/);
	assert.match(els.facets.innerHTML, /<legend>Places<\/legend>.*Καφαρναούμ/);
	checked = [{ value: 'Ἰησοῦς', getAttribute: () => 'Persons' }];
	listener();
	assert.equal(els.count.textContent, '1 passage');
	checked = [{ value: 'noun', getAttribute: () => 'Part of speech' }];
	listener();
	assert.equal(els.count.textContent, '0 passages');
});

test('the site gives each cited unit a CTS URN', () => {
	const tsv = file('cts-urns.tsv');
	assert.ok(tsv, 'cts-urns.tsv published');
	const rows = tsv.trim().split('\n');
	assert.equal(rows[0], 'urn\tid\tn');
	const row = rows.find(r => r.split('\t')[1] === 'v1:16b');
	assert.match(row, /^urn:cts:thread3:[a-z0-9_]+\.[a-z0-9_]+\.thread3:1.16b\tv1:16b\t1:16b$/);
	assert.equal(new Set(rows.map(r => r.split('\t')[0])).size, rows.length, 'URNs unique');
	assert.match(file('README.txt'), /cts-urns\.tsv a CTS URN for each cited unit/);
	assert.equal(T3PUB.ctsBase({ settings: { ctsUrn: 'urn:cts:greekLit:tlg0527.tlg001' } }), 'urn:cts:greekLit:tlg0527.tlg001');
});

test('the variation-unit browser lists each app with its readings and filters by witness and type', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><div type="apparatus"><listApp>'
		+ '<app loc="1:1"><lem wit="#A">λόγος</lem><rdg wit="#B #C" type="orthographic">λογος</rdg></app>'
		+ '<app loc="1:2"><lem wit="#A #B">ἦν</lem><rdg wit="#C" type="substantive"/></app></listApp></div></body></text></TEI>';
	const page = T3PUB.unitsPage(xml, { DOMParser, settings });
	assert.match(page, /2 units, 2 witnesses/);
	assert.match(page, /<tr data-w=" B C " data-t=" orthographic "><td>1:1<\/td><td>λόγος <span class="wit">A<\/span><\/td><td>λογος <span class="wit">B C<\/span>/);
	assert.match(page, /<i>om\.<\/i> <span class="wit">C<\/span> <span class="type">\(substantive\)<\/span>/);
	assert.match(page, /<option value="B">B<\/option>/);
	assert.equal(T3PUB.unitsPage('<TEI><text/></TEI>', { DOMParser }), null, 'no page without an apparatus');
	const withApp = T3PUB.siteFiles(xml, { DOMParser, settings });
	assert.ok(withApp.some(f => f.name === 'variants.html'));
	assert.match(withApp.find(f => f.name === 'index.html').data, /<a href="variants\.html">Variation units<\/a>/);
});

test('vref.tsv gives the text verse per line by USFM reference, parts of a verse joined', () => {
	assert.equal(T3PUB.usfmRef('Isa.1.16b'), 'ISA 1:16');
	assert.equal(T3PUB.usfmRef('1 John 2:3'), '1JN 2:3');
	assert.equal(T3PUB.usfmRef('p. 175'), null);
	const v = file('vref.tsv');
	assert.ok(v, 'vref.tsv published');
	const rows = v.trim().split('\n').map(l => l.split('\t'));
	assert.equal(rows[0][0], 'ISA 1:16');
	assert.ok(rows.every(r => /^ISA 1:\d+$/.test(r[0]) && r[1]), 'every row a verse with text');
	assert.equal(new Set(rows.map(r => r[0])).size, rows.length, 'one line per verse');
});

test('the vref book comes from SETTINGS.book or the edition title, ambiguous words only with "book of"', () => {
	assert.equal(T3PUB.usfmBook('The Book of Isaiah (Septuagint)'), 'ISA');
	assert.equal(T3PUB.usfmBook('Acts of Pilate'), null);
	assert.equal(T3PUB.usfmBook('The Gospel of Mark'), 'MRK');
	assert.equal(T3PUB.usfmBook('ISA'), 'ISA');
	assert.equal(T3PUB.usfmRef('1:16b', 'ISA'), 'ISA 1:16');
	assert.equal(T3PUB.usfmRef('1:16b', null), null);
});

test('edition.usfm carries the text by chapter and verse, with each variation unit as a footnote', () => {
	const u = file('edition.usfm');
	assert.ok(u, 'edition.usfm published');
	assert.match(u, /^\\id ISA /);
	assert.match(u, /\n\\c 1\n\\p\n\\v 16 /);
	assert.match(u, /\\v 17 [^\n]*\\f \+ \\fr 1:17 \\ft καὶ δικαιώσατε\] δικαιώσατε B S A Ziegler Rahlfs\\f\*/);
	assert.ok(!/<span/.test(u), 'no HTML in USFM');
	assert.equal((u.match(/\\f\*/g) || []).length, (u.match(/\\f \+/g) || []).length, 'every footnote closed');
});

test('edition.stam.json is a STAM store: one text resource, units and lemmatized words as stand-off annotations by code point', () => {
	const st = JSON.parse(file('edition.stam.json'));
	assert.equal(st['@type'], 'AnnotationStore');
	const text = st.resources[0].text, cps = Array.from(text);
	const data = Object.fromEntries(st.annotationsets[0].data.map(d => [d['@id'], d]));
	const w = st.annotations.find(a => a['@id'] === 'w_1_2');
	const o = w.target.offset;
	assert.equal(cps.slice(o.begin.value, o.end.value).join(''), 'γένεσθε');
	assert.equal(data[w.data[0]['@id']].value.value, 'γίγνομαι');
	assert.ok(st.annotations.some(a => a['@id'] === 'unit_1' && a.data.some(d => data[d['@id']].key === 'n')));
});
