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
const ann = T3ED.approvedWork(sample, 'annotate');

const TABLE_SRC = '<div><ab><w lemma="λόγος" pos="noun" msd="Case=Nom">λόγος</w><w lemma="λόγος" pos="noun" msd="Case=Gen">λόγου</w><w lemma="λέγω" pos="verb" msd="VerbForm=Fin">λέγω</w></ab></div>';

describe('Phase 5: deterministic morphological verification', function() {
	it('morphTableFromWorks keeps lemma, pos and msd per form, most frequent first', function() {
		const table = T.morphTableFromWorks([TABLE_SRC, TABLE_SRC]);
		assert.deepEqual(table['λογοσ'], [{ lemma: 'λόγος', pos: 'noun', msd: 'Case=Nom', count: 2 }]);
		assert.deepEqual(table['λογου'], [{ lemma: 'λόγος', pos: 'noun', msd: 'Case=Gen', count: 2 }]);
		assert.equal(table['λεγω'][0].msd, 'VerbForm=Fin');
	});

	it('verifyMorphology passes known analyses and flags invented lemma/pos/msd', function() {
		const table = T.morphTableFromWorks([TABLE_SRC]);
		const good = T.verifyMorphology('<div><ab><w lemma="λόγος" pos="noun" msd="Case=Nom">λόγος</w></ab></div>', table);
		assert.deepEqual([good.checked, good.ok, good.mismatches.length, good.unseen.length], [1, 1, 0, 0]);
		const badLemma = T.verifyMorphology('<div><ab><w lemma="λαλέω" pos="noun" msd="Case=Nom">λόγος</w></ab></div>', table);
		assert.equal(badLemma.mismatches[0].kind, 'lemma');
		assert.equal(badLemma.mismatches[0].known[0].lemma, 'λόγος');
		const badPos = T.verifyMorphology('<div><ab><w lemma="λόγος" pos="verb" msd="Case=Nom">λόγος</w></ab></div>', table);
		assert.equal(badPos.mismatches[0].kind, 'pos');
		const badMsd = T.verifyMorphology('<div><ab><w lemma="λόγος" pos="noun" msd="Case=Dat">λόγος</w></ab></div>', table);
		assert.equal(badMsd.mismatches[0].kind, 'msd');
		assert.equal(badMsd.mismatches[0].known[0].msd, 'Case=Nom');
		// repeated inventions de-duplicate with a count; unseen forms are reported, never flagged
		const rep = T.verifyMorphology('<div><ab><w lemma="λόγος" pos="noun" msd="Case=Dat">λόγος</w><w lemma="λόγος" pos="noun" msd="Case=Dat">λόγος</w><w lemma="ἄγνωστος" pos="noun">ἄγνωστος</w></ab></div>', table);
		assert.equal(rep.mismatches.length, 1);
		assert.equal(rep.mismatches[0].count, 2);
		assert.deepEqual(rep.unseen, ['ἄγνωστος']);
	});

	it('verifyMorphology accepts a lexiconFrom-shaped table (msd not falsifiable there)', function() {
		const lex = T.lexiconFrom([TABLE_SRC]);
		const v = T.verifyMorphology('<div><ab><w lemma="λόγος" pos="noun" msd="Case=Dat">λόγος</w><w lemma="λαλέω" pos="noun">λόγος</w></ab></div>', lex);
		assert.equal(v.mismatches.length, 1);
		assert.equal(v.mismatches[0].kind, 'lemma');
	});

	it('the sample verifies against its own table, and a mutated msd is caught', function() {
		const table = T.morphTableFromWorks([ann]);
		const clean = T.verifyMorphology(ann, table);
		assert.equal(clean.mismatches.length, 0);
		assert.equal(clean.ok, clean.checked);
		const mutated = ann.replace('msd="v2pama---"', 'msd="v2sama---"');
		assert.notEqual(mutated, ann);
		const v = T.verifyMorphology(mutated, table);
		assert.equal(v.mismatches.length, 1);
		assert.equal(v.mismatches[0].kind, 'msd');
		assert.equal(v.mismatches[0].form, 'ἀφέλετε');
	});

	it('the annotate check warns invented_parsing for unsupported pos/msd, on the fidelity axis', function() {
		const table = T.morphTableFromWorks([ann]);
		const proj = T3ED.newProject({ witness: 'Test', section: 'Isa 1', language: 'Greek' });
		proj.tools = { morphTable: table, lexicon: T.lexiconFrom([ann]) };
		const mutated = ann.replace('msd="v2pama---"', 'msd="v2sama---"');
		const got = T3ED.check(proj, 'annotate', { WORK: mutated, STATUS: 'done' });
		const inv = got.find(k => k.code === 'invented_parsing');
		assert.ok(inv && inv.level === 'warn', JSON.stringify(got.map(k => k.code)));
		assert.match(inv.msg, /ἀφέλετε ἀφαιρέω \(msd v2sama---; before: ἀφαιρέω v2pama---\)/);
		assert.equal(T3ED.checkAxis('invented_parsing'), 'fidelity');
		// unmutated work raises no invented_parsing warning
		const clean = T3ED.check(proj, 'annotate', { WORK: ann, STATUS: 'done' });
		assert.ok(!clean.some(k => k.code === 'invented_parsing'), clean.map(k => k.code).join(','));
	});

	it('prepare() builds the morph table from other projects\' approved annotate works', async function() {
		const other = JSON.parse(JSON.stringify(sample));
		const p = T3ED.newProject({ witness: 'Other', section: 'Isa 1', language: 'Greek' });
		await T.prepare(p, 'annotate', { projects: [other] });
		assert.ok(Object.keys(p.tools.morphTable).length > 100);
		assert.ok(Object.keys(p.tools.lexicon).length > 100);
		assert.match(T.note(p, 'annotate', ''), /Morphology tables: \d+ form\(s\) with known analyses/);
	});
});
