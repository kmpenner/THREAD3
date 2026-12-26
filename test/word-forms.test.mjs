/*
	A word that has both a manuscript form and an edited form (<choice>) is
	read once in every export, check and view: the edited form, or in a
	transcription the manuscript's.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
globalThis.window = globalThis;
globalThis.DOMParser = class { parseFromString(src, type) { return new XDOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(src, type); } };
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const KS = '<choice><abbr>ΚϹ<am>¯</am></abbr><expan>κ<ex>ύριο</ex>ς</expan></choice>', CH = '<choice><orig>ΧΗΡΑ</orig><reg>χήρᾳ</reg></choice>';
const ANN = `<div type="edition" xml:lang="grc"><ab n="1:1"><w xml:id="w1" lemma="λέγω" pos="verb">λέγει</w> <w xml:id="w2" lemma="κύριος" pos="noun">${KS}</w> <w xml:id="w3" lemma="χήρα" pos="noun">${CH}</w><pc>.</pc></ab></div>`;
const TR = '<div type="translation" xml:lang="en"><ab n="1:1"><seg corresp="#w1">says</seg> <seg corresp="#w2">the Lord</seg> <seg corresp="#w3">to the widow</seg></ab></div>';
const ok = WORK => ({ status: 'approved', cycles: [], approved: { WORK } });
const JOINED = /ΚϹ|ΧΗΡΑ|κ ύριο/;

test('tokens, CoNLL-U, AGLDT, flashcards and the hexapla export read the edited form', () => {
	assert.deepEqual(T3TOOLS.tokens(ANN).map(t => t.form), ['λέγει', 'κύριος', 'χήρᾳ']);
	assert.match(T3TOOLS.conllu(ANN), /# text = λέγει κύριος χήρᾳ\n/);
	assert.match(T3TOOLS.agldt(ANN, 'grc'), /form="κύριος"/);
	assert.doesNotMatch(T3TOOLS.agldt(ANN, 'grc'), JOINED);
	const deck = JSON.stringify(T3TOOLS.flashProDeck(ANN, {}));
	assert.match(deck, /"front":"κύριος"/);
	assert.doesNotMatch(deck, JOINED);
	const hx = T3TOOLS.hexaplaExport(ANN, TR);
	assert.match(hx['source.conllu'], /\tκύριος\tκύριος\t/);
	assert.doesNotMatch(hx['source.conllu'], JOINED);
});

test('the words of the text, their translation pairs, TMX and Alpheios give the edited form, unsplit', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.annotate = ok(ANN); p.phases.translate = ok(TR);
	for (const k of ['translationPairsExport', 'tmxExport', 'alpheiosExport']) {
		const s = T3ED[k](p);
		assert.match(s, /κύριος/, k);
		assert.doesNotMatch(s, JOINED, k);
	}
	const q = JSON.stringify(T3ED.linkQuestions(ANN, TR));
	assert.match(q, /λέγει κύριος χήρᾳ/);
	assert.doesNotMatch(q, JOINED);
});

test('Tesserae gives whole words, and still parts words at a line break unless break="no"', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.normalize = ok(`<ab n="1:1">λέγει ${KS} χή<lb break="no"/>ρᾳ<lb/>ὁ ${CH}</ab>`);
	assert.equal(T3ED.tessExport(p).split('\t')[1], 'λέγει κύριος χήρᾳ ὁ χήρᾳ\n');
});

test('names and untagged capitals are checked on the edited form', () => {
	const w = `<ab n="1:1">λέγει <persName ref="#God">${KS}</persName> τῇ ${CH} καὶ Παῦλος</ab>`;
	assert.equal(T3TOOLS.entities(w)[0].text, 'κύριος');
	assert.deepEqual(T3TOOLS.checkEntities(w).untagged, ['Παῦλος']);
});

test('a transcription export gives the manuscript form, an abbreviation keeping its mark', () => {
	assert.equal(T3TOOLS.teiToMidrash(`λέγει <choice><abbr>ΚϹ</abbr><expan>κύριος</expan></choice> ${CH}`), "λέγει ΚϹ' ΧΗΡΑ");
	assert.equal(T3ED.measuredLines(`<lb/>λέγει ${CH}`)[0].text, 'λέγει ΧΗΡΑ');
	assert.equal(T3ED.transcriptionLines(`<lb n="1"/>λέγει ${CH}`)[0].text, 'λέγει ΧΗΡΑ');
});

test('a witness rebuilt from the apparatus has each word once', () => {
	const x = `<ab n="1">λέγει ${KS} <app><lem wit="#A">${CH}</lem><rdg wit="#B">ὀρφανῷ</rdg></app></ab>`;
	assert.equal(T3TOOLS.reconstructWitness(x, 'A'), 'λέγει κύριος χήρᾳ');
	assert.equal(T3TOOLS.reconstructWitness(x, 'B'), 'λέγει κύριος ὀρφανῷ');
});

test('the Markdown of a file with no edition div follows the page\'s reading rules', () => {
	const md = T3PUB.editionMarkdown(`<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><ab n="1">λέγει ${KS}</ab></body></text></TEI>`, {});
	assert.match(md, /\*\*1\*\* λέγει κύριος\n/);
});
