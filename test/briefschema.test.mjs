/*
	Schema-aware briefs (tei.js phaseSchema): the brief is checked against
	the approved ODD before a draft, and the prompt carries the allowed table.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const SKILL = T3ED.parseSkill(require('fs').readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));
function require(m) { return createRequire(import.meta.url)(m); }

const ODD = '<schemaSpec ident="t"><moduleRef key="tei"/><moduleRef key="core" include="p lb pb hi note gap unclear choice abbr expan del add"/><moduleRef key="textstructure" include="TEI text body div"/><moduleRef key="linking" include="ab"/></schemaSpec>';
function proj(brief) {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.phases.odd = { status: 'approved', cycles: [], approved: { WORK: ODD } };
	p.briefs.transcribe = brief;
	return p;
}

test('elements named in a brief are found in tags, backticks and attribute paths', () => {
	assert.deepEqual(T3ED.briefElements({ conventions: ['mark line ends with <lb/>', 'use `seg` for runs', 'set hi/@rend', 'the word p alone is not one'] }), ['lb', 'seg', 'hi']);
});

test('a brief naming a forbidden element is a conflict with its module', () => {
	const ps = T3ED.phaseSchema(proj({ conventions: ['wrap abbreviations in <seg type="abbr">'] }), 'transcribe');
	const seg = ps.conflicts.find(r => r.element === 'seg');
	assert.ok(seg && seg.named && seg.module === 'linking');
	assert.ok(!ps.conflicts.some(r => r.element === 'lb'), 'allowed elements are not conflicts');
});

test('the prompt carries the allowed table and names the forbidden element', () => {
	const pr = T3ED.promptToText(T3ED.buildPrompt(proj({ conventions: ['use <seg>'] }), 'transcribe', SKILL, {}));
	assert.match(pr, /# Elements for this phase/);
	assert.match(pr, /Allowed: div \(textstructure\)/);
	assert.match(pr, /Not allowed, even where the brief names them: [^.]*\bseg\b/);
});

test('without an approved schema there is no table and no conflict', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	assert.equal(T3ED.phaseSchema(p, 'transcribe'), null);
});

test('a redraft carries the previous cycle\'s check findings verbatim', () => {
	const pr = T3ED.promptToText(T3ED.buildPrompt(proj({}), 'transcribe', SKILL, { previous: { response: 'x', feedback: '', checks: [{ level: 'error', code: 'odd', msg: 'seg is not allowed' }] } }));
	assert.match(pr, /- error \[odd\]: seg is not allowed/);
});
