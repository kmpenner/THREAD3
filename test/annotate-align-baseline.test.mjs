import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8'));

// a small lexicon from already-annotated words: λόγος unambiguous, λέγω ambiguous
const lex = T.lexiconFrom(['<div><ab><w lemma="λόγος" pos="noun">λόγος</w><w lemma="λόγος" pos="noun">λόγος</w><w lemma="λεγ-" pos="verb">λέγω</w><w lemma="λέγω" pos="verb">λέγω</w></ab></div>']);

describe('Phase 3: lexicon-seeded annotate baseline', function() {
	it('seedAnnotateBaseline pre-annotates unambiguous <w> forms, marks ambiguous cert="low", reports unseen', function() {
		const input = '<div type="edition"><ab n="1"><w xml:id="s1-w1">λόγος</w> <w xml:id="s1-w2">λέγω</w> <w xml:id="s1-w3">ἄγνωστος</w> <w xml:id="s1-w4" lemma="λόγος" pos="noun">λόγος</w></ab></div>';
		const r = T.seedAnnotateBaseline(input, lex);
		assert.equal(r.total, 4);
		assert.equal(r.seeded, 1, 'only the unannotated unambiguous λόγος is seeded');
		assert.match(r.xml, /<w xml:id="s1-w1" lemma="λόγος" pos="noun">λόγος<\/w>/);
		assert.match(r.xml, /<w xml:id="s1-w2" cert="low">λέγω<\/w>/, 'ambiguous form left to the model, marked low');
		assert.match(r.xml, /<w xml:id="s1-w3">ἄγνωστος<\/w>/, 'unseen form untouched');
		assert.match(r.xml, /<w xml:id="s1-w4" lemma="λόγος" pos="noun">λόγος<\/w>/, 'already annotated word untouched');
		assert.deepEqual(r.ambiguous, [{ form: 'λέγω', options: ['λέγω', 'λεγ-'] }]);
		assert.deepEqual(r.unseen, ['ἄγνωστος']);
	});

	it('seedAnnotateBaseline on untokenized text reports the same counts over its plain words', function() {
		const plain = '<div><ab>λόγος λέγω ἄγνωστος λόγος.</ab></div>';
		const r = T.seedAnnotateBaseline(plain, lex);
		assert.equal(r.xml, plain, 'no <w> injected into plain text');
		assert.equal(r.total, 4);
		assert.equal(r.seeded, 2);
		assert.equal(r.ambiguous.length, 1);
		assert.deepEqual(r.unseen, ['ἄγνωστος']);
		// the sample's normalize output (plain words) seeds against a lexicon from its own annotate stage
		const sampleLex = T.lexiconFrom([T3ED.approvedWork(sample, 'annotate')]);
		const rs = T.seedAnnotateBaseline(T3ED.approvedWork(sample, 'normalize'), sampleLex);
		assert.ok(rs.total > 100 && rs.seeded > 100, 'sample: ' + rs.seeded + '/' + rs.total);
	});

	it('the annotate prompt surfaces the seeded summary', function() {
		const proj = JSON.parse(JSON.stringify(sample));
		proj.tools = { lexicon: T.lexiconFrom([T3ED.approvedWork(sample, 'annotate')]) };
		// every word of the sample is in its own lexicon, those with two forms by their edited one
		const all = /pre-annotates (\d+) of (\d+) word\(s\)/.exec(T.prompt(proj, 'annotate', {}));
		assert.equal(all[1], all[2]);
		delete proj.tools.lexicon[T.fold('κύριος')];
		assert.match(T.prompt(proj, 'annotate', {}), /unseen in earlier editions/);
	});
});

