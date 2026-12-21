/*
	Decision models: word links become sure/possible/none questions, the
	answers are applied to the translation, and T3LLM.decide posts to
	OpenRouter's /decisions.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const T3ED = require(path.join(ROOT, 'js', 'thread3-edition.js'));
globalThis.window = globalThis.window || {};
globalThis.location = globalThis.location || { origin: 'http://localhost', pathname: '/' };
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {} };
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', 'thread3-llm.js'), 'utf8'));
const { T3LLM } = globalThis;

const src = '<div type="edition" xml:lang="grc"><ab n="1"><w xml:id="w1">λόγος</w> <w xml:id="w2">ἦν</w> <w xml:id="w3">καί</w></ab></div>';
const tr = '<div type="translation" xml:lang="en"><ab n="1">the <seg corresp="#w1">word</seg> <seg corresp="#w2 #w3" cert="low">was</seg> <seg corresp="#w3">and</seg></ab></div>';

test('each word link becomes a sure/possible/none question over one shared state', () => {
	const q = T3ED.linkQuestions(src, tr);
	assert.deepEqual(Object.keys(q.questions), ['l0_w1', 'l1_w2', 'l1_w3', 'l2_w3']);
	assert.deepEqual(q.links.l1_w3, { seg: 1, id: 'w3' });
	assert.equal(q.questions.l0_w1.type, 'choice');
	assert.deepEqual(Object.keys(q.questions.l0_w1.criteria), ['sure', 'possible', 'none']);
	assert.match(q.questions.l0_w1.instructions, /"word" render the source word "λόγος"/);
	assert.equal(q.state, 'Unit 1\nText: λόγος ἦν καί\nTranslation: the word was and');
});

test('confident answers are applied; doubtful ones are left and listed', () => {
	const q = T3ED.linkQuestions(src, tr);
	const ch = (choice, p) => ({ type: 'choice', choice, probabilities: { [choice]: p } });
	const r = T3ED.applyLinkDecisions(tr, q.links, { l0_w1: ch('possible', 0.8), l1_w2: ch('sure', 0.9), l1_w3: ch('none', 0.95), l2_w3: ch('none', 0.5) });
	assert.match(r.xml, /<seg corresp="#w1" cert="low">word<\/seg>/);
	assert.match(r.xml, /<seg corresp="#w2">was<\/seg>/);
	assert.match(r.xml, /<seg corresp="#w3">and<\/seg>/);
	assert.deepEqual(r.counts, { removed: 1, possible: 1, sure: 1, unchanged: 0, doubtful: 1 });
	assert.deepEqual(r.doubtful, [{ id: 'w3', seg: 2, choice: 'none', p: 0.5 }]);
	const gone = T3ED.applyLinkDecisions(tr, q.links, { l2_w3: ch('none', 0.99), l1_w2: { type: 'refusal' } });
	assert.match(gone.xml, /was<\/seg> and<\/ab>/);
	assert.equal(gone.counts.doubtful, 3);
});

test('decide posts state and questions to OpenRouter /decisions and retries a rate limit', async () => {
	const seen = [];
	globalThis.fetch = async (url, init) => {
		seen.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
		if (seen.length === 1) return { ok: false, status: 429, headers: { get: () => null }, text: async () => '{"error":{"message":"slow down"}}' };
		return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ model: 'google/gemini-decision-2', answers: { a: { type: 'noul', noul: 0.9 } }, usage: { cost: 0.0001 } }) };
	};
	const r = await T3LLM.decide('state', { a: { type: 'noul', instructions: 'yes?' } }, { settings: { endpoint: 'https://openrouter.ai/api/v1', key: 'k' }, retryBase: 1 });
	assert.equal(seen.length, 2);
	assert.equal(seen[1].url, 'https://openrouter.ai/api/v1/decisions');
	assert.equal(seen[1].body.model, 'google/gemini-decision-2');
	assert.equal(seen[1].auth, 'Bearer k');
	assert.equal(r.answers.a.noul, 0.9);
	await assert.rejects(T3LLM.decide('s', {}, { settings: { endpoint: 'https://example.org/v1' } }), /OpenRouter/);
});
