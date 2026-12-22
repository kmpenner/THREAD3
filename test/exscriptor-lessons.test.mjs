import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { evaluateGuard, scoreReplay } from '../cli/commands-exscriptor.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED } = globalThis;

function project() {
	const p = T3ED.newProject({ witness: 'Test', section: 'P.Berl', language: 'Greek' });
	p.lineBoxes = {
		'm1/p001.jpg': {
			width: 1000, height: 1000,
			columns: [{ box: [0, 0, 1000, 1000], lines: [[50, 10, 950, 40], [50, 50, 950, 80], [2, 90, 950, 120]] }],
			crops: [1, 2, 3].map(n => ({ col: 1, n, url: 'data:image/jpeg;base64,CROP' + n }))
		}
	};
	return p;
}

describe('Exscriptor lesson #4: glyph reference for worn numerals', () => {
	it('finds certain instances of candidate glyphs and skips unclear lines', () => {
		const p = project();
		const work = '<ab><pb n="1"/><lb n="1"/>ετους <unclear>ιγ</unclear><lb n="2"/>λογος γ και ϛ<lb n="3"/>αλλος</ab>';
		const refs = T3ED.glyphRefs(p, '1', ['γ', 'ϛ'], work);
		assert.strictEqual(refs['γ'].line, '2');
		assert.strictEqual(refs['γ'].url, 'data:image/jpeg;base64,CROP2');
		assert.strictEqual(refs['ϛ'].line, '2');
		const pr = T3ED.glyphMatchPrompt({
			disputedUrl: 'data:image/jpeg;base64,CROP1',
			disputedLine: '1',
			candidates: ['ιγ', 'ιϛ'],
			refs
		});
		assert.strictEqual(pr.blind, false);
		assert.strictEqual(pr.parts.filter(x => x.type === 'image_url').length, 3);
	});
});

describe('Exscriptor lesson #5: prove that DECISIONS landed', () => {
	it('flags DECISIONS readings missing from final WORK', () => {
		const p = project();
		const work = '<ab><pb n="1"/><lb n="1"/>και ελεγεν<lb n="2"/>τοις μαθηταις</ab>';
		const dec = 'line 2: read τοις οχλοις\nline 1: keep και ελεγεν';
		const misses = T3ED.unlandedDecisions(work, dec);
		assert.strictEqual(misses.length, 1);
		assert.strictEqual(misses[0].line, '2');
		const checks = T3ED.check(p, 'reread', { STATUS: 'done', WORK: work, DECISIONS: dec });
		assert.ok(checks.some(c => c.code === 'decision_unlanded'));
		assert.strictEqual(T3ED.checkAxis('decision_unlanded'), 'fidelity');
	});
});

describe('Exscriptor lesson #6: replay targets and sentinels', () => {
	it('passes when sentinels stay clean and fails when a sentinel regresses', () => {
		const gold = '<ab><pb n="1"/>alpha beta gamma<pb n="2"/>delta epsilon zeta</ab>';
		const goodHyp = '<ab><pb n="1"/>alpha beta gamma<pb n="2"/>delta epsilon zeta</ab>';
		const badSentinel = '<ab><pb n="1"/>alpha beta gamma<pb n="2"/>XXXXX YYYYY ZZZZZ</ab>';
		const r1 = scoreReplay(gold, goodHyp, { targets: ['1'], sentinels: ['2'] });
		assert.strictEqual(r1.gate, 'pass');
		const r2 = scoreReplay(gold, badSentinel, { targets: ['1'], sentinels: ['2'] });
		assert.strictEqual(r2.gate, 'fail');
		assert.deepStrictEqual(r2.sentinelFailed, ['2']);
	});
});

