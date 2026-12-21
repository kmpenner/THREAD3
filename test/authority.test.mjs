// D1/G2/D2: authority candidate search (network mocked), model pick limited to the list, project authority file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const T = T3TOOLS;

const replies = {
	'www.wikidata.org': { search: [{ id: 'Q128267', label: 'Joseph', description: 'son of Jacob' }] },
	'lobid.org': { member: [{ id: 'https://d-nb.info/gnd/118558277', preferredName: 'Joseph, Biblische Person', type: ['AuthorityResource', 'DifferentiatedPerson'] }] },
	'viaf.org': { query: 'Yosef', result: [{ term: 'Joseph (Son of Jacob)', displayForm: 'Joseph (Son of Jacob)', nametype: 'personal', viafid: '268406788' }, { term: 'no id' }] },
	'secure.geonames.org': { geonames: [{ geonameId: 357994, name: 'Egypt', fcodeName: 'independent political entity', countryName: 'Egypt' }] }
};
function fake(urls) { return (u) => { urls.push(u); const h = new URL(u).host;
	if (/wbgetentities/.test(u)) return Promise.resolve({ ok: true, json: () => Promise.resolve({ entities: { Q128267: { claims: { P1584: [{ mainsnak: { datavalue: { value: '687928' } } }] } } } }) });
	return Promise.resolve(h in replies ? { ok: true, json: () => Promise.resolve(replies[h]) } : { ok: false, status: 500 }); }; }

test('authorityCandidates queries sources, sends only the name, puts the project file first', async () => {
	const urls = [];
	const local = [{ id: 'yosef', type: 'person', name: 'Joseph', forms: ['Yosef'], uri: 'http://www.wikidata.org/entity/Q128267' }];
	const r = await T.authorityCandidates('Yosef', { local }, fake(urls));
	assert.equal(urls.length, 4, 'no GeoNames without a username; one Wikidata claims call for Pleiades');
	assert.ok(urls.slice(0, 3).every(u => /Yosef/.test(u)));
	assert.match(urls[3], /ids=Q128267$/);
	assert.equal(r.candidates[0].source, 'project');
	assert.deepEqual(r.candidates.map(c => c.source), ['project', 'wikidata', 'gnd', 'viaf', 'pleiades']);
	assert.equal(r.candidates[3].uri, 'http://viaf.org/viaf/268406788');
	assert.equal(r.candidates[4].uri, 'https://pleiades.stoa.org/places/687928');
	assert.equal(r.candidates[2].id, '118558277');
	assert.match(r.candidates[2].description, /DifferentiatedPerson/);
	const g = await T.authorityCandidates('Egypt', { sources: ['geonames'], geonamesUser: 'demo' }, fake(urls));
	assert.equal(g.candidates[0].uri, 'https://sws.geonames.org/357994/');
});

test('a failing source is reported, not fatal', async () => {
	const r = await T.authorityCandidates('X', {}, () => Promise.resolve({ ok: false, status: 503 }));
	assert.equal(r.candidates.length, 0);
	assert.equal(r.errors.length, 3);
});

test('the model may only pick from the list', () => {
	const c = [{ source: 'wikidata', id: 'Q1', uri: 'http://www.wikidata.org/entity/Q1', label: 'A' }, { source: 'gnd', id: '2', uri: 'https://d-nb.info/gnd/2', label: 'B' }];
	assert.match(T.authorityPickPrompt('A', 'ctx', c), /1\. \[wikidata\] A/);
	assert.equal(T.authorityPick('2', c).id, '2');
	assert.equal(T.authorityPick('NONE', c), null);
	assert.equal(T.authorityPick('9', c), null);
	assert.equal(T.authorityPick('http://www.wikidata.org/entity/Q999', c), null, 'an invented id is refused');
	assert.equal(T.authorityPick('It is http://www.wikidata.org/entity/Q1', c).id, 'Q1');
});

test('the project authority file merges forms and exports TEI lists', () => {
	let l = T.addAuthority([], { id: 'yosef', type: 'person', name: 'Joseph', forms: ['Yosef'], uri: 'http://www.wikidata.org/entity/Q128267' });
	l = T.addAuthority(l, { id: 'yosef', forms: ['Yosēf'] });
	assert.deepEqual(l[0].forms, ['Yosef', 'Yosēf']);
	l = T.addAuthority(l, { id: 'egypt', type: 'place', name: 'Egypt', uri: '#egypt' });
	const x = T.authorityTEI(l);
	assert.match(x, /<listPerson><person xml:id="yosef"><persName>Joseph<\/persName><persName type="variant">Yosef<\/persName><persName type="variant">Yosēf<\/persName><idno type="URI">http:\/\/www.wikidata.org\/entity\/Q128267<\/idno><\/person><\/listPerson>/);
	assert.match(x, /<listPlace><place xml:id="egypt"><placeName>Egypt<\/placeName><\/place><\/listPlace>/);
});
