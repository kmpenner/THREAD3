import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition'])) {
	vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
}
const { isGrammateus, readGrammateus, grammateusExport } = globalThis.T3ED;

test('grammateusExport -> isGrammateus -> readGrammateus round-trip', () => {
	const xml = grammateusExport({
		filename: 'LibMon',
		title: 'Liber Monas',
		language: 'Greek',
		author: 'Dieterich 1891',
		witnesses: [{ abbrev: 'P', name: 'P. Leid. J 395', bibliography: 'Dieterich 1891' }],
		units: [
			{
				id: '0',
				readings: [
					{ option: 0, mss: 'P', text: 'Βίβλος ἱερὰ' },
					{ option: 1, mss: 'L', text: 'Βίβλος ἁγία' },
				],
			},
		],
	});
	assert.equal(isGrammateus(xml), true);
	assert.equal(isGrammateus('<TEI xmlns="http://www.tei-c.org/ns/1.0"></TEI>'), false);

	const res = readGrammateus(xml);
	assert.match(res.catalogue, /xml:id="P"/);
	assert.match(res.normalize, /Βίβλος ἱερὰ/);
	assert.match(res.apparatus, /<lem wit="#P">Βίβλος ἱερὰ<\/lem>/);
	assert.match(res.apparatus, /<rdg wit="#L">Βίβλος ἁγία<\/rdg>/);
});
