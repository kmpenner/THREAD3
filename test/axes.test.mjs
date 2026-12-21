// G1: each check code belongs to one of Strutz's five axes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

test('every check code has one of the five axes', () => {
	const src = fs.readdirSync('js/edition').map(f => fs.readFileSync('js/edition/' + f, 'utf8')).join('\n');
	const codes = new Set();
	for (const m of src.matchAll(/(?:add|push)\(\{? ?(?:level: )?'(?:error|warn|info|ok)', ?(?:code: )?'([a-z_]+)'/g)) codes.add(m[1]);
	for (const m of src.matchAll(/code: '([a-z_]+)'/g)) codes.add(m[1]);
	assert.ok(codes.size > 50);
	const axes = T3ED.AXES.map(a => a[0]);
	assert.equal(axes.length, 5);
	const missing = [...codes].filter(c => !axes.includes(T3ED.checkAxis(c)));
	assert.deepEqual(missing, []);
});

test('axisCounts skips passed checks', () => {
	const n = T3ED.axisCounts([{ level: 'error', code: 'xml' }, { level: 'ok', code: 'xml' }, { level: 'warn', code: 'hedge' }]);
	assert.equal(n.syntax, 1); assert.equal(n.semantic, 1); assert.equal(n.fidelity, 0);
});

test('A1: findTags searches every phase and names the page', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.transcribe.status = 'approved';
	p.phases.transcribe.cycles = [{ n: 1, approved: '2026-11-01', curated: { WORK: '<ab><pb n="1r"/>a <persName>Yosef</persName>\n<pb n="1v"/><unclear>b</unclear></ab>' } }];
	p.phases.translate.cycles = [{ n: 1, curated: { WORK: '<p><persName>Joseph</persName></p>' } }];
	const h = T3ED.findTags(p, '<persName', 'regex');
	assert.deepEqual(h.map(x => x.stage), ['transcribe', 'translate']);
	assert.equal(h[0].page, '1r');
	const u = T3ED.findTags(p, '<unclear', 'regex');
	assert.equal(u.length, 1); assert.equal(u[0].page, '1v');
});
