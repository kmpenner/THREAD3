/*
	Fixes from a user walkthrough: gate messages that misled.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
import { ROOT } from './scripts.mjs';
globalThis.DOMParser = class { parseFromString(s, t) { return new XDOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));

const proj = () => ({ phases: {}, materials: [], requests: [], identification: JSON.stringify({ language: 'French' }) });

test('formats_dropped says what is offered and what to add', () => {
	const cs = T3ED.check(proj(), 'publish', { STATUS: 'done', WORK: '<front/>', SETTINGS: '{"formats":["html"]}' });
	const f = cs.find(c => c.code === 'formats_dropped');
	assert.match(f.msg, /^The settings offer 1 of the \d+ formats \(html\)\. Add /);
});

test('"Latin roman/italic types" is a typeface, not a language claim', () => {
	const cs = T3ED.check(proj(), 'transcribe', { STATUS: 'done', WORK: '<ab>x</ab>', NOTES: 'Set in Latin roman/italic types.' });
	assert.ok(!cs.some(c => c.code === 'language_conflict'));
	const cs2 = T3ED.check(proj(), 'transcribe', { STATUS: 'done', WORK: '<ab>x</ab>', NOTES: 'The text is in Latin.' });
	assert.ok(cs2.some(c => c.code === 'language_conflict'));
});

test('a one-witness Collate gives one not-applicable message, not two', () => {
	const cs = T3ED.check(proj(), 'collate', { STATUS: 'not_applicable', WORK: '<listWit><witness xml:id="this">Print</witness></listWit>' });
	assert.equal(cs.filter(c => c.code === 'not_applicable').length, 1);
	assert.match(cs.find(c => c.code === 'not_applicable').msg, /one witness/);
	assert.ok(!cs.some(c => c.code === 'single_witness'));
});

test('integrity helpers: brackets, hyphen splits, long s, label echoes, copied columns', () => {
	assert.deepEqual(T3ED.bracketTokens('<w>[illegible]</w><w>ok</w>'), ['[illegible]']);
	assert.deepEqual(T3ED.hyphenSplits('<w>Hali-</w><lb/><w>fax</w>'), ['Hali-fax']);
	const ls = T3ED.longS('<choice><orig>ſo</orig><reg>ſo</reg></choice> <w>ſaid</w>');
	assert.deepEqual(ls.inReg, ['ſo']); assert.deepEqual(ls.outside, ['ſaid']);
	assert.deepEqual(T3ED.labelEchoes('<teiHeader><title>Title</title><author>Cope</author></teiHeader>'), ['<title>Title']);
	assert.deepEqual(T3ED.labelEchoes('<teiHeader><respStmt><resp>Editor</resp><name>Editor</name></respStmt></teiHeader>'), ['Editor: Editor']);
	assert.deepEqual(T3ED.labelEchoes('<teiHeader><respStmt><resp>Translator</resp><persName>translator</persName></respStmt></teiHeader>'), ['Translator: translator']);
	const t = 'the king of the realm sent word to all the people of the town at once';
	assert.ok(T3ED.copiedShare(t, t) >= 0.3);
	assert.equal(T3ED.copiedShare(t, 'nothing alike here at all in any way whatsoever, truly'), 0);
});

test('a layer that drops words from the layer below is an error', () => {
	const r = T3ED.layerLoss('<w>a</w><w>b</w>', '<w>a</w><w>b</w><w>c</w>', 'w');
	assert.deepEqual(r.lost, ['c']);
});

test('the prompt lists approved xml:ids and the well-formedness rule', () => {
	const P = T3ED.newProject({ title: 't' });
	P.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<ab xml:id="en.1">x</ab><ab xml:id="en.2">y</ab>', STATUS: 'done' } };
	const p = T3ED.promptToText(T3ED.buildPrompt(P, 'parallels', { common: '', stages: { parallels: 'go' } }));
	assert.match(p, /en\.1 en\.2/);
	assert.match(p, /Every element you open in WORK must be closed/);
});

test('plainError explains OpenRouter 402 credit cap as possibly the key limit', () => {
	const msg = T3ED.plainError(Object.assign(new Error('This request requires more credits, or fewer max_tokens.'), { status: 402 }));
	assert.match(msg, /API key's own spending cap/i);
});

test('freshChecks re-runs when saved checksKey is from an older deploy', () => {
	const P = T3ED.newProject({ title: 't' });
	const cyc = { curated: { STATUS: 'done', WORK: '<ab><pb n="162r"/><lb n="1"/><gap reason="illegible"/><lb n="2"/><gap reason="illegible"/><lb n="3"/><gap reason="illegible"/></ab>' }, checks: [{ level: 'ok', code: 'old', msg: 'stale' }], checksKey: 'old-deploy-key' };
	T3ED.freshChecks(P, 'transcribe', cyc);
	assert.ok(!cyc.checks.some(c => c.code === 'old'));
	assert.ok(cyc.checks.some(c => c.code === 'page_all_gap'));
	assert.notEqual(cyc.checksKey, 'old-deploy-key');
});

test('reread warns when blind reading and transcription share almost no text', () => {
	const T3TOOLS = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-tools.js'));
	const P = T3ED.newProject({ title: 't' });
	P.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<ab><lb n="1"/>alpha beta gamma delta epsilon zeta eta</ab>', STATUS: 'done' } };
	P.phases.reread = { status: 'active', cycles: [{ independent: '=== WORK ===\n<ab><lb n="1"/>completely different unrelated text here now</ab>' }] };
	const out = [];
	T3TOOLS.checks(P, 'reread', { WORK: '<ab><lb n="1"/>alpha</ab>', DECISIONS: '' }, (level, code, msg) => out.push({ level, code, msg }));
	assert.ok(out.some(c => c.code === 'blind_divergent' && c.level === 'warn'));
});

test('missing_units accepts <seg n> units, not only <ab n>', () => {
	const P = T3ED.newProject({ title: 't' });
	P.phases.normalize = { status: 'approved', cycles: [], approved: { WORK: '<div><ab n="1">a</ab><ab n="2">b</ab></div>', STATUS: 'done' } };
	const kept = T3ED.check(P, 'entities', { STATUS: 'done', WORK: '<div><seg n="1">a</seg><seg n="2">b</seg></div>' });
	assert.ok(!kept.some(c => c.code === 'missing_units'), 'seg units must count as the same units: ' + JSON.stringify(kept.filter(c => c.level === 'error')));
	const dropped = T3ED.check(P, 'entities', { STATUS: 'done', WORK: '<div><seg n="1">a</seg></div>' });
	assert.ok(dropped.some(c => c.code === 'missing_units' && /2/.test(c.msg)), 'a genuinely dropped unit is still reported');
});

