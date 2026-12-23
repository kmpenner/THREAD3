/* A TEI edition whose apparatus stands inside the text: the text keeps the lemmas, the entries go to the Apparatus. All texts are made up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js')), T3PUB = require(path.resolve('js/thread3-publish.js'));
const WITS = '<listWit><witness xml:id="A">Codex A</witness><witness xml:id="B">Codex B</witness></listWit>';
const tei = body => '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc>' + WITS + '</sourceDesc></fileDesc></teiHeader><text xml:lang="la"><body>' + body + '</body></text></TEI>';
const plain = x => x.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const apps = m => m.apparatus.match(/<app\b[^>]*>/g);
const locs = m => apps(m).map(a => (/ loc="([^"]*)"/.exec(a) || [])[1] || '');
const ENTRY = '<app><lem wit="#A" xml:id="L1">exesa</lem><rdg wit="#B">VARB</rdg><rdg source="#Hein">CONJ</rdg><note>NOTE</note></app>';

test('the lemma stays in the text and the whole entry moves to the Apparatus, with its passage', () => {
	const m = T3ED.readTEI(tei('<ab n="1">imminet ' + ENTRY + ' concha</ab>'));
	assert.equal(plain(m.normalize), 'imminet exesa concha');
	assert.doesNotMatch(m.normalize, /<(app|lem|rdg)\b|L1/);
	assert.match(m.apparatus, /<app loc="1"><lem wit="#A" xml:id="L1">exesa<\/lem><rdg wit="#B">VARB<\/rdg><rdg source="#Hein">CONJ<\/rdg><note>NOTE<\/note><\/app>/);
	assert.match(m.apparatus, /<witness xml:id="B">Codex B/);
});
test('importing it publishes a text of lemmas only, with the readings in the apparatus', () => {
	const p = T3ED.newProject({ title: 'x' });
	T3ED.importTEI(p, tei('<ab n="1">imminet ' + ENTRY + ' concha</ab>'));
	assert.match(p.phases.apparatus.approved.NOTES, /1 entries stood inside the text/);
	const html = T3PUB.html(T3ED.publication(p).xml, {}), text = plain(html);
	assert.match(text, /imminet exesa concha/);
	assert.match(html, /<span class="lem">exesa<\/span>[\s\S]*VARB/);
	assert.equal(text.split('VARB').length, 2);
});
test('a TEI file published without importing shows the lemma too, and no side note from the entry', () => {
	const x = tei('<div type="edition"><ab n="1">imminet ' + ENTRY + ' concha <app><rdg wit="#A">prima</rdg><rdg wit="#B">altera</rdg></app></ab></div>');
	const row = /<div class="v[^>]*>[\s\S]*?concha[\s\S]*?<\/div>/.exec(T3PUB.html(x, {}))[0];
	assert.match(plain(row), /imminet exesa concha prima/);
	assert.doesNotMatch(row, /VARB|CONJ|NOTE|altera/);
});
test('prose sentences keep their place, and an entry inside a lemma becomes its own', () => {
	const m = T3ED.readTEI(tei('<p n="4"><seg n="1">arma</seg> <seg n="2"><app><lem wit="#A">uirum <app><lem wit="#A">cano</lem><rdg wit="#B">canam</rdg></app></lem><rdg wit="#B">uiros <app><lem>dico</lem><rdg>dicam</rdg></app></rdg></app> Troiae</seg></p>'));
	assert.equal(plain(m.normalize), 'arma uirum cano Troiae');
	assert.deepEqual(locs(m), ['4', '4', '4']);
	assert.ok(apps(m).every(a => / n="4\.2"/.test(a)));
	assert.match(m.apparatus, /<lem wit="#A">uirum cano<\/lem><rdg wit="#B">uiros dico<\/rdg>/); // no words lost from either
});
test('an entry with no lemma leaves nothing, unless the text has no lemmas at all', () => {
	const some = T3ED.readTEI(tei('<ab n="1">a <app><lem>b</lem><rdg>c</rdg></app> <app type="transposition"><rdg source="#S">moved</rdg></app> <app><lem/><rdg wit="#B">added</rdg></app> d</ab>'));
	assert.equal(plain(some.normalize), 'a b d');
	assert.equal(apps(some).length, 3);
	const p = T3ED.newProject({ title: 'x' });
	T3ED.importTEI(p, tei('<ab n="1">a <app><rdg wit="#A">b</rdg><rdg wit="#B">c</rdg></app> d</ab>'));
	assert.equal(plain(T3ED.approvedWork(p, 'normalize')), 'a b d');
	assert.match(p.phases.apparatus.approved.NOTES, /1 had no lemma, so the text has their first reading/);
});
test('lines numbered afresh in each poem get the poem in front, and so do their entries', () => {
	const poem = (n, w) => '<div type="textpart" n="' + n + '"><ab><lg n="1"><l n="1">' + w + ' <app><lem>x</lem><rdg><l n="1">y</l></rdg></app></l></lg><lg n="2"><l n="2">z</l></lg></ab></div>';
	const x = tei('<div type="edition">' + poem(1, 'primum') + poem(2, 'alterum') + '</div>'), m = T3ED.readTEI(x);
	assert.deepEqual([...m.normalize.matchAll(/<l n="([^"]+)"/g)].map(a => a[1]), ['1.1', '1.2', '2.1', '2.2']);
	assert.deepEqual(locs(m), ['1.1', '2.1']);
	const p = T3ED.newProject({ title: 'x' });
	T3ED.importTEI(p, x);
	assert.match(T3ED.publication(p).xml, /n="2\.1"/);
	assert.match(p.phases.normalize.approved.NOTES, /part's number now stands before them/);
	// numbers that do not repeat are left alone
	assert.match(T3ED.readTEI(tei('<div n="7"><l n="1">a ' + ENTRY + '</l><l n="2">b</l></div>')).normalize, /<l n="1">/);
});
test('an unnumbered block round numbered lines is shown line by line', () => {
	const html = T3PUB.html(tei('<div type="edition"><ab><l n="1">primus</l><l n="2">alter</l></ab></div>'), {});
	assert.match(html, /<span class="vn"[^>]*>2<\/span>/);
});
test('comments holding tags, whole-line entries and position-keyed entries', () => {
	const m = T3ED.readTEI(tei('<!-- <ab n="9"> old --><app><lem wit="#A"><l n="3">tota linea</l></lem><rdg wit="#B"/></app><l n="4">x<app from="1" to="1"><rdg wit="#A">x</rdg><rdg wit="#B">y</rdg></app></l>'));
	assert.equal(plain(m.normalize), 'tota lineax');
	assert.deepEqual(locs(m), ['3', '4']);
});
test('a comment inside a lemma is not taken for loose text in the entry', () => {
	assert.deepEqual(T3ED.textInElementOnly('<app><lem>a <!-- why --> b</lem><rdg>c</rdg></app>'), []);
	assert.equal(T3ED.textInElementOnly('<app>loose <!-- why --><lem>a</lem></app>')[0].text, 'loose');
});
