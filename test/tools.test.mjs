/*
	Tests for the deterministic tools (js/thread3-tools.js), one group per
	phase, on small Greek fixtures. The RELAX NG test runs the vendored
	xmllint-wasm against the bundled tei_all.rng and takes some seconds.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.DOMParser = DOMParser;
globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const phase = (WORK, extra) => ({ status: 'approved', cycles: [], approved: Object.assign({ WORK }, extra) });
const codes = (project, stage, blocks) => T3ED.check(project, stage, blocks);

/* ---- reread ---- */

const FIRST = '<ab><lb n="1"/>ΚΑΘΑΡΟΙΓЄΝЄϹΘЄ<lb n="2"/>ΑΠΟΤΩΝΨΥΧΩΝ<lb n="3"/>ΥΜΩΝΑΠЄΝΑΝ<lb n="4"/>ΤΙΤΩΝΟΦΘΑΛ<lb n="5"/>ΜΩΝΜΟΥ<lb n="6"/><unclear>Π</unclear>ΑΥϹΑϹΘЄ</ab>';
const SECOND = '<ab><lb n="1"/>ΚΑΘΑΡΟΙΓЄΝЄϹΘЄ<note>margin</note><lb n="2"/>ΑΠΟΤⲰΝΨΥΧⲰΝ<lb n="3"/>ΥΜΩΝΑΠЄΝΑΝΤΙ<lb n="4"/>ΤΩΝΟΦΘΑΛ<lb n="5"/>ΜΩΝΜΟΙ<lb n="6"/>ΤΑΥϹΑϹΘЄ</ab>';

test('reread: differing lines are found and sorted into the four kinds', () => {
	const c = T.compareReadings(FIRST, SECOND);
	const kind = Object.fromEntries(c.rows.map(r => [r.n, r.kind]));
	assert.deepEqual(kind, { 2: 'B', 3: 'D', 4: 'D', 5: 'A', 6: 'C' });
	assert.ok(c.cer > 0 && c.cer < 0.1, String(c.cer));
});

test('reread: full line ids in different schemes pair by page, column and line number', () => {
	const a = '<pb n="162r"/><cb n="a"/><lb n="162r.c1.1"/>ወአሜሃ<lb n="162r.c1.2"/>ሞተ<pb n="162v"/><cb n="a"/><lb n="162v.c1.1"/>ዮሴፍ';
	const b = '<pb n="162r"/><cb n="a"/><lb n="162r.a.1"/>ወአሜሃ<lb n="162r.a.2"/>ሞተ<pb n="162v"/><cb n="a"/><lb n="162v.a.1"/>ዮሴፍ';
	const c = T.compareReadings(a, b);
	assert.equal(c.rows.length, 0, JSON.stringify(c.rows));
});

test('reread: lines not discussed in DECISIONS are flagged; smoothing is not', () => {
	const p = T3ED.newProject({});
	p.phases.transcribe = phase(FIRST);
	p.phases.reread.cycles = [{ independent: '=== WORK ===\n' + SECOND + '\n=== STATUS ===\ndone' }];
	const ch = codes(p, 'reread', { WORK: FIRST, DECISIONS: '1. Lines 3–4: division. 2. Line 6: the pi.', STATUS: 'done' });
	const w = ch.find(c => c.code === 'unadjudicated');
	assert.ok(w && /line 5 \(reading\)/.test(w.msg) && !/line 2\b/.test(w.msg), JSON.stringify(ch));
	const pr = T.prompt(p, 'reread', { independent: SECOND });
	assert.match(pr, /line 5 \[A: reading\]/);
});

test('reread: line numbers restart on each page, and a one-page reading is compared with that page only', () => {
	const two = '<pb n="f. 1r"/><lb n="1"/>alpha<lb n="2"/>beta<pb n="f. 1v"/><lb n="1"/>gamma<lb n="2"/>delta';
	const p2 = T.compareReadings(two, '<pb n="1v"/><lb n="1"/>gamma<lb n="2"/>delpa');
	assert.deepEqual(p2.rows.map(r => r.n), ['2']);
	const both = T.compareReadings(two, '<pb n="1r"/><lb n="1"/>alpha<lb n="2"/>beta<pb n="1v"/><lb n="1"/>gamna<lb n="2"/>delta');
	assert.deepEqual(both.rows.map(r => r.n), ['1v.1']);
	const hyph = T.compareReadings(two, '<pb n="1v"/><lb n="1"/>gam<lb break="no"/>ma<lb n="2"/>delta');
	assert.deepEqual(hyph.rows.map(r => r.n), ['1', '2'], 'an unnumbered break is the next line, not a line past the end');
});

