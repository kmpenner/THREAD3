import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB, T3TOOLS } = globalThis;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8'));
const src = T3ED.alignedSource(sample);
const tr = T3ED.translations(T3ED.approvedWork(sample, 'translate') || '');

describe('Phase 1: hexapla views and bundle', function() {

	it('T3ED.bilingualLexicon pairs 1:1 segs word-by-word and phrase segs by seg text', function() {
		const lex = T3ED.bilingualLexicon(sample);
		assert.ok(lex.entries.length > 50, 'lexicon has entries on the sample: ' + lex.entries.length);
		assert.ok(lex.totalAligned > 100, 'totalAligned counts aligned words: ' + lex.totalAligned);
		const remove = lex.entries.find(e => e.lemma === 'ἀφαιρέω');
		assert.ok(remove, 'ἀφαιρέω entry present');
		assert.deepEqual(remove.targets.map(t => t.form), ['Remove']);
		assert.deepEqual(remove.targets[0].units, ['Isa.1.16b']);
		// phrase seg "#w2 #w3" -> "the evil deeds": both words get the seg text
		const heForms = lex.entries.filter(e => e.lemma === 'ὁ').flatMap(e => e.targets.map(t => t.form));
		assert.ok(heForms.includes('the evil deeds'), 'phrase seg rendering recorded for ὁ: ' + heForms.join(','));
		const sorted = [...lex.entries].sort((a, b) => b.count - a.count);
		assert.equal(lex.entries[0].lemma, sorted[0].lemma, 'entries sorted by frequency descending');
	});

	it('T3ED.alignmentInsights counts POS fan-out and lists unaligned words', function() {
		const ins = T3ED.alignmentInsights(sample);
		const tags = Object.keys(ins.posMatrix);
		assert.ok(tags.length > 10, 'posMatrix keyed by source tag: ' + tags.length);
		let ones = 0, total = 0;
		tags.forEach(t => {
			const m = ins.posMatrix[t];
			['1:1', '1:N', 'N:1', 'N:M', '1:0'].forEach(k => { assert.ok(typeof m[k] === 'number', t + ' has ' + k); total += m[k]; });
			ones += m['1:1'];
		});
		assert.ok(ones > 0, 'some 1:1 alignments counted');
		assert.ok(total > 0);
		assert.ok(Array.isArray(ins.unalignedSource) && Array.isArray(ins.unalignedTarget));
		// every unaligned source word must reflect in the 1:0 column
		const zeroCol = tags.reduce((n, t) => n + ins.posMatrix[t]['1:0'], 0);
		assert.equal(zeroCol, ins.unalignedSource.length);
	});

	it('T3ED.reviewQueue scopes parse items to annotate and gives units/text', function() {
		const rq = T3ED.reviewQueue(sample);
		assert.ok(rq.length > 0, 'sample has unclear readings to triage');
		rq.forEach(x => {
			assert.ok('stage' in x && 'kind' in x && 'cert' in x && 'reason' in x && 'text' in x && 'unit' in x);
			assert.ok(!/reason=/.test(x.text), 'text is the reading, not an attribute: ' + x.text);
			if (x.kind === 'parse') assert.equal(x.stage, 'annotate', 'parse items only from annotate');
		});
		assert.ok(rq.some(x => x.kind === 'reading' && x.stage === 'transcribe'), 'transcribe unclear readings queued');
		const sev = { low: 0, medium: 1, high: 2 };
		for (let i = 1; i < rq.length; i++) assert.ok((sev[rq[i - 1].cert] ?? 0) <= (sev[rq[i].cert] ?? 0), 'sorted by confidence ascending');
	});

	it('T3ED.alignmentMatrix gives per-unit source × target grids with links', function() {
		const mx = T3ED.alignmentMatrix(sample);
		assert.ok(mx.length > 0);
		const first = mx.find(m => m.unit === 'Isa.1.16b');
		assert.ok(first, 'matrix for Isa.1.16b');
		assert.equal(first.source[0], 'ἀφέλετε');
		assert.equal(first.target[0], 'Remove');
		assert.ok(first.links.some(l => l[0] === 0 && l[1] === 0), 'w1 links to target 0');
		assert.ok(first.links.some(l => l[0] === 1 && l[1] === 1) && first.links.some(l => l[0] === 2 && l[1] === 3), 'phrase seg links cartesian');
	});

	it('T3TOOLS.hexaplaExport returns the bundle with caller title/languages and seg links', function() {
		assert.ok(src && tr.length);
		const b = T3TOOLS.hexaplaExport(src, tr[0].xml, { title: 'Isaiah 1', targetLang: tr[0].lang });
		assert.ok(b, 'bundle built');
		assert.ok(b['config.yaml'].includes('source_text: "Isaiah 1"'));
		assert.ok(b['config.yaml'].includes('source_language: "grc"'));
		assert.ok(b['config.yaml'].includes('target_language: "en"'));
		assert.ok(b['source.xml'].startsWith('<TEI'), 'source.xml wrapped in TEI: ' + b['source.xml'].slice(0, 60));
		assert.ok(b['source.xml'].includes('</TEI>'));
		const conllu = b['source.conllu'].split('\n');
		assert.equal(conllu[0], '# newdoc id = Isaiah 1');
		const first = conllu[2].split('\t');
		assert.equal(first[1], 'ἀφέλετε');
		assert.equal(first[2], 'ἀφαιρέω');
		assert.equal(first[5], 'v2pama---', '@msd carried as CoNLL-U features');
		assert.ok(b['links.tsv'].startsWith('source_id\ttarget_id\tcert'));
		assert.ok(b['links.tsv'].includes('s1_16b-w1\tt0\tsure'));
		assert.ok(b['links.tsv'].includes('s1_16b-w2\tt2\tsure') && b['links.tsv'].includes('s1_16b-w3\tt2\tsure'), 'phrase seg links cartesian');
	});

	it('hexaplaExport wraps an edition div whatever its attribute order', function() {
		const s2 = '<div xml:lang="grc" type="edition" subtype="normalized"><ab n="1"><w xml:id="w1" lemma="x" msd="n--">y</w></ab></div>';
		const t2 = '<div type="translation" xml:lang="en"><ab n="1"><seg corresp="#w1">z</seg></ab></div>';
		const b = T3TOOLS.hexaplaExport(s2, t2, {});
		assert.ok(b['source.xml'].startsWith('<TEI'), b['source.xml'].slice(0, 80));
		assert.ok(b['source.xml'].includes('</body></text></TEI>'));
		assert.ok(b['links.tsv'].includes('w1\tt0\tsure'));
	});

	it('T3PUB.lexiconPage generates a searchable page with occurrence units and no fold()', function() {
		const page = T3PUB.lexiconPage(sample, { settings: { title: 'Test Edition' } });
		assert.ok(page, 'lexicon page generated on the sample');
		assert.ok(page.includes('Bilingual Lexicon'));
		assert.ok(page.includes('lexFilter'));
		assert.ok(page.includes('Isa.1.16b'), 'occurrence units shown');
		assert.ok(!page.includes('fold('), 'filter script is self-contained');
		assert.ok(page.includes('Remove'));
	});

	it('T3PUB.insightsPage generates POS matrix, unaligned lists and alignment matrices', function() {
		const page = T3PUB.insightsPage(sample, { settings: { title: 'Test Edition' } });
		assert.ok(page, 'insights page generated on the sample');
		assert.ok(page.includes('POS Correspondence Matrix'));
		assert.ok(page.includes('>verb<'), '@msd v-tags merged under verb');
		assert.ok(page.includes('Unaligned Source Words'));
		assert.ok(page.includes('Alignment Matrices'));
		assert.ok(page.includes('class="amatrix"') && page.includes('class="hit"'), 'matrix grid with linked cells');
		assert.ok(page.includes('Isa.1.16b'));
	});

	it('T3PUB.reviewQueuePage generates filterable table', function() {
		const page = T3PUB.reviewQueuePage(sample, { settings: { title: 'Test Edition' } });
		assert.ok(page);
		assert.ok(page.includes('Review Queue'));
		assert.ok(page.includes('rqStage') && page.includes('rqKind'));
		assert.ok(page.includes('cert-low'));
	});

	it('siteFiles includes the three pages only when a project is passed', function() {
		const pub = T3ED.publication(sample);
		const withProj = T3PUB.siteFiles(pub.xml, { DOMParser, project: sample, settings: { title: 'Test Edition' } });
		const names = withProj.map(f => f.name);
		assert.ok(names.includes('lexicon.html') && names.includes('insights.html') && names.includes('review-queue.html'));
		const idx = withProj.find(f => f.name === 'index.html');
		assert.ok(idx.data.includes('lexicon.html') && idx.data.includes('insights.html') && idx.data.includes('review-queue.html'), 'index links all three');
		assert.equal(names[names.length - 1], 'README.txt', 'README.txt stays last');
		const without = T3PUB.siteFiles(pub.xml, { DOMParser, settings: { title: 'Test Edition' } });
		assert.ok(!without.some(f => /lexicon|insights|review-queue/.test(f.name)), 'no project, no analytical pages');
	});

	it('the edition publish wiring passes the project and offers Export for Hexapla', function() {
		const text = fs.readFileSync(path.join(ROOT, 'modules/edition/js/publish.js'), 'utf8');
		assert.ok(text.includes("id: 'dlHexapla'"), 'Export for Hexapla button registered');
		assert.ok(/project: p/.test(text), 'pubOpts carries the project into siteFiles');
		assert.ok(text.includes('hexaplaExport(src, tr[0].xml, {'), 'button passes title/languages');
	});
});
