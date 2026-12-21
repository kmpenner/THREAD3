/*
	The word popup on the reading page: readable morphology, an occurrence
	count with a search link, and lemma highlighting (lessons from gntreader.com).
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;

test('readMsd decodes Robinson, AGLDT and UD tags into plain English', () => {
	const t = c => (T3PUB.readMsd(c) || {}).text;
	assert.equal(t('V-AAI-3S'), 'verb, aorist active indicative, 3rd person singular');
	assert.equal(t('N-NSM'), 'noun, nominative singular masculine');
	assert.equal(t('V-PAP-NSM'), 'verb, present active participle, nominative singular masculine');
	assert.equal(t('CONJ'), 'conjunction');
	assert.match(t('v3saia---'), /verb/);
	assert.match(t('v3saia---'), /aorist/);
	assert.match(t('Case=Nom|Number=Sing|Gender=Masc'), /nominative/);
	assert.equal(T3PUB.readMsd(''), null);
});

test('the reading page script carries readMsd, the occurrence count and the highlight toggle, and parses', () => {
	const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
	const page = T3PUB.html(T3ED.publication(P).xml, { DOMParser });
	const js = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
	assert.match(js, /function readMsd/);
	assert.match(js, /Occurrences/);
	assert.match(js, /Highlight all/);
	assert.doesNotThrow(() => new Function(js));
	assert.match(page, /\.lhl\s*\{/);
});

test('translit turns Latin-letter Greek (SBL and beta code) into Greek, and leaves other input alone', () => {
	const f = t => T3PUB.searchFold(T3PUB.translit(t));
	assert.equal(f('logos'), 'λογοσ');
	assert.equal(f('theos'), 'θεοσ');
	assert.equal(f('psychē'), 'ψυχη');
	assert.equal(f('hodos'), 'οδοσ');
	assert.equal(f('qeos'), 'θεοσ');
	assert.equal(f('lugw'), 'λυγω');
	assert.equal(T3PUB.translit('λόγος'), '');
	assert.equal(T3PUB.translit('wash!'), '');
});

test('the search index carries each word’s decoded morphology, and the page has a match-mode menu', () => {
	const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
	const files = T3PUB.siteFiles(T3ED.publication(P).xml, { DOMParser, settings: { title: 'Isaiah' } });
	const idx = T3PUB.searchIndex(files.find(f => f.name === 'index.html').data);
	assert.ok(idx.some(e => e.wf.some(w => w.Mood === 'imperative' && w.Person === '2nd person')));
	const sp = files.find(f => f.name === 'search.html').data;
	assert.match(sp, /<select id="mode"/);
	assert.match(sp, /typed in Latin letters/);
	assert.doesNotThrow(() => new Function(/<script>(\(function[\s\S]*?)<\/script>/.exec(sp)[1]));
});

test('a pointed Hebrew word carries its SBL transliteration to the popup; unpointed does not', () => {
	assert.equal(T3PUB.hebrewTranslit('אֱלֹהִים'), 'ʾĕlōhîm');
	assert.equal(T3PUB.hebrewTranslit('אלהים'), '');
	assert.equal(T3PUB.hebrewTranslit('λόγος'), '');
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>t</title></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized" xml:lang="hbo"><ab n="1:1"><w xml:id="w1" lemma="אֱלֹהִים">אֱלֹהִים</w></ab></div></body></text></TEI>';
	const page = T3PUB.html(xml, { DOMParser });
	assert.match(page, /data-translit="ʾĕlōhîm"/);
	assert.match(page, /row\('Transliteration',tl\)/);
});
