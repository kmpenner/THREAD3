import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB, T3TOOLS: T } = globalThis;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8'));
const pub = T3ED.publication(sample);
const OPTS = { DOMParser, settings: { title: 'Isaiah', ctsUrn: 'urn:cts:thread3:isaiah.grc' } };

const ROUTES = {
	'/api/collection': { id: 'urn:cts:thread3:isaiah.grc', type: 'Collection', totalItems: 2, member: [
		{ id: 'urn:cts:greekLit:tlg0012.tlg001', type: 'Resource', title: 'Other' },
		{ id: 'urn:cts:thread3:isaiah.grc', type: 'Resource', title: 'Isaiah' }
	] },
	'/api/navigation?id=urn%3Acts%3AgreekLit%3Atlg0012.tlg001': { member: [{ '@type': 'Fragment', id: 'x1', reference: '1.1' }] },
	'/api/navigation?id=urn%3Acts%3Athread3%3Aisaiah.grc': { member: [
		{ '@type': 'Fragment', id: 'urn:cts:thread3:isaiah.grc:Isa.1.16b', reference: 'Isa.1.16b' },
		{ '@type': 'Fragment', id: 'r2', range: { begin: 'Isa.1.17', end: 'Isa.1.24' } }
	] }
};
const stubFetch = async u => {
	if (u.includes('/api/document?')) return { ok: true, status: 200, text: async () => '<TEI>doc ' + u + '</TEI>', json: async () => { throw new Error('not json'); } };
	if (ROUTES[new URL(u).pathname + new URL(u).search]) { const body = ROUTES[new URL(u).pathname + new URL(u).search]; return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }; }
	return { ok: false, status: 404, json: async () => { throw new Error('nf'); }, text: async () => 'nf' };
};

describe('Phase 8: DTS snapshot and client', function() {
	it('dtsFiles emits a static DTS 1.0 snapshot keyed to the CTS base URN', function() {
		const reading = T3PUB.html(pub.xml, OPTS);
		const files = T3PUB.dtsFiles(reading, { ...OPTS, documentXml: pub.xml });
		assert.deepEqual(files.map(f => f.name), ['dts/entry.json', 'dts/collection.json', 'dts/navigation.json', 'dts/navigation.lines.json', 'dts/document.xml']);
		const entry = JSON.parse(files[0].data), coll = JSON.parse(files[1].data);
		assert.deepEqual([entry['@type'], entry.dtsVersion, entry.navigation], ['EntryPoint', '1.0', 'navigation{.tree}.json']);
		assert.equal(coll['@type'], 'Collection');
		assert.deepEqual([coll.member[0]['@type'], coll.member[0]['@id']], ['Resource', 'urn:cts:thread3:isaiah.grc']);
		const nav = JSON.parse(files[2].data);
		assert.equal(nav['@type'], 'Navigation');
		assert.ok(nav.member.length > 5);
		assert.deepEqual(nav.member[2], { '@type': 'CitableUnit', identifier: 'Isa.1.16b', level: 3, parent: 'Isa.1', citeType: 'verse' });
		assert.equal(files.at(-1).data, pub.xml, 'document.xml is the edition TEI');
		// no cited units, no snapshot
		assert.equal(T3PUB.dtsFiles('<p>nothing</p>', OPTS), null);
	});

	it('siteFiles carries the snapshot and the README still sorts last', function() {
		const all = T3PUB.siteFiles(pub.xml, { DOMParser, project: sample, settings: { title: 'Isaiah' } });
		assert.ok(all.some(f => f.name === 'dts/navigation.json'));
		assert.equal(all.at(-1).name, 'README.txt');
		assert.ok(all.at(-1).data.includes('dts/ a static DTS 1.0 snapshot'));
	});

	it('dtsFetch walks collection → navigation → document, by exact ref and by range', async function() {
		const base = 'https://dts.example.org/api';
		const direct = await T.dtsFetch(base, 'Isa.1.16b', { fetch: stubFetch });
		assert.equal(direct.resource, 'urn:cts:thread3:isaiah.grc');
		assert.equal(direct.fragment, 'urn:cts:thread3:isaiah.grc:Isa.1.16b');
		assert.match(direct.text, /document\?id=urn%3Acts%3Athread3%3Aisaiah\.grc&ref=Isa\.1\.16b/);
		const ranged = await T.dtsFetch(base, 'Isa.1.20', { fetch: stubFetch });
		assert.equal(ranged.fragment, 'r2');
	});

	it('dtsFetch throws when no navigation holds the reference', async function() {
		await assert.rejects(() => T.dtsFetch('https://dts.example.org/api', 'Isa.9.9', { fetch: stubFetch }), /no fragment for reference Isa\.9\.9/);
	});

	describe('the CLI dts command against a local DTS stub server', function() {
		let server, port;
		before(async function() {
			server = http.createServer((req, res) => {
				const u = req.url;
				if (u.startsWith('/api/document')) { res.writeHead(200, { 'content-type': 'application/tei+xml' }); res.end('<TEI><ab n="Isa.1.16b">stub text</ab></TEI>'); return; }
				const body = ROUTES[u];
				if (body) { res.writeHead(200, { 'content-type': 'application/ld+json' }); res.end(JSON.stringify(body)); return; }
				res.writeHead(404); res.end('nf');
			});
			await new Promise(r => server.listen(0, '127.0.0.1', r));
			port = server.address().port;
		});
		after(function() { server.close(); });

		it('thread3 dts ENDPOINT REF prints the passage TEI', async function() {
			// async exec: the stub server lives in this process and must keep serving while the CLI runs
			const { stdout } = await promisify(execFile)('node', [path.join(ROOT, 'cli/thread3.mjs'), 'dts', ROOT, 'http://127.0.0.1:' + port + '/api', 'Isa.1.16b'], { encoding: 'utf8', timeout: 60000 });
			assert.match(stdout, /<ab n="Isa\.1\.16b">stub text<\/ab>/);
		});
	});
});
