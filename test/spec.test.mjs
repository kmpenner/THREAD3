/*
	The TEI spec index (data/schema/tei-spec.js, compiled from p5subset.xml by
	scripts/build-tei-spec.mjs) and the engine's questions to it (spec.js):
	it covers tei_all, agrees with the hand-written tables in tei.js, is
	narrowed by an ODD, and its check passes the sample edition.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.DOMParser = class {
	parseFromString(src, type) { return new XDOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(src, type); }
};
const require = createRequire(import.meta.url);
const T3ED = require(path.join(ROOT, 'js/thread3-edition.js'));
const SPEC = require(path.join(ROOT, 'data/schema/tei-spec.js'));

test('the index is TEI P5 4.12.0, the release tei_all.rng was built from, and covers every element it defines', () => {
	const rng = fs.readFileSync(path.join(ROOT, 'data/schema/tei_all.rng'), 'utf8');
	assert.match(rng, new RegExp('Version\\s+' + SPEC.version.replace(/\./g, '\\.') + '\\b'));
	const names = new Set([...rng.matchAll(/<element name="([A-Za-z][\w]*)"/g)].map(m => m[1]));
	const missing = [...names].filter(n => !SPEC.el[n]);
	assert.deepEqual(missing, []);
});

test('the hand-written module table agrees with the spec', () => {
	const wrong = Object.keys(T3ED_PARTS.MODULE_OF).filter(e => SPEC.el[e] && SPEC.el[e].m !== T3ED_PARTS.MODULE_OF[e])
		.map(e => e + ': ' + T3ED_PARTS.MODULE_OF[e] + ' vs ' + SPEC.el[e].m);
	assert.deepEqual(wrong, []);
	const unknown = Object.keys(T3ED_PARTS.MODULE_OF).filter(e => !SPEC.el[e]);
	assert.deepEqual(unknown, []);
});

// house rules: TEI allows these, THREAD3 asks for the plainer encoding
const HOUSE = ['ab in ab', 'lg in ab', 'lg in p', 'app in lem'];
test('every placement NOT_INSIDE forbids, the spec forbids too, apart from the listed house rules', () => {
	const allowedAfterAll = [];
	Object.entries(T3ED_PARTS.NOT_INSIDE).forEach(([parent, r]) => r.children.forEach(c => {
		if (T3ED.specElement(parent).children.includes(c)) allowedAfterAll.push(c + ' in ' + parent);
	}));
	assert.deepEqual(allowedAfterAll, HOUSE);
	Object.keys(T3ED.CONTENT_RULES).forEach(e => assert.ok(T3ED.specElement(e), e + ' is a TEI element'));
});

test('an element’s children, required children, attributes and value lists come from the spec', () => {
	assert.ok(T3ED.childrenAllowed('msIdentifier').includes('repository'));
	assert.ok(!T3ED.childrenAllowed('msIdentifier').includes('p'));
	assert.deepEqual(T3ED.specElement('msDesc').required, ['msIdentifier']);
	assert.equal(T3ED.specElement('lb').text, false);
	const gap = T3ED.specAttributes('gap');
	assert.ok(gap.reason.values.includes('illegible'));
	assert.equal(gap.reason.closed, false);
	assert.ok(T3ED.specElement('p').gloss);
});

const ODD = `<schemaSpec ident="t" start="TEI"><moduleRef key="tei"/><moduleRef key="core" except="said"/><moduleRef key="header"/><moduleRef key="textstructure"/>
<elementSpec ident="gap" mode="change"><attList><attDef ident="reason" mode="change"><valList type="closed" mode="replace"><valItem ident="lost"/><valItem ident="illegible"/></valList></attDef></attList></elementSpec></schemaSpec>`;
function project() {
	const p = T3ED.newProject({ title: 'x' });
	p.phases.odd = p.phases.odd || { cycles: [] };
	p.phases.odd.approved = { WORK: ODD };
	p.phases.odd.status = 'approved';
	return p;
}

test('the approved ODD narrows the spec: modules, removed elements and closed lists', () => {
	const p = project();
	assert.ok(T3ED.specAllowed('p', p));
	assert.ok(!T3ED.specAllowed('said', p), 'removed with except');
	assert.ok(!T3ED.specAllowed('app', p), 'textcrit is not included');
	assert.ok(T3ED.specAllowed('app'), 'without a project, all of TEI');
	assert.ok(!T3ED.childrenAllowed('p', p).includes('app'));
	assert.deepEqual(T3ED.specAttributes('gap', p).reason.values, ['lost', 'illegible']);
	assert.equal(T3ED.specAttributes('gap', p).reason.closed, true);
});

test('specCheck reports children TEI forbids and values outside a closed list, and nothing else', () => {
	const p = project();
	const out = T3ED.specCheck('<msIdentifier><p>x</p></msIdentifier><ab>a<gap reason="damage" unit="character"/></ab>', p);
	assert.deepEqual(out.map(x => x.kind).sort(), ['child', 'value']);
	assert.deepEqual(T3ED.specCheck('<ab>a<gap reason="lost" unit="character" quantity="2"/><lb n="2"/>b</ab><foo:x xmlns:foo="u"><p/></foo:x>', p), []);
});

test('the prompt’s schema excerpt carries each element’s gloss, children and value lists, narrowed by the ODD', () => {
	const p = project();
	const t = T3ED.specText(['gap', 'msIdentifier'], p);
	assert.match(t, /TEI P5 4\.12\.0/);
	assert.match(t, /- gap \(gap\): .*@reason one of lost\|illegible/);
	assert.match(t, /msIdentifier \(manuscript identifier\): elements only/);
	assert.doesNotMatch(t, /generatedBy/);
});

test('the sample edition’s approved work passes the spec check', () => {
	const s = require(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'));
	const bad = [];
	Object.entries(s.phases).forEach(([st, ph]) => {
		const w = ph.approved && ph.approved.WORK;
		if (w && /^\s*</.test(w)) T3ED.specCheck(w, s).forEach(x => bad.push(st + ': ' + x.msg));
	});
	assert.deepEqual(bad, []);
});

/*
	The edition's own schema: tei_all.rng narrowed to the approved ODD, so
	xmllint rejects what the ODD leaves out (tei_all accepts <said>), and
	the error names the element and its line.
*/
test('the edition schema rejects an element the ODD leaves out; tei_all does not', async () => {
	const p = project(), tei = fs.readFileSync(path.join(ROOT, 'data/schema/tei_all.rng'), 'utf8');
	const rng = T3ED.oddSchema(tei, p);
	assert.match(rng, /<define name="said"><notAllowed\/><\/define>/);
	assert.match(rng, /<define name="app"><notAllowed\/><\/define>/);
	assert.doesNotMatch(rng, /<define name="p"><notAllowed\/>/);
	assert.equal(T3ED.oddSchema(tei, T3ED.newProject({ title: 'no odd' })), null);
	const { validateXML } = await import('xmllint-wasm');
	const T3TOOLS = require(path.join(ROOT, 'js/thread3-tools.js'));
	const doc = l => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>t</title></titleStmt><publicationStmt><p>p</p></publicationStmt><sourceDesc><p>s</p></sourceDesc></fileDesc></teiHeader>\n<text><body>\n<p>${l}</p>\n</body></text></TEI>`;
	const schema = T3TOOLS.schemaFor(tei, p, 'assemble');
	assert.ok(schema.edition && schema.key);
	assert.equal(T3TOOLS.schemaFor(tei, p, 'odd').edition, undefined, 'phases up to Odd use tei_all');
	assert.equal((await T3TOOLS.validateWith(validateXML, schema, doc('fine'), p)).valid, true);
	const bad = await T3TOOLS.validateWith(validateXML, schema, doc('he <said>so</said>'), p);
	assert.equal(bad.valid, false);
	assert.equal(bad.schema, 'edition');
	assert.deepEqual(bad.errors[0], { line: 3, message: '<said> is not in this edition\'s ODD' });
	assert.equal((await T3TOOLS.validateTEI(validateXML, tei, doc('he <said>so</said>'))).valid, true);
});
