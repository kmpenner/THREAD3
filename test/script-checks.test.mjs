/*
	Letter checks and lacuna fit (js/edition/script.js):
	look-alike letters from another script inside Greek words (Flood's paleo-bench),
	Greek NFC and the elision mark (Tauber's greek-normalisation), sigma forms, and
	supplied text that does not fit the column's measured line length (McCollum's calclac).
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

test('scriptMix finds Latin and Cyrillic look-alikes in Greek words only', () => {
	const r = T3ED.scriptMix('<ab><w>λόγοs</w> καὶ Θеός, and plain Latin words, <note>Θеός</note></ab>');
	assert.deepEqual(r.map(x => x.word), ['λόγοs', 'Θеός']);
	assert.match(r[1].letters[0], /U\+0435 Cyrillic/);
	assert.deepEqual(T3ED.scriptMix('<ab>ἐν ἀρχῇ ἦν ὁ λόγος</ab>'), []);
});

test('greekUnicode flags oxia (not NFC) and elision marks other than U+2019', () => {
	const r = T3ED.greekUnicode('<ab>λόγος δ\' ἀλλʼ μετ’</ab>');
	assert.deepEqual(r.notNFC, ['λόγος']);
	assert.deepEqual(r.apostrophes, ["δ'", 'ἀλλʼ']);
});

test('greekSigma flags σ word-final and ς word-internal', () => {
	assert.deepEqual(T3ED.greekSigma('<ab>λογοσ ςυν λόγος σύν</ab>'), ['λογοσ', 'ςυν']);
});

test('lacunaFit flags a reconstruction far longer than the column measure, and not one that fits', () => {
	const whole = ['ΕΝΑΡΧΗΗΝΟΛΟΓΟΣΚΑΙΟΛ', 'ΟΓΟΣΗΝΠΡΟΣΤΟΝΘΕΟΝΚ', 'ΑΙΘΕΟΣΗΝΟΛΟΓΟΣΟΥΤΟ', 'ΣΗΝΕΝΑΡΧΗΠΡΟΣΤΟΝΘΕ', 'ΟΝΠΑΝΤΑΔΙΑΥΤΟΥΕΓΕΝ', 'ΕΤΟΚΑΙΧΩΡΙΣΑΥΤΟΥΕΓ'];
	const col = whole.map((l, i) => `<lb n="${i + 1}"/>${l}`).join('');
	const long = col + '<lb n="7"/>ΕΝ<supplied reason="lost">ΕΤΟΟΥΔΕΕΝΟΓΕΓΟΝΕΝΕΝΑΥΤΩΖΩΗΗΝ</supplied>';
	const r = T3ED.lacunaFit(long);
	assert.equal(r.measured, 6);
	assert.equal(r.flagged.length, 1);
	assert.equal(r.flagged[0].n, 7);
	const fits = col + '<lb n="7"/>ΕΝ<supplied reason="lost">ΕΤΟΟΥΔΕΕΝΟΓΕΓΟΝΕΝ</supplied>Ε';
	assert.equal(T3ED.lacunaFit(fits).flagged.length, 0);
	// too few whole lines to measure: no verdict
	assert.equal(T3ED.lacunaFit('<lb/>ΑΒΓ<lb/><supplied>ΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ</supplied>').flagged.length, 0);
	// a gap of stated size counts toward the line's length
	assert.equal(T3ED.measuredLines('<lb/>ΑΒ<gap reason="lost" quantity="5" unit="character"/>Γ')[0].len, 8);
});

test('check() reports the new codes on the right stages and axes', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const codes = (stage, work) => T3ED.check(p, stage, { WORK: work, STATUS: 'done' }).map(c => c.code);
	assert.ok(codes('transcribe', '<ab n="1"><lb/>λόγοs</ab>').includes('script_mix'));
	assert.ok(!codes('transcribe', '<ab n="1"><lb/>λογοσ</ab>').includes('greek_sigma'), 'diplomatic transcription keeps the sigma as written');
	assert.ok(codes('normalize', '<ab n="1">λογοσ</ab>').includes('greek_sigma'));
	assert.equal(T3ED.checkAxis('script_mix'), 'fidelity');
	assert.equal(T3ED.checkAxis('greek_unicode'), 'syntax');
	assert.equal(T3ED.checkAxis('lacuna_fit'), 'fidelity');
});

test('hebrewPointing flags two vowels on one letter, and passes good pointing', () => {
	assert.deepEqual(T3ED.hebrewPointing('<ab>בְּרֵאשִׁית בָּרָא אֱלֹהִים וְהָאָרֶץ</ab>'), []);
	const r = T3ED.hebrewPointing('<ab>בַָּרָא אלהים</ab>');
	assert.equal(r.length, 1);
	assert.match(r[0].problem, /two vowels on ב/);
});

test('lemmaSpelling finds Greek lemmas spelt otherwise than MorphGNT (Tauber\'s mapping), and Annotate reports them', () => {
	const xml = '<div type="edition"><ab n="1"><w lemma="ἀββά">αββα</w> <w lemma="λόγος">λόγος</w> <w lemma="Ἄβελ">Αβελ</w></ab></div>';
	const r = T3ED.lemmaSpelling(xml);
	assert.deepEqual(r.map(x => x.lemma + '>' + x.canon.join('/')), ['ἀββά>αββα', 'Ἄβελ>Ἅβελ']);
	assert.deepEqual(T3ED.lemmaSpelling('<w lemma="λόγος">λόγος</w>'), []);
});

test('ccatToMsd turns CCAT/CATSS Septuagint morph codes into the 9-place msd', () => {
	const c = T3ED.ccatToMsd;
	assert.equal(c('V1 AAD2P'), 'v2pama---');   // ἀφέλετε
	assert.equal(c('RA APF'), 'l-p---fa-');     // τάς
	assert.equal(c('N1 NSF'), 'n-s---fn-');
	assert.equal(c('V1 PAPNSM'), 't-sppamn-');  // participle
	assert.equal(c('V2 AAN'), 'v--ana---');     // infinitive
	assert.equal(c('A1 GSMC'), 'a-s---mgc');
	assert.equal(c('C'), 'c--------');
	assert.equal(c('P'), 'r--------');
	assert.equal(c('RP GP'), 'p-p----g-');
	assert.equal(c('V1 XMI3S'), 'v3srim---');
	assert.equal(c('VBI AAI3S'), 'v3saia---');  // εἶδεν, Isa 1:1 in the CCAT file
	assert.equal(c('N3I NSF'), 'n-s---fn-');
	assert.equal(c('RR  ASF'), 'p-s---fa-');
	assert.equal(c('VC  APD2P'), 'v2pamp---');
	assert.equal(c('N   NSM'), 'n-s---mn-');
	assert.equal(c('??'), null);
});
