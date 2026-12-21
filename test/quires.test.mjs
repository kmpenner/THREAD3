import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const T = globalThis.T3ED;
test('quires from a roman formula with a lost leaf, folios from pb', () => {
	const q = T.quires('<collation><formula>I-II(8), III(6-1)</formula></collation><pb n="162r"/>');
	assert.equal(q.length, 3);
	assert.deepEqual(q[0].folios.slice(0, 2), ['162', '163']);
	assert.equal(q[1].folios[0], '170');
	assert.equal(q[2].folios.length, 5);
	assert.deepEqual(q[0].bifolia[0], ['162', '169']);
	assert.match(T.quireHTML(q), /Quire 3/);
});
test('plain list and empty', () => {
	assert.equal(T.quires('<collation>8, 8, 6</collation>').length, 3);
	assert.match(T.quireHTML(T.quires('<TEI/>')), /No collation/);
});
test('quires read the Catalogue phase of a project', () => {
	const P = { phases: { catalogue: { status: 'approved', approved: { WORK: '<msDesc><physDesc><objectDesc><supportDesc><collation>1(8)</collation></supportDesc></objectDesc></physDesc></msDesc>' } } } };
	assert.equal(T.quires(P).length, 1);
});
