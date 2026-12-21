/*
	The approved edition as a project for e-editiones' Open Processing Model
	(opm): `thread3 opm DIR` writes opm.toml, data/edition.xml, THREAD3's
	display rules (odd/thread3.odd), the registers and the IIIF page images.
	Tried by hand with opm 0.11.0 (coverage clean, site with facsimile and
	register); these tests keep the files' shape.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DOMParser } from '@xmldom/xmldom';
import { ROOT } from './scripts.mjs';

fs.mkdirSync(path.join(ROOT, 'scratch'), { recursive: true });
const dir = fs.mkdtempSync(path.join(ROOT, 'scratch', 'opm-test-'));
const out = path.join(dir, 'opm');
const read = f => fs.readFileSync(path.join(out, f), 'utf8');
const wellFormed = (x, f) => {
	const errors = [];
	new DOMParser({ onError: (lvl, msg) => { if (lvl !== 'warning') errors.push(msg); } }).parseFromString(x, 'text/xml');
	assert.deepEqual(errors, [], f);
};
test.before(() => {
	fs.copyFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), path.join(dir, 'project.json'));
	assert.match(execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), 'opm', dir, out], { encoding: 'utf8' }), /opm project:/);
});
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('the config renders with THREAD3\'s ODD through a page template', () => {
	const toml = read('opm.toml');
	assert.match(toml, /^\[context\]\nsite_name = "[^"\n]+"$/m);
	assert.match(toml, /^odd = "odd\/thread3\.odd"$/m);
	assert.match(toml, /^\[chunking\][^[]*^xpath = "\/\/text"[^[]*^template = "templates\/edition\.html\.tpl"/m);
	assert.match(read('templates/edition.html.tpl'), /"extends": "opm\/layout\.html\.tpl"/);
	assert.match(read('README.md'), /opm transform data\/edition\.xml -t epub/);
});

test('the ODD gives display rules for the markup teipublisher.odd leaves out', () => {
	const odd = read('odd/thread3.odd');
	wellFormed(odd, 'thread3.odd');
	assert.match(odd, /<schemaSpec [^>]*source="teipublisher\.odd"/);
	for (const el of ['choice', 'abbr', 'am', 'expan', 'ex', 'reg', 'orig', 'pc', 'milestone', 'g', 'listBibl', 'bibl', 'listPerson', 'listPlace', 'name'])
		assert.match(odd, new RegExp(`<elementSpec ident="${el}" mode="change">`), el);
});

test('people and places go to registers, and names point at them by @key', () => {
	const toml = read('opm.toml'), xml = read('data/edition.xml');
	assert.match(toml, /^profiles = \["registers", "iiif"\]$/m);
	assert.match(toml, /^documents = \["data\/registers\/persons\.xml", "data\/registers\/places\.xml"\]$/m);
	const persons = read('data/registers/persons.xml'), places = read('data/registers/places.xml');
	wellFormed(persons, 'persons.xml'); wellFormed(places, 'places.xml');
	assert.match(persons, /<listPerson xml:id="pb-persons"/);
	assert.match(places, /<listPlace xml:id="pb-places"/);
	assert.match(persons, /<person xml:id="God"><persName type="main" subtype="divine">κύριος/);
	assert.match(xml, /<persName type="divine" ref="#God" key="God">/);
	assert.match(xml, /<placeName ref="#Zion" key="Zion">/);
});

test('page breaks carry the page image\'s IIIF address for the viewer', () => {
	const xml = read('data/edition.xml'), toml = read('opm.toml');
	assert.match(xml, /<pb n="175" facs="https:\/\/digi\.vatlib\.it\/iiifimage\/MSS_Vat\.gr\.2125\/Vat\.gr\.2125_0357_pa_0175\.jp2"\/>/);
	assert.match(toml, /^\[context\.features\.iiif\]\n(#.*\n)?viewer = "pb-facsimile"\nbase_uri = ""/m);
	assert.match(toml, /^parameters = \{ iiif-viewer = "pb-facsimile" \}$/m);
	wellFormed(xml, 'edition.xml');
});

test('display-rules.md lists each element used, with THREAD3\'s display and the opm rule', () => {
	const md = read('display-rules.md');
	assert.match(md, /^\| Element \| Times \| First at line \| THREAD3 reading edition \| opm \(odd\/thread3\.odd\) \|$/m);
	assert.match(md, /^\| `<lb>` \| \d+ \| \d+ \| line number/m);
	assert.match(md, /^\| `<choice>` \| \d+ \| \d+ \| one reading, by layer \| [\w, -]*alternate/m);
	assert.doesNotMatch(md, /`<titleStmt>`/, 'the header is left out');
	assert.equal(execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), 'rules', dir], { encoding: 'utf8' }), md);
});
