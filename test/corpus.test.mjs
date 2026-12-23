/* Several works as one corpus (js/edition/corpus.js): the list is cleaned, shared without overwriting, and each work's state read. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url), T3ED = require(path.resolve('js/thread3-edition.js')), T3PUB = require(path.resolve('js/thread3-publish.js'));
const EMPTY = { thread3Corpus: 1, title: 'C', description: '', works: [] };
const res = (status, body) => ({ ok: status < 400, status, text: async () => body, json: async () => JSON.parse(body || '{}') });

test('a corpus list from anywhere is made well-formed', () => {
	assert.equal(T3ED.cleanCorpus({ works: [] }), null);
	const c = T3ED.cleanCorpus({ thread3Corpus: 1, works: [{ id: 'a', title: 'Ésaïe  1', repo: 'x/y' }, { id: 'b', title: 'Esaie 1', repo: 'https://evil', slug: '../../up' }, { id: 'c', title: 'Esaie 1' }, { id: 'a' }, { id: '"><img>' }, null] });
	assert.deepEqual(c.works.map(w => [w.id, w.slug, w.repo, w.branch]), [['a', 'esaie-1', 'x/y', 'main'], ['b', 'up', '', ''], ['c', 'esaie-1-2', '', '']]);
});

test('adding a work again updates it and keeps its address', () => {
	const p = T3ED.newProject({ title: 'One', witness: 'W' });
	let c = T3ED.corpusAdd(EMPTY, p, { repo: 'me/one', branch: 'main', token: 'secret' });
	p.item.title = 'Two'; c = T3ED.corpusAdd(c, p);
	assert.deepEqual(c.works.map(w => [w.title, w.slug, w.repo]), [['Two', 'one', 'me/one']]);
	assert.doesNotMatch(JSON.stringify(c), /secret/);
});

test('the state of each phase, here and on GitHub', async () => {
	const p = T3ED.upgrade(JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8')));
	p.team = [{ id: 'a', name: 'Ana', role: 'phase', phases: ['transcribe'], github: '', orcid: '' }];
	const s = T3ED.corpusStatus(p), at = x => s.phases.find(y => y.stage === x);
	assert.equal(at('orient').state, 'approved'); assert.equal(at('transcribe').state, 'machine'); assert.deepEqual(at('transcribe').who, ['Ana']);
	assert.ok(s.done < s.total, 'machine approval is not counted as done');
	const f = T3ED.toFolder(p), urls = [];
	const fetch = async u => { urls.push(u); return res(200, f[u.split('/').pop()]); };
	const w = { id: p.id, repo: 'me/one', branch: 'main' }, r = await T3ED.ghWorkStatus(w, { fetch });
	assert.deepEqual(r.phases.map(x => x.state), s.phases.map(x => x.state));
	assert.deepEqual(r.phases.find(x => x.stage === 'transcribe').who, ['Ana']);
	assert.deepEqual(urls, ['https://raw.githubusercontent.com/me/one/main/thread3.json', 'https://raw.githubusercontent.com/me/one/main/team.json']);
	await assert.rejects(T3ED.ghWorkStatus({ ...w, id: 'other' }, { fetch }), /different project/);
	f['corpus.json'] = '{}';
	assert.deepEqual(T3ED.folderChanges(p, f).tampered, [], 'a corpus list may sit beside a project');
});

test('a list is saved and read back, and one not yet seen is never overwritten', async () => {
	let file = null;
	const fetch = async (u, i = {}) => {
		if (i.method !== 'PUT') return file == null ? res(404, '') : res(200, file);
		const b = JSON.parse(i.body);
		if (file != null && !b.sha) return res(422, '{}');
		if (file != null && b.sha !== T3ED.gitSha(file)) return res(409, '{}');
		file = Buffer.from(b.content, 'base64').toString(); return res(200, '{}');
	};
	const gh = { repo: 'me/corpus', branch: 'main', token: 't', fetch }, mine = { ...EMPTY, title: 'Prophètes' };
	await assert.rejects(T3ED.ghCorpus(gh), /has no corpus\.json/);
	const sha = await T3ED.ghCorpusSave(mine, gh);
	const got = await T3ED.ghCorpus(gh);
	assert.equal(got.corpus.title, 'Prophètes'); assert.equal(got.sha, sha);
	await assert.rejects(T3ED.ghCorpusSave({ ...mine, title: 'X' }, gh), /Nothing was overwritten/);
	await T3ED.ghCorpusSave({ ...mine, title: 'Theirs' }, gh, sha);
	await assert.rejects(T3ED.ghCorpusSave({ ...mine, title: 'X' }, gh, sha), /Nothing was overwritten/);
	assert.match(file, /Theirs/);
});

test('works without an edition are listed as in preparation, and titles are escaped', () => {
	const c = T3ED.cleanCorpus({ thread3Corpus: 1, title: '<b>C', works: [{ id: 'a', title: '<img src=x>' }] }), f = T3PUB.corpusFiles(c, {});
	assert.deepEqual(f.map(x => x.name), ['index.html', 'corpus.json', 'llms.txt', 'README.txt']);
	assert.match(f[0].data, /In preparation/); assert.doesNotMatch(f[0].data, /<img|<b>C/);
});
