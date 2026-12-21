/*
	Source hygiene.

	A stray control character in a source file is invisible in an editor and
	harmless at runtime - a NUL inside a string literal is a perfectly valid JS
	character - but it makes the file binary to every text tool. One crept into
	vmr-api.js and silently defeated grep over that file, which is a bad way to
	lose a debugging session.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sources(dir, out = []) {
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		if (e.name === 'node_modules' || e.name === '.git' || e.name === 'lib' || e.name === 'scratch') continue;
		const p = path.join(dir, e.name);
		if (e.isDirectory()) sources(p, out);
		else if (/\.(js|mjs|html|json)$/.test(e.name)) out.push(p);
	}
	return out;
}

test('no source file contains a stray control character', () => {
	const offenders = [];

	for (const file of sources(ROOT)) {
		const raw = fs.readFileSync(file);
		for (let i = 0; i < raw.length; ++i) {
			const b = raw[i];
			// tab, newline and carriage return are the only ones expected
			if (b === 9 || b === 10 || b === 13) continue;
			if (b < 32) {
				const line = raw.subarray(0, i).toString('utf8').split('\n').length;
				offenders.push(`${path.relative(ROOT, file)}:${line} byte 0x${b.toString(16)}`);
				break;
			}
		}
	}

	assert.deepEqual(offenders, []);
});

test('every source file is valid UTF-8', () => {
	const bad = [];
	for (const file of sources(ROOT)) {
		const raw = fs.readFileSync(file);
		if (!Buffer.from(raw.toString('utf8'), 'utf8').equals(raw)) {
			bad.push(path.relative(ROOT, file));
		}
	}
	assert.deepEqual(bad, []);
});
