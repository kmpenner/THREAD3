/*
	M0: image bytes kept apart from the project at rest (T3ED.blobsOut /
	blobsIn). A synthetic project of the Death of Joseph shape, never the real file.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));

const big = n => 'data:image/jpeg;base64,' + Buffer.alloc(3000, n).toString('base64');
function sample() {
	const p = T3ED.newProject({ witness: 'EMML 1939', section: 'fols 162r-168r', title: 'Death of Joseph' });
	const images = [];
	for (let i = 0; i < 14; i++) images.push({ name: `EMML_1939-${177 + i}.jpg`, url: big(i), thumb: big(100 + i) });
	images.push({ name: 'p.jpg', url: 'https://example.org/iiif/p/full/1500,/0/default.jpg' }, { name: 'tiny', url: 'data:image/gif;base64,R0lGOD' });
	images.push({ name: 'again.jpg', url: big(0) });   // the same bytes twice
	p.materials.push({ id: 'R1', kind: 'image', label: 'EMML 1939', images });
	return p;
}

test('a project stored without its image bytes comes back the same', () => {
	const p = sample(), before = JSON.stringify(p);
	const { project, blobs } = T3ED.blobsOut(p);
	assert.equal(JSON.stringify(p), before, 'the open project is left alone');
	assert.equal(Object.keys(blobs).length, 28, 'the repeated image is stored once');
	const im = project.materials.at(-1).images;
	assert.deepEqual(Object.keys(im[0].url), ['$blob', 'type']);
	assert.equal(im[0].url.type, 'image/jpeg');
	assert.equal(im[0].url.$blob, T3ED.sha256(big(0)));
	assert.equal(im[16].url.$blob, im[0].url.$blob);
	assert.match(im[14].url, /^https:/, 'linked images stay links');
	assert.match(im[15].url, /^data:/, 'small data URIs stay inline');
	assert.ok(JSON.stringify(project).length < before.length / 20);
	assert.equal(T3ED.blobRefs(project).length, 28);
	assert.deepEqual(T3ED.blobsIn(project, blobs), p);
});

test('an old project with inline images loads unchanged, and a missing blob is named', () => {
	const p = sample();
	assert.deepEqual(T3ED.blobsIn(p, {}), p, 'nothing to restore in the old format');
	const { project, blobs } = T3ED.blobsOut(p);
	const gone = T3ED.sha256(big(3)); delete blobs[gone];
	const back = T3ED.blobsIn(project, blobs);
	assert.deepEqual(back.missing, [gone]);
	assert.equal(back.materials.at(-1).images[3].url.$blob, gone);
	assert.ok(!('missing' in JSON.parse(JSON.stringify(back))), 'missing is not saved');
});

test('the JSON export still inlines images', () => {
	const p = sample(), { project, blobs } = T3ED.blobsOut(p);
	const restored = T3ED.blobsIn(project, blobs);
	assert.equal(restored.materials.at(-1).images[2].url, big(2));
});
