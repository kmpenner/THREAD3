import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const A = '<ab><pb n="3"/><lb n="1"/>καιελεγεν <lb n="2"/>τοιςμαθηταις <lb n="3"/>αυτου</ab>';
const B = '<ab><pb n="3"/><lb n="1"/>καιελεγεν <lb n="2"/>τοιςοχλοις <lb n="3"/>αυτου</ab>';

function project() {
	const p = T3ED.newProject({ witness: 'Test', section: 'Lk', language: 'Greek' });
	p.lineBoxes = { 'm1/p003.jpg': { width: 100, height: 100, columns: [{ box: [0, 0, 100, 100], lines: [[0, 0, 100, 30], [0, 30, 100, 60], [0, 60, 100, 90]] }],
		crops: [1, 2, 3].map(n => ({ col: 1, n, url: 'data:image/jpeg;base64,L' + n })) } };
	return p;
}

describe('blind line check', () => {
	it('finds the crop of a disputed line by page and column', () => {
		const p = project();
		assert.strictEqual(T3ED.cropFor(p, '3', '2'), 'data:image/jpeg;base64,L2');
		assert.strictEqual(T3ED.cropFor(p, '3', '9'), '');
		p.lineBoxes['m1/p004.jpg'] = p.lineBoxes['m1/p003.jpg'];
		assert.strictEqual(T3ED.cropFor(p, '4', '1'), 'data:image/jpeg;base64,L1');
		assert.strictEqual(T3ED.cropFor(p, '7', '1'), '');
	});
	it('lists only reading differences, and the prompt names neither candidate', () => {
		const rows = T.lineCheckRows(A, B);
		assert.deepStrictEqual(rows.map(r => r.n), ['2']);
		const pr = T3ED.lineCheckPrompt('Greek', 'data:x');
		const txt = pr.parts.map(x => x.text || '').join(' ');
		assert.ok(!/μαθηταις|οχλοις/.test(txt));
	});
	it('says which reading the crop read stands nearer', () => {
		const r = T.lineCheckRows(A, B)[0];
		assert.strictEqual(T.sideOf(r, 'τοις οχλοις'), 'b');
		assert.strictEqual(T.sideOf(r, 'τοις μαθηταις'), 'a');
		assert.strictEqual(T.sideOf(r, ''), '');
		assert.match(T.lineCheckNote(r, { [T.lineKey(r)]: 'τοις οχλοις' }), /nearer the independent/);
	});
	it('puts the crop reads into the reread prompt', () => {
		const p = project();
		p.phases.transcribe.status = 'approved'; p.phases.transcribe.approved = { WORK: A };
		const r = T.lineCheckRows(A, B)[0];
		const txt = T.prompt(p, 'reread', { independent: B, lineReads: { [T.lineKey(r)]: 'τοις οχλοις' } });
		assert.match(txt, /line crop read blind: τοις οχλοις/);
		assert.match(txt, /weigh it as an independent witness/);
	});
	it('warns when the reread keeps words both blind readers stand against', () => {
		const p = project();
		p.phases.transcribe.status = 'approved'; p.phases.transcribe.approved = { WORK: A };
		const r = T.lineCheckRows(A, B)[0];
		p.phases.reread.cycles = [{ n: 1, independent: '=== WORK ===\n' + B, lineReads: { [T.lineKey(r)]: 'τοις οχλοις' }, blocks: { WORK: A, DECISIONS: 'line 2: kept' } }];
		const codes = [];
		T.checks(p, 'reread', { WORK: A, DECISIONS: 'line 2: kept' }, (level, code) => codes.push(code));
		assert.ok(codes.includes('line_check'), codes.join(','));
		assert.ok(codes.includes('line_check_overruled'), codes.join(','));
	});
});

describe('forms lexicon in Reread', () => {
	it('lists forms no earlier approved transcription has', async () => {
		const words = Array.from({ length: 320 }, (_, i) => 'λεξις' + String.fromCharCode(0x3b1 + (i % 24)) + String.fromCharCode(0x3b1 + Math.floor(i / 24)));
		const other = T3ED.newProject({ witness: 'Other', section: 'x', language: 'Greek' });
		other.phases.transcribe.status = 'approved'; other.phases.transcribe.approved = { WORK: '<ab><lb n="1"/>' + words.join(' ') + ' αυτου</ab>' };
		const p = project();
		await T.prepare(p, 'reread', { projects: [other] });
		assert.ok(Object.keys(p.tools.forms).length >= 300);
		const got = [];
		T.checks(p, 'reread', { WORK: '<ab><lb n="1"/>αυτου ζζζωον</ab>' }, (level, code, msg) => got.push([code, msg]));
		const u = got.find(x => x[0] === 'unknown_forms');
		assert.ok(u && /ζζζωον/.test(u[1]) && !/αυτου/.test(u[1]));
	});
});
