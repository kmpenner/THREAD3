/* Fork and pull request: a contributor without write access proposes a phase, and the curator accepts it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';
import { forkMock } from './fork-mock.mjs';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const T3ED = createRequire(import.meta.url)(path.resolve('js/thread3-edition.js'));

// Ed's published project, and Ana's copy of it
async function start() {
	const G = forkMock(T3ED.gitSha), ed = { repo: 'ed/iso', branch: 'main', token: 'ed-token', fetch: G.fetch };
	const p = T3ED.upgrade(JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8')));
	const pub = async () => { const r = await T3ED.ghPublish(p, ed, { seen: ed.seen || {} }); ed.seen = r.seen; return r; };
	await pub();
	const o = await T3ED.ghOpen({ repo: 'ed/iso', branch: 'main', fetch: G.fetch });
	return { G, p, ed, pub, q: o.project, seen: o.seen, up: { repo: 'ed/iso', branch: 'main', token: 'ana-token', fetch: G.fetch }, fork: { repo: 'ana/iso', token: 'ana-token', fetch: G.fetch } };
}
const change = (p, stage, a, b) => { const w = p.phases[stage].approved.WORK; assert.ok(w.includes(a), a); p.phases[stage].approved.WORK = w.replace(a, b); };
const work = (p, s) => { const c = p.phases[s].cycles; return c[c.length - 1].curated.WORK; };

test('a phase goes to the fork, and its pull request is accepted and credited', async () => {
	const { G, p, ed, q, seen, up, fork } = await start();
	assert.deepEqual(await T3ED.ghProposable(q, up, seen), [], 'an untouched copy has nothing to propose');
	change(q, 'translate', 'Remove', 'Put away'); q.phases.translate.approvedBy = 'Ana';
	const l = await T3ED.ghProposable(q, up, seen);
	assert.deepEqual(l.map(x => [x.stage, x.paths, x.approved, x.machine, x.behind]), [['translate', ['phases/translate.xml'], true, false, false]]);
	const before = G.refs['ed/iso'].main, r = await T3ED.ghPropose(q, up, fork, { stages: ['translate'], title: 'Isaiah, better verb', note: 'From R2 & my eyes', seen, author: { name: 'Ana B.' } });
	assert.deepEqual(r.written, ['phases/translate.xml']);
	assert.equal(G.refs['ed/iso'].main, before, 'the project’s own repository is untouched');
	const u = new URL(r.url);
	assert.equal(u.origin + u.pathname, 'https://github.com/ed/iso/compare/main...ana:iso:' + r.branch);
	assert.equal(u.searchParams.get('title'), 'Isaiah, better verb');
	assert.match(u.searchParams.get('body'), /^From R2 & my eyes\n\nPhases changed:\n- Translate \(approved by the contributor\)/);

	G.open(r.url, 'ana');
	const [pr] = await T3ED.ghProposals(ed), v = await T3ED.ghProposalReview(p, ed, pr);
	assert.deepEqual([pr.number, pr.login, pr.url], [7, 'ana', 'https://github.com/ed/iso/pull/7']);
	assert.deepEqual([v.changes.edits.map(e => e.stage), v.changes.conflicts, v.others, v.changes.tampered, v.changes.invalid], [['translate'], [], [], [], []]);
	assert.equal(v.authors['phases/translate.xml'][0].author, 'Ana B. (@ana)');
	assert.deepEqual(T3ED.applyFolderEdits(p, v.changes, { by: 'Ana B. (@ana)' }), ['translate']);
	T3ED.creditProposal(p, pr, 'translate'); T3ED.creditProposal(p, pr, 'translate');
	assert.match(work(p, 'translate'), /Put away/);
	assert.notEqual(p.phases.translate.status, 'approved', 'the curator still approves it');
	assert.equal(T3ED.suggestionResp(p), '<respStmt><resp>Contributions accepted (Translate)</resp><name ref="https://github.com/ana">Ana B.</name></respStmt>');
});

test('sending again updates an open pull request, and starts afresh after a closed one', async () => {
	const { G, q, seen, up, fork } = await start(), send = branch => T3ED.ghPropose(q, up, fork, { stages: ['translate'], seen, branch });
	change(q, 'translate', 'Remove', 'Put away');
	const a = await send(); assert.equal(a.pull, null);
	const same = await send(a.branch); assert.deepEqual([same.branch, same.written], [a.branch, []]);
	const pr = G.open(a.url, 'ana');
	change(q, 'translate', 'Put away', 'Cast off');
	const b = await send(a.branch);
	assert.deepEqual([b.branch, b.pull.number, b.written], [a.branch, 7, ['phases/translate.xml']]);
	assert.match(G.file('ana/iso', a.branch, 'phases/translate.xml'), /Cast off/);
	pr.state = 'closed'; delete G.refs['ana/iso'][a.branch];
	const c = await send(a.branch);
	assert.equal(c.pull, null); assert.ok(G.refs['ana/iso'][c.branch]);
});

test('an old proposal does not undo later work, and says where it conflicts', async () => {
	const { G, p, ed, pub, q, seen, up, fork } = await start();
	change(q, 'translate', 'Remove', 'Put away');
	G.open((await T3ED.ghPropose(q, up, fork, { stages: ['translate'], seen })).url, 'ana');
	change(p, 'transcribe', '</div>', '<!-- later --></div>'); await pub();
	const [pr] = await T3ED.ghProposals(ed);
	let v = await T3ED.ghProposalReview(p, ed, pr);
	assert.deepEqual([v.changes.edits.map(e => e.stage), v.changes.conflicts], [['translate'], []]);
	change(p, 'translate', 'Remove', 'Take away');
	v = await T3ED.ghProposalReview(p, ed, pr);
	assert.deepEqual(v.changes.conflicts, ['translate']);
	assert.deepEqual(T3ED.applyFolderEdits(p, v.changes, {}), [], 'a conflict needs a decision');
});

test('a phase changed on GitHub since the copy was made is not proposed over', async () => {
	const { p, pub, q, seen, up, fork } = await start();
	change(p, 'translate', 'Remove', 'Take away'); await pub();
	assert.deepEqual(await T3ED.ghProposable(q, up, seen), [], 'someone else’s change is not mine');
	change(q, 'translate', 'Remove', 'Put away');
	assert.equal((await T3ED.ghProposable(q, up, seen))[0].behind, true);
	await assert.rejects(T3ED.ghPropose(q, up, fork, { stages: ['translate'], seen }), /Translate changed on GitHub since your copy/);
});

test('files outside the phases are named, never taken in', async () => {
	const { G, p, ed, q, seen, up, fork } = await start();
	change(q, 'translate', 'Remove', 'Put away');
	const r = await T3ED.ghPropose(q, up, fork, { stages: ['translate'], seen });
	G.edit('ana/iso', r.branch, 'README.md', t => t + 'x', 'Ana'); G.edit('ana/iso', r.branch, 'thread3.json', t => t.replace('Isaiah', 'Mine'), 'Ana');
	G.edit('ana/iso', r.branch, 'phases/annotate.xml', t => t.replace('</', '<'), 'Ana');
	G.open(r.url, 'ana');
	const title = p.item.title, v = await T3ED.ghProposalReview(p, ed, (await T3ED.ghProposals(ed))[0]);
	assert.deepEqual(v.others.sort(), ['README.md', 'thread3.json']);
	assert.deepEqual([v.changes.edits.map(e => e.stage), v.changes.invalid.map(x => x.path)], [['translate'], ['phases/annotate.xml']]);
	assert.equal(p.item.title, title);
});

test('an outdated fork is synced once; a wrong fork or a token without the right is explained', async () => {
	const { G, q, seen, up, fork, ed, p } = await start(), opts = { stages: ['translate'], seen };
	change(q, 'translate', 'Remove', 'Put away');
	G.stale = true;
	const r = await T3ED.ghPropose(q, up, fork, opts);
	assert.ok(G.refs['ana/iso'][r.branch]); assert.ok(G.log.includes('POST ana/iso/merge-upstream'));
	await assert.rejects(T3ED.ghPropose(q, up, { ...fork, repo: 'Ed/iso' }, opts), /own repository/);
	await assert.rejects(T3ED.ghPropose(q, { ...up, repo: 'ana/iso' }, { ...fork, repo: 'ed/iso' }, opts), /is not a fork of ana\/iso/);
	await assert.rejects(T3ED.ghPropose(q, up, { ...fork, token: 'ed-token' }, opts), /Contents: read and write/);
	G.open(r.url, 'ana'); G.blind = true;
	const [pr] = await T3ED.ghProposals(ed);
	assert.equal(pr.number, 7, 'a public repository’s pull requests are read without the token');
	p.id = 'another';
	await assert.rejects(T3ED.ghProposalReview(p, ed, pr), /another project/);
});

test('a long note in a non-Latin script keeps the address within GitHub’s limit', async () => {
	const { q, seen, up, fork } = await start();
	change(q, 'translate', 'Remove', 'Put away');
	const r = await T3ED.ghPropose(q, up, fork, { stages: ['translate'], seen, title: 'x', note: 'ወአመ '.repeat(900) });
	assert.ok(r.url.length < 7000, String(r.url.length)); assert.match(new URL(r.url).searchParams.get('body'), /…$/);
});
