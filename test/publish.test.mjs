/*
	The reading edition (js/thread3-publish.js), built from the bundled
	sample's assembled TEI.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = {};
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;

const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));
const html = T3PUB.html(T3ED.edition(project), { DOMParser });

test('the text and its translation face each other, verse by verse', () => {
	assert.match(html, /<div class="facing">/);
	const n = (html.match(/<span class="vn">1:17<\/span>/g) || []).length;
	assert.ok(n >= 3, 'text, translation and apparatus each mark 1:17');
	assert.match(html, /<span class="vn">1:16b<\/span>(<span class="w"[^>]*>)?<span class="supplied">\[καθα\]<\/span>ροὶ/);
});

test('marginal notes sit beside their verse, not in the line', () => {
	const v = html.slice(html.indexOf('id="v1:17"'), html.indexOf('id="v1:18"'));
	assert.match(v, /class="mnote"><span class="where">margin left<\/span> (<span class="w"[^>]*>)?ὅτε(<\/span>)? (<span class="w"[^>]*>)?ἀπέστειλεν/);
});

test('abbreviations print expanded, and the apparatus names its witnesses', () => {
	assert.doesNotMatch(html.slice(html.indexOf('<h2>Text'), html.indexOf('<h2>Apparatus')), /κ̅ς̅/);
	assert.match(html, /καὶ δικαιώσατε<\/span> <span class="wit">Q<\/span>\] δικαιώσατε <span class="wit">B S A Ziegler Rahlfs<\/span>/);
});

test('unverified citations are flagged, and every section is there', () => {
	assert.match(html, /<b>Jeremiah 4:14<\/b> <span class="flag">unverified<\/span>/);
	for (const h of ['Text and translation', 'Apparatus', 'Parallels and reception', 'Commentary', 'Bibliography']) assert.match(html, new RegExp('<h2>' + h + '</h2>'), h);
	assert.match(html, /<b>Q<\/b> Codex Marchalianus/);
});

test('the page is self-contained', () => {
	assert.doesNotMatch(html, /<script[^>]*src=|<link|src="http/);
	assert.match(html, /@media print/);
});

test('the project report summarises each phase, and agrees with its CSV', () => {
	const p = T3ED.upgrade(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8')));
	const r = T3ED.report(p);
	const t = r.phases.find(x => x.stage === 'transcribe');
	assert.equal(t.drafts, 3);
	assert.equal(t.sentBack.length, 2);
	const h = T3PUB.report(r, { date: '2026-10-26' });
	assert.match(h, /15 \/ 16/);
	assert.match(h, /<section id="transcribe">/);
	const csv = T3PUB.reportCSV(r).trim().split('\n');
	assert.equal(csv.length, T3ED.STAGES.length + 1);
	assert.match(csv.find(l => l.startsWith('transcribe,')), /^transcribe,approved,3,2,/);
	assert.deepEqual(T3ED.edited('a\nb\nc', 'a\nB\nc'), { changed: 1, of: 3, share: 1 / 3 });
});

test('multi-view HTML includes diplomatic/normalized toggle, and Word/LaTeX exports build cleanly', () => {
	assert.match(html, /id="vm-dipl"/);
	assert.match(html, /Diplomatic \+ Normalized \+ Translation/);
	assert.match(html, /class="v col-dipl"/);

	const doc = T3PUB.word(T3ED.edition(project), { DOMParser, date: '2026-10-26' });
	assert.match(doc, /urn:schemas-microsoft-com:office:word/);
	assert.match(doc, /<h2>Text and translation<\/h2>(<p><i>[^<]*<\/i><\/p>)?<table>/);
	assert.match(doc, /<h2>Apparatus<\/h2>|class="app-row"/);   // under its unit, lettered, or after the text

	const tex = T3PUB.latex(T3ED.edition(project), { DOMParser, date: '2026-10-26' });
	assert.match(tex, /\\documentclass\[11pt,a4paper\]\{article\}/);
	assert.match(tex, /\\section\*\{Text and Translation\}/);
	assert.match(tex, /\\section\*\{Apparatus\}/);
});

test('the Publish phase adds front matter and settings to every format, and .docx and the site are real zips', () => {
	const p = JSON.parse(JSON.stringify(project));
	T3ED.upgrade(p);
	const blocks = { WORK: '<front><div type="introduction"><head>Introduction</head><p>An edition of page 175.</p></div></front>',
		SETTINGS: JSON.stringify({ formats: ['site', 'docx'], title: 'Isaiah in Q', editor: 'A. Editor', license: 'CC BY 4.0' }) };
	const pub = T3ED.publication(p, blocks);
	assert.match(pub.xml, /<text\b[^>]*><front>/);
	assert.deepEqual(pub.settings.formats, ['site', 'docx']);
	const o = { DOMParser, settings: pub.settings, odd: '<schemaSpec ident="t"/>' };
	assert.match(T3PUB.html(pub.xml, o), /Isaiah in Q[\s\S]*An edition of page 175/);
	assert.match(T3PUB.latex(pub.xml, o), /Isaiah in Q[\s\S]*An edition of page 175/);
	const names = (z) => { const b = Buffer.from(z); assert.equal(b.readUInt32LE(0), 0x04034b50); return b.toString('latin1'); };
	const d = names(T3PUB.docx(pub.xml, o));
	for (const f of ['[Content_Types].xml', 'word/document.xml']) assert.ok(d.includes(f), f);
	const s = names(T3PUB.site(pub.xml, o));
	for (const f of ['index.html', 'edition.xml', 'odd.xml', 'README.txt']) assert.ok(s.includes(f), f);
});

test('a poem publishes line by line, and its diplomatic text by manuscript line', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>P</title></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="diplomatic"><pb n="1r"/><ab><lb n="1"/>HƿÆT ƿE<lb n="2"/>gardena</ab></div>'
		+ '<div type="edition" subtype="normalized"><lg><l n="1">Hwæt we Gardena</l><l n="2">in geardagum</l></lg></div>'
		+ '<div type="translation"><lg><l n="1">Listen, we of the Spear-Danes</l></lg></div></body></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser });
	assert.match(h, /id="v1"><span class="vn">1<\/span>Hwæt we Gardena/);
	assert.match(h, /Listen, we of the Spear-Danes/);
	assert.match(h, /dipl-block[\s\S]*HƿÆT ƿE\s*<br><span class="ln" data-line="2">/);
});

test('the website carries a CETEIcean TEI view when the library is supplied', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader/><text><body><ab n="Isa 1:1"><w>ὅρασις</w><w part="I">ἣν</w></ab></body></text></TEI>';
	const lib = fs.readFileSync(path.join(ROOT, 'js/lib/ceteicean/CETEI.js'), 'utf8');
	const plain = Buffer.from(T3PUB.site(xml, { DOMParser })).toString('latin1');
	assert.ok(!plain.includes('tei.html'), 'no TEI view without the library');
	const s = Buffer.from(T3PUB.site(xml, { DOMParser, ceteicean: lib })).toString('latin1');
	for (const f of ['tei.html', 'CETEI.js']) assert.ok(s.includes(f), f);
	const v = T3PUB.teiView(xml + '<!-- </script> -->', {});
	assert.match(v, /<script src="CETEI.js"><\/script>/);
	assert.ok(!/<\/script> -->/.test(v), 'a literal </script> in the TEI must not end the embedding');
	const files = T3PUB.siteFiles(xml, { DOMParser, ceteicean: lib });
	const readme = files.find(f => f.name === 'README.txt').data;
	assert.match(readme, /CETEIcean licence \(BSD-2-Clause\):\nCopyright \(c\) 2016, Hugh Cayless and Raffaele Viglianti\./);
	assert.match(readme, / Redistributions in binary form must reproduce the above copyright notice/);
});

test('the vendored fonts carry their licences, and no font without redistribution rights is kept', () => {
	for (const f of ['OFL.txt', 'COPYRIGHTS.txt', 'GentiumPlus-R.woff'])
		assert.ok(fs.existsSync(path.join(ROOT, 'js/lib/fonts', f)), f);
	assert.match(fs.readFileSync(path.join(ROOT, 'js/lib/fonts/COPYRIGHTS.txt'), 'utf8'), /SIL International/);
	for (const f of ['Bukyvede.ttf', 'antinoou-webfont.woff', 'estre.ttf', 'sbl_hbrw-webfont.woff'])
		assert.ok(!fs.existsSync(path.join(ROOT, 'js/lib/fonts', f)), f + ' removed (no redistribution right)');
});

test('each verse links to its line on the page image', () => {
	const h = T3PUB.html(T3ED.edition(project), { DOMParser, images: T3PUB.imagesOf(project) });
	const links = h.match(/<a class="facs" href="[^"]+" title="Page image, line [^"]+"/g) || [];
	assert.ok(links.length >= 8, 'most verses of 1:16b–24a get a link, got ' + links.length);
	// the first verse starts on line 1, cut out by the IIIF server
	assert.match(h, /<span class="vn">1:16b<\/span><a class="facs" href="https:\/\/digi\.vatlib\.it\/iiifimage\/[^"]+\/pct:19\.5,14\.25,58,6\.38\/full\/0\/default\.jpg" title="Page image, line 1"/);
	// with no web address for the image there is nothing to link to
	assert.doesNotMatch(html, /class="facs"/);
});

test('words carry lemma and morphology for the popup, with its inline script', () => {
	assert.match(html, /<span class="w" data-id="w-1-16b-3" data-lemma="ἀφαιρέω" data-msd="[^"]+" tabindex="0"/);
	assert.match(html, /<script>\(function\(\)\{function readMsd[\s\S]*?var pop=/);
});

test('aligned translation gives an interlinear view and links words to renderings', () => {
	const tei = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition"><ab n="1"><w xml:id="w-1-1" lemma="λόγος" msd="Case=Nom">λόγος</w> <w xml:id="w-1-2" lemma="καλός">καλός</w></ab></div>'
		+ '<div type="translation"><ab n="1">a <seg corresp="#w-1-2 #w-1-1">good word</seg></ab></div></body></text></TEI>';
	const h = T3PUB.html(tei, { DOMParser });
	assert.match(h, /<label for="vm-inter">Interlinear<\/label>/);
	assert.match(h, /<span class="al" data-src="w-1-2 w-1-1">good word<\/span>/);
	assert.match(h, /data-id="w-1-2"[^>]*>καλός<\/span><span class="ig">good word<\/span>/);
	assert.match(h, /data-id="w-1-1"[^>]*>λόγος<\/span><span class="ig">″<\/span>/);
});

test('wordIds numbers words by verse and keeps ids already given', () => {
	const x = globalThis.T3ED_PARTS.wordIds('<ab n="1:2"><w>a</w> <w xml:id="mine">b</w></ab><milestone unit="verse" n="3"/><w>c</w><w>d</w>');
	assert.match(x, /<w xml:id="w-1-2-1">a<\/w> <w xml:id="mine">b<\/w>/);
	assert.match(x, /<w xml:id="w-3-1">c<\/w><w xml:id="w-3-2">d<\/w>/);
});

test('html: right-to-left text gets dir="rtl", and a second translation is shown whole', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="normalized" xml:lang="hbo"><ab n="1"><w xml:id="w1">בָּרָא</w></ab></div>'
		+ '<div type="translation" xml:lang="en"><ab n="1"><seg corresp="#w1">created</seg></ab></div>'
		+ '<div type="translation" xml:lang="de" resp="#luther"><ab n="1">schuf</ab></div></body></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser });
	assert.match(h, /class="v col-norm" id="v1" lang="hbo" dir="rtl"/);
	assert.match(h, /class="v col-trans" lang="en">/);
	assert.match(h, /<h2>Translation \(luther\)<\/h2><div class="notes" lang="de">.*schuf/s);
});

test('a line break is a word break unless break="no"; the footer dates the build; an empty respStmt is not printed', () => {
	const x = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>L</title><respStmt><resp>editor</resp><name>editor</name></respStmt></titleStmt><publicationStmt><p/></publicationStmt><sourceDesc><p/></sourceDesc></fileDesc></teiHeader>'
		+ '<text><body><div type="edition"><ab>February 13<lb n="2"/>1967<lb n="3"/>Thanks for<lb n="4"/>the pic<lb n="5" break="no"/>ture</ab></div></body></text></TEI>';
	const o = { DOMParser, date: '2026-11-22', settings: { date: '1967-02-13' } };
	const h = T3PUB.html(x, o).replace(/<[^>]+>/g, '');
	assert.match(h, /February 13\s+1967\s+Thanks for\s+the picture/);
	assert.match(T3PUB.html(x, o), /THREAD3 on 2026-11-22/);
	assert.doesNotMatch(T3PUB.html(x, o), /editor editor/);
	const tex = T3PUB.latex(x, o);
	assert.match(tex, /13 1967/); assert.match(tex, /picture/); assert.match(tex, /IfFontExistsTF\{Gentium Plus\}/);
});

test("a project's look sets the export's accent and font, and rejects anything else", () => {
	const h = T3PUB.html(T3ED.edition(project), { DOMParser, look: { accent: '#225588', font: '"Noto Serif", serif' } });
	assert.match(h, /:root \{ --accent: #225588; \}/);
	assert.match(h, /body \{ font-family: "Noto Serif", serif; \}/);
	assert.equal(T3PUB.lookCSS({ look: { accent: 'red; } body { display:none', font: 'x; } <script>' } }), 'body { font-family: x  script>; }\n');
	assert.equal(T3PUB.lookCSS({}), '');
});

test('the edition page loads every part of T3PUB, in order, before thread3-publish.js', () => {
	const htmlSrc = fs.readFileSync(path.join(ROOT, 'modules/edition/index.html'), 'utf8');
	const src = [...htmlSrc.matchAll(/<script src="\.\.\/\.\.\/js\/([^"]+)\.js"/g)].map(m => m[1]);
	const want = scripts(['thread3-publish']).map(f => path.relative(path.join(ROOT, 'js'), f).replace(/\.js$/, ''));
	assert.deepEqual(src.filter(s => want.includes(s)), want);
});

test('T3PUB.docx honors look.font and RTL xml:lang bidi settings', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>Hebrew</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="normalized" xml:lang="hbo"><ab n="1:1">בְּרֵאשִׁית</ab></div></body></text></TEI>';
	const s = Buffer.from(T3PUB.docx(xml, { DOMParser, look: { font: '"Ezra SIL", serif' } })).toString('latin1');
	assert.match(s, /w:ascii="Ezra SIL"/);
	assert.match(s, /w:val="hbo" w:bidi="hbo"/);
	assert.match(s, /<w:bidi\/>/);
});

test('T3ED.IMPORTERS accepts registered importers', () => {
	assert.ok(Array.isArray(T3ED.IMPORTERS) && T3ED.IMPORTERS.length >= 5);
	const before = T3ED.IMPORTERS.length;
	T3ED.registerImporter({
		id: 'custom-test',
		detect: s => /^CUSTOM_FORMAT:/.test(s),
		read: (_hit, s) => ({ transcribe: '<div type="edition">' + s.replace(/^CUSTOM_FORMAT:/, '') + '</div>' })
	});
	try {
		assert.deepEqual(T3ED.readTEI('CUSTOM_FORMAT:<ab>hello</ab>'), { transcribe: '<div type="edition"><ab>hello</ab></div>' });
	} finally {
		T3ED.IMPORTERS.length = before;
	}
});

test('prose <p>/<s> editions publish text, translation, essay commentary, and <back><listBibl> across all formats', () => {
	const proseTei = '<TEI xmlns="http://www.tei-c.org/ns/1.0">'
		+ '<teiHeader><fileDesc><titleStmt><title>Louis XVI Message</title></titleStmt><publicationStmt><p>Draft</p></publicationStmt><sourceDesc><msDesc><msIdentifier><repository>British Library</repository><idno>Zweig MS 169</idno></msIdentifier></msDesc></sourceDesc></fileDesc>'
		+ '<profileDesc><langUsage><language ident="fr">French</language><language ident="en">English</language></langUsage></profileDesc></teiHeader>'
		+ '<text><body>'
		+ '<div type="edition" subtype="diplomatic"><pb facs="#Front_page"/><p><s xml:id="s1"><w xml:id="s1w1" lemma="à" msd="ADP">a</w> <w xml:id="s1w2">l\'Assemblee</w></s></p><p><s xml:id="s2">J\'ai chargé le Ministre.<lb/>Vienne.</s></p></div>'
		+ '<div type="edition" subtype="normalized"><pb facs="#Front_page"/><p><s xml:id="n1"><w xml:id="n1w1" lemma="à" msd="ADP">À</w> <w xml:id="n1w2" lemma="assemblée" msd="NOUN">l\'Assemblée</w></s></p><p><s xml:id="n2"><w xml:id="n2w1">J\'ai</w> <w xml:id="n2w2">chargé</w> le Ministre.</s></p></div>'
		+ '<div type="translation" xml:lang="en"><p corresp="#s1"><s xml:id="tr1" corresp="#s1 #n1">To the Assembly</s></p><p corresp="#s2"><s xml:id="tr2" corresp="#s2 #n2">I instructed the Minister.</s></p></div>'
		+ '<div type="commentary"><head>Historical and Textual Commentary</head><p>Written on <date when="1791-12-31">31 December 1791</date>.</p></div>'
		+ '</body><back><listBibl><bibl xml:id="R1">British Library Zweig MS 169 facsimile.</bibl></listBibl></back></text></TEI>';

	const h = T3PUB.html(proseTei, { DOMParser });
	assert.match(h, /class="v col-dipl" lang="fr"[^>]*>[\s\S]*data-id="s1w1"[^>]*>a</);
	assert.match(h, /class="v col-norm" lang="fr"[^>]*>[\s\S]*À[\s\S]*l'Assemblée/);
	assert.match(h, /class="v col-trans" lang="en"[^>]*>[\s\S]*To the Assembly/);
	assert.match(h, /class="v col-trans" lang="en"[^>]*>[\s\S]*I instructed the Minister\./);
	assert.match(h, /<span class="pb">Front page<\/span>/);
	assert.ok(!/>p\. </.test(h), 'empty pb label must not render');
	assert.match(h, /<h2>Commentary<\/h2><div class="notes"><h3>Historical and Textual Commentary<\/h3>\s*<p>Written on 31 December 1791\.<\/p><\/div>/);
	assert.match(h, /<h2>Bibliography<\/h2><div class="bibl"><p>British Library Zweig MS 169 facsimile\.<\/p><\/div>/);
	assert.match(h, /<script>\(function\(\)\{function readMsd[\s\S]*?var pop=/);

	const w = T3PUB.word(proseTei, { DOMParser });
	assert.match(w, /<tr><td[^>]*>[\s\S]*À[\s\S]*l'Assemblée(?:<\/span>)?<\/td><td[^>]*>To the Assembly<\/td><\/tr>/);
	assert.match(w, /<h2>Commentary<\/h2>(<div class="notes">)?<h3>Historical and Textual Commentary<\/h3>\s*<p>Written on 31 December 1791\.<\/p>/);
	assert.match(w, /<h2>Bibliography<\/h2>(<div class="bibl">)?<p>British Library Zweig MS 169 facsimile\.<\/p>/);

	const dx = Buffer.from(T3PUB.docx(proseTei, { DOMParser })).toString('utf8');
	assert.match(dx, /w:val="fr"/);
	assert.match(dx, /Historical and Textual Commentary/);
	assert.match(dx, /Written on 31 December 1791\./);
	assert.match(dx, /British Library Zweig MS 169 facsimile\./);

	const tx = T3PUB.latex(proseTei, { DOMParser });
	assert.match(tx, /À l'Assemblée[\s\S]*\\textit\{To the Assembly\}/);
	assert.match(tx, /\\section\*\{Commentary\}[\s\S]*\\subsection\*\{Historical and Textual Commentary\}[\s\S]*Written on 31 December 1791\.\\par/);
	assert.match(tx, /\\section\*\{Bibliography\}[\s\S]*\\item British Library Zweig MS 169 facsimile\./);
});

test('standOff translation-alignment renders interlinear view and unnumbered <p> units align positionally', () => {
	const standOffTei = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>P</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="normalized" xml:lang="fr"><p><w xml:id="fw1" lemma="bonjour">Bonjour</w> <w xml:id="fw2" lemma="ami">ami</w></p><p><w xml:id="fw3">Merci</w></p></div>'
		+ '<div type="translation" xml:lang="en"><p><w xml:id="ew1">Hello</w> <w xml:id="ew2">friend</w></p><p><w xml:id="ew3">Thanks</w></p></div>'
		+ '</body></text>'
		+ '<standOff><linkGrp type="translation-alignment"><link target="#fw1 #fw2 #ew1 #ew2"/><link target="#fw3 #ew3"/></linkGrp></standOff></TEI>';
	const h = T3PUB.html(standOffTei, { DOMParser });
	assert.match(h, /<label for="vm-inter">Interlinear<\/label>/);
	assert.match(h, /data-id="fw1"[^>]*>Bonjour<\/span><span class="ig">Hello friend<\/span>/);
	assert.match(h, /data-id="fw2"[^>]*>ami<\/span><span class="ig">″<\/span>/);
	assert.match(h, /data-id="fw3"[^>]*>Merci<\/span><span class="ig">Thanks<\/span>/);
	assert.match(h, /<div class="v col-norm" lang="fr"><span class="w" data-id="fw1"[^>]*>Bonjour<\/span> <span class="w" data-id="fw2"[^>]*>ami<\/span><\/div><div class="v col-trans" lang="en"><span class="w" data-id="ew1">Hello<\/span> <span class="w" data-id="ew2">friend<\/span><\/div>/);
});

test('epub produces a valid EPUB 3 ZIP with mimetype, container.xml, content.opf, nav and edition.xhtml', () => {
	const tei = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>Sample</title></titleStmt></fileDesc></teiHeader><text><body><div type="edition"><ab n="1">Hello world</ab></div></body></text></TEI>';
	const bytes = T3PUB.epub(tei, { DOMParser, title: 'Sample Edition', editor: 'Ken' });
	assert.ok(bytes instanceof Uint8Array && bytes.length > 200);
	const txt = Buffer.from(bytes).toString('utf8');
	assert.match(txt, /mimetypeapplication\/epub\+zip/);
	assert.match(txt, /META-INF\/container\.xml/);
	assert.match(txt, /OEBPS\/content\.opf/);
	assert.match(txt, /OEBPS\/edition\.xhtml/);
	assert.match(txt, /Sample Edition/);
});

test('the LaTeX carries the PDF/UA prerequisites: tagging metadata, language and title', () => {
	const tex = T3PUB.latex('<TEI xmlns="http://www.tei-c.org/ns/1.0" xml:lang="grc"><teiHeader><fileDesc><titleStmt><title>Isaiah</title></titleStmt></fileDesc></teiHeader><text><body><div type="edition"><ab n="1">λόγος</ab></div></body></text></TEI>', { DOMParser, settings: { editor: 'K. P.' } });
	const lines = tex.split('\n');
	assert.ok(lines.findIndex(l => l.startsWith('\\DocumentMetadata{')) < lines.findIndex(l => l.startsWith('\\documentclass')), 'metadata before the class');
	assert.match(tex, /\\providecommand\\DocumentMetadata\[1\]\{\}/);
	assert.match(tex, /\\DocumentMetadata\{lang=grc, pdfversion=2\.0, pdfstandard=ua-2, testphase=latest\}/);
	assert.match(tex, /\\hypersetup\{pdftitle=\{Isaiah\}, pdfauthor=\{K\. P\.\}, pdflang=\{grc\}, pdfdisplaydoctitle=true\}/);
});
