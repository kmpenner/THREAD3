// The page and node (thread3-edition.js, which the CLI uses) must load the same edition parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
test('index.html and thread3-edition.js load the same edition parts, in the same order', () => {
	const node = JSON.parse(read('js/thread3-edition.js').match(/\[('core\.js'[^\]]*)\]/)[1].replace(/'/g, '"').replace(/^/, '[') + ']');
	const page = [...read('modules/edition/index.html').matchAll(/src="\.\.\/\.\.\/js\/edition\/([\w-]+\.js)"/g)].map(m => m[1]).filter(f => node.includes(f));
	assert.deepEqual(page, node);
	const onDisk = readdirSync(new URL('js/edition/', root)).filter(f => f.endsWith('.js'));
	for (const f of onDisk) assert.ok(read('modules/edition/index.html').includes('js/edition/' + f), f + ' is not loaded by the page');
});
