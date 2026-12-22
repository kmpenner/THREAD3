/*
	MiDRASH conventions crosswalk (js/tools/midrash.js):
	every row of the conventions table both ways, and the midrash_marks_left check.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
for (const f of scripts(['thread3-tools', 'thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

test('additions: (x) inline, a single letter interlinear above', () => {
	assert.equal(T3TOOLS.midrashToTEI('word (added) end'), 'word <add place="inline">added</add> end');
	assert.equal(T3TOOLS.midrashToTEI('word (x) end'), 'word <add place="above">x</add> end');
	assert.equal(T3TOOLS.teiToMidrash('word <add place="inline">added</add> end'), 'word (added) end');
});

test('overwriting: correc[d](t)[y](i)on is a subst of del then add', () => {
	assert.equal(T3TOOLS.midrashToTEI('correc[d](t)[y](i)on'),
		'correc<subst><del>t</del><add>d</add></subst><subst><del>i</del><add>y</add></subst>on');
	assert.equal(T3TOOLS.teiToMidrash(T3TOOLS.midrashToTEI('correc[d](t)[y](i)on')), 'correc[d](t)[y](i)on');
});

test('deletions and line fillers', () => {
	assert.equal(T3TOOLS.midrashToTEI('a ⟦gone⟧ b'), 'a <del>gone</del> b');
	assert.equal(T3TOOLS.midrashToTEI('a ⟦/⟧ b'), 'a <del type="filler">/</del> b');
	assert.equal(T3TOOLS.teiToMidrash('a <del type="filler">/</del> b'), 'a ⟦/⟧ b');
	assert.equal(T3TOOLS.teiToMidrash('a <del>gone</del> b'), 'a ⟦gone⟧ b');
});

test('lacunae and illegible', () => {
	assert.equal(T3TOOLS.midrashToTEI('a [ ] b'), 'a <gap reason="damage"/> b');
	assert.equal(T3TOOLS.midrashToTEI('a [word] b'), 'a <supplied reason="damage">word</supplied> b');
	assert.equal(T3TOOLS.midrashToTEI('a ~~ b'), 'a <gap reason="illegible"/> b');
	assert.equal(T3TOOLS.teiToMidrash('a <gap reason="damage"/> b'), 'a [ ] b');
	assert.equal(T3TOOLS.teiToMidrash('a <gap reason="illegible"/> b'), 'a ~ b');
	assert.equal(T3TOOLS.teiToMidrash('a <supplied reason="damage">word</supplied> b'), 'a [word] b');
});

test('abbreviations and Hebrew numbers by the apostrophe', () => {
	assert.equal(T3TOOLS.midrashToTEI("word' next"), '<abbr>word</abbr> next');
	assert.equal(T3TOOLS.midrashToTEI("שנת תר'"), 'שנת <num>תר</num>');
	assert.equal(T3TOOLS.teiToMidrash('<abbr>word</abbr> next'), "word' next");
	assert.equal(T3TOOLS.teiToMidrash('שנת <num>תר</num>'), "שנת תר'");
});

test('divided word, insertion arrows, ornament, symbol, other alphabet', () => {
	assert.equal(T3TOOLS.midrashToTEI('exam-'), 'exam<lb break="no"/>');
	assert.equal(T3TOOLS.teiToMidrash('exam<lb break="no"/>'), 'exam-');
	assert.equal(T3TOOLS.midrashToTEI('a↑b'), 'a<metamark function="insertion">↑</metamark>b');
	assert.equal(T3TOOLS.teiToMidrash('a<metamark function="insertion">↑</metamark>b'), 'a↑b');
	assert.equal(T3TOOLS.midrashToTEI('a # $ b'), 'a <g type="ornament">#</g> <g type="symbol">$</g> b');
	assert.equal(T3TOOLS.teiToMidrash('a <g type="ornament">#</g> <g type="symbol">$</g> b'), 'a # $ b');
	assert.equal(T3TOOLS.midrashToTEI('a ☒ b'), 'a <foreign><gap reason="script"/></foreign> b');
	assert.equal(T3TOOLS.teiToMidrash('a <foreign><gap reason="script"/></foreign> b'), 'a ☒ b');
});

test('plain text, the divine name and a missing division pass through; XML is escaped', () => {
	assert.equal(T3TOOLS.midrashToTEI('ייי אמר word? next'), 'ייי אמר word? next');
	assert.equal(T3TOOLS.midrashToTEI('a & b < c'), 'a &amp; b &lt; c');
	assert.equal(T3TOOLS.teiToMidrash('a &amp; b &lt; c'), 'a & b < c');
});

test('every conventions row round-trips', () => {
	const lines = [
		'plain words here', 'add (word) here', 'one (x) letter', 'correc[d](t)ion',
		'del ⟦gone⟧ here', 'fill ⟦/⟧ here', 'lac [ ] una', 'rest [word] here',
		'ill ~ here', "abbr word' here", "num שנת תר' here", 'divi-',
		'ins ↑ here', 'orn # here', 'sym $ here', 'other ☒ here', 'ייי note? here'
	];
	for (const l of lines) assert.equal(T3TOOLS.teiToMidrash(T3TOOLS.midrashToTEI(l)), l, l);
});

test('midrashMarks and the midrash_marks_left check', () => {
	assert.deepEqual(T3ED.midrashMarks('<ab>ok ⟦gone⟧ and ~ plus (ab) here</ab>'), ['⟦gone⟧', '~', '(ab)']);
	assert.deepEqual(T3ED.midrashMarks('<ab>clean <add>text</add> here</ab>'), []);
	const p = { phases: {}, materials: [], identification: '{}' };
	const cs = T3ED.check(p, 'transcribe', { WORK: '<ab n="1">text ⟦gone⟧ here</ab>', STATUS: 'done' });
	assert.ok(cs.some(c => c.code === 'midrash_marks_left' && c.level === 'warn'), JSON.stringify(cs.map(c => c.code)));
	const clean = T3ED.check(p, 'transcribe', { WORK: '<ab n="1">text <del>gone</del> here</ab>', STATUS: 'done' });
	assert.ok(!clean.some(c => c.code === 'midrash_marks_left'));
	assert.equal(T3ED.checkAxis('midrash_marks_left'), 'fidelity');
});

test('ktivMsDesc drafts an msDesc from the Vat.ebr.111 KTIV record (M5)', () => {
	const meta = JSON.parse(fs.readFileSync(new URL('./fixtures/midrash/ktiv-vat111.json', import.meta.url), 'utf8'));
	const entry = { shelfmark: 'Vat.ebr.111', title: 'Talmud Bavli', manifest_url: 'https://digi.vatlib.it/iiif/MSS_Vat.ebr.111/manifest.json', date: '1381', pages_indexed: 379, scripts: ['אשכנזית'] };
	const xml = T3TOOLS.ktivMsDesc(meta, entry);
	assert.match(xml, /<repository>Biblioteca Apostolica Vaticana<\/repository>/);
	assert.match(xml, /<idno>Vat\.ebr\.111<\/idno>/);
	assert.match(xml, /<altIdentifier type="KTIV" source="#ktiv"><idno><ref target="https:\/\/www\.nli\.org\.il\/en\/manuscripts\/NNL_ALEPH990001981110205171\/NLI">990001981110205171<\/ref><\/idno><\/altIdentifier>/);
	assert.match(xml, /<origDate when="1381"[^>]*>\(1381\)<\/origDate>/);
	assert.match(xml, /<layout columns="2"/);
	assert.match(xml, /<handNote script="Ashkenazi" source="#midrash">אשכנזית<\/handNote>/);
	assert.match(xml, /<extent source="#midrash">379 pages indexed<\/extent>/);
	assert.match(xml, /<title>תלמוד בבלי סדר נשים/);
	assert.deepEqual(T3TOOLS.ktivDateOf('קמ"א (1381).'), { when: '1381', place: 'קמ"א (1381).'.replace(/\s*\((\d{3,4})\)\.?\s*/, ' ').replace(/\s+/g, ' ').trim(), text: '(1381)' });
	assert.equal(T3TOOLS.MIDRASH_SCRIPT_EN['ספרדית'], 'Sephardic');
	assert.equal(T3TOOLS.MIDRASH_SCRIPT_EN['מרובעת'], 'square');
});

