/*
	Upkeep lessons from opm: a project folder carries AGENTS.md for an agent,
	`update` replaces files THREAD3 wrote only when nobody edited them
	(else FILE.new), repeated validation errors are grouped, and the
	published edition has a dark colour scheme.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, scripts } from './scripts.mjs';

for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });

test('a new project folder has AGENTS.md; update keeps an edited copy and writes .new', () => {
	const d = fs.mkdtempSync(path.join(os.tmpdir(), 't3up-'));
	cli('new', d, '--witness', 'W', '--section', 'S', '--folder');
	assert.match(fs.readFileSync(path.join(d, 'AGENTS.md'), 'utf8'), /approve` is the editor's, never yours/);
	assert.match(fs.readFileSync(path.join(d, 'CLAUDE.md'), 'utf8'), /AGENTS\.md/);
	const ledger = JSON.parse(fs.readFileSync(path.join(d, '.thread3/written.json'), 'utf8'));
	assert.deepEqual(Object.keys(ledger).sort(), ['AGENTS.md', 'CLAUDE.md']);
	// an old THREAD3 copy nobody touched is replaced
	fs.writeFileSync(path.join(d, 'CLAUDE.md'), 'old\n');
	ledger['CLAUDE.md'] = shaOf('old\n');
	fs.writeFileSync(path.join(d, '.thread3/written.json'), JSON.stringify(ledger));
	fs.appendFileSync(path.join(d, 'AGENTS.md'), 'mine\n');
	const out = cli('update', d);
	assert.match(out, /AGENTS\.md: you changed it/);
	assert.match(out, /CLAUDE\.md: updated/);
	assert.match(fs.readFileSync(path.join(d, 'AGENTS.md'), 'utf8'), /mine/);
	assert.ok(fs.existsSync(path.join(d, 'AGENTS.md.new')));
	assert.ok(!fs.existsSync(path.join(d, '.github')), 'update writes no workflow the folder never had');
	assert.match(cli('check', d), /No changes/);
	fs.rmSync(d, { recursive: true });
});
function shaOf(s) { return execFileSync('node', ['-e', `process.stdout.write(require('crypto').createHash('sha256').update(${JSON.stringify(s)}).digest('hex'))`], { encoding: 'utf8' }); }

test('groupSame folds one error at many lines into one entry', () => {
	const g = T3TOOLS_PARTS.groupSame([{ m: 'a', l: 3 }, { m: 'b', l: 4 }, { m: 'a', l: 9 }, { m: 'a', l: 12 }], e => e.m, e => e.l);
	assert.equal(g.length, 2);
	assert.equal(g[0].times, ' (3×; first at line 3, also 9, 12)');
	assert.equal(g[1].times, '');
});

test('the published edition has dark-mode colours for screens only', () => {
	const src = fs.readFileSync(path.join(ROOT, 'js/publish/html.js'), 'utf8');
	assert.match(src, /@media screen and \(prefers-color-scheme: dark\)/);
	const css = src.slice(src.indexOf("':root {"), src.indexOf('@media print'));
	assert.doesNotMatch(css.replace(/:root \{[^}]*\}/g, ''), /background: #fff/);
});

test('srcTagAt finds the k-th start tag, as renderTEI numbers elements', () => {
	const src = fs.readFileSync(path.join(ROOT, 'modules/edition/js/render.js'), 'utf8');
	const fn = src.slice(src.indexOf('function srcTagAt'), src.indexOf('\n}\n', src.indexOf('function srcTagAt')) + 2);
	const srcTagAt = vm.runInNewContext('(' + fn + ')');
	const x = '<?xml version="1.0"?>\n<!-- <no> -->\n<ab><lb n="1"/>a <w lemma="x">b</w></ab>';
	assert.equal(x.slice(srcTagAt(x, 0).at).slice(0, 3), '<ab');
	assert.equal(x.slice(srcTagAt(x, 2).at).slice(0, 2), '<w');
	assert.equal(srcTagAt(x, 3), null);
	assert.match(src, /data-src="' \+ k \+ '"/);
});
