// A2 + B2-narrow: polygons and baselines survive import; PAGE XML and ALTO export round-trip through layoutTEI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const PAGE = `<?xml version="1.0"?><PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Page imageFilename="f162r.jpg" imageWidth="2000" imageHeight="3000">
<TextRegion id="r"><Coords points="0,0 10,0 10,10 0,10"/>
<TextLine id="l1"><Coords points="100,200 900,190 905,260 100,270"/><Baseline points="100,250 905,240"/><TextEquiv><Unicode>ወሞተ ፡ ዮሴፍ</Unicode></TextEquiv></TextLine>
<TextLine id="l2"><Coords points="100,300 900,300 900,360 100,360"/><TextEquiv><Unicode>a &amp; b</Unicode></TextEquiv></TextLine>
</TextRegion></Page></PcGts>`;

test('PAGE import keeps polygons and baselines in the TEI zones', () => {
	const tei = T3ED.layoutTEI(PAGE);
	assert.match(tei, /<zone xml:id="page-1-line-1" ulx="100" uly="190" lrx="905" lry="270" points="100,200 900,190 905,260 100,270"><zone type="baseline" points="100,250 905,240"\/><\/zone>/);
	assert.equal(T3ED.facsimileZones(tei).zones.length, 2, 'the baseline is not counted as a line zone');
});

test('PAGE export round-trips the lines, polygons and baselines', () => {
	const tei = T3ED.layoutTEI(PAGE);
	const files = T3ED.layoutExport(tei, 'page', { date: '2026-11-27T00:00:00' });
	assert.deepEqual(files.map(f => f.name), ['page/0001.xml', 'mets.xml']);
	assert.match(files[0].data, /<Baseline points="100,250 905,240"\/>/);
	assert.match(files[1].data, /USE="PAGEXML"/);
	const back = T3ED.layoutTEI(files[0].data);
	const lines = s => [...s.matchAll(/<lb [^>]*\/>([^<\n]*)/g)].map(m => m[1]);
	assert.deepEqual(lines(back), lines(tei));
	assert.deepEqual(lines(back), ['ወሞተ ፡ ዮሴፍ', 'a &amp; b']);
	assert.match(back, /points="100,200 900,190 905,260 100,270"><zone type="baseline" points="100,250 905,240"/);
});

test('ALTO export round-trips too', () => {
	const tei = T3ED.layoutTEI(PAGE);
	const files = T3ED.layoutExport(tei, 'alto');
	assert.equal(files[0].name, 'alto/0001.xml');
	assert.match(files[0].data, /BASELINE="100,250 905,240"/);
	const back = T3ED.layoutTEI(files[0].data);
	assert.match(back, /ወሞተ ፡ ዮሴፍ/);
	assert.match(back, /points="100,200 900,190 905,260 100,270"><zone type="baseline"/);
});

test('no zones, no files', () => { assert.deepEqual(T3ED.layoutExport('<TEI><text><body><p>x</p></body></text></TEI>', 'page'), []); });
