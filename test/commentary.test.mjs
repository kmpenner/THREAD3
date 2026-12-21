/*
	Tests for Commentary-phase interoperability: W3C Web Annotation JSON-LD
	(Recogito, CATMA, digitalmappa), Zotero CSL JSON bibliographies, and the
	checks that guard a commentary draft.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } })
			.parseFromString(src, type);
	}
};

import { scripts } from './scripts.mjs';
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));

const WA = {
	'@context': 'http://www.w3.org/ns/anno.jsonld',
	type: 'AnnotationPage',
	items: [{
		id: 'https://example.org/anno/1', type: 'Annotation',
		creator: { type: 'Person', name: 'Ann Editor' },
		body: [{ type: 'TextualBody', value: 'Billets were paper money.', format: 'text/plain', purpose: 'commenting' },
			{ type: 'SpecificResource', source: 'https://example.org/material/R1', purpose: 'tagging' }],
		target: { source: 'https://example.org/text#p175', selector: {
			type: 'TextQuoteSelector', exact: 'billets', prefix: 'de ', suffix: ' papier' } }
	}, {
		id: 'https://example.org/anno/2', type: 'Annotation',
		body: { type: 'TextualBody', value: 'Second note.' },
		target: { source: 'https://example.org/text#p176', selector: [
			{ type: 'TextPositionSelector', start: 3, end: 9 },
			{ type: 'TextQuoteSelector', exact: 'decree' }] }
	}]
};

test('isWebAnnotations recognises anno.jsonld and rejects TEI and Alpheios JSON', () => {
	assert.equal(T3ED.isWebAnnotations(JSON.stringify(WA)), true);
	assert.equal(T3ED.isWebAnnotations(JSON.stringify(WA.items)), false); // bare array: no @context
	assert.equal(T3ED.isWebAnnotations('<TEI><text/></TEI>'), false);
	assert.equal(T3ED.isWebAnnotations('{"origin":{},"targets":{},"alignmentGroups":[]}'), false);
	assert.equal(T3ED.isWebAnnotations('not json'), false);
});

test('Web Annotation JSON-LD imports as a commentary div with lemma, target and provenance', () => {
	const parts = T3ED.readTEI(JSON.stringify(WA));
	assert.deepEqual(Object.keys(parts), ['commentary']);
	const div = parts.commentary;
	assert.match(div, /^<div type="commentary">/);
	assert.match(div, /<quote>billets<\/quote>/);
	assert.match(div, /target="#p175"/);
	assert.match(div, /resp="Ann Editor"/);
	assert.match(div, /source="https:\/\/example\.org\/text#p175"/);
	assert.match(div, /Billets were paper money\./);
	assert.match(div, /<quote>decree<\/quote>/, 'a TextQuoteSelector amid several selectors is found');
	assert.equal((div.match(/<note\b/g) || []).length, 2);
});

test('a plain array of annotations is read when a @context is present on each item', () => {
	const arr = WA.items.map(a => Object.assign({ '@context': 'http://www.w3.org/ns/anno.jsonld' }, a));
	const div = T3ED.readWebAnnotations(JSON.stringify(arr)).commentary;
	assert.equal((div.match(/<note\b/g) || []).length, 2);
});

test('commentaryAnnotations exports TEI notes as Web Annotation JSON-LD and round-trips', () => {
	const project = { item: { section: 'p. 175' }, phases: { commentary: { status: 'approved',
		approved: { WORK: '<div type="commentary">\n<note target="#p175" resp="#editor"><quote>billets</quote> Paper money.</note>\n</div>' } } } };
	const json = T3ED.commentaryAnnotations(project);
	assert.equal(json['@context'], 'http://www.w3.org/ns/anno.jsonld');
	assert.equal(json.type, 'AnnotationPage');
	assert.equal(json.items.length, 1);
	assert.equal(json.items[0].target.selector.type, 'TextQuoteSelector');
	assert.equal(json.items[0].target.selector.exact, 'billets');
	assert.equal(json.items[0].creator.name, 'editor');
	assert.match(json.items[0].body.value, /Paper money/);
	const back = T3ED.readWebAnnotations(JSON.stringify(json)).commentary;
	assert.match(back, /<quote>billets<\/quote>/);
	assert.match(back, /Paper money/);
});

test('Zotero CSL JSON becomes a TEI bibliography with resolvable xml:ids', () => {
	const csl = [{ id: 'doe2020', type: 'article-journal', title: 'Article',
		author: [{ family: 'Doe', given: 'Jane' }], 'container-title': 'Journal',
		issued: { 'date-parts': [[2020, 5]] }, volume: '12', page: '1-20', DOI: '10.1/x' }];
	assert.equal(T3ED.isCSL(JSON.stringify(csl)), true);
	assert.equal(T3ED.isCSL('<TEI><text/></TEI>'), false);
	const bibl = T3ED.cslToBibl(JSON.stringify(csl));
	assert.match(bibl, /<div type="bibliography"><listBibl>/);
	assert.match(bibl, /<bibl xml:id="doe2020">/);
	assert.match(bibl, /<persName>Doe, Jane<\/persName>/);
	assert.match(bibl, /<title level="j">Journal<\/title>/);
	assert.match(bibl, /<date when="2020-5">/);
	assert.match(bibl, /<biblScope unit="page">1-20<\/biblScope>/);
	assert.match(bibl, /<idno type="DOI">10.1\/x<\/idno>/);
});

test('commentary checks flag a missing target, a missing lemma and an unsourced note', () => {
	const project = { phases: {}, materials: [] };
	const bad = T3ED.check(project, 'commentary', { WORK: '<div type="commentary">'
		+ '<note>no quote and no target</note></div>' });
	const codes = bad.map(c => c.code);
	assert.ok(codes.includes('com_target'), codes.join(','));
	assert.ok(codes.includes('com_lemma'), codes.join(','));
	assert.ok(codes.includes('unsourced_com'), codes.join(','));

	const good = T3ED.check(project, 'commentary', { WORK: '<div type="commentary">'
		+ '<note target="#p175" source="https://example.org/R1"><quote>x</quote> from memory, unverified</note></div>' });
	const okCodes = good.map(c => c.code);
	assert.ok(okCodes.includes('commentary'), okCodes.join(','));
	assert.ok(!okCodes.includes('unsourced_com'), okCodes.join(','));
});

const HYP = { total: 3, rows: [
	{ id: 'h1', uri: 'https://example.org/text#s2', user: 'acct:editor@hypothes.is', user_info: { display_name: 'Ann Editor' },
		text: 'A formula reused from the 1790 decree.', tags: ['intertextual', 'decree'], references: [],
		target: [{ source: 'https://example.org/text#s2', selector: [
			{ type: 'TextPositionSelector', start: 4, end: 10 },
			{ type: 'TextQuoteSelector', exact: 'billets', prefix: 'des ', suffix: ' ' }] }] },
	{ id: 'h2', uri: 'https://example.org/text', user: 'acct:bo@hypothes.is', text: 'Agreed.', tags: [], references: ['h1'],
		target: [{ source: 'https://example.org/text' }] },
	{ id: 'h3', uri: 'https://example.org/text', user: 'acct:bo@hypothes.is', text: 'Page note.', tags: [],
		target: [{ source: 'https://example.org/text' }] }
] };

test('Hypothes.is API JSON becomes Commentary notes; replies and page notes are left out', () => {
	assert.equal(T3ED.isHypothesis(JSON.stringify(HYP)), true);
	assert.equal(T3ED.isHypothesis(JSON.stringify(HYP.rows)), true);
	assert.equal(T3ED.isHypothesis(JSON.stringify(WA)), false);
	assert.equal(T3ED.isHypothesis('not json'), false);
	const div = T3ED.readTEI(JSON.stringify(HYP)).commentary;
	assert.equal(div, '<div type="commentary">\n<note type="intertextual" target="#s2" resp="Ann Editor" source="https://example.org/text#s2"><quote>billets</quote> A formula reused from the 1790 decree.</note>\n</div>');
	assert.throws(() => T3ED.readHypothesis(JSON.stringify({ rows: [HYP.rows[2]] })), /No Hypothes.is annotations/);
});

test('imported notes are anchored by their quote when it occurs exactly once', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.phases.normalize = { status: 'approved', cycles: [], approved: { WORK: '<div type="edition" subtype="normalized" xml:lang="fr"><ab n="1"><w xml:id="w1">Des</w> <w xml:id="w2">Billets,</w> <w xml:id="w3">émis</w> <w xml:id="w4">des</w></ab></div>' } };
	const work = '<div type="commentary">\n<note resp="A"><quote>billets emis</quote> once</note>\n<note><quote>des</quote> twice</note>\n<note><quote>absent</quote> none</note>\n<note target="#w4"><quote>des</quote> kept</note>\n</div>';
	const r = T3ED.anchorQuotes(p, work);
	assert.equal(r.anchored, 1); assert.equal(r.unanchored, 2);
	assert.match(r.work, /<note target="#w2 #w3" resp="A"><quote>billets emis<\/quote> once/);
	assert.match(r.work, /<note><quote>des<\/quote> twice/);
	assert.match(r.work, /<note target="#w4"><quote>des<\/quote> kept/);
	const hyp = { rows: [Object.assign({}, HYP.rows[0], { uri: 'https://example.org/text', target: [{ source: 'https://example.org/text', selector: [{ type: 'TextQuoteSelector', exact: 'Billets' }] }] })] };
	T3ED.importTEI(p, JSON.stringify(hyp), { file: 'hyp.json', stages: ['commentary'] });
	assert.match(p.phases.commentary.approved.WORK, /<note target="#w2" type="intertextual" resp="Ann Editor"/);
	assert.match(p.phases.commentary.approved.NOTES, /1 note\(s\) anchored/);
});
