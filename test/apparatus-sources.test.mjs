/* Scholars' names and notes in the published apparatus (js/publish/apparatus-entry.js). All texts and names are made up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
globalThis.T3ED = require(path.resolve('js/thread3-edition.js'));
const T3PUB = require(path.resolve('js/thread3-publish.js'));
const WHO = '<listBibl><bibl xml:id="Kl"><abbr type="siglum">Klotzius</abbr> <editor>A. Klotzius</editor><title>Opera</title>. <ptr target="https://k.test/"/></bibl><bibl xml:id="Mu"><author>Mullerus, Lucas</author>, <title>Notae</title>, <date>1889</date></bibl></listBibl>'
	+ '<listPerson><person xml:id="Pe"><persName>P. Petrus</persName></person></listPerson>';
const tei = (apps, back = '') => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><sourceDesc><listWit><witness xml:id="A"/><witness xml:id="B"/></listWit>${WHO}</sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized"><ab n="1">a b</ab></div><div type="apparatus"><listApp>${apps}</listApp></div></body>${back}</text></TEI>`;
const plain = h => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const entry = (apps, o) => plain(/<div class="app">([\s\S]*?)<\/div>/.exec(T3PUB.html(tei(apps), o || {}))[1]);
const srcs = h => (/<details class="srcs"[\s\S]*?<\/details>/.exec(h) || [''])[0];
const FULL = '<app loc="1"><lem wit="#A" xml:id="l1">urbs</lem><rdg wit="#B" xml:id="r1">urbis</rdg><rdg source="#Kl #Mu" xml:id="r2">urbem</rdg><note target="#r1">non male</note><note target="#l1">(cf. 6.3)</note><note>, quod probat <ref target="#Pe">Petrus</ref></note></app>';

test('a reading is followed by its witnesses, its scholars and the notes on it', () => {
	assert.equal(entry(FULL), '1urbs A (cf. 6.3)] urbis B (non male) urbem Klotzius, Mullerus 1889, quod probat Petrus');
});
test('names: the siglum, else author and date, else the person, else the pointer; and @resp only for want of witness and source', () => {
	assert.equal(entry('<app loc="1"><lem source="#Pe">x</lem><rdg wit="#A" resp="#Kl">y</rdg><rdg resp="#Kl">z</rdg><rdg source="#nobody">w</rdg></app>'), '1x P. Petrus] y A z Klotzius w nobody');
	assert.match(T3PUB.html(tei('<app loc="1"><lem wit="#A">x</lem><rdg source="https://e.test/&quot;x">y</rdg></app>'), {}), /<a href="https:\/\/e\.test\/&quot;x">/);
});
test('a note that is only a pointer is not printed; one on the whole entry is; a deletion is not taken for the word', () => {
	assert.equal(entry('<app loc="1"><note>initio</note><lem wit="#A">x</lem><note><ptr target="#n9"/></note><rdg source="#Kl"><surplus>x</surplus></rdg></app>'), '1x A] {x} Klotzius (initio)');
	assert.equal(entry('<app loc="1"><lem wit="#A">x</lem><rdgGrp type="orthographic"><rdg wit="#B">ks</rdg><note>semper</note></rdgGrp><witDetail wit="#B">in ras.</witDetail></app>'), '1x A] ks B (orthographic) (semper) (B: in ras.)');
});
test('those cited are listed in full, once each, unless the bibliography has them', () => {
	const h = srcs(T3PUB.html(tei(FULL + FULL.replace(/xml:id="[^"]*"/g, '')), {}));
	assert.deepEqual(h.split('</p>').slice(0, -1).map(plain), ['Scholars and editions cited in the apparatusKlotzius A. Klotzius Opera. https://k.test/', 'Mullerus 1889 Mullerus, Lucas, Notae, 1889']);
	assert.match(srcs(T3PUB.html(tei(FULL), { medium: 'print' })), /^<details class="srcs" open>/);
	assert.equal(srcs(T3PUB.html(tei('<app loc="1"><lem wit="#A">x</lem><rdg wit="#B">y</rdg></app>'), {})), '');
	const back = '<back><div type="bibliography"><listBibl><bibl xml:id="Kl2"><author>Klotzius</author></bibl></listBibl></div></back>';
	assert.equal(srcs(T3PUB.html(tei('<app loc="1"><lem wit="#A">x</lem><rdg source="#Kl2">y</rdg></app>', back), {})), '');
});
test('Word, LaTeX, the variation units and the JSON say the same', () => {
	const x = tei(FULL);
	assert.match(plain(T3PUB.word(x, {})), /urbem Klotzius, Mullerus 1889, quod probat Petrus/);
	const tex = T3PUB.latex(x, {});
	assert.match(tex, /urbem Klotzius, Mullerus 1889, quod probat Petrus/);
	assert.match(tex, /Scholars and editions cited[\s\S]*Klotzius/);
	assert.match(plain(T3PUB.unitsPage(x, {})), /urbs A \(cf\. 6\.3\)urbis B \(non male\); urbem Klotzius, Mullerus 1889, quod probat Petrus/);
	const seg = JSON.parse(T3PUB.slotStore(x, {})).segments[0];
	assert.deepEqual(seg.variants[1], { text: 'urbem', wit: [], type: '', source: ['Klotzius', 'Mullerus 1889'], notes: [', quod probat Petrus'] });
	assert.deepEqual(seg.variants[0], { text: 'urbis', wit: ['B'], type: '', notes: ['non male'] });
});
