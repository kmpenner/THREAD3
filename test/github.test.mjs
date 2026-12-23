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
		if (url.startsWith('https://raw.githubusercontent.com/me/ed/')) {
			const [sha, ...rest] = url.slice(40).split('/'), b = blobs[trees[commits[sha].tree][rest.map(decodeURIComponent).join('/')]];
			log.push('RAW');
			return { ok: !!b, status: b ? 200 : 404, arrayBuffer: async () => new Uint8Array(b).buffer };
		}
		const m = url.replace('https://api.github.com/repos/me/ed', ''), body = init.body && JSON.parse(init.body);
		log.push(init.method + ' ' + m.replace(/[0-9a-f]{40}/g, 'SHA'));
		assert.equal(init.headers.Authorization, repo.anon ? undefined : 'Bearer tok');
		const ok = j => ({ ok: true, status: 200, json: async () => j });
		if (m === '') return ok({ default_branch: 'main' });
		let r;
		if ((r = /^\/git\/ref\/heads\/main$/.exec(m))) return ok({ object: { sha: repo.ref } });
		if ((r = /^\/git\/commits\/(\w+)$/.exec(m))) return ok({ tree: { sha: commits[r[1]].tree } });
		if ((r = /^\/git\/trees\/(\w+)\?recursive=1$/.exec(m))) return ok({ sha: r[1], truncated: false, tree: Object.entries(trees[r[1]]).map(([p, s]) => ({ path: p, type: 'blob', sha: s })) });
		if ((r = /^\/git\/blobs\/(\w+)$/.exec(m))) return ok({ content: blobs[r[1]].toString('base64'), encoding: 'base64' });
		if (m === '/git/blobs') return ok({ sha: putBlob(Buffer.from(body.content, 'base64')) });
		if (m === '/git/trees') { const map = { ...trees[body.base_tree] }; body.tree.forEach(x => { map[x.path] = x.sha; }); return ok({ sha: putTree(map) }); }
		if (m === '/git/commits') return ok({ sha: putCommit({ tree: body.tree, parents: body.parents, message: body.message, author: body.author || { name: '' }, files: Object.keys(trees[body.tree]).filter(k => trees[body.tree][k] !== trees[commits[body.parents[0]].tree][k]) }) });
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

test('ghAddress reads the forms people paste', () => {
	const A = T3ED.ghAddress;
	assert.deepEqual(A('me/ed'), { repo: 'me/ed', branch: '' });
	assert.deepEqual(A('https://github.com/me/ed.git'), { repo: 'me/ed', branch: '' });
	assert.deepEqual(A(' github.com/me/ed/ '), { repo: 'me/ed', branch: '' });
	assert.deepEqual(A('https://github.com/me/ed/tree/autopilot/2026-12-01'), { repo: 'me/ed', branch: 'autopilot/2026-12-01' });
	['', 'ed', 'https://github.com/me', 'https://example.org/me/ed', 'javascript:alert(1)'].forEach(x => assert.equal(A(x), null, x));
});

test('two people publishing from THREAD3 are each offered the other\'s work, and neither overwrites it', async () => {
	const gh = mockGitHub(), a = project(), cfg = { repo: 'me/ed', branch: 'main', token: 'tok', fetch: gh.fetch }, F = 'phases/transcribe.xml';
	const pubA = await T3ED.ghPublish(a, cfg, { seen: {} });
	assert.ok(pubA.seen[F]);

	// B opens it from GitHub without a token
	gh.anon = true; gh.log.length = 0;
	const open = await T3ED.ghOpen({ repo: 'me/ed', fetch: gh.fetch }), b = open.project;
	gh.anon = false;
	assert.equal(b.id, a.id);
	assert.equal(open.branch, 'main');
	assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)));
	assert.ok(gh.log.filter(l => l !== 'RAW').length <= 5, 'files do not use up the anonymous API limit');

	const revise = (p, from, to) => {
		const ph = p.phases.transcribe, bl = { ...ph.approved, WORK: ph.approved.WORK.replace(from, to) };
		ph.cycles.push({ ...ph.cycles[0], n: ph.cycles.length + 1, blocks: bl, curated: bl }); ph.approved = bl;
	};
	revise(b, 'ሞተ፡', 'ሞተ፡ ዮሴፍ፡');
	const pubB = await T3ED.ghPublish(b, cfg, { seen: open.seen, author: { name: 'B' } });
	assert.ok(pubB.written.includes(F));

	// A, who has changed nothing there, is offered it without a conflict
	const r = await T3ED.ghFiles(a, cfg, { since: pubA.commit }), ch = T3ED.ghChanges(a, r, pubA.seen);
	assert.deepEqual(ch.edits.map(e => [e.stage, e.conflict]), [['transcribe', false]]);
	assert.match(ch.edits[0].blocks.WORK, /ዮሴፍ፡/);
	assert.equal(r.by[F][0].author, 'B');

	// A changes the same phase and publishes without looking: B's file is held, twice over
	revise(a, 'ወአመ፡', 'ወአመ');
	const blind = await T3ED.ghPublish(a, cfg, { seen: pubA.seen });
	assert.ok(blind.held.includes(F));
	assert.ok((await T3ED.ghPublish(a, cfg, { seen: blind.seen })).held.includes(F));
	assert.match(gh.file(F), /ዮሴፍ፡/);
	const r2 = await T3ED.ghFiles(a, cfg, {}), ch2 = T3ED.ghChanges(a, r2, blind.seen);
	assert.deepEqual(ch2.conflicts, ['transcribe']);

	// once A has reviewed it, A's own version can be published
	const after = await T3ED.ghPublish(a, cfg, { seen: { ...blind.seen, [F]: r2.seen[F] } });
	assert.ok(!after.held.includes(F));
	assert.doesNotMatch(gh.file(F), /ዮሴፍ፡/);
});

