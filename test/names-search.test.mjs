/* The spellings of a name, searched together: which belong together is what the editors tagged, never a guess from likeness. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js'));
const T3PUB = globalThis.T3PUB = require(path.resolve('js/thread3-publish.js'));

const tei = (abs, lists = '') => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body><div type="edition" xml:lang="en">${abs.map((a, i) => `<ab n="${i + 1}">${a}</ab>`).join('')}</div>${lists}</body></text></TEI>`;
const LISTS = '<listPerson><person xml:id="jos" sameAs="https://www.wikidata.org/wiki/Q1"><persName><forename>Joseph</forename><surname>Miller</surname></persName><persName type="variant">Giuseppe</persName></person>'
	+ '<person xml:id="jon1"><persName>Jon</persName></person><person xml:id="jon2"><persName>Jon</persName></person></listPerson><listPlace><place xml:id="bs"><placeName>Basel</placeName></place></listPlace>';
const A = tei(['<persName ref="#jos">Yosef</persName> came to <placeName ref="#bs">Basle</placeName>', '<persName ref="#jos">Yosēf</persName> and <persName ref="#jon1">Jon</persName>', '<persName ref="#jos">Yosef</persName> met <persName ref="#jon2">Jon</persName>', 'Yosef unmarked, <persName>Yosef</persName> with no entry'], LISTS);
const table = (...xs) => T3PUB.nameTable(xs.map((xml, i) => ({ xml, work: 'W' + i, units: T3PUB.searchIndex(T3PUB.html(xml, {})) })));
const by = (t, name) => t.find(x => x.name === name);

test('spellings are joined by the entry they point to, and only so', () => {
	const t = table(A), j = by(t, 'Joseph Miller');
	assert.deepEqual(j.forms, [['Yosef', 2], ['Yosēf', 1]]);
	assert.deepEqual([j.at, j.also, j.group, j.id], [[0, 1, 2], ['Giuseppe'], 'Persons', 'jos']);
	assert.deepEqual([by(t, 'Basel').group, by(t, 'Basel').forms], ['Places', [['Basle', 1]]]);
	assert.deepEqual([by(t, 'Jon (jon1)').at, by(t, 'Jon (jon2)').at], [[1], [2]]);
	assert.deepEqual([by(t, 'Yosef').ref, by(t, 'Yosef').at], [false, [3]]);
});
test('across works two entries are one only when they share an authority', () => {
	const other = l => tei(['<persName ref="#jos">Ioseph</persName>'], `<listPerson><person xml:id="jos"${l}><persName>Joseph Miller</persName></person></listPerson>`);
	const same = table(A, other(' sameAs="http://www.wikidata.org/entity/Q1"')), not = table(A, other(''));
	assert.deepEqual(by(same, 'Joseph Miller').at, [0, 1, 2, 4]);
	assert.deepEqual(by(same, 'Joseph Miller').forms.map(f => f[0]), ['Yosef', 'Yosēf', 'Ioseph']);
	assert.deepEqual(not.filter(x => x.id === 'jos').map(x => [x.name, x.at]), [['Joseph Miller (W0, jos)', [0, 1, 2]], ['Joseph Miller (W1, jos)', [4]]]);
	const c = T3PUB.corpusFiles({ title: 'C', description: '', works: [{ id: 'a', slug: 'a', title: 'One' }, { id: 'b', slug: 'b', title: 'Two' }] }, { a: { xml: A, opts: {} }, b: { xml: other(' ref="https://wikidata.org/wiki/Q1"'), opts: {} } });
	assert.match(c.find(f => f.name === 'search.html').data, /"forms":\[\["Yosef",2\],\["Yosēf",1\],\["Ioseph",1\]\]/);
});

// the search page run with stand-ins for its elements; the boxes are those it writes itself
function open(search, xml = A) {
	const page = T3PUB.siteFiles(xml, { settings: { title: 'T' } }).find(f => f.name === 'search.html').data, els = {}, un = s => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
	const el = (id, value) => (els[id] = { value, innerHTML: '', textContent: '', on: {}, addEventListener(ev, fn) { this.on[ev] = fn; }, getAttribute: () => null, querySelectorAll: () => [], focus() {} });
	for (const id of ['q', 'hits', 'count', 'why', 'tools', 'facets', 'names']) el(id, '');
	let boxes; els.facets.querySelectorAll = s => { boxes ||= [...els.facets.innerHTML.matchAll(/data-g="([^"]*)" value="([^"]*)"/g)].map(m => ({ g: un(m[1]), value: un(m[2]), checked: false, getAttribute() { return this.g; }, closest: () => null })); return /checked/.test(s) ? boxes.filter(b => b.checked) : boxes; };
	els.idx = { textContent: /id="idx">([\s\S]*?)<\/script>/.exec(page)[1] };
	vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(page)[1], { document: { getElementById: id => els[id] || null }, location: { search, pathname: '/s' }, history: { replaceState: (a, b, u) => { els.url = u; } } });
	return { els, hits: () => (els.hits.innerHTML.match(/<li>/g) || []).length, click: () => els.names.on.click({ target: { closest: () => ({ getAttribute: () => /data-n="(\d+)"/.exec(els.names.innerHTML)[1] }) } }) };
}
test('typing one spelling offers the rest; taking the offer replaces the word and keeps the search', () => {
	// what the reader left out on purpose is not offered back
	assert.equal(open('?q=Yosef%20-basle&match=exact').els.names.innerHTML, '');
	const g = open('?q=Giuseppe%20-basle');
	assert.equal(g.hits(), 0);
	assert.match(g.els.names.innerHTML, /<b>Joseph Miller<\/b> is in passages not found here\. It is tagged in 3 passages: <span class="t">Yosef<\/span> 2, <span class="t">Yosēf<\/span> 1\. <button[^>]*>Find every spelling/);
	g.click();
	assert.equal(g.els.q.value, '-basle');
	assert.equal(g.hits(), 2);
	assert.match(g.els.hits.innerHTML, /<mark>Yosēf<\/mark>/);
	assert.match(g.els.names.innerHTML, /<b>Joseph Miller<\/b> in the text: [\s\S]*<a href="https:\/\/www\.wikidata\.org\/wiki\/Q1">wikidata\.org Q1<\/a>/);
	assert.equal(g.els.url, '?q=-basle&f=Persons%3AJoseph%20Miller');
	assert.equal(open(g.els.url).hits(), 2);
});
test('a name in a marginal note is shown there', () => {
	const p = open('?name=jos', tei(['he came<note place="margin-left"><persName ref="#jos">Iosephus</persName></note>'], LISTS));
	assert.equal(p.hits(), 1);
	assert.match(p.els.hits.innerHTML, /<div class="nt">[^<]*<mark>Iosephus<\/mark>/);
});
test('links: from the index of names by id, and an older one by a spelling', () => {
	assert.equal(open('?name=jos').hits(), 3);
	assert.equal(open('?f=Persons:Yos%C4%93f').hits(), 3);
	assert.match(open('?name=nobody').els.why.textContent, /the name nobody, which this edition does not have/);
	const names = T3PUB.siteFiles(A, { index: [{ id: 'jos', type: 'person', name: 'Joseph Miller', forms: [], authority: [], pages: [] }] }).find(f => f.name === 'names.html').data;
	assert.match(names, /<a href="search\.html\?name=jos">3 passages<\/a>/);
});
test('a common word is not taken for a name, and part of a name is', () => {
	assert.equal(open('?q=met').els.names.innerHTML, '');
	assert.match(open('?q=miller').els.names.innerHTML, /Joseph Miller/);
});
test('an assistant can ask for a name, and is told its spellings', () => {
	const page = T3PUB.html(A, {}), ask = o => T3PUB.searchPassages(page, o, A), r = ask({ name: 'Giuseppe' });
	assert.equal(r.total, 3);
	assert.deepEqual(r.names[0].spellings, [{ form: 'Yosef', passages: 2 }, { form: 'Yosēf', passages: 1 }]);
	assert.equal(ask({ name: 'jos', query: 'met' }).total, 1);
	assert.match(ask({ name: 'Jon' }).note, /More than one name fits/);
	const none = ask({ name: 'Peter' });
	assert.equal(none.total, 0); assert.match(none.note, /No tagged name is spelled Peter/);
	assert.match(ask({}).error, /a name/);
});
test('the index of names has each form as it is read, not every layer of it', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.entities.status = 'approved';
	p.phases.entities.approved = { WORK: '<div><persName ref="#k"><w>ὁ</w><w><choice><abbr>ΚϹ</abbr><expan>κ<ex>ύριο</ex>ς</expan></choice></w></persName></div><listPerson><person xml:id="k" sameAs="https://e.test/k"><persName>κύριος</persName></person></listPerson>' };
	const [k] = T3ED.nameIndex(p);
	assert.deepEqual([k.forms, k.authority], [['ὁ κύριος'], ['https://e.test/k']]);
});