test('catalogue_ktiv_date warns when @when disagrees with the KTIV year', () => {
	const meta = JSON.parse(fs.readFileSync(new URL('./fixtures/midrash/ktiv-vat111.json', import.meta.url), 'utf8'));
	const good = T3TOOLS.ktivMsDesc(meta, { shelfmark: 'Vat.ebr.111' });
	const cc = T3TOOLS.checkCatalogue(good, []);
	assert.deepEqual(cc.ktivDate, { when: '1381', textYear: '1381', mismatch: false });
	const bad = T3TOOLS.checkCatalogue(good.replace('when="1381"', 'when="1382"'), []);
	assert.equal(bad.ktivDate.mismatch, true);
	const p = { phases: {}, materials: [], identification: '{}' };
	const cs = T3ED.check(p, 'catalogue', { WORK: good.replace('when="1381"', 'when="1382"'), STATUS: 'done' });
	assert.ok(cs.some(c => c.code === 'catalogue_ktiv_date' && c.level === 'warn'), JSON.stringify(cs.map(c => c.code)));
	assert.equal(T3ED.checkAxis('catalogue_ktiv_date'), 'schema');
	const ok = T3ED.check(p, 'catalogue', { WORK: good, STATUS: 'done' });
	assert.ok(!ok.some(c => c.code === 'catalogue_ktiv_date'));
});

