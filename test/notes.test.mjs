/* A reader's notes: the file they download, read back here and by Commentary, and the issue one becomes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;
const note = { id: 'a1', row: 'vIsa.1.17', layer: 'col-norm', place: 'Isa.1.17', quote: 'μάθετε', prefix: 'ὑμῶν ', suffix: ' καλὸν', text: 'Cf. <Deut> 10:18 & "more"', made: '2026-12-23T10:00:00.000Z', changed: '2026-12-23T11:00:00.000Z' };

test('notes survive the file a reader downloads, and Commentary imports it', () => {
	const json = JSON.stringify(T3PUB.notesPage([note, { ...note, id: 'a2', quote: '', prefix: '', suffix: '' }], 'https://ed.test/isa/', 'Isaiah'));
	assert.deepEqual(T3PUB.notesFrom(json), [note, { ...note, id: 'a2', quote: '', prefix: '', suffix: '' }]);
	assert.ok(T3ED.isWebAnnotations(json));
	const c = T3ED.readWebAnnotations(json).commentary;
	assert.match(c, /source="https:\/\/ed\.test\/isa\/"><quote>μάθετε<\/quote> Cf\. &lt;Deut&gt; 10:18 &amp;/);
});

test('a notes file with nothing usable in it adds nothing', () => {
	assert.deepEqual(T3PUB.notesFrom('{"items":[null,{},{"id":"x","body":{"value":" "},"target":{}},{"body":{"value":"no id"},"target":{"selector":{"type":"FragmentSelector","value":"v1"}}}]}'), []);
	assert.throws(() => T3PUB.notesFrom('not json'));
	const odd = T3PUB.notesFrom(JSON.stringify({ items: [{ id: 'x', created: 'never', 'thread3:layer': 'constructor', body: { value: 'n' }, target: { selector: { type: 'FragmentSelector', value: 'v1' } } }] }))[0];
	assert.equal(odd.layer, 'col-norm'); assert.equal(odd.made, '1970-01-01T00:00:00.000Z');
});

test('the page carries the notes script, print does not, and a title cannot break out of it', () => {
	const p = T3ED.upgrade(JSON.parse(fs.readFileSync(new URL('../data/sample/marchalianus-p175.json', import.meta.url), 'utf8')));
	const x = T3ED.publication(p);
	assert.match(T3PUB.html(x.xml, { DOMParser }), /t3-notes:/);
	assert.doesNotMatch(T3PUB.html(x.xml, { DOMParser, medium: 'print' }), /t3-notes:/);
	assert.doesNotMatch(T3PUB.notesScript('me/ed', '</script><img>'), /<img>/);
	assert.match(T3PUB.notesScript('me/ed"x', 't'), /"repo":""/);
});
