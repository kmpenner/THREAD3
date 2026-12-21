/*
	Writing a phase yourself, with no model.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class {
	parseFromString(src, type) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(src, type); }
};
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const SKILL = T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));

test('every block a phase opens with is one SKILL.md names for that phase', () => {
	for (const s of T3ED.STAGES) for (const b of T3ED.mainBlocks(s))
		assert.ok(SKILL.stages[s].includes('=== ' + b + ' ==='), `${s}: ${b} not in SKILL.md`);
});

test('a phase written by hand opens for curation with empty blocks of the right shape', () => {
	const p = T3ED.newProject({ witness: 'EMML 1939', section: 'fols 162r-168r' });
	const c = T3ED.selfDraft(p, 'plan', { by: 'Ted' });
	assert.equal(c.self, true); assert.equal(c.by, 'Ted'); assert.equal(c.model, ''); assert.equal(c.prompt || '', '');
	assert.equal(c.startedFrom, 'empty');
	assert.deepEqual(Object.keys(c.curated).sort(), ['BRIEFS', 'IDENTIFICATION', 'STANDARDS']);
	assert.equal(c.curated.BRIEFS, '{}');
	assert.ok(Array.isArray(c.checks));
	assert.ok(c.response, 'a response, so the phase is in curation');
	// WORK starts as a TEI skeleton, so the visual editor opens on it
	const tr = T3ED.selfDraft(T3ED.newProject({ language: 'Greek' }), 'translate');
	assert.equal(tr.startedFrom, 'skeleton'); assert.match(tr.curated.WORK, /^<div type="translation" xml:lang="en">/);
	assert.match(T3ED.selfDraft(T3ED.newProject({ language: 'Greek' }), 'transcribe').curated.WORK, /xml:lang="grc"/);
	assert.match(T3ED.selfDraft(T3ED.newProject({}), 'catalogue').curated.WORK, /^<msDesc>/);
	assert.equal(T3ED.selfDraft(T3ED.newProject({}), 'translate').by, 'the editor');
});

test('it starts from the last draft, else the approved text, else a material’s text', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.materials.push({ id: 'T1', kind: 'text', label: 'OCR', text: 'ወአመ፡ ሞተ፡', images: [] });
	const t = T3ED.selfDraft(p, 'transcribe', { by: 'Ted' });
	assert.match(t.curated.WORK, /ወአመ፡ ሞተ፡/); assert.equal(t.startedFrom, 'material T1');
	t.curated.WORK = '<div type="edition"><lb n="1"/>ወአመ፡</div>';
	const again = T3ED.selfDraft(p, 'transcribe', { by: 'Ted' });
	assert.equal(again.startedFrom, 'previous cycle'); assert.equal(again.curated.WORK, t.curated.WORK);
	assert.equal(again.n, 2);
	T3ED.approve(p, 'transcribe');
	const rr = T3ED.selfDraft(p, 'reread', { by: 'Ted' });
	assert.equal(rr.startedFrom, 'transcribe'); assert.equal(rr.curated.WORK, t.curated.WORK);
	assert.ok('DECISIONS' in rr.curated);
});

test('the cycle keeps its author through the repo folder', () => {
	const p = T3ED.newProject({ witness: 'W' });
	T3ED.selfDraft(p, 'translate', { by: 'Ted' });
	const back = T3ED.fromFolder(T3ED.toFolder(p));
	const c = back.phases.translate.cycles[0];
	assert.equal(c.self, true); assert.equal(c.by, 'Ted');
});
