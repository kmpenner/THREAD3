/*
	Lessons from CollateX (Dekker's anchored alignment), from lemma-aware
	collation (CollateX's token n/lemma fields, Juxta's "why" for a match), and
	from the Versioning Machine / TEI-CAT parallel-column display.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['vmr-collate'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const C = globalThis.VMRCOLLATE;
const col = (t, id) => t.columns.map(c => c.readings[id] ? c.readings[id].text : null);

test('anchored alignment pins a fragmentary witness by its unique words', () => {
	const a = 'καὶ εἶπεν ὁ θεὸς καὶ ἐγένετο φῶς καὶ εἶδεν'.split(' ');
	const frag = 'καὶ ἐγένετο'.split(' ');
	const d = C.collate([{ id: 'A', words: a }, { id: 'F', words: frag }], { algorithm: 'dekker', base: 'A' });
	// "ἐγένετο" is the anchor, so F's "καὶ" sits right before it, not at the start
	assert.deepEqual(col(d, 'F'), [null, null, null, null, 'καὶ', 'ἐγένετο', null, null, null]);
	const anchors = C.anchoredAlign(C.tokenize(a), C.tokenize(frag), (x, y) => x.compare === y.compare);
	assert.deepEqual(anchors.filter(p => p[0] !== null && p[1] !== null), [[4, 0], [5, 1]]);
});

test('a transposed anchor is dropped rather than dragging the rest out of line', () => {
	const p = C.anchoredAlign(C.tokenize(['α', 'β', 'γ', 'δ']), C.tokenize(['δ', 'β', 'γ']), (x, y) => x.compare === y.compare);
	const s = JSON.stringify(p);
	for (const q of ['[1,1]', '[2,2]']) assert.ok(s.includes(q), q);
	assert.ok(!s.includes('[3,0]'), 'the transposed δ is not an anchor');
});

test('lemma matching aligns different forms of one word and says why', () => {
	const A = [{ text: 'λόγος', lemma: 'λόγος', msd: 'n-s---mn-' }, { text: 'ἦν', lemma: 'εἰμί' }];
	const B = [{ text: 'λόγου', lemma: 'λόγος', msd: 'n-s---mg-' }, { text: 'ἦν', lemma: 'εἰμί' }];
	const t = C.collate([{ id: 'A', words: A }, { id: 'B', words: B }], { match: 'lemma', base: 'A' });
	assert.equal(t.columns.length, 2);
	assert.equal(C.matchRule(t.columns[0].readings.A, t.columns[0].readings.B, { match: 'lemma' }), 'lemma');
	assert.equal(C.matchRule(t.columns[1].readings.A, t.columns[1].readings.B), 'exact');
	const plain = C.collate([{ id: 'A', words: A }, { id: 'B', words: B }], { base: 'A' });
	assert.equal(C.matchRule(plain.columns[0].readings.A, plain.columns[0].readings.B), null);
	const html = C.parallelColumns(t, { match: 'lemma' });
	assert.match(html, /<tr class="variant"><td data-rule="exact"[^>]*>λόγος<\/td><td data-rule="lemma" title="lemma; lemma λογος; n-s---mg-">λόγου<\/td><\/tr>/);
	assert.match(html, /<th>A<\/th><th>B<\/th>/);
});

test('the parallel view marks gaps and regularized matches', () => {
	const reg = C.buildRegularizer([{ SOURCEWORD: 'θς', TARGETWORD: 'θεος' }]);
	const t = C.collate([{ id: 'A', words: ['ὁ', 'θεος'] }, { id: 'B', words: ['θ̅ς̅'] }], { regularizer: reg, base: 'A' });
	const html = C.parallelColumns(t);
	assert.match(html, /<td class="gap">–<\/td>/);
	assert.match(html, /data-rule="regularized"[^>]*>θ̅ς̅/);
});

test('the baseline passes the Curate algorithm and lemma settings through to the collation', () => {
	const src = fs.readFileSync(new URL('../js/thread3-baseline.js', import.meta.url), 'utf8');
	vm.runInThisContext(src);
	const B = globalThis.T3BASE;
	const me = { id: 'this', label: 'this', xml: '<ab n="1"><w lemma="λόγος">λόγος</w> <w lemma="εἰμί">ἦν</w></ab>' };
	const other = { id: 'B', label: 'B', xml: '<ab n="1"><w lemma="λόγος">λόγου</w> <w lemma="εἰμί">ἦν</w></ab>' };
	const plain = B.build(me, [other], {});
	const lem = B.build(me, [other], { match: 'lemma', algorithm: 'dekker' });
	assert.ok(plain.apps.length >= 1, 'a variant without lemma matching');
	assert.ok(lem.apps.length >= 1, 'still a variant: lemma matching aligns the words, it does not hide the different form');
	assert.ok(lem.xml.includes('λόγου'));
});

test('graph refinement makes a substitution one column and does not depend on witness order', () => {
	const W = [
		{ id: 'A', words: 'ὁ λόγος ἦν πρὸς τὸν θεόν'.split(' ') },
		{ id: 'B', words: 'ὁ λόγος ἐστιν πρὸς τὸν θεόν'.split(' ') },
		{ id: 'C', words: 'ὁ λόγος πρὸς θεόν'.split(' ') },
	];
	const plain = C.collate(W, { base: 'A' });
	const g = C.collate(W, { algorithm: 'graph', base: 'A' });
	// ἦν / ἐστιν / (C silent) share one column
	const i = col(g, 'A').indexOf('ἦν');
	assert.equal(col(g, 'B')[i], 'ἐστιν');
	assert.equal(col(g, 'C')[i], null);
	assert.ok(g.columns.length <= plain.columns.length);
	// the same table, whichever witness comes first
	const g2 = C.collate(W.slice().reverse(), { algorithm: 'graph', base: 'C' });
	const key = t => ['A', 'B', 'C'].map(id => col(t, id).filter(Boolean).join(' ') + '|' + col(t, id).length).join('/');
	assert.equal(key(g2), key(g));
});

test('a moved word is reported as one transposition, not an addition and an omission', () => {
	const t = C.collate([
		{ id: 'A', words: 'καὶ εἶπεν ὁ θεὸς φῶς'.split(' ') },
		{ id: 'B', words: 'καὶ ὁ θεὸς εἶπεν φῶς'.split(' ') },
	], { algorithm: 'dekker', base: 'A' });
	const tr = C.transpositions(t);
	assert.equal(tr.length, 1);
	assert.equal(tr[0].word, 'εἶπεν');
	const other = tr[0].witness === 'A' ? 'B' : 'A';
	assert.equal(col(t, tr[0].witness)[tr[0].to], 'εἶπεν');
	assert.equal(col(t, other)[tr[0].from], 'εἶπεν');
	assert.deepEqual(C.transpositions(C.collate([{ id: 'A', words: ['a', 'b'] }, { id: 'B', words: ['a', 'b'] }])), []);
});
