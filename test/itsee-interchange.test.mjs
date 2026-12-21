/*
	A lesson from the ITSEE collation editor, Apatosaurus and transcribEdit:
	a collation is worth more when it can go on in the tools the IGNTP and
	the INTF use, and come back. The classic ITSEE TEI places each unit by
	position in the base text (word k is 2k, the gap after it 2k+1); the
	Standalone Collation Editor reads each witness's verses as tokens.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.DOMParser = DOMParser;
globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools', 'vmr-collate', 'thread3-baseline'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3TOOLS: T, T3BASE: B } = globalThis;

const SELF = { id: 'this', label: 'this witness', xml: '<ab n="1:1">ἐν ἀρχῇ ἦν ὁ λόγος</ab><ab n="1:2">οὗτος ἦν</ab><ab n="1:3">πάντα δι αὐτοῦ</ab>' };
const A = { id: 'A', label: 'A', xml: '<ab n="1:1">ἐν ἀρχῇ ἦν <subst><del hand="#m2">ὁ</del><add hand="#m2">το</add></subst> λόγος</ab>'
	+ '<ab n="1:2">οὗτος <add place="above" hand="#m2">δε</add> ἦν</ab><ab n="1:3">πάντα δι αὐτοῦ</ab>' };
const C = { id: 'C', label: 'C', xml: '<ab n="1:1">ἐν ἀρχῇ ἦν λόγος</ab><ab n="1:2">οὗτος ἦν</ab><ab n="1:3">πάντα δια αυτου</ab>' };
const shape = x => T.parseApps(x).apps.map(a => [a.n, a.readings.map(r => [r.text, r.wits.join(' '), r.type])]);

// the shape of the Apatosaurus test fixture (absent.xml): a witness absent from one unit, an ambiguous witness, a local stemma
const ABSENT = '<TEI><teiHeader><listWit><witness n="A"/><witness n="B"/></listWit></teiHeader><ab xml:id="Acts_1.2">λογος εστιν'
	+ '<app from="2" to="2"><rdg n="a" wit="A" type="-">λογος</rdg><rdg n="b" wit="B" type="-">θεος</rdg><witDetail n="zw" wit="B" type="ambiguous" target="a b"/>'
	+ '<note><fs><f><numeric value="3"/></f></fs><graph><arc from="a" to="b"/></graph></note></app>'
	+ '<app from="4" to="4"><rdg n="a" wit="A" type="-">εστιν</rdg></app></ab></TEI>';

test('the aligner places each unit in the base text, as the ITSEE editor counts', () => {
	const b = B.build(SELF, [A, C]);
	assert.deepEqual(b.apps.map(a => [a.n, a.from, a.to]), [['1:1', 8, 8], ['1:2', 3, 3], ['1:3', 4, 4]]);
});

test('the collation exports as classic ITSEE TEI: base text, positions, readings a, b … by siglum', () => {
	const b = B.build(SELF, [A, C]);
	const r = T.itseeExport(b.xml, b, { book: 'Jn', title: 'John 1:1-3' });
	assert.deepEqual([r.unplaced, r.guessed, r.noBase], [[], [], []]);
	assert.match(r.xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<TEI xmlns="http:\/\/www\.tei-c\.org\/ns\/1\.0">/);
	assert.match(r.xml, /<title>John 1:1-3<\/title>/);
	assert.match(r.xml, /<listWit>\n<witness n="this">this witness<\/witness>\n<witness n="A"\/>\n<witness n="Ac">corrections in A<\/witness>\n<witness n="C"\/>\n<\/listWit>/);
	assert.match(r.xml, /<ab xml:id="Jn_1\.1" n="1:1">ἐν ἀρχῇ ἦν ὁ λόγος<app type="main" n="Jn_1\.1" from="8" to="8"><rdg n="a" type="-" wit="this A">ὁ<\/rdg><rdg n="b" type="om" wit="C"\/><rdg n="c" type="-" wit="Ac">το<\/rdg><\/app><\/ab>/);
	// an addition goes in the gap after a word: here, after οὗτος
	assert.match(r.xml, /<ab xml:id="Jn_1\.2" n="1:2">οὗτος ἦν<app type="main" n="Jn_1\.2" from="3" to="3"><rdg n="a" type="om" wit="this A C"\/><rdg n="b" type="-" wit="Ac">δε<\/rdg><\/app><\/ab>/);
	// Ac changed nothing in 1:3, so it is not cited there (it reads with A)
	assert.match(r.xml, /<app type="main" n="Jn_1\.3" from="4" to="4"><rdg n="a" type="-" wit="this A">δι<\/rdg><rdg n="b" type="-" wit="C">δια<\/rdg><\/app>/);
});

test('an exported collation reads back as the same apparatus', () => {
	const b = B.build(SELF, [A, C]);
	const back = T.readITSEE(T.itseeExport(b.xml, b, { book: 'Jn' }).xml);
	assert.deepEqual([back.units, back.apps, back.witnesses], [3, 3, ['this', 'A', 'Ac', 'C']]);
	assert.match(back.xml, /<witness xml:id="Ac" corresp="#A"><abbr type="siglum">Ac<\/abbr> corrections in A<\/witness>/);
	assert.match(back.xml, /<div type="collation" resp="#itsee-import">/);
	assert.deepEqual(shape(back.xml), shape(b.xml));
	assert.deepEqual(T.correctors(back.xml), { Ac: 'A' });
});

test("the editor's apparatus is placed by its lemmas, and what cannot be placed is reported", () => {
	const b = B.build(SELF, [A, C]);
	// a negative apparatus with no witness list, a unit the editor widened, and one whose lemma is not in the base text
	const draft = '<app n="1:1"><lem>ὁ λόγος</lem><rdg wit="#C">λόγος</rdg></app><app n="1:2"><lem/><rdg wit="#Ac">δε</rdg></app>'
		+ '<app n="1:3"><lem>πάντα</lem><rdg wit="#C">παντα</rdg></app><app n="1:3"><lem>κόσμος</lem><rdg wit="#C">κοσμος</rdg></app>';
	const r = T.itseeExport(draft, b);
	assert.match(r.xml, /<app type="main" n="U1\.1" from="8" to="10"><rdg n="a" type="-" wit="this A">ὁ λόγος<\/rdg><rdg n="b" type="-" wit="C">λόγος<\/rdg><\/app>/);
	assert.match(r.xml, /n="U1\.2" from="3" to="3"/, 'the addition matches the aligned unit');
	assert.match(r.xml, /n="U1\.3" from="2" to="2"><rdg n="a" type="-" wit="this A">πάντα/);
	assert.deepEqual(r.unplaced, ['1:3/2']);
	assert.match(r.xml, /Left out, the lemma not found in the base text: 1:3\/2\./);
	assert.match(r.xml, /<listWit>\n<witness n="this">this witness<\/witness>\n<witness n="A"\/>\n<witness n="Ac">corrections in A<\/witness>\n<witness n="C"\/>/, 'in the aligner\'s order, Ac still a corrector');
	// without the aligner's result, the lemmas stand for the base text
	const bare = T.itseeExport('<app n="2:1"><lem>ab cd</lem><rdg wit="#X">ef</rdg></app><app n="2:1"><lem/><rdg wit="#X">gh</rdg></app>');
	assert.match(bare.xml, /<ab xml:id="U2\.1" n="2:1">ab cd<app type="main" n="U2\.1" from="2" to="4">.*<app type="main" n="U2\.1" from="5" to="5">/);
	assert.deepEqual(bare.noBase, ['2:1']);
});

test("Apatosaurus's fixture reads as a collation: an uncited witness lacunose, the ambiguity and local stemma kept as notes", () => {
	const r = T.readITSEE(ABSENT);
	assert.deepEqual([r.units, r.apps, r.witnesses], [1, 2, ['A', 'B']]);
	assert.match(r.xml, /<app n="1:2"><lem wit="#A">λογος<\/lem><rdg wit="#B" type="substantive">θεος<\/rdg><note type="local-stemma">a → b; connectivity 3<\/note><note type="ambiguous">B: ambiguous between readings a, b<\/note><\/app>/);
	assert.match(r.xml, /<app n="1:2"><lem wit="#A">εστιν<\/lem><witDetail type="lac" wit="#B"\/><\/app>/);
	assert.throws(() => T.readITSEE('<TEI><ab>no units</ab></TEI>'), /No ITSEE units/);
});

test('ITSEE sigla and types map to THREAD3: first hand, corrector, orthographic, other types kept', () => {
	const x = '<TEI><listWit><witness n="01"/><witness n="03"/></listWit><ab n="1:5">καὶ τὸ φῶς'
		+ '<app from="4" to="4"><rdg n="a" type="-" wit="01* 03">τὸ</rdg><rdg n="b" type="orth" wit="03C2">το</rdg><rdg n="c" type="err" wit="01C1">ὁ</rdg></app>'
		+ '<app from="6" to="6"><rdg n="a" type="-" wit="01">φῶς</rdg><rdg n="b" type="om" wit="03"/></app></ab></TEI>';
	const r = T.readITSEE(x);
	assert.match(r.xml, /<witness xml:id="W01"><abbr type="siglum">01<\/abbr><\/witness>/);
	assert.match(r.xml, /<witness xml:id="W03C2" corresp="#W03"><abbr type="siglum">03C2<\/abbr> corrections in 03<\/witness>/);
	assert.match(r.xml, /<lem wit="#W01 #W03">τὸ<\/lem><rdg wit="#W03C2" type="orthographic">το<\/rdg><rdg wit="#W01C1" type="substantive" cause="err">ὁ<\/rdg>/);
	assert.match(r.xml, /<lem wit="#W01">φῶς<\/lem><rdg wit="#W03" type="omission"\/>/);
	assert.deepEqual(T.correctors(r.xml), { W01C1: 'W01', W03C2: 'W03' });
});

test("each witness's verses become collation units, tokens indexed 2, 4, 6 …", () => {
	const b = B.build(SELF, [A, C]);
	const u = T.collationUnits(b, { book: 'Jn' });
	assert.equal(u.length, 9, 'three verses of three first hands');
	assert.deepEqual(u[0], { id: 'Jn.1.1_this', context: 'Jn.1.1', transcription: 'this', siglum: 'this', witnesses: [{ id: 'this', tokens: [
		{ index: '2', t: 'ἐν', rule_match: ['ἐν'], reading: 'this', original: 'ἐν' }, { index: '4', t: 'ἀρχῇ', rule_match: ['ἀρχῇ'], reading: 'this', original: 'ἀρχῇ' },
		{ index: '6', t: 'ἦν', rule_match: ['ἦν'], reading: 'this', original: 'ἦν' }, { index: '8', t: 'ὁ', rule_match: ['ὁ'], reading: 'this', original: 'ὁ' },
		{ index: '10', t: 'λόγος', rule_match: ['λόγος'], reading: 'this', original: 'λόγος' }] }] });
	const a11 = u.find(x => x.id === 'Jn.1.1_A');
	assert.deepEqual(a11.witnesses.map(w => [w.id, w.tokens.map(t => t.t).join(' ')]), [['A', 'ἐν ἀρχῇ ἦν ὁ λόγος'], ['Ac', 'ἐν ἀρχῇ ἦν το λόγος']]);
	assert.equal(u.find(x => x.id === 'Jn.1.3_A').witnesses.length, 1, 'no corrector where it changed nothing');
});

test('collation units come back as witnesses, the corrections as IGNTP orig and corr readings', () => {
	const b = B.build(SELF, [A, C]);
	const json = JSON.stringify(T.collationUnits(b, { book: 'Jn' }));
	assert.ok(T.isCollationUnits(json));
	assert.ok(!T.isCollationUnits('<ab n="1:1">x</ab>'));
	const r = T.readCollationUnits(json);
	assert.deepEqual(r.witnesses.map(w => [w.siglum, w.verses]), [['this', 3], ['A', 3], ['C', 3]]);
	// one unit a line (NDJSON) reads the same
	assert.deepEqual(T.readCollationUnits(T.collationUnits(b, { book: 'Jn' }).map(x => JSON.stringify(x)).join('\n')), r);
	// the witness library takes the JSON as it takes TEI, and A's corrections survive the round trip
	const a = r.witnesses.find(w => w.siglum === 'A');
	const tei = B.witnessTEI({ siglum: 'A', book: 'Jn', text: a.text });
	assert.match(tei.xml, /<ab n="Jn 1:1"><w>ἐν<\/w> <w>ἀρχῇ<\/w> <w>ἦν<\/w> <app><rdg type="orig"><w>ὁ<\/w><\/rdg><rdg type="corr"><w>το<\/w><\/rdg><\/app> <w>λόγος<\/w><\/ab>/);
	assert.deepEqual(B.readWitness(json, null, 'Jn').map(v => v.words), ['ἐν ἀρχῇ ἦν ὁ λόγος', 'οὗτος ἦν', 'πάντα δι αὐτοῦ'], 'readWitness takes the first witness');
	assert.throws(() => T.readCollationUnits('[{"id":"x"}]'), /No collation units/);
});

/*
	The rules Apatosaurus's classic-collation importer applies (read from its
	source, app/src/lib/collation/classic-import.ts, 2026-12-01; restated
	here, not copied): a TEI root; every <ab> a unique xml:id; the base text
	is the <ab>'s own text nodes; each <app> has integer from/to with
	1 <= from <= to <= 2n+1 for n base words; word k sits at 2k. The site
	itself needs a signed-in account, so this stands in for the upload.
*/
function apatosaurusReads(xml) {
	const doc = new DOMParser().parseFromString(xml, 'application/xml');
	const els = (n, name) => Array.from(n.getElementsByTagNameNS('*', name));
	assert.equal(doc.documentElement.localName, 'TEI');
	const ids = new Set(), verses = [];
	for (const ab of els(doc, 'ab')) {
		const id = ab.getAttribute('xml:id');
		assert.ok(id && !ids.has(id), 'every <ab> needs a unique xml:id');
		ids.add(id);
		const words = Array.from(ab.childNodes).filter(c => c.nodeType === 3).map(c => c.data).join('').trim().split(/\s+/).filter(Boolean);
		const units = els(ab, 'app').map(app => {
			const from = Number(app.getAttribute('from')), to = Number(app.getAttribute('to'));
			assert.ok(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from && to <= words.length * 2 + 1, id + ': positions ' + from + '-' + to + ' outside ' + words.length + ' words');
			const base = words.filter((_, i) => (i + 1) * 2 >= from && (i + 1) * 2 <= to).join(' ');
			return { from, to, base, readings: els(app, 'rdg').map(r => ({ n: r.getAttribute('n'), type: r.getAttribute('type'), text: r.textContent.trim(), wit: r.getAttribute('wit') })) };
		});
		verses.push({ id, words, units });
	}
	assert.ok(verses.length, 'no <ab>');
	return verses;
}

