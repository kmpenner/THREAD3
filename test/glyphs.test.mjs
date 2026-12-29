// The scribe's signs as TEI glyphs: plain characters in the text, <g> and <charDecl> in the TEI that leaves THREAD3.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
globalThis.window = globalThis; globalThis.DOMParser = DOMParser;
for (const f of ['data/schema/tei-spec.js', ...scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])]) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS, T3PUB } = globalThis;

const ROWS = [
	{ char: 'ᵃ', name: 'two peaks', desc: 'two peaks above the letter: ra, a, er or re' },
	{ char: '◌᷑', name: 'ur', desc: 'a 2 above the letter' },
	{ char: "'", name: 'hook', desc: 'a hook after the letter' },
	{ char: 'ꝰ', name: 'us', desc: 'a raised 9 & its like' }];
const WORK = '<div type="edition" subtype="diplomatic" xml:lang="la"><pb n="1r"/><ab n="1"><lb n="1"/><abbr>fuᵃit</abbr> <abbr>trahat᷑</abbr> cū <abbr>orib<am>ꝰ</am></abbr><note>the sign ᵃ in <abbr>fuᵃit</abbr></note> <abbr>c<am>\'</am>tū</abbr> ᵃ</ab></div>';
function project() { const p = T3ED.newProject({ title: 'T', witness: 'W', section: 'S', language: 'la' }); T3ED.setGlyphs(p, ROWS); return p; }

test('signs are marked inside abbreviations only, and marks stored with a letter are found', () => {
	const x = T3ED.markGlyphs(WORK, project());
	assert.match(x, /<abbr>fu<g ref="#g-two-peaks">ᵃ<\/g>it<\/abbr> <abbr>trahat<g ref="#g-ur">᷑<\/g><\/abbr> cū/);
	assert.match(x, /<am><g ref="#g-us">ꝰ<\/g><\/am>/);
	assert.match(x, /<note>the sign ᵃ in <abbr>fuᵃit<\/abbr><\/note>/);
	assert.match(x, /tū<\/abbr> ᵃ<\/ab>/, 'letters keep their composed form, and a sign outside an abbreviation is left');
	assert.equal(T3ED.markGlyphs(x, project()), x, 'nothing is marked twice');
	assert.equal(T3ED.plainGlyphs(x, project().glyphs.list), WORK, 'and it can be undone');
	const p = T3ED.newProject({}); T3ED.setGlyphs(p, [{ char: '\u0304', name: 'bar' }]);
	assert.equal(T3ED.markGlyphs('<abbr>cū</abbr>', p), '<abbr>cu<g ref="#g-bar">\u0304</g></abbr>');
});

test('a phase as TEI describes its signs in the header and is valid TEI', async () => {
	const p = project(), doc = T3ED.phaseTEI(p, 'transcribe', WORK);
	assert.match(doc, /<encodingDesc><charDecl><glyph xml:id="g-two-peaks"><localProp name="Name" value="two peaks"\/><desc>two peaks above[^<]*<\/desc><mapping type="diplomatic">ᵃ<\/mapping><\/glyph>/);
	const { validateXML } = await import('xmllint-wasm'), rng = fs.readFileSync('data/schema/tei_all.rng', 'utf8');
	const v = await T3TOOLS.validateWith(validateXML, T3TOOLS.schemaFor(rng, p, 'transcribe'), doc, p);
	assert.equal(v.valid, true, JSON.stringify(v.errors));
	assert.doesNotMatch(T3ED.phaseTEI(p, 'transcribe', '<div><ab>cum</ab></div>'), /charDecl/, 'no sign used, none described');
	T3ED.setGlyphs(p, []);
	assert.equal('glyphs' in p, false);
	assert.doesNotMatch(T3ED.phaseTEI(p, 'transcribe', WORK), /<g\b|charDecl/);
});

test('the edition carries the signs, reads the same, and comes back in as it was', () => {
	const doc = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc><p>x</p></sourceDesc></fileDesc></teiHeader><text><body>' + WORK + '</body></text></TEI>';
	const p = project(); p.phases.assemble.status = 'approved'; p.phases.assemble.approved = { WORK: doc };
	const xml = T3ED.edition(p), plain = structuredClone(p); T3ED.setGlyphs(plain, []);
	assert.match(xml, /<charDecl>/); assert.match(xml, /<g ref="#g-us">/);
	const strip = x => x.replace(/<teiHeader[\s\S]*?<\/teiHeader>/, '').replace(/<[^>]+>/g, '');
	assert.equal(strip(xml), strip(T3ED.edition(plain)));
	const q = T3ED.newProject({ title: 'T' });
	T3ED.importTEI(q, xml, { file: 'edition.xml' });
	assert.deepEqual(q.glyphs.list, p.glyphs.list);
	assert.doesNotMatch(T3ED.approvedWork(q, 'transcribe') || T3ED.approvedWork(q, 'normalize'), /<g\b/);
});

test('a row that cannot stand for a sign is refused, and the table reads and writes as text', () => {
	const p = T3ED.newProject({}), bad = (l, re) => assert.throws(() => T3ED.setGlyphs(p, l), re);
	bad([{ char: 'a', name: 'x' }], /ordinary text/);
	bad([{ char: 'ꝰ', name: 'us' }, { char: 'ꝰ', name: 'nine' }], /two signs/);
	bad([{ char: 'ꝰ', name: 'us' }, { char: 'ꝝ', name: 'US' }], /have the name/);
	bad([{ char: 'ꝰ', name: '' }], /needs a name/);
	assert.equal('glyphs' in p, false);
	T3ED.setGlyphs(p, T3ED.readGlyphLines(T3ED.glyphLines(project().glyphs.list)));
	assert.deepEqual(p.glyphs.list, project().glyphs.list);
	const r = T3ED.glyphsFromSigns('- long s: write ſ, as in ſic.\n- a raised 9 (us): write ꝰ, as in corpꝰ.\n- a hook above the letter (ur): write ◌᷑.\n- a stroke: write ◌̄.');
	assert.deepEqual(r.map(g => [g.char, g.name, g.desc]), [['ꝰ', 'us', 'a raised 9 (us)'], ['\u1dd1', 'ur', 'a hook above the letter (ur)']]);
});

test('the checks say when the schema leaves the signs out, or a <g> points nowhere', () => {
	const p = project(), codes = (w) => T3ED.check(p, 'transcribe', { WORK: w, NOTES: '', STATUS: 'done' }).map(c => c.code);
	assert.ok(!codes(WORK).includes('glyph_schema') && !codes(WORK).includes('glyph_ref'));
	assert.ok(codes(WORK.replace('fuᵃit', 'fu<g ref="#g-lost">ᵃ</g>it')).includes('glyph_ref'));
	p.phases.odd.status = 'approved';
	p.phases.odd.approved = { WORK: '<schemaSpec ident="s" start="TEI"><moduleRef key="tei"/><moduleRef key="core"/><moduleRef key="header"/><moduleRef key="textstructure"/><moduleRef key="linking"/></schemaSpec>' };
	assert.ok(codes(WORK).includes('glyph_schema'));
	assert.doesNotMatch(T3ED.phaseTEI(p, 'transcribe', WORK), /<g\b|charDecl/);
	assert.ok(T3ED.checkAxis('glyph_ref') && T3ED.checkAxis('glyph_schema'));
});