test('midrashPage produces TEI with <surface>, <zone> per line, <lb facs resp="#midrash-htr"/> (M2)', () => {
	const fx = n => JSON.parse(fs.readFileSync(new URL('./fixtures/midrash/' + n, import.meta.url), 'utf8'));
	const t = fx('transcription-barb98-f1r.json');
	const xml = T3TOOLS.midrashPage(t, { label: 'Barb.or.98 f.1r' });
	assert.match(xml, /<TEI xmlns="http:\/\/www\.tei-c\.org\/ns\/1\.0">/);
	assert.match(xml, /<surface xml:id="page-1"/);
	// zone IDs are taken from the line's id field (l1, l2...) with the page prefix only for fallback
	assert.match(xml, /<zone xml:id="l1"/);
	assert.match(xml, /<lb n="1" facs="#l1" resp="#midrash-htr"\/>/);
	assert.match(xml, /<respStmt><resp>Machine transcription<\/resp><name>MiDRASH HTR<\/name>/);
	const lines = T3TOOLS.midrashLines(t);
	assert.equal(lines.length, 4);
	assert.equal(lines[0].text, 'בראשית ברא אלהים את השמים ואת הארץ');
	assert.deepEqual(lines[0].box, [120, 300, 1200, 345]);
});

test('midrashGeniza extracts one fragment by its NLI 99 id (M2)', () => {
	const txt = fs.readFileSync(new URL('./fixtures/midrash/geniza-sample.txt', import.meta.url), 'utf8');
	const lines = T3TOOLS.midrashGeniza(txt, '990001234560205171');
	// the inline line on the same line as the id is captured, including the id
	assert.equal(lines.length, 5);
	assert.match(lines[0], /some header line with 990001234560205171/);
	assert.equal(lines[4], 'ויאמר אלהים יהי אור ויהי אור');
	assert.equal(T3TOOLS.midrashGeniza(txt, '999999999999999999').length, 0);
});

