/* The kind of each parallel (js/edition/parallel-types.js): read, set, checked, kept through export and import, and shown to readers. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
globalThis.XMLSerializer = XMLSerializer;
globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new DOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: String(f) });
const { T3ED, T3PUB } = globalThis;

const WORK = `<div type="parallels">
<!-- <note>not a note</note> -->
<note target="#v1" type="parallel" subtype="allusion"><ref cRef="Isa 1:18">Isa 1:18</ref> (R1) one <note>inner</note> more.</note>
<note target="#v2" n="a>b"><ref cRef="Gen 1:1">Gen 1:1</ref> (R1) two.</note>
<note type="echo" target="#v2">From memory, unverified: three.</note>
<note target="#v3" type="editorial" subtype="hint">(R1) four.</note>
</div>`;

test('parallelNotes reads outermost notes and the kinds given', () => {
	const n = T3ED.parallelNotes(WORK);
	assert.deepEqual(n.map(x => [x.target, x.kind, x.given]), [['#v1', 'allusion', 'allusion'], ['#v2', '', ''], ['#v2', 'echo', 'echo'], ['#v3', '', 'hint']]);
	assert.match(n[0].text, /one inner more/);
	assert.deepEqual(T3ED.parallelNotes(''), []);
});

test('setParallelType changes one start tag and nothing else', () => {
	const two = T3ED.setParallelType(WORK, 1, 'quotation');
	assert.equal(two, WORK.replace('<note target="#v2" n="a>b">', '<note target="#v2" n="a>b" type="parallel" subtype="quotation">'));
	assert.equal(T3ED.parallelNotes(T3ED.setParallelType(WORK, 2, 'verbal'))[2].kind, 'verbal');
	assert.match(T3ED.setParallelType(WORK, 2, 'verbal'), /<note target="#v2" type="parallel" subtype="verbal">From memory/);
	assert.match(T3ED.setParallelType(WORK, 3, 'citation'), /<note target="#v3" type="editorial" subtype="citation">/, 'a type of the project’s own is kept');
	assert.equal(T3ED.parallelNotes(T3ED.setParallelType(WORK, 0, ''))[0].kind, '');
	assert.throws(() => T3ED.setParallelType(WORK, 0, 'x" onload="'), /no such kind/);
});

function project(work) {
	const p = T3ED.newProject({ witness: 'W', section: 's', title: 'T' });
	p.materials.push({ id: 'R1', kind: 'text', label: 'x', text: 'x' });
	Object.assign(p.phases.parallels, { status: 'approved', approved: { WORK: work, NOTES: '', STATUS: 'ok' }, cycles: [] });
	return p;
}

test('the check names parallels without a kind, or with an unknown one', () => {
	const of = w => T3ED.check(project(w), 'parallels', { WORK: w, NOTES: '', STATUS: 'ok' }).filter(c => c.code === 'parallel_type');
	const c = of(WORK);
	assert.equal(c.length, 2);
	assert.match(c[0].msg || c[0].message || JSON.stringify(c[0]), /“hint”/);
	assert.match(JSON.stringify(c[1]), /1 of 4 parallel\(s\) are not classified \(#v2\)/);
	let done = T3ED.setParallelType(T3ED.setParallelType(WORK, 1, 'quotation'), 3, 'version');
	assert.deepEqual(of(done).map(x => x.level), ['ok']);
	assert.equal(T3ED.checkAxis('parallel_type'), 'semantic');
});

test('kinds survive export and re-import of the phase', () => {
	const p = project(WORK), kinds = w => T3ED.parallelNotes(w).map(n => n.kind);
	const got = T3ED.readTEI(T3ED.exportTEI(p, 'parallels'));
	assert.deepEqual(kinds(got.parallels), kinds(WORK));
	assert.equal(kinds(got.parallels).length, 4);
});

test('the index of passages carries the kind', () => {
	const loc = T3ED.indexLocorum(project(WORK)), at = r => loc.find(e => e.cRef === r).places[0];
	assert.equal(at('Isa 1:18').kind, 'allusion');
	assert.equal(at('Gen 1:1').kind, undefined);
});

test('the published page labels each kind and lets readers filter', () => {
	const tei = w => '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc><p>x</p></sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized" xml:lang="grc"><ab n="v1">α</ab><ab n="v2">β</ab><ab n="v3">γ</ab></div>' + w + '</body></text></TEI>';
	const html = T3PUB.html(tei(WORK), {});
	assert.match(html, /<span class="ptype" data-kind="allusion">Allusion<\/span>/);
	assert.match(html, /<option value="echo">Echo \(1\)<\/option>/);
	assert.match(html, /<option value="-">Not classified \(2\)<\/option>/);
	assert.match(T3PUB.html(tei('<div type="parallels"><note target="#v1"><ref>MT Isa 1:16</ref> (R7): x</note></div>'), {}), /<b>MT Isa 1:16<\/b>/, 'a reference without @cRef is still printed');
	const plain = T3PUB.html(tei('<div type="parallels"><note target="#v1">one</note></div>'), {});
	assert.doesNotMatch(plain, /id="t3Kind"/, 'no filter when nothing is classified');
	assert.deepEqual(globalThis.T3PUB_PARTS.PARALLEL_KINDS, Object.fromEntries(T3ED.PARALLEL_TYPES.map(t => [t.id, t.label])));
});

test('notes aimed at a verse or a word by id are grouped under the verse', () => {
	const u = globalThis.T3PUB_PARTS.unitOf;
	assert.deepEqual(['#s1_18', '#s1_16b-w8', '#s1_18-w2 #s1_18-w3', '#Isa.1.18', 'Isa 1:18'].map(u), ['1:18', '1:16b', '1:18', '1:18', '1:18']);
	assert.deepEqual(['#p175', '#line-1_2', '#zone1_2', '#s4', ''].map(u), ['', '', '', '', '']);
});
