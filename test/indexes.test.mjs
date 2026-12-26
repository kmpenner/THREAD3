/*
	Back-matter indexes: passages cited, in
	canonical order, and words by lemma, published as indexes.html.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
globalThis.DOMParser = class { parseFromString(src, type) { return new XDOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(src, type); } };
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const ok = WORK => ({ status: 'approved', cycles: [], approved: { WORK } });
function project() {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.parallels = ok('<div type="parallels"><note target="#v2"><ref cRef="Isa 1:18">Isa 1:18</ref></note><note target="#v1"><ref cRef="Gen 1:2">Gen 1:2</ref> and <ref cRef="Isa 1:18">Isa 1:18</ref></note></div>');
	p.phases.commentary = ok('<div type="commentary"><note target="#v1"><quote>x</quote> cf. <ref cRef="Matt 5:3">Matt 5:3</ref></note></div>');
	p.phases.annotate = ok('<ab n="1:1"><w lemma="λόγος">λόγος</w> <w lemma="λόγος">λόγου</w></ab><ab n="1:2"><w lemma="ἀρχή">ἀρχῇ</w> <w lemma="λόγος">λόγος</w></ab>');
	return p;
}

test('index locorum: canonical book order, each passage with the places that cite it', () => {
	const loc = T3PUB.indexLocorum(project());
	assert.deepEqual(loc.map(e => e.cRef), ['Gen 1:2', 'Isa 1:18', 'Matt 5:3']);
	assert.deepEqual(loc[1].places, [{ stage: 'parallels', target: 'v2' }, { stage: 'parallels', target: 'v1' }]);
	assert.equal(loc[2].places[0].stage, 'commentary');
});

test('index verborum: each lemma with its forms, count and units', () => {
	const v = T3PUB.indexVerborum(project());
	assert.deepEqual(v.map(e => e.lemma), ['ἀρχή', 'λόγος']);
	assert.deepEqual(v[1], { lemma: 'λόγος', forms: ['λόγος', 'λόγου'], refs: ['1:1', '1:2'], count: 3 });
});

test('indexes.html is published and linked, and SETTINGS.indexes limits it', () => {
	const p = project();
	const page = T3PUB.indexesPage(p, {});
	assert.match(page, /Index of passages cited/);
	assert.match(page, /Index of words/);
	const only = T3PUB.indexesPage(p, { settings: { indexes: ['verborum'] } });
	assert.doesNotMatch(only, /passages cited/);
	assert.equal(T3PUB.indexesPage(p, { settings: { indexes: [] } }), null);
	assert.equal(T3PUB.indexesPage(T3ED.newProject({ witness: 'W' }), {}), null);
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body><div type="edition"><ab n="1:1">λόγος</ab></div></body></text></TEI>';
	const files = T3PUB.siteFiles(xml, { project: p });
	assert.ok(files.some(f => f.name === 'indexes.html'));
	assert.match(files.find(f => f.name === 'index.html').data, /href="indexes.html"/);
});

test('the indexes go into the TEI <back>, and Word and LaTeX print them', () => {
	const p = project();
	p.phases.assemble = ok('<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body><div type="edition"><ab n="1:1" xml:id="v1">λόγος</ab></div></body></text></TEI>');
	const xml = T3ED.publication(p).xml;
	assert.match(xml, /<back><div type="index" subtype="locorum"><head>Index of passages cited<\/head>/);
	assert.match(xml, /<div type="index" subtype="verborum">/);
	assert.match(T3PUB.latex(xml, { settings: {} }), /\\section\*\{Index of words\}[\s\S]*\\item λόγος \(λόγου\): 1:1, 1:2/);
	assert.match(T3PUB.word(xml, { settings: {} }), /<h2>Index of passages cited<\/h2>/);
	p.phases.publish = ok('');
	p.phases.publish.approved.SETTINGS = '{"indexes": []}';
	assert.doesNotMatch(T3ED.publication(p).xml, /type="index"/);
});

test('index verborum gives the edited form of a word that has two, never both run together', () => {
	const p = project();
	p.phases.annotate = ok('<ab n="1:1"><w lemma="κύριος"><choice><abbr>ΚϹ<am>¯</am></abbr><expan>κ<ex>ύριο</ex>ς</expan></choice></w> <w lemma="χήρα"><choice><orig>ΧΗΡΑ</orig><reg>χήρᾳ</reg></choice><note>so B</note></w>'
		+ ' <w lemma="λέγω"><choice><sic><choice><abbr>ΛΕΓ</abbr><expan>λεγι</expan></choice></sic><corr>λέγει</corr></choice></w> <w lemma="θεός"><app><lem>θεός</lem><rdg wit="#B">κύριος</rdg></app></w> <w lemma="καί">κα<del>τ</del>ὶ</w></ab>');
	assert.deepEqual(Object.fromEntries(T3PUB.indexVerborum(p).map(e => [e.lemma, e.forms])), { 'θεός': ['θεός'], 'καί': ['καὶ'], 'κύριος': ['κύριος'], 'λέγω': ['λέγει'], 'χήρα': ['χήρᾳ'] });
});

test('no form in the sample edition\'s index joins a word\'s two forms', () => {
	const p = JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8'));
	const v = T3PUB.indexVerborum(p.project || p);
	assert.ok(v.length > 50);
	assert.deepEqual(v.flatMap(e => e.forms).filter(f => /\p{Lu}{2}/u.test(f) || /¯/.test(f)), []);
	assert.deepEqual(v.find(e => e.lemma === 'ἀπέναντι').forms, ['ἀπέναντι']);
});
