/*
	Tests for js/edition/preview.js: the document and header the Curate
	preview renders.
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
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const sample = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));
const unapprove = (P, s) => { delete P.phases[s].approved; P.phases[s].status = 'open'; return P; };
const wellFormed = x => new DOMParser().parseFromString(x, 'application/xml');

test('previewDoc returns the assembled edition once Assemble is approved', () => {
	const x = T3ED.previewDoc(sample(), 'transcribe');
	assert.match(x, /<TEI\b/);
	wellFormed(x);
});

test('before Assemble, previewDoc layers the approved phases under a minimal header', () => {
	const P = unapprove(sample(), 'assemble');
	const x = T3ED.previewDoc(P, 'normalize');
	assert.match(x, /Preview of an edition in progress/);
	assert.match(x, /subtype="diplomatic"/);
	assert.match(x, /subtype="normalized"/);
	assert.ok(x.indexOf('subtype="diplomatic"') < x.indexOf('subtype="normalized"'), 'layers in reading order');
	wellFormed(x);
});

test('the draft being curated replaces that phase\'s approved work', () => {
	const P = unapprove(sample(), 'assemble');
	const draft = '<div type="edition" subtype="diplomatic"><ab><lb n="1"/>ΠΡΟΒΑΤΕΣΤ</ab></div>';
	const x = T3ED.previewDoc(P, 'reread', draft);
	assert.match(x, /ΠΡΟΒΑΤΕΣΤ/);
	assert.doesNotMatch(T3ED.previewDoc(P, 'reread'), /ΠΡΟΒΑΤΕΣΤ/, 'without the draft, the approved work shows');
});

test('a draft from an earlier phase shows even after Reread and Assemble are approved', () => {
	const P = sample();
	const draft = '<div type="edition" subtype="diplomatic"><ab><lb n="1"/>ΠΡΟΒΑΤΕΣΤ</ab></div>';
	const x = T3ED.previewDoc(P, 'transcribe', draft);
	assert.match(x, /ΠΡΟΒΑΤΕΣΤ/);
	assert.match(x, /<teiHeader/, 'keeps the assembled header');
	wellFormed(x);
});

test('with no text layer there is nothing to preview', () => {
	const P = sample();
	['assemble', 'transcribe', 'reread', 'normalize', 'translate', 'annotate', 'entities'].forEach(s => P.phases[s] && unapprove(P, s));
	assert.equal(T3ED.previewDoc(P, 'catalogue'), null);
	const v = T3ED.previewViews(P, 'catalogue');
	assert.equal(v.diplomatic.ok, false);
	assert.equal(v.diplomatic.from, 'Transcribe');
});

test('previewHeader takes the title from the identification and the source from Catalogue', () => {
	const P = sample();
	const h = T3ED.previewHeader(P);
	assert.match(h, /<title>[^<]*Vat\. gr\. 2125<\/title>/);
	assert.match(h, /<msDesc xml:id="Vat_gr_2125">/);
	assert.match(h, /<listWit>/);
	wellFormed('<TEI xmlns="http://www.tei-c.org/ns/1.0">' + h + '</TEI>');
	// before Catalogue is approved: a minimal msIdentifier from the identification, nothing invented
	const h2 = T3ED.previewHeader(unapprove(unapprove(sample(), 'catalogue'), 'apparatus'));
	assert.match(h2, /<msDesc><msIdentifier>.*<idno>Vat\. gr\. 2125<\/idno><\/msIdentifier><\/msDesc>/);
	assert.doesNotMatch(h2, /<listWit>/);
});

test('an empty project gets a valid header with no placeholders', () => {
	const h = T3ED.previewHeader({ phases: {} });
	assert.match(h, /<title>Edition in progress<\/title>/);
	assert.match(h, /<sourceDesc><p\/><\/sourceDesc>/);
	assert.doesNotMatch(h, /langUsage/);
});

test('prettyXML indents structure without touching the text', () => {
	const src = '<div type="edition"><ab><lb n="1"/>ΑΒ <hi>Γ</hi>Δ<lb n="2" break="no"/>ΕΖ</ab><ab>Η</ab></div>';
	const x = T3ED.prettyXML(src);
	assert.equal(x, '<div type="edition">\n  <ab><lb n="1"/>ΑΒ <hi>Γ</hi>Δ<lb n="2" break="no"/>ΕΖ</ab>\n  <ab>Η</ab>\n</div>');
	assert.equal(T3ED.prettyXML(x), x, 'idempotent');
	const strip = t => t.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
	assert.equal(strip(x), strip(src));
	assert.equal(T3ED.prettyXML('plain notes'), 'plain notes');
});