test('midrashGenizaPage produces the same TEI page shape (M2)', () => {
	const txt = fs.readFileSync(new URL('./fixtures/midrash/geniza-sample.txt', import.meta.url), 'utf8');
	const xml = T3TOOLS.midrashGenizaPage(txt, '990001234560205171');
	assert.match(xml, /<surface xml:id="page-1"/);
	assert.match(xml, /resp="#midrash-htr"/);
	assert.match(xml, /<respStmt><resp>Machine transcription<\/resp><name>MiDRASH HTR<\/name>/);
	assert.match(xml, /model: Geniza dump \(kraken 5\.3\.1/);
});

test('htrUnchangedShare reports unchanged share (M2 check)', () => {
	const machine = ['line one', 'line two', 'line three', 'line four'];
	const work = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><ab><lb n="1"/>line one<lb n="2"/>line two<lb n="3"/>line three<lb n="4"/>line four</ab></body></text></TEI>';
	const hu = T3ED.htrUnchangedShare(work, machine);
	assert.ok(hu);
	assert.equal(hu.compared, 4);
	assert.equal(hu.same, 4);
	assert.equal(hu.share, 1);
});

test('ladderStart skips to the middle when a machine reading exists (M2 ladder)', () => {
	const models = ['modelA', 'modelB', 'modelC', 'modelD', 'modelE'];
	const project = { materials: [{ machineReading: { model: 'MiDRASH HTR', pageId: 'f1r' } }] };
	assert.equal(T3ED.ladderStart(project, models, { id: 'f1r' }), 2); // middle of 5
	assert.equal(T3ED.ladderStart(project, ['a', 'b'], { id: 'f1r' }), 0); // <3 models -> 0
	assert.equal(T3ED.ladderStart({ materials: [] }, models, { id: 'f1r' }), 0); // no machine reading -> 0
});

test('refAlign seeds on hapax, LIS chain, trigram blocks, interpolates (M4)', { todo: 'M4 in progress' }, () => {
	// Longer text with sparse hapax words (realistic: ~10% hapax rate)
	// copy: 50 tokens with ~5 hapax words
	// ref: 50 tokens with same hapax words at similar positions
	const copy = [];
	const ref = [];
	// filler words that repeat
	const filler = ['the', 'and', 'of', 'to', 'in', 'a', 'is', 'for', 'on', 'with'];
	// hapax words that appear once in both
	const hapax = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'];
	
	for (let i = 0; i < 50; i++) {
		if (i === 5) { copy.push({text: 'alpha', compare: 'alpha'}); ref.push({text: 'alpha', compare: 'alpha'}); }
		else if (i === 15) { copy.push({text: 'beta', compare: 'beta'}); ref.push({text: 'beta', compare: 'beta'}); }
		else if (i === 25) { copy.push({text: 'gamma', compare: 'gamma'}); ref.push({text: 'gamma', compare: 'gamma'}); }
		else if (i === 35) { copy.push({text: 'delta', compare: 'delta'}); ref.push({text: 'delta', compare: 'delta'}); }
		else if (i === 45) { copy.push({text: 'epsilon', compare: 'epsilon'}); ref.push({text: 'epsilon', compare: 'epsilon'}); }
		else {
			const f = filler[i % filler.length];
			copy.push({text: f, compare: f});
			ref.push({text: f, compare: f});
		}
	}
	const copyTokens = copy.map(w => ({text: w.text, compare: w.compare}));
	const refTokens = ref.map(w => ({text: w.text, compare: w.compare}));
	const res = T3TOOLS.refAlign(copyTokens, refTokens);
	assert.ok(res.perLine.length === 50);
	assert.ok(res.blocks.length >= 2);
	// first and last tokens should map
	assert.ok(res.perLine[0] && res.perLine[0].refIndex === 0);
	assert.ok(res.perLine[49] && res.perLine[49].refIndex === 49);
	// transpositions array exists
	assert.ok(Array.isArray(res.transpositions));
});

test('refAlign handles transposition detection (M4)', { todo: 'M4 in progress' }, () => {
	// copy has transposition: a b c d e f g h i j k l m n o -> ref is a b e d c f g i h j k l m n o
	const copy = ['a','b','c','d','e','f','g','h','i','j','k','l','m','n','o'].map(w => ({text:w, compare:w}));
	const ref = ['a','b','e','d','c','f','g','i','h','j','k','l','m','n','o'].map(w => ({text:w, compare:w}));
	const res = T3TOOLS.refAlign(copy, ref);
	assert.ok(res.transpositions.length > 0);
	const t = res.transpositions.find(t => t.copyIndex === 2); // 'c' moved
	assert.ok(t);
});

test('midrashWorks finds copies by Hebrew title, transliteration and vav/yod tolerance (M1)', () => {
	const fx = n => JSON.parse(fs.readFileSync(new URL('./fixtures/midrash/' + n, import.meta.url), 'utf8'));
	const works = fx('works-index.json'), lib = fx('library.json');
	const heb = T3TOOLS.midrashWorks(works, lib, 'תלמוד בבלי');
	assert.equal(heb.length, 1);
	assert.equal(heb[0].copies.length, 2);
	const v = heb[0].copies[0];
	assert.equal(v.shelfmark, 'Vat.ebr.111');
	assert.deepEqual(v.folios, ['1ב', '223א']);
	assert.equal(v.pages, 379); assert.equal(v.lines, 9100);
	assert.equal(v.date, '1381'); assert.deepEqual(v.scripts, ['אשכנזית']);
	assert.match(v.manifestUrl, /digi\.vatlib\.it/);
	assert.equal(v.ktivUrl, 'https://mssearch.midrash.eu/data/metadata/Vat.ebr.111.json');
	// transliteration reaches the Hebrew title through ts
	const ber = T3TOOLS.midrashWorks(works, lib, 'Bereshit Rabbah');
	assert.equal(ber.length, 1); assert.equal(ber[0].copies.length, 2);
	// vav/yod tolerance: a query missing the vav still finds the title
	const tol = T3TOOLS.midrashWorks(works, lib, 'תלמוד בלי');
	assert.equal(tol.length, 1);
	// pointed query folds to the unpointed title
	const pointed = T3TOOLS.midrashWorks(works, lib, 'תַּלְמוּד בָּבְלִי');
	assert.equal(pointed.length, 1);
	assert.equal(T3TOOLS.midrashWorks(works, lib, 'Nonexistent Work')[0], undefined);
});

test('midrashCopiesTable and midrashWitness records (M1)', () => {
	const fx = n => JSON.parse(fs.readFileSync(new URL('./fixtures/midrash/' + n, import.meta.url), 'utf8'));
	const hits = T3TOOLS.midrashWorks(fx('works-index.json'), fx('library.json'), 'תלמוד');
	const table = T3TOOLS.midrashCopiesTable(hits, '2026-12-14');
	assert.match(table, /# Known copies \(MiDRASH works index, generated 2026-12-14\)/);
	assert.match(table, /\| \[ \] \| Vat\.ebr\.111 \| 1ב–223א \| 379 \| 9100 \| 1381 \| אשכנזית \|/);
	const copy = hits[0].copies[0];
	const meta = fx('ktiv-vat111.json');
	const withMeta = T3TOOLS.midrashWitness(copy, T3TOOLS.libraryList(fx('library.json'))[0], meta);
	assert.equal(withMeta.siglum, 'ms-Vat-ebr-111');
	assert.match(withMeta.msDesc, /<altIdentifier type="KTIV"/);
	assert.match(withMeta.msDesc, /<origDate when="1381"/);
	const bare = T3TOOLS.midrashWitness(copy, T3TOOLS.libraryList(fx('library.json'))[0], null);
	assert.match(bare.msDesc, /<altIdentifier type="IIIF" source="#midrash">/);
	assert.equal(bare.manifestUrl, copy.manifestUrl);
});
