import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.window = {};
for (const f of scripts(['thread3-edition', 'thread3-publish', 'thread3-reading'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const project = JSON.parse(fs.readFileSync(new URL('../test/fixtures/marchalianus-p175-v1.json', import.meta.url)));
const xml = T3ED.edition(project);

test('reading text keeps the witness lines, verse numbers and lettered notes', () => {
	const L = T3READ.layout(xml, { DOMParser });
	assert.ok(L.pages.length >= 1);
	const p = L.pages[0];
	assert.equal(p.n, '175');
	assert.ok(p.lines.length > 10, 'lines: ' + p.lines.length);
	assert.match(p.lines[0].html.replace(/[\[\]]/g, ""), /καθαροὶ γένεσθε/);
	assert.ok(p.lines.some(l => /<sup class="vn">17<\/sup>/.test(l.html)));
	assert.ok(p.notes.length >= 1);
	assert.equal(p.notes[0].mark, 'a');
	assert.match(L.shelf, /Vat/);
});

test('reading text HTML and docx', () => {
	const h = T3READ.html(xml, { DOMParser });
	assert.match(h, /class="lno">1</);
	assert.match(h, /class="notes"/);
	const d = T3READ.docx(xml, { DOMParser });
	const s = Buffer.from(d).toString('latin1');
	assert.match(s, /word\/footnotes\.xml/);
	assert.match(s, /word\/header1\.xml/);

	const rtlXml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>Syriac</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="normalized" xml:lang="syc"><ab n="1:1">ܒܪܝܫܝܬ</ab></div></body></text></TEI>';
	const ds = Buffer.from(T3READ.docx(rtlXml, { DOMParser, look: { font: '"Estrangelo Edessa", serif' } })).toString('latin1');
	assert.match(ds, /w:ascii="Estrangelo Edessa"/);
	assert.match(ds, /w:val="syc" w:bidi="syc"/);
	assert.match(ds, /<w:bidi\/>/);
});

test('reading text starts lines before the first <lb/> and splits at <p>, resolving langUsage language', () => {
	const tei = '<TEI xmlns="http://www.tei-c.org/ns/1.0">'
		+ '<teiHeader><fileDesc><titleStmt><title>Louis XVI</title></titleStmt></fileDesc>'
		+ '<profileDesc><langUsage><language ident="fr">French</language><language ident="en">English</language></langUsage></profileDesc></teiHeader>'
		+ '<text><body>'
		+ '<div type="edition" subtype="diplomatic"><pb facs="#Front_page"/><p><s>a l\'Assemblee Nationale</s></p><p><s>J\'ai chargé le Ministre,<lb/>l\'office de l\'Empereur</s></p><p><s>Dans la reponse</s></p></div>'
		+ '<div type="edition" subtype="normalized"><p><s>À l\'Assemblée Nationale.</s></p><p><s>J\'ai chargé le Ministre l\'office de l\'Empereur.</s></p><p><s>Dans la réponse.</s></p></div>'
		+ '</body></text></TEI>';
	const L = T3READ.layout(tei, { DOMParser });
	assert.equal(L.lang, 'fr');
	assert.equal(L.pages.length, 1);
	assert.equal(L.pages[0].lines.length, 4, 'opening <p>, first line of 2nd <p>, <lb/> line, and 3rd <p>');
	const h = T3READ.html(tei, { DOMParser });
	assert.match(h, /<ol class="lines" lang="fr">/);
});

test('reading text follows the publication design\'s print font, size and page', () => {
	const design = { base: { global: { font: 'Brill, serif', size: '12pt', color: '#222222' } }, print: { global: { size: '10pt' }, page: { size: 'A5', marginInner: '2cm', marginOuter: '1cm' } } };
	const h = T3READ.html(xml, { DOMParser, design });
	assert.match(h, /body\{font-family:Brill, serif;font-size:10pt;color:#222222\}/);
	assert.match(h, /@page\{size:[\d.]+pt [\d.]+pt\}@page :left\{margin-left:1cm;margin-right:2cm\}/);
	assert.doesNotMatch(T3READ.html(xml, { DOMParser }), /Brill/);
	const d = Buffer.from(T3READ.docx(xml, { DOMParser, design })).toString('utf8');
	assert.match(d, /w:ascii="Brill".*?<w:color w:val="222222"\/><w:sz w:val="20"\/>/);
	assert.match(d, /<w:pgSz w:w="839\d" w:h="119\d\d"\/>/);
});
