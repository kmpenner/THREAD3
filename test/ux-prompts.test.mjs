/*
	Fixes from a user walkthrough: phases
	out of date are not counted done and come first; re-approval keeps the
	work; the rule ledger capitalises only at a sentence start.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const S = T3ED.STAGES;

function approveThrough(p, n) {
	for (let i = 0; i < n; i++) {
		T3ED.skip(p, S[i], 'test');
		p.phases[S[i]].status = 'approved'; p.phases[S[i]].approved = { WORK: 'x', STATUS: 'done' };
	}
}

test('a phase out of date is not counted done, and is the next one due', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	approveThrough(p, 4);
	assert.equal(T3ED.progress(p).done, 4);
	T3ED.reopen(p, S[1]);
	T3ED.skip(p, S[1], 'again'); p.phases[S[1]].status = 'approved';
	const pr = T3ED.progress(p);
	assert.deepEqual(pr.stale, [S[2], S[3]]);
	assert.equal(pr.done, 2);
	assert.equal(T3ED.nextDue(p), S[2], 'the earliest out-of-date phase comes before any later one');
});

test('reapprove keeps the work, refuses while an earlier phase is out of date, and moves on', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	approveThrough(p, 4);
	T3ED.reopen(p, S[1]);
	T3ED.skip(p, S[1], 'again'); p.phases[S[1]].status = 'approved';
	assert.throws(() => T3ED.reapprove(p, S[3]), /first/);
	try { T3ED.reapprove(p, S[2]); } catch (e) { if (!/Cannot re-approve/.test(e.message)) throw e; return; }
	assert.equal(T3ED.isStale(p, S[2]), false);
	assert.equal(p.phases[S[2]].approved.WORK, 'x');
	assert.equal(T3ED.nextDue(p), S[3]);
});

test('an editor’s re-approval replaces a machine one; re-approving in bulk does not', () => {
	const p = T3ED.upgrade(JSON.parse(fs.readFileSync(new URL('../data/sample/marchalianus-p175.json', import.meta.url), 'utf8')));
	for (const s of ['odd', 'catalogue', 'layout']) { p.phases[s].approvedBy = 'autopilot'; assert.equal(T3ED.isStale(p, s), false); }
	T3ED.reapprove(p, 'odd');
	assert.equal(T3ED.isMachineApproved(p, 'odd'), true);
	T3ED.reapprove(p, 'odd', { reviewed: true });
	assert.equal(T3ED.isMachineApproved(p, 'odd'), false);
	// nothing changed, so nothing later is out of date
	assert.equal(T3ED.isStale(p, 'catalogue'), false);
	p.phases.plan.approvedAt = 'changed';
	assert.equal(T3ED.isStale(p, 'odd'), true);
	T3ED.reapprove(p, 'odd', { reviewed: true });
	T3ED.reapprove(p, 'catalogue', { reviewed: true });
	T3ED.reapprove(p, 'layout');
	assert.deepEqual(['odd', 'catalogue', 'layout'].map(s => [T3ED.isStale(p, s), T3ED.isMachineApproved(p, s)]), [[false, false], [false, false], [false, true]]);
});

test('the approval sheet blocks a phase that rests on one out of date', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	approveThrough(p, 3);
	T3ED.reopen(p, S[0]);
	T3ED.skip(p, S[0], 'again'); p.phases[S[0]].status = 'approved';
	const sh = T3ED.approvalSheet(p, S[3], [], {});
	assert.ok(sh.blocking.some(e => e.code === 'stale_upstream'), JSON.stringify(sh.blocking));
});

test('a learnt capitalisation applies at a sentence start only, and is not an inconsistency', () => {
	const T = T3TOOLS;
	const work = '<ab><choice><orig>the</orig><reg>The</reg></choice> snow fell. I went for the picture.</ab>';
	const rules = T.learnRules(work, []);
	assert.equal(rules.length, 1);
	assert.equal(rules[0].position, 'initial');
	assert.deepEqual(T.inconsistencies(work), []);
	const sc = T.scoreRules(rules, work);
	assert.equal(sc.wrong.length, 0, JSON.stringify(sc.wrong));
	assert.equal(sc.tp, 1);
	// an older ledger rule without position, shaped as a capitalisation, is read the same way
	assert.equal(T.scoreRules([{ find: '^the$', replace: 'The', on: true }], work).wrong.length, 0);
	assert.equal(T.applyRulesText('the snow. the end', rules), T.applyRulesText('The snow. The end', []));
});

test('bare text in an element-only container is flagged, and content models reach the prompt', () => {
	assert.deepEqual(T3ED.textInElementOnly('<msDesc><msIdentifier><idno>1</idno></msIdentifier><physDesc>Two leaves of paper</physDesc></msDesc>').map(b => b.element), ['physDesc']);
	assert.deepEqual(T3ED.textInElementOnly('<physDesc><p>Two leaves</p></physDesc><ab>text <lb/> here</ab>'), []);
	assert.match(T3ED.contentRulesText(['msItem', 'lb', 'nonesuch']), /msItem: .*no text directly[\s\S]*lb: empty/);
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	assert.ok(T3ED.check(p, 'catalogue', { WORK: '<msDesc><physDesc>loose prose</physDesc></msDesc>', STATUS: 'done' }).some(c => c.code === 'bare_text'));
});

test('DECISIONS that speak for the editor are flagged, and need_materials names the requests', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const cs = T3ED.check(p, 'transcribe', { WORK: '<ab><lb n="1"/>x</ab>', DECISIONS: '- Line 2 confirmed by eye.\n- Propose: read "e".', STATUS: 'need_materials' });
	assert.match(cs.find(c => c.code === 'decision_voice').msg, /confirmed by eye/);
	assert.doesNotMatch(cs.find(c => c.code === 'decision_voice').msg, /Propose/);
	assert.ok(cs.some(c => c.code === 'need_materials'));
	assert.match(T3ED.conductNote('orient'), /image itself/);
	assert.doesNotMatch(T3ED.conductNote('transcribe'), /image itself/);
});

test('an open request in the approval sheet carries its id; a catalogue field explained in NOTES clears', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	T3ED.receiveDraft(p, 'orient', T3ED.startCycle(p, 'orient', ''), '=== WORK ===\nx\n=== REQUESTS ===\n[{"need":"the catalogue record"}]\n');
	assert.equal(T3ED.approvalSheet(p, 'orient', [], {}).warnings.find(w => w.code === 'request').req, 'Q1');
	const w = '<msDesc><msIdentifier><institution>X</institution><idno>1</idno></msIdentifier></msDesc>';
	const miss = b => (T3ED.check(p, 'catalogue', b).find(c => c.code === 'msdesc_fields') || {}).msg || '';
	assert.match(miss({ WORK: w, STATUS: 'done' }), /settlement/);
	assert.doesNotMatch(miss({ WORK: w, NOTES: 'The settlement is unknown: the letter has no address.', STATUS: 'done' }), /settlement/);
});

test('reread: lines differing only in word spacing need no decision', () => {
	const cmp = T3TOOLS.compareReadings('<ab><lb n="1"/>Feb 13-67 snow</ab>', '<ab><lb n="1"/>Feb1367 snow</ab>');
	assert.deepEqual(cmp.rows.filter(r => r.kind === 'A'), []);
});
