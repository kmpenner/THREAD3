/*
	A lesson from the TEI's own ODD tooling and the EpiDoc schema: an ODD is a contract only if its rules run. THREAD3 reads the
	customization's usage="req" attributes and its <constraintSpec
	scheme="schematron"> rules, and checks every later phase against them
	with a small XPath evaluator. A test it cannot read is reported and not
	enforced, so an unread rule never turns into a false alarm.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = DOMParser;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const SCH = 'xmlns:sch="http://purl.oclc.org/dsdl/schematron"';

test('the XPath subset: paths, axes, predicates, functions', () => {
	const t = T3ED.xmlTree('<r><a x="b"/><a y="1"/><a/><!-- c --><d><e n="132r.1">one <hi>two</hi></e><e n="7"/></d><![CDATA[<raw>]]></r>');
	const x = (e, n = t) => T3ED.xpath(e, n, {}, t);
	assert.equal(x("count(//a[@x = 'b' or @y]) + 1"), 3);
	assert.equal(x('count(//e)'), 2);
	assert.equal(x("string(//e[1]/@n)"), '132r.1');
	assert.equal(x("normalize-space(string(//e[1]))"), 'one two');
	assert.equal(x("matches(//e[1]/@n, '^132[rv]\\.[0-9]+$')"), true);
	assert.equal(x("matches(//e[2]/@n, '^132[rv]\\.[0-9]+$')"), false);
	assert.equal(x("//e[2]/@n = ('5','6','7')"), true);
	assert.equal(x('count(//hi/ancestor::d)'), 1);
	assert.equal(x('count(//e[1]/following-sibling::e)'), 1);
	assert.equal(x("count(//a | //e)"), 5);
	assert.equal(x("not(//zz)"), true);
	assert.equal(x("string-length('αβγ')"), 3);
	assert.equal(x("number(//e[2]/@n) ge 1"), true);
	assert.equal(x('count(tokenize("a b  c", "\\s+"))'), 3);
	// comments are skipped, CDATA is text
	assert.match(x('string(/r)'), /<raw>/);
});

test('the tree keeps going past a stray end tag', () => {
	const t = T3ED.xmlTree('<div><ab>x</hi></ab><ab>y</ab></div>');
	assert.equal(T3ED.xpath('count(/div/ab)', t), 2);
});

test('constraints are read from sch:rule, or from the elementSpec and attDef around them', () => {
	const odd = `<schemaSpec ident="t"><moduleRef key="tei"/>
		<elementSpec ident="ab" mode="change">
			<constraintSpec ident="ab-in-edition" scheme="schematron"><desc>where ab goes</desc><constraint>
				<sch:rule ${SCH} context="tei:ab"><sch:assert test="ancestor::tei:div[@type='edition']">ab only in the edition</sch:assert></sch:rule>
			</constraint></constraintSpec>
			<attList><attDef ident="n" usage="req">
				<constraintSpec ident="ab-n-digits" scheme="schematron"><constraint><sch:assert ${SCH} test="matches(., '^[0-9]+$')">ab/@n is digits</sch:assert></constraint></constraintSpec>
			</attDef></attList>
		</elementSpec>
		<elementSpec ident="l" mode="change"><constraintSpec ident="gone" scheme="schematron" mode="delete"/></elementSpec>
		<constraintSpec ident="rng" scheme="rng"><constraint/></constraintSpec>
	</schemaSpec>`;
	const cs = T3ED.oddConstraints(odd);
	assert.deepEqual(cs.map(c => c.id), ['ab-in-edition', 'ab-n-digits']);
	assert.equal(cs[1].rules[0].context, 'tei:ab/@n');
	const r = T3ED.runSchematron(cs, '<div type="edition"><ab n="1">a</ab><ab n="x">b</ab></div><div type="translation"><ab n="2">c</ab></div>', { fragment: true });
	assert.deepEqual(r.failures.map(f => [f.id, f.count]), [['ab-in-edition', 1], ['ab-n-digits', 1]]);
	assert.deepEqual(r.failures[0].find, ['<ab n="2">']);
	assert.equal(r.unchecked.length, 0);
});

test('a test THREAD3 cannot read is listed, never failed', () => {
	const odd = `<schemaSpec ident="t"><constraintSpec ident="odd-fn" scheme="schematron"><constraint>
		<sch:rule ${SCH} context="tei:ab"><sch:assert test="format-number(1, '0') = '1'">x</sch:assert><sch:assert test="@n">ab needs @n</sch:assert></sch:rule>
	</constraint></constraintSpec></schemaSpec>`;
	const r = T3ED.runSchematron(T3ED.oddConstraints(odd), '<ab/>', { fragment: true });
	assert.equal(r.unchecked.length, 1);
	assert.match(r.unchecked[0].test, /format-number/);
	assert.deepEqual(r.failures.map(f => f.message), ['ab needs @n']);
});

test('rules about the whole document wait for Assemble', () => {
	const odd = `<schemaSpec ident="t"><constraintSpec ident="one-edition" scheme="schematron"><constraint>
		<sch:rule ${SCH} context="tei:text"><sch:assert test="count(//tei:div[@type='edition']) = 1">one edition div</sch:assert></sch:rule>
	</constraint></constraintSpec></schemaSpec>`;
	const cs = T3ED.oddConstraints(odd), xml = '<text><div type="edition"/><div type="edition"/></text>';
	const frag = T3ED.runSchematron(cs, xml, { fragment: true });
	assert.equal(frag.failures.length, 0);
	assert.match(frag.unchecked[0].why, /Assemble/);
	assert.equal(T3ED.runSchematron(cs, xml, {}).failures[0].message, 'one edition div');
});

test('a model-written ODD (Beowulf, DeepSeek): every planted violation is caught', () => {
	const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/beowulf/project.json'), 'utf8'));
	const cs = T3ED.oddConstraints(T3ED.approvedWork(P, 'odd'));
	assert.equal(cs.length, 6);
	const xml = '<div type="transcription"><ab n="132r.1">x</ab><ab n="12">y</ab></div>'
		+ '<div type="edition"><l n="0">z</l><ab n="132v.3">q</ab><supplied source="x">a</supplied></div>';
	const r = T3ED.runSchematron(cs, xml, { fragment: true });
	const ids = r.failures.map(f => f.id);
	for (const id of ['ab-n-pattern', 'l-n-positive', 'transcription-only-ab', 'supplied-source-only-visible']) assert.ok(ids.includes(id), id);
	assert.deepEqual(r.failures.find(f => f.id === 'ab-n-pattern').find, ['<ab n="12">']);
	assert.equal(r.unchecked.length, 0);
	// the run's own transcription obeys the rule for the div it was meant to be in
	const first = T3ED.approvedWork(P, 'transcribe').split('</div>')[0] + '</div>';
	assert.deepEqual(T3ED.runSchematron(cs, first, { fragment: true }).failures, []);
});

test('required attributes and constraints become curator checks on later phases', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const odd = `<schemaSpec ident="t3" start="TEI"><moduleRef key="tei"/><moduleRef key="linking" include="ab"/><moduleRef key="textstructure" include="TEI text body div"/><moduleRef key="core" include="lb"/>
		<elementSpec ident="ab" mode="change"><attList><attDef ident="n" mode="change" usage="req"/></attList>
		<constraintSpec ident="ab-n-folio" scheme="schematron"><constraint><sch:rule ${SCH} context="tei:ab[@n]"><sch:assert test="matches(@n, '^[0-9]+[rv]\\.[0-9]+$')">ab/@n is folio.line, as 12r.3; this one is <sch:value-of select="@n"/>.</sch:assert></sch:rule></constraint></constraintSpec>
		</elementSpec></schemaSpec>`;
	const r = T3ED.oddRules(odd);
	assert.deepEqual(r.required, { ab: ['n'] });
	const oddChecks = T3ED.check(p, 'odd', { WORK: odd, STATUS: 'done' });
	assert.ok(oddChecks.some(c => c.code === 'odd' && c.level === 'ok' && /required attributes ab\/@n/.test(c.msg)));
	assert.ok(oddChecks.some(c => c.code === 'odd_constraints' && /ab-n-folio/.test(c.msg)));
	p.phases.odd = { status: 'approved', cycles: [], approved: { WORK: odd } };
	const ch = T3ED.check(p, 'transcribe', { WORK: '<div type="edition"><ab n="12r.1"><lb/>a</ab><ab><lb/>b</ab><ab n="3"><lb/>c</ab></div>', STATUS: 'done' });
	const req = ch.find(c => c.code === 'odd_required');
	assert.match(req.msg, /<ab> without @n/);
	assert.deepEqual(req.at.map(a => a.find), ['<ab>']);
	const con = ch.find(c => c.code === 'odd_constraint');
	assert.equal(con.level, 'warn');
	assert.match(con.msg, /ab-n-folio.*this one is 3\./);
	assert.deepEqual(con.at.map(a => a.find), ['<ab n="3">']);
	assert.equal(T3ED.checkAxis('odd_constraint'), 'schema');
	assert.ok(!ch.some(c => c.code === 'odd' && c.level === 'ok'));
	const good = T3ED.check(p, 'transcribe', { WORK: '<div type="edition"><ab n="12r.1"><lb/>a</ab></div>', STATUS: 'done' });
	assert.ok(good.some(c => c.code === 'odd' && c.level === 'ok'));
});

test('the Schema phase offers EpiDoc’s supplied and gap rules, which then run', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const odd = '<schemaSpec ident="t3" start="TEI"><moduleRef key="tei"/><moduleRef key="transcr" include="supplied"/><moduleRef key="core" include="gap p"/><moduleRef key="textstructure" include="TEI text body div"/></schemaSpec>';
	const offer = T3ED.check(p, 'odd', { WORK: odd, STATUS: 'done' }).find(c => c.code === 'odd_epidoc');
	assert.equal(offer.level, 'info');
	assert.match(offer.msg, /<supplied> and <gap>/);
	const fixed = odd.replace(new RegExp(offer.fix.re, 'g'), offer.fix.to);
	assert.deepEqual(T3ED.oddConstraints(fixed).map(c => c.id), ['epidoc-supplied-reason', 'epidoc-gap-extent']);
	assert.ok(!T3ED.check(p, 'odd', { WORK: fixed, STATUS: 'done' }).some(c => c.code === 'odd_epidoc'));
	p.phases.odd = { status: 'approved', cycles: [], approved: { WORK: fixed } };
	const msgs = T3ED.check(p, 'transcribe', { WORK: '<div type="edition"><p><supplied>a</supplied><gap reason="lost"/><gap reason="lost" unit="character" quantity="3"/></p></div>', STATUS: 'done' })
		.filter(c => c.code === 'odd_constraint').map(c => c.msg);
	assert.equal(msgs.length, 2);
	assert.match(msgs[0], /<supplied> needs @reason/);
	assert.match(msgs[1], /<gap> needs @unit/);
});
