/*
	The model client (js/thread3-llm.js): a reply cut off at the output
	limit is continued and joined, not passed on half-finished.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = {};
globalThis.localStorage = { getItem: () => null, setItem() {} };
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', 'thread3-llm.js'), 'utf8'));
const { T3LLM } = globalThis;

function fakeEndpoint(replies) {
	const seen = [];
	globalThis.fetch = async (url, init) => {
		const body = JSON.parse(init.body); seen.push(body);
		const [text, finish] = replies[seen.length - 1];
		return { ok: true, status: 200, headers: { get: () => 'application/json' },
			text: async () => JSON.stringify({ model: 'm', choices: [{ message: { content: text }, finish_reason: finish }], usage: { total_tokens: 10, cost: 0.5 } }) };
	};
	return seen;
}
const prompt = { system: 'sys', parts: [{ type: 'text', text: 'go' }] };
const settings = { endpoint: 'https://example.org/v1', key: 'k', model: 'm' };

test('a reply cut off at the output limit is continued and joined', async () => {
	const seen = fakeEndpoint([['<a><b>one', 'length'], ['</b><b>two</b></a>', 'stop']]);
	const r = await T3LLM.complete(prompt, { settings });
	assert.equal(r.text, '<a><b>one</b><b>two</b></a>');
	assert.equal(r.continued, 1);
	assert.deepEqual(r.usage, { total_tokens: 20, cost: 1 });
	const last = seen[1].messages;
	assert.equal(last[last.length - 2].role, 'assistant');
	assert.equal(last[last.length - 2].content, '<a><b>one');
	assert.match(last[last.length - 1].content, /Continue exactly where it stopped/);
});

test('it gives up after three continuations, and a complete reply is sent once', async () => {
	let seen = fakeEndpoint([['a', 'length'], ['b', 'length'], ['c', 'length'], ['d', 'length'], ['e', 'stop']]);
	const r = await T3LLM.complete(prompt, { settings });
	assert.equal(r.text, 'abcd'); assert.equal(seen.length, 4); assert.equal(r.finish, 'length');
	seen = fakeEndpoint([['whole', 'stop']]);
	assert.equal((await T3LLM.complete(prompt, { settings })).text, 'whole'); assert.equal(seen.length, 1);
});

test('a key is kept for the tab only unless the user asks to remember it', () => {
	const mk = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
	const saved = [globalThis.localStorage, globalThis.sessionStorage];
	globalThis.localStorage = mk(); globalThis.sessionStorage = mk();
	try {
		T3LLM.save({ key: 'sk-tab', model: 'x/y' });
		assert.equal(T3LLM.settings().key, 'sk-tab');
		assert.doesNotMatch(localStorage.getItem('t3-llm'), /sk-tab/);
		assert.match(localStorage.getItem('t3-llm'), /x\/y/);
		T3LLM.save({ remember: true });
		assert.match(localStorage.getItem('t3-llm'), /sk-tab/);
		assert.equal(T3LLM.settings().remember, true);
		T3LLM.save({ remember: false });
		assert.doesNotMatch(localStorage.getItem('t3-llm'), /sk-tab/);
		T3LLM.forget();
		assert.equal(T3LLM.settings().key, '');
		// a key saved by an older version is still read, and counts as remembered
		localStorage.setItem('t3-llm', JSON.stringify({ key: 'sk-old' }));
		assert.equal(T3LLM.settings().key, 'sk-old');
		assert.equal(T3LLM.settings().remember, true);
	} finally { [globalThis.localStorage, globalThis.sessionStorage] = saved; }
});

test('each provider keeps its own key, and switching never carries a key across', () => {
	const mk = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
	const saved = [globalThis.localStorage, globalThis.sessionStorage];
	globalThis.localStorage = mk(); globalThis.sessionStorage = mk();
	try {
		const OR = 'https://openrouter.ai/api/v1', G = 'https://generativelanguage.googleapis.com/v1beta/openai';
		T3LLM.save({ endpoint: OR, key: 'sk-or-1', remember: true });
		// switching endpoint without a key: the new provider has none, not OpenRouter's
		T3LLM.save({ endpoint: G });
		assert.equal(T3LLM.settings().key, '');
		assert.equal(T3LLM.settings().remember, false);
		T3LLM.save({ endpoint: G, key: 'AIza-2' });
		assert.equal(T3LLM.keyFor(G), 'AIza-2');
		assert.doesNotMatch(localStorage.getItem('t3-llm'), /AIza-2/);
		// switching back finds the first key again, still remembered
		T3LLM.save({ endpoint: OR });
		assert.equal(T3LLM.settings().key, 'sk-or-1');
		assert.equal(T3LLM.settings().remember, true);
		assert.equal(T3LLM.remembered(OR), true);
		// forgetting one provider's key leaves the other
		T3LLM.forget();
		assert.equal(T3LLM.keyFor(OR), '');
		assert.equal(T3LLM.keyFor(G), 'AIza-2');
	} finally { [globalThis.localStorage, globalThis.sessionStorage] = saved; }
});

test('a busy provider is asked again with backoff; other errors are not retried', async () => {
	let n = 0;
	const fail = (status, after) => ({ ok: false, status, headers: { get: h => h === 'retry-after' ? after : 'application/json' }, text: async () => JSON.stringify({ error: { message: 'Overloaded' } }) });
	const okReply = { ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ model: 'm', choices: [{ message: { content: 'done' }, finish_reason: 'stop' }] }) };
	globalThis.fetch = async () => (++n < 3 ? fail(529) : okReply);
	const tries = [];
	const r = await T3LLM.complete(prompt, { settings, retryBase: 1, onRetry: (k, ms) => tries.push([k, ms]) });
	assert.equal(r.text, 'done'); assert.equal(n, 3);
	assert.deepEqual(tries, [[1, 1], [2, 2]]);
	n = 0; globalThis.fetch = async () => (++n, fail(401));
	await assert.rejects(T3LLM.complete(prompt, { settings, retryBase: 1 }), /Overloaded/); assert.equal(n, 1);
	n = 0; globalThis.fetch = async () => (++n, fail(429));
	await assert.rejects(T3LLM.complete(prompt, { settings, retryBase: 1 })); assert.equal(n, 6);
});

test('an endpoint that refuses image links is sent the images embedded, without a media-type charset', async () => {
	const sent = [];
	globalThis.FileReader = class { readAsDataURL(b) { this.result = 'data:image/jpeg;charset=utf-8;base64,' + Buffer.from(b.bytes).toString('base64'); this.onload(); } };
	globalThis.fetch = async (url, init) => {
		if (url === 'https://img.example/p.jpg') return { ok: true, blob: async () => ({ bytes: [1, 2, 3] }) };
		const body = JSON.parse(init.body); sent.push(body);
		const img = body.messages.flatMap(m => Array.isArray(m.content) ? m.content : []).find(x => x.type === 'image_url');
		if (!img.image_url.url.startsWith('data:'))
			return { ok: false, status: 404, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ error: { message: 'No endpoints found that support image URLs.' } }) };
		return { ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ model: 'm', choices: [{ message: { content: 'read' }, finish_reason: 'stop' }] }) };
	};
	const p = { system: 'sys', parts: [{ type: 'text', text: 'go' }, { type: 'image_url', image_url: { url: 'https://img.example/p.jpg' } }] };
	const r = await T3LLM.complete(p, { settings: { ...settings, model: 'vl' }, retryBase: 1 });
	assert.equal(r.text, 'read'); assert.equal(sent.length, 2);
	assert.match(JSON.stringify(sent[1]), /data:image\/jpeg;base64,AQID/);
	assert.doesNotMatch(JSON.stringify(sent[1]), /charset/);
});

test("a provider's own reason is shown with its error", async () => {
	globalThis.fetch = async () => ({ ok: false, status: 400, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ error: { message: 'Provider returned error', metadata: { raw: 'input rejected' } } }) });
	await assert.rejects(T3LLM.complete(prompt, { settings, retryBase: 1 }), /input rejected/);
});

test('listModels queries /models and sorts suggested models and vision models first', async () => {
	const called = [];
	globalThis.fetch = async (url, init) => {
		called.push({ url, headers: init && init.headers });
		return {
			ok: true,
			status: 200,
			json: async () => ({
				data: [
					{ id: 'openai/gpt-text-only', name: 'GPT Text', architecture: { modality: 'text->text' } },
					{ id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet', input_modalities: ['text', 'image'] },
					{ id: 'custom/vision-model', name: 'Custom Vision', architecture: { modality: 'text+image->text' } },
					{ id: 'custom/plain-text', name: 'Plain Model' }
				]
			})
		};
	};
	const list = await T3LLM.listModels({ endpoint: 'https://openrouter.ai/api/v1', key: 'sk-test' });
	assert.equal(called.length, 1);
	assert.equal(called[0].url, 'https://openrouter.ai/api/v1/models');
	assert.equal(called[0].headers.Authorization, 'Bearer sk-test');
	// claude-sonnet-5.5 is in SUGGESTED, so it comes first
	assert.equal(list[0].id, 'anthropic/claude-sonnet-5.5');
	assert.equal(list[0].vision, true);
	// custom/vision-model has image modality so it precedes custom/plain-text
	assert.equal(list[1].id, 'custom/vision-model');
	assert.equal(list[1].vision, true);
	assert.equal(list[2].vision, false);
});

test('each provider gets its own benchmark frontier, cheapest to strongest, none dominated', () => {
	for (const id of ['openrouter', 'google', 'mistral']) {
		const f = T3LLM.frontierFor(id);
		assert.ok(f.length, id + ' has benchmarked models');
		for (let i = 1; i < f.length; i++) {
			assert.ok(f[i].cost >= f[i - 1].cost, id + ' sorted by cost');
			assert.ok(f[i].score > f[i - 1].score, id + ' each step scores higher');
		}
		// nothing benchmarked that this provider serves is both cheaper and at least as good
		for (const m of f) assert.ok(!f.some(o => o !== m && o.cost <= m.cost && o.score >= m.score));
	}
	// AI Studio names models without the vendor prefix and serves only Google's
	assert.ok(T3LLM.frontierFor('google').every(m => !m.id.includes('/') && /^gem/.test(m.id)));
	assert.deepEqual(T3LLM.frontierFor('groq'), []);
	assert.deepEqual(T3LLM.frontierFor('local'), []);
	assert.match(T3LLM.BENCH.date, /^\d{4}-\d\d-\d\d$/);
});

test('nextFrontier steps up within the chosen provider', () => {
	const g = T3LLM.frontierFor('google').map(m => m.id);
	assert.equal(T3LLM.nextFrontier('some-unknown-model', 'google'), g[0]);
	assert.equal(T3LLM.nextFrontier(g[0], 'google'), g[1]);
	assert.equal(T3LLM.nextFrontier(g[g.length - 1], 'google'), null);
	assert.equal(T3LLM.nextFrontier('anything', 'groq'), null);
	const o = T3LLM.FRONTIER;
	assert.equal(T3LLM.nextFrontier(o[0]), o[1]);
});

test('checkModel sends one tiny low-effort completion and reports the answer; a refusal rejects with its message', async () => {
	const seen = fakeEndpoint([['OK', 'stop']]);
	const r = await T3LLM.checkModel({ settings });
	assert.equal(r.ok, true);
	assert.equal(r.model, 'm');
	assert.equal(r.text, 'OK');
	assert.equal(seen.length, 1);
	assert.equal(seen[0].model, 'm');
	assert.equal(seen[0].max_tokens, 2048);
	assert.equal(seen[0].reasoning_effort, 'low');
	assert.match(JSON.stringify(seen[0].messages[1].content), /Reply with just: OK/);
	globalThis.fetch = async () => ({ ok: false, status: 404, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ error: { message: 'No such model' } }) });
	await assert.rejects(T3LLM.checkModel({ settings }), /No such model/);
	await assert.rejects(T3LLM.checkModel({ settings: { model: '' } }), /No model is selected/);
});
