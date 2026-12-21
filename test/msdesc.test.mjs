import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { scripts, ROOT } from './scripts.mjs';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8'));

const PREFIXED = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><sourceDesc>'
	+ '<tei:msDesc xmlns:tei="http://www.tei-c.org/ns/1.0" xml:id="B"><tei:msIdentifier><tei:settlement>Oxford</tei:settlement><tei:repository>Bodleian Library</tei:repository><tei:idno type="shelfmark">MS. Smith 12</tei:idno><tei:idno type="PID">https://example.org/pid/12</tei:idno></tei:msIdentifier>'
	+ '<tei:msContents><tei:textLang mainLang="grc"/><tei:msItem><tei:title>Psalter</tei:title></tei:msItem></tei:msContents>'
	+ '<tei:history><tei:origin><tei:origDate notBefore="0900" notAfter="0950">s. x</tei:origDate></tei:origin></tei:history></tei:msDesc>'
	+ '</sourceDesc></fileDesc></teiHeader></TEI>';

describe('Phase 10: catalogue <msDesc> ingestion', function() {
	it('readMsDesc parses the sample catalogue record', function() {
		const recs = T.readMsDesc(T3ED.approvedWork(sample, 'catalogue'));
		assert.equal(recs.length, 1);
		const r = recs[0];
		assert.equal(r.shelfmark, 'Vat. gr. 2125');
		assert.equal(r.repository, 'Biblioteca Apostolica Vaticana');
		assert.equal(r.settlement, 'Vatican City');
		assert.equal(r.msName, 'Codex Marchalianus');
		assert.equal(r.language, 'grc');
		assert.deepEqual([r.date.notBefore, r.date.notAfter], ['0601', '0800']);
		assert.match(r.xml, /^<msDesc xml:id="Q">/);
	});

	it('readMsDesc handles namespace-prefixed records, PIDs, dates and languages', function() {
		const recs = T.readMsDesc(PREFIXED);
		assert.equal(recs.length, 1);
		const r = recs[0];
		assert.equal(r.id, 'B');
		assert.equal(r.shelfmark, 'MS. Smith 12');
		assert.equal(r.repository, 'Bodleian Library');
		assert.deepEqual(r.identifiers, ['https://example.org/pid/12']);
		assert.equal(r.title, 'Psalter');
		assert.equal(r.language, 'grc');
		assert.deepEqual([r.date.text, r.date.notBefore, r.date.notAfter], ['s. x', '0900', '0950']);
	});

	it('readMsDesc counts nested <part> msDescs as one outer record, tolerates absence', function() {
		const nested = '<msDesc xml:id="A"><msIdentifier><idno>Outer 1</idno></msIdentifier><part><msDesc xml:id="A1"><msIdentifier><idno>inner shelf</idno></msIdentifier></msDesc></part></msDesc>';
		const recs = T.readMsDesc(nested);
		assert.equal(recs.length, 1);
		assert.equal(recs[0].shelfmark, 'Outer 1');
		assert.match(recs[0].xml, /inner shelf/, 'verbatim XML keeps the nested part');
		assert.deepEqual(T.readMsDesc('<p>no records here</p>'), []);
	});

	it('the CLI msdesc command adds the records as a labelled material', function() {
		const dir = fs.mkdtempSync(path.join(ROOT, 'scratch', 'msdesc-test-'));
		try {
			const cli = (...a) => execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { encoding: 'utf8' });
			cli('new', dir, '--witness', 'Test', '--section', 'Psalms');
			const file = path.join(dir, 'bodleian.xml');
			fs.writeFileSync(file, PREFIXED);
			const out = cli('msdesc', dir, '--file', file);
			assert.match(out, /Added R1: 1 msDesc record\(s\) — msDesc: MS\. Smith 12\./);
			const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
			assert.equal(p.materials.length, 1);
			assert.match(p.materials[0].label, /MS\. Smith 12/);
			assert.match(p.materials[0].text, /<tei:msDesc/);
			// a file with no records is an error, not an empty material
			const bad = path.join(dir, 'bad.xml');
			fs.writeFileSync(bad, '<p>nothing here</p>');
			assert.throws(() => cli('msdesc', dir, '--file', bad), /No <msDesc> records/);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
