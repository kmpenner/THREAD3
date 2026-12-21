import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKILL = T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));

const GRK_APP = '<div type="apparatus" xml:lang="grc"><app n="13:1"><lem>λύεται</lem><rdg>καταλυθήσεται</rdg></app></div>';

function proj(item, mats) {
	const p = T3ED.newProject(item);
	(mats || []).forEach(m => T3ED.addMaterial(p, m));
	return p;
}
const promptText = (p, stage) => T3ED.promptToText(T3ED.buildPrompt(p, stage, SKILL, {}));

describe('Phase 4: Vorlage assessment prompt', function() {
	it('injects the Vorlage instruction for a versional witness with source variant material', function() {
		const p = proj({ witness: 'Sinai ar. 155, Arabic version', section: 'Mark 13', language: 'Arabic', target_language: 'English' },
			[{ kind: 'text', label: 'Greek apparatus', text: GRK_APP }]);
		const txt = promptText(p, 'apparatus');
		assert.match(txt, /# Vorlage assessment \(this witness is a translation\)/);
		assert.match(txt, /plausible, unlikely, or ambiguous/);
		assert.match(txt, /translation technique/);
		assert.match(txt, /R1/, 'names the supplied material');
		assert.match(promptText(p, 'commentary'), /Vorlage assessment/, 'also for commentary');
	});

	it('triggers on a language mismatch even when the witness is not named a version', function() {
		const p = proj({ witness: 'Sinai ar. 155', section: 'Mark 13', language: 'Arabic', target_language: 'English' },
			[{ kind: 'text', label: 'Greek apparatus', text: GRK_APP }]);
		assert.match(promptText(p, 'apparatus'), /Vorlage assessment/);
	});

	it('stays out for a Greek witness, without variant material, and at other stages', function() {
		const greek = proj({ witness: 'Vaticanus', section: 'Mark 13', language: 'Greek', target_language: 'English' },
			[{ kind: 'text', label: 'Greek apparatus', text: GRK_APP }]);
		assert.doesNotMatch(promptText(greek, 'apparatus'), /Vorlage assessment/);
		const noApp = proj({ witness: 'Sinai ar. 155, Arabic version', section: 'Mark 13', language: 'Arabic', target_language: 'English' },
			[{ kind: 'text', label: 'notes', text: '<div xml:lang="grc"><p>no variants here</p></div>' }]);
		assert.doesNotMatch(promptText(noApp, 'apparatus'), /Vorlage assessment/);
		const versional = proj({ witness: 'Sinai ar. 155, Arabic version', section: 'Mark 13', language: 'Arabic', target_language: 'English' },
			[{ kind: 'text', label: 'Greek apparatus', text: GRK_APP }]);
		assert.doesNotMatch(promptText(versional, 'translate'), /Vorlage assessment/);
	});
});

describe('Phase 4: collateRubrics', function() {
	const A = '<div><pb n="175"/><ab n="Isa.1.16"><hi rend="rubric">فصل أول</hi>text</ab><ab n="Isa.1.17"><rubric>فصل ثانٍ</rubric></ab></div>';
	const B = '<div><pb n="175"/><ab n="Isa.1.16"><hi rend="rubric">فصل ١</hi></ab><ab n="Isa.1.18"><hi rend="rubric">خاتمة</hi></ab></div>';

	it('aligns rubrics by enclosing unit across witnesses, keeping witness-only rows', function() {
		const rep = T.collateRubrics([{ siglum: 'A', xml: A }, { siglum: 'B', xml: B }]);
		assert.deepEqual(rep.rows.map(r => r.loc), ['Isa.1.16', 'Isa.1.17', 'Isa.1.18']);
		assert.deepEqual(rep.rows[0].witnesses, { A: 'فصل أول', B: 'فصل ١' });
		assert.deepEqual(rep.rows[1].witnesses, { A: 'فصل ثانٍ' });
		assert.deepEqual(rep.rows[2].witnesses, { B: 'خاتمة' });
		assert.match(rep.html, /<table class="rubrics">/);
		assert.match(rep.html, /<th>A<\/th><th>B<\/th>/);
		assert.match(rep.csv, /^loc,A,B\r\nIsa\.1\.16,فصل أول,فصل ١\r\n/);
		assert.match(rep.csv, /Isa\.1\.17,فصل ثانٍ,\r\n/);
	});

	it('falls back to the page (<pb>) when no unit encloses the rubric, and ignores non-rubric <hi>', function() {
		const rep = T.collateRubrics([{ siglum: 'A', xml: '<div><pb n="176"/><hi rend="italic">not a rubric</hi><hi rend="rubric">عنوان</hi></div>' }]);
		assert.deepEqual(rep.rows, [{ loc: '176', witnesses: { A: 'عنوان' } }]);
	});

	it('handles bare-string documents, csv quoting, and empty input', function() {
		const rep = T.collateRubrics(['<div><ab n="1"><rubric>أول, وبعد</rubric></ab></div>']);
		assert.deepEqual(rep.rows, [{ loc: '1', witnesses: { W1: 'أول, وبعد' } }]);
		assert.match(rep.csv, /1,"أول, وبعد"\r\n/);
		const empty = T.collateRubrics([]);
		assert.deepEqual(empty.rows, []);
		assert.equal(empty.csv, 'loc\r\n');
	});
});
