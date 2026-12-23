/* What a published edition tells a reader's AI assistant: llms.txt, and the coverage and search_text tools of the MCP server. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
const require = createRequire(import.meta.url);
const T3ED = globalThis.T3ED = require(path.resolve('js/thread3-edition.js'));
const T3PUB = require(path.resolve('js/thread3-publish.js'));
const SAMPLE = 'data/sample/marchalianus-p175.json', sample = () => JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
const change = (n, type) => `<change n="${n}" type="${type}" when="2026-01-01">x</change>`;
const tei = (o = {}) => `<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>A [small] text</title><respStmt><resp>Editor</resp><name>Ann Lee</name></respStmt><respStmt><resp>Editor</resp><name type="software">bot</name></respStmt></titleStmt><sourceDesc><listWit><witness xml:id="A">Codex A</witness><witness corresp="#B">Codex B</witness></listWit></sourceDesc></fileDesc>${o.rev || ''}</teiHeader><text><body>`
	+ `<div type="edition" subtype="normalized" xml:lang="la"><ab n="1.1">arma <supplied>uirumque</supplied></ab><ab n="1.2">cano <gap/> <unclear>Troiae</unclear></ab></div>`
	+ `<div type="translation" xml:lang="en"><ab n="1.1">Arms and the man</ab></div>${o.app ? '<div type="apparatus"><app loc="1.1"><lem wit="#A">arma</lem><rdg wit="#B">arme</rdg></app></div>' : ''}</body></text></TEI>`;
const rev = (...c) => `<revisionDesc>${c.join('')}</revisionDesc>`;
const part = (c, n) => (c.parts.find(p => p.part === n) || {}).status;

test('coverage: what the edition holds and lacks, from the TEI alone', () => {
	const c = T3PUB.coverage(tei(), {});
	assert.deepEqual([c.passages, c.first, c.last, c.language, c.status], [2, '1.1', '1.2', 'la', 'unknown']);
	assert.deepEqual(c.editors, ['Ann Lee']);
	assert.deepEqual(c.witnesses.map(w => w.id), ['A', 'B']);
	assert.equal(c.cite, 'Ann Lee, ed. A [small] text.');
	const g = c.gaps.join('\n');
	for (const re of [/1 passage has no translation: 1\.2\./, /no variant readings\. That does not mean the witnesses agree/, /lost or left out in 1 place/, /1 stretch of the text is supplied by the editor/, /1 reading is marked uncertain/]) assert.match(g, re);
	assert.doesNotMatch(T3PUB.coverage(tei({ app: true }), {}).gaps.join(), /no variant readings/);
});
test('coverage: a part is approved only if an editor approved every phase that made it', () => {
	const all = ['transcribe', 'normalize', 'translate'].map(n => change(n, 'model-draft-edited'));
	assert.equal(T3PUB.coverage(tei({ rev: rev(...all, change('review', 'editor')) }), {}).status, 'approved');
	const mixed = T3PUB.coverage(tei({ rev: rev(...all, change('translate', 'machine-approved')) }), {});
	assert.deepEqual([part(mixed, 'text'), part(mixed, 'translation'), mixed.status], ['approved', 'unreviewed', 'partly reviewed']);
	const half = T3PUB.coverage(tei({ rev: rev(change('transcribe', 'machine-approved'), change('normalize', 'editor')) }), {});
	assert.equal(part(half, 'text'), 'unreviewed');
	// an editor who has since approved the phase settles it; a summary record or an unknown kind settles nothing
	assert.equal(part(T3PUB.coverage(tei({ rev: rev(change('translate', 'machine-approved'), change('translate', 'editor')) }), {}), 'translation'), 'approved');
	const sum = T3PUB.coverage(tei({ rev: rev(change('translate', 'machine-approved'), change('translate', 'provenance-summary')) }), {});
	assert.equal(part(sum, 'translation'), 'unreviewed');
	assert.equal(part(T3PUB.coverage(tei({ rev: rev(change('translate', 'other')) }), {}), 'translation'), 'unknown');
});
test('llms.txt: in every site, before README.txt, and it names only files that are there', () => {
	const P = sample(), pub = T3ED.publication(P), files = T3PUB.siteFiles(pub.xml, { settings: pub.settings, project: P, index: T3ED.nameIndex(P) }), names = files.map(f => f.name), t = files.find(f => f.name === 'llms.txt').data;
	assert.equal(names.at(-1), 'README.txt');
	assert.match(t, /^# Isaiah 1:16b–24[^\n]*\n\n> A digital scholarly edition of 9 passages, Isa\.1\.16b to Isa\.1\.24\. It is a machine edition: no editor has checked it\.\n/);
	assert.match(t, /- Translation: 9 passages in en\. Status: machine draft that no editor has checked\./);
	assert.doesNotMatch(t, /Status: approved/);
	assert.match(t, /Ken Penner, ed\./);
	const links = [...t.matchAll(/^- \[[^\]]+\]\(([^)]+)\):/gm)].map(m => m[1]);
	assert.ok(links.length > 5 && links.every(l => names.includes(l)), links.join());
	assert.match(files[0].data, /<a href="llms\.txt">/);
	assert.match(files.find(f => f.name === 'ro-crate-metadata.json').data, /"llms\.txt"/);
	// words from the edition cannot make a link or a heading of their own
	assert.match(T3PUB.llmsTxt(tei(), { settings: { title: 'T\n## [x](http://e.test)' } }, []), /^# T ## \\\[x\\\]\(http/);
	assert.match(T3PUB.llmsTxt(tei(), {}, []), /Licence: none is stated\. Ask the editor/);
});
test('a corpus has one too, pointing to that of each work', () => {
	const pub = T3ED.publication(sample()), corpus = { title: 'C', description: '', works: [{ id: 'a', slug: 'isa', title: 'Isaiah' }, { id: 'b', slug: 'jer', title: 'Jeremiah' }] };
	const files = T3PUB.corpusFiles(corpus, { a: { xml: pub.xml, opts: { settings: pub.settings } } }), t = files.find(f => f.name === 'llms.txt').data;
	assert.match(t, /- \[Isaiah\]\(works\/isa\/llms\.txt\): 9 passages\. Unreviewed machine edition: no editor has checked any of its parts/);
	assert.match(t, /## In preparation[\s\S]*- Jeremiah/);
	assert.ok(files.some(f => f.name === 'works/isa/llms.txt'));
});
test('searchPassages: the search page’s rules, by reference too, in pages', () => {
	const page = T3PUB.html(T3ED.publication(sample()).xml, {}), ask = o => T3PUB.searchPassages(page, o), refs = r => r.passages.map(p => p.ref).join();
	assert.equal(refs(ask({ query: '"λεγει κυριος"' })), 'Isa.1.18');
	assert.equal(refs(ask({ query: 'kyrios -"λεγει κυριος"' })), ask({ query: 'kyrios' }).passages.map(p => p.ref).filter(r => r !== 'Isa.1.18').join());
	const two = ask({ passage: '1.17-1.18', limit: 1 });
	assert.deepEqual([refs(two), two.total, two.next], ['Isa.1.17', 2, 1]);
	assert.equal(refs(ask({ passage: '1.17-1.18', limit: 1, offset: 1 })), 'Isa.1.18');
	assert.equal(two.passages[0].link, 'index.html#vIsa.1.17');
	assert.ok(page.includes('id="vIsa.1.17"'));
	const none = ask({ query: 'κυριος zzz' });
	assert.equal(none.total, 0);
	assert.ok(none.alone[0].passages > 0 && none.alone[1].passages === 0);
	assert.match(none.note, /Do not conclude that the work lacks it/);
	assert.ok(ask({ query: 'κυριος zzz', any: true }).total > 0);
	assert.match(ask({ passage: 'Isa 5.1' }).note, /has no passage Isa 5\.1/);
	assert.match(ask({ query: 'κυρι' }).note, /Parts of words count too/);
	assert.match(ask({}).error, /give a query/);
	assert.match(ask({ query: '""' }).error, /no word/);
});
test('the MCP server answers coverage and search_text, with the status of what it quotes', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3-cov-'));
	const talk = (project, ...calls) => {
		fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(project));
		const r = spawnSync('node', ['cli/thread3.mjs', 'mcp', dir], { input: calls.map((params, i) => JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: params.name ? 'tools/call' : 'tools/list', params })).join('\n') + '\n', encoding: 'utf8', timeout: 60000 });
		assert.equal(r.status, 0, r.stderr);
		return r.stdout.trim().split('\n').map(l => JSON.parse(l).result);
	};
	try {
		const [list, cov, hit, bad] = talk(sample(), {}, { name: 'coverage', arguments: {} }, { name: 'search_text', arguments: { query: '"λεγει κυριος"' } }, { name: 'search_text', arguments: {} });
		assert.deepEqual(list.tools.find(t => t.name === 'read_phase').inputSchema.required, ['stage']);
		assert.ok(list.tools.every(t => t.description.length > 20 && t.inputSchema.type === 'object'));
		assert.equal(cov.structuredContent.status, 'unreviewed');
		assert.ok(cov.structuredContent.parts.every(p => p.status === 'unreviewed'));
		assert.equal(hit.structuredContent.passages[0].ref, 'Isa.1.18');
		assert.deepEqual(hit.structuredContent.status, { text: 'unreviewed', translation: 'unreviewed' });
		assert.match(hit.structuredContent.cite, /not reviewed by an editor/);
		assert.equal(bad.structuredContent.tool, 'search_text');
		const P = sample(); P.phases.assemble.status = 'drafting'; delete P.phases.assemble.approved;
		assert.match(talk(P, { name: 'coverage', arguments: {} })[0].structuredContent.error, /Assemble has no approved edition yet/);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