test('the ITSEE export passes the Apatosaurus importer rules, and reading a is the base text it points at', () => {
	const b = B.build(SELF, [A, C]);
	const v = apatosaurusReads(T.itseeExport(b.xml, b, { book: 'Jn' }).xml);
	assert.deepEqual(v.map(x => x.id), ['Jn_1.1', 'Jn_1.2', 'Jn_1.3']);
	for (const u of v.flatMap(x => x.units)) {
		const a = u.readings.find(r => r.n === 'a');
		assert.equal(a.type === 'om' ? '' : a.text, u.base);
	}
	// the Apatosaurus fixture shape reads the same way
	assert.equal(apatosaurusReads(ABSENT)[0].units.length, 2);
});

test('a reading exports as words: the expansion of a <choice>, no critical sign, no split inside a word', () => {
	const x = '<app n="1:16"><lem wit="#Q">διὰ παντὸς ἐν θεῷ</lem><rdg wit="#Qmg"><metamark function="hexaplaric-sign">&#x203B;</metamark> διὰ παντ<supplied reason="omitted">ὸς</supplied> ἐν <choice><abbr>θ̅ῷ</abbr><expan>θεῷ</expan></choice> &amp; ἐν<lb break="no"/>τος</rdg></app>';
	const r = T.parseApps(x).apps[0].readings;
	assert.equal(r[1].text, 'διὰ παντὸς ἐν θεῷ & ἐντος');
});
