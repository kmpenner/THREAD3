/*
	Lessons from papyri.info's Leiden+ and from saga-scribe: an editor who
	types the sigla of a printed edition gets EpiDoc TEI, and a draft that
	still holds them is flagged with a one-step conversion.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.DOMParser = DOMParser;
globalThis.window = globalThis;
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED } = globalThis;
const L = T3ED.leidenToTEI;

test('lost letters: restored, doubtfully restored, and gaps of known and unknown extent', () => {
	assert.equal(L('ἐν [ἀρχῇ] ἦν ὁ [λό]γος'), 'ἐν <supplied reason="lost">ἀρχῇ</supplied> ἦν ὁ <supplied reason="lost">λό</supplied>γος');
	assert.equal(L('[θεοῦ?]'), '<supplied reason="lost" cert="low">θεοῦ</supplied>');
	assert.equal(L('[.3]'), '<gap reason="lost" quantity="3" unit="character"/>');
	assert.equal(L('[...]'), '<gap reason="lost" quantity="3" unit="character"/>');
	assert.equal(L('[ca.5]'), '<gap reason="lost" quantity="5" precision="low" unit="character"/>');
	for (const x of ['[---]', '[-]', '[?]', '[]', '[…]', '[.?]']) assert.equal(L(x), '<gap reason="lost" extent="unknown" unit="character"/>', x);
	// letters restored on either side of a gap
	assert.equal(L('[καὶ .2 θεοῦ]'), '<supplied reason="lost">καὶ</supplied> <gap reason="lost" quantity="2" unit="character"/> <supplied reason="lost">θεοῦ</supplied>');
});

test('remarks in brackets become gaps with their extent', () => {
	assert.equal(L('[illegible]'), '<gap reason="illegible" extent="unknown" unit="character"/>');
	assert.equal(L('[lacuna 2 words]'), '<gap reason="lost" quantity="2" unit="word"/>');
	assert.equal(L('[illegible ca. 4 letters]'), '<gap reason="illegible" quantity="4" precision="low" unit="character"/>');
	assert.equal(L('[two lines lost]'), '<gap reason="lost" quantity="2" unit="line"/>');
	assert.equal(L('[damaged 2-3 letters]'), '<gap reason="lost" atLeast="2" atMost="3" unit="character"/>');
	assert.equal(L('[erased 3 letters]'), '<del rend="erasure"><gap reason="illegible" quantity="3" unit="character"/></del>');
});

test('erasures, omissions, surplus, additions, expansions, blank space and illegible letters', () => {
	assert.equal(L('〚ἔγραψα〛'), '<del rend="erasure">ἔγραψα</del>');
	assert.equal(L('[[καὶ [τ]ὸν]]'), '<del rend="erasure">καὶ <supplied reason="lost">τ</supplied>ὸν</del>');
	assert.equal(L('〚.3〛'), '<del rend="erasure"><gap reason="illegible" quantity="3" unit="character"/></del>');
	assert.equal(L('<ὁ> <λόγος?>'), '<supplied reason="omitted">ὁ</supplied> <supplied reason="omitted" cert="low">λόγος</supplied>');
	assert.equal(L('{καὶ}'), '<surplus>καὶ</surplus>');
	assert.equal(L('\\ἄνω/ /κάτω\\'), '<add place="above">ἄνω</add> <add place="below">κάτω</add>');
	assert.equal(L('κ(ύριο)ς θ(εο)ῦ (nothing)'), '<expan>κ<ex>ύριο</ex>ς</expan> <expan>θ<ex>εο</ex>ῦ</expan> (nothing)');
	assert.equal(L('a vac.3 b vacat c vac.? d'), 'a <space quantity="3" unit="character"/> b <space extent="unknown" unit="character"/> c <space extent="unknown" unit="character"/> d');
	assert.equal(L('a .3 b .? c 1.3'), 'a <gap reason="illegible" quantity="3" unit="character"/> b <gap reason="illegible" extent="unknown" unit="character"/> c 1.3');
});

test('an underdot marks a doubtful letter; precomposed consonants of a transliteration are left alone', () => {
	assert.equal(L('λο\u0323γ\u0323ος'), 'λ<unclear>ογ</unclear>ος');
	assert.equal(L('ạβγ'), '<unclear>a</unclear>βγ');
	assert.equal(L('ḥesed ṭob'), 'ḥesed ṭob');
	// the DJD dot and circlet only on request: in the Masoretic text they are real marks
	assert.equal(L('ש\u05C4לום'), 'ש\u05C4לום');
	assert.equal(L('ש\u05C4לום ש\u05AFלום', { djd: true }), '<unclear>ש</unclear>לום <unclear cert="low">ש</unclear>לום');
});

test('numbered lines become <lb n>, only when every line is numbered in turn', () => {
	assert.equal(L('1. first\n2. second [line]\n3. third'), '<lb n="1"/>first\n<lb n="2"/>second <supplied reason="lost">line</supplied>\n<lb n="3"/>third');
	assert.equal(L('1. first\n3. third'), '1. first\n3. third');
	assert.equal(L('1. only one line'), '1. only one line');
	assert.equal(L('<lb n="1"/>1. first\n2. second'), '<lb n="1"/>1. first\n2. second', 'a draft that has <lb> already is not renumbered');
});

test('markup, notes, comments and attributes already in the draft are left as they are', () => {
	const x = '<ab n="1:1"><lb n="1"/>ἐν <hi rend="sup">ἀρχῇ</hi> <note>see [Smith] 1990, κ(ύριο)ς</note><!-- [x] --> λόγος</ab>';
	assert.equal(L(x), x);
	// <lb> left unclosed and a tag closed later are markup, not an omission
	assert.equal(L('<p>a<lb>b</p>'), '<p>a<lb>b</p>');
	assert.equal(L('<foo>x</foo>'), '<foo>x</foo>');
	// stray & < > are escaped, entities kept
	assert.equal(L('a & b < c > d &amp; e &#x3b1;'), 'a &amp; b &lt; c &gt; d &amp; e &#x3b1;');
});

test('a bracket that crosses a tag is split at it, so the result stays well formed', () => {
	assert.equal(L('<w>λ[ό</w> <w>γ]ος</w>'), '<w>λ<supplied reason="lost">ό</supplied></w> <w><supplied reason="lost">γ</supplied>ος</w>');
	assert.equal(L('<p>a [b</p><p>c] d</p>'), '<p>a <supplied reason="lost">b</supplied></p><p><supplied reason="lost">c</supplied> d</p>');
	// a whole element inside the bracket stays inside the one <supplied>
	assert.equal(L('[a <hi>b</hi> c]'), '<supplied reason="lost">a <hi>b</hi> c</supplied>');
	const big = '<div type="edition"><ab n="1">〚τ[οῦ]〛 κ(ύριο)ς [.2] <w>θ[εοῦ</w> <w>λόγ]ος</w> {καὶ} <ὁ> ε\u0323 vac.2</ab></div>';
	const doc = new DOMParser({ onError: (l, m) => { throw new Error(m); } }).parseFromString(L(big), 'application/xml');
	assert.equal(doc.getElementsByTagName('supplied').length, 4);
});

test('leidenShorthand lists the sigla a draft still holds, leaving remarks to bracket_gap', () => {
	assert.deepEqual(T3ED.leidenShorthand('ἐν [ἀρχῇ] ἦν [illegible] [...] [?] κ(ύριο)ς λο\u0323γος vac.3 .2 {καὶ} <ὁ> 〚ἔγραψα〛 \\ἄνω/'),
		['〚ἔγραψα〛', '[ἀρχῇ]', '{καὶ}', '<ὁ>', '\\ἄνω/', 'vac.3', 'κ(ύριο)ς', '.2', 'λο\u0323γος']);
	assert.deepEqual(T3ED.leidenShorthand('<ab><lb n="1"/>ἐν <supplied reason="lost">ἀρχῇ</supplied> <note>[Smith]</note></ab>'), []);
	assert.deepEqual(T3ED.leidenShorthand('[two lines lost]'), ['[two lines lost]'], 'a remark bracket_gap misses is reported here');
});

test('the leiden_shorthand check fires in Transcribe and Reread, on the fidelity axis', () => {
	const P = T3ED.newProject({ witness: 'P.Test', section: '1' });
	const work = '<div type="edition"><ab n="1">ἐν [ἀρχῇ] ἦν ὁ λόγος [illegible]</ab></div>';
	const got = T3ED.check(P, 'transcribe', { WORK: work, STATUS: 'done' });
	const w = got.find(k => k.code === 'leiden_shorthand');
	assert.ok(w, got.map(k => k.code).join(' '));
	assert.equal(w.level, 'warn');
	assert.match(w.msg, /Leiden sigla written as text: \[ἀρχῇ\]/);
	assert.deepEqual(w.at, [{ label: '[ἀρχῇ]', find: '[ἀρχῇ]' }]);
	assert.ok(got.some(k => k.code === 'bracket_gap'));
	assert.equal(T3ED.checkAxis('leiden_shorthand'), 'fidelity');
	// once converted, neither check fires
	const after = T3ED.check(P, 'transcribe', { WORK: L(work), STATUS: 'done' }).map(k => k.code);
	assert.ok(!after.includes('leiden_shorthand') && !after.includes('bracket_gap'), after.join(' '));
	assert.ok(T3ED.check(P, 'reread', { WORK: work, STATUS: 'done' }).some(k => k.code === 'leiden_shorthand'));
	assert.ok(!T3ED.check(P, 'translate', { WORK: work, STATUS: 'done' }).some(k => k.code === 'leiden_shorthand'));
});

test('in the sample, the check finds only the humanist gloss expanded with parentheses', () => {
	// elsewhere the sample marks expansions with <expan>; the Latin gloss above line 10 kept the printed form
	const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
	for (const s of ['transcribe', 'reread']) assert.deepEqual(T3ED.leidenShorthand(P.phases[s].approved.WORK), ['coccinu(m)', 'vermiculu(m)'], s);
	assert.match(L('<add place="interlinear" xml:lang="la">coccinu(m) · vermiculu(m)</add>'),
		/^<add place="interlinear" xml:lang="la"><expan>coccinu<ex>m<\/ex><\/expan> · <expan>vermiculu<ex>m<\/ex><\/expan><\/add>$/);
	// a gap alone inside an erasure is still wrapped; a bracket holding only a tag is not
	assert.equal(L('〚[.2]〛'), '<del rend="erasure"><gap reason="lost" quantity="2" unit="character"/></del>');
});

/*
	The palette beside the text: saga-scribe and the Leiden+
	editor put the signs an editor cannot type a click away. THREAD3's leads
	with the edition's own sigla and the project's script.
*/
test('the sign palette: the edition’s sigla first, then the project’s script', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's', language: 'Old English' });
	let g = T3ED.signPalette(p);
	assert.equal(g[0].id, 'latin');
	assert.ok(g[0].mine);
	assert.ok(g[0].chars.some(c => c.ch === 'ƿ' && /wynn/.test(c.name)));
	assert.ok(!g.some(x => x.id === 'sigla'));
	const crit = g.find(x => x.id === 'critical').chars.map(c => c.ch);
	for (const ch of ['※', '÷', '⸓', '⸖', '⸔', '⸕', '〚', '〛']) assert.ok(crit.includes(ch), ch);
	const dia = g.find(x => x.id === 'diacritics');
	assert.ok(dia.combining);
	assert.ok(dia.chars.every(c => /^\p{M}$/u.test(c.ch)), 'only combining marks');
	assert.ok(dia.chars.some(c => c.ch === '̣' && /doubtful/.test(c.name)));

	p.baseline = { witnesses: [{ id: 'w0', label: 'A' }, { id: 'w1', label: 'B' }, { id: 'w2', label: 'Bc', of: 'B' }, { id: 'w3', label: 'A' }] };
	p.identification = JSON.stringify({ witness_siglum: { value: 'Q', confidence: 'high' } });
	p.phases.collate = { status: 'approved', cycles: [], approved: { WORK: '<listWit><witness xml:id="Syh">Syro-Hexapla</witness><witness xml:id="B"/></listWit>' } };
	g = T3ED.signPalette(p);
	assert.equal(g[0].id, 'sigla');
	assert.deepEqual(g[0].chars.map(c => c.ch), ['A', 'B', 'Bc', 'Syh', 'Q']);
	assert.match(g[0].chars[2].name, /corrector of B/);
});