describe('Phase 3: CoNLL-U import', function() {
	it('readConllu round-trips conllu(): form, lemma, pos and msd survive', function() {
		const work = '<div type="edition"><ab n="1:1"><w lemma="λόγος" pos="noun" msd="Case=Nom">λόγος</w> <w lemma="εἰμί" pos="verb" msd="VerbForm=Fin">ἐστίν</w></ab><ab n="1:2"><w lemma="καί" pos="conj">καί</w></ab></div>';
		const back = T.readConllu(T.conllu(work));
		assert.equal(back.sentences.length, 2);
		assert.deepEqual(back.sentences[0].tokens.map(t => [t.form, t.lemma, t.pos, t.msd]),
			[['λόγος', 'λόγος', 'noun', 'Case=Nom'], ['ἐστίν', 'εἰμί', 'verb', 'VerbForm=Fin']]);
		assert.deepEqual(back.sentences[1].tokens.map(t => [t.form, t.lemma, t.pos]), [['καί', 'καί', 'conj']]);
		assert.match(back.xml, /<ab n="1:1" xml:id="1_1">/);
		assert.match(back.xml, /<w xml:id="1_1-w1" lemma="λόγος" pos="noun" msd="Case=Nom">λόγος<\/w>/);
	});

	it('readConllu skips multiword-token and empty-node lines and "_" columns', function() {
		const text = '# sent_id = x1\n1-2\tλόγος καὶ\t_\t_\t_\t_\t_\t_\t_\t_\n1\tλόγος\tλόγος\tNOUN\t_\tCase=Nom\t0\troot\t_\t_\n2.1\tκαί\tκαί\tCCONJ\t_\t_\t0\troot\t_\t_\n';
		const back = T.readConllu(text);
		assert.equal(back.sentences.length, 1);
		assert.deepEqual(back.sentences[0].tokens, [{ form: 'λόγος', lemma: 'λόγος', pos: 'noun', msd: 'Case=Nom', upos: 'NOUN' }]);
	});

	it('readConllu(conllu(annotate)) preserves the sample tokens', function() {
		const ann = T3ED.approvedWork(sample, 'annotate');
		const back = T.readConllu(T.conllu(ann));
		const flat = back.sentences.flatMap(s => s.tokens);
		const orig = T.tokens(ann);
		assert.equal(flat.length, orig.length);
		flat.forEach((t, i) => {
			assert.equal(t.form, orig[i].form);
			assert.equal(t.lemma, orig[i].lemma || '');
			assert.equal(t.msd, orig[i].msd || '');
		});
	});
});

describe('Phase 3: mcaligner-style TSV alignments and coverage', function() {
	it('exportAlignmentsTSV / readAlignmentsTSV round-trip the sample alignment', function() {
		const tsv = T3ED.exportAlignmentsTSV(sample);
		assert.ok(tsv.startsWith('source_id\tsource\ttarget_id\ttarget\tcert\n'));
		assert.ok(tsv.includes('s1_16b-w1\tἀφέλετε\tt0\tRemove\tsure\n'));
		const pairs = T3ED.readAlignmentsTSV(tsv);
		assert.ok(pairs.length > 200, 'pairs: ' + pairs.length);
		assert.deepEqual(pairs[0], { sourceId: 's1_16b-w1', targetId: 't0', source: 'ἀφέλετε', target: 'Remove', cert: 'sure' });
		assert.ok(pairs.some(p => p.sourceId === 's1_16b-w2' && p.targetId === 't2' && p.target === 'evil'), 'phrase seg links cartesian');
		// JSON input reads back the same pairs
		const json = JSON.stringify(pairs.map(p => ({ source_id: p.sourceId, target_id: p.targetId, source_form: p.source, target_form: p.target, cert: p.cert })));
		assert.deepEqual(T3ED.readAlignmentsTSV(json), pairs);
		assert.deepEqual(T3ED.readAlignmentsTSV(''), []);
	});

	it('a cert="low" seg exports as cert=possible', function() {
		const proj = JSON.parse(JSON.stringify(sample));
		const w = proj.phases.translate.approved.WORK;
		assert.ok(w.includes('<seg corresp="#s1_16b-w1">'), 'found the seg to flip');
		proj.phases.translate.approved.WORK = w.replace('<seg corresp="#s1_16b-w1">', '<seg cert="low" corresp="#s1_16b-w1">');
		const tsv = T3ED.exportAlignmentsTSV(proj);
		assert.ok(tsv.includes('s1_16b-w1\tἀφέλετε\tt0\tRemove\tpossible\n'), tsv.split('\n')[1]);
	});

	it('alignmentCoverage reports aligned shares and the 1:1 / many-to-many split', function() {
		const cov = T3ED.alignmentCoverage(sample);
		assert.equal(cov.sourceTotal, cov.sourceAligned);
		assert.equal(cov.sourcePct, 100);
		assert.equal(cov.targetPct, 100);
		assert.ok(cov.oneToOne > 0 && cov.manyToMany > 0 && cov.pairs === cov.oneToOne + cov.manyToMany);
		const bare = JSON.parse(JSON.stringify(sample));
		bare.phases.translate.approved = null;
		bare.phases.translate.cycles = [];
		assert.deepEqual(T3ED.alignmentCoverage(bare), { sourceTotal: 0, sourceAligned: 0, sourcePct: 0, targetTotal: 0, targetAligned: 0, targetPct: 0, pairs: 0, oneToOne: 0, manyToMany: 0 });
		assert.equal(T3ED.exportAlignmentsTSV(bare), '');
	});

	it('the translate check surfaces alignment coverage as info on the fidelity axis', function() {
		const got = T3ED.check(sample, 'translate', { WORK: T3ED.approvedWork(sample, 'translate'), STATUS: 'done' });
		const cov = got.find(k => k.code === 'alignment_coverage');
		assert.ok(cov && cov.level === 'info', JSON.stringify(got.map(k => k.code)));
		assert.match(cov.msg, /covers 100% of the source words and 100% of the translation words/);
		assert.equal(T3ED.checkAxis('alignment_coverage'), 'fidelity');
	});
});
