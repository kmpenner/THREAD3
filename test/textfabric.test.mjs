/*
	Text-Fabric in and out (js/tools/textfabric.js):
	the TF plain-text format, a Dead Sea Scrolls witness in the shape of ETCBC/dss
	(Abegg's sign flags as TEI), and an edition's words written as a TF dataset.
	The fixture in test/fixtures/tf-mini is made up; the ETCBC/dss data are CC BY-NC
	and are not shipped.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { scripts, ROOT } from './scripts.mjs';
for (const f of scripts(['thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const DIR = path.join(ROOT, 'test/fixtures/tf-mini');
const F = Object.fromEntries(fs.readdirSync(DIR).map(f => [f.replace(/\.tf$/, ''), fs.readFileSync(path.join(DIR, f), 'utf8')]));

test('parseTF reads implicit, explicit and range nodes, int values and slot edges', () => {
	const t = T3TOOLS.parseTF('@node\n@valueType=int\n\n3\t1\n2\n7-9\t4\n');
	assert.deepEqual([t.get(3), t.get(4), t.get(8), t.get(5)], [1, 2, 4, undefined]);
	const e = T3TOOLS.parseTF('@edge\n\n10\t1-3\n4,6\n');
	assert.deepEqual(e.get(10), [1, 2, 3]);
	assert.deepEqual(e.get(11), [4, 6]);
	assert.equal(e.kind, 'edge');
	assert.equal(T3TOOLS.parseTF('@node\n\n1\ta\\tb\n').get(1), 'a\tb');
});

test('dssWitness turns Abegg\'s sign flags into TEI, one <ab> per line', () => {
	assert.deepEqual(T3TOOLS.dssScrolls(F), ['4QTest']);
	const r = T3TOOLS.dssWitness(F, '4QTest');
	assert.equal(r.lines, 2);
	const [l1, l2] = r.xml.split('\n').filter(l => l.startsWith('<ab'));
	assert.equal(l1, '<ab n="1:1"><lb n="1"/>אבג <unclear cert="medium">ד</unclear><supplied reason="lost">ה</supplied> ׃</ab>');
	assert.match(l2, /^<ab n="1:2"><lb n="2"\/><gap reason="lost" extent="unknown"\/> ו<del rend="ancient">ז<\/del><add place="above">ח<\/add> <gap reason="illegible" quantity="1" unit="character"\/> ט<\/ab>$/);
	assert.match(r.xml, /xml:lang="hbo"/);
	assert.throws(() => T3TOOLS.dssWitness(F, '1QS'), /No lines for scroll 1QS/);
	assert.throws(() => T3TOOLS.dssWitness(F, '4QTest', { fragments: ['2'] }), /fragment/);
});

test('tfExport writes the words of an edition as a Text-Fabric dataset that parseTF reads back', () => {
	const files = T3TOOLS.tfExport('<ab n="1:1"><w lemma="λόγος" msd="N-NSM">λόγος</w> <w>καί</w></ab><ab n="1:2"><w cert="low">θεός</w></ab>', { title: 'Test' });
	const ot = T3TOOLS.readOtype(T3TOOLS.parseTF(files['otype.tf']));
	assert.deepEqual(ot.types.map(t => [t.type, t.from, t.to]), [['word', 1, 3], ['unit', 4, 5]]);
	const os = T3TOOLS.parseTF(files['oslots.tf']);
	assert.deepEqual([os.get(4), os.get(5)], [[1, 2], [3]]);
	const text = T3TOOLS.parseTF(files['text.tf']), lemma = T3TOOLS.parseTF(files['lemma.tf']), n = T3TOOLS.parseTF(files['n.tf']);
	assert.deepEqual([text.get(1), text.get(2), text.get(3)], ['λόγος', 'καί', 'θεός']);
	assert.equal(lemma.get(1), 'λόγος');
	assert.equal(lemma.get(2), undefined);
	assert.equal(T3TOOLS.parseTF(files['cert.tf']).get(3), 'low');
	assert.deepEqual([n.get(4), n.get(5)], ['1:1', '1:2']);
	assert.equal(T3TOOLS.tfExport('<ab n="1">no words</ab>'), null);
});

test('tfExport keeps the edited and the manuscript form of a word apart', () => {
	const files = T3TOOLS.tfExport('<ab n="1:1"><w><choice><abbr>ΚϹ</abbr><expan>κ<ex>ύριο</ex>ς</expan></choice></w> <w>λέγει</w> <w>κα<del>τ</del>ὶ</w></ab>');
	const text = T3TOOLS.parseTF(files['text.tf']), orig = T3TOOLS.parseTF(files['orig.tf']);
	assert.deepEqual([1, 2, 3].map(n => text.get(n)), ['κύριος', 'λέγει', 'καὶ']);
	assert.deepEqual([1, 2, 3].map(n => orig.get(n)), ['ΚϹ', undefined, 'κατὶ']);
	assert.match(files['otext.tf'], /@fmt:text-manuscript-full=\{orig\/text\}\{after\}/);
	const plain = T3TOOLS.tfExport('<ab n="1"><w>λέγει</w></ab>');
	assert.equal(plain['orig.tf'], undefined);
	assert.doesNotMatch(plain['otext.tf'], /manuscript/);
});

test('dssPassage gives every scroll that preserves a passage, verse by verse, with the lines it is on', () => {
	assert.deepEqual(T3TOOLS.parseRef('Isa 1:16b-24a'), { book: 'Isa', from: [1, 16], to: [1, 24] });
	assert.deepEqual(T3TOOLS.parseRef('Isa 1:16–2:3'), { book: 'Isa', from: [1, 16], to: [2, 3] });
	assert.equal(T3TOOLS.parseRef('Isa 1').to[1], Infinity);
	const r = T3TOOLS.dssPassage(F, 'Isaiah 1:1-2');
	assert.equal(r.length, 1);
	assert.equal(r[0].scroll, '4QTest');
	assert.deepEqual(r[0].verses, ['1:1', '1:2']);
	const abs = r[0].xml.split('\n').filter(l => l.startsWith('<ab'));
	assert.equal(abs[0], '<ab n="1:1"><lb n="1:1"/>אבג <unclear cert="medium">ד</unclear><supplied reason="lost">ה</supplied> ׃</ab>');
	assert.match(abs[1], /^<ab n="1:2"><lb n="1:2"\/>ו<del rend="ancient">ז<\/del><add place="above">ח<\/add> ט<\/ab>$/);
	assert.deepEqual(T3TOOLS.dssPassage(F, 'Isa 1:2').map(x => x.verses), [['1:2']]);
	assert.deepEqual(T3TOOLS.dssPassage(F, 'Isa 2:1'), []);
	assert.throws(() => T3TOOLS.dssPassage(F, 'Gen 1:1'), /no book Gen/);
});

test('Collate leaves out a comparison witness in another script (a Hebrew scroll beside a Greek manuscript) and says so', async () => {
	for (const f of scripts(['thread3-edition', 'vmr-collate', 'thread3-baseline'])) if (/baseline|collate|edition/.test(f) && typeof globalThis.T3BASE === 'undefined') vm.runInThisContext(fs.readFileSync(f, 'utf8'));
	const greek = '<ab n="1:16">λούσασθε καθαροὶ γένεσθε ἀφέλετε τὰς πονηρίας ἀπὸ τῶν ψυχῶν ὑμῶν ἀπέναντι τῶν ὀφθαλμῶν μου παύσασθε ἀπὸ τῶν πονηριῶν ὑμῶν</ab>';
	const P = T3ED.newProject({ witness: 'Vat. gr. 2125', section: 'p. 175 (Isaiah 1:16)' });
	P.phases.transcribe = { status: 'approved', approved: { WORK: greek } };
	T3ED.addMaterial(P, { label: 'Greek B', text: '<ab n="1:16">λούσασθε καθαροὶ γίνεσθε ἀφέλετε τὰς πονηρίας ἀπὸ τῶν ψυχῶν ὑμῶν ἀπέναντι τῶν ὀφθαλμῶν μου παύσασθε ἀπὸ τῶν πονηριῶν ὑμῶν</ab>' });
	T3ED.addMaterial(P, { label: '1Qisaa', text: '<ab n="1:16"><lb n="1:19"/>רחצו והזכו והסירו רוע מעלליכם מנגד עיני חדלו הרע ׃</ab>' });
	const g = await T3BASE.gather(P);
	assert.deepEqual(g.others.map(o => o.label), ['Greek B']);
	assert.deepEqual(g.skipped, ['1Qisaa']);
	const b = await T3BASE.compute(P);
	assert.match(T3BASE.response(b), /Not collated, being in another script: 1Qisaa/);
});