test('a repo that holds another project is not written over; one without a project cannot be opened', async () => {
	const gh = mockGitHub(), cfg = { repo: 'me/ed', branch: 'main', token: 'tok', fetch: gh.fetch };
	await assert.rejects(T3ED.ghOpen(cfg), /holds no THREAD3 project/);
	await T3ED.ghPublish(project(), cfg, { seen: {} });
	const other = project(); other.id = 'another';
	await assert.rejects(T3ED.ghPublish(other, cfg, { seen: {} }), /already holds another project/);
});

test('a project with malformed ids is refused when opened from GitHub', async () => {
	const X = '\"><img src=x onerror=alert(1)>';
	for (const spoil of [p => { p.materials.push({ id: X, kind: 'text' }); }, p => { p.requests.push({ id: X }); }, p => { p.phases.transcribe.cycles[0].n = X; }, p => { p.id = X; }]) {
		const gh = mockGitHub(), cfg = { repo: 'me/ed', branch: 'main', token: 'tok', fetch: gh.fetch }, p = project();
		spoil(p);
		await T3ED.ghPublish(p, cfg, { seen: {} });
		await assert.rejects(T3ED.ghOpen(cfg), /was not opened: .*malformed/);
	}
});

test('editors added by two people at once are both kept, and CODEOWNERS follows', async () => {
	const gh = mockGitHub(), cfg = { repo: 'me/ed', branch: 'main', token: 'tok', fetch: gh.fetch }, F = 'team.json', O = '.github/CODEOWNERS';
	const M = (id, name, phases, github) => ({ id, name, role: phases ? 'phase' : 'corpus', phases: phases || [], github, orcid: '' });
	const a = project(); a.team = [M('k', 'Ken', null, 'ken-gh')];
	const pubA = await T3ED.ghPublish(a, cfg, { seen: {} });
	assert.match(gh.file(O), /^# Written by THREAD3.*\n\* @ken-gh\n$/);
	assert.deepEqual((await T3ED.ghPublish(a, cfg, { seen: pubA.seen })).written, [], 'nothing changed, nothing sent');
	const open = await T3ED.ghOpen(cfg), b = open.project;
	assert.deepEqual(b.team, a.team);
	b.team.push(M('t', 'Ted', ['translate'], 'ted'));
	await T3ED.ghPublish(b, cfg, { seen: open.seen });
	assert.match(gh.file(O), /\/phases\/translate\.\* @ted/);

	a.team.push(M('n', 'Ana', ['transcribe'], ''));
	const held = await T3ED.ghPublish(a, cfg, { seen: pubA.seen });
	assert.ok(held.held.includes(F));
	assert.match(gh.file(F), /Ted/, 'the colleague’s assignment is not overwritten');
	const r = await T3ED.ghFiles(a, cfg, {}), c = T3ED.ghChanges(a, r, held.seen);
	assert.deepEqual(c.edits, []);
	a.team = T3ED.mergeTeam(c.team.base, a.team, c.team.theirs).team;
	assert.deepEqual(a.team.map(m => m.name), ['Ken', 'Ana', 'Ted']);
	const last = await T3ED.ghPublish(a, cfg, { seen: { ...held.seen, [F]: r.seen[F] } });
	assert.ok(!last.held.includes(F));
	assert.match(gh.file(F), /Ana[\s\S]*Ted/);
});

test('a CODEOWNERS the repo already has is left alone', async () => {
	const gh = mockGitHub(), cfg = { repo: 'me/ed', branch: 'main', token: 'tok', fetch: gh.fetch }, p = project();
	gh.edit('.github/CODEOWNERS', '* @boss\n', 'Boss', 'owners');
	p.team = [{ id: 'k', name: 'Ken', role: 'corpus', phases: [], github: 'ken-gh', orcid: '' }];
	await T3ED.ghPublish(p, cfg, { seen: {} });
	assert.equal(gh.file('.github/CODEOWNERS'), '* @boss\n');
});
