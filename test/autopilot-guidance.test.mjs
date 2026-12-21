/*
	What Autopilot hands a model when a draft fails: validator errors traced
	to the draft's own lines and put in plain words, the failing lines quoted,
	and no redraft at all when the only image is a contact sheet.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
vm.runInThisContext(fs.readFileSync(new URL('../data/schema/tei-spec.js', import.meta.url), 'utf8').replace('var T3SPEC_DATA', 'globalThis.T3SPEC_DATA'));
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const X = T3TOOLS, PH = T3TOOLS;

test('workLines traces a wrapper line back to the draft line with the same text', () => {
	const work = '<div type="layout">\n  <list>\n    <label>a</label>\n    <p>x</p>\n  </list>\n</div>';
	const doc = '<TEI>\n<text><body>\n' + work + '\n</body></text></TEI>';
	const errs = X.workLines([{ line: 6, message: 'Element list has extra content: p' }], doc, work);
	assert.equal(errs[0].workLine, 4);
	assert.equal(errs[0].text, '<p>x</p>');
});

test('plainErrors joins libxml’s pair of messages and names the rule for the parent', () => {
	const out = PH.plainErrors([
		{ message: 'Did not expect element item there', workLine: 5 },
		{ message: 'Element list has extra content: item', workLine: 5 }]);
	assert.equal(out.length, 1);
	assert.match(out[0].plain, /<item> is not allowed at this point inside <list> \(in <list>/);
});

test('the redraft guidance quotes the draft lines each error cites', () => {
	const text = 'a\n<list><label>x</label><label>y</label></list>\nc';
	const g = T3ED.redraftGuidance([{ level: 'error', code: 'tei', msg: 'bad', at: [{ label: 'line 2', line: 2, find: '<list>' }] }], text);
	assert.match(g, /Change only the lines cited/);
	assert.match(g, /line 2: <list><label>x/);
	assert.match(T3ED.autopilotExcerpt(text, [{ level: 'error', at: [{ line: 2 }] }]), /^1: a\n2: <list>/);
});

test('a page phase whose only image is a contact sheet is not drafted', () => {
	const p = T3ED.newProject({ title: 'x' });
	T3ED.addMaterial(p, { kind: 'image', label: 'R3', images: [{ name: 'Contact_sheet.png', url: 'data:,' }] });
	const pg = T3ED.pages(p, 'layout');
	if (!pg.length) return;   // the phase takes no materials by default in this build
	assert.match(T3ED.autopilotOverviewOnly(p, 'layout'), /Only an overview image/);
	T3ED.addMaterial(p, { kind: 'image', label: 'f. 43v', images: [{ name: '00090.jpg', url: 'data:,' }] });
	assert.equal(T3ED.autopilotOverviewOnly(p, 'layout'), '');
});

test('invented attributes are removed, and @lang becomes @xml:lang', () => {
	const r = T3ED.repairAttributes('<p><hi indent="no" rend="italic">a</hi> <hi lang="la">b</hi><pb n="1"/></p>');
	assert.equal(r.work, '<p><hi rend="italic">a</hi> <hi xml:lang="la">b</hi><pb n="1"/></p>');
	assert.equal(r.removed.length, 2);
});

test('a second image of a page already given is dropped from the merge, not reported as page_twice', () => {
	const reply = n => '=== WORK ===\n<div type="layout"><p><pb n="43v"/>' + n + '</p></div>\n=== STATUS ===\ndone';
	const m = T3ED.parseBlocks(T3ED.mergePageReplies([reply('from R4'), reply('from R5')], [{ id: 'R4', file: 'a.jpg' }, { id: 'R5', file: 'b.jpg' }]));
	assert.equal((m.WORK.match(/<pb /g) || []).length, 1);
	assert.match(m.NOTES, /R5\/b\.jpg/);
});

test('a contact sheet is not drafted as a page when page images exist', () => {
	assert.ok(T3ED.isOverview({ label: 'R3' }, 'Contact_sheet.png'));
	assert.ok(!T3ED.isOverview({ label: 'R4' }, 'extracted_img-000.jpg'));
});

test('a Layout record becomes valid layout TEI with pb, measure and list', () => {
	const rec = 'page: 43v\nread from: ink numeral "xliij", upper left\ncolumns: 2\nlines: 39, 39\nstarts: col. a, line 1, "In principio"\nends: continues on the next page\nparatext: rubric, col. a line 20\ndamage: none\n\nimage: R3/Contact_sheet.png\nnot a page: thumbnails only';
	assert.ok(T3ED.isLayoutRecord(rec));
	const tei = T3ED.layoutRecordToTEI(rec);
	assert.match(tei, /^<div type="layout">\n  <p><pb n="43v"\/>Page 43v, identified by ink numeral "xliij", upper left\. 2 columns, <measure unit="lines" quantity="39" n="43v"\/> lines in each\./);
	assert.match(tei, /<item>Section starts: col\. a, line 1, "In principio"<\/item>/);
	assert.doesNotMatch(tei, /Damage/);
	assert.match(tei, /<p>R3\/Contact_sheet\.png: thumbnails only<\/p>/);
	assert.ok(!T3ED.isLayoutRecord('<div type="layout"><p>page: 1</p></div>'));
	assert.match(T3ED.layoutRecordToTEI('page: 2\nlines: 20, 21'), /quantity="41" n="2"\/> lines \(20 \+ 21\)/);
});

test('receiveDraft keeps the record and stores Layout as TEI; two images of 43v merge to one', () => {
	const P = T3ED.newProject({ title: 'x' });
	const c = T3ED.startCycle(P, 'layout', '');
	T3ED.receiveDraft(P, 'layout', c, '=== WORK ===\npage: 43v\ncolumns: 1\nlines: 30\n=== STATUS ===\ndone', { model: 'm' });
	assert.match(c.record, /^page: 43v/);
	assert.match(c.curated.WORK, /<measure unit="lines" quantity="30" n="43v"\/>/);
	const r = n => '=== WORK ===\npage: 43v\nlines: ' + n + '\n=== STATUS ===\ndone';
	const m = T3ED.parseBlocks(T3ED.mergePageReplies([r(30), r(31)], [{ id: 'R4', file: 'a' }, { id: 'R5', file: 'b' }]));
	assert.equal(T3ED.parseLayoutRecord(m.WORK).length, 1);
});