/* ---- normalize ---- */

const NORM = '<ab n="1:16"><choice><abbr>Κ̅Ϲ̅</abbr><expan>Κύριος</expan></choice> <choice><orig>ἐλάλησε</orig><reg>ἐλάλησεν</reg></choice> καὶ ἐλάλησε '
	+ '<choice><orig>μίσγουσι</orig><reg>μίσγουσιν</reg></choice> <choice><orig>μίσγουσι</orig><reg>μείγνυσι</reg></choice></ab>';

test('normalize: rules are learnt from the editor\'s decisions, not from inconsistent ones', () => {
	const r = T.learnRules(NORM);
	assert.deepEqual(r.map(x => x.find + ' ' + x.replace), ['^Κ̅Ϲ̅$ Κύριος', '^ἐλάλησε$ ἐλάλησεν']);
	assert.equal(T.learnRules(NORM, r).length, 0, 'no duplicates');
});

test('normalize: inconsistencies, and the ledger\'s precision and recall', () => {
	const inc = T.inconsistencies(NORM).map(i => i.word).sort();
	assert.deepEqual(inc, ['μίσγουσι', 'ἐλάλησε']);
	const sc = T.scoreRules(T.learnRules(NORM), NORM);
	assert.equal(sc.tp, 2);
	assert.equal(sc.fp, 1, 'the unregularised ἐλάλησε');
	assert.equal(sc.fn, 2);
	assert.equal(T.applyRulesText('Κ̅Ϲ̅ ἐλάλησε', [{ find: '^ἐλάλησε$', replace: 'ἐλάλησεν' }]), 'κ̅σ̅ ελαλησεν'.normalize('NFD').replace(/\p{M}/gu, ''));
});

test('normalize: approving a text adds its rules to the ledger, and they reach the prompt', () => {
	const p = T3ED.newProject({});
	p.phases.normalize.cycles = [{ curated: { WORK: '<div><ab n="1:1"><choice><orig>ἐλάλησε</orig><reg>ἐλάλησεν</reg></choice></ab></div>', STATUS: 'done' }, blocks: {} }];
	p.phases.normalize.status = 'active';
	T3ED.approve(p, 'normalize');
	assert.equal(p.rules.length, 1);
	assert.match(T.prompt(p, 'normalize'), /ἐλάλησεν/);
});

/* ---- apparatus ---- */

const COLL = '<listWit><witness xml:id="Q"/><witness xml:id="B"/></listWit><div type="collation">'
	+ '<app n="1:22"><lem wit="#Q">μίσγουσιν</lem><rdg wit="#B" type="orthographic">μίσγουσι</rdg></app>'
	+ '<app n="1:23"><lem wit="#Q">χήρας</lem><rdg wit="#B" type="substantive">χηρῶν</rdg></app></div>';

test('apparatus: built from the collation, orthographic readings grouped', () => {
	const r = T3ED.parseBlocks(T.apparatusFromCollation(COLL));
	assert.match(r.WORK, /<listWit>/);
	assert.match(r.WORK, /<app n="1:23">.*χηρῶν/);
	assert.equal(r.STATUS, 'done');
	const ch = T.checkApparatus(r.WORK);
	assert.deepEqual([ch.undeclared, ch.duplicated, ch.unused], [[], [], []]);
});

test('apparatus: undeclared and doubled witnesses are caught', () => {
	const ch = T.checkApparatus('<listWit><witness xml:id="Q"/><witness xml:id="A"/></listWit><app n="1"><lem wit="#Q #B">x</lem><rdg wit="#B">y</rdg></app><app n="2"><lem wit="#Q">z</lem></app>');
	assert.deepEqual(ch.undeclared, ['B']);
	assert.deepEqual(ch.duplicated, [{ n: '1', wit: 'B' }]);
	assert.deepEqual(ch.empty, ['2']);
	assert.deepEqual(ch.unused, ['A']);
});

/* ---- annotate ---- */

