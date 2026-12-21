/*
	The Constitute phase: between Collate and
	Apparatus, a decision per variation unit, with its reason, and every
	emendation marked as one.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
globalThis.DOMParser = class { parseFromString(src, type) { return new XDOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(src, type); } };
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const SKILL = T3ED.parseSkill(fs.readFileSync(new URL('../data/skill/SKILL.md', import.meta.url), 'utf8'));

const codes = cs => cs.map(c => c.code);
const ok = WORK => ({ status: 'approved', cycles: [], approved: { WORK } });
const blocks = WORK => ({ WORK, STATUS: 'done' });
function collated() {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.collate = ok('<listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><div type="collation"><app n="1:1"><lem wit="#A">καί</lem><rdg wit="#B">δέ</rdg></app><app n="1:2"><lem wit="#A">λόγος</lem><rdg wit="#B">λόγου</rdg></app></div>');
	return p;
}

test('Constitute sits between Collate and Apparatus, is optional, and is off for diplomatic and translation scopes', () => {
	const S = T3ED.STAGES;
	assert.equal(S.indexOf('constitute'), S.indexOf('collate') + 1);
	assert.equal(S.indexOf('apparatus'), S.indexOf('constitute') + 1);
	assert.ok(!T3ED.FRAME.includes('constitute'));
	assert.ok(T3ED.OPTIONAL.includes('constitute'));
	assert.ok(SKILL.stages.constitute);
});

test('an old project gains Constitute: skipped once its collation was taken further, pending before', () => {
	const later = collated(); later.phases.apparatus.cycles = [{ n: 1 }]; delete later.phases.constitute;
	T3ED.upgrade(later);
	assert.equal(later.phases.constitute.status, 'skipped');
	assert.match(later.phases.constitute.skipReason, /added to THREAD3 after/);
	const early = collated(); delete early.phases.constitute;
	T3ED.upgrade(early);
	assert.equal(early.phases.constitute.status, 'pending');
});

test('Constitute is given the collation, and Apparatus is given the constitution', () => {
	const p = collated();
	assert.ok(T3ED.inputsFor(p, 'constitute').stages.includes('collate'));
	p.phases.constitute = ok('<div type="constitution"/>');
	assert.ok(T3ED.inputsFor(p, 'apparatus').stages.includes('constitute'));
});

test('every unit needs one chosen reading with a reason; a reading no witness has must be a signed conjecture', () => {
	const p = collated();
	const one = '<div type="constitution"><app n="1:1"><lem wit="#A">καί</lem><rdg wit="#B">δέ</rdg><note type="reason">B normalises.</note></app></div>';
	let cs = T3ED.check(p, 'constitute', blocks(one));
	assert.ok(cs.some(c => c.code === 'constitute_unit_missing' && /1:2/.test(c.msg)));
	const bad = '<div type="constitution"><app n="1:1"><lem>καί</lem></app><app n="1:2"><lem type="conjecture">λόγοι</lem><rdg wit="#A">λόγος</rdg><note type="reason">sense</note></app></div>';
	cs = codes(T3ED.check(p, 'constitute', blocks(bad)));
	assert.ok(cs.includes('unmarked_conjecture'));
	assert.ok(cs.includes('constitute_no_reason'));
	assert.ok(cs.includes('conjecture_unsigned'));
	const good = '<div type="constitution"><app n="1:1"><lem wit="#A">καί</lem><rdg wit="#B">δέ</rdg><note type="reason">B normalises.</note></app><app n="1:2"><lem type="conjecture" resp="#ed">λόγοι</lem><rdg wit="#A #B">λόγος</rdg><note type="reason">The plural is needed by the verb.</note></app></div>';
	cs = T3ED.check(p, 'constitute', blocks(good));
	assert.ok(!codes(cs).some(c => /^(constitute_|unmarked_|conjecture_)/.test(c)), JSON.stringify(cs.filter(c => c.level !== 'ok')));
	assert.ok(cs.some(c => c.code === 'constitution' && c.level === 'ok'));
	assert.ok(codes(T3ED.check(p, 'constitute', blocks('<div type="apparatus"/>'))).includes('constitution_shape'));
});

test('a stemma in the constitution uses the collation’s witnesses and declared lost exemplars', () => {
	const p = collated();
	const st = g => '<div type="constitution"><note type="stemma"><graph type="stemma">' + g + '</graph></note><app n="1:1"><lem wit="#A">καί</lem><note type="reason">r</note></app><app n="1:2"><lem wit="#A">λόγος</lem><note type="reason">r</note></app></div>';
	assert.ok(!T3ED.check(p, 'constitute', blocks(st('<node xml:id="alpha" type="hyparchetype"/><node xml:id="A"/><node xml:id="B"/><arc from="#alpha" to="#A"/><arc from="#alpha" to="#B"/>'))).some(c => c.code === 'stemma_nodes'));
	const bad = T3ED.check(p, 'constitute', blocks(st('<node xml:id="A"/><node xml:id="Z"/><arc from="#A" to="#Q"/>'))).find(c => c.code === 'stemma_nodes');
	assert.match(bad.msg, /Z is not a witness/);
	assert.match(bad.msg, /arc to Q/);
});
