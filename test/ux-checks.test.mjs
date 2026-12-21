/*
	Fixes from a user walkthrough: scope from
	the description, per-block diffs between cycles, line counts in Layout's
	NOTES, msIdentifier notes, deferrals recorded on approval, the end list
	of what is still to verify, and the materials inventory in prompts.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

test('scopeFromText reads the scope the editor describes', () => {
	assert.equal(T3ED.scopeFromText('A diplomatic transcription of the recto only'), 'diplomatic');
	assert.equal(T3ED.scopeFromText('a critical edition with apparatus'), 'critical');
	assert.equal(T3ED.scopeFromText('nothing in particular'), null);
});

test('blockChanges reports what changed in each block', () => {
	const ch = T3ED.blockChanges({ WORK: '<ab>a</ab>', NOTES: 'same' }, { WORK: '<ab>b</ab>', NOTES: 'same', DECISIONS: 'new' });
	const w = ch.find(c => c.block === 'WORK');
	assert.ok(w.lines.includes('- a') || w.lines.some(l => /^- .*a/.test(l)), JSON.stringify(w));
	assert.ok(w.lines.some(l => /^\+ .*b/.test(l)));
	assert.equal(ch.find(c => c.block === 'DECISIONS').summary, 'new');
	assert.equal(ch.find(c => c.block === 'NOTES'), undefined);
});

test('line counts written in Layout NOTES pass line_measure', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const cs = T3ED.check(p, 'layout', { WORK: '<layout columns="1"/>', NOTES: 'Line count: p. 1 = 13', STATUS: 'done' });
	const lm = cs.find(c => c.code === 'line_measure');
	assert.ok(lm, JSON.stringify(cs.map(c => c.code)));
	assert.equal(lm.level, 'ok');
	assert.match(lm.msg, /1: 13/);
});

test('a note inside msIdentifier is an error', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const w = '<msDesc><msIdentifier><institution>X</institution><idno>1</idno><note>settlement unknown</note></msIdentifier></msDesc>';
	const cs = T3ED.check(p, 'catalogue', { WORK: w, STATUS: 'done' });
	assert.ok(cs.some(c => c.code === 'msid_note' && c.level === 'error'), JSON.stringify(cs.map(c => c.code)));
});

test('approving with a ticked warning records it as deferred, and the end list shows it', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const c = T3ED.startCycle(p, 'orient', '');
	T3ED.receiveDraft(p, 'orient', c, '=== WORK ===\nx\n=== IDENTIFICATION ===\n{"date":{"value":"1850","confidence":"low","verify":true}}\n=== REQUESTS ===\n[{"need":"the catalogue record"}]\n');
	const cyc = p.phases.orient.cycles.at(-1);
	const sh = T3ED.approvalSheet(p, 'orient', T3ED.check(p, 'orient', cyc.curated), {});
	cyc.acks = {}; sh.warnings.forEach(w => { cyc.acks[w.key] = 'now'; });
	assert.match(sh.warnings.find(w => w.code === 'unverified').msg, /^1 identification claim/);
	T3ED.approve(p, 'orient');
	assert.ok(p.phases.orient.deferred.some(d => d.code === 'request'), JSON.stringify(p.phases.orient.deferred));
	assert.deepEqual(T3ED.unverifiedClaims(p.identification), ['date']);
	const open = T3ED.openClaims(p);
	assert.ok(open.some(o => o.msg === 'Unverified claim: date'));
	assert.ok(open.some(o => o.stage === 'orient' && /Q1/.test(o.msg)));
});

test('the prompt lists delivered images, so the model cannot call one missing', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	T3ED.addMaterial(p, { kind: 'image', label: 'scan', images: [{ name: 'p1.jpg', url: 'http://x/p1.jpg' }, { name: 'p4.jpg', url: 'http://x/p4.jpg' }] });
	const skill = { common: '', stages: Object.fromEntries(T3ED.STAGES.map(s => [s, 'do ' + s])) };
	const txt = T3ED.promptToText(T3ED.buildPrompt(p, 'orient', skill, {}));
	assert.match(txt, /Delivered with this prompt: R1 \(2 images: p1\.jpg, p4\.jpg\)/);
	assert.match(txt, /do not say one was not delivered/);
});

test('Plan NOTES silent on a claim to verify is flagged (item 39)', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.identification = '{"date":{"value":"1850","verify":true},"place":{"value":"Boston","verify":true}}';
	const cs = T3ED.check(p, 'plan', { BRIEFS: '{}', NOTES: 'date: the sheet gives 1850 (R1).', STATUS: 'done' });
	const w = cs.find(c => c.code === 'claim_evidence');
	assert.ok(w, JSON.stringify(cs.map(c => c.code)));
	assert.match(w.msg, /place/);
	assert.doesNotMatch(w.msg, /date/);
});

test('a language the identification does not give is flagged (item 47)', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	p.identification = '{"language":{"value":"English","verify":false}}';
	const cs = T3ED.check(p, 'layout', { WORK: '<layout columns="1"/>', NOTES: 'A single column of Latin cursive.', STATUS: 'done' });
	assert.match(cs.find(c => c.code === 'language_conflict').msg, /Latin/);
	const ok = T3ED.check(p, 'layout', { WORK: '<layout columns="1"/>', NOTES: 'A single column of English cursive.', STATUS: 'done' });
	assert.equal(ok.find(c => c.code === 'language_conflict'), undefined);
});

test('a numeral run into a fraction or word is flagged in Transcribe (item 55)', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const cs = T3ED.check(p, 'transcribe', { WORK: '<ab><lb n="1"/>91/2 pint Brandy <lb n="2"/>9 1/2 pint rum</ab>', STATUS: 'done' });
	const w = cs.find(c => c.code === 'spacing');
	assert.ok(w, JSON.stringify(cs.map(c => c.code)));
	assert.match(w.msg, /91\/2/);
	assert.doesNotMatch(w.msg, /9 1\/2,/);
});

test('wrapBareText wraps loose text in element-only elements and leaves children (item 68)', () => {
	const out = T3ED.wrapBareText('<msItem>Recipe book <title>Receipts</title> later</msItem><physDesc><objectDesc>paper</objectDesc></physDesc>');
	assert.equal(out, '<msItem><p>Recipe book</p> <title>Receipts</title> <p>later</p></msItem><physDesc><objectDesc><p>paper</p></objectDesc></physDesc>');
	assert.deepEqual(T3ED.textInElementOnly(out), []);
});

test('a tag closed out of order names the open element (item 76)', () => {
	const msg = T3ED.checkXML('<p>a <unclear>b</p></unclear>');
	assert.match(msg, /<\/p> on line 1 comes while <unclear> .* is still open: close <\/unclear> first/);
	assert.match(T3ED.tagOrder('<div><p>x</p>'), /<div> opened on line 1 is never closed/);
});

test('wrong-module elements are listed as moves to make in one redraft (item 67)', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const odd = '<schemaSpec ident="x"><moduleRef key="tei"/><moduleRef key="msdescription" include="msDesc handNote graphic"/><moduleRef key="core" include="p name date"/></schemaSpec>';
	const w = T3ED.check(p, 'odd', { WORK: odd, STATUS: 'done' }).find(c => c.code === 'odd_modules');
	assert.ok(w);
	assert.match(w.msg, /Move all \d+ in one redraft, naming each: .*handNote from moduleRef key="\w+" to moduleRef key="header"/);
});

test('Collate with one witness says there is nothing to compare (item 73)', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const cs = T3ED.check(p, 'collate', { WORK: '<listWit><witness xml:id="A"/></listWit>', STATUS: 'done' });
	assert.ok(cs.some(c => c.code === 'single_witness'), JSON.stringify(cs.map(c => c.code)));
});

test('head inside ab is flagged (item 70), and Assemble needs its header elements in the schema (item 75)', () => {
	const p = T3ED.newProject({ witness: 'w', section: 's' });
	const cs = T3ED.check(p, 'transcribe', { WORK: '<ab><head>Receipts</head><lb n="1"/>x</ab>', STATUS: 'done' });
	const mis = cs.find(c => c.code === 'misplaced');
	assert.match(mis.msg, /<head> inside <ab>: put the heading before/);
	assert.deepEqual(T3ED.misplacedElements('<ab>x<choice><orig>a</orig></choice></ab><p>y</p>'), []);
	assert.deepEqual(T3ED.misplacedElements('<p>a<p>b</p></p>').map(x => x.parent + '>' + x.child), ['p>p']);
	for (const e of ['schemaRef', 'editorialDecl', 'refsDecl', 'language', 'listBibl', 'bibl']) assert.ok(T3ED.NEEDS.assemble.split(' ').includes(e), e);
});
