/*
	Fixes from a user walkthrough:
	checks that follow their inputs, requests that are not asked twice,
	a duplicated edition caught, and claims that hedge or are unchecked.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const S = T3ED.STAGES;

test('checks re-run when an earlier phase is re-approved, not only when the draft is edited', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const c = T3ED.startCycle(p, 'transcribe', '');
	T3ED.receiveDraft(p, 'transcribe', c, '=== WORK ===\n<ab><lb n="1"/>x</ab>\n=== STATUS ===\ndone\n');
	const first = T3ED.freshChecks(p, 'transcribe', c), key = c.checksKey;
	assert.equal(T3ED.freshChecks(p, 'transcribe', c), first, 'same inputs: the stored checks are kept');
	T3ED.skip(p, S[0], 're-approved');
	T3ED.freshChecks(p, 'transcribe', c);
	assert.notEqual(c.checksKey, key, 'an upstream stamp is part of the key');
	c.curated.WORK = '<ab><lb n="1"/>y</ab>';
	const k2 = c.checksKey; T3ED.freshChecks(p, 'transcribe', c);
	assert.notEqual(c.checksKey, k2);
});

test('a request restating an earlier one, in other words or another phase, is not added again', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const reply = needs => '=== WORK ===\nx\n=== REQUESTS ===\n' + JSON.stringify(needs.map(n => ({ need: n }))) + '\n';
	T3ED.receiveDraft(p, 'orient', T3ED.startCycle(p, 'orient', ''), reply(['A higher-resolution scan of the whole page']));
	p.requests[0].status = 'declined';
	T3ED.receiveDraft(p, 'layout', T3ED.startCycle(p, 'layout', ''), reply(['Please supply a scan of the whole page at higher resolution', 'The catalogue record']));
	assert.deepEqual(p.requests.map(r => [r.id, r.status]), [['Q1', 'declined'], ['Q2', 'open']]);
	assert.equal(T3ED.sameRequest(p.requests, 'enlarged crops of the date clause'), null);
	T3ED.receiveDraft(p, 'transcribe', T3ED.startCycle(p, 'transcribe', ''), reply(['the catalogue record, please']));
	assert.deepEqual(p.requests[1].also, ['transcribe']);
	const sh = T3ED.approvalSheet(p, 'transcribe', [], {});
	assert.equal(sh.warnings.filter(w => w.code === 'request').length, 1, 'an open request wanted here is acknowledged here, once');
});

test('a WORK that holds the text twice is caught before the line count', () => {
	const lines = n => Array.from({ length: n }, (_, i) => '<lb n="' + (i + 1) + '"/>line number ' + i).join('\n');
	const once = '<ab>' + lines(8) + '</ab>';
	assert.equal(T3ED.repeatedRun(once), null);
	const twice = '<ab>' + lines(8) + '\n' + lines(8) + '</ab>';
	const r = T3ED.repeatedRun(twice);
	assert.equal(r.length, 8);
	assert.equal(r.first, 'line number 0');
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	assert.ok(T3ED.check(p, 'transcribe', { WORK: twice, STATUS: 'done' }).some(c => c.code === 'repeated' && c.level === 'error'));
});

test('a claim that hedges, and a claim still to verify, each need a decision', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const id = { place: { value: 'Paris? no - Lyon', confidence: 'low', verify: false }, date: { value: '1752', confidence: 'high', verify: true }, title: { value: 'Chronicle', confidence: 'high', verify: false } };
	const cs = T3ED.check(p, 'orient', { IDENTIFICATION: JSON.stringify(id), WORK: 'x', STATUS: 'done' });
	assert.match(cs.find(c => c.code === 'hedge').msg, /place/);
	assert.doesNotMatch(cs.find(c => c.code === 'hedge').msg, /title/);
	assert.match(cs.find(c => c.code === 'unverified').msg, /date/);
});

test('reread pairs lines by their text: a heading offset, other ids and a second copy do not misalign the comparison', () => {
	const T = T3TOOLS;
	const words = ['HERE BEGINNETH', 'the first booke', 'of the historie', 'of the kingdome', 'of the northe', 'A CHRONICLE', 'In the yeere', 'of our Lorde'];
	const first = '<ab>' + words.map((w, i) => '<lb n="' + (i + 1) + '"/>' + w).join('\n') + '</ab>';
	const body = words.slice(1).map((w, i) => '<lb n="L' + (i + 1) + '"/>' + (i === 3 ? 'of the nerthe' : w)).join('\n');
	const blind = '<head>HERE BEGINNETH</head><ab>' + body + '\n' + body + '</ab>';
	const cmp = T.compareReadings(first, blind);
	assert.equal(cmp.dropped, 7);
	assert.deepEqual(cmp.rows.map(r => [r.n, r.kind]), [['5', 'A']]);
	assert.ok(cmp.cer < 0.15, String(cmp.cer));
});

test('a second image of the same sheet is not drafted as a page of its own', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	T3ED.addMaterial(p, { kind: 'image', label: 'low', images: [{ name: 'sheet.jpg', url: 'a' }] });
	T3ED.addMaterial(p, { kind: 'image', label: 'other sheet', images: [{ name: 'b.jpg', url: 'b' }] });
	assert.equal(T3ED.pages(p, 'transcribe').length, 2);
	T3ED.addMaterial(p, { kind: 'image', label: 'high', images: [{ name: 'scan.jpg', url: 'c' }], sameSheetAs: 'R1' });
	assert.deepEqual(T3ED.pages(p, 'reread').map(x => x.file), ['sheet.jpg', 'b.jpg']);
});

test('a page reply that repeats an earlier page is dropped from the merge, and NOTES says so', () => {
	const body = Array.from({ length: 8 }, (_, i) => '<lb n="' + (i + 1) + '"/>line number ' + (i + 1) + ' of the sheet').join('\n');
	const r = '=== WORK ===\n<ab>' + body + '</ab>\n=== STATUS ===\ndone\n';
	const out = T3ED.mergePageReplies([r, r], [{ id: 'R1', file: 'a.jpg' }, { id: 'R3', file: 'b.jpg' }]);
	const b = T3ED.parseBlocks(out);
	assert.equal((b.WORK.match(/line number 3 of/g) || []).length, 1);
	assert.match(b.NOTES, /R3\/b\.jpg/);
	const two = T3ED.mergePageReplies([r, r.replace(/sheet/g, 'other text')], [{ id: 'R1', file: 'a' }, { id: 'R2', file: 'b' }]);
	assert.equal((T3ED.parseBlocks(two).WORK.match(/line number 3 of/g) || []).length, 2, 'different pages are kept');
});

test('provider errors are given in plain words', () => {
	assert.match(T3ED.plainError(Object.assign(new Error('{"error":{"code":429,"message":"Resource exhausted, free tier"}}'), { status: 429 })), /quota is used up.*free tier.*another model/);
	assert.match(T3ED.plainError(Object.assign(new Error('overloaded'), { status: 529 }), true), /^The model is busy \(HTTP 529\)\.$/);
	assert.doesNotMatch(T3ED.plainError(new Error('bad thing {"x":1}')), /\{/);
});

test('"unchanged" as IDENTIFICATION is explained, and flagged when there is nothing to keep', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.identification = '';
	const b = { IDENTIFICATION: 'unchanged', STATUS: 'done' };
	assert.equal(T3ED.check(p, 'plan', b).filter(c => c.code === 'id_unchanged')[0].level, 'warn');
	p.identification = '{"title":"x"}';
	assert.equal(T3ED.check(p, 'plan', b).filter(c => c.code === 'id_unchanged')[0].level, 'ok');
});
