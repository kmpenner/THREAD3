/*
	Lessons from the related work, applied to the collation and apparatus:
	lacunae recorded by the aligner, exports for open-cbgm and for tabular
	tools (Stemmaweb, Symmachus), witness agreement, a Juxta-style heat map,
	and the TEI-CAT checks for silent witnesses and identical readings.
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
const { T3ED, T3TOOLS: T, T3BASE } = globalThis;

const XML = `<listWit>
  <witness xml:id="this"><abbr type="siglum">this witness</abbr></witness>
  <witness xml:id="B"><abbr type="siglum">B</abbr> Vaticanus</witness>
  <witness xml:id="S"><abbr type="siglum">01</abbr></witness>
  <witness xml:id="C"><abbr type="siglum">C</abbr></witness>
</listWit>
<div type="collation">
<ab n="Jn 1:1">ἐν <app n="Jn 1:1"><lem wit="#this #B">ἀρχῇ</lem><rdg wit="#S" type="orthographic">αρχη</rdg><witDetail type="lac" wit="#C"/></app> ἦν <app n="Jn 1:1"><lem wit="#this">ὁ</lem><rdg wit="#B #S"/><rdg wit="#C">ὁ</rdg></app> λόγος</ab>
<ab n="Jn 1:2"><app n="Jn 1:2"><lem wit="#this #S">οὗτος, "ἦν"</lem><rdg wit="#B">αυτος</rdg></app></ab>
</div>`;

test('the aligner records a witness without the unit as lacunose, and the discounted list can leave lacunae out', () => {
	const self = { id: 'this', xml: '<ab n="v1">a b c</ab><ab n="v2">d e f</ab>' };
	const others = [{ id: 'X', xml: '<ab n="v1">a x c</ab>' }, { id: 'Y', xml: '<ab n="v1">a b c</ab><ab n="v2">d g f</ab>' }];
	const b = T3BASE.build(self, others);
	assert.match(b.xml, /<app n="v2"><lem wit="#this">e<\/lem><rdg wit="#Y" type="substantive">g<\/rdg><witDetail type="lac" wit="#X"\/><\/app>/);
	assert.doesNotMatch(b.xml, /<app n="v1">[^\n]*witDetail/);
	const off = T3BASE.build(self, others, { ignore: ['lacuna'] });
	assert.doesNotMatch(off.xml, /witDetail/);
	assert.equal(off.ignored, 1);
	// a lacunose witness is not a missed variant when the apparatus is compared with the alignment
	const c = T3BASE.compare(b.xml, b);
	assert.equal(c.missed.length, 0);
});

test('checkApparatus counts lacunose witnesses as cited and finds silent witnesses and identical readings', () => {
	const ap = T.checkApparatus(XML);
	assert.deepEqual(ap.unused, []);
	assert.deepEqual(ap.duplicated, []);
	assert.deepEqual(ap.silent, [{ n: 'Jn 1:2', wit: 'C' }]);
	assert.deepEqual(ap.identical, [{ n: 'Jn 1:1', text: 'ὁ' }]);
	// a negative apparatus (a lemma without @wit) implies the uncited witnesses: nothing is silent
	const neg = T.checkApparatus('<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><app n="1"><lem>x</lem><rdg wit="#B">y</rdg></app>');
	assert.deepEqual(neg.silent, []);
	// the two new codes reach the apparatus phase's checks, on the structure and fidelity axes
	const P = T3ED.newProject({ witness: 'this', section: 'Jn 1' });
	const got = T3ED.check(P, 'apparatus', { WORK: XML, STATUS: 'done' }).map(k => k.code);
	assert.ok(got.includes('silent_witness') && got.includes('identical_readings'), got.join(' '));
	assert.equal(T3ED.checkAxis('silent_witness'), 'fidelity');
	assert.equal(T3ED.checkAxis('identical_readings'), 'structure');
});

test('reconstructWitness marks a lacuna instead of filling it with the lemma', () => {
	assert.equal(T.reconstructWitness(XML, 'C'), 'ἐν [lac.] ἦν ὁ λόγος οὗτος, "ἦν"');
	assert.equal(T.reconstructWitness(XML, 'S'), 'ἐν αρχη ἦν λόγος οὗτος, "ἦν"');
});

test('the open-cbgm export cites by siglum, letters the readings, merges same-text readings and leaves lacunae uncited', () => {
	const out = T.openCbgmExport(XML, { title: 'Jn' });
	// sigla: the <abbr> when one unique token, else the xml:id; the lemma also as witness A
	assert.match(out, /<witness n="A"\/>\s*<witness n="this"\/>\s*<witness n="B"\/>\s*<witness n="01"\/>\s*<witness n="C"\/>/);
	assert.match(out, /<app n="Jn_1:1U1">\s*<rdg n="a" wit="A this B">ἀρχῇ<\/rdg>\s*<rdg n="b" type="orthographic" wit="01">αρχη<\/rdg>\s*<note>/);
	assert.match(out, /<app n="Jn_1:1U2">\s*<rdg n="a" wit="A this C">ὁ<\/rdg>\s*<rdg n="b" wit="B 01"\/>\s*<note>/);
	assert.match(out, /<label>Jn 1:1\/2<\/label>/);
	assert.match(out, /<f name="connectivity"><numeric value="10"\/><\/f>/);
	assert.match(out, /<arc from="a" to="b" type="orthographic"\/>/);
	assert.match(out, /<app n="Jn_1:1U2">[\s\S]*?<arc from="a" to="b" type="omission"\/>/);
	// C is lacunose in the first unit and silent in Jn 1:2: cited in neither
	const u1 = /<app n="Jn_1:1U1">[\s\S]*?<\/app>/.exec(out)[0], u3 = /<app n="Jn_1:2">[\s\S]*?<\/app>/.exec(out)[0];
	assert.doesNotMatch(u1, /\bC\b/);
	assert.doesNotMatch(u3, /wit="[^"]*\bC\b/);
	// well formed
	const doc = new DOMParser().parseFromString(out, 'application/xml');
	assert.equal(doc.getElementsByTagName('app').length, 3);
	// no witness A when a witness already has that siglum
	assert.doesNotMatch(T.openCbgmExport('<listWit><witness xml:id="A"/></listWit><app n="1"><lem wit="#A">x</lem></app>'), /wit="A A"/);
});

test('the alignment table has a column per witness, empty cells for omissions and #LACUNA# for lacunae, quoted as CSV', () => {
	const csv = T.alignmentCSV(XML);
	assert.equal(csv, 'unit,this,B,01,C\r\n'
		+ 'Jn 1:1/1,ἀρχῇ,ἀρχῇ,αρχη,#LACUNA#\r\n'
		+ 'Jn 1:1/2,ὁ,,,ὁ\r\n'
		+ 'Jn 1:2,"οὗτος, ""ἦν""",αυτος,"οὗτος, ""ἦν""",#LACUNA#\r\n');
	assert.match(T.alignmentCSV(XML, { lacuna: '', unitColumn: false }), /^this,B,01,C\r\n/);
});

test('witness agreement counts only units where both witnesses are extant, orthographic readings with the lemma', () => {
	const a = T.witnessAgreement(XML);
	const at = (x, y) => a.matrix[a.witnesses.findIndex(w => w.siglum === x)][a.witnesses.findIndex(w => w.siglum === y)];
	assert.deepEqual(at('this', '01'), { agree: 2, total: 3, pct: 66.7 });
	assert.deepEqual(at('this', 'C'), { agree: 1, total: 1, pct: 100 });
	assert.deepEqual(at('B', 'C'), { agree: 0, total: 1, pct: 0 });
	assert.equal(T.witnessAgreement(XML, { mergeOrthographic: false }).matrix[0][2].agree, 1);
	assert.match(a.csv, /^,this,B,01,C\r\nthis,100,33\.3,66\.7,100\r\n/);
	assert.match(a.html, /<table class="agreement">/);
});

test('the variation heat map shades each unit by the share of extant witnesses that read otherwise', () => {
	const h = T.variationHeatmap(XML);
	assert.match(h, /<b class="heatref">Jn 1:1<\/b> ἐν <mark class="heat" style="background:rgba\(220,38,38,0\.10\)" title="Jn 1:1\/1: 0 of 3 witness/);
	assert.match(h, /title="Jn 1:1\/2: 2 of 4 witness\(es\) read otherwise\. ὁ this C \| om\. B 01"/);
	assert.match(h, /λόγος<\/p><p><b class="heatref">Jn 1:2<\/b>/);
	assert.doesNotMatch(h, /Vaticanus/);
	assert.equal(T.variationHeatmap('<p>no units</p>'), '');
});

test('witnessTokens gives Collation Editor tokenized JSON per witness', () => {
	const w = T.witnessTokens(XML, { context: 'B04K01V01' });
	assert.ok(w.length >= 2);
	const first = w[0].witnesses[0];
	assert.equal(w[0]._id, 'B04K01V01_' + w[0].siglum);
	assert.ok(first.tokens.length > 0);
	const t = first.tokens[0];
	assert.equal(t.index, '2');
	assert.equal(t.siglum, w[0].siglum);
	assert.equal(t.t, t.original.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());
});

test('word frequencies per text, as Stylo and Voyant count them', () => {
	const T = globalThis.T3TOOLS;
	const f = T.wordFrequency([
		{ label: 'A', text: '<ab>Καὶ εἶπεν ὁ θεός, καὶ <choice><abbr>θ̅ς̅</abbr><expan>θεὸς</expan></choice> εἶπεν.<note>not text</note></ab>' },
		{ label: 'B', text: 'καὶ ὁ θεὸς [lac.] εἶπεν' }
	]);
	assert.deepEqual(f.totals, [7, 4]);
	assert.deepEqual(f.rows.slice(0, 3).map(r => [r.word, r.counts, r.total]), [['καὶ', [2, 1], 3], ['εἶπεν', [2, 1], 3], ['ὁ', [1, 1], 2]]);
	// θεός and θεὸς are two spellings until accents are ignored
	assert.equal(f.rows.filter(r => /^θε/.test(r.word)).length, 2);
	assert.deepEqual(T.wordFrequency([{ label: 'A', text: 'θεός θεὸς' }], { fold: true }).rows, [{ word: 'θεος', counts: [2], total: 2 }]);
	assert.match(f.csv, /^word,A,B,all\nκαὶ,2,1,3\n/);
	assert.match(f.html, /<caption>Most frequent words \(5 distinct; A 7, B 4 words\)/);
});

test('open-cbgm v3 split attestations and local stemmata round-trip through readITSEE and openCbgmExport', () => {
	const tei = `<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader><fileDesc><sourceDesc><listWit>
    <witness n="A"/><witness n="01"/><witness n="02"/><witness n="03"/>
  </listWit></sourceDesc></fileDesc></teiHeader>
  <text><body><ab n="Mk1:1">
    <app n="Mk1:1U1">
      <rdg n="a" wit="A 01">υιου θεου</rdg>
      <rdg n="b1" wit="02">θεου</rdg>
      <rdg n="b2" type="split" wit="03">θεου</rdg>
      <note>
        <fs><f name="connectivity"><numeric value="4"/></f></fs>
        <graph type="directed">
          <node n="a"/><node n="b1"/><node n="b2"/>
          <arc from="a" to="b1"/><arc from="b1" to="b2"/>
        </graph>
      </note>
    </app>
  </ab></body></text>
</TEI>`;
	const imp = T3TOOLS.readITSEE(tei);
	assert.match(imp.xml, /<rdg n="b1" wit="#W02" type="substantive">θεου<\/rdg>/);
	assert.match(imp.xml, /<rdg n="b2" wit="#W03" type="split">θεου<\/rdg>/);
	assert.match(imp.xml, /<note type="local-stemma">a → b1; b1 → b2; connectivity 4<\/note>/);

	const out = T3TOOLS.openCbgmExport(imp.xml);
	assert.match(out, /<rdg n="b1" wit="02">θεου<\/rdg>/);
	assert.match(out, /<rdg n="b2" type="split" wit="03">θεου<\/rdg>/);
	assert.match(out, /<f name="connectivity"><numeric value="4"\/><\/f>/);
	assert.match(out, /<arc from="a" to="b1" type="substantive"\/>/);
	assert.match(out, /<arc from="b1" to="b2" type="orthographic"\/>/);
	assert.doesNotMatch(out, /<arc from="a" to="b2"/);
});

test('classifyTransition applies the deterministic rdgai-style rules and names the full taxonomy', () => {
	assert.deepEqual(T.TRANSITION_TYPES, ['orthographic', 'omission', 'addition', 'transposition', 'substitution', 'harmonization', 'scribal-error', 'substantive']);
	// accents and case only
	assert.equal(T.classifyTransition('λόγος', 'λογος'), 'orthographic');
	assert.equal(T.classifyTransition('ΛΟΓΟΣ', 'λογος'), 'orthographic');
	assert.equal(T.classifyTransition('same text', 'same  text'), 'orthographic');
	// emptied or supplied readings
	assert.equal(T.classifyTransition('x y', ''), 'omission');
	assert.equal(T.classifyTransition('', 'x'), 'addition');
	// the same words, another order
	assert.equal(T.classifyTransition('ἐν ἀρχῇ ἦν', 'ἦν ἐν ἀρχῇ'), 'transposition');
	// anything else is left substantive for an editor or a model
	assert.equal(T.classifyTransition('θεός', 'κύριος'), 'substantive');
	assert.equal(T.classifyTransition('υἱοῦ θεοῦ', 'θεοῦ'), 'substantive');
});

test('typed arcs round-trip: the local-stemma note form and <arc> @type/@cert survive parseApps and openCbgmExport', () => {
	const noted = `<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><app n="1"><lem wit="#A">x y</lem><rdg wit="#B"></rdg><note type="local-stemma">a → b [omission]; connectivity 4</note></app>`;
	const d = T.parseApps(noted);
	assert.deepEqual(d.apps[0].localStemma, { arcs: [{ from: 'a', to: 'b', type: 'omission' }], connectivity: '4' });
	const out = T.openCbgmExport(noted);
	assert.match(out, /<arc from="a" to="b" type="omission"\/>/);
	assert.match(out, /<f name="connectivity"><numeric value="4"\/><\/f>/);
	// an <arc> in a graph note keeps its @cert as well as its @type
	const graphed = `<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><app n="1"><lem wit="#A">x y</lem><rdg wit="#B">x</rdg><note><graph type="directed"><node n="a"/><node n="b"/><arc from="a" to="b" type="omission" cert="low"/></graph></note></app>`;
	assert.match(T.openCbgmExport(graphed), /<arc from="a" to="b" type="omission" cert="low"\/>/);
	// and a typed arc in imported open-cbgm TEI lands in the note form, typed on the way back out
	const tei = `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><sourceDesc><listWit><witness n="A"/><witness n="02"/></listWit></sourceDesc></fileDesc></teiHeader><text><body><ab n="Mk1:1"><app n="Mk1:1U1"><rdg n="a" wit="A">x y</rdg><rdg n="b" wit="02">x</rdg><note><graph type="directed"><node n="a"/><node n="b"/><arc from="a" to="b" type="omission"/></graph></note></app></ab></body></text></TEI>`;
	const imp = T.readITSEE(tei);
	assert.match(imp.xml, /<note type="local-stemma">a → b \[omission\]<\/note>/);
	assert.match(T.openCbgmExport(imp.xml), /<arc from="a" to="b" type="omission"\/>/);
});

test('teiphyExport groups witnesses by reading, types each transition, records lacunae and typed arcs', () => {
	const out = T.teiphyExport(XML, { title: 'Jn' });
	const doc = new DOMParser().parseFromString(out, 'application/xml');
	assert.equal(doc.getElementsByTagName('app').length, 3);
	assert.equal(doc.getElementsByTagName('parsererror').length, 0);
	// witnesses by xml:id, the siglum as abbr
	assert.match(out, /<witness xml:id="S"><abbr>01<\/abbr><\/witness>/);
	// the lemma's witnesses grouped on the lem; readings typed by transition
	assert.match(out, /<lem wit="#this #B">ἀρχῇ<\/lem>/);
	assert.match(out, /<rdg type="orthographic" wit="#S">αρχη<\/rdg>/);
	// the empty reading is an omission shared by both its witnesses, grouped on one rdg
	assert.match(out, /<rdg type="omission" wit="#B #S"\/>/);
	assert.match(out, /<rdg type="substantive" wit="#B">αυτος<\/rdg>/);
	// C is lacunose in the first unit only: one witDetail, none in the others
	assert.equal((out.match(/<witDetail type="lac" wit="#C"\/>/g) || []).length, 1);
	// typed local-stemma graphs
	assert.match(out, /<graph type="directed">/);
	assert.match(out, /<arc from="a" to="b" type="orthographic"\/>/);
	assert.match(out, /<arc from="a" to="b" type="omission"\/>/);
	// no units, no export
	assert.equal(T.teiphyExport('<p>nothing here</p>'), '');
});

test('localStemmaDOT draws clustered units with transition-labelled edges and split nodes filled', () => {
	const one = T.localStemmaDOT(XML, 'Jn 1:1/2');
	assert.match(one, /^digraph "local-stemma" \{/);
	assert.match(one, /label="Jn 1:1\/2"/);
	assert.match(one, /"u0_a" -> "u0_b" \[label="omission"\];/);
	assert.match(one, /label="b \(om\.\)"/);
	const all = T.localStemmaDOT(XML);
	assert.equal((all.match(/subgraph cluster_/g) || []).length, 3);
	assert.match(all, /label="orthographic"/);
	assert.match(all, /label="substantive"/);
	// by position, and an unknown unit draws nothing
	assert.match(T.localStemmaDOT(XML, 0), /label="Jn 1:1\/1"/);
	assert.equal(T.localStemmaDOT(XML, 'Jn 9:9'), '');
	// a split attestation's node is filled
	const splitXml = `<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><app n="1"><lem wit="#A">θεου</lem><rdg wit="#B" type="split">θεου</rdg></app>`;
	assert.match(T.localStemmaDOT(splitXml), /"u0_b" \[label="b: θεου", style="filled"\];/);
});

test('identical readings marked split or orthographic are intentional, not collisions', () => {
	const splitXml = `<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><app n="1"><lem wit="#A">θεου</lem><rdg wit="#B" type="split">θεου</rdg></app>`;
	assert.deepEqual(T.checkApparatus(splitXml).identical, []);
	const grpXml = `<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><app n="1"><lem wit="#A">x</lem><rdgGrp type="orthographic"><rdg wit="#B">x</rdg></rdgGrp></app>`;
	assert.deepEqual(T.checkApparatus(grpXml).identical, []);
	// and the edition check then raises no identical_readings warning for the split unit
	const P = T3ED.newProject({ witness: 'A', section: 'Mk 1' });
	const got = T3ED.check(P, 'apparatus', { WORK: `<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit>` + splitXml.match(/<app[\s\S]*<\/app>/)[0], STATUS: 'done' }).map(k => k.code);
	assert.ok(!got.includes('identical_readings'), got.join(' '));
});