test('the sign palette reads the script from the approved text when no language is given', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	p.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<div type="edition"><ab><lb/>ወሶበ ፡ ሞተ ፡ ዮሴፍ ።</ab></div>' } };
	const g = T3ED.signPalette(p);
	assert.equal(g[0].id, 'ethiopic');
	assert.ok(g[0].chars.some(c => c.ch === '፡'));
	// every other script's group is still there, after the shared ones
	assert.deepEqual(g.map(x => x.id).slice(1, 4), ['critical', 'apparatus', 'diacritics']);
	assert.equal(g.length, 9);
});

test('a dot below a Syriac letter is the scribe’s point, not a doubtful letter', () => {
	// men and man, told apart by the dot; hwa with its dot and vowel
	const syr = 'ܡ\u0323ܢ ܡ\u0307ܢ ܗ\u0747ܘ\u0323\u0735ܐ';
	assert.equal(L(syr), syr);
	assert.deepEqual(T3ED.leidenShorthand(syr), []);
	// the other sigla still work around Syriac, and the dot still marks doubt in other scripts
	assert.equal(L('[ܡ\u0323ܢ] λο\u0323γος'), '<supplied reason="lost">ܡ\u0323ܢ</supplied> λ<unclear>ο</unclear>γος');
	assert.equal(L('ש\u0323לום'), '<unclear>ש</unclear>לום');
	assert.deepEqual(T3ED.leidenShorthand(syr + ' λο\u0323γος'), ['λο\u0323γος']);
});
