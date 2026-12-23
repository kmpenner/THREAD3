/*
	Tests for js/thread3-edition.js, the guided edition workflow: parsing the
	skill and model responses, the checks shown to the curator, and the
	guide - draft - curate - approve cycle carrying a project through phases.
*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// a DOMParser that throws on any error, as a browser reports <parsererror>
globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } })
			.parseFromString(src, type);
	}
};

import { scripts } from './scripts.mjs';
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const skill = T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));

function respond(blocks) {
	return Object.entries(blocks).map(([k, v]) => `=== ${k} ===\n${v}`).join('\n\n');
}

test('the skill yields common rules, every stage and the independent reading', () => {
	assert.match(skill.common, /Evidence over memory/);
	for (const s of T3ED.STAGES) assert.ok(skill.stages[s].length > 200, s);
	assert.match(skill.independent, /independent|own diplomatic/i);
});

test('parseBlocks: fences stripped, an empty closing header does not erase its block', () => {
	const b = T3ED.parseBlocks('=== WORK ===\n```xml\n<ab/>\n```\n=== STATUS ===\ndone\n=== STATUS ===\n');
	assert.equal(b.WORK, '<ab/>');
	assert.equal(b.STATUS, 'done');
});

test('parseJSON tolerates prose around the JSON', () => {
	assert.deepEqual(T3ED.parseJSON('Here: [{"need":"x"}] ok', 'array'), [{ need: 'x' }]);
	assert.throws(() => T3ED.parseJSON('{"a":1}', 'array'));
});

test('checkXML: fragments and whole documents', () => {
	assert.equal(T3ED.checkXML('<div><ab>a</ab></div>'), null);
	assert.ok(T3ED.checkXML('<div><ab>a</div>'));
	assert.ok(T3ED.checkXML('<div/>', true));
	assert.equal(T3ED.checkXML('<TEI xmlns="http://www.tei-c.org/ns/1.0"/>', true), null);
});

test('words_not_in_witness flags a recited continuation, not expansions', () => {
	const dipl = '<div><ab><lb n="1"/>take a pound of flour and Salt</ab></div>';
	const ok = '<div><ab>Take a pound of flour and <expan>salt</expan></ab></div>';
	const bad = '<div><ab>Take a pound of flour and salt together add eggs without beating them into milk pan</ab></div>';
	assert.deepEqual(T3ED.wordsNotInWitness(ok, dipl), []);
	const runs = T3ED.wordsNotInWitness(bad, dipl);
	assert.equal(runs.length, 1);
	assert.match(runs[0], /eggs without beating/);
});

test('similarity matches difflib ratio', () => {
	assert.equal(T3ED.similarity('abcd', 'abcd'), 1);
	assert.equal(T3ED.similarity('abcd', 'bcde'), 0.75);
});

test('a project runs through the cycle: guide, draft, curate, iterate, approve', () => {
	const p = T3ED.newProject({ witness: 'Vat. gr. 2125', section: 'p. 175' });
	assert.equal(p.current, 'orient');

	// orient, first cycle: high confidence with nothing supplied is flagged
	let c = T3ED.startCycle(p, 'orient', 'This is Codex Marchalianus.');
	const prompt = T3ED.buildPrompt(p, 'orient', skill, { guidance: c.guidance });
	assert.match(prompt.system, /human editor/);
	assert.ok(prompt.parts.some(x => /Guidance from the editor[\s\S]*Marchalianus/.test(x.text)));
	T3ED.receiveDraft(p, 'orient', c, respond({
		IDENTIFICATION: '{"witness":{"value":"Q","confidence":"high","verify":false},"unknowns":[]}',
		STANDARDS: '# Standards\nKeep itacisms.',
		REQUESTS: '[{"need":"BAV image of p. 175","kind":"image"}]',
		NOTES: 'Check the page.',
		STATUS: 'done'
	}));
	assert.ok(c.checks.some(x => x.code === 'unearned_confidence'));
	assert.equal(p.requests.length, 1);

	// the editor sends it back; the redraft prompt carries draft and comments
	c.feedback = 'Lower the confidence.';
	const c2 = T3ED.startCycle(p, 'orient', '');
	const pr2 = T3ED.buildPrompt(p, 'orient', skill, { previous: c });
	assert.ok(pr2.parts.some(x => /Lower the confidence/.test(x.text)));
	T3ED.receiveDraft(p, 'orient', c2, respond({
		IDENTIFICATION: '{"witness":{"value":"Q","confidence":"medium","verify":true},"unknowns":[]}',
		STANDARDS: '# Standards\nKeep itacisms.', STATUS: 'done'
	}));
	assert.ok(!c2.checks.some(x => x.code === 'unearned_confidence'));
	c2.curated.STANDARDS += '\nNomina sacra stay abbreviated in the diplomatic text.';
	assert.equal(T3ED.approve(p, 'orient'), 'plan');
	assert.match(p.standards, /Nomina sacra/);   // the curated version, not the draft

	// the editor fulfils the request; plan writes briefs, switching collate off
	T3ED.addMaterial(p, { kind: 'image', label: 'p. 175', images: [{ name: '175.jpg', url: 'https://example.org/175.jpg' }], request: 'Q1' });
	assert.equal(p.requests[0].status, 'fulfilled');
	c = T3ED.startCycle(p, 'plan');
	const pp = T3ED.buildPrompt(p, 'plan', skill, {});
	assert.ok(pp.parts.some(x => x.type === 'image_url'));
	T3ED.receiveDraft(p, 'plan', c, respond({
		IDENTIFICATION: 'unchanged',
		BRIEFS: JSON.stringify({ odd: { applicable: false, reason: 'tei_all will do' }, catalogue: { applicable: false, reason: 'not needed' }, transcribe: { inputs: ['R1/175.jpg'] } }),
		STANDARDS: 'unchanged', STATUS: 'done'
	}));
	assert.equal(T3ED.approve(p, 'plan'), 'layout');
	assert.equal(p.phases.catalogue.status, 'skipped');
	assert.match(p.standards, /Nomina sacra/);

	// a malformed WORK cannot be approved
	c = T3ED.startCycle(p, 'layout');
	T3ED.receiveDraft(p, 'layout', c, respond({ WORK: '<div type="layout"><p>x</div>', STATUS: 'done' }));
	assert.throws(() => T3ED.approve(p, 'layout'), /well-formed/);
	c.curated.WORK = '<div type="layout"><p>x</p></div>';
	assert.equal(T3ED.approve(p, 'layout'), 'transcribe');
});

test('assemble splices includes once and reports dangling pointers', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<div xml:id="d" type="edition"><ab corresp="#nowhere">a</ab></div>' } };
	const doc = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><include stage="transcribe"/><include stage="transcribe"/></body></text></TEI>';
	const out = T3ED.splice(doc, p);
	assert.equal(out.match(/xml:id="d"/g).length, 1);
	const checks = T3ED.check(p, 'assemble', { WORK: doc, STATUS: 'done' });
	assert.ok(checks.some(c => c.code === 'dangling' && /#nowhere/.test(c.msg)));
});

test('exportPhase, importPhase and mergeProject share work and reviewer comments across editors', () => {
	const a = T3ED.newProject({ witness: 'Vat. gr. 2125', section: 'p. 175', title: 'Marchalianus' });
	const b = JSON.parse(JSON.stringify(a));

	// Editor B completes orient and exports that phase packet with a reviewer note
	const cyc = T3ED.startCycle(b, 'orient', 'Initial orient');
	T3ED.receiveDraft(b, 'orient', cyc, respond({
		IDENTIFICATION: '{"witness":{"value":"Q","confidence":"medium","verify":true},"unknowns":[]}',
		STANDARDS: '# Standards\nPreserve orthography.',
		STATUS: 'done'
	}));
	T3ED.approve(b, 'orient');
	const pkt = T3ED.exportPhase(b, 'orient', { by: 'KMP', note: 'Checked shelfmark.' });
	assert.equal(pkt.thread3Phase, 1);
	assert.equal(pkt.stage, 'orient');
	assert.equal(pkt.by, 'KMP');

	// Editor A imports the approved phase packet
	const res = T3ED.importPhase(a, pkt);
	assert.equal(res.status, 'approved');
	assert.equal(a.current, 'plan');
	assert.match(a.standards, /Preserve orthography/);
	assert.equal(a.phases.orient.cycles.at(-1).by, 'KMP');
	assert.match(a.phases.orient.cycles.at(-1).feedback, /\[KMP\] Checked shelfmark\./);

	// Editor B now completes plan and adds a material; Editor A merges B's full project
	T3ED.addMaterial(b, { kind: 'text', label: 'Ziegler apparatus', text: '1:16 λουσαcθε' });
	const cp = T3ED.startCycle(b, 'plan', '');
	T3ED.receiveDraft(b, 'plan', cp, respond({
		IDENTIFICATION: 'unchanged',
		BRIEFS: JSON.stringify({ catalogue: { goal: 'Describe Q' } }),
		STANDARDS: 'unchanged',
		STATUS: 'done'
	}));
	T3ED.approve(b, 'plan');

	const m = T3ED.mergeProject(a, b);
	assert.deepEqual(m.taken, ['plan']);
	assert.equal(m.materialsAdded, 1);
	assert.equal(a.phases.plan.status, 'approved');
	assert.equal(a.current, 'odd');
	assert.equal(a.briefs.catalogue.goal, 'Describe Q');
});

test('diffLines computes line-level additions, deletions and unchanged lines', () => {
	const d = T3ED.diffLines('alpha\nbeta\ngamma', 'alpha\nBETA\ngamma\ndelta');
	assert.equal(d.changed, true);
	assert.equal(d.added, 2);
	assert.equal(d.removed, 1);
	assert.deepEqual(d.lines.map(l => l.op + ':' + l.text), [
		'same:alpha', 'del:beta', 'add:BETA', 'same:gamma', 'add:delta'
	]);
});

test('parseIIIFManifest extracts canvases, labels and attribution from IIIF v2 and v3 manifests', () => {
	const v2 = {
		label: 'Vat. gr. 2125',
		attribution: 'Biblioteca Apostolica Vaticana',
		sequences: [{
			canvases: [
				{ '@id': 'https://example.org/c/175', label: 'p. 175', width: 1000, height: 1600,
				  images: [{ resource: { '@id': 'https://example.org/img/175.jpg', service: { '@id': 'https://example.org/iiif/175' } } }] }
			]
		}]
	};
	const p2 = T3ED.parseIIIFManifest(v2);
	assert.equal(p2.label, 'Vat. gr. 2125');
	assert.equal(p2.attribution, 'Biblioteca Apostolica Vaticana');
	assert.equal(p2.canvases.length, 1);
	assert.equal(p2.canvases[0].label, 'p. 175');
	assert.equal(p2.canvases[0].url, 'https://example.org/iiif/175/full/!2000,2000/0/default.jpg');

	const v3 = {
		label: { en: ['Codex Sinaiticus'] },
		requiredStatement: { value: { en: ['British Library'] } },
		items: [
			{ id: 'https://example.org/c/1', label: { en: ['f. 1r'] }, width: 1200, height: 1800,
			  items: [{ items: [{ body: { id: 'https://example.org/f1r.jpg', service: [{ id: 'https://example.org/iiif3/f1r' }] } }] }] }
		]
	};
	const p3 = T3ED.parseIIIFManifest(v3);
	assert.equal(p3.label, 'Codex Sinaiticus');
	assert.equal(p3.attribution, 'British Library');
	assert.equal(p3.canvases[0].url, 'https://example.org/iiif3/f1r/full/!2000,2000/0/default.jpg');
});

test('markNeedsReview flags a phase, persists across exportPhase/importPhase, and clears on approve', () => {
	const p = T3ED.newProject({ witness: 'Q', section: 'p. 175' });
	const c = T3ED.startCycle(p, 'orient', '');
	T3ED.receiveDraft(p, 'orient', c, respond({
		IDENTIFICATION: '{"witness":{"value":"Q","confidence":"high","verify":false},"unknowns":[]}',
		STANDARDS: '# Standards',
		STATUS: 'done'
	}));
	T3ED.markNeedsReview(p, 'orient', 'Verify foliation');
	assert.equal(p.phases.orient.needsReview, 'Verify foliation');

	const pkt = T3ED.exportPhase(p, 'orient');
	assert.equal(pkt.needsReview, 'Verify foliation');

	const p2 = T3ED.newProject({ witness: 'Q', section: 'p. 175' });
	T3ED.importPhase(p2, pkt);
	assert.equal(p2.phases.orient.needsReview, 'Verify foliation');

	T3ED.approve(p, 'orient');
	assert.equal(p.phases.orient.needsReview, null);
});

test('facsimileZones and iiifAnnotationList map layout zones and transcription lines to W3C/IIIF annotations', () => {
	const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));
	const fz = T3ED.facsimileZones(sample);
	assert.equal(fz.width, 1000);
	assert.equal(fz.height, 1600);
	assert.ok(fz.zones.length >= 25);
	assert.deepEqual(fz.byId['zone-line-1'], { id: 'zone-line-1', ulx: 195, uly: 262, lrx: 775, lry: 296 });

	const anno = T3ED.iiifAnnotationList(sample);
	assert.equal(anno['@type'], 'sc:AnnotationList');
	assert.ok(anno.resources.length >= 25);
	assert.match(anno.resources[0].on, /#xywh=195,262,580,34$/);
	assert.match(anno.resources[0].resource.chars, /ΚΑΘΑ/i);
});

test('iiifManifest3 puts the image and the line transcriptions on one Presentation 3 canvas', () => {
	const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));
	const m = T3ED.iiifManifest3(sample);
	assert.equal(m['@context'], 'http://iiif.io/api/presentation/3/context.json');
	assert.equal(m.type, 'Manifest');
	assert.equal(m.items.length, 1);
	const cv = m.items[0];
	assert.equal(cv.type, 'Canvas');
	assert.equal(cv.width, 1000); assert.equal(cv.height, 1600);
	const anns = cv.annotations[0].items;
	assert.ok(anns.length >= 25);
	assert.equal(anns[0].motivation, 'supplementing');
	assert.equal(anns[0].body.type, 'TextualBody');
	assert.match(anns[0].target, /#xywh=195,262,580,34$/);
	assert.ok(anns.every(a => a.target.startsWith(cv.id)), 'every annotation targets the canvas');
	if (cv.items.length) {
		const img = cv.items[0].items[0];
		assert.equal(img.motivation, 'painting');
		assert.equal(img.target, cv.id);
	}
});

test('the image phases can be drafted page by page and joined', () => {
	const p = T3ED.newProject({ witness: 'W', section: 'pp. 1–2' });
	T3ED.addMaterial(p, { kind: 'image', label: 'pages', images: [{ name: 'p1.jpg', url: 'https://example.org/1.jpg' }, { name: 'p2.jpg', url: 'https://example.org/2.jpg' }] });
	const pg = T3ED.pages(p, 'transcribe');
	assert.deepEqual(pg.map(x => x.file), ['p1.jpg', 'p2.jpg']);
	assert.equal(T3ED.pages(p, 'normalize').length, 0);
	const skill = { common: '', stages: Object.fromEntries(T3ED.STAGES.map(s => [s, s])) };
	const pr = T3ED.buildPrompt(p, 'transcribe', skill, { page: pg[1] });
	assert.equal(pr.parts.filter(x => x.type === 'image_url').length, 1);
	assert.match(T3ED.promptToText(pr), /page 2 of 2/);
	const a = '=== WORK ===\n<div type="edition" subtype="diplomatic"><pb n="1"/><lb n="1"/>αβ</div>\n=== REQUESTS ===\n[]\n=== STATUS ===\ndone';
	const b = '=== WORK ===\n<div type="edition" subtype="diplomatic"><pb n="2"/><lb n="1"/>γδ</div>\n=== REQUESTS ===\n[{"need":"x"}]\n=== STATUS ===\ndone';
	const m = T3ED.parseBlocks(T3ED.mergePageReplies([a, b], pg));
	assert.equal((m.WORK.match(/<div /g) || []).length, 1);
	assert.match(m.WORK, /αβ[\s\S]*<pb n="2"\/>[\s\S]*γδ/);
	assert.equal(JSON.parse(m.REQUESTS).length, 1);
	assert.equal(m.STATUS, 'done');
});

test('the schema phase writes an ODD that later phases are checked against', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const odd = '<schemaSpec ident="t3" start="TEI"><moduleRef key="tei"/><moduleRef key="core" include="p lb pb gap"/><moduleRef key="textstructure" include="TEI text body div"/>'
		+ '<elementSpec ident="gap" mode="change"><attList><attDef ident="reason" mode="change"><valList type="closed"><valItem ident="illegible"/><valItem ident="lost"/></valList></attDef></attList></elementSpec></schemaSpec>';
	const r = T3ED.oddRules(odd);
	assert.equal(r.closed, true);
	assert.deepEqual(r.values['gap/@reason'], ['illegible', 'lost']);
	const v = T3ED.oddCheck(r, '<div type="edition"><p><lb n="1"/>αβ<unclear>γ</unclear><gap reason="damage"/></p></div>');
	assert.deepEqual(v.elements, ['unclear']);
	assert.deepEqual(v.values, ['gap/@reason="damage"']);
	assert.ok(T3ED.check(p, 'odd', { WORK: odd, STATUS: 'done' }).some(c => c.code === 'odd' && c.level === 'ok'));
	assert.ok(T3ED.check(p, 'odd', { WORK: '<p/>', STATUS: 'done' }).some(c => c.code === 'odd' && c.level === 'error'));
	p.phases.odd = { status: 'approved', cycles: [], approved: { WORK: odd } };
	const codes = T3ED.check(p, 'transcribe', { WORK: '<div><unclear>x</unclear></div>', STATUS: 'done' }).map(c => c.code);
	assert.ok(codes.includes('odd_elements'));
	assert.match(T3ED.promptToText(T3ED.buildPrompt(p, 'transcribe', { common: '', stages: { transcribe: 't' } }, {})), /edition’s schema[\s\S]*gap\/@reason only: illegible, lost/);
});

test('older projects gain the new phases', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	delete p.phases.odd; delete p.phases.publish;
	p.phases.orient = { status: 'approved', cycles: [{}] };
	p.phases.plan = { status: 'approved', cycles: [{}] };
	p.phases.catalogue = { status: 'approved', cycles: [{}] };
	T3ED.upgrade(p);
	assert.equal(p.phases.odd.status, 'skipped');
	assert.equal(p.phases.publish.status, 'pending');
	assert.equal(p.current, 'layout');
});

test('the publish phase wants front matter, formats and an edition', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const c = T3ED.check(p, 'publish', { WORK: '<div/>', SETTINGS: '{"formats":["site","epub"]}', STATUS: 'done' }).map(x => x.code + ':' + x.level);
	assert.ok(c.includes('front:error') && c.includes('formats:warn') && c.includes('no_edition:error'), c.join(' '));
});

test('the editor chooses the phases; a text already in the target language suggests no translation', () => {
	assert.deepEqual(T3ED.suggestSkips({ language: 'en', target_language: 'English' }).map(x => x.stage), ['translate']);
	assert.deepEqual(T3ED.suggestSkips({ language: 'Greek', target_language: 'English' }), []);
	const p = T3ED.newProject({ witness: 'W', section: 's', off: ['collate', 'apparatus', 'orient'], offReasons: { collate: 'one witness' } });
	assert.equal(p.phases.collate.status, 'skipped');
	assert.match(p.phases.collate.skipReason, /one witness/);
	assert.equal(p.phases.apparatus.status, 'skipped');
	assert.equal(p.phases.orient.status, 'active', 'Orient cannot be switched off');
	assert.equal(T3ED.progress(p).total, T3ED.STAGES.length - 2);
});

test('a TEI file from elsewhere fills its phases, is checked, and covers the text phases before it', () => {
	const xml = '<?xml version="1.0"?><TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt>'
		+ '<sourceDesc><msDesc><msIdentifier><settlement>Rome</settlement><idno>Vat. gr. 1</idno></msIdentifier></msDesc></sourceDesc></fileDesc></teiHeader>'
		+ '<text><body><div type="edition" subtype="normalized"><ab n="1:1">ἐν ἀρχῇ</ab></div>'
		+ '<div type="translation" xml:lang="en"><ab n="1:1">In the beginning</ab></div></body></text></TEI>';
	const parts = T3ED.readTEI(xml);
	assert.deepEqual(Object.keys(parts).sort(), ['assemble', 'catalogue', 'normalize', 'translate']);
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const r = T3ED.importTEI(p, xml, { file: 'mine.xml', stages: ['catalogue', 'normalize', 'translate'] });
	assert.deepEqual(r.stages, ['catalogue', 'normalize', 'translate']);
	assert.equal(p.phases.normalize.status, 'approved');
	assert.equal(p.phases.normalize.imported.file, 'mine.xml');
	assert.ok(Array.isArray(p.phases.normalize.importChecks));
	for (const s of ['layout', 'transcribe', 'reread', 'collate', 'apparatus']) assert.match(p.phases[s].skipReason, /Covered by the imported file mine\.xml/, s);
	assert.equal(p.phases.parallels.status, 'pending');
	assert.throws(() => T3ED.readTEI('just text'), /TEI/);
});

test('a bare transcription is read as diplomatic, and a phase exported as TEI imports back unchanged', () => {
	const parts = T3ED.readTEI('<TEI><text><body><pb n="1r"/><lb n="1"/>abc<lb n="2"/>def</body></text></TEI>');
	assert.match(parts.transcribe, /^<div type="edition" subtype="diplomatic"><pb/);
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	T3ED.importTEI(p, '<TEI><text><body><pb n="1r"/><lb n="1"/>abc</body></text></TEI>', { file: 'a.xml' });
	const out = T3ED.exportTEI(p, 'transcribe');
	assert.match(out, /^<\?xml[\s\S]*<teiHeader>[\s\S]*<body><div type="edition" subtype="diplomatic">/);
	assert.equal(T3ED.readTEI(out).transcribe, p.phases.transcribe.approved.WORK);
	assert.equal(T3ED.exportTEI(p, 'translate'), null);
});

test('STATUS is read from its first word, and a leading XML declaration is dropped', () => {
	const b = T3ED.parseBlocks('=== WORK ===\n<?xml version="1.0"?>\n<div/>\n=== STATUS ===\n\nneed_materials\n\nI need a better image.');
	assert.equal(b.WORK, '<div/>');
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const codes = T3ED.check(p, 'catalogue', b).map(c => c.code);
	assert.ok(!codes.includes('status') && codes.includes('need_materials'), codes.join());
});

test('a model credited as responsible party is flagged', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const work = '<div><respStmt><resp>Transcription</resp><name>Claude Haiku</name></respStmt></div>';
	assert.ok(T3ED.check(p, 'catalogue', { WORK: work, STATUS: 'done' }).some(c => c.code === 'model_credit'));
	assert.ok(!T3ED.check(p, 'catalogue', { WORK: '<div><p>Haiku is a verse form.</p></div>', STATUS: 'done' }).some(c => c.code === 'model_credit'));
});

test('the ODD check knows which module each element belongs to, and what later phases need', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const odd = '<schemaSpec ident="x" start="TEI"><moduleRef key="tei"/><moduleRef key="core" include="hi lb pb"/><moduleRef key="transcr" include="corr ab apparatus"/></schemaSpec>';
	const mp = T3ED.oddModuleProblems(p, odd);
	assert.deepEqual(mp.wrong, ['corr belongs to the core module, not transcr', 'ab belongs to the linking module, not transcr']);
	assert.deepEqual(mp.unknown, ['apparatus (in transcr)']);
	assert.ok(mp.missing.includes('choice') && mp.missing.includes('msDesc'));
	const codes = T3ED.check(p, 'odd', { WORK: odd, STATUS: 'done' }).map(c => c.code);
	for (const c of ['odd_modules', 'odd_unknown', 'odd_missing']) assert.ok(codes.includes(c), c);
	const sum = T3ED.oddSummary(odd);
	assert.match(sum, /module core: hi lb pb/);
	assert.ok(sum.length < odd.length + 200);
});

test('prose after the markup in WORK is flagged', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const codes = w => T3ED.check(p, 'transcribe', { WORK: w, STATUS: 'done' }).map(c => c.code);
	assert.ok(codes('<div type="edition"><ab><lb n="1"/>x</ab></div>\n\n(Note: line 2 is a duplicate.)').includes('stray_text'));
	assert.ok(!codes('<div type="edition"><ab><lb n="1"/>x</ab></div>').includes('stray_text'));
});

test('a closed div/@type list must keep the types later phases write', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const odd = '<schemaSpec ident="x" start="TEI"><moduleRef key="tei"/><moduleRef key="core"/><moduleRef key="textstructure"/>'
		+ '<elementSpec ident="div" mode="change"><attList><attDef ident="type" mode="change"><valList type="closed"><valItem ident="edition"/><valItem ident="translation"/></valList></attDef></attList></elementSpec></schemaSpec>';
	const missing = T3ED.oddModuleProblems(p, odd).missing;
	assert.ok(missing.includes('div/@type="layout"'), JSON.stringify(missing));
	assert.ok(!missing.includes('div/@type="edition"'));
});

test('later prompts carry the ODD summary, not the whole customization', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const odd = '<schemaSpec ident="x" start="TEI"><moduleRef key="tei"/><moduleRef key="core" include="p lb"/><p>A long rationale that later prompts do not need.</p></schemaSpec>';
	p.phases.odd = { status: 'approved', cycles: [], approved: { WORK: odd } };
	const text = T3ED.promptToText(T3ED.buildPrompt(p, 'catalogue', { common: '', stages: { catalogue: 'Do it.' } }, {}));
	assert.match(text, /module core: p lb/);
	assert.doesNotMatch(text, /long rationale/);
});

test('a transcription whose line count differs from Layout is flagged', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	p.phases.layout = { status: 'approved', cycles: [], approved: { WORK: '<div type="layout"><measure unit="lines" quantity="3" n="f. 1r"/></div>' } };
	const w = n => '<div type="edition"><pb n="1r"/>' + '<lb/>x'.repeat(n) + '</div>';
	assert.ok(T3ED.check(p, 'transcribe', { WORK: w(2), STATUS: 'done' }).some(c => c.code === 'line_count' && c.level === 'warn'));
	assert.ok(T3ED.check(p, 'transcribe', { WORK: w(3), STATUS: 'done' }).some(c => c.code === 'line_count' && c.level === 'ok'));
	assert.ok(T3ED.check(p, 'layout', { WORK: '<div type="layout"><p>x</p></div>', STATUS: 'done' }).some(c => c.code === 'line_measure'));
});

test('a gross line-count mismatch with Layout is an error', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	p.phases.layout = { status: 'approved', cycles: [], approved: { WORK: '<div type="layout"><measure unit="lines" quantity="20" n="f. 1r"/></div>' } };
	const w = n => '<div type="edition"><pb n="1r"/>' + '<lb/>x'.repeat(n) + '</div>';
	assert.ok(T3ED.check(p, 'transcribe', { WORK: w(19), STATUS: 'done' }).some(c => c.code === 'line_count' && c.level === 'warn'));
	assert.ok(T3ED.check(p, 'transcribe', { WORK: w(1), STATUS: 'done' }).some(c => c.code === 'line_count' && c.level === 'error'));
});

test('the count of lines made from the ink is given to the model and checked', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	T3ED.addMaterial(p, { kind: 'image', label: 'f. 1r', images: [{ name: 'a.jpg', url: 'https://x/a.jpg' }] });
	const m = p.materials[0];
	p.inkLines = { [m.id + '/a.jpg']: { page: T3ED.inkPage(m, m.images[0]), lines: 20 } };
	assert.equal(p.inkLines[m.id + '/a.jpg'].page, '1r');
	const text = T3ED.promptToText(T3ED.buildPrompt(p, 'layout', { common: '', stages: { layout: 'Do it.' } }, {}));
	assert.match(text, /20 lines of writing on 1r/);
	const w = n => '<div type="edition"><pb n="1r"/>' + '<lb/>x'.repeat(n) + '</div>';
	const lvl = n => T3ED.check(p, 'transcribe', { WORK: w(n), STATUS: 'done' }).filter(c => /^ink_lines/.test(c.code)).map(c => c.level + ':' + c.code);
	assert.deepEqual(lvl(20), ['ok:ink_lines']);
	assert.deepEqual(lvl(19), ['warn:ink_lines']);
	// a count from the ink can be wrong: the editor may accept the difference, Autopilot may not
	assert.deepEqual(lvl(10), ['warn:ink_lines_far']);
	assert.equal(T3ED.checkAxis('ink_lines_far'), 'fidelity');
	assert.equal(T3ED.autopilotRules.errorsOf(T3ED.check(p, 'transcribe', { WORK: w(10), STATUS: 'done' })).filter(c => c.code === 'ink_lines_far').length, 1);
	assert.ok(T3ED.check(p, 'layout', { WORK: '<div type="layout"><measure unit="lines" quantity="10" n="f. 1r"/></div>', STATUS: 'done' }).some(c => c.code === 'ink_lines_far' && c.level === 'warn'));
	// set aside by the editor: neither in the prompt nor checked
	p.inkLines[m.id + '/a.jpg'].rejected = true;
	assert.deepEqual(lvl(10), []);
	assert.doesNotMatch(T3ED.promptToText(T3ED.buildPrompt(p, 'layout', { common: '', stages: { layout: 'Do it.' } }, {})), /lines of writing/);
});

test('a transcription that copies a printed text among the materials is flagged', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const ed = 'Hwæt we gardena in geardagum þeodcyninga þrym gefrunon hu ða æþelingas ellen fremedon. Oft scyld scefing sceaþena þreatum monegum mægþum meodosetla ofteah egsode eorlas.';
	T3ED.addMaterial(p, { kind: 'text', label: 'Klaeber', text: ed + ' ' + ed });
	const copied = '<div type="edition"><pb n="1r"/><lb/>Hwæt we gardena in geardagum<lb/>þeodcyninga þrym gefrunon<lb/>hu ða æþelingas ellen fremedon<lb/>Oft scyld scefing sceaþena</div>';
	const read = '<div type="edition"><pb n="1r"/><lb/>HWÆT WE GARDE<lb/>na in geardagum þeod cyninga<lb/>þrym ge frunon hu ða æþelingas el<lb/>len fremedon oft scyld scefing</div>';
	assert.ok(T3ED.check(p, 'transcribe', { WORK: copied, STATUS: 'done' }).some(c => c.code === 'recalled'));
	assert.ok(!T3ED.check(p, 'transcribe', { WORK: read, STATUS: 'done' }).some(c => c.code === 'recalled'));
});

test('lines of writing are counted from the ink of a synthetic page', () => {
	const T3LINES = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-lines.js'));
	const W = 400, H = 600, data = new Uint8ClampedArray(W * H * 4).fill(235);
	// 15 lines of dashes, 30 px apart, on a bright page with a dark border
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const i = (y * W + x) * 4, border = x < 20 || x > W - 20 || y < 20 || y > H - 20;
		const ln = y >= 60 && y < 510 && (y - 60) % 30 < 12 && (x % 9) < 6;
		const v = border ? 30 : ln ? 40 : 235;
		data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
	}
	const r = T3LINES.count({ width: W, height: H, data });
	assert.equal(r.lines, 15);
	assert.ok(Math.abs(r.spacing - 30) <= 1, String(r.spacing));
});

test('a row of dense writing does not cut the page in two when the scan has a white background', () => {
	const T3LINES = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-lines.js'));
	const W = 400, H = 600, data = new Uint8ClampedArray(W * H * 4);
	// white around a buff leaf; every fifth line is dense enough to darken most of its row
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const i = (y * W + x) * 4, leaf = x >= 20 && x < 380 && y >= 20 && y < 580;
		const k = Math.floor((y - 60) / 30), ln = y >= 60 && y < 510 && (y - 60) % 30 < 12 && x > 40 && x < 360 && (x % 9) < (k % 5 === 4 ? 7 : 4);
		const v = !leaf ? 255 : ln ? 40 : 190;
		data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
	}
	assert.equal(T3LINES.count({ width: W, height: H, data }).lines, 15);
});

test('a pointer to an id no phase defines is caught before Assemble', () => {
	const p = T3ED.newProject({});
	p.phases.reread = { status: 'approved', cycles: [], approved: { WORK: '<ab><lb n="1"/><w xml:id="d1">hwæt</w></ab>' } };
	const ch = T3ED.check(p, 'normalize', { WORK: '<ab><w xml:id="n1" corresp="#d1">Hwæt</w><w corresp="#d2">we</w></ab>', STATUS: 'done' });
	const d = ch.find(c => c.code === 'dangling');
	assert.ok(d && /#d2/.test(d.msg) && !/#d1\b/.test(d.msg), JSON.stringify(ch));
});

test('the share of a draft the editor changed is recorded on approval, per page', () => {
	assert.equal(T3ED.changeRate('a b c d', 'a x c d'), 0.25);
	assert.equal(T3ED.changeRate('same text', 'same text'), 0);
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	const draft = '<div type="edition"><pb n="1r"/><lb/>a b c<pb n="1v"/><lb/>d e f</div>';
	const fixed = '<div type="edition"><pb n="1r"/><lb/>a b c<pb n="1v"/><lb/>d x f</div>';
	p.phases.transcribe.cycles.push({ blocks: { WORK: draft }, curated: { WORK: fixed, STATUS: 'done' }, checks: [] });
	p.current = 'transcribe';
	T3ED.approve(p, 'transcribe');
	const ch = p.phases.transcribe.cycles[0].change;
	assert.ok(ch.all > 0 && ch.all < 0.2, String(ch.all));
	assert.equal(ch.pages['1r'], 0);
	assert.ok(ch.pages['1v'] > 0);
});

test('a checked sample of pages says whether the rest may be skimmed', () => {
	const rates = { a: 0, b: 0.01, c: 0, d: 0.3, e: 0.2 };
	assert.equal(T3ED.sampleAdvice({ a: 0, b: 0 }, {}), null);
	assert.equal(T3ED.sampleAdvice(rates, { a: true }).level, 'pending');
	assert.equal(T3ED.sampleAdvice(rates, { a: true, b: true, c: true }).level, 'skim');
	assert.equal(T3ED.sampleAdvice(rates, { a: true, d: true, e: true }).level, 'close');
});

test('the edition page loads every part of T3ED, in order, before thread3-edition.js', () => {
	const html = fs.readFileSync(path.join(ROOT, 'modules/edition/index.html'), 'utf8');
	const src = [...html.matchAll(/<script src="\.\.\/\.\.\/js\/([^"]+)\.js"/g)].map(m => m[1]);
	const want = scripts(['thread3-edition']).map(f => path.relative(path.join(ROOT, 'js'), f).replace(/\.js$/, ''));
	assert.deepEqual(src.filter(s => want.includes(s)), want);
});

test('describe: the model proposes the New Project form, and its reply is read safely', () => {
	const pr = T3ED.describePrompt('I want to translate the first page of Beowulf.', T3ED.SCOPES, T3ED.OPTIONAL);
	assert.match(pr.parts[0].text, /first page of Beowulf/);
	assert.match(pr.parts[0].text, /translation: Text and translation/);
	const s = T3ED.parseSuggestion('Here:\n```json\n{"scope":"translation","phases_off":["odd","nonsense"],"witness":"London, British Library, Cotton MS Vitellius A XV","section":"f. 132r","title":"Beowulf","language":"Old English","uncertain":["foliation"]}\n```', T3ED.SCOPES, T3ED.OPTIONAL);
	assert.equal(s.scope, 'translation'); assert.deepEqual(s.off, ['odd']); assert.equal(s.section, 'f. 132r'); assert.equal(s.target_language, ''); assert.deepEqual(s.uncertain, ['foliation']);
	assert.equal(T3ED.parseSuggestion('{"scope":"bogus"}', T3ED.SCOPES, T3ED.OPTIONAL).scope, 'full');
});

test('orient: a redraft is given the materials supplied in answer to its requests, and told they are new', () => {
	const p = T3ED.newProject({ witness: 'W', section: 'S' });
	const skill = { common: '', stages: Object.fromEntries(T3ED.STAGES.map(s => [s, 'do ' + s])) };
	assert.doesNotMatch(T3ED.promptToText(T3ED.buildPrompt(p, 'orient', skill)), /# Materials/);
	const drafted = new Date(Date.now() - 60000).toISOString();
	T3ED.addMaterial(p, { kind: 'text', label: 'catalogue entry', text: 'Shelfmark Add MS 43725', request: 'Q1' });
	const t = T3ED.promptToText(T3ED.buildPrompt(p, 'orient', skill, { previous: { response: 'old', feedback: '', curated: {}, at: drafted } }));
	assert.match(t, /Shelfmark Add MS 43725/);
	assert.match(t, /# Materials supplied since that draft\n\nR?\w*1 \(catalogue entry\), in answer to Q1/);
});

test('inputsFor: image materials and fulfilled requests are delivered to transcribe even if plan brief named other inputs', () => {
	const p = T3ED.newProject({ witness: 'Zweig MS 169', section: 'f. 1r' });
	p.briefs = {
		transcribe: { inputs: ['R2'] }
	};
	p.materials = [
		{ id: 'R1', images: [] },
		{ id: 'R2', images: [] },
		{ id: 'R5', images: [{ name: 'default.jpg', url: 'https://example.org/iiif/default.jpg' }], request: 'Q5' }
	];
	p.requests = [
		{ id: 'Q5', status: 'fulfilled', material: 'R5', stage: 'layout' }
	];

	const inp = T3ED.inputsFor(p, 'transcribe');
	assert.ok(inp.materials.some(m => m.id === 'R5'), 'R5 should be included in transcribe inputs');
	assert.ok(inp.materials.some(m => m.id === 'R2'), 'R2 should be included in transcribe inputs');

	const pages = T3ED.pages(p, 'transcribe');
	assert.equal(pages.length, 1);
	assert.equal(pages[0].id, 'R5');
	assert.equal(pages[0].file, 'default.jpg');
});

test('PAGE XML, ALTO and hOCR import as a diplomatic transcription with a zone per line', () => {
	const page = '<?xml version="1.0"?><PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Page imageFilename="f1r.jpg" imageWidth="2000" imageHeight="3000">'
		+ '<ReadingOrder><OrderedGroup id="g"><RegionRefIndexed index="1" regionRef="r2"/><RegionRefIndexed index="0" regionRef="r1"/></OrderedGroup></ReadingOrder>'
		+ '<TextRegion id="r2"><Coords points="0,0 1,1"/><TextLine id="l2"><Coords points="100,600 900,600 900,660 100,660"/><Word id="w"><TextEquiv><Unicode>x</Unicode></TextEquiv></Word><TextEquiv><Unicode>καὶ &amp; ὁ λόγος</Unicode></TextEquiv></TextLine><TextEquiv><Unicode>region</Unicode></TextEquiv></TextRegion>'
		+ '<TextRegion id="r1"><TextLine id="l1"><Coords points="100,500 900,500 900,560 100,560"/><TextEquiv><Unicode>ἐν ἀρχῇ ἦν</Unicode></TextEquiv></TextLine></TextRegion></Page></PcGts>';
	const tei = T3ED.layoutTEI(page);
	assert.match(tei, /<surface xml:id="page-1" ulx="0" uly="0" lrx="2000" lry="3000"><graphic url="f1r.jpg"\/><zone xml:id="page-1-line-1" ulx="100" uly="500" lrx="900" lry="560"\/>/);
	const parts = T3ED.readTEI(page);
	assert.match(parts.transcribe, /<lb n="1" facs="#page-1-line-1"\/>ἐν ἀρχῇ ἦν\s*<lb n="2" facs="#page-1-line-2"\/>καὶ &amp; ὁ λόγος/, 'reading order and line text, not word or region text');
	assert.match(parts.layout, /<facsimile>/);

	const alto = '<alto xmlns="http://www.loc.gov/standards/alto/ns-v4#"><Description><sourceImageInformation><fileName>p1.tif</fileName></sourceImageInformation></Description><Layout><Page ID="p" WIDTH="1000" HEIGHT="1500"><PrintSpace><TextBlock>'
		+ '<TextLine HPOS="10" VPOS="20" WIDTH="300" HEIGHT="30"><String CONTENT="In"/><SP/><String CONTENT="princi"/><HYP CONTENT="-"/></TextLine>'
		+ '<TextLine HPOS="10" VPOS="60" WIDTH="300" HEIGHT="30"><String CONTENT="pio"/><String CONTENT="erat"/></TextLine></TextBlock></PrintSpace></Page></Layout></alto>';
	const a = T3ED.readTEI(alto);
	assert.match(a.transcribe, /<lb n="1" facs="#page-1-line-1"\/>In princi-\s*<lb n="2" facs="#page-1-line-2"\/>pio erat/);
	assert.match(a.layout, /<graphic url="p1.tif"\/><zone xml:id="page-1-line-1" ulx="10" uly="20" lrx="310" lry="50"\/>/);

	const hocr = '<html><body><div class="ocr_page" title=\'image "scan.png"; bbox 0 0 800 1200\'><p class="ocr_par">'
		+ '<span class="ocr_line" title="bbox 5 10 400 40; baseline 0 -5"><span class="ocrx_word" title="bbox 5 10 50 40">Μῆνιν</span> <span class="ocrx_word">ἄειδε</span></span>'
		+ '<span class="ocr_line" title="bbox 5 50 400 80"><span class="ocrx_word">θεά</span></span></p></div></body></html>';
	const h = T3ED.readTEI(hocr);
	assert.match(h.transcribe, /<lb n="1" facs="#page-1-line-1"\/>Μῆνιν ἄειδε\s*<lb n="2" facs="#page-1-line-2"\/>θεά/);
	assert.match(h.layout, /<surface xml:id="page-1" ulx="0" uly="0" lrx="800" lry="1200"><graphic url="scan.png"\/><zone xml:id="page-1-line-1" ulx="5" uly="10" lrx="400" lry="40"\/>/);

	assert.equal(T3ED.layoutTEI('<TEI><text><body/></text></TEI>'), null);
	assert.throws(() => T3ED.readTEI('<PcGts><Page></Page></PcGts>'), /PAGE XML file has no lines/);
	const zones = T3ED.facsimileZones(h.layout);
	assert.ok(zones, 'the layout phase gives the image viewer its zones');
});

test('word alignment: omissions and additions checked, Alpheios JSON out and back, rtl, several translations', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's', title: 'Gen 1' });
	const norm = '<div type="edition" subtype="normalized" xml:lang="hbo"><ab n="1"><w xml:id="w1">בְּרֵאשִׁית</w> <w xml:id="w2">בָּרָא</w> <w xml:id="w3">אֱלֹהִים</w> <w>׃</w></ab></div>';
	p.phases.annotate = { status: 'approved', cycles: [], approved: { WORK: norm } };
	assert.equal(T3ED.textDir('hbo'), 'rtl'); assert.equal(T3ED.textDir('en'), 'ltr'); assert.equal(T3ED.textDir('ar-Latn'), 'ltr');
	const tr = '<div type="translation" xml:lang="en"><ab n="1"><seg corresp="#w1">In the beginning</seg> <seg corresp="#w2">created</seg> indeed</ab></div>'
		+ '\n<div type="translation" xml:lang="de" source="#luther"><ab n="1"><seg corresp="#w1">Am Anfang</seg> <seg corresp="#w2">schuf</seg> <seg corresp="#w3">Gott</seg></ab></div>';
	const cs = T3ED.check(p, 'translate', { STATUS: 'done', WORK: tr });
	const om = cs.filter(c => c.code === 'align_omitted'), ad = cs.filter(c => c.code === 'align_added');
	assert.equal(om.length, 1); assert.match(om[0].msg, /^1 distinct word.*\(en\).*אֱלֹהִים/);
	assert.equal(ad.length, 1); assert.match(ad[0].msg, /indeed/);
	assert.ok(cs.some(c => c.level === 'ok' && c.code === 'alignment' && /\(de\)/.test(c.msg)), 'the complete German one passes');

	p.phases.translate = { status: 'approved', cycles: [], approved: { WORK: tr } };
	const j = JSON.parse(T3ED.alpheiosExport(p));
	assert.equal(j.origin.alignedText.direction, 'rtl'); assert.equal(j.origin.alignedText.segments[0].tokens.length, 4);
	assert.equal(Object.keys(j.targets).length, 2); assert.equal(j.targets.target1.alignedText.lang, 'eng');
	assert.deepEqual(j.alignmentGroups[0].actions.origin, ['w1']);
	const back = T3ED.readTEI(JSON.stringify(j));
	assert.match(back.normalize, /<ab n="1"><w xml:id="aw1">בְּרֵאשִׁית<\/w>/);
	assert.match(back.translate, /<seg corresp="#aw1">In the beginning<\/seg>/);
	assert.equal(T3ED.translations(back.translate).length, 2);
	assert.equal(T3ED.translations(T3ED.readTEI('<TEI><text><body>' + tr + '</body></text></TEI>').translate).length, 2, 'readTEI keeps every translation');
});

test('Alpheios annotations round-trip as lemma and msd; Ugarit XML imports; links in S/P gold-standard form', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.phases.annotate = { status: 'approved', cycles: [], approved: { WORK: '<div type="edition" subtype="normalized" xml:lang="grc"><ab n="1"><w xml:id="w1" lemma="λόγος" msd="n-s---mn-">λόγος</w> <w xml:id="w2">ἦν</w></ab></div>' } };
	const tr = '<div type="translation" xml:lang="en"><ab n="1">the <seg corresp="#w1">word</seg> <seg corresp="#w2" cert="low">was</seg></ab></div>';
	p.phases.translate = { status: 'approved', cycles: [], approved: { WORK: tr } };
	const j = JSON.parse(T3ED.alpheiosExport(p));
	assert.deepEqual(j.annotations.w1.map(a => [a.type, a.text]), [['LEMMAID', 'λόγος'], ['MORPHOLOGY', 'n-s---mn-']]);
	j.annotations.w2 = [{ tokenData: { idWord: 'w2' }, type: 'COMMENT', text: 'imperfect' }];
	const back = T3ED.readTEI(JSON.stringify(j));
	assert.match(back.normalize, /<w xml:id="aw1" lemma="λόγος" msd="n-s---mn-">λόγος<\/w>/);
	assert.match(back.normalize, /<note type="comment" target="#aw2">imperfect<\/note><\/ab>/);
	assert.deepEqual(T3ED.alignmentLinks(p.phases.annotate.approved.WORK, tr), [{ n: '1', links: '0-1S 1-2P' }]);
	assert.ok(T3ED.check(p, 'translate', { STATUS: 'done', WORK: tr }).some(c => c.code === 'align_possible'));

	const ug = '<?xml version="1.0"?><document><id>1</id><title>Test</title><translator>Smith 2020</translator><aligned-text>'
		+ '<language lnum="L1" xml:lang="GRC"/><language lnum="L2" xml:lang="ENG"/><sentence n="1">'
		+ '<wds lnum="L1"><w n="1-1"><text>ἐν</text><refs nrefs=" | 2-1"/></w><w n="1-2"><text>ἀρχῇ</text><refs nrefs=" | 2-1 2-3"/></w></wds>'
		+ '<wds lnum="L2"><w n="2-1"><text>In</text><refs nrefs=" | 1-1 1-2"/></w><w n="2-2"><text>the</text><refs nrefs=""/></w><w n="2-3"><text>beginning</text><refs nrefs=" | 1-2"/></w></wds>'
		+ '</sentence></aligned-text></document>';
	const u = T3ED.readTEI(ug);
	assert.match(u.normalize, /xml:lang="grc">\n<ab n="1"><w xml:id="u1-1">ἐν<\/w> <w xml:id="u1-2">ἀρχῇ<\/w><\/ab>/);
	assert.match(u.translate, /<div type="translation" xml:lang="eng" resp="Smith 2020" source="#ugarit-Test">\n<ab n="1"><seg corresp="#u1-1 #u1-2">In<\/seg> the <seg corresp="#u1-2">beginning<\/seg><\/ab>/);
});

test('NAACL links, alignment scoring, equivalences, TMX, pairs', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.phases.annotate = { status: 'approved', cycles: [], approved: { WORK: '<div type="edition" subtype="normalized" xml:lang="grc"><ab n="1"><w xml:id="w1" lemma="λόγος">λόγος</w> <w xml:id="w2">ἦν</w></ab></div>' } };
	p.phases.translate = { status: 'approved', cycles: [], approved: { WORK: '<div type="translation" xml:lang="en"><ab n="1">the <seg corresp="#w1">word</seg> <seg corresp="#w2" cert="low">was</seg></ab></div>' } };
	assert.equal(T3ED.naaclExport(p), '1 1 2 S\n1 2 3 P\n');
	const sc = T3ED.alignmentScore('0-1S 1-2P', '0-1 1-3');
	assert.equal(sc.precision, 0.5); assert.equal(sc.recall, 1); assert.ok(Math.abs(sc.aer - 1 / 3) < 1e-9);
	const eq = T3ED.equivalences(p);
	assert.deepEqual(eq[0].renderings, [{ lang: 'en', text: 'word', possible: false }]);
	assert.equal(eq[1].renderings[0].possible, true);
	const tmx = T3ED.tmxExport(p);
	assert.match(tmx, /<tuv xml:lang="grc"><seg>λόγος<\/seg><\/tuv><tuv xml:lang="en"><seg>word<\/seg>/);
	assert.match(T3ED.translationPairsExport(p), /\n1\tλόγος\tword\ten/);
});

test('Tesserae .tess export', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's', title: 'Isa Marchalianus' });
	assert.equal(T3ED.tessExport(p), null);
	p.phases.normalize = { status: 'approved', cycles: [], approved: { WORK: '<div type="edition" subtype="normalized"><ab n="1:16b">λούσασθε <note>gloss</note>καθαροὶ</ab>\n<ab n="1:17">μάθετε καλὸν</ab><ab>no n</ab></div>' } };
	assert.equal(T3ED.tessExport(p), '<isa_marchalianus 1.16b>\tλούσασθε καθαροὶ\n<isa_marchalianus 1.17>\tμάθετε καλὸν\n');
});

test('project setup is Orient: the form approves it and work begins at Plan', () => {
	const p = T3ED.newProject({ witness: 'Addis Ababa, EMML 1939', section: 'ff. 162r-168r', language: 'Ge’ez' });
	const next = T3ED.setupOrient(p, { standards: 'Diplomatic transcription; literal translation.' });
	assert.equal(p.phases.orient.status, 'approved');
	assert.equal(next, 'plan');
	assert.match(p.identification, /EMML 1939/);
	assert.equal(p.standards, 'Diplomatic transcription; literal translation.');
});

test('project setup from a description carries the model’s identification and requests', () => {
	const p = T3ED.newProject({ witness: 'EMML 1939', section: 'f. 162r' });
	const sg = T3ED.parseSuggestion(JSON.stringify({ scope: 'full', witness: 'EMML 1939', section: 'f. 162r',
		identification: { witness_shelfmark: { value: 'EMML 1939', confidence: 'medium', verify: true }, unknowns: { value: [], confidence: '', verify: false } },
		standards: 'Keep the scribe’s spelling.', requests: [{ id: 'Q1', kind: 'image', need: 'images of ff. 162r-168r', why: 'to transcribe' }] }), T3ED.SCOPES, T3ED.OPTIONAL);
	T3ED.setupOrient(p, { identification: sg.identification, standards: sg.standards, requests: sg.requests, model: 'm' });
	assert.equal(p.phases.orient.status, 'approved');
	assert.equal(p.requests.length, 1);
	assert.match(p.identification, /witness_shelfmark/);
});

test('Schema: elements in the wrong module are moved to their own by rule', () => {
	const odd = '<schemaSpec ident="x">\n  <moduleRef key="tei"/>\n  <moduleRef key="core" include="p hi"/>\n  <moduleRef key="header" include="teiHeader author editor"/>\n  <moduleRef key="figures" include="figure facsimile surface"/>\n</schemaSpec>';
	const fixed = T3ED.fixOddModules(odd);
	assert.match(fixed, /key="core" include="p hi author editor"/);
	assert.match(fixed, /key="header" include="teiHeader"/);
	assert.match(fixed, /key="figures" include="figure"/);
	assert.match(fixed, /<moduleRef key="transcr" include="facsimile surface"\/>/);
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	assert.equal(T3ED.oddModuleProblems(p, fixed).wrong.length, 0);
	const prompt = T3ED.promptToText(T3ED.buildPrompt(p, 'odd', skill, {}));
	assert.match(prompt, /- transcr: facsimile/);
});

test('Schema as a phase document: tagsDecl goes in the header, remarks come out of schemaSpec', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const work = '<schemaSpec ident="x" start="TEI"><remarks><p>Kept small.</p></remarks><moduleRef key="tei"/></schemaSpec>\n<tagsDecl><rendition scheme="css" selector="gap">color:#555</rendition></tagsDecl>';
	const doc = T3ED.phaseTEI(p, 'odd', work);
	assert.match(doc, /<\/fileDesc><encodingDesc><tagsDecl>/);
	assert.doesNotMatch(doc.split('<text>')[1], /tagsDecl|remarks/);
	assert.match(doc, /<body><div><p>Kept small.<\/p><schemaSpec/);
	assert.ok(T3ED.renditions(work).length === 1);
});

test('Schema as a phase document: bare <p> in schemaSpec hoisted and stray teiHeader unwrapped', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const withP = '<schemaSpec ident="x" start="TEI"><p>Rationale.</p><moduleRef key="tei"/><elementSpec ident="gap" mode="change"><remarks><p>Keep inside elementSpec.</p></remarks></elementSpec></schemaSpec>';
	const docP = T3ED.phaseTEI(p, 'odd', withP);
	assert.match(docP, /<body><div><p>Rationale.<\/p><schemaSpec/);
	assert.match(docP, /<elementSpec ident="gap" mode="change"><remarks><p>Keep inside elementSpec.<\/p><\/remarks><\/elementSpec>/);

	const wrapped = '<teiHeader><encodingDesc><schemaSpec ident="x" start="TEI"><moduleRef key="tei"/></schemaSpec></encodingDesc><tagsDecl><rendition scheme="css" selector="gap">color:#555</rendition></tagsDecl></teiHeader>';
	const docW = T3ED.phaseTEI(p, 'odd', wrapped);
	assert.match(docW, /<\/fileDesc><encodingDesc><tagsDecl>/);
	assert.doesNotMatch(docW.split('<text>')[1], /teiHeader|encodingDesc|tagsDecl/);
	assert.match(docW, /<body><div><schemaSpec/);
});

test('a page whose every line is a <gap> is an error; a page with text is not', () => {
	const p = T3ED.newProject({ witness: 'EMML 1939', section: 'fols. 162r–163r' });
	const gaps = Array.from({ length: 4 }, (_, i) => `<lb n="${i + 1}"/><gap reason="illegible"/>`).join('');
	const work = `<pb n="162r"/><ab>${gaps}</ab><pb n="162v"/><ab><lb n="1"/>ወአሜሃ<lb n="2"/><gap reason="illegible"/><lb n="3"/>ሞተ</ab>`;
	const c = T3ED.check(p, 'transcribe', { WORK: work, STATUS: 'done' }).find(x => x.code === 'page_all_gap');
	assert.ok(c && c.level === 'error', JSON.stringify(c));
	assert.match(c.msg, /162r/);
	assert.doesNotMatch(c.msg, /162v/);
});

test('Walkthrough fixes: entities phaseTEI standOff, syncWordAttrs, and ODD module fixes', () => {
	const p = T3ED.newProject({ witness: 'Zweig MS 169', section: 'f. 1r' });
	const entWork = '<div type="edition"><ab n="1"><persName ref="#louis"><w xml:id="w1" lemma="old" pos="PROPN" msd="Number=Sing">Louis</w></persName></ab></div><listPerson><person xml:id="louis"><persName>Louis XVI</persName></person></listPerson><listPlace><place xml:id="paris"><placeName>Paris</placeName></place></listPlace>';
	const doc = T3ED.phaseTEI(p, 'entities', entWork);
	assert.match(doc, /<\/teiHeader>\n<standOff><listPerson>[\s\S]*<\/listPlace><\/standOff>\n<text>/);
	assert.doesNotMatch(doc.split('<text>')[1], /<listPerson|<listPlace/);

	const annWork = '<div type="edition"><ab n="1"><w xml:id="w1" lemma="Louis" pos="PROPN" msd="Gender=Masc|Number=Sing">Louis</w></ab></div>';
	const synced = T3ED.syncWordAttrs(annWork, entWork);
	assert.equal(synced.updated, 1);
	assert.match(synced.xml, /lemma="Louis"/);
	assert.match(synced.xml, /msd="Gender=Masc\|Number=Sing"/);

	const badOdd = '<schemaSpec ident="x"><moduleRef key="msdescription" include="msDesc idno refsDecl schemaRef"/><moduleRef key="linking" include="ab quote"/></schemaSpec>';
	const fixed = T3ED.fixOddModules(badOdd);
	assert.match(fixed, /<moduleRef key="header" include="idno refsDecl schemaRef"\/>/);
	assert.match(fixed, /<moduleRef key="core" include="quote"\/>/);
});

test('pdf-tei-editor improvements: per-unit review status and gold-standard JSONL export', () => {
	const p = T3ED.newProject({ witness: 'MS A', section: 'f. 1r', title: 'Gold Test' });
	const r1 = T3ED.setUnitReview(p, 'transcribe', '1:1', 'ok', 'Verified', 'Ken');
	assert.equal(r1.status, 'ok');
	T3ED.setUnitReview(p, 'transcribe', '1:2', 'fix', 'Check abbreviation', 'Ken');
	assert.equal(p.phases.transcribe.unitReviews['1:2'].note, 'Check abbreviation');
	T3ED.setUnitReview(p, 'transcribe', '1:1', '');
	assert.equal(p.phases.transcribe.unitReviews['1:1'], undefined);

	p.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<ab n="1:1">alpha</ab>' } };
	p.phases.translate = { status: 'approved', cycles: [], approved: { WORK: '<ab n="1:1">beginning</ab>' } };
	const jsonl = T3ED.exportGoldJSONL(p).split('\n').map(JSON.parse);
	assert.equal(jsonl.length, 1);
	assert.equal(jsonl[0].unit, '1:1');
	assert.match(jsonl[0].diplomatic, /alpha/);
	assert.match(jsonl[0].translation, /beginning/);
});

test('upgrade reconciles stale project.current without clobbering active phases', () => {
	const p = T3ED.newProject({ witness: 'W', section: 's' });
	for (const s of T3ED.STAGES) p.phases[s] = { status: s === 'layout' ? 'skipped' : 'approved', cycles: [], approved: { STATUS: 'done' } };
	p.current = 'annotate';
	T3ED.upgrade(p);
	assert.equal(p.current, null);

	p.phases.commentary.status = 'pending';
	p.current = 'annotate';
	T3ED.upgrade(p);
	assert.equal(p.current, 'commentary');

	p.phases.plan.status = 'active';
	p.current = 'plan';
	T3ED.upgrade(p);
	assert.equal(p.current, 'plan');
});

test('readTEI unwraps single untyped body div and preserves xml:lang on transcribe, normalize, and translate', () => {
	const trXml = '<?xml version="1.0"?><TEI xmlns="http://www.tei-c.org/ns/1.0"><text xml:lang="en"><body><div><p><s>Hello.</s></p></div></body></text></TEI>';
	const trParts = T3ED.readTEI(trXml, { sourceLang: 'French', targetLang: 'English' });
	assert.equal(trParts.translate, '<div type="translation" xml:lang="en"><p><s>Hello.</s></p></div>');
	assert.equal(trParts.normalize, undefined);

	const diplXml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text xml:lang="fr"><body><div><p><lb n="1"/>Bonjour.</p></div></body></text></TEI>';
	const diplParts = T3ED.readTEI(diplXml, { sourceLang: 'French', targetLang: 'English' });
	assert.equal(diplParts.transcribe, '<div type="edition" subtype="diplomatic" xml:lang="fr"><p><lb n="1"/>Bonjour.</p></div>');

	const normXml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body><div xml:lang="fr"><p>Bonjour.</p></div></body></text></TEI>';
	const normParts = T3ED.readTEI(normXml, { sourceLang: 'French', targetLang: 'English' });
	assert.equal(normParts.normalize, '<div type="edition" subtype="normalized" xml:lang="fr"><p>Bonjour.</p></div>');
});

test('alignmentHub writes Clear\'s AlignmentHub (Scripture Burrito) alignment with BCVWP token ids', () => {
	const P = JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8'));
	const h = T3ED.alignmentHub(P, { book: 'ISA' });
	const a = JSON.parse(h.alignment);
	assert.equal(a.documents[0].scheme, 'BCVWP');
	assert.deepEqual(a.roles, ['source', 'target']);
	const r = a.records[0];
	assert.deepEqual(r.source, ['230010160011']);
	assert.equal(r.meta.id, '23001016.1');
	const src = new Set(h.source.trim().split('\n').slice(1).map(l => l.split('\t')[0]));
	const tgt = new Set(h.target.trim().split('\n').slice(1).map(l => l.split('\t')[0]));
	assert.ok(a.records.every(x => x.source.every(i => src.has(i)) && x.target.every(i => tgt.has(i))), 'every record points at tokens in the TSVs');
	assert.match(T3ED.alignmentHub(P).alignment, /"scheme": "THREAD3"/, 'no book: unit-based ids');
});
