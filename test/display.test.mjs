/*
	What the reading edition does with each element (opm's coverage lesson):
	T3PUB.INLINE names a display for every case of inline() in
	publish/core.js, and displayGaps lists the elements of a text that get
	none: those that vanish, and those shown only as plain text.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { ROOT, scripts } from './scripts.mjs';

for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3PUB, T3ED } = globalThis;

test('INLINE describes exactly the cases of inline()', () => {
	const src = fs.readFileSync(path.join(ROOT, 'js/publish/core.js'), 'utf8');
	const body = src.slice(src.indexOf('function inline(n, side, dipl)'), src.indexOf('\n\t}\n', src.indexOf('function inline(n, side, dipl)')));
	const cases = [...body.matchAll(/case '([\w]+)'/g)].map(m => m[1]).sort();
	assert.deepEqual(Object.keys(T3PUB.INLINE).sort(), cases);
});

test('displayGaps: an empty sign with no rule vanishes; a parent with no rule shows as plain text', () => {
	const x = `<TEI><teiHeader><fileDesc><title>skipped <foo/></title></fileDesc></teiHeader>\n<text><body><ab>\n<bar/><baz>t</baz> <abbr>K</abbr><pc>.</pc>\n<listPerson><person><note>n</note></person></listPerson></ab></body></text></TEI>`;
	const g = T3PUB.displayGaps(x);
	assert.deepEqual(Object.keys(g).sort(), ['abbr', 'bar', 'baz']);
	assert.deepEqual(g.bar, { count: 1, line: 3, empty: 1 });
	const t = T3PUB.displayGapsText(x);
	assert.deepEqual(t.lost, ['<bar> ×1 (first at line 3)']);
	assert.deepEqual(t.plain, ['<baz> ×1 (first at line 3)'], 'abbr is picked by <choice>, pc is plain on purpose');
});

test('the sample edition: signs and additions shown, the name lists kept out of the text', async () => {
	const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8'));
	const pub = T3ED.publication(p);
	assert.deepEqual(T3PUB.displayGapsText(pub.xml), { lost: [], plain: [] });
	const { DOMParser } = await import('@xmldom/xmldom');
	const html = T3PUB.html(pub.xml, { DOMParser, settings: pub.settings, images: T3PUB.imagesOf(p), pageImages: T3PUB.pageImagesOf(p), index: T3ED.nameIndex(p) });
	assert.match(html, /<span class="g">\[asteriskos\]<\/span>/);
	assert.match(html, /<span class="add" title="added above by m2">⸌Θ⸍<\/span>/);
	assert.doesNotMatch(html, /The Lord, the God of Israel/);
});

/*
	Two series of notes in print (opm's footnote_order lesson): a unit's
	apparatus entries, lettered through the edition, then its commentary
	notes, numbered. A text with no translation keeps its notes too.
*/
test('print: apparatus lettered before numbered commentary, under each unit', async () => {
	const { DOMParser } = await import('@xmldom/xmldom');
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="normalized"><ab n="1" xml:id="s1"><w xml:id="s1w1">Le</w> <w xml:id="s1w2">roi</w> dit</ab><ab n="2" xml:id="s2">et va</ab></div>'
		+ '<div type="apparatus"><listApp><app loc="1"><lem wit="#A">roi</lem><rdg wit="#B">roy</rdg></app><app loc="1"><lem wit="#A">dit</lem><rdg wit="#B">dist</rdg></app>'
		+ '<app loc="2"><lem wit="#A">va</lem><rdg wit="#B">vait</rdg></app><app loc="9"><lem wit="#A">x</lem><rdg wit="#B">y</rdg></app></listApp></div>'
		+ '<div type="commentary"><note target="#s1w2">Modern spelling of roy.</note></div></body></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser, medium: 'print' });
	const refs = [...h.matchAll(/<sup class="fnref">([^<]*)<\/sup>/g)].map(m => m[1]);
	assert.deepEqual(refs, ['a,b,1', 'c']);
	const notes = [...h.matchAll(/<p class="(fn(?: app)?)"><sup>([^<]*)<\/sup>/g)].map(m => m[1] + ':' + m[2]);
	assert.deepEqual(notes, ['fn app:a', 'fn app:b', 'fn:1', 'fn app:c']);
	assert.match(h, /<p class="fn"><sup>1<\/sup> <b>roi<\/b>\] Modern spelling of roy\.<\/p>/);
	// only the entry no unit took stays in the Apparatus section
	const app = (/<div class="app">([\s\S]*?)<\/div>/.exec(h) || [])[1];
	assert.match(app, /<span class="vn">9<\/span>/);
	assert.doesNotMatch(app, /<span class="vn">1<\/span>/);
	// on screen nothing moves
	const web = T3PUB.html(xml, { DOMParser, medium: 'web' });
	assert.doesNotMatch(web, /class="fn/);
	assert.equal((/<div class="app">([\s\S]*?)<\/div>/.exec(web) || [''])[0].split('<p>').length - 1, 3);
});

test('Word: a unit\'s apparatus entries in a lettered row under it', async () => {
	const { DOMParser } = await import('@xmldom/xmldom');
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="normalized"><ab n="1">Le roi dit</ab><ab n="2">et va</ab></div>'
		+ '<div type="translation" xml:lang="en"><ab n="1">The king says</ab><ab n="2">and goes</ab></div>'
		+ '<div type="apparatus"><listApp><app loc="2"><lem wit="#A">va</lem><rdg wit="#B">vait</rdg></app><app loc="9"><lem wit="#A">x</lem><rdg wit="#B">y</rdg></app></listApp></div></body></text></TEI>';
	const w = T3PUB.word(xml, { DOMParser });
	assert.match(w, /et va<sup><i>a<\/i><\/sup>/);
	assert.match(w, /<td colspan="2" class="app-row"[^>]*><i>a<\/i> <span class="lem">va<\/span>/);
	const app = (/<div class="app">([\s\S]*?)<\/div>/.exec(w) || [])[1];
	assert.match(app, /<b>9<\/b>/);
	assert.doesNotMatch(app, /<b>2<\/b>/);
});
