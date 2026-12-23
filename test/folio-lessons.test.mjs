import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { buildServiceWorker } from '../scripts/build-sw.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED } = globalThis;

describe('Folio lesson #1: generated offline PWA service worker', () => {
	it('generates valid sw.js with a non-empty FILES list and version hash', () => {
		const res = buildServiceWorker(false);
		assert.match(res.version, /^[0-9a-f]{12}$/);
		assert.ok(res.files.includes('./'));
		assert.ok(res.files.includes('index.html'));
		assert.ok(res.files.includes('manifest.webmanifest'));
		assert.ok(res.files.includes('modules/edition/js/loupe.js'));
		assert.ok(res.files.includes('modules/edition/js/finder.js'));
		for (const f of ['data/skill/SKILL.md', 'data/sigla.json', 'data/schema/tei-spec.js']) assert.ok(res.files.includes(f), f);
		// one missing file and the whole saved copy fails, so the list must be the present one
		const sw = fs.readFileSync('sw.js', 'utf8');
		assert.deepStrictEqual(JSON.parse(/const FILES = (\[.*\]);/.exec(sw)[1]), res.files, 'run: node scripts/build-sw.mjs');
		assert.strictEqual(sw.replace(/VERSION = '\w+'/, ''), res.code.replace(/VERSION = '\w+'/, ''));
	});
});

describe('Folio lesson #3: additive full-library ZIP backup', () => {
	it('builds readable backup files and merges additively without removing existing projects', () => {
		const p1 = T3ED.newProject({ witness: 'Ross. 356', section: 'PrMan', title: 'Prayer of Manasseh' });
		const p2 = T3ED.newProject({ witness: 'Sinaiticus', section: 'Isa 1', title: 'Isaiah 1' });
		const b = T3ED.buildBackupFiles([p1, p2], { 't3.loupe': '1' }, { created: '2026-12-23T00:00:00Z' });
		assert.strictEqual(b.manifest.version, 1);
		assert.strictEqual(b.manifest.projects.length, 2);
		assert.strictEqual(b.files[0].name, 'library.json');
		assert.strictEqual(b.manifest.settings['t3.loupe'], '1');

		const merged = T3ED.mergeBackup([p1], [p1, p2]);
		assert.strictEqual(merged.projects.length, 2);
		assert.deepStrictEqual(merged.skipped, [p1.id]);
		assert.deepStrictEqual(merged.added, [p2.id]);
	});
});

describe('Folio lesson #5: lightweight visual marks on page scans', () => {
	it('stores, reads, and clears marks alongside project.lineBoxes without breaking lineCount', () => {
		const p = T3ED.newProject({ witness: 'Test', section: 'f.1r' });
		p.lineBoxes = { 'm1/p001.jpg': { width: 1000, height: 1000, columns: [{ box: [0, 0, 1000, 1000], lines: [[10, 10, 900, 40]] }] } };
		const m = T3ED.addMark(p, 'm1/p001.jpg', { x: 100, y: 20, w: 40, h: 20, kind: 'circle', color: '#ff0066', note: 'worn het' });
		assert.strictEqual(m.kind, 'circle');
		assert.strictEqual(T3ED.marksFor(p, 'm1/p001.jpg').length, 1);
		assert.strictEqual(T3ED.lineCount(p.lineBoxes['m1/p001.jpg']), 1);
		T3ED.clearMarks(p, 'm1/p001.jpg');
		assert.strictEqual(T3ED.marksFor(p, 'm1/p001.jpg').length, 0);
	});
});
