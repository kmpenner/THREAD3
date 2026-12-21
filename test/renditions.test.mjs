/*
	Presentation per medium: the ODD's CSS renditions are the defaults,
	per-medium overrides sit on top, and each export compiles its own medium.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const ODD = '<schemaSpec ident="t" start="TEI"><moduleRef key="tei"/><moduleRef key="core" include="p lb pb gap hi note"/><moduleRef key="textstructure" include="TEI text body div"/></schemaSpec>'
	+ '<tagsDecl><rendition scheme="css" xml:id="r-gap" selector="gap">color: #555</rendition>'
	+ '<rendition scheme="css" selector="pb" n="print">display: none</rendition>'
	+ '<rendition scheme="css" selector="hi[rend=\'sup\']">vertical-align: super</rendition></tagsDecl>';

test('renditions are read from the ODD with selector, css and medium', () => {
	const r = T3ED.renditions(ODD);
	assert.deepEqual(r.map(x => [x.selector, x.medium]), [['gap', 'all'], ['pb', 'print'], ["hi[rend='sup']", 'all']]);
});

test('overrides for one medium replace the schema default only there', () => {
	const o = { odd: ODD, style: { print: 'gap { color: #000 }  bogus selector! { x: y }' } };
	const web = T3PUB.styleRules(o, 'web'), print = T3PUB.styleRules(o, 'print');
	assert.equal(web.rules.find(r => r.selector === 'gap').css, 'color: #555');
	assert.ok(!web.rules.some(r => r.selector === 'pb'), 'a print-only rendition stays out of the web');
	assert.deepEqual(print.rules.find(r => r.selector === 'gap'), { selector: 'gap', css: 'color: #000', from: 'override' });
	assert.deepEqual(print.invalid, ['bogus selector!']);
});

test('each target compiles its own selectors; attribute conditions only where elements survive', () => {
	assert.equal(T3PUB.styleSheet({ odd: ODD }, 'web', 'class'), '.gap { color: #555 }');
	assert.equal(T3PUB.styleSheet({ odd: ODD }, 'web', 'tei'), "tei-gap { color: #555 }\ntei-hi[rend='sup'] { vertical-align: super }");
});

test('the ODD file wraps renditions in a TEI document; a bare schemaSpec is left alone', () => {
	const d = T3PUB.oddDocument(ODD);
	assert.match(d, /^<\?xml[^>]*>\n<TEI xmlns="http:\/\/www.tei-c.org\/ns\/1.0"><teiHeader>[\s\S]*<encodingDesc><tagsDecl><rendition/);
	assert.match(d, /<body><schemaSpec ident="t"[\s\S]*<\/schemaSpec><\/body>/);
	const bare = '<schemaSpec ident="t"><moduleRef key="tei"/></schemaSpec>';
	assert.equal(T3PUB.oddDocument(bare), bare);
});

test('the ODD check flags renditions for elements the schema does not allow', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const ok = T3ED.check(p, 'odd', { WORK: ODD });
	assert.ok(ok.some(c => c.code === 'renditions' && c.level === 'ok'));
	const bad = T3ED.check(p, 'odd', { WORK: ODD.replace('selector="pb"', 'selector="supplied"') });
	assert.match(bad.find(c => c.code === 'renditions').msg, /supplied/);
});
