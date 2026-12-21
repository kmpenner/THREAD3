/*
	Staleness is derived from approval stamps (js/edition/project.js
	staleFrom), so it cannot outlive the reason for it: re-approving a phase
	clears it, and reopening an earlier phase raises it on every approved
	phase after. Also the chat-formatting residue check (checks.js).
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const S = T3ED.STAGES;

// mark the first n phases done in order, each stamped against the ones before it
function doneThrough(p, n) {
	for (let i = 0; i < n; i++) { T3ED.skip(p, S[i], 'test'); p.phases[S[i]].status = 'approved'; }
}

test('a phase approved against current upstream phases is not stale', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	doneThrough(p, 4);
	S.slice(0, 4).forEach(s => assert.deepEqual(T3ED.staleFrom(p, s), [], s));
});

test('reopening a phase makes every later approved phase stale, naming the cause', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	doneThrough(p, 4);
	assert.deepEqual(T3ED.downstream(p, S[1]), [S[2], S[3]]);
	T3ED.reopen(p, S[1]);
	assert.deepEqual(T3ED.staleFrom(p, S[2]), [S[1]]);
	assert.deepEqual(T3ED.staleFrom(p, S[3]), [S[1]]);
	assert.equal(T3ED.isStale(p, S[0]), false);
});

test('re-approving the upstream phase leaves downstream stale until it too is re-approved', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	doneThrough(p, 4);
	T3ED.reopen(p, S[1]);
	T3ED.skip(p, S[1], 're-approved'); p.phases[S[1]].status = 'approved';
	assert.equal(T3ED.isStale(p, S[1]), false, 'the re-approved phase itself is current');
	assert.deepEqual(T3ED.staleFrom(p, S[2]), [S[1]], 'its stamp changed, so later work rests on an old version');
	T3ED.skip(p, S[2], 're-approved'); p.phases[S[2]].status = 'approved';
	assert.equal(T3ED.isStale(p, S[2]), false, 'approving again clears it: no flag to forget');
});

test('projects approved before stamps existed still honour the old flag', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.phases[S[2]].status = 'approved'; p.phases[S[2]].stale = true;
	assert.equal(T3ED.isStale(p, S[2]), true);
});

test('chat formatting inside the text is caught, markup and attributes are not', () => {
	assert.deepEqual(T3ED.chatResidue('<ab><lb n="14"/>Convenu Conven**u <w lemma="a__b">x</w></ab>'), ['Conven**u']);
	assert.deepEqual(T3ED.chatResidue('<ab>`code` and <!-- **note** --> ※ * asterisk</ab>'), ['`code`']);
	assert.deepEqual(T3ED.chatResidue('<ab>plain text</ab>'), []);
});

test('approval sheet: errors block, warnings and open requests need an acknowledgement keyed to their text', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.requests = [{ id: 'Q1', stage: 'layout', status: 'open', need: 'a larger image' }, { id: 'Q2', stage: 'layout', status: 'declined', need: 'x' }];
	const checks = [{ level: 'warn', code: 'measure', msg: 'No line count' }, { level: 'ok', code: 'xml', msg: 'fine' }];
	let sh = T3ED.approvalSheet(p, 'layout', checks, {});
	assert.equal(sh.blocking.length, 0);
	assert.equal(sh.warnings.length, 2, 'the warning and the open request; not the declined one');
	assert.equal(sh.ready, false);
	const acks = Object.fromEntries(sh.warnings.map(w => [w.key, 'now']));
	assert.equal(T3ED.approvalSheet(p, 'layout', checks, acks).ready, true);
	const changed = [{ level: 'warn', code: 'measure', msg: 'No line count on page 2' }];
	assert.equal(T3ED.approvalSheet(p, 'layout', changed, acks).unacked, 1, 'a changed warning asks again; the unchanged request stays acknowledged');
	const err = checks.concat([{ level: 'error', code: 'xml', msg: 'broken' }]);
	assert.equal(T3ED.approvalSheet(p, 'layout', err, acks).ready, false, 'acknowledging cannot pass an error');
});
