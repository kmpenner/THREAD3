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

describe('Phase 9: AGLDT v2.1 import into Annotate', function() {
	it('round-trips the exporter: agldt → readAgldt → agldt preserves postags, forms and lemmas', function() {
		const work = '<div type="edition"><ab n="1:16"><w lemma="ἀφαιρέω" pos="verb" msd="Person=2|Number=Plur|Tense=Aor|Mood=Imp|Voice=Act">ἀφέλετε</w> <w lemma="ὁ" pos="det" msd="Case=Acc|Number=Plur|Gender=Fem">τὰς</w> <w lemma="ποιέω" pos="verb" msd="Tense=Pres|VerbForm=Inf|Voice=Act">ποιεῖν</w></ab></div>';
		const exported = T.agldt(work, 'grc');
		const back = T.readAgldt(exported);
		assert.equal(T.agldt(back.xml, 'grc'), exported);
		assert.deepEqual(back.sentences[0].tokens.map(t => [t.form, t.lemma]), [['ἀφέλετε', 'ἀφαιρέω'], ['τὰς', 'ὁ'], ['ποιεῖν', 'ποιέω']]);
		assert.equal(back.sentences[0].tokens[2].msd, 'Tense=Pres|VerbForm=Inf|Voice=Act');
		assert.match(back.xml, /<ab n="1:16" xml:id="1_16">/);
		assert.deepEqual(back.links, []);
	});

	it('the sample annotate work round-trips form and lemma for every word', function() {
		const ann = T3ED.approvedWork(sample, 'annotate');
		const back = T.readAgldt(T.agldt(ann, 'grc'));
		const flat = back.sentences.flatMap(s => s.tokens);
		const orig = T.tokens(ann);
		assert.equal(flat.length, orig.length);
		flat.forEach((t, i) => { assert.equal(t.form, orig[i].form); assert.equal(t.lemma, orig[i].lemma || ''); });
		// postags rebuilt from the legacy msd codes normalize to UD features
		const tas = flat.find(t => t.form === 'τὰς');
		assert.equal(tas.pos, 'det');
		assert.equal(tas.msd, 'Number=Plur|Gender=Fem|Case=Acc');
	});

	it('reads @head/@relation words and <dependency> elements into a syntax linkGrp', function() {
		const ag = '<treebank version="2.1" xml:lang="grc"><sentence id="1" subdoc="Isa.1.1">'
			+ '<word id="1" form="λόγος" lemma="λόγος" postag="n-s---mn-" head="2" relation="SBJ"/>'
			+ '<word id="2" form="ἦν" lemma="εἰμί" postag="v3sii---" head="0" relation=""/>'
			+ '<dependency type="ADV"><head id="2"/><dep id="3"/></dependency>'
			+ '<word id="3" form="ἀρχῇ" lemma="ἀρχή" postag="n-s---fd-"/>'
			+ '</sentence></treebank>';
		const r = T.readAgldt(ag);
		assert.deepEqual(r.links, [
			{ type: 'SBJ', head: 'Isa.1.1-w2', dep: 'Isa.1.1-w1' },
			{ type: 'ADV', head: 'Isa.1.1-w2', dep: 'Isa.1.1-w3' }
		]);
		assert.match(r.xml, /<linkGrp type="syntax"><link type="SBJ" target="#Isa\.1\.1-w2 #Isa\.1\.1-w1"\/><link type="ADV" target="#Isa\.1\.1-w2 #Isa\.1\.1-w3"\/><\/linkGrp>/);
		assert.match(r.xml, /<w xml:id="Isa\.1\.1-w2" lemma="εἰμί" pos="verb" msd="Person=3\|Number=Sing\|Tense=Imp\|Mood=Ind">ἦν<\/w>/);
		assert.match(r.xml, /xml:lang="grc"/);
	});

	it('throws on input with no AGLDT sentences', function() {
		assert.throws(() => T.readAgldt('<p>not a treebank</p>'), /No AGLDT sentences/);
		assert.throws(() => T.readAgldt(''), /No AGLDT sentences/);
	});
});
