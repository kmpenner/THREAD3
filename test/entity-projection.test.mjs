/*
	Entity projection (lesson from Ugarit/Alpheios alignment plus Recogito):
	names tagged in the text carry over to the aligned translation words.
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const T3ED = globalThis.T3ED;
test('projectEntities wraps aligned translation names with the source ref', () => {
	const src = '<ab n="1"><persName ref="https://viaf.org/1"><w xml:id="w1">Iosef</w></persName> <w xml:id="w2">uenit</w> <placeName ref="#egypt"><w xml:id="w3">in</w> <w xml:id="w4">Aegyptum</w></placeName></ab>';
	const tr = '<div type="translation"><ab n="1"><seg corresp="#w1">Joseph</seg> <seg corresp="#w2">came</seg> <seg corresp="#w3 #w4">to Egypt</seg> <persName ref="#x"><seg corresp="#w1">him</seg></persName></ab></div>';
	const r = T3ED.projectEntities(src, tr);
	assert.equal(r.projected, 2);
	assert.match(r.xml, /<persName ref="https:\/\/viaf.org\/1"><seg corresp="#w1">Joseph<\/seg><\/persName>/);
	assert.match(r.xml, /<placeName ref="#egypt"><seg corresp="#w3 #w4">to Egypt<\/seg><\/placeName>/);
	assert.match(r.xml, /<seg corresp="#w2">came<\/seg>/);
	assert.equal((r.xml.match(/<persName/g) || []).length, 2, 'existing name not double-wrapped');
});
test('projectEntities leaves a seg spanning a name and a non-name word', () => {
	const src = '<ab n="1"><persName ref="#j"><w xml:id="w1">Iosef</w></persName> <w xml:id="w2">uenit</w></ab>';
	const r = T3ED.projectEntities(src, '<ab n="1"><seg corresp="#w1 #w2">Joseph came</seg></ab>');
	assert.equal(r.projected, 0);
});
