// Reread's dropRepeat: the O(n²) search finds the same repeated run as the old exhaustive one, and is fast on long readings
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.DOMParser = DOMParser;
globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const T = globalThis.T3TOOLS_PARTS;   // the parts table, since dropRepeat is internal

// the previous implementation, kept as the reference
function oldDropRepeat(xml) {
	const parts = String(xml || '').split(/(?=<lb\b)/), key = parts.map(p => T.fold(T.strip(p.replace(/^<lb\b[^>]*\/>/, '').replace(/<\/?(ab|div|body|text|cb|pb)\b[^>]*>/g, ''))));
	for (let len = Math.floor(key.length / 2); len >= 5; --len)
		for (let i = 0; i + 2 * len <= key.length; ++i)
			for (let j = i + len; j + len <= key.length; ++j)
				if (key.slice(i, i + len).join('\u0001') === key.slice(j, j + len).join('\u0001') && key.slice(i, i + len).join(''))
					return { xml: parts.slice(0, j).concat(parts.slice(j + len)).join(''), dropped: len };
	return { xml, dropped: 0 };
}
const reading = lines => '<ab>' + lines.map((t, i) => '<lb n="' + (i + 1) + '"/>' + t).join('') + '</ab>';

test('dropRepeat agrees with the exhaustive search', () => {
	let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
	for (let r = 0; r < 300; r++) {
		const alpha = 1 + rnd(4), base = Array.from({ length: 4 + rnd(30) }, () => rnd(5) ? 'w' + rnd(alpha) : '');
		if (rnd(2)) { const s = rnd(base.length), l = 5 + rnd(8); base.splice(rnd(base.length + 1), 0, ...base.slice(s, s + l)); }
		const x = reading(base);
		assert.deepEqual(T.dropRepeat(x), oldDropRepeat(x), x);
	}
});

test('dropRepeat drops a copied run and is fast on a long reading', () => {
	const lines = Array.from({ length: 600 }, (_, i) => 'line' + i);
	const x = reading(lines.slice(0, 400).concat(lines.slice(100, 120), lines.slice(400)));
	const t = Date.now(), r = T.dropRepeat(x);
	assert.equal(r.dropped, 20);
	assert.ok(Date.now() - t < 1000, (Date.now() - t) + ' ms');
});
