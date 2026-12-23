/* The interlinear: glosses and reading order kept in Annotate, exported as TEI and shown in both published views. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js')), T3PUB = require(path.resolve('js/thread3-publish.js'));
const sample = () => T3ED.upgrade(JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8')));
const WORK = '<div type="edition" subtype="normalized" xml:lang="grc"><ab n="1"><w xml:id="a" lemma="ὁ">ὁ</w> <w xml:id="b" lemma="λόγος" msd="n-s---mn-">λόγος</w> <w xml:id="c">αὐτοῦ</w><pc>.</pc></ab></div>';
const units = g => T3ED.interlinearUnits(WORK, g);
const orders = u => u.words.map(w => w.place);
const plain = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const view = (h, c) => h.slice(h.indexOf('>', h.indexOf(`<div class="${c}"`)) + 1).split(/\n<div class="col-|<section|<h2/)[0];

test('glosses and order survive writing and reading, special characters included', () => {
	const u = units('');
	u[0].words[0].gloss = 'the <"&'; u[0].words[2].gloss = 'his';
	T3ED.moveWord(u[0], 'c', 1);
	const x = T3ED.glossesXML(u, 'en');
	assert.match(x, /^<spanGrp type="gloss" n="1" xml:lang="en"><span target="#c">his<\/span><span target="#a">the &lt;.*<span target="#b"\/><\/spanGrp>$/);
	assert.deepEqual(units(x), u);
	assert.deepEqual(orders(u[0]), [2, 3, 1]);
	assert.equal(T3ED.glossesXML(units(''), 'en'), '', 'nothing said, nothing written');
	T3ED.moveWord(u[0], 'c', 99);
	assert.deepEqual([orders(u[0]), u[0].moved], [[1, 2, 3], false]);
});

test('an abbreviated word is shown once, expanded', () => {
	const w = T3ED.interlinearUnits(T3ED.approvedWork(sample(), 'annotate'), '')[0].words[7];
	assert.deepEqual([w.id, w.word], ['s1_16b-w8', 'ἀπέναντι']);
});

test('filling takes empty glosses and order from the translation, and leaves the editor’s', () => {
	const tr = '<div type="translation"><ab n="1"><seg corresp="#c">his</seg> <seg corresp="#a #b">word,</seg></ab></div>';
	const u = units('<spanGrp type="gloss" n="1"><span target="#a">mine</span></spanGrp>');
	assert.equal(T3ED.fillGlosses(u, tr), 1);
	assert.deepEqual(u[0].words.map(w => w.gloss), ['mine', '', 'his']);
	assert.deepEqual(orders(u[0]), [2, 3, 1]);
	const v = units(''); T3ED.moveWord(v[0], 'b', 1); T3ED.fillGlosses(v, tr);
	assert.deepEqual(orders(v[0]), [2, 1, 3], 'an order the editor set stays');
});

test('a translation can start from the glosses, aligned and in reading order', () => {
	const p = sample(), w = T3ED.approvedWork(p, 'annotate'), u = T3ED.interlinearUnits(w, '');
	T3ED.fillGlosses(u, T3ED.approvedWork(p, 'translate'));
	const x = T3ED.glossTranslation(u, 'en');
	assert.match(x, /^<div type="translation" xml:lang="en">\n<ab n="Isa\.1\.16b"><seg corresp="#s1_16b-w1">Remove<\/seg>/);
	assert.match(x, /<seg corresp="#s1_17-w3">to do<\/seg> <seg corresp="#s1_17-w2">good<\/seg>/, 'the translation’s order');
	assert.equal(T3ED.check(p, 'translate', { WORK: x, STATUS: 'done' }).filter(c => c.level === 'error').length, 0);
});

test('glosses reach the edition, the phase file and the folder, and come back from the folder', () => {
	const p = sample();
	assert.doesNotMatch(T3ED.edition(p), /spanGrp/);
	T3ED.setGlosses(p, '<spanGrp type="gloss" xml:lang="fr"><span target="#s1_16b-w1">ôtez</span><span target="#gone">x</span></spanGrp>');
	for (const x of [T3ED.edition(p), T3ED.exportTEI(p, 'annotate')]) {
		assert.match(x, /<standOff>\n<spanGrp type="gloss" n="Isa\.1\.16b" xml:lang="fr"><span target="#s1_16b-w1">ôtez<\/span>[\s\S]*<\/standOff>\n<text/);
		assert.doesNotMatch(x, /#gone/);
		new globalThis.DOMParser().parseFromString(x, 'application/xml');
	}
	assert.equal(T3ED.projectGlosses(T3ED.fromFolder(T3ED.toFolder(p))).lang, 'fr');
	assert.equal(T3ED.staleFrom ? T3ED.staleFrom(p, 'translate').length : 0, 0);
});

test('checks name glosses that belong to no word', () => {
	const p = sample(), run = g => T3ED.check(p, 'annotate', { WORK, GLOSSES: g, STATUS: 'done' }).filter(c => /^gloss/.test(c.code)).map(c => c.level + ' ' + c.code);
	assert.deepEqual(run('<spanGrp type="gloss"><span target="#zz">x</span></spanGrp>'), ['warn gloss_orphan']);
	assert.deepEqual(run('some words'), ['warn gloss_shape']);
	assert.deepEqual(run('<spanGrp type="gloss"><span target="#a">x</span></spanGrp>'), ['ok gloss_count']);
	assert.deepEqual(run(undefined), []);
	assert.equal(T3ED.checkAxis('gloss_orphan'), 'structure');
});

test('a redraft keeps the glosses of words that did not change', () => {
	const p = sample(), reply = w => `=== WORK ===\n${w}\n\n=== STATUS ===\ndone`;
	p.phases.annotate.cycles = []; p.phases.annotate.status = 'active';
	T3ED.receiveDraft(p, 'annotate', T3ED.startCycle(p, 'annotate', ''), reply(WORK), {});
	T3ED.setGlosses(p, '<spanGrp type="gloss"><span target="#a">the</span><span target="#b">word</span></spanGrp>');
	const c = T3ED.startCycle(p, 'annotate', '');
	T3ED.receiveDraft(p, 'annotate', c, reply(WORK.replace('λόγος</w>', 'νόμος</w>')), {});
	assert.deepEqual(units(c.curated.GLOSSES)[0].words.map(w => w.gloss), ['the', '', '']);
});

test('the prompts ask for glosses only when wanted, and give them to Translate', () => {
	const p = sample(), skill = { common: '', stages: {} }, text = s => { const r = T3ED.buildPrompt(p, s, T3ED.parseSkill ? T3ED.parseSkill(fs.readFileSync('data/skill/SKILL.md', 'utf8')) : skill); return JSON.stringify(r); };
	assert.doesNotMatch(text('annotate'), /Also gloss each word/);
	p.glossDraft = 'fr';
	assert.match(text('annotate'), /Also gloss each word[\s\S]*xml:lang=\\+"fr/);
	assert.doesNotMatch(text('translate'), /The editor’s interlinear/);
	T3ED.setGlosses(p, '<spanGrp type="gloss"><span target="#s1_16b-w1">ôtez</span></spanGrp>');
	assert.match(text('translate'), /The editor’s interlinear[\s\S]*ôtez \[ἀφέλετε #s1_16b-w1\]/);
});

const tei = (std, tr) => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader>${std}<text><body>${WORK}${tr}</body></text></TEI>`;
const TR = '<div type="translation" xml:lang="en"><ab n="1">So <seg corresp="#c">his</seg> <seg corresp="#b">word</seg></ab></div>';

test('the reverse view follows the translation and lists words with no rendering', () => {
	const r = view(T3PUB.html(tei('', TR), {}), 'col-rev');
	assert.equal(plain(r), '1 So his αὐτοῦ word λόγος λόγος noun, nominative singular masculine Not rendered: ὁ ὁ');
});

test('the editor’s gloss and order show in both views', () => {
	const std = '<standOff><spanGrp type="gloss" n="1" xml:lang="en"><span target="#c">of-him</span><span target="#a">the</span><span target="#b">saying</span></spanGrp></standOff>';
	const h = T3PUB.html(tei(std, TR), {});
	assert.equal(plain(view(h, 'col-inter')), '1 ὁ the ὁ 2 λόγος saying λόγος noun, nominative singular masculine 3 αὐτοῦ of-him 1');
	assert.match(plain(view(h, 'col-rev')), /^1 So his αὐτοῦ of-him 1 word λόγος saying/);
	const alone = T3PUB.html(tei(std, ''), {});
	assert.match(plain(view(alone, 'col-rev')), /^1 of-him αὐτοῦ 1 the ὁ/, 'with no translation the reading order gives the reverse view');
	assert.doesNotMatch(T3PUB.html(tei('', ''), {}), /label for="vm-inter"/);
});

test('right-to-left text runs right to left, its translation left to right', () => {
	const h = T3PUB.html(tei('', TR).replace('xml:lang="grc"', 'xml:lang="he"'), {});
	assert.match(view(h, 'col-inter'), /^<div class="v" lang="he" dir="rtl">/);
	assert.match(view(h, 'col-rev'), /^<div class="v" lang="en" dir="ltr">[\s\S]*<span class="rs" lang="he" dir="rtl">/);
});
