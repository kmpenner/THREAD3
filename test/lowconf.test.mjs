/*
	Track 1.1: region- and confidence-aware layout import. PAGE, ALTO and hOCR
	regions keep their role (paratext stays out of the line text), word boxes
	become zones, and OCR/HTR confidences become @cert plus <certainty> so
	Reread can list the doubtful words worst first.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const PAGE = `<?xml version="1.0"?><PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Page imageFilename="f162r.jpg" imageWidth="2000" imageHeight="3000">
<TextRegion id="r0" type="header"><Coords points="0,0 10,0 10,10 0,10"/><TextLine id="h1"><Coords points="500,50 900,50 900,90 500,90"/><TextEquiv><Unicode>ΙΩΑΝΝΟΥ</Unicode></TextEquiv></TextLine></TextRegion>
<TextRegion id="r1" type="paragraph"><Coords points="0,0 10,0 10,10 0,10"/>
<TextLine id="l1"><Coords points="100,200 900,190 905,260 100,270"/><Baseline points="100,250 905,240"/><TextEquiv><Unicode>ΕΝ αρχη</Unicode></TextEquiv>
<Word id="w1"><Coords points="100,200 190,200 190,260 100,260"/><TextEquiv conf="0.61"><Unicode>ΕΝ</Unicode></TextEquiv></Word>
<Word id="w2"><Coords points="200,200 320,200 320,260 200,260"/><TextEquiv conf="0.95"><Unicode>αρχη</Unicode></TextEquiv></Word>
</TextLine>
<TextLine id="l2"><Coords points="100,300 900,300 900,360 100,360"/><TextEquiv><Unicode>ην ο λογος</Unicode></TextEquiv></TextLine>
</TextRegion>
<TextRegion id="r2" type="page-number"><Coords points="900,2900 950,2900 950,2950 900,2950"/><TextLine id="p1"><Coords points="900,2900 950,2900 950,2950 900,2950"/><TextEquiv><Unicode>162r</Unicode></TextEquiv></TextLine></TextRegion>
<TextRegion id="r3" custom="readingOrder {index:3;} structure {type:MarginTextZone;}"><Coords points="950,300 1000,300 1000,600 950,600"/><TextLine id="m1"><Coords points="950,300 1000,300 1000,400 950,400"/><TextEquiv><Unicode>nota</Unicode></TextEquiv></TextLine></TextRegion>
</Page></PcGts>`;

const ALTO = `<?xml version="1.0"?><alto xmlns="http://www.loc.gov/standards/alto/ns-v4#">
<Description><sourceImageInformation><fileName>p3.jpg</fileName></sourceImageInformation></Description>
<Tags><OtherTag ID="BT2" LABEL="marginalia"/></Tags>
<Layout><Page WIDTH="1000" HEIGHT="1500">
<TextBlock ID="b1" HPOS="50" VPOS="100" WIDTH="900" HEIGHT="60"><TextLine HPOS="50" VPOS="100" WIDTH="900" HEIGHT="60">
<String CONTENT="αλφα" HPOS="50" VPOS="100" WIDTH="80" HEIGHT="60" WC="0.92"/><SP HPOS="135" VPOS="100" WIDTH="10" HEIGHT="60"/>
<String CONTENT="βητα" HPOS="150" VPOS="100" WIDTH="70" HEIGHT="60" WC="0.31" WC_ALT="0"/>
</TextLine></TextBlock>
<TextBlock ID="b2" TYPE="BT2" HPOS="900" VPOS="300" WIDTH="90" HEIGHT="40"><TextLine HPOS="900" VPOS="300" WIDTH="90" HEIGHT="40"><String CONTENT="φαινεται" HPOS="900" VPOS="300" WIDTH="90" HEIGHT="40" WC="0.99"/></TextLine></TextBlock>
</Page></Layout></alto>`;

const HOCR = `<div class="ocr_page" title="bbox 0 0 1000 1500; image f3.jpg">
<div class="ocr_header" title="bbox 100 20 900 60"><span class="ocrx_word" title="bbox 100 20 300 60; x_wconf 88">LIBER</span> <span class="ocrx_word" title="bbox 320 20 500 60; x_wconf 40">II</span></div>
<span class="ocr_line" id="l1" title="bbox 100 200 900 240; x_wconf 91"><span class="ocrx_word" id="w1" title="bbox 100 200 190 240; x_wconf 92">alpha</span> <span class="ocrx_word" id="w2" title="bbox 200 200 300 240; x_wconf 55">beta</span></span>
<span class="ocr_line" id="l2" title="bbox 100 260 900 300; x_wconf 96">gamma delta</span>
</div>`;

function tei(xml, opts) { return T3ED.layoutTEI(xml, opts); }
const lineSegments = t => [...t.matchAll(/<lb\b[^>]*\/>([\s\S]*?)(?=<lb\b|<pb\b|<\/body>)/g)].map(m => m[1].trim());

test('PAGE regions keep their role: paratext becomes fw/note, not line text', () => {
	const t = tei(PAGE);
	assert.match(t, /<fw type="header" facs="#page-1-header-1">ΙΩΑΝΝΟΥ<\/fw>/);
	assert.match(t, /<fw type="pageNum" facs="#page-1-pagenum-1">162r<\/fw>/);
	assert.match(t, /<note place="margin" facs="#page-1-margin-1">nota<\/note>/);
	assert.equal((t.match(/<lb\b/g) || []).length, 2, 'only the paragraph has lines');
	// paratext stands before the first <lb/>, so no line segment holds it
	const segs = lineSegments(t);
	assert.equal(segs.length, 2);
	assert.doesNotMatch(segs.join(' '), /ΙΩΑΝΝΟΥ|162r|nota/);
	// the page is one <ab>: its paratext stands before the first <lb/>, inside the ab
	assert.match(t, /<pb n="1" facs="#page-1"\/><ab><fw type="header"/);
	assert.ok(t.indexOf('nota</note>') < t.indexOf('<lb n="1"'), 'paratext precedes the first line');
	assert.match(t, /<\/ab>\s*<certainty target="#page-1-line-1-w1"/);
});

test('PAGE word boxes become word zones, and confidences become cert and certainty', () => {
	const t = tei(PAGE);
	assert.match(t, /<zone type="word" xml:id="page-1-line-1-w1" ulx="100" uly="200" lrx="190" lry="260"\/>/);
	assert.match(t, /<w facs="#page-1-line-1-w1" cert="low">ΕΝ<\/w>/);
	assert.match(t, /<w facs="#page-1-line-1-w2">αρχη<\/w>/, 'a sure word is wrapped but not flagged');
	assert.match(t, /<certainty target="#page-1-line-1-w1" degree="0.61" locus="value"\/>/);
	assert.match(t, /<lb n="1" facs="#page-1-line-1"\/><w facs=/, 'the first line starts with its first word');
	// the facsimile still carries the line's polygon and baseline, word zones nested inside
	assert.match(t, /<zone xml:id="page-1-line-1" ulx="100" uly="190" lrx="905" lry="270" points="[^"]+"><zone type="baseline"/);
	assert.deepEqual(Object.keys(T3ED.facsimileZones(t).byId).filter(k => /-w\d+$/.test(k)), ['page-1-line-1-w1', 'page-1-line-1-w2']);
});

test('the import says what it found, in the header and in words', () => {
	const t = tei(PAGE);
	assert.match(t, /1 running head, 1 page number, 1 marginal note kept apart from the line text/);
	assert.match(t, /2 words with boxes; 1 below 70% confidence/);
});

test('lowConfidence lists doubtful words worst first, with their line and zone', () => {
	const list = T3ED.lowConfidence(tei(PAGE));
	assert.equal(list.length, 1);
	assert.deepEqual(list[0], { word: 'ΕΝ', zone: 'page-1-line-1-w1', line: '1', degree: 0.61 });
	// worst first, and a word flagged cert="low" without a degree sorts last
	const hand = '<ab><lb n="4"/><w facs="#a" cert="low">one</w> <w facs="#b" cert="low">two</w></ab>'
		+ '<certainty target="#b" degree="0.2"/><certainty target="#a" degree="0.5"/>';
	assert.deepEqual(T3ED.lowConfidence(hand).map(w => w.word), ['two', 'one']);
	assert.deepEqual(T3ED.lowConfidence('<ab><lb n="1"/><w>fine</w></ab>'), []);
	// cert="low" is the flag; a stricter threshold can only add words, never clear one that is marked
	assert.equal(T3ED.lowConfidence(tei(PAGE), { lowConf: 0.5 }).length, 1);
	assert.equal(T3ED.lowConfidence('<ab><lb n="1"/><w facs="#a">x</w><certainty target="#a" degree="0.6"/></ab>', { lowConf: 0.5 }).length, 0,
		'a degree alone is compared with the threshold');
});

test('ALTO block types (and their OtherTag labels) mark the margin', () => {
	const t = tei(ALTO);
	assert.match(t, /<note place="margin" facs="#page-1-margin-1">φαινεται<\/note>/);
	assert.equal((t.match(/<lb\b/g) || []).length, 1);
	assert.match(t, /<w facs="#page-1-line-1-w2" cert="low">βητα<\/w>/, 'WC 0.31 is doubtful');
	assert.match(t, /<w facs="#page-1-line-1-w1">αλφα<\/w>/);
	assert.match(t, /degree="0\.31"/);
});

test('hOCR header class and x_wconf percentages', () => {
	const t = tei(HOCR);
	assert.match(t, /<fw type="header" facs="#page-1-header-1">LIBER II<\/fw>/, 'a header is one running head, its words kept together');
	assert.equal((t.match(/<lb\b/g) || []).length, 2);
	assert.match(t, /<w facs="#page-1-line-1-w2" cert="low">beta<\/w>/);
	assert.match(t, /<certainty target="#page-1-line-1-w2" degree="0.55"/);
	assert.doesNotMatch(t, /<w[^>]*>gamma/, 'a line without word spans stays plain text');
});

test('opts.words controls word markup: none leaves today\'s plain lines', () => {
	const t = tei(HOCR, { words: 'none' });
	assert.doesNotMatch(t, /<w\b/);
	assert.doesNotMatch(t, /<certainty\b/);
	assert.equal((t.match(/<lb\b/g) || []).length, 2);
	assert.match(t, /<lb n="1" facs="#page-1-line-1"\/>alpha beta/);
	const all = tei(ALTO, { words: 'all' });
	assert.match(all, /<w facs="#page-1-line-1-w1">αλφα<\/w>/);
});

test('drop caps and interlinear additions are placed, not dropped', () => {
	const PAGE2 = '<PcGts><Page imageWidth="100" imageHeight="100">'
		+ '<TextRegion id="d" type="drop-capital"><TextLine><Coords points="10,10 50,10 50,50 10,50"/><TextEquiv><Unicode>A</Unicode></TextEquiv></TextLine></TextRegion>'
		+ '<TextRegion id="p" type="paragraph"><TextLine><Coords points="10,60 90,60 90,90 10,90"/><TextEquiv><Unicode>ND the word</Unicode></TextEquiv></TextLine></TextRegion>'
		+ '<TextRegion id="i" type="interlinear"><TextLine><Coords points="20,92 40,92 40,99 20,99"/><TextEquiv><Unicode>above</Unicode></TextEquiv></TextLine></TextRegion>'
		+ '</Page></PcGts>';
	const t = tei(PAGE2);
	assert.match(t, /<lb n="1" facs="#page-1-line-1"\/><hi rend="dropcap" facs="#page-1-dropcap">A<\/hi>ND the word/);
	assert.match(t, /<add place="above" facs="#page-1-above-1">above<\/add>/);
	assert.equal((t.match(/<lb\b/g) || []).length, 1);
	assert.deepEqual(lineSegments(t).map(s => s.replace(/<[^>]+>/g, '')), ['AND the word']);
});

test('an unknown region is kept as note type="region", never silently dropped', () => {
	const x = '<PcGts><Page><TextRegion id="z" type="colophon"><TextLine><Coords points="1,1 9,1 9,9 1,9"/><TextEquiv><Unicode>τελος</Unicode></TextEquiv></TextLine></TextRegion>'
		+ '<TextRegion id="p" type="paragraph"><TextLine><Coords points="1,20 9,20 9,29 1,29"/><TextEquiv><Unicode>text</Unicode></TextEquiv></TextLine></TextRegion></Page></PcGts>';
	const t = tei(x);
	assert.match(t, /<note type="region" facs="#page-1-other-1">τελος<\/note>/);
	assert.match(t, /1 unidentified region kept apart from the line text/);
});

test('the checks report the doubtful words and the paratext', () => {
	const p = T3ED.newProject({ witness: 'W' });
	const work = tei(PAGE);
	const cs = T3ED.check(p, 'transcribe', { WORK: work, NOTES: '', STATUS: 'done' });
	const low = cs.find(c => c.code === 'low_conf');
	assert.equal(low.level, 'warn', 'one doubtful word in two is a lot, and the check says so');
	assert.match(low.msg, /1 of 2 words read at low confidence, worst first: p\. 1 “ΕΝ” 61%/);
	assert.match(low.msg, /this OCR\/HTR model may not suit this hand/);
	assert.equal(low.at[0].find, 'n="1"');

	// a handful among many is worth a look, not a warning
	const many = '<ab><lb n="1"/>' + Array.from({ length: 40 }, (_, i) => i === 3
		? '<w facs="#a" cert="low">badword</w>' : '<w>good' + i + '</w>').join(' ')
		+ '<certainty target="#a" degree="0.44"/></ab>';
	const few = T3ED.check(p, 'transcribe', { WORK: many, NOTES: '', STATUS: 'done' }).find(c => c.code === 'low_conf');
	assert.equal(few.level, 'info');
	assert.match(few.msg, /1 of 40 words/);

	const pl = T3ED.check(p, 'layout', { WORK: work, NOTES: '', STATUS: 'done' }).find(c => c.code === 'paratext');
	assert.equal(pl.level, 'ok');
	assert.match(pl.msg, /1 running head, 1 page number, 1 marginal note/);
	assert.match(pl.msg, /2 words carry their own boxes/);

	const sure = tei(PAGE, { lowConf: 0.5 });
	assert.equal(T3ED.check(p, 'transcribe', { WORK: sure, NOTES: '', STATUS: 'done' }).find(c => c.code === 'low_conf'), undefined,
		'the threshold is set at import: a page imported with a stricter one carries no flag, so there is nothing to report');
});

test('the import only writes <w> when the approved schema allows it', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.odd = { status: 'approved', cycles: [], approved: { WORK: '<schemaSpec ident="t"><moduleRef key="tei"/><moduleRef key="core" include="p lb pb ab note fw add hi"/></schemaSpec>' } };
	T3ED.importTEI(p, PAGE, { file: 'page.xml' });
	const work = p.phases.transcribe.approved.WORK;
	assert.doesNotMatch(work, /<w\b/, 'no <w> for a schema that does not allow it');
	assert.match(work, /<fw type="header" facs="#page-1-header-1">ΙΩΑΝΝΟΥ<\/fw>/, 'paratext still arrives');
	assert.equal((work.match(/<lb\b/g) || []).length, 2);

	const q = T3ED.newProject({ witness: 'W' });
	q.phases.odd = { status: 'approved', cycles: [], approved: { WORK: '<schemaSpec ident="t"><moduleRef key="tei"/><moduleRef key="core" include="p lb pb ab w note fw add hi certainty"/></schemaSpec>' } };
	T3ED.importTEI(q, PAGE, { file: 'page.xml' });
	assert.match(q.phases.transcribe.approved.WORK, /<w facs="#page-1-line-1-w1" cert="low">ΕΝ<\/w>/, 'and <w> when it does');
});