describe('Exscriptor lesson #7: deterministic Normalize substitutions in code', () => {
	it('expands ligatures, folds long s, fixes punctuation spacing, and preserves orig/note', () => {
		const src = '<ab>ﬁnis eﬅ : <orig>ſcriptum :</orig> <note>Note : ﬁne</note> ſic ;</ab>';
		const res = T3ED.normalizeClean(src);
		assert.strictEqual(res.xml, '<ab>finis est: <orig>ſcriptum :</orig> <note>Note : ﬁne</note> sic;</ab>');
		assert.ok(res.changes.some(c => c.rule === 'ligature'));
		assert.ok(res.changes.some(c => c.rule === 'long_s'));
		assert.ok(res.changes.some(c => c.rule === 'punct_space'));
	});
});

describe('Exscriptor lesson #8: agent guard policy', () => {
	it('blocks derived edits, secret reads, and uncapped paid calls', () => {
		assert.strictEqual(evaluateGuard({ tool: 'Edit', path: 'phases/transcribe.xml' }).allow, false);
		assert.strictEqual(evaluateGuard({ tool: 'Write', path: 'project.json' }).allow, false);
		assert.strictEqual(evaluateGuard({ tool: 'Read', path: '.env' }).allow, false);
		assert.strictEqual(evaluateGuard({ tool: 'Bash', cmd: 'cat .env' }).allow, false);
		assert.strictEqual(evaluateGuard({ tool: 'Bash', cmd: 'curl https://openrouter.ai/api/v1/chat' }).allow, false);
		assert.strictEqual(evaluateGuard({ tool: 'Bash', cmd: 'curl https://openrouter.ai/api/v1/chat' }, { cap: 5, spent: 1 }).allow, true);
		assert.strictEqual(evaluateGuard({ tool: 'Bash', cmd: 'curl https://openrouter.ai/api/v1/chat' }, { cap: 1, spent: 1.5 }).allow, false);
		assert.strictEqual(evaluateGuard({ tool: 'Read', path: 'README.md' }).allow, true);
	});
});

describe('Exscriptor lesson #9: page-join duplicates and cropped-edge fragments', () => {
	it('flags duplicated word across <pb/> but ignores <fw>', () => {
		const dup = '<ab><pb n="1r"/>in principio erat verbum<pb n="1v"/>verbum erat apud</ab>';
		const fw = '<ab><pb n="1r"/>in principio erat <fw type="catch">verbum</fw><pb n="1v"/>verbum erat apud</ab>';
		assert.strictEqual(T3ED.pageJoinDuplicates(dup).length, 1);
		assert.strictEqual(T3ED.pageJoinDuplicates(fw).length, 0);
	});
	it('flags <supplied> on lines touching the image edge', () => {
		const p = project();
		const work = '<ab><pb n="1"/><lb n="1"/>safe <supplied>word</supplied><lb n="3"/>edge <supplied>cut</supplied></ab>';
		const hits = T3ED.croppedEdgeFragments(p, work);
		assert.strictEqual(hits.length, 1);
		assert.strictEqual(hits[0].line, '3');
	});
});

describe('Hebrew mark order after NFC', () => {
	it('keeps shin dot and dagesh against the letter', () => {
		// shin + patah + dagesh + shin dot (NFC order) -> shin + shin dot + dagesh + patah
		const nfcOrder = '\u05E9\u05B7\u05BC\u05C1';
		assert.strictEqual(nfcOrder.normalize('NFC'), nfcOrder);
		assert.strictEqual(T3ED.hebrewMarkOrder(nfcOrder), '\u05E9\u05C1\u05BC\u05B7');
		const res = T3ED.normalizeClean('<ab>\u05E9\u05C1\u05BC\u05B7\u05DE</ab>');
		assert.strictEqual(res.xml, '<ab>\u05E9\u05C1\u05BC\u05B7\u05DE</ab>');
		assert.ok(!res.changes.some(c => c.rule === 'nfc'));
	});
	it('leaves Greek NFC untouched', () => {
		assert.strictEqual(T3ED.normalizeClean('<ab>\u03B1\u0301</ab>').xml, '<ab>\u03AC</ab>');
	});
});
