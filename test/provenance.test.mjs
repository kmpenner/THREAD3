/*
	provenance in <revisionDesc>, and the "How this edition
	was made" page of the site export.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

function project() {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.transcribe.cycles = [
		{ n: 1, model: 'model-a', response: 'x', approved: '2026-11-02T10:00:00Z', change: { all: 0.12 } },
		{ n: 2, model: 'model-a', response: 'x' }];
	p.phases.translate.cycles = [{ n: 1, self: true, by: 'Ted', approved: '2026-11-03T10:00:00Z', change: { all: 0 } }];
	return p;
}

test('provenance lists approved cycles in time order, with who made them', () => {
	const pv = T3ED.provenance(project());
	assert.equal(pv.length, 2);
	assert.equal(pv[0].stage, 'transcribe'); assert.equal(pv[0].by, 'drafted by model-a'); assert.equal(pv[0].changed, 0.12);
	assert.equal(pv[1].by, 'written by Ted');
	const rd = T3ED.revisionDesc(project());
	assert.match(rd, /^<revisionDesc><change when="2026-11-02" n="transcribe" type="model-draft-edited">[^<]*drafted by model-a; the editor changed 12% before approving\.<\/change>/);
	assert.match(rd, /written by Ted/);
	assert.equal(T3ED.revisionDesc(T3ED.newProject({})), '');
	assert.equal(T3ED.report(project()).provenance.length, 2);
});

test('the site gets made.html from the revisionDesc, and links it', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc>'
		+ T3ED.revisionDesc(project()) + '</teiHeader><text><body><p>a</p></body></text></TEI>';
	const made = T3PUB.madePage(xml, {});
	assert.match(made, /How this edition was made/);
	assert.match(made, /<td>2026-11-03<\/td><td><span class="k k-editor">written by a person<\/span> [^<]*written by Ted/);
	assert.equal(T3PUB.madePage('<TEI/>', {}), null);
});

test('made.html says no language model was used when the editor wrote every phase', () => {
	const wrap = rd => '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader>' + rd + '</teiHeader></TEI>';
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.transcribe.cycles = [{ n: 1, self: true, by: 'Ted', approved: '2026-11-02T10:00:00Z' }];
	p.phases.collate.cycles = [{ n: 1, model: 'THREAD3 aligner (deterministic)', response: 'x', approved: '2026-11-03T10:00:00Z' }];
	assert.match(T3PUB.madePage(wrap(T3ED.revisionDesc(p)), {}), /without a language model/);
	assert.doesNotMatch(T3PUB.madePage(wrap(T3ED.revisionDesc(project())), {}), /without a language model/);
});

test('revisionDesc summarises each phase: models, cycles, sent-back rounds, curator edits', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.translate.status = 'approved';
	p.phases.translate.cycles = [
		{ n: 1, model: 'model-a', response: 'x', redrafted: true, feedback: 'redo the ending' },
		{ n: 2, model: 'model-a', blocks: { WORK: '<ab n="1:1">one two</ab>' }, curated: { WORK: '<ab n="1:1">one 2</ab>' }, response: 'x', approved: '2026-11-02T10:00:00Z', change: { all: 0.5 } }];
	p.phases.transcribe.cycles = [{ n: 1, model: 'model-b', response: 'x' }]; // drafted, never approved
	const rd = T3ED.revisionDesc(p);
	assert.match(rd, /<change when="2026-11-02" n="translate" type="model-draft-edited">/);
	const summaryAt = rd.indexOf('type="provenance-summary" n="translate"');
	assert.ok(summaryAt > rd.indexOf('the editor changed 50% before approving'), 'summary follows the per-cycle changes');
	assert.match(rd.slice(summaryAt), /^type="provenance-summary" n="translate" when="2026-11-02">Translate: 2 draft cycle\(s\); models: model-a; model families: model-a; 1 sent back for redraft; the editor changed \d+% of the final draft; status approved\.<\/change>/);
	assert.match(rd, /<change type="provenance-summary" n="transcribe">Transcribe: 1 draft cycle\(s\); models: model-b; model families: model-b; status (pending|draft)\.<\/change>/);
});
