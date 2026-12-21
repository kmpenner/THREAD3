import { describe, it } from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import fs from 'node:fs';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

describe('Phase 7: automatic reference detection', function() {
	it('findReferences reads the forms THREAD3 itself writes, with canonical cRefs', function() {
		const refs = T.findReferences('See Isa 1:18 and Gen 2.1–3, also Genesis 1-4, 1Sam 31:1-2, John 21:1-25, Isa 1:16b-24a.');
		assert.deepEqual(refs.map(r => r.cRef), ['Isa 1:18', 'Gen 2:1-3', 'Gen 1-4', '1Sam 31:1-2', 'John 21:1-25', 'Isa 1:16-24']);
		assert.ok(refs.every(r => r.resolved));
		assert.deepEqual([refs[2].book, refs[2].chapter, refs[2].verse, refs[2].endChapter, refs[2].endVerse], ['Gen', 1, 0, 4, 0]);
	});

	it('findReferences flags chapters a book does not have, and end-before-start ranges', function() {
		const refs = T.findReferences('Ps 151:1 and Isa 67:1 and Gen 3:2-1');
		assert.deepEqual(refs.map(r => [r.raw, r.resolved, r.problem]), [
			['Ps 151:1', false, 'chapter out of range (the book has 150)'],
			['Isa 67:1', false, 'chapter out of range (the book has 66)'],
			['Gen 3:2-1', false, 'end before start']
		]);
	});

	it('findReferences does not fire on ordinary words or bare numbers', function() {
		assert.deepEqual(T.findReferences('This is 1:18 in a job 1:1, marked in gen 2:1 style.'), []);
		assert.deepEqual(T.findReferences('No citations here at all.'), []);
	});

	it('linkReferences wraps plain citations, leaves existing refs and tag attributes alone', function() {
		const xml = '<div><p>See Isa 1:18 and <ref cRef="Gen 2:1-3">Gen 2:1-3</ref> plus <a title="Isa 1:18">plain Gen. 2:2</a>.</p></div>';
		const r = T.linkReferences(xml);
		assert.equal(r.linked, 2);
		assert.equal(r.xml, '<div><p>See <ref cRef="Isa 1:18">Isa 1:18</ref> and <ref cRef="Gen 2:1-3">Gen 2:1-3</ref> plus <a title="Isa 1:18">plain <ref cRef="Gen 2:2">Gen. 2:2</ref></a>.</p></div>');
		// idempotent: a second pass links nothing new
		assert.equal(T.linkReferences(r.xml).linked, 0);
	});

	it('commentary checks warn unlinked_reference and unresolvable_reference (semantic axis)', function() {
		const p = T3ED.newProject({ witness: 'x', section: 'Isa 1', language: 'Greek' });
		const work = '<div type="commentary"><note target="#w1"><quote>x</quote> Cf. Isa 1:18 and Isa 67:1 and <ref cRef="Ps 151:1">Ps 151:1</ref>.</note></div>';
		const got = T3ED.check(p, 'commentary', { WORK: work, STATUS: 'done' });
		const codes = got.map(k => k.code);
		assert.ok(codes.includes('unlinked_reference') && codes.includes('unresolvable_reference'), codes.join(','));
		assert.match(got.find(k => k.code === 'unlinked_reference').msg, /Isa 1:18; Isa 67:1/);
		assert.match(got.find(k => k.code === 'unresolvable_reference').msg, /Ps 151:1 \(chapter out of range/);
		assert.equal(T3ED.checkAxis('unlinked_reference'), 'semantic');
		assert.equal(T3ED.checkAxis('unresolvable_reference'), 'semantic');
		// fully linked and resolvable: neither warning
		const okWork = '<div type="commentary"><note target="#w1"><quote>x</quote> Cf. <ref cRef="Isa 1:18">Isa 1:18</ref>.</note></div>';
		const clean = T3ED.check(p, 'commentary', { WORK: okWork, STATUS: 'done' });
		assert.ok(!clean.some(k => k.code === 'unlinked_reference' || k.code === 'unresolvable_reference'), clean.map(k => k.code).join(','));
	});
});
