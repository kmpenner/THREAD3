/*
	FromThePage lessons C3, C5, C7: how far each model draft was from the
	approved text (CER/WER), what kind of version each approved step is, and
	whether a layout's line zones are in reading order.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { ROOT, scripts } from './scripts.mjs';

globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-tools', 'thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED, T3PUB } = globalThis;
const sample = () => T3ED.upgrade(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8')));

test('draftScore: character and word error rates, markup and notes left out', () => {
	const s = T3ED.draftScore('<ab>abc <hi>def</hi><note>x y z</note></ab>', '<ab>abd def</ab>');
	assert.equal(s.cer, 1 / 7);
	assert.equal(s.wer, 1 / 2);
	assert.equal(T3ED.draftScore('<ab/>', '<ab/>'), null);
});

test('the report scores each model draft of an approved text phase', () => {
	const p = sample(), c = p.phases.transcribe.cycles.at(-1);
	c.blocks = { ...c.blocks, WORK: c.curated.WORK.replace(/Ε/, 'Θ') };
	const r = T3ED.report(p), t = r.phases.find(x => x.stage === 'transcribe');
	assert.ok(t.scores[0].cer > 0 && t.scores[0].cer < 0.01);
	assert.equal(r.phases.find(x => x.stage === 'layout').scores.length, 0, 'Layout is description, not text');
	assert.match(T3PUB.report(r), /First draft CER \/ WER/);
	assert.match(T3PUB.reportCSV(r).split('\n')[0], /first_draft_cer,first_draft_wer/);
});

test('each approved step says what kind of version it is', () => {
	assert.equal(T3ED.cycleKind({ approved: 'x', autopilot: 'run1', model: 'm' }).kind, 'machine-approved');
	assert.equal(T3ED.cycleKind({ approved: 'x', model: 'm', blocks: { WORK: 'a' }, curated: { WORK: 'b' } }).kind, 'model-draft-edited');
	assert.equal(T3ED.cycleKind({ approved: 'x', model: 'm', blocks: { WORK: 'a' }, curated: { WORK: 'a' } }).kind, 'model-draft');
	assert.equal(T3ED.cycleKind({ self: true, approved: 'x' }).kind, 'editor');
	const p = sample();
	assert.match(T3ED.revisionDesc(p), /<change [^>]*type="machine-approved" status="unreviewed">/);
	const made = T3PUB.siteFiles(T3ED.publication(p).xml, { project: p }).find(f => f.name === 'made.html').data;
	assert.match(made, /approved by the machine \(Autopilot\)/);
	assert.match(made, /First draft CER \/ WER/);
});

const zone = (id, x, y) => `<zone xml:id="${id}" ulx="${x}" uly="${y}" lrx="${x + 400}" lry="${y + 40}"/>`;
const page = order => `<facsimile><surface>${[0, 1, 2, 3].map(i => zone('a' + i, 100, 100 + i * 50)).join('')}${[0, 1, 2, 3].map(i => zone('b' + i, 700, 100 + i * 50)).join('')}</surface></facsimile><text><body><pb n="1"/>${order.map(z => `<lb facs="#${z}"/>t`).join('')}</body></text>`;

test('readingOrder: columns in turn pass; read across, or right column first, warn', () => {
	const good = T3ED.readingOrder(page(['a0', 'a1', 'a2', 'a3', 'b0', 'b1', 'b2', 'b3']));
	assert.deepEqual([good[0].columns, good[0].jumps, good[0].interleaved, good[0].wrong], [2, 1, false, []]);
	const across = T3ED.readingOrder(page(['a0', 'b0', 'a1', 'b1', 'a2', 'b2', 'a3', 'b3']))[0];
	assert.equal(across.interleaved, true);
	assert.deepEqual(T3ED.readingOrder(page(['b0', 'b1', 'b2', 'b3', 'a0', 'a1', 'a2', 'a3']))[0].wrong, [5]);
	assert.deepEqual(T3ED.readingOrder(page(['b0', 'b1', 'b2', 'b3', 'a0', 'a1', 'a2', 'a3']), true)[0].wrong, []);
	const p = sample();
	const ck = T3ED.check(p, 'layout', { WORK: page(['a0', 'b0', 'a1', 'b1', 'a2', 'b2', 'a3', 'b3']) });
	assert.ok(ck.some(k => k.code === 'reading_order' && k.level === 'warn'));
	const prose = T3ED.check(p, 'layout', { WORK: '<div><p>Two columns of 30 lines.</p></div>' });
	assert.ok(prose.some(k => k.code === 'reading_order' && /does not say in what order/.test(k.msg)));
	assert.ok(!T3ED.check(p, 'layout', { WORK: '<div><p>Two columns; left column first, then right.</p></div>' }).some(k => k.code === 'reading_order'));
});

test('G2: a model-written authority id is unchecked until the authority confirms it or the editor chose it', () => {
	const p = sample(), w = '<ab><persName ref="http://www.wikidata.org/entity/Q1">A</persName> <placeName ref="https://sws.geonames.org/5/">B</placeName> <persName ref="#loc">C</persName></ab>';
	let k = T3ED.check(p, 'entities', { WORK: w }).find(x => x.code === 'ref_unchecked');
	assert.equal(k.level, 'info');
	assert.match(k.msg, /^2 of 2 authority links not yet checked/);
	p.tools = { wikidata: { Q1: 'universe' }, verifiedRefs: { 'https://sws.geonames.org/5/': 'chosen' } };
	k = T3ED.check(p, 'entities', { WORK: w }).find(x => x.code === 'ref_unchecked');
	assert.equal(k.level, 'ok');
});

test('O2: display models in the edition ODD drive the reading edition and the opm ODD', () => {
	const odd = '<schemaSpec ident="t" start="TEI"><elementSpec ident="am" mode="change"><model behaviour="omit"/></elementSpec><elementSpec ident="hi" mode="change"><model predicate="@rend=\'x\'" behaviour="inline"/><model behaviour="inline" cssClass="hl-x"/></elementSpec></schemaSpec>';
	const m = T3ED.oddModels(odd);
	assert.deepEqual([m.am.behaviour, m.hi.cssClass], ['omit', 'hl-x']);
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc></teiHeader><text><body><div type="edition"><ab xml:id="u1" n="1">a<am>X</am>b <hi>c</hi></ab></div></body></text></TEI>';
	const out = T3PUB.html(xml, { odd });
	assert.doesNotMatch(out, />X</);
	assert.match(out, /<span class="hl-x">c<\/span>/);
	assert.doesNotMatch(T3PUB.html(xml, {}), /hl-x/, 'the models of one edition do not leak into the next');
});

test('C10: the web edition has a Page images view, each page image beside its diplomatic text', () => {
	const p = sample(), pub = T3ED.publication(p);
	const o = { settings: pub.settings, odd: pub.odd, images: T3PUB.imagesOf(p), pageImages: T3PUB.pageImagesOf(p) };
	const web = T3PUB.html(pub.xml, o);
	assert.match(web, /<label for="vm-plate"[^>]*>Page images<\/label>/);
	assert.match(web, /<div class="col-plates"[^>]*><section class="plate[^"]*"[\s\S]*?<img src="[^"]+"[\s\S]*?class="plate-dipl"/);
	assert.doesNotMatch(T3PUB.html(pub.xml, { ...o, facingView: false }), /id="vm-plate"/);
	const print = T3PUB.html(pub.xml, { ...o, medium: 'print' });
	assert.doesNotMatch(print, /class="col-plates"/);
});
