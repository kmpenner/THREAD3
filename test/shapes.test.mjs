/*
	One shape table (core.js BLOCK_SHAPES) drives the reader, the checker's
	message, the deterministic repair and the prompt's reply-format section.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));

test('a well-shaped block reads as is, fenced or not', () => {
	const o = '{"date": {"value": "1752", "confidence": "high", "verify": false}}';
	assert.equal(T3ED.readBlock('IDENTIFICATION', o).value.date.value, '1752');
	const f = T3ED.readBlock('IDENTIFICATION', '```json\n' + o + '\n```');
	assert.equal(f.error, null); assert.equal(f.repaired, null);
});

test('"unchanged" is recognised, not an error', () => {
	const r = T3ED.readBlock('IDENTIFICATION', 'Unchanged.');
	assert.equal(r.unchanged, true); assert.equal(r.error, null);
});

test('a claim list for Identification is repaired to the keyed object', () => {
	const r = T3ED.readBlock('IDENTIFICATION', '[{"field": "Witness shelfmark", "claim": "RG 1", "confidence": "medium", "verify": true}]');
	assert.equal(r.error, null);
	assert.deepEqual(JSON.parse(r.repaired), { witness_shelfmark: { value: 'RG 1', confidence: 'medium', verify: true } });
});

test('an unrepairable or bare reply names the expected shape with an example', () => {
	const a = T3ED.readBlock('IDENTIFICATION', '[1, 2]');
	assert.match(a.error, /found a JSON array but expected one JSON object keyed by field name/);
	assert.match(a.error, /Example: \{/);
	assert.match(T3ED.readBlock('BRIEFS', 'see above').error, /holds no JSON/);
});

test('the checker offers the repair; the prompt carries the same shapes', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const c = T3ED.check(p, 'orient', { IDENTIFICATION: '[{"field": "date", "value": "1752"}]', STANDARDS: 'x' });
	const sh = c.find(x => x.code === 'shape');
	assert.ok(sh && sh.repaired, 'shape repair offered');
	assert.equal(T3ED.approvalSheet(p, 'orient', c, {}).blocking.find(b => b.code === 'shape').block, 'IDENTIFICATION');
	const note = T3ED.shapeNote(['IDENTIFICATION', 'WORK']);
	assert.match(note, /=== IDENTIFICATION ===/);
	assert.ok(note.includes(T3ED.BLOCK_SHAPES.IDENTIFICATION.describe));
	assert.doesNotMatch(note, /WORK/);
});
