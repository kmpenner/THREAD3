/*
	The Review phase: between Assemble and Publish,
	a reading of the whole edition whose findings must each be fixed or
	accepted before it can be approved; Autopilot never approves it.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const SKILL = T3ED.parseSkill(fs.readFileSync(new URL('../data/skill/SKILL.md', import.meta.url), 'utf8'));

const codes = cs => cs.map(c => c.code);
function assembled() {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.translate.status = 'approved';
	p.phases.translate.approved = { WORK: '<div type="translation"><ab n="1">one</ab></div>' };
	p.phases.assemble.status = 'approved';
	p.phases.assemble.approved = { WORK: '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><include stage="translate"/></body></text></TEI>' };
	return p;
}
const blocks = work => ({ WORK: work, STATUS: 'done' });

test('Review sits between Assemble and Publish, outside the edition text, and may be skipped', () => {
	const S = T3ED.STAGES;
	assert.equal(S.indexOf('review'), S.indexOf('assemble') + 1);
	assert.equal(S.indexOf('publish'), S.indexOf('review') + 1);
	assert.ok(T3ED.FRAME.includes('review'));
	assert.equal(T3ED.INFO.review.label, 'Review');
	assert.ok(T3ED.OPTIONAL.includes('review'));
	assert.ok(SKILL.stages.review);
});

test('an old project gains Review: skipped once its edition is assembled, pending before', () => {
	const done = assembled(); delete done.phases.review;
	T3ED.upgrade(done);
	assert.equal(done.phases.review.status, 'skipped');
	assert.match(done.phases.review.skipReason, /added to THREAD3 after/);
	const early = T3ED.newProject({ witness: 'W' }); delete early.phases.review;
	T3ED.upgrade(early);
	assert.equal(early.phases.review.status, 'pending');
});

test('the Review prompt carries the assembled edition with its includes spliced in', () => {
	const p = assembled();
	const txt = T3ED.promptToText(T3ED.buildPrompt(p, 'review', SKILL, {}));
	assert.match(txt, /# The assembled edition/);
	assert.match(txt, /<ab n="1">one<\/ab>/);
	assert.doesNotMatch(txt, /<include stage=/);
	assert.doesNotMatch(txt, /# Output of stage translate/);
});

test('open findings block approval; fixed or accepted ones pass', () => {
	const p = assembled();
	const open = '<div type="review"><note type="finding" n="translate" subtype="error">“one” renders a word the text does not have.</note></div>';
	let cs = T3ED.check(p, 'review', blocks(open));
	assert.ok(cs.some(c => c.code === 'review_open' && c.level === 'error' && /translate/.test(c.msg)));
	const settled = '<div type="review"><note type="finding" n="translate" subtype="error">“one” renders a word the text does not have.<note type="resolution" subtype="accepted">The witness has it in the margin.</note></note></div>';
	cs = T3ED.check(p, 'review', blocks(settled));
	assert.ok(!codes(cs).includes('review_open'));
	assert.ok(cs.some(c => c.code === 'review' && c.level === 'ok'));
	assert.equal(T3ED.reviewFindings(settled)[0].resolution.how, 'accepted');
});

test('Review checks: shape, phase named, reasons for accepting, and nothing found', () => {
	const p = assembled();
	assert.ok(codes(T3ED.check(p, 'review', blocks('<div type="commentary"/>'))).includes('review_shape'));
	const noPhase = '<div type="review"><note type="finding" subtype="warn">Sigla differ.<note type="resolution" subtype="accepted"/></note></div>';
	const cs = codes(T3ED.check(p, 'review', blocks(noPhase)));
	assert.ok(cs.includes('review_stage'));
	assert.ok(cs.includes('review_accept_reason'));
	const none = T3ED.check(p, 'review', blocks('<div type="review"/>'));
	assert.ok(none.some(c => c.code === 'review' && /found nothing/.test(c.msg)));
});

test('Publish warns while Review is neither approved nor skipped', () => {
	const p = assembled();
	const front = blocks('<front><div type="introduction"><p>method; drafted by a language model</p></div></front>');
	assert.ok(codes(T3ED.check(p, 'publish', front)).includes('not_reviewed'));
	p.phases.review.status = 'skipped';
	assert.ok(!codes(T3ED.check(p, 'publish', front)).includes('not_reviewed'));
});

test('Autopilot never approves Review', () => {
	const p = assembled();
	p.phases.review.cycles = [{ n: 1, curated: blocks('<div type="review"/>') }];
	assert.throws(() => T3ED.machineApprove(p, 'review', 'm'), /editor’s to approve/);
	assert.notEqual(p.phases.review.status, 'approved');
});
