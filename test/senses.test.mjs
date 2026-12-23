/* Senses: any list in, tags kept as TEI, only checked ones and only permitted wording out, searchable; glosses in several languages. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js')), T3PUB = require(path.resolve('js/thread3-publish.js'));
const sample = () => T3ED.upgrade(JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8')));
const brief = t => T3ED.senseList(t).entries.map(e => [e.id, e.label, e.parent || '', (e.lemmas || []).join('|')].join(';'));
// made up for these tests
const LIST = 'code\tsense\tdomain\tlemma\n33\tCommunication\n33.69\tspeak <aloud>\t\tλέγω, λαλέω\n33.70\tcommand\t33\tλέγω\n20\tHarm\n20.1\tkill\t\tφονεύω\n';

test('a list is read from a table, with or without a heading, from JSON and from a TEI taxonomy', () => {
	const want = ['33;Communication;;', '33.69;speak;33;λέγω|λαλέω', '20;Harm;;'];
	assert.deepEqual(brief('Code,Sense,Lemma\n33,Communication,\n33.69,speak,"λέγω, λαλέω"\n20,Harm,'), want);
	assert.deepEqual(brief('33\tCommunication\n33.69\tspeak\t\tλέγω; λαλέω\n20\tHarm'), want);
	assert.deepEqual(brief(JSON.stringify([{ id: '33', label: 'Communication' }, { id: '33.69', label: 'speak', lemmas: ['λέγω', 'λαλέω'] }, { id: 20, sense: 'Harm' }])), want);
	assert.deepEqual(brief('<taxonomy><category xml:id="c33" n="33"><catDesc>Communication</catDesc><category n="33.69"><catDesc>speak</catDesc></category></category><category xml:id="sem-20"><catDesc>Harm</catDesc></category></taxonomy>'), ['33;Communication;;', '33.69;speak;33;', '20;Harm;;']);
	// one line per lemma, as many lexical lists are laid out
	assert.deepEqual(brief('lemma\tcode\tsense\nλέγω\t33.69\tspeak\nλαλέω\t33.69\tspeak'), ['33.69;speak;;λέγω|λαλέω']);
	// no codes: the wording makes the id, and a domain is made from its name
	assert.deepEqual(brief('sense,domain,subdomain\nspeak,Communication,Speech\nspeak,Music,'), ['speak;speak;speech;', 'speak-2;speak;music;', 'communication;Communication;;', 'speech;Speech;communication;', 'music;Music;;']);
	assert.deepEqual(brief('good\nevil'), ['good;good;;', 'evil;evil;;']);
});
test('a list that cannot be used says why, and a circle of domains is broken', () => {
	assert.match(T3ED.senseList('[{').problems[0], /cannot be read/);
	assert.match(T3ED.senseList('<TEI/>').problems[0], /no TEI <category>/);
	assert.match(T3ED.senseList('').problems[0], /No senses/);
	const r = T3ED.senseList('id,sense,parent\na,A,b\nb,B,a\na,other,');
	assert.match(r.problems.join(' '), /inside itself.*other wording/);
	assert.ok(T3ED.senseEntry({ entries: r.entries }, 'a').domains.length < 2);
});
test('an entry id makes a valid xml:id, and different ids stay different', () => {
	const k = ['33.69', '33 69', '33/69', 'a"b', 'λόγος'].map(T3ED.senseKey);
	assert.equal(new Set(k).size, 5);
	k.forEach(x => assert.match(x, /^[\p{L}_][\p{L}\p{Nd}._-]*$/u));
});

function tagged(publish = true) {
	const p = sample();
	p.senseList = { name: 'Test & list', source: 'made up', publish, entries: T3ED.senseList(LIST).entries };
	const us = T3ED.senseUnits(T3ED.approvedWork(p, 'annotate'), '', p.senseList), find = l => us.flatMap(u => u.words).filter(w => w.lemma === l);
	return { p, us, find };
}
test('a model’s reply is put in unchecked, never over the editor’s work, and only from the list', () => {
	const { p, us, find } = tagged(), w = find('λέγω')[0], other = us[0].words.slice(0, 3);
	other[0].senses = ['20.1'];
	const q = T3ED.sensePrompt(p, us);
	assert.match(q.text, /33\.69\tspeak <aloud>\t\(in 33\)/);
	assert.ok(q.text.includes('* ' + w.id + '\t') && !q.text.includes('* ' + other[0].id + '\t'));
	const r = T3ED.readSenses(us, p.senseList, `Here you are:\n${w.id}\t33.70\n${other[0].id}\t33.69\n- \`${other[1].id}\` | 20.1\n${other[2].id}\t99.9\nnobody\t33.69`);
	assert.deepEqual([r.set, r.unknown.length], [2, 1]);
	assert.deepEqual([w.senses, w.draft, other[0].senses, other[1].senses, other[2].senses], [['33.70'], true, ['20.1'], ['20.1'], []]);
	assert.deepEqual(T3ED.senseUnits(T3ED.approvedWork(p, 'annotate'), T3ED.sensesXML(us), p.senseList).map(u => u.words.map(x => [x.senses, x.draft])), us.map(u => u.words.map(x => [x.senses, x.draft])));
});
test('a list too long for a prompt is given by its headings, with the lemma’s own senses', () => {
	const { p, us } = tagged();
	p.senseList.entries = T3ED.senseList(LIST + Array.from({ length: 9000 }, (_, i) => `50.${i}\tfiller sense number ${i}`).join('\n') + '\n50\tFiller').entries;
	const q = T3ED.sensePrompt(p, us);
	assert.ok(q.cut && q.text.length < 90000 && /^50\tFiller$/m.test(q.text) && /^33\.69\t/m.test(q.text));
});
test('the edition carries checked senses with their domains, valid against tei_all, and the page, search and API show them', async () => {
	const { p, us, find } = tagged(), w = find('λέγω')[0], d = us[0].words[0];
	w.senses = ['33.69']; d.senses = ['20.1']; d.draft = true;
	T3ED.setSenses(p, T3ED.sensesXML(us));
	const x = T3ED.publication(p).xml;
	assert.match(x, /<taxonomy xml:id="senses">.*<category xml:id="sem-33" n="33"><catDesc>Communication<\/catDesc><category xml:id="sem-33\.69" n="33\.69"><catDesc>speak &lt;aloud&gt;<\/catDesc><\/category><\/category><\/taxonomy>/);
	assert.ok(x.includes(`<span target="#${w.id}" ana="#sem-33.69"/>`) && !/ana="[^"]*" cert="low"/.test(x) && !/sem-20/.test(x), 'unchecked senses stay out');
	const files = T3PUB.siteFiles(x, { project: p }), f = n => files.find(y => y.name === n).data;
	const hit = T3PUB.searchIndex(f('index.html')).filter(e => e.sem);
	assert.deepEqual(hit[0].sem, [{ form: w.word, id: '33.69', label: 'speak <aloud>', domains: [{ id: '33', label: 'Communication' }] }]);
	assert.equal(JSON.parse(f('api/units.json')).flatMap(u => u.senses)[0].id, '33.69');
	assert.deepEqual(T3ED.check(p, 'annotate', p.phases.annotate.approved).filter(c => /^sense/.test(c.code)).map(c => c.code), ['sense_count']);
	assert.match(T3ED.exportTEI(p, 'annotate'), /<encodingDesc><classDecl>/);
	const { validateXML } = await import('xmllint-wasm'), T3TOOLS = require(path.resolve('js/thread3-tools.js')), rng = fs.readFileSync('data/schema/tei_all.rng', 'utf8');
	for (const schema of [rng, T3TOOLS.schemaFor(rng, p, 'assemble').rng]) {
		const r = await validateXML({ xml: [{ fileName: 'e.xml', contents: x }], schema: [{ fileName: 's.rng', contents: schema }], extension: 'relaxng', initialMemoryPages: 1024, maxMemoryPages: 8192 });
		assert.ok(r.valid, JSON.stringify(r.errors.slice(0, 3)));
	}
	// again is once
	assert.equal(x.match(/<taxonomy/g).length, 1);
});
test('without leave to publish the wording, only the list’s own codes go out', () => {
	const { p, us, find } = tagged(false), w = find('λέγω')[0], d = us[0].words[0];
	p.senseList.entries.push({ id: 'secret-wording', label: 'Secret wording', auto: true });
	w.senses = ['33.69']; d.senses = ['secret-wording'];
	T3ED.setSenses(p, T3ED.sensesXML(us));
	const x = T3ED.publication(p).xml, all = T3PUB.siteFiles(x, { project: p }).map(f => typeof f.data === 'string' ? f.data : '').join('\n');
	assert.match(x, /<category xml:id="sem-33" n="33"><category xml:id="sem-33\.69" n="33\.69"><\/category><\/category>/);
	assert.doesNotMatch(all, /speak (<|&lt;)aloud|[Ss]ecret.wording/);
});
test('a redraft keeps the senses of unchanged words, and a changed list is reported', () => {
	const { p, us, find } = tagged(), w = find('λέγω')[0];
	w.senses = ['33.69']; us[0].words[0].senses = ['20.1'];
	const work = T3ED.approvedWork(p, 'annotate'), x = T3ED.sensesXML(us);
	const kept = T3ED.senseUnits(work, '', p.senseList) && T3ED.sensesXML(T3ED.senseUnits(work, x, p.senseList));
	assert.equal(kept, x);
	p.senseList.entries = T3ED.senseList('33.69\tspeak').entries;
	T3ED.setSenses(p, x);
	assert.match(T3ED.check(p, 'annotate', p.phases.annotate.approved).find(c => c.code === "sense_orphan").msg, /not in the project’s list of senses: 20\.1/);
	assert.doesNotMatch(T3ED.publication(p).xml, /sem-20/);
	// the saved check result follows the list, not only the tags
	const cyc = { curated: { ...p.phases.annotate.approved } }, codes = () => T3ED.freshChecks(p, 'annotate', cyc).map(c => c.code).filter(c => /^sense/.test(c));
	assert.deepEqual(codes(), ['sense_orphan']);
	p.senseList.entries = T3ED.senseList(LIST).entries;
	assert.deepEqual(codes(), ['sense_count']);
	T3ED.reopen(p, 'annotate');
	const c = T3ED.startCycle(p, 'annotate', '');
	T3ED.receiveDraft(p, 'annotate', c, '=== WORK ===\n' + work.replace(new RegExp(`(xml:id="${us[0].words[0].id}"[^>]*>)`), '$1Χ') + '\n\n=== STATUS ===\ndone', {});
	assert.ok(c.curated.SENSES.includes('#' + w.id + '"') && !c.curated.SENSES.includes('#' + us[0].words[0].id + '"'), c.curated.SENSES);
});
test('glosses in a second language are kept, published in both views, and do not touch the first', () => {
	const p = sample(), work = T3ED.approvedWork(p, 'annotate'), us = T3ED.interlinearUnits(work, ''), [a, b] = us[0].words;
	b.more.fr = 'les'; a.more.fr = 'ôtez'; a.more.de = 'nehmt';
	T3ED.moveWord(us[0], a.id, 2);
	const only = T3ED.glossesXML(us, 'en');
	assert.deepEqual(T3ED.interlinearUnits(work, only), us, 'with no main gloss the order and language still hold');
	a.gloss = 'remove';
	const x = T3ED.glossesXML(us, 'en');
	assert.deepEqual(T3ED.interlinearUnits(work, x), us);
	T3ED.setGlosses(p, x);
	assert.equal(T3ED.projectGlosses(p).lang, 'en');
	const h = T3PUB.html(T3ED.publication(p).xml, {});
	assert.match(h, /<span class="ig">remove<\/span><span class="ig" lang="fr" dir="ltr">ôtez<\/span><span class="ig" lang="de" dir="ltr">nehmt<\/span>/);
	assert.equal(T3ED.fillGlosses(us, `<seg corresp="#${b.id}">the</seg><seg corresp="#${a.id}">mal</seg>`, 'fr'), 0, 'filled ones stay');
	assert.equal(b.gloss, '');
});
