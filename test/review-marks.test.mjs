/* What no editor has checked is named wherever the edition goes: pages, downloads and data files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js'));
const T3PUB = globalThis.T3PUB = require(path.resolve('js/thread3-publish.js'));
const T3READ = require(path.resolve('js/thread3-reading.js'));
const sample = JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8'));
// the sample as if an editor had approved the phases named, or all of them
function approvedBy(...phases) {
	const P = structuredClone(sample);
	for (const s of phases.length ? phases : T3ED.STAGES) {
		const ph = P.phases[s];
		if (!ph || ph.approvedBy !== 'autopilot') continue;
		delete ph.approvedBy; delete ph.approvedModel;
		ph.cycles.forEach(c => { delete c.autopilot; });
	}
	return P;
}
const site = P => { const pub = T3ED.publication(P), files = T3PUB.siteFiles(pub.xml, { settings: { ...pub.settings, editor: 'Ann Lee', book: 'ISA' }, project: P, index: T3ED.nameIndex(P) }); return { xml: pub.xml, files, get: n => (files.find(f => f.name === n) || {}).data }; };
const TEXT = ['transcribe', 'reread', 'normalize'];
const machine = site(sample), part = site(approvedBy(...TEXT)), done = site(approvedBy());

test('the banner names what no editor has checked, on every page', () => {
	assert.match(machine.get('index.html'), /<b>Unreviewed machine edition:<\/b> no editor has checked any of its parts \(text, transcription, translation, lemmas and grammar, names, parallels and commentary\)\./);
	const say = /<b>Partly reviewed edition:<\/b> no editor has checked the machine draft of these parts: translation, lemmas and grammar, names, parallels and commentary\. An editor approved these: text and transcription\./;
	const pages = part.files.filter(f => /\.html$/.test(f.name));
	assert.ok(pages.length > 5);
	for (const f of pages) { assert.match(f.data, say, f.name); assert.equal(f.data.split('role="note" data-unchecked').length, 2, f.name + ' has one banner'); }
	for (const f of done.files) if (typeof f.data === 'string' && !/^(edition|dts\/document)\.xml$/.test(f.name)) assert.doesNotMatch(f.data, /class="t3-unreviewed"|Unreviewed machine edition|Partly reviewed/, f.name);
});
test('the data files carry the status, each record its own', () => {
	const doc = JSON.parse(part.get('api/documents.json')).review;
	assert.equal(doc.status, 'partly reviewed');
	assert.deepEqual([doc.parts.text, doc.parts.translation, doc.parts.variants], ['approved', 'unreviewed', undefined]);
	const u = JSON.parse(part.get('api/units.json'));
	assert.ok(u.every(x => x.review.text === 'approved' && x.review.translation === 'unreviewed'));
	assert.ok(u.every(x => ('names' in x.review) === (x.names.length > 0)));
	assert.deepEqual(JSON.parse(part.files.find(f => /^api\/units\//.test(f.name)).data).review, u[0].review);
	assert.equal(JSON.parse(part.get('api/manifest.json')).review, 'partly reviewed');
	assert.equal(JSON.parse(part.get('api/factoids.json')).review, 'unreviewed');
	assert.match(part.get('edition.ttl'), /schema:creativeWorkStatus "partly reviewed"/);
	assert.match(part.get('ro-crate-metadata.json'), /"creativeWorkStatus": "partly reviewed"/);
	assert.doesNotMatch(part.get('edition.usfm'), /\\rem/);
	assert.match(part.get('translation.usfm'), /\\ide UTF-8\n\\rem Machine draft: no editor has checked this translation\.\n\\h/);
	assert.match(part.get('CITATION.cff'), /\nabstract: "Partly reviewed edition: /);
	assert.match(part.get('README.txt'), /\nPartly reviewed edition: /);
	assert.equal(JSON.parse(done.get('api/documents.json')).review.status, 'approved');
	assert.doesNotMatch(done.get('CITATION.cff'), /abstract/);
});
test('Word, LaTeX and the page-by-page reading text say so too', () => {
	const o = { settings: { title: 'T' } };
	for (const f of ['word', 'latex']) {
		assert.match(T3PUB[f](part.xml, o), /Partly reviewed edition: no editor has checked the machine draft of these parts: translation/, f);
		assert.doesNotMatch(T3PUB[f](done.xml, o), /reviewed edition/, f);
	}
	assert.match(T3READ.html(machine.xml, o), /<div class="foot">Unreviewed machine edition/);
	assert.doesNotMatch(T3READ.html(done.xml, o), /reviewed edition/);
});
test('a corpus names it for each work, in its list and in each result of its search', () => {
	const works = [['a', 'One', machine], ['b', 'Two', part], ['c', 'Three', done]], corpus = { title: 'C', description: '', works: works.map(w => ({ id: w[0], slug: w[0], title: w[1] })) };
	const f = T3PUB.corpusFiles(corpus, Object.fromEntries(works.map(w => [w[0], { xml: w[2].xml, opts: {} }]))), get = n => f.find(x => x.name === n).data;
	assert.match(get('index.html'), /9 passages · <b>Unreviewed machine edition<\/b>: no editor/);
	assert.match(get('index.html'), /9 passages · <b>Partly reviewed edition<\/b>: no editor/);
	assert.match(get('index.html'), /9 passages<\/p>/);
	const idx = JSON.parse(/id="idx">([\s\S]*?)<\/script>/.exec(get('search.html'))[1]), of = t => [...new Set(idx.filter(e => e.work === t).map(e => e.unchecked))];
	assert.deepEqual([of('One'), of('Two'), of('Three')], [['text and translation'], ['translation'], [undefined]]);
});
test('a TEI file with no record of its making is not called unreviewed, nor approved', () => {
	const r = T3PUB.reviewOf('<TEI><teiHeader/><text><body><div type="edition"><ab n="1">a</ab></div></body></text></TEI>');
	assert.deepEqual(r, { status: 'unknown', parts: { text: 'unknown' } });
	assert.equal(T3PUB.reviewNote('<TEI><text/></TEI>'), '');
});
