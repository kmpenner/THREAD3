/* Readers' suggestions (js/edition/suggestions.js, js/publish/suggest.js): read from issues, applied only where certain, credited. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis; globalThis.XMLSerializer = XMLSerializer;
globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;
const sample = () => T3ED.upgrade(JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8')));
const issue = (o, number = 7) => ({ number, created_at: '2026-12-22T00:00:00Z', user: { login: 'mary-r' }, body: Object.entries({ Kind: 'A correction to the text', Place: 'Isa.1.16b', Text: 'Text', ...o }).map(([k, v]) => `### ${k}\r\n\r\n${v}`).join('\r\n\r\n') });
const sug = (o, n) => Object.assign(T3ED.readSuggestion(issue(o, n)), { repo: 'me/ed', url: 'https://github.com/me/ed/issues/' + (n || 7) });
const mini = (work, layer) => {
	const p = T3ED.newProject({ witness: 'W', section: 's', title: 'T' });
	Object.assign(p.phases.normalize, { status: 'approved', approved: { WORK: `<div type="edition" subtype="normalized">${work}</div>` } });
	return p;
};
const edit = (work, current, proposed, place = '1') => T3ED.suggestionEdit(mini(work), sug({ Place: place, 'Current reading': current, 'Proposed reading': proposed }), 'normalize');
const out = r => r.why || r.work.replace(/^<div[^>]*>|<\/div>$/g, '');

test('an issue is read back, and anything else is ignored', () => {
	const s = sug({ 'Current reading': 'a b', 'Proposed reading': 'a c', Reason: '_No response_', 'Credit as': 'Mary  R.' });
	assert.deepEqual([s.kind, s.place, s.layer, s.current, s.proposed, s.reason, s.name, s.login], ['correction', 'Isa.1.16b', 'text', 'a b', 'a c', '', 'Mary R.', 'mary-r']);
	assert.equal(T3ED.readSuggestion({ number: 1, body: 'It is broken' }), null);
	assert.equal(T3ED.readSuggestion({ ...issue({ 'Current reading': 'a', 'Proposed reading': 'b' }), pull_request: {} }), null);
	assert.equal(T3ED.readSuggestion({ ...issue({ 'Current reading': 'a', 'Proposed reading': 'b' }), number: '1"><img>' }), null);
	assert.equal(sug({ Information: 'folio 3 is missing' }).kind, 'information');
});

test('a change is made only where the words are certain and no markup has to change', () => {
	assert.equal(out(edit('<ab n="1">one two three</ab><ab n="2">two</ab>', 'one two three', 'one too three')), '<ab n="1">one too three</ab><ab n="2">two</ab>');
	assert.equal(out(edit('<ab n="1"><w lemma="x">two</w> <w>three</w></ab>', 'two', 'too')), '<ab n="1"><w lemma="x">too</w> <w>three</w></ab>');
	assert.equal(out(edit('<ab n="1">a b a</ab>', 'a b a', 'a b c')), '<ab n="1">a b c</ab>', 'the second a');
	assert.match(out(edit('<ab n="1">a b a</ab>', 'a', 'c')), /more than once/);
	assert.equal(out(edit('<ab n="1">a b</ab>', 'a b', 'a new b')), '<ab n="1">a new b</ab>');
	assert.equal(out(edit('<ab n="1">a new b</ab>', 'a new b', 'a b')), '<ab n="1">a b</ab>');
	assert.match(out(edit('<ab n="1"><w>a</w> <w>b</w></ab>', 'a b', 'a new b')), /crosses markup/);
	assert.match(out(edit('<ab n="1"><w>a</w> <w>b</w></ab>', 'a b', 'a')), /crosses markup/);
	assert.equal(out(edit('<ab n="1">A<hi>P</hi>PLE pie</ab>', 'APPLE', 'APPLY')), '<ab n="1">A<hi>P</hi>PLY pie</ab>');
	assert.match(out(edit('<ab n="1">one</ab>', 'uno', 'one')), /not found/);
	assert.match(out(edit('<ab n="1">one</ab>', 'one', 'two', '9')), /“9” was not found/);
	assert.equal(out(edit('<ab n="1">x &amp; y<note>y</note></ab>', 'x & y', 'x & <b>"z"</b>')).includes('<b>'), false, 'a suggestion cannot add markup');
	assert.equal(out(edit('<ab><milestone unit="verse" n="1"/>a b <milestone unit="verse" n="2"/>a</ab>', 'a', 'c')), '<ab><milestone unit="verse" n="1"/>c b <milestone unit="verse" n="2"/>a</ab>');
	assert.equal(out(edit('<ab n="1"><choice><abbr>ab</abbr><expan>about</expan></choice> ab</ab>', 'about ab', 'about it')), '<ab n="1"><choice><abbr>ab</abbr><expan>about</expan></choice> it</ab>');
});

test('accepted on the sample: the published text changes, the phase reopens, and the reader is credited', () => {
	const p = sample(), s = sug({ 'Current reading': 'παύσασθε', 'Proposed reading': 'παύσασθαι', 'Credit as': 'Mary <b>' });
	const stage = T3ED.suggestionStages(p, s)[0];
	assert.equal(stage, 'entities', 'the phase the edition takes its text from');
	assert.deepEqual(T3ED.acceptSuggestion(p, s, {}), { stage });
	const ph = p.phases[stage], c = ph.cycles.at(-1);
	assert.equal(ph.status, 'active');
	assert.match(c.curated.WORK, />παύσασθαι</);
	assert.match(c.by + c.feedback, /Mary <b> \(@mary-r\).*issue 7/s);
	assert.equal(T3ED.suggestionDone(p, s).status, 'accepted');
	Object.assign(ph, { status: 'approved', approved: c.curated });
	p.phases.assemble.status = 'approved';
	const x = T3ED.edition(p);
	assert.match(x, /παύσασθαι/);
	assert.match(x, /<respStmt><resp>Suggestions accepted \(Isa\.1\.16b\)<\/resp><name ref="https:\/\/github\.com\/mary-r">Mary &lt;b&gt;<\/name><\/respStmt>/);
	for (const [Text, st] of [['Transcription', 'reread'], ['Translation', 'translate']]) assert.equal(T3ED.suggestionStages(sample(), sug({ Text, 'Current reading': 'a', 'Proposed reading': 'b' }))[0], st);
});

test('information becomes a material, and a declined suggestion credits nobody', () => {
	const p = sample(), n = p.materials.length;
	const r = T3ED.acceptSuggestion(p, sug({ Kind: 'What a page image contains', Place: 'p. 176', Information: 'Isa 1:24b-31' }, 8));
	assert.equal(p.materials.length, n + 1);
	assert.match(p.materials.at(-1).text, /Isa 1:24b-31/); assert.equal(p.materials.at(-1).id, r.material);
	const q = sample(); T3ED.declineSuggestion(q, sug({ 'Current reading': 'a', 'Proposed reading': 'b' }));
	assert.equal(T3ED.suggestionResp(q), '');
	T3ED.mergeProject(q, p);
	assert.deepEqual(q.contributions.map(c => c.issue), [7, 8]);
});

test('open suggestions are read, without the token when it does not cover issues', async () => {
	const seen = [], list = [issue({ 'Current reading': 'a', 'Proposed reading': 'b' }), { number: 9, body: 'hello' }];
	const fetch = async (url, init) => { seen.push(!!init.headers.Authorization); return init.headers.Authorization ? { ok: false, status: 403, json: async () => ({}) } : { ok: true, status: 200, json: async () => list }; };
	const got = await T3ED.ghSuggestions({ repo: 'me/ed', token: 'tok', fetch });
	assert.deepEqual(got.map(s => s.url), ['https://github.com/me/ed/issues/7']);
	assert.deepEqual(seen, [true, false]);
	await assert.rejects(T3ED.ghSuggestions({ repo: 'me/ed', fetch: async () => ({ ok: false, status: 410, json: async () => ({}) }) }), /switched off/);
});

test('the published page invites suggestions only when asked, never in print, and safely', () => {
	const p = sample(), xml = T3ED.publication(p).xml;
	assert.equal(p.suggestTo, 'kmpenner/THREAD3', 'the sample invites suggestions');
	delete p.suggestTo;
	assert.doesNotMatch(T3PUB.html(xml, { project: p }), /sugForm/);
	p.suggestTo = 'me/ed';
	assert.match(T3PUB.html(xml, { project: p }), /"repo":"me\/ed"/);
	assert.doesNotMatch(T3PUB.html(xml, { project: p, medium: 'print' }), /sugForm/);
	assert.equal(T3PUB.suggestScript('x"/><script>', 'T'), '');
	assert.equal(T3PUB.suggestScript('me/ed', '</script><img>').match(/<\/script>/g).length, 1);
});
