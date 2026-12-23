/* The published search page in the reader's browser: phrases, left-out words, links, and what it says when little or nothing is found. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T3PUB = require(path.resolve('js/thread3-publish.js'));
const v = (id, text, trans, msd) => `<div class="v col-norm" id="${id}" lang="grc"><span class="vn">${id}</span>${text}</div><div class="v col-trans">${trans}</div>`;
const PAGE = '<title>T</title>'
	+ v('1', 'ἐν ἀρχῇ ἦν ὁ <span class="w" data-lemma="λόγος">λόγος</span>,', 'In the beginning was the word')
	+ v('2', 'ἦν ἐν οἴκῳ', 'the beginning, in a house')
	+ v('3', 'εἶπεν <span class="w" data-lemma="λόγος">λόγον</span> καὶ ἀρχήν', 'he spoke swordplay');

function open(search = '', page = PAGE) {
	const s = T3PUB.searchPage(page, {}), els = {}, state = { url: null };
	const el = (id, value) => (els[id] = { value, innerHTML: '', textContent: '', hidden: false, on: {}, addEventListener(ev, fn) { this.on[ev] = fn; }, querySelectorAll: () => [], getAttribute: () => null });
	el('q', ''); el('mode', 'contains').options = ['contains', 'starts', 'ends', 'exact'].map(value => ({ value }));
	el('combine', 'all').options = [{ value: 'all' }, { value: 'any' }];
	for (const id of ['hits', 'count', 'why', 'tools', 'copy', 'csv', 'copied', 'facets']) el(id);
	els.idx = { textContent: /id="idx">([\s\S]*?)<\/script>/.exec(s)[1] };
	class Address extends URL { static createObjectURL(b) { state.csv = b.text(); return 'blob:x'; } static revokeObjectURL() {} }
	vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(s)[1], { URL: Address, Blob, setTimeout: () => 0, document: { getElementById: id => els[id] || null, createElement: () => ({ click() {}, remove() {} }), body: { append() {} } }, location: { search, pathname: '/search.html', href: 'http://e.test/search.html' + search }, history: { replaceState: (a, b, u) => { state.url = u; } } });
	const ids = () => [...els.hits.innerHTML.matchAll(/href="index\.html#([^"]+)"/g)].map(m => m[1]).join();
	return { els, state, ids, page: s, ask(q, mode, combine) { els.q.value = q; els.mode.value = mode || 'contains'; els.combine.value = combine || 'all'; els.q.on.input(); return ids(); } };
}

test('a phrase is found whole and in order, in the text or the translation, accents and punctuation aside', () => {
	const p = open();
	assert.equal(p.ask('"εν αρχη"'), '1');
	assert.match(p.els.hits.innerHTML, /<mark>ἐν<\/mark> <mark>ἀρχῇ<\/mark> ἦν/);
	assert.equal(p.ask('"the beginning"'), '1,2');
	assert.equal(p.ask('“beginning in”'), '2');
	assert.equal(p.ask('«beginning the»'), '');
	assert.equal(p.ask('"en arch*"'), '1');
	assert.equal(p.ask('"the word" αρχη'), '1');
});
test('a minus leaves out a whole word, a form of a lemma, or a phrase', () => {
	const p = open();
	assert.equal(p.ask('the -house'), '1');
	assert.equal(p.ask('αρχη -λογος'), '');
	assert.equal(p.ask('beginning -"in the"'), '2');
	assert.equal(p.ask('beginning -hous'), '1,2');
	assert.equal(p.ask('-λογος'), '2');
	assert.equal(p.ask('-'), '');
});
test('nothing found: each word is counted alone, and what would find something is named', () => {
	const p = open();
	p.ask('house spoke');
	assert.equal(p.els.count.textContent, '0 passages');
	assert.match(p.els.why.textContent, /On its own: “house” 1, “spoke” 1\./);
	assert.match(p.els.why.textContent, /Without “house”: 1 passage\./);
	p.ask('"beginning the"');
	assert.match(p.els.why.textContent, /With the words of the phrase in any order: 2 passages\./);
	p.ask('begin', 'exact');
	assert.match(p.els.why.textContent, /With “contains” instead: 2 passages\./);
	p.ask('"no such"');
	assert.match(p.els.why.textContent, /^No passage has this phrase, or all its words in another order\.$/);
	p.ask('zzz');
	assert.match(p.els.why.textContent, /Nothing here has this, even as part of a word/);
	assert.equal(p.els.tools.hidden, true);
});
test('parts of words are said to count when they do', () => {
	const p = open();
	assert.equal(p.ask('word'), '1,3');
	assert.match(p.els.why.textContent, /Parts of words count too: 1 passage has the whole word\./);
	p.ask('house');
	assert.equal(p.els.why.textContent, '');
	assert.equal(p.els.tools.hidden, false);
});
test('the address holds the whole search and brings it back; an old link still works', () => {
	const p = open();
	p.ask('"εν αρχη" house', 'exact', 'any');
	assert.equal(p.state.url, '?q=%22%CE%B5%CE%BD%20%CE%B1%CF%81%CF%87%CE%B7%22%20house&match=exact&any=1');
	const again = open(p.state.url);
	assert.equal(again.ids(), '1,2');
	assert.equal(again.els.mode.value, 'exact');
	assert.equal(open('?q=house').ids(), '2');
	assert.equal(open('?q=100%').els.q.value, '100%');
	const lost = open('?q=house&f=Mood%3Aimperative&match=odd');
	assert.equal(lost.ids(), '2');
	assert.match(lost.els.why.textContent, /This link also asked for Mood: imperative, which this edition does not have\./);
});
test('the table says what no editor has checked, and nothing where the page does not', async () => {
	const rows = async page => { const p = open('?q=house', page); p.els.csv.onclick(); return (await p.state.csv).trim().split('\r\n'); };
	const plain = await rows(PAGE), marked = await rows('<div class="t3-unreviewed" role="note" data-unchecked="translation names">x</div>' + PAGE);
	assert.match(plain[0], /link,review$/);
	assert.match(plain[1], /,http:\/\/e\.test\/index\.html#2,$/);
	assert.match(marked[1], /#2,not checked by an editor: translation$/);
});
