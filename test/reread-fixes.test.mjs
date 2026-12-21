import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { scripts } from './scripts.mjs';
vm.runInThisContext(fs.readFileSync(new URL('../data/schema/tei-spec.js', import.meta.url), 'utf8').replace('var T3SPEC_DATA', 'globalThis.T3SPEC_DATA'));
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const E = T3ED;

test('two plan objects in a row are merged, not rejected', () => {
	const r = E.readBlock('PLAN CHANGES', '{"commentary": {"goal": "a"}}\n\n{"translate": {"goal": "b"}}');
	assert.equal(r.error, null);
	assert.deepEqual(Object.keys(r.value).sort(), ['commentary', 'translate']);
});
test('a page whose plan block is prose loses only its own entries', () => {
	const rep = (pb, plan) => `=== WORK ===\n<div type="edition"><pb n="${pb}"/><ab><lb n="1"/>x</ab></div>\n=== PLAN CHANGES ===\n${plan}\n=== STATUS ===\ndone`;
	const out = E.parseBlocks(E.mergePageReplies([rep('1r', '{"commentary": {"goal": "a"}}'), rep('1v', 'I would change the commentary brief.')], [{ id: 'R1', file: 'a.jpg' }, { id: 'R1', file: 'b.jpg' }]));
	assert.deepEqual(JSON.parse(out['PLAN CHANGES']), { commentary: { goal: 'a' } });
	assert.match(out.NOTES, /PLAN CHANGES from R1\/b\.jpg/);
});
test('a note naming a tag has its markup written as text', () => {
	const r = E.escapeNoteMarkup('<ab><lb n="1"/>a</ab><note>every <pc> after it shifts</note><note>a <hi rend="italic">fine</hi> note</note>');
	assert.equal(r.fixed, 1);
	assert.match(r.work, /every &lt;pc&gt; after/);
	assert.match(r.work, /<hi rend="italic">fine<\/hi>/);
});
test('guidance cites the parser line, not a line the note quotes', () => {
	const text = ['<div>', '<lb n="1"/>Hic liber', '<note>quoted: <lb n="1"/>Hic liber</note>', '</div>'].join('\n');
	const g = E.redraftGuidance([{ level: 'error', code: 'xml', msg: 'WORK is not well-formed XML: error on line 3 at column 9', find: 'Hic liber' }], text);
	assert.match(g, /line 3: <note>/);
});
