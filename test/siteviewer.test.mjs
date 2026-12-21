import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const P = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
const pub = T3ED.publication(P);
const viewer = fs.readFileSync('js/lib/edition-viewer/viewer.html', 'utf8');
const osd = fs.readFileSync('js/lib/openseadragon/openseadragon.min.js', 'utf8');

test('siteFiles lists the files the zip holds', () => {
	const files = T3PUB.siteFiles(pub.xml, { DOMParser });
	const names = files.map(f => f.name);
	assert.deepEqual(names.slice(0, 2), ['index.html', 'edition.xml']);
	assert.equal(names.at(-1), 'README.txt');
	assert.ok(!files.some(f => f.name === 'viewer.html'), 'no viewer without its template');
});

test('the viewer page points at site files and makes no third-party script calls', () => {
	const files = T3PUB.siteFiles(pub.xml, { DOMParser, viewer, openseadragon: osd, images: { 'R1/p175.jpg': 'https://images.example.org/iiif/p175/full/max/0/default.jpg' } });
	const names = files.map(f => f.name);
	assert.ok(names.includes('viewer.html') && names.includes('openseadragon.min.js'));
	const page = files.find(f => f.name === 'viewer.html').data;
	const cfg = JSON.parse(/<script id="edition-config" type="application\/json">([\s\S]*?)<\/script>/.exec(page)[1]);
	assert.equal(cfg.source, 'edition.xml');
	assert.ok(names.includes(cfg.source));
	assert.equal(cfg.iiif, 'https://images.example.org/iiif/p175/info.json');
	assert.doesNotMatch(page, /<script[^>]+src="https?:/);
	assert.match(files.find(f => f.name === 'index.html').data, /href="viewer\.html"/);
	assert.match(files.find(f => f.name === 'README.txt').data, /OpenSeadragon, BSD-3-Clause/);
	assert.match(files.find(f => f.name === 'README.txt').data, /OpenSeadragon licence \(BSD-3-Clause\):\nCopyright \(C\) 2009 CodePlex Foundation/);
	assert.match(files.find(f => f.name === 'README.txt').data, /Neither the name of CodePlex Foundation nor the names of its contributors/);
	assert.match(files.find(f => f.name === 'README.txt').data, /viewer\.html[^\n]*MIT licence/);
});

test('a plain image URL goes to the viewer as image, not iiif', () => {
	const page = T3PUB.viewerPage(pub.xml, { viewer, images: { 'R1/p175.jpg': 'https://example.org/p175.jpg' } });
	const cfg = JSON.parse(/<script id="edition-config" type="application\/json">([\s\S]*?)<\/script>/.exec(page)[1]);
	assert.equal(cfg.image, 'https://example.org/p175.jpg');
	assert.equal(cfg.iiif, undefined);
});
