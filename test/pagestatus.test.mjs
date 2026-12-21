// C1: per-page status grid, review flags, and status in the IIIF manifest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

test('pageStatus gives one cell per page per page phase', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.transcribe.status = 'approved';
	p.phases.transcribe.approved = { WORK: '<pb n="1r"/>a<pb n="1v"/>b' }; p.phases.transcribe.cycles = [];
	p.phases.reread.cycles = [{ n: 1, curated: { WORK: '<pb n="1r"/>a' } }];
	T3ED.flagPage(p, 'reread', 'fol. 1v', 'ink faded');
	const st = T3ED.pageStatus(p);
	assert.deepEqual(st.pages, ['1r', '1v']);
	assert.equal(st.cells.transcribe['1r'], 'approved');
	assert.equal(st.cells.reread['1r'], 'drafted');
	assert.equal(st.cells.reread['1v'], 'review');
	assert.equal(st.cells.layout['1r'], '');
	assert.equal(st.count.approved, 2);
	T3ED.flagPage(p, 'reread', '1v');
	assert.equal(T3ED.pageStatus(p).cells.reread['1v'], '');
});
