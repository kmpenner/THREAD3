/*
	A Dead Sea Scroll from Scripta Qumranica Electronica (js/tools/sqe.js;
	): the public API's full text as TEI.
	The fixture is four lines of 4Q175 (CC BY-SA 4.0; see fixtures/sqe/README.md).
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const full = JSON.parse(fs.readFileSync('test/fixtures/sqe/4Q175-excerpt.json', 'utf8'));

test('sqeWitness writes each line as <ab n="fragment:line"> with SQE\'s sign attributes as TEI', () => {
	const r = T3TOOLS.sqeWitness(full);
	assert.equal(r.name, '4Q175');
	assert.equal(r.lines, 4);
	assert.match(r.licence, /Creative Commons Attribution-ShareAlike 4\.0/);
	const ab = r.xml.split('\n').filter(l => l.startsWith('<ab'));
	assert.equal(ab[0], '<ab n="col. 1:1"><lb n="1"/>וידבר יייי אל מושה לאמור שמעת את קול דברי</ab>');
	assert.match(ab[1], /לבבם <add place="above">זה<\/add> להם/);
	assert.match(ab[2], /<del rend="erased">לוא<\/del><\/ab>$/);
	assert.match(ab[3], /<supplied reason="omitted">י<\/supplied>ד<add place="above">ע<\/add>/);
	assert.equal(T3TOOLS.sqeWitness(full, { fragments: ['1'] }).lines, 4, '"1" matches "col. 1"');
	assert.throws(() => T3TOOLS.sqeWitness(full, { fragments: ['frg. 9'] }), /No lines/);
	assert.throws(() => T3TOOLS.sqeWitness({}), /Not an SQE full text/);
});

test('sqeWitness marks reconstruction, uncertainty, vacat and damage', () => {
	const sign = (ch, attrs) => ({ signInterpretations: [{ character: ch, attributes: attrs.map(([k, v]) => ({ attributeString: k, attributeValueString: v })) }] });
	const L = (...a) => sign(...a), sp = sign('', [['sign_type', 'SPACE']]);
	const r = T3TOOLS.sqeWitness({ editionName: 'X', textFragments: [{ textFragmentName: 'frg. 1', lines: [{ lineName: '2', signs: [
		sign('', [['sign_type', 'BREAK'], ['break_type', 'LINE_START']]), sign('', [['sign_type', 'DAMAGE']]), sp,
		L('א', [['sign_type', 'LETTER'], ['is_reconstructed', 'TRUE']]), L('ב', [['sign_type', 'LETTER'], ['is_reconstructed', 'TRUE']]), sp,
		L('ג', [['sign_type', 'LETTER'], ['is_reconstructed', 'TRUE']]), L('ד', [['sign_type', 'LETTER'], ['readability', 'INCOMPLETE_AND_NOT_CLEAR']]), sp,
		sign('', [['sign_type', 'VACAT']])] }] }] });
	assert.equal(r.xml.split('\n')[1], '<ab n="frg. 1:2"><lb n="2"/><gap reason="lost" extent="unknown"/> <supplied reason="lost">אב ג</supplied><unclear>ד</unclear> <space/></ab>');
});

test('sqeFind picks a public edition by name, ignoring case and spaces, and suggests near names', () => {
	const list = { editions: [[{ id: 110, name: '4Q175', isPublic: true }], [{ id: 1, name: '1QS', isPublic: true }, { id: 2, name: '1QSa', isPublic: true }]] };
	assert.deepEqual(T3TOOLS.sqeFind(list, '4q 175'), { id: 110, name: '4Q175', near: [] });
	assert.deepEqual(T3TOOLS.sqeFind(list, '1QSb').near, []);
	assert.deepEqual(T3TOOLS.sqeFind(list, 'S').near, ['1QS', '1QSa']);
	assert.match(T3TOOLS.sqeTextURL(110), /\/v1\/editions\/110\/full-text$/);
});
