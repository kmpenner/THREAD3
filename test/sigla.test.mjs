import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const S = JSON.parse(readFileSync(new URL('../data/sigla.json', import.meta.url)));

test('sigla list: unique sigla, each with a shelfmark', () => {
	const seen = new Set();
	for (const m of S.manuscripts) {
		assert.ok(m.siglum && m.name && m.shelfmark, JSON.stringify(m));
		assert.ok(!seen.has(m.siglum), 'duplicate ' + m.siglum); seen.add(m.siglum);
	}
	assert.ok(seen.has('Q'), 'the sample witness is listed');
});

test('sigla list: every apparatus edition links to its archive.org scan', () => {
	for (const e of S.editions) assert.match(e.scan, /^https:\/\/archive\.org\/details\/\S+$/, e.abbr);
});

import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const orient = (id) => T3ED.check(Object.assign(T3ED.newProject({ title: 't' }), { materials: [{}] }), 'orient', { STATUS: 'done', IDENTIFICATION: JSON.stringify(id) }).filter(c => c.code === 'siglum');

test('orient: the siglum is checked against a sigla list only when one knows the witness', () => {
	T3ED.authorities.push(S);
	assert.equal(orient({ witness_shelfmark: { value: 'Vat. gr. 2125' }, witness_siglum: { value: 'Q (Rahlfs 12)' } })[0].level, 'ok');
	const bad = orient({ witness_shelfmark: { value: 'BAV, Vat. gr. 2125' }, witness_siglum: { value: 'V' } });
	assert.equal(bad[0].level, 'warn'); assert.match(bad[0].msg, /gives Q/);
	assert.equal(orient({ witness_shelfmark: { value: 'Cotton MS Vitellius A XV' }, witness_siglum: { value: 'B' } }).length, 0);
	T3ED.authorities.length = 0;
	assert.equal(orient({ witness_shelfmark: { value: 'Vat. gr. 2125' }, witness_siglum: { value: 'V' } }).length, 0);
});
