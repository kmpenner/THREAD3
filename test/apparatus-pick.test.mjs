/* Readers choose the apparatus on the published page (js/publish/apparatus-pick.js). What the panel does is tested in the browser, test/usability/apparatus-pick.mjs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
globalThis.T3ED = require(path.resolve('js/thread3-edition.js'));
const T3PUB = require(path.resolve('js/thread3-publish.js'));
const tei = (wits, apps) => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><sourceDesc>${wits}</sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized"><ab n="1">a b</ab></div><div type="apparatus"><listApp>${apps}</listApp></div></body></text></TEI>`;
const W = '<listWit><witness xml:id="A">Ms A</witness><listWit><head>fam</head><witness xml:id="B"/><witness xml:id="C"/></listWit><witness xml:id="D"/></listWit>';
const data = h => { const m = /\}\)\((\{"sigla".*\})\);<\/script>/.exec(h); return m && JSON.parse(m[1]); };

test('the page carries witnesses, groups, readings and lacunae', () => {
	const c = data(T3PUB.html(tei(W, '<app loc="1"><lem wit="#A">a</lem><rdg wit="#B">x</rdg><rdgGrp type="orthographic"><rdg wit="#C">y</rdg></rdgGrp><witDetail type="lac" wit="#D"/></app>'), {}));
	assert.deepEqual(c.sigla, ['A', 'B', 'C']);
	assert.deepEqual(c.groups, [{ name: 'fam', of: ['B', 'C'] }]);
	assert.deepEqual(c.apps, [{ n: '1', r: [{ h: 'a', w: ['A'], lem: 1 }, { h: 'x', w: ['B'] }, { h: 'y', w: ['C'], t: 'orthographic' }], lac: ['D'] }]);
});

test('a negative apparatus also offers the witnesses it never cites', () => {
	assert.deepEqual(data(T3PUB.html(tei(W, '<app loc="1"><lem>a</lem><rdg wit="#B">x</rdg></app>'), {})).sigla, ['A', 'B', 'C', 'D']);
});

test('a conjecture is no witness’s reading, and does not make the apparatus negative', () => {
	const c = data(T3PUB.html(tei(W, '<app loc="1"><lem type="conjecture">z</lem><rdg wit="#A">a</rdg><rdg wit="#B">x</rdg></app>'), {}));
	assert.deepEqual(c.sigla, ['A', 'B']); assert.equal(c.apps[0].r[0].own, 1);
});

test('no panel in print, with one witness, or without an apparatus; nothing ends the script early', () => {
	const x = tei(W, '<app loc="&lt;/script>"><lem wit="#A">a</lem><rdg wit="#B">x</rdg></app>');
	assert.equal(data(T3PUB.html(x, { medium: 'print' })), null);
	assert.equal(data(T3PUB.html(tei(W, '<app loc="1"><lem wit="#A">a</lem></app>'), {})), null);
	assert.equal(data(T3PUB.html(tei(W, ''), {})), null);
	assert.equal(data(T3PUB.html(x, {})).apps[0].n, '</script>');
});

test('readings inside a group are printed, with the type of the group', () => {
	assert.match(T3PUB.html(tei(W, '<app loc="1"><lem wit="#A">a</lem><rdgGrp type="orthographic"><rdg wit="#C">y</rdg></rdgGrp></app>'), {}), /y <span class="wit">C<\/span> <span class="type">\(orthographic\)/);
});