const ANN = '<ab n="1:16"><w lemma="καθαρός" pos="adj" msd="Case=Nom">καθαροὶ</w> <w lemma="γίγνομαι" pos="verb">γένεσθε</w></ab>'
	+ '<ab n="1:17"><w lemma="γίνομαι" pos="verb">γένεσθε</w> <w>μάθετε</w></ab>';

test('annotate: missing and inconsistent lemmas; the lexicon from earlier editions', () => {
	const lex = T.lexiconFrom(['<w lemma="μανθάνω" pos="verb">μάθετε</w><w lemma="γίγνομαι" pos="verb">γένεσθε</w>']);
	const a = T.checkAnnotation(ANN, lex);
	assert.deepEqual(a.missing, ['μάθετε']);
	assert.deepEqual(a.inconsistent[0].lemmas, ['γίγνομαι', 'γίνομαι']);
	assert.deepEqual(a.disagree.map(d => d.lemma), ['γίνομαι']);
	const s = T.scoreAnnotation(ANN, ANN.replace('γίνομαι', 'γίγνομαι'));
	assert.equal(s.lemma, 0.75);
});

test('annotate: CoNLL-U export, one sentence per unit', () => {
	const c = T.conllu(ANN);
	assert.match(c, /# sent_id = 1:16\n# text = καθαροὶ γένεσθε\n1\tκαθαροὶ\tκαθαρός\tADJ\tadj\tCase=Nom/);
	assert.match(c, /2\tμάθετε\t_\t_/);
});

test('annotate: AGLDT treebank export for Arethusa, postags from UD features', () => {
	assert.equal(T.agldtPostag('verb', 'Mood=Imp|Number=Plur|Person=2|Tense=Aor|VerbForm=Fin|Voice=Mid'), 'v2pamm---');
	assert.equal(T.agldtPostag('verb', 'Case=Nom|Gender=Masc|Number=Plur|Tense=Pres|VerbForm=Part|Voice=Act'), 't-pppamn-');
	assert.equal(T.agldtPostag('verb', 'Tense=Past|Aspect=Imp|Mood=Ind|Person=3|Number=Sing|Voice=Act'), 'v3siia---');
	assert.equal(T.agldtPostag('noun', 'n-s---fn-'), 'n-s---fn-');
	assert.equal(T.agldtPostag('', '_'), '---------');
	const x = T.agldt(ANN);
	assert.match(x, /<treebank version="2.1" xml:lang="grc">/);
	assert.match(x, /<sentence id="1" subdoc="1:16">\n    <word id="1" form="καθαροὶ" lemma="καθαρός" postag="a------n-" head="" relation=""\/>/);
	assert.match(x, /<sentence id="2" subdoc="1:17">/);
});

test('annotate: a Flash! Pro deck of forms, parsings, verses and glosses', () => {
	assert.equal(T.parsing('Tense=Aor|VerbForm=Inf|Voice=Act'), 'aorist active infinitive');
	assert.equal(T.parsing('Tense=Past|Aspect=Imp|Mood=Ind|Person=3|Number=Sing|Voice=Act'), 'imperfect active indicative 3rd singular');
	assert.equal(T.parsing('Case=Gen|Gender=Fem|Number=Plur'), 'genitive plural feminine');
	assert.equal(T.parsing('n-s---fn-'), 'n-s---fn-');
	assert.equal(T.parsing('_'), '');
	const work = '<div xml:lang="grc"><pb n="175"/><note place="margin-top"><w lemma="ἐφίστημι" pos="verb" msd="Tense=Aor|VerbForm=Inf|Voice=Act">ἐπιστῆσαί</w></note>'
		+ ANN + '<ab n="1:17"><w lemma="καθαρός" pos="adj" msd="Case=Nom">καθαροὶ</w> <w lemma="καθαρός" pos="adj" msd="Case=Acc">καθαρούς</w> <w>λόγος</w></ab></div>';
	const d = T.flashProDeck(work, { title: 'Isaiah, p. 175', created: 1, glosses: { 'καθαρός': ['clean', 'pure', 'clean'] } });
	assert.equal(d.id, 'thread3_isaiah_p_175');
	assert.equal(d.language, 'Greek');
	assert.equal(d.createdDate, 1);
	const forms = d.cards.filter(c => c.category === 'Forms'), vocab = d.cards.filter(c => c.category === 'Vocabulary');
	assert.equal(forms.length, 5, 'unlemmatized words get no card; καθαροὶ twice is one card; γένεσθε under two lemmas is two');
	const k = forms.find(c => c.front === 'καθαροὶ');
	assert.equal(k.frequency, 2);
	assert.equal(k.refs, '1:16, 1:17');
	assert.equal(k.back, 'καθαρός · adj · nominative');
	assert.deepEqual(k.morph, { case: 'nom' });
	const m = forms.find(c => c.lemma === 'ἐφίστημι');
	assert.equal(m.back, 'ἐφίστημι · verb · aorist active infinitive');
	assert.equal(m.refs, 'margin p. 175');
	assert.deepEqual(m.fb, { timesRight: 0, timesWrong: 0, timesRightSinceWrong: 0, dateLastRight: 946684800000, dateLastWrong: 946684800000 });
	assert.equal(vocab.length, 1);
	assert.equal(vocab[0].front, 'καθαρός');
	assert.equal(vocab[0].back, 'clean; pure');
	assert.equal(vocab[0].frequency, 3);
	assert.deepEqual(d.categories.map(c => c.name), ['Forms', 'Vocabulary']);
	assert.deepEqual(d.bundles.map(b => b.name), ['Adj', 'Verb', 'margin p. 175', '1:16', '1:17']);
	assert.ok(d.cards.every(c => d.bundles.some(b => b.cardIds.includes(c.id))));
	assert.equal(new Set(d.cards.map(c => c.id)).size, d.cards.length);
	assert.ok(d.criteria.some(c => /ORDER BY Frequency DESC LIMIT 50/.test(c.logic)));
	assert.equal(T.flashProDeck('<ab n="1"><w>λόγος</w></ab>').cards.length, 0);
});

/* ---- entities ---- */

test('entities: untagged names, conflicting links, malformed links, the gazetteer', () => {
	const g = T.gazetteerFrom(['<ab n="1"><placeName ref="https://pleiades.stoa.org/places/687917">Σιών</placeName></ab>']);
	const work = '<ab n="1:24">διὰ τοῦτο τάδε λέγει ὁ δεσπότης <persName ref="#god">Κύριος</persName> σαβαωθ ὁ δυνάστης Ἰσραήλ, καὶ Σιὼν '
		+ '<persName ref="https://www.wikidata.org/wiki/Q190">Κύριος</persName> <placeName ref="pleiades 123">Ἱερουσαλήμ</placeName></ab>';
	const e = T.checkEntities(work, g);
	assert.deepEqual(e.untagged, ['Ἰσραήλ']);
	assert.ok(e.known['Σιὼν']);
	assert.deepEqual(e.badRefs, ['pleiades', '123']);
	assert.equal(e.conflicting.length, 1);
	assert.deepEqual(e.wikidata, ['Q190']);
});

test('entities: Wikidata labels, through an injected fetch', async () => {
	const fake = async () => ({ json: async () => ({ entities: { Q190: { labels: { en: { value: 'God' } } }, Q0: { missing: '' } } }) });
	assert.deepEqual(await T.wikidataLabels(['Q190', 'Q0'], fake), { Q190: 'God', Q0: null });
});

/* ---- translate ---- */

test('translate: missing units and a unit out of proportion', () => {
	const src = ['1:16', '1:17', '1:18', '1:19', '1:20', '1:21'].map(n => `<ab n="${n}">${'αβγδε'.repeat(10)}</ab>`).join('');
	const tr = ['1:16', '1:17', '1:18', '1:19', '1:20'].map((n, i) => `<ab n="${n}">${'abcde'.repeat(i === 2 ? 3 : 11)}</ab>`).join('') + '<ab n="1:25">x</ab>';
	const a = T.alignTranslation(src, tr);
	assert.deepEqual(a.missing, ['1:21']);
	assert.deepEqual(a.extra, ['1:25']);
	assert.deepEqual(a.outliers.map(r => r.n), ['1:18']);
});

/* ---- parallels ---- */

test('parallels: shared rare words are found, common ones are not', () => {
	const w = s => s.split(' ');
	const hits = T.reuse([{ ref: '1:18', words: w('καὶ ἐὰν ὦσιν αἱ ἁμαρτίαι ὑμῶν ὡς φοινικοῦν ὡς χιόνα λευκανῶ') }],
		[{ ref: 'Ps 50:9', words: w('ῥαντιεῖς με ὑσσώπῳ καὶ καθαρισθήσομαι πλυνεῖς με καὶ ὑπὲρ χιόνα λευκανθήσομαι') },
		 { ref: 'Dan 7:9', words: w('τὸ ἔνδυμα αὐτοῦ ὡσεὶ χιὼν λευκόν φοινικοῦν ὡς χιόνα') },
		 { ref: 'Gen 1:1', words: w('ἐν ἀρχῇ ἐποίησεν ὁ θεὸς τὸν οὐρανὸν καὶ τὴν γῆν ὑμῶν ὡς') }], { topStop: 0 });
	assert.deepEqual(hits.map(h => h.target), ['Dan 7:9']);
	assert.deepEqual(hits[0].shared.sort(), ['φοινικοῦν', 'χιόνα']);
	assert.ok(T.mentions('<ref cRef="Dan 7:9"/>', 'Dan 7:9'));
	assert.ok(!T.mentions('<ref cRef="Dan 7:19"/>', 'Dan 7:9'));
});

/* ---- assemble ---- */

const DOC = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt>'
	+ '<publicationStmt><p>p</p></publicationStmt><sourceDesc><p>s</p></sourceDesc></fileDesc></teiHeader>'
	+ '<text xml:lang="grc"><body><ab>καθαροὶ <gap/></ab></body></text></TEI>';

test('assemble: Schematron-style rules', () => {
	assert.deepEqual(T.rulesCheck(DOC).map(r => r.rule), ['gap']);
	const bad = DOC.replace('<title>T</title>', '<title/>').replace('<p>s</p>', '<p>s <date when="c. 500">c. 500</date></p>');
	assert.deepEqual(T.rulesCheck(bad).map(r => r.rule).sort(), ['date', 'gap', 'title']);
});

test('assemble: RELAX NG validation against TEI P5', { timeout: 120000 }, async () => {
	const { validateXML } = await import('xmllint-wasm');
	const rng = fs.readFileSync(path.join(ROOT, 'data/schema/tei_all.rng'), 'utf8');
	const ok = await T.validateTEI(validateXML, rng, DOC);
	assert.equal(ok.valid, true, JSON.stringify(ok.errors));
	const bad = await T.validateTEI(validateXML, rng, DOC.replace('<ab>', '<ab><foo/>'));
	assert.equal(bad.valid, false);
	assert.match(bad.errors[0].message, /foo/);
});

test('a phase other than Assemble is validated as a standalone document', { timeout: 120000 }, async () => {
	const { validateXML } = await import('xmllint-wasm');
	const rng = fs.readFileSync(path.join(ROOT, 'data/schema/tei_all.rng'), 'utf8');
	const p = T3ED.newProject({ witness: 'W', section: 'S' });
	const good = '<msDesc><msIdentifier><country>UK</country><settlement>London</settlement><idno>X</idno></msIdentifier></msDesc>';
	assert.equal((await T.validateTEI(validateXML, rng, T3ED.phaseTEI(p, 'catalogue', good))).valid, true);
	const bad = good.replace('<country>UK</country><settlement>London</settlement>', '<settlement>London</settlement><country>UK</country>');
	const v = await T.validateTEI(validateXML, rng, T3ED.phaseTEI(p, 'catalogue', bad));
	assert.equal(v.valid, false);
	v.key = T.docKey(bad) + T3ED.PHASE_TEI_VERSION; p.validations = { catalogue: v };
	assert.ok(T3ED.check(p, 'catalogue', { WORK: bad, STATUS: 'done' }).some(c => c.code === 'tei' && c.level === 'error'));
});

test('an Assemble validation error inside an included stage names that stage', () => {
	const p = T3ED.newProject({ witness: 'W', section: 'S' });
	p.phases.catalogue = { status: 'approved', cycles: [], approved: { WORK: '<msDesc>\n<msContents>\n<l>bad</l>\n</msContents>\n</msDesc>' } };
	const work = '<TEI>\n<teiHeader>\n<sourceDesc>\n<include stage="catalogue"/>\n</sourceDesc>\n</teiHeader>\n<text/>\n</TEI>';
	assert.deepEqual(T3ED.spliceSources(work, p), [{ stage: 'catalogue', from: 4, to: 8 }]);
	const doc = T3ED.splice(work, p);
	assert.equal(doc.split('\n')[5], '<l>bad</l>');
	p.validation = { valid: false, key: T.docKey(doc), errors: [{ line: 6, message: 'Did not expect element l there' }, { line: 5, message: 'element msItem incomplete' }, { line: 10, message: 'other' }] };
	const msg = T3ED.check(p, 'assemble', { WORK: work, STATUS: 'done' }).find(c => c.code === 'tei').msg;
	assert.match(msg, /line 6 \[<l>bad<\/l>\] \(from the approved catalogue output, which contains <l>; reopen catalogue to fix it\): Did not expect element l/);
	assert.match(msg, /line 5 \[<msContents>\] \(in this Assemble draft\): element msItem/, 'the phase is blamed only when its WORK holds the element');
	assert.match(msg, /line 10 \[<\/teiHeader>\] \(in this Assemble draft\): other/);
});

test('spend totals the usage endpoints reported, by phase', () => {
	const p = T3ED.newProject({ witness: 'W', section: 'S' });
	p.phases.orient.cycles = [{ usage: { prompt_tokens: 900, completion_tokens: 100, cost: 0.01 } }, { usage: null }];
	p.phases.plan.cycles = [{ usage: { total_tokens: 2000 } }];
	const sp = T3ED.spend(p);
	assert.equal(sp.calls, 2);
	assert.equal(sp.tokens, 3000);
	assert.equal(sp.priced, 1000, 'only priced calls set the rate');
	assert.ok(Math.abs(sp.cost - 0.01) < 1e-9);
	assert.equal(sp.byPhase.plan.tokens, 2000);
});

test('a prompt estimate counts text and a flat allowance per image', () => {
	const e = T3ED.estimate({ system: 'x'.repeat(300), parts: [{ type: 'text', text: 'y'.repeat(300) }, { type: 'image_url', image_url: { url: 'u' } }] });
	assert.deepEqual(e, { tokens: 200 + 1500, images: 1 });
});

test('parallels search only the editor\'s own materials and projects, not a built-in corpus', async () => {
	const approved = (xml) => ({ status: 'approved', cycles: [], approved: { WORK: xml } });
	const me = T3ED.newProject({ witness: 'MS A', section: 'f. 1r' });
	me.phases.normalize = approved('<ab n="1:18">καὶ ἐὰν ὦσιν αἱ ἁμαρτίαι ὑμῶν ὡς φοινικοῦν ὡς χιόνα λευκανῶ</ab>');
	const other = T3ED.newProject({ title: 'Homily', witness: 'MS H', section: 'f. 9v' });
	other.phases.normalize = approved('<ab n="4:2">ἐὰν ὦσιν αἱ ἁμαρτίαι ὑμῶν ὡς φοινικοῦν ὡς χιόνα λευκανῶ λέγει</ab>');
	const sameVerse = T3ED.newProject({ title: 'MS B', witness: 'MS B', section: 'f. 2r' });
	sameVerse.phases.normalize = approved('<ab n="1:18">καὶ ἐὰν ὦσιν αἱ ἁμαρτίαι ὑμῶν ὡς φοινικοῦν ὡς χιόνα λευκανῶ</ab>');
	const r = await T.gatherReuse(me, [me, other, sameVerse]);
	assert.ok(r.hits.some(h => /Homily/.test(JSON.stringify(h))), JSON.stringify(r.hits));
	assert.ok(!r.hits.some(h => /MS B/.test(JSON.stringify(h))), 'the same verse in another witness is for Collate');
	assert.equal((await T.gatherReuse(me, [me])).hits.length, 0);
});

test('catalogue: required msDesc fields, authority links, and shelfmark against the IIIF manifest', () => {
	const ok = '<msDesc><msIdentifier><settlement>London</settlement><repository ref="https://viaf.org/viaf/138706357">British Library</repository><idno>Cotton MS Vitellius A XV</idno></msIdentifier><msContents/><physDesc/><history><origin><origPlace ref="https://www.geonames.org/2643743">England</origPlace></origin></history></msDesc>';
	const mf = [{ id: 'M1', label: 'Cotton MS Vitellius A XV', metadata: [] }];
	let r = T3TOOLS.checkCatalogue(ok, mf);
	assert.deepEqual(r.missing, []); assert.deepEqual(r.badRefs, []); assert.equal(r.shelf.found, true);
	r = T3TOOLS.checkCatalogue(ok.replace('Vitellius A XV</idno>', 'Vitellius A XIV</idno>').replace('<history>', '<x>').replace('</history>', '</x>').replace('viaf/138706357', 'viaf/BL'), mf);
	assert.deepEqual(r.missing, ['history']); assert.deepEqual(r.badRefs, ['https://viaf.org/viaf/BL']); assert.equal(r.shelf.found, false);
	assert.equal(T3TOOLS.checkCatalogue(ok, []).shelf, null);
});

test('translate: the prompt gives the model the source units and their lengths', () => {
	const p = { tools: {}, phases: { normalize: phase('<div><ab n="1">λούσασθε καθαροὶ</ab><ab n="2">μάθετε</ab></div>') } };
	const t = T.prompt(p, 'translate');
	assert.match(t, /- 1: 15\n- 2: 6$/);
});

test('parallels: multi-channel matching (lemma, quotation, rare/hapax, edit, sound) and genre fusion profiles', () => {
	const w = s => s.split(' ');
	// 1. Lemma channel catches inflected parallels where surface forms differ
	const lemHits = T.reuse(
		[{ ref: '1:1', words: w('arma virumque cano'), lemmas: w('armum vir cano') }],
		[{ ref: 'Luc 1:1', words: w('armis virorum canimus'), lemmas: w('armum vir cano') }],
		{ lang: 'Latin', genre: 'epic poetry', topStop: 0 }
	);
	assert.equal(lemHits.length, 1);
	assert.equal(lemHits[0].profile, 'poetry');
	assert.ok(lemHits[0].channels.includes('lemma'), JSON.stringify(lemHits[0]));
	assert.ok(lemHits[0].channels.includes('quotation'), '3 consecutive matching lemmas fire quotation');

	// 2. Rare/hapax channel catches a single shared rare word (len >= 6, freq === 2)
	const rareHits = T.reuse(
		[{ ref: '1:2', words: w('alpha beta chrysoprasus gamma') }],
		[{ ref: 'Rev 21:20', words: w('delta epsilon chrysoprasus zeta') }],
		{ lang: 'Latin', topStop: 0 }
	);
	assert.equal(rareHits.length, 1);
	assert.ok(rareHits[0].channels.includes('rare'), JSON.stringify(rareHits[0]));

	// 3. Edit-distance channel catches orthographic/itacistic variants
	const editHits = T.reuse(
		[{ ref: '1:3', words: w('φοινικουν χιονα αγιον') }],
		[{ ref: 'T1', words: w('φοινικον χιωνα ετερον') }],
		{ lang: 'Greek', topStop: 0 }
	);
	assert.equal(editHits.length, 1);
	assert.ok(editHits[0].channels.includes('edit'), JSON.stringify(editHits[0]));

	// 4. Genre fusion weights differ between poetry and biblical prose
	assert.equal(T.profileFor('Epic poetry'), 'poetry');
	assert.equal(T.profileFor('Biblical prophecy'), 'biblical');
	assert.ok(T.PROFILES.poetry.sound > T.PROFILES.biblical.sound);
	assert.ok(T.PROFILES.biblical.quotation > T.PROFILES.poetry.quotation);

	// 5. Language-adaptive stoplists filter Latin/English function words
	assert.ok(T.stopFor('Latin').et && T.stopFor('English').the && !T.stopFor('Latin').arma);
});

test('parallels: gatherReuse uses approved Annotate lemmas, cross-lingual Translate routing, and surfaces channels in prompt', async () => {
	const approved = (xml) => ({ status: 'approved', cycles: [], approved: { WORK: xml } });
	const me = T3ED.newProject({ witness: 'MS A', section: 'f. 1r', language: 'Greek', target_language: 'English' });
	me.identification = JSON.stringify({ language: { value: 'Ancient Greek' }, genre: { value: 'Biblical prophecy' } });
	me.phases.annotate = approved('<ab n="1:18"><w lemma="ἁμαρτία">ἁμαρτίαι</w> <w lemma="φοινικοῦς">φοινικοῦν</w> <w lemma="χιών">χιόνα</w></ab>');
	me.phases.translate = approved('<ab n="1:18">Though your crimson transgressions be scarlet, they shall become white as snow</ab>');
	me.materials.push({
		id: 'R1',
		label: 'English commentary',
		text: 'The prophet compares crimson transgressions and scarlet guilt to pure snow.'
	});
	const r = await T.gatherReuse(me, [me]);
	assert.equal(r.profile, 'biblical');
	assert.ok(r.channels.includes('lemma'));
	assert.ok(r.channels.includes('translation'));
	assert.ok(r.hits.some(h => h.crossLingual && /R1/.test(h.target)), JSON.stringify(r.hits));
	me.tools = { reuse: r };
	const pr = T.prompt(me, 'parallels');
	assert.match(pr, /fusion profile: biblical/);
	assert.match(pr, /channels:/);
});

test('parallels: Tesserae v6 CSV/JSON import and optional REST API query', async () => {
	const csv = 'source_tag,target_tag,score,matched_words,channels,target_snippet\n'
		+ 'Isa 1:18,Ps 50:9,8.42,"χίων; λευκαίνω","lemma; sound","ὑπὲρ χιόνα λευκανθήσομαι"\n';
	const fromCsv = T.parseTesseraeResults(csv);
	assert.equal(fromCsv.length, 1);
	assert.equal(fromCsv[0].target, 'Ps 50:9');
	assert.equal(fromCsv[0].score, 8.42);
	assert.deepEqual(fromCsv[0].channels, ['lemma', 'sound']);
	const mat = T.formatTesseraeMaterial(fromCsv, 'results.csv');
	assert.match(mat, /Isa 1:18 ~ Ps 50:9/);
	assert.match(mat, /channels: lemma, sound/);

	let calledUrl = '';
	const fakeFetch = async (url, init) => {
		calledUrl = url;
		return {
			ok: true,
			json: async () => ({
				results: [{ source_tag: '1:18', target_tag: 'Dan 7:9', score: 9.1, matched_words: ['χιών'], channels: ['lemma'] }]
			})
		};
	};
	const apiHits = await T.queryTesserae('https://tesserae.example.org', '<1:18> χιόνα', { language: 'Greek', genre: 'biblical' }, fakeFetch);
	assert.equal(calledUrl, 'https://tesserae.example.org/api/search');
	assert.equal(apiHits.length, 1);
	assert.equal(apiHits[0].target, 'Dan 7:9');
});

test('apparatus: PTA / EpiDoc TEI P5 collation export wraps listWit and app units with parallel-segmentation', () => {
	const coll = '<div type="collation"><listWit><witness xml:id="Q">Marchalianus</witness><witness xml:id="B">Vaticanus</witness></listWit>'
		+ '<app loc="1:23"><lem wit="#Q">κρίσιν</lem><rdg wit="#B" type="substantive">κρίσει</rdg></app></div>';
	const xml = T.ptaCollationExport(coll, { title: 'Isaiah 1:23', lang: 'grc' });
	assert.match(xml, /tei-epidoc\.rng/);
	assert.match(xml, /<variantEncoding method="parallel-segmentation" location="internal"\/>/);
	assert.match(xml, /<witness xml:id="Q">Marchalianus<\/witness>/);
	assert.match(xml, /<app loc="1:23"><lem wit="#Q">κρίσιν<\/lem>/);
	assert.equal(T.ptaCollationExport('<div/>'), '');
});

test('Varians improvements: witness reconstruction and TEI regex/XPath search', () => {
	const coll = '<div type="collation"><listWit><witness xml:id="Q">Q</witness><witness xml:id="B">B</witness></listWit>'
		+ 'καὶ <app loc="1:23"><lem wit="#Q">κρίσιν</lem><rdg wit="#B" type="substantive">κρίσει</rdg></app> χήρας</div>';
	assert.equal(T.reconstructWitness(coll, 'Q'), 'καὶ κρίσιν χήρας');
	assert.equal(T.reconstructWitness(coll, 'B'), 'καὶ κρίσει χήρας');
	assert.equal(T.reconstructWitness(coll, 'A'), 'καὶ κρίσιν χήρας', 'uncited witness falls back to lemma');

	const rx = T3ED.searchTEI(coll, 'κρίσ\\S+', 'regex');
	assert.equal(rx.length, 2);
	const xp = T3ED.searchTEI(coll, "//rdg[@type='substantive']", 'xpath');
	assert.equal(xp.length, 1);
	assert.match(xp[0].match, /κρίσει/);
});
