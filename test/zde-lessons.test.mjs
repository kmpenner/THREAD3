/*
	Lessons from the ZDE "Static" workshop presenters' repositories: spelling-variant dictionary collation,
	candidate-mention clustering, attribute consensus, CSV tables, OAI-PMH
	parsing, IIIF-from-TOML, location-referenced apparatus import, the
	published site's JSON API / Turtle / EVT pack / versions view, the
	reading edition's Presentation axis, and the literal-tag check.
	(The CLI commands iiif/table/oai/ner/attributes/mcp are exercised in
	test/cli-zde.test.mjs.)
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
globalThis.window = globalThis;
for (const f of scripts(['vmr-collate', 'thread3-baseline', 'thread3-tools', 'thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB, VMRCOLLATE } = globalThis;
const T = globalThis.T3TOOLS;

const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
const pub = T3ED.publication(P);
const settings = { title: 'Isaiah', editor: 'Ken' };
const files = T3PUB.siteFiles(pub.xml, { DOMParser, settings, index: [{ id: 'isaiah', type: 'person', name: 'Isaiah', forms: ['Esaias'], authority: ['https://www.wikidata.org/wiki/Q1542'], pages: ['p175'] }] });
const file = name => (files.find(f => f.name === name) || {}).data;

test('variant dictionary: parse forms, apply, classify', () => {
	assert.deepEqual(T.parseVariantDict('ſ=s; v=u, i=j'), [{ from: 'ſ', to: 's' }, { from: 'v', to: 'u' }, { from: 'i', to: 'j' }]);
	assert.deepEqual(T.parseVariantDict([{ variant: 'ſame', normalized: 'same' }, 'grey -> gray']), [{ from: 'ſame', to: 'same' }, { from: 'grey', to: 'gray' }]);
	const d = T.parseVariantDict('ſ=s');
	assert.equal(T.variantDictWord('ſ', d), 's');
	assert.equal(T.variantDictWord('s', d), 's');
	assert.equal(T.classifyVariant('ſaid', 'said', T.parseVariantDict('ſaid=said')), 'formal');
	assert.equal(T.classifyVariant('said', 'said', d), 'exact');
	assert.equal(T.classifyVariant('said', 'spoke', d), 'substantive');
});

test('collation with a variant dictionary aligns formal variants and says why', () => {
	const dict = [{ from: 'ſame', to: 'same' }];
	const noDict = VMRCOLLATE.collate([{ id: 'A', words: ['ſame', 'word'] }, { id: 'B', words: ['same', 'word'] }], { base: 'A' });
	assert.ok(noDict.columns.length > 2 || noDict.columns.some(c => c.readings.A && c.readings.B && c.readings.A.text !== c.readings.B.text));
	const t = VMRCOLLATE.collate([{ id: 'A', words: ['ſame', 'word'] }, { id: 'B', words: ['same', 'word'] }], { base: 'A', variantDict: dict });
	assert.equal(t.columns.length, 2);
	assert.equal(VMRCOLLATE.matchRule(t.columns[0].readings.A, t.columns[0].readings.B, {}), 'variant-dict');
	assert.equal(VMRCOLLATE.matchRule(t.columns[1].readings.A, t.columns[1].readings.B, {}), 'exact');
});

test('candidate mentions cluster by phonetic key, attributes show consensus and dissent', () => {
	assert.equal(T.phoneticKey('Schmidt'), T.phoneticKey('Schmitt'));
	assert.equal(T.phoneticKey('Philip'), T.phoneticKey('Filipp'));
	const clusters = T.clusterMentions([{ text: 'Schmidt', type: 'persName' }, { name: 'Schmitt', type: 'persName' }, { text: 'Berlin', type: 'placeName' }]);
	const sch = clusters.find(c => c.forms.includes('Schmidt'));
	assert.ok(sch && sch.count === 2 && sch.forms.includes('Schmitt'));
	assert.equal(clusters.length, 2);
	const sug = T.attributeSuggestions([
		{ attribute: 'gender', value: 'female', method: 'gnd', source: '2026-01 GND release' },
		{ attribute: 'sex', value: 'female', method: 'local_llm' },
		{ attribute: 'birth', value: 'c. 1740', method: 'wikidata' },
		{ attribute: 'birth', value: '1742', method: 'authority file' }]);
	assert.equal(sug.sex.verdict, 'female');
	assert.equal(sug.sex.dissent, false);
	assert.equal(sug.birth.dissent, true);
	assert.equal(sug.birth.verdict, null);
	const tei = T.applyAttributes('<person xml:id="p1"><persName>Anna</persName></person>', [{ attribute: 'sex', value: 'female' }]);
	assert.match(tei, /<sex>female<\/sex><\/person>/);
	const tei2 = T.applyAttributes('<person><persName>Anna</persName><sex>male</sex></person>', [{ attribute: 'gender', value: 'female' }]);
	assert.match(tei2, /<sex>female<\/sex>/);
	assert.doesNotMatch(tei2, />male</);
});

test('CSV becomes a TEI table; OAI-PMH responses parse to records', () => {
	const csv = 'name,place\n"Anna, Maria",Berlin\nBob; rm,"a ""quote"""';
	const rows = T.parseCSV(csv);
	assert.deepEqual(rows[1], ['Anna, Maria', 'Berlin']);
	const tbl = T.csvToTable(csv);
	assert.match(tbl, /<row role="head"><cell role="head">name<\/cell>/);
	assert.match(tbl, /<cell>Anna, Maria<\/cell>/);
	assert.match(T.csvToTable('a;b\n1;2'), /<cell>2<\/cell>/, 'semicolon detected');
	const oai = '<OAI-PMH xmlns:oai="http://www.openarchives.org/OAI/2.0/"><ListRecords><record><header><identifier>oai:x:1</identifier><setSpec>books</setSpec></header><metadata><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">A &amp; B</dc:title><dc:creator>Doe, Jane</dc:creator><dc:date>1900</dc:date></metadata></record><record><header status="deleted"><identifier>oai:x:2</identifier></header></record><resumptionToken>TOK1</resumptionToken></ListRecords></OAI-PMH>';
	const recs = T.parseOAIPMH(oai);
	assert.equal(recs.length, 2);
	assert.equal(recs[0].id, 'oai:x:1');
	assert.deepEqual(recs[0].title, ['A & B']);
	assert.equal(recs[1].deleted, true);
	assert.equal(recs.resumptionToken, 'TOK1');
});

test('IIIF manifests from a TOML declaration (i3f shape)', () => {
	const toml = 'mf_id = "letter_00001.json"\nmf_lang = "de"\nmf_label = "Brief an X"\n\n[mf_data]\n"letter_00001_001" = "https://iiif.example.org/letter1/info.json"\n"letter_00001_002" = "https://iiif.example.org/letter2/info.json"';
	const d = T3ED.parseIIIFToml(toml);
	assert.equal(d.mf_label, 'Brief an X');
	assert.equal(d.data.length, 2);
	const mf = T3ED.iiifManifestFromToml(toml, { baseUrl: 'https://example.org/presentation', width: 800, height: 1200 });
	assert.equal(mf.id, 'https://example.org/presentation/letter_00001.json');
	assert.deepEqual(mf.label, { de: ['Brief an X'] });
	assert.equal(mf.items.length, 2);
	assert.equal(mf.items[0].width, 800);
	assert.equal(mf.items[0].items[0].items[0].body.service[0].id, 'https://iiif.example.org/letter1');
	assert.equal(T3ED.iiifManifestFromToml('mf_id = "x.json"'), null);
});

test('location-referenced apparatus converts to inline parallel segmentation', () => {
	// synthetic fixture in Roeder's apparatus-B shape (not his CC BY-NC-ND file)
	const xml = '<TEI><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc><listWit><witness xml:id="D1"><abbr>D1</abbr></witness><witness xml:id="D2"><abbr>D2</abbr></witness></listWit></sourceDesc></fileDesc></teiHeader>'
		+ '<text><body><p><ab n="1:16">he said <anchor xml:id="a1"/>good<anchor xml:id="a2"/> words</ab></p></body><back><app from="#a1" to="#a2"><rdg wit="#D2">better</rdg></app></back></text></TEI>';
	const out = T3ED.locAppToInline(xml);
	assert.match(out, /<app from="#a1" to="#a2"><lem wit="#D1">good<\/lem><rdg wit="#D2">better<\/rdg><\/app>/);
	assert.doesNotMatch(out.slice(out.indexOf('</body>')), /<app from=/, 'the standOff/back entry is consumed');
	const read = T3ED.readTEI(xml);
	assert.ok(read.transcribe || read.normalize, 'the converted text is importable');
	// apparatus-A shape: loc entries in back become a listApp apparatus
	const xmlA = '<TEI><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc><listWit><witness xml:id="D1"><abbr>D1</abbr></witness></listWit></sourceDesc></fileDesc></teiHeader><text><body><p><ab n="1:16">plain text</ab></p></body><back><app loc="1.16"><lem wit="#D1">plain</lem><rdg wit="#D2">other</rdg></app></back></text></TEI>';
	assert.match(T3ED.readTEI(xmlA).apparatus, /<listApp><app loc="1\.16">/);
});

test('collation accepts pre-tokenized units (the ANTCollator shape)', () => {
	// tokens are objects with text (and optional lemma/msd): notes, cells, signs —
	// the baseline collates words, but the aligner itself is token-stream generic
	const A = [{ text: 'c4' }, { text: 'e4' }, { text: 'g4' }];
	const B = [{ text: 'c4' }, { text: 'f4' }, { text: 'g4' }];
	const t = VMRCOLLATE.collate([{ id: 'A', words: A }, { id: 'B', words: B }], { base: 'A' });
	assert.equal(t.columns.length, 3);
	assert.equal(t.columns[1].readings.B.text, 'f4');
});

test('literal conventional tags are detected (the Transkribus gate)', () => {
	assert.deepEqual(T3ED.literalTags('<ab>\\p\\ hello \\fp\\ world</ab>'), ['\\p\\', '\\fp\\']);
	assert.deepEqual(T3ED.literalTags('<ab>clean text</ab>'), []);
});

test('the published site carries the static API, Turtle, factoids and the EVT pack', () => {
	const names = files.map(f => f.name);
	for (const n of ['api/documents.json', 'api/units.json', 'api/entities.json', 'api/factoids.json', 'api/manifest.json', 'edition.ttl', 'evt/config.yaml', 'evt/editorial_conventions_config.yaml', 'versions.html', 'api/versions.json'])
		assert.ok(names.includes(n), n);
	const docs = JSON.parse(file('api/documents.json'));
	assert.equal(docs.format, 'THREAD3 static API 1.0');
	assert.ok(docs.witnesses.length >= 1 && docs.criticalWitness === docs.witnesses[0].id);
	const units = JSON.parse(file('api/units.json'));
	assert.ok(Array.isArray(units) && units.length >= 1 && units[0].text, 'units carry text');
	const perUnit = files.filter(f => f.name.startsWith('api/units/'));
	assert.equal(perUnit.length, units.length, 'one JSON file per unit (the Ginza data-files packaging)');
	assert.deepEqual(JSON.parse(perUnit[0].data), units[0]);
	assert.match(file('api/manifest.json'), /api\/units\.json/);
	const fact = JSON.parse(file('api/factoids.json'));
	const isa = fact.factoids.find(f => f.label === 'Isaiah');
	assert.ok(isa && isa.assertions.some(a => a.predicate === 'sameAs' && a.value.includes('wikidata')));
	const ttl = file('edition.ttl');
	assert.match(ttl, /@prefix schema:/);
	assert.match(ttl, /schema:CreativeWork/);
	assert.match(ttl, /schema:sameAs <https:\/\/www\.wikidata\.org\/wiki\/Q1542>/);
	const evt = file('evt/config.yaml');
	assert.match(evt, /editionTextSourcesConfig:\n  - type: main\n    url: assets\/data\/edition\.xml/);
	assert.match(evt, /defaultEditionLevel: critical/);
	assert.match(evt, /- id: critical\n      label: critical\n      enable: true/);
	assert.match(evt, /listSelector: listPerson/);
	assert.match(evt, /- persName/);
	assert.match(file('evt/editorial_conventions_config.yaml'), /supplied:\n  markup:\n    element: supplied/);
	assert.match(file('README.txt'), /api\/ a static JSON API/);
	assert.match(file('README.txt'), /evt\/ a generated EVT 3 configuration pack/);
	const slots = JSON.parse(file('api/versions.json'));
	assert.ok(slots.segments.length >= 1 && slots.witnesses.length >= 2);
});

test('the versions page has comparative and pure per-version views', () => {
	const page = file('versions.html');
	assert.match(page, /All versions \(comparative\)/);
	assert.match(page, /data-ver="Q"/);
	assert.match(page, /<section class="pure"/);
	assert.match(file('index.html'), /href="versions\.html">Versions</);
});

test('the reading edition has a Presentation (Content/Structure/Form) axis', () => {
	assert.match(file('index.html'), /id="t3Pres"/);
	assert.match(file('index.html'), /t3-pres-content/);
	assert.match(file('index.html'), />Form<\/option><option value="structure">Structure<\/option><option value="content">Content<\/option>/);
});

test('a pointed Hebrew edition gets the transliteration toggle; a Greek one does not', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>t</title></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized" xml:lang="hbo"><ab n="1:1"><w xml:id="w1" lemma="אֱלֹהִים">אֱלֹהִים</w></ab></div></body></text></TEI>';
	const page = T3PUB.html(xml, { DOMParser });
	assert.match(page, /id="t3Translit"/);
	assert.match(page, /querySelectorAll\("\.w\[data-translit\]"/);
	assert.doesNotMatch(file('index.html'), /id="t3Translit"/, 'no toggle without transliterated words');
});

test('T3PUB/T3ED/T3TOOLS registrations exist for the new functions', () => {
	for (const n of ['witnessesOf', 'apiFiles', 'factoidStore', 'turtle', 'evtConfig', 'slotStore', 'versionsPage']) assert.equal(typeof T3PUB[n], 'function', 'T3PUB.' + n);
	for (const n of ['parseIIIFToml', 'iiifManifestFromToml', 'locAppToInline', 'literalTags']) assert.equal(typeof T3ED[n], 'function', 'T3ED.' + n);
	for (const n of ['parseVariantDict', 'variantDictWord', 'variantForm', 'classifyVariant', 'phoneticKey', 'clusterMentions', 'attributeSuggestions', 'applyAttributes', 'parseCSV', 'csvToTable', 'parseOAIPMH']) assert.equal(typeof T[n], 'function', 'T3TOOLS.' + n);
});
