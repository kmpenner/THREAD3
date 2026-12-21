/*
	Publishing to and reading from GitHub (js/edition/github.js) against an
	in-memory mock of the Git Data API: one commit per publish, only changed
	files sent, a person's GitHub edit held and then read back with its author.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new DOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const S = T3ED.STAGES;

function gsha(buf) { return crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex'); }
function osha(s) { return crypto.createHash('sha1').update(s).digest('hex'); }

// a repo: blobs, trees (flat path maps), commits, one branch
function mockGitHub() {
	const blobs = {}, trees = {}, commits = {}, log = [];
	const putBlob = buf => { const s = gsha(buf); blobs[s] = buf; return s; };
	const putTree = map => { const s = osha(JSON.stringify(map)); trees[s] = map; return s; };
	const putCommit = c => { const s = osha(JSON.stringify(c) + Math.random()); commits[s] = c; return s; };
	const readme = putBlob(Buffer.from('# my edition\n'));
	const repo = { ref: putCommit({ tree: putTree({ 'README.md': readme }), parents: [], message: 'init', author: { name: 'Ken' } }) };
	repo.edit = (pathName, text, author, message) => {
		const map = { ...trees[commits[repo.ref].tree], [pathName]: putBlob(Buffer.from(text)) };
		repo.ref = putCommit({ tree: putTree(map), parents: [repo.ref], message, author: { name: author }, files: [pathName] });
	};
	repo.file = p => blobs[trees[commits[repo.ref].tree][p]].toString();
	repo.log = log;
	repo.fetch = async (url, init) => {
		const m = url.replace('https://api.github.com/repos/me/ed', ''), body = init.body && JSON.parse(init.body);
		log.push(init.method + ' ' + m.replace(/[0-9a-f]{40}/g, 'SHA'));
		assert.equal(init.headers.Authorization, 'Bearer tok');
		const ok = j => ({ ok: true, status: 200, json: async () => j });
		let r;
		if ((r = /^\/git\/ref\/heads\/main$/.exec(m))) return ok({ object: { sha: repo.ref } });
		if ((r = /^\/git\/commits\/(\w+)$/.exec(m))) return ok({ tree: { sha: commits[r[1]].tree } });
		if ((r = /^\/git\/trees\/(\w+)\?recursive=1$/.exec(m))) return ok({ sha: r[1], truncated: false, tree: Object.entries(trees[r[1]]).map(([p, s]) => ({ path: p, type: 'blob', sha: s })) });
		if ((r = /^\/git\/blobs\/(\w+)$/.exec(m))) return ok({ content: blobs[r[1]].toString('base64'), encoding: 'base64' });
		if (m === '/git/blobs') return ok({ sha: putBlob(Buffer.from(body.content, 'base64')) });
		if (m === '/git/trees') { const map = { ...trees[body.base_tree] }; body.tree.forEach(x => { map[x.path] = x.sha; }); return ok({ sha: putTree(map) }); }
		if (m === '/git/commits') return ok({ sha: putCommit({ tree: body.tree, parents: body.parents, message: body.message, author: body.author }) });
		if (m === '/git/refs/heads/main') { assert.equal(commits[body.sha].parents[0], repo.ref); repo.ref = body.sha; return ok({}); }
		if ((r = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(m))) {
			const list = []; let c = r[2];
			while (c && c !== r[1]) { list.unshift(c); c = commits[c].parents[0]; }
			return ok({ commits: list.map(s => ({ sha: s, commit: { message: commits[s].message, author: { name: commits[s].author.name } } })) });
		}
		if ((r = /^\/commits\/(\w+)$/.exec(m))) return ok({ files: (commits[r[1]].files || []).map(f => ({ filename: f })) });
		return { ok: false, status: 404, json: async () => ({ message: 'Not Found' }) };
	};
	return repo;
}

function project() {
	const p = T3ED.newProject({ witness: 'EMML 1939', section: 'fols 162r', title: 'Death of Joseph' });
	const WORK = '<div type="edition" xml:lang="gez"><lb n="1"/>ወአመ፡ ሞተ፡</div>', blocks = { WORK, NOTES: '', STATUS: 'ok' }, ph = p.phases.transcribe;
	ph.cycles = [{ n: 1, guidance: '', prompt: 'P\n', response: '=== WORK ===\n' + WORK, blocks, curated: blocks }];
	T3ED.skip(p, 'transcribe', 'x'); ph.status = 'approved'; delete ph.skipReason; ph.approved = blocks;
	return p;
}

test('gitSha matches git hash-object', () => {
	assert.equal(T3ED.gitSha('hi'), '32f95c0d1244a78b2be1bab8de17906fabb2c4a8');
	assert.equal(T3ED.gitSha(new Uint8Array(0)), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
	const big = crypto.randomBytes(200000);
	assert.equal(T3ED.gitSha(new Uint8Array(big)), gsha(big));
});

test('publish is one commit, then nothing to send; a GitHub edit is held and read back with its author', async () => {
	const gh = mockGitHub(), p = project(), cfg = { repo: 'me/ed', branch: 'main', token: 'tok', fetch: gh.fetch };
	const first = await T3ED.ghPublish(p, cfg, { message: T3ED.ghMessage(p, ['phases/' + 'transcribe' + '.xml']), author: { name: 'Ken Penner' } });
	assert.ok(first.written.length > 1);
	assert.equal(gh.log.filter(l => l === 'PATCH /git/refs/heads/main').length, 1);
	assert.match(gh.file('README.md'), /my edition/, 'files THREAD3 does not own are kept');
	assert.ok(gh.file('thread3.json'));
	const file = first.written.find(k => k.startsWith('phases/' + 'transcribe'));
	assert.ok(file, 'the phase file is written');

	gh.log.length = 0;
	const again = await T3ED.ghPublish(p, cfg, {});
	assert.deepEqual(again.written, []);
	assert.ok(!gh.log.some(l => l.startsWith('POST')), 'nothing changed, nothing sent');

	// a colleague edits the phase on GitHub
	gh.edit(file, gh.file(file).replace('ሞተ፡', 'ሞተ፡ ዮሴፍ፡'), 'Ted', 'Add Joseph');
	const remote = await T3ED.ghFiles(p, cfg, { since: first.commit });
	assert.equal(remote.by[file][0].author, 'Ted');
	assert.equal(remote.by[file][0].message, 'Add Joseph');
	const ch = T3ED.folderChanges(p, remote.files);
	assert.equal(ch.edits.length, 1);
	assert.equal(ch.edits[0].stage, 'transcribe');

	// THREAD3 changes something else and publishes: Ted's edit is not overwritten
	p.item.title = 'Death of Joseph (rev.)';
	const third = await T3ED.ghPublish(p, cfg, {});
	assert.deepEqual(third.held.sort(), ['README.md', file].sort());
	assert.match(gh.file(file), /ዮሴፍ፡/);

	// accept it locally; the next publish has nothing held
	T3ED.applyFolderEdits(p, ch, { by: 'Ted' });
	assert.match(JSON.stringify(p.phases.transcribe), /ዮሴፍ፡/);
	const fourth = await T3ED.ghPublish(p, cfg, {});
	assert.deepEqual(fourth.held, ['README.md']);
});

test('errors say what is wrong', async () => {
	const cfg = { repo: 'me/ed', token: 'bad', fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) };
	await assert.rejects(T3ED.ghPublish(project(), cfg, {}), /token was refused/);
	assert.throws(() => T3ED.ghFiles(project(), { repo: 'nope', token: 't' }), /owner\/name/);
});
