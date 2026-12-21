/*
	A lesson from HyperCollate and the ECM: a corrected witness is collated
	as its first hand under its own siglum, and its corrections as a witness
	of their own (Ac, with corresp="#A"), cited only where they differ from
	the first hand. An uncited correction witness reads with its first hand.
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
const { T3ED, T3TOOLS: T, T3BASE: B } = globalThis;
const U = B.unitWords;

const SELF = { id: 'this', label: 'this witness', xml: '<ab n="1:1">ἐν ἀρχῇ ἦν ὁ λόγος</ab><ab n="1:2">οὗτος ἦν</ab><ab n="1:3">πάντα δι αὐτοῦ</ab>' };
const A = { id: 'A', label: 'A', xml: '<ab n="1:1">ἐν ἀρχῇ ἦν <subst><del hand="#m2">ὁ</del><add hand="#m2">το</add></subst> λόγος</ab>'
	+ '<ab n="1:2">οὗτος <add place="above" hand="#m2">δε</add> ἦν</ab><ab n="1:3">πάντα δι αὐτοῦ</ab>' };
const C = { id: 'C', label: 'C', xml: '<ab n="1:1">ἐν ἀρχῇ ἦν λόγος</ab><ab n="1:2">οὗτος ἦν</ab><ab n="1:3">πάντα δια αυτου</ab>' };

test('each layer of a unit: first hand and corrected text, with glosses in neither', () => {
	const subst = 'ἐν <subst><del hand="#m2">λογος</del><add hand="#m2">λογον</add></subst> ἦν';
	assert.deepEqual(U(subst), ['ἐν', 'λογος', 'ἦν']);
	assert.deepEqual(U(subst, 'corr'), ['ἐν', 'λογον', 'ἦν']);
	// IGNTP: <app> with rdg type="orig" and type="corr"
	const app = 'a <app><rdg type="orig">b</rdg><rdg type="corr">c</rdg></app> d';
	assert.deepEqual([U(app), U(app, 'corr')], [['a', 'b', 'd'], ['a', 'c', 'd']]);
	// a lone deletion and a lone addition
	const lone = 'a <del>b</del> <add place="above" hand="#m2">c</add> d';
	assert.deepEqual([U(lone), U(lone, 'corr')], [['a', 'b', 'd'], ['a', 'c', 'd']]);
	// a gloss in another language is in neither text
	const gloss = 'a <add place="interlinear" xml:lang="la">gl</add> d';
	assert.deepEqual([U(gloss), U(gloss, 'corr')], [['a', 'd'], ['a', 'd']]);
	// a first hand erased past reading is unknown: lacunose, not the corrector's word
	const erased = 'a <subst><del rend="erasure"><gap reason="illegible" quantity="3" unit="character"/></del><add>c</add></subst> d';
	assert.deepEqual([U(erased), U(erased, 'corr')], [['a', 'd'], ['a', 'c', 'd']]);
});

test('the aligner adds a correction witness beside its first hand, cited only where it differs', () => {
	const b = B.build(SELF, [A, C]);
	assert.match(b.xml, /<witness xml:id="A"><abbr type="siglum">A<\/abbr><\/witness>\n  <witness xml:id="Ac" corresp="#A"><abbr type="siglum">Ac<\/abbr> corrections in A \(m2\)<\/witness>\n  <witness xml:id="C">/);
	assert.match(b.xml, /<app n="1:1"><lem wit="#this #A">ὁ<\/lem><rdg wit="#C" type="omission"\/><rdg wit="#Ac" type="substantive">το<\/rdg><\/app>/);
	assert.match(b.xml, /<app n="1:2"><lem wit="#this #A #C"\/><rdg wit="#Ac" type="addition">δε<\/rdg><\/app>/);
	// in 1:3 the corrector changed nothing, so Ac is not cited there and is not lacunose either
	const u3 = b.xml.match(/<app n="1:3">.*<\/app>/)[0];
	assert.doesNotMatch(u3, /Ac/);
	assert.deepEqual(b.witnesses.find(w => w.id === 'Ac'), { id: 'Ac', label: 'Ac', source: '', of: 'A', cited: true });
	assert.deepEqual(b.units.Ac['1:3'], ['πάντα', 'δι', 'αὐτοῦ'], 'the corrected text of every unit is kept, for checking');
	assert.match(B.response(b), /against A, C\. .*its corrections as a witness of their own \(Ac, with corresp to the first hand\)/s);
	// A* is the first hand; the draft that records Ac's readings misses nothing
	const draft = '<app n="1:1"><lem>ὁ</lem><rdg wit="#C"/><rdg wit="#Ac">το</rdg></app><app n="1:2"><lem/><rdg wit="#Ac">δε</rdg></app>'
		+ '<app n="1:3"><lem>δι</lem><rdg wit="#A*">δι</rdg><rdg wit="#C">δια</rdg></app>';
	assert.deepEqual(B.compare(draft, b), { unsupported: [], missed: [], unverifiable: [] });
	assert.deepEqual(B.compare('<app n="1:1"><lem>ὁ</lem><rdg wit="#Ac">ὁ</rdg></app>', b).unsupported.map(u => u.wit), ['Ac']);
});

test('corrections never cited are not declared, and the sample has none', async () => {
	const self = { id: 'this', xml: '<ab n="1:1">ὁ λόγος ἐστιν θεοῦ</ab>' };
	const a = { id: 'A', xml: '<ab n="1:1">ὁ λόγος <subst><del hand="#m2">ἐστιν</del><add hand="#m2">ἐστι</add></subst> θεοῦ</ab>' };
	const c = { id: 'C', xml: '<ab n="1:1">ὁ λόγος ἐστι θεός</ab>' };
	assert.match(B.build(self, [a, c]).xml, /<rdg wit="#Ac" type="orthographic">/);
	const off = B.build(self, [a, c], { ignore: ['orthographic'] });
	assert.doesNotMatch(off.xml, /Ac/);
	assert.equal(off.witnesses.find(w => w.id === 'Ac').cited, false);
	assert.doesNotMatch(B.response(off), /corrections as a witness/);
	const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
	const sb = await B.compute(P);
	assert.ok(!sb.witnesses.some(w => w.of), JSON.stringify(sb.witnesses));
});

test('a witness brought in with corrections keeps them as orig and corr readings', () => {
	const text = '<ab n="1:1">ἐν <subst><del hand="#m2">λογος</del><add hand="#m2">λογον</add></subst> ἦν</ab><ab n="1:2">καὶ θεός</ab>';
	assert.deepEqual(B.readWitness(text, null, 'Jn'), [{ verse: 'Jn 1:1', words: 'ἐν λογος ἦν', corr: 'ἐν λογον ἦν' }, { verse: 'Jn 1:2', words: 'καὶ θεός' }]);
	const w = B.witnessTEI({ text, book: 'Jn', siglum: 'X' });
	assert.equal(w.xml, '<ab n="Jn 1:1"><w>ἐν</w> <app><rdg type="orig"><w>λογος</w></rdg><rdg type="corr"><w>λογον</w></rdg></app> <w>ἦν</w></ab>\n<ab n="Jn 1:2"><w>καὶ</w> <w>θεός</w></ab>');
	// and the round trip collates as before
	const u = B.unitsOf(w.xml);
	assert.deepEqual([u.units['1:1'], u.corr['1:1']], [['ἐν', 'λογος', 'ἦν'], ['ἐν', 'λογον', 'ἦν']]);
});

test('the apparatus tools read an uncited correction witness with its first hand', () => {
	const x = B.build(SELF, [A, C]).xml;
	assert.deepEqual(T.correctors(x), { Ac: 'A' });
	assert.deepEqual(T.correctors('<witness xml:id="Q" corresp="#elsewhere"/>'), {}, 'corresp to an undeclared witness is not a corrector');
	const ap = T.checkApparatus(x);
	assert.deepEqual([ap.silent, ap.unused], [[], []]);
	assert.equal(T.reconstructWitness(x, 'Ac'), 'το δε δι');
	assert.equal(T.reconstructWitness(x, 'A'), 'ὁ δι');
	assert.equal(T.alignmentCSV(x), 'unit,this,A,Ac,C\r\n1:1,ὁ,ὁ,το,\r\n1:2,,,δε,\r\n1:3,δι,δι,δι,δια\r\n');
});

test('open-cbgm and witness agreement count first hands unless asked for the corrections', () => {
	const x = B.build(SELF, [A, C]).xml;
	const out = T.openCbgmExport(x);
	assert.deepEqual(out.match(/<witness n="[^"]*"\/>/g), ['<witness n="this"/>', '<witness n="A"/>', '<witness n="C"/>']);
	assert.match(out, /The corrections Ac are left out: the witnesses are their first hands\./);
	assert.doesNotMatch(out, /wit="[^"]*\bAc\b/);
	const all = T.openCbgmExport(x, { correctors: true });
	assert.match(all, /<witness n="Ac"\/>/);
	assert.match(all, /<rdg n="a" wit="this A Ac">δι<\/rdg>/, 'uncited, Ac reads with A');
	assert.doesNotMatch(all, /are left out/);
	assert.deepEqual(T.witnessAgreement(x).witnesses.map(w => w.id), ['this', 'A', 'C']);
	const wa = T.witnessAgreement(x, { correctors: true });
	const i = wa.witnesses.findIndex(w => w.id === 'Ac'), j = wa.witnesses.findIndex(w => w.id === 'A');
	assert.deepEqual(wa.matrix[i][j], { agree: 1, total: 3, pct: 33.3 });
});

test('the heat map counts first hands and names a corrector only where it differs', () => {
	const h = T.variationHeatmap(B.build(SELF, [A, C]).xml);
	assert.match(h, /title="1:1: 1 of 3 witness\(es\) read otherwise\. ὁ this A \| om\. C \| το Ac"/);
	assert.match(h, /title="1:3: 1 of 3 witness\(es\) read otherwise\. δι this A \| δια C"/);
});

test('the checks and the prompt list first hands as the other witnesses, and explain corresp', () => {
	const b = B.build(SELF, [A, C]);
	const P = T3ED.newProject({ witness: 'X', section: 'Jn 1:1-3' });
	P.baseline = b;
	const draft = '<app n="1:1"><lem>ὁ</lem><rdg wit="#C"/><rdg wit="#Ac">το</rdg></app><app n="1:2"><lem/><rdg wit="#Ac">δε</rdg></app>'
		+ '<app n="1:3"><lem>δι</lem><rdg wit="#C">δια</rdg></app>';
	const ok = T3ED.check(P, 'collate', { WORK: draft, STATUS: 'done' }).find(k => k.code === 'baseline');
	assert.ok(ok, 'the draft agrees with the alignment');
	assert.match(ok.msg, /against A, C\.$/);
	const skill = T3ED.parseSkill(fs.readFileSync('data/skill/SKILL.md', 'utf8'));
	const txt = T3ED.promptToText(T3ED.buildPrompt(P, 'collate', skill, {}));
	assert.match(txt, /A <witness> with corresp is the corrections in the witness it points to/);
});
