/* Several reference systems for one text: found, cited and linked under each, in the TEI, the web page, the search, the data files and DTS. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js')), T3PUB = require(path.resolve('js/thread3-publish.js'));
globalThis.T3PUB = T3PUB;
const T3TOOLS = require(path.resolve('js/thread3-tools.js'));
const sample = () => T3ED.upgrade(JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8')));
const OPTS = { settings: { title: 'Isaiah', ctsUrn: 'urn:cts:thread3:isaiah.grc' } };
const tei = body => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>${body}</body></text></TEI>`;
const schemes = xml => T3PUB.readSchemes(T3PUB.html(xml, OPTS));
const refs = s => s.units.map(u => u[0] + '>' + u[2].join('+'));
const whiston = { id: 'whiston', name: 'Whiston "W" <1737>', levels: ['chapter', 'section'], table: 'unit = x\nIsa 1:16b = 1.1\nIsa.1.17\t1.2\nIsa.1.18, 2.1\nIsa.1.19 2.1\nIsa.1.20 = 3\nIsa.9.9 = 4.1\n' };

test('the sample has chapter and verse, and the page and line of the witness', () => {
	const [own, lines, ...more] = schemes(T3ED.publication(sample()).xml);
	assert.deepEqual([own.id, own.name, own.levels], ['text', 'Chapter and verse', ['book', 'chapter', 'verse']]);
	assert.deepEqual([lines.id, lines.name, lines.levels, lines.units.length, more.length], ['lines', 'Page and line', ['page', 'line'], 29, 0]);
	assert.deepEqual(lines.units[0], ['175.1', 'p. 175, line 1', ['vIsa.1.16b']]);
	assert.deepEqual(lines.units[4], ['175.5', 'p. 175, line 5', ['vIsa.1.17']]);
	assert.deepEqual(lines.units[21][2], ['vIsa.1.22', 'vIsa.1.23'], 'a line two verses share');
	assert.deepEqual(lines.units[28][2], ['vIsa.1.24'], 'the transcription’s 24b is in the text’s 24');
});

test('folios, columns and unnumbered lines are read, and notes are not', () => {
	const s = schemes(tei('<div type="edition" subtype="diplomatic"><pb n="f. 12r"/><cb n="a"/><ab n="1"><lb/>one<note><lb n="9"/>gloss</note><lb/>two</ab><cb n="b"/><ab n="2"><lb/>three</ab><pb n="12v"/><cb n="a"/><ab><lb/>four<milestone unit="verse" n="3"/>five</ab><ab><lb/>six</ab></div>'
		+ '<div type="edition" subtype="normalized"><ab n="1">one two</ab><ab n="2">three four</ab><ab n="3">five six</ab></div>'))[1];
	assert.deepEqual([s.name, s.levels], ['Folio, column and line', ['folio', 'column', 'line']]);
	assert.deepEqual(refs(s), ['12r.a.1>v1', '12r.a.2>v1', '12r.b.1>v2', '12v.a.1>v3', '12v.a.2>v3']);
	assert.equal(s.units[2][1], 'fol. 12r, col. b, line 1');
	const pages = schemes(tei('<div type="edition"><pb n="4"/><ab n="1">a</ab><pb n="5"/><ab n="2">b</ab></div>'))[1];
	assert.deepEqual([pages.id, pages.name, refs(pages)], ['pages', 'Page', ['4>v1', '5>v2']]);
	assert.equal(schemes(tei('<div type="edition"><ab n="1">a</ab></div>')).length, 1);
	assert.equal(schemes(tei('<div type="edition"><p>a</p></div>')).length, 0, 'nothing numbered, nothing to cite');
});

test('a typed reference is understood in its usual forms', () => {
	const [own, lines] = schemes(T3ED.publication(sample()).xml);
	const at = (s, q) => T3PUB.refFind(s.units, q).map(i => s.units[i][0]);
	for (const q of ['Isa.1.17', 'Isa 1:17', 'isa 1.17', '1:17', 'v. 17']) assert.deepEqual(at(own, q), ['Isa.1.17'], q);
	assert.deepEqual(at(own, 'Isa 1:16'), ['Isa.1.16b']);
	assert.deepEqual(at(own, 'Isa 1:17-19'), ['Isa.1.17', 'Isa.1.18', 'Isa.1.19']);
	for (const q of ['175.5', 'p. 175, line 5', 'p.175 l. 5', '175:5', 'line 5']) assert.deepEqual(at(lines, q), ['175.5'], q);
	assert.deepEqual(at(lines, '175.5–7'), ['175.5', '175.6', '175.7']);
	assert.deepEqual(at(lines, 'p. 175, lines 28-29'), ['175.28', '175.29']);
	assert.equal(at(lines, '175').length, 29);
	for (const q of ['', '176.1', '175.30', 'x', '7-5']) assert.deepEqual(at(lines, q), [], q);
	assert.deepEqual(T3PUB.refFind([['12-14'], ['15']], '13'), [0]);
	assert.deepEqual([T3PUB.refSpan(['175.1', '175.4']), T3PUB.refSpan(['175.29', '176.2']), T3PUB.refSpan(['5']), T3PUB.refSpan([])], ['175.1–4', '175.29–176.2', '5', '']);
});

test('an editor’s system is written as milestones, declared, valid, and read back', async () => {
	const p = sample(); p.refSchemes = [whiston];
	const c = T3ED.refCheck(whiston, T3ED.refUnits(T3ED.edition(sample())));
	assert.deepEqual([c.matched, c.unknown, c.uneven], [4, ['unit', 'Isa.9.9'], ['Isa.1.20 = 3']]);
	assert.ok(c.missing.includes('Isa.1.20'));
	const x = T3ED.edition(p);
	assert.match(x, /<ab n="Isa\.1\.17"[^>]*><milestone unit="section" ed="whiston" n="2"\/>/);
	assert.match(x, /<ab n="Isa\.1\.18"[^>]*><milestone unit="chapter" ed="whiston" n="2"\/><milestone unit="section" ed="whiston" n="1"\/>/);
	assert.doesNotMatch(/<ab n="Isa\.1\.19"[^>]*>.{40}/s.exec(x)[0], /milestone/, 'the same reference goes on');
	assert.match(x, /<refsDecl xml:id="refs-whiston" n="Whiston &quot;W&quot; &lt;1737&gt;"><citeStructure unit="section"/);
	assert.match(x, /<ab n="Isa\.1\.20"[^>]*><milestone unit="absent" ed="whiston"\/>/);
	const s = schemes(x)[2];
	assert.deepEqual([s.id, s.name, s.levels], ['whiston', whiston.name, ['chapter', 'section']]);
	assert.deepEqual(refs(s).slice(0, 2), ['1.1>vIsa.1.16b', '1.2>vIsa.1.17']);
	assert.deepEqual(s.units[2], ['2.1', 'chapter 2, section 1', ['vIsa.1.18', 'vIsa.1.19']], 'a passage the table leaves out gets no reference');
	const { validateXML } = await import('xmllint-wasm');
	const rng = fs.readFileSync('data/schema/tei_all.rng', 'utf8');
	const own = T3TOOLS.schemaFor(rng, p, 'assemble');
	assert.ok(own.edition);
	for (const schema of [rng, own.rng]) {
		const r = await validateXML({ xml: [{ fileName: 'e.xml', contents: x }], schema: [{ fileName: 's.rng', contents: schema }], extension: 'relaxng', initialMemoryPages: 1024, maxMemoryPages: 8192 });
		assert.ok(r.valid, JSON.stringify(r.errors.slice(0, 3)));
	}
	// an edition that carries the milestones already is not marked twice
	assert.equal(T3ED.addReferences(x, p), x);
	assert.deepEqual([T3ED.refSchemeId('Whiston', ['whiston']), T3ED.refSchemeId('Lines'), T3ED.refSchemeId('1737')], ['whiston-2', 'lines-2', 'system-1737']);
});

test('the page, search, data files and DTS give both references of a passage', () => {
	const p = sample(); p.refSchemes = [whiston];
	const pub = T3ED.publication(p), files = T3PUB.siteFiles(pub.xml, { ...OPTS, project: p }), by = n => files.find(f => f.name === n);
	assert.equal(by('references.tsv').data.split('\n').slice(0, 3).join('|'), 'id\ttext\tlines\twhiston|vIsa.1.16b\tIsa.1.16b\t175.1–4\t1.1|vIsa.1.17\tIsa.1.17\t175.5–8\t1.2'.replace('175.5–8', T3PUB.refSpan(schemes(pub.xml)[1].units.filter(u => u[2].includes('vIsa.1.17')).map(u => u[0]))));
	const units = JSON.parse(by('api/units.json').data);
	assert.equal(units.find(u => u.n === 'Isa.1.16b').references.lines, '175.1–4');
	assert.deepEqual(JSON.parse(by('api/references.json').data).map(s => s.id), ['text', 'lines', 'whiston']);
	assert.match(by('search.html').data, /Page and line 175\.1–4/);
	assert.match(files.at(-1).data, /references\.tsv/);
	const nav = f => JSON.parse(by('dts/' + f).data), own = nav('navigation.json'), lines = nav('navigation.lines.json');
	assert.deepEqual(own.resource.citationTrees.map(t => t.identifier), [undefined, 'lines', 'whiston'], 'the first tree has no identifier');
	assert.deepEqual(own.member.slice(0, 3).map(m => [m.identifier, m.level, m.parent, m.citeType]), [['Isa', 1, null, 'book'], ['Isa.1', 2, 'Isa', 'chapter'], ['Isa.1.16b', 3, 'Isa.1', 'verse']]);
	assert.deepEqual(lines.member.slice(0, 2).map(m => [m.identifier, m.parent]), [['175', null], ['175.1', '175']]);
	assert.deepEqual(lines.resource.citationTrees[1].citeStructure, [{ '@type': 'CiteStructure', citeType: 'page', citeStructure: [{ '@type': 'CiteStructure', citeType: 'line' }] }]);
	for (const n of [own, lines]) assert.equal(new Set(n.member.map(m => m.identifier)).size, n.member.length, 'identifiers are unique in a tree');
	assert.doesNotMatch(T3PUB.html(pub.xml, { ...OPTS, medium: 'print' }), /t3refs/);
});
