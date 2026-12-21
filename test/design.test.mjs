/*
	Publication design (T3PUB.designCSS): named styles stored as data and
	compiled to CSS for the web page, the print layer and @page.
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
globalThis.window = globalThis.window || {};
for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8'));

test('character and paragraph properties compile to declarations on the style\'s selector', () => {
	const css = T3PUB.designCSS({ base: { styles: {
		verseNum: { bold: true, italic: true, underline: true, smallCaps: true, color: '#aa0000', size: '0.8em', position: 'sup', letterSpacing: '0.05em', transform: 'uppercase' },
		text: { align: 'justify', lineHeight: '1.7', spaceBefore: '0', spaceAfter: '1em', indent: '2em', marginLeft: '1cm' },
		bibliography: { hanging: '1.5em' } } } });
	assert.match(css, /\.vn \{ font-size: 0\.8em; color: #aa0000; font-weight: 700; font-style: italic; font-variant: small-caps; text-decoration: underline; vertical-align: super; letter-spacing: 0\.05em; text-transform: uppercase; \}/);
	assert.match(css, /\.v \{ text-align: justify; line-height: 1\.7; margin-top: 0; margin-bottom: 1em; margin-left: 1cm; text-indent: 2em; \}/);
	assert.match(css, /\.bibl p \{ padding-left: 1\.5em; text-indent: -1\.5em; \}/);
});

test('false removes a default; absent inherits it', () => {
	assert.equal(T3PUB.designCSS({ base: { styles: { verseNum: { bold: false, italic: false, underline: false } } } }),
		'.vn { font-weight: 400; font-style: normal; text-decoration: none; }\n');
	assert.equal(T3PUB.designCSS({ base: { styles: { verseNum: {} } } }), '');
	assert.equal(T3PUB.designCSS({}), '');
	assert.equal(T3PUB.designCSS(null), '');
});

test('invalid values are dropped, never emitted', () => {
	const css = T3PUB.designCSS({ base: { global: { color: 'red; } body{display:none', size: '12 px', font: 'x; } </style><script>' },
		styles: { gap: { color: 'javascript:1', size: 'calc(1px)', align: 'evil', position: 'up', transform: 'x' } } } });
	assert.doesNotMatch(css, /display:none|<|calc|evil|javascript|\.gap/);
	assert.match(css, /body \{ font-family: x  \/stylescript; \}/);
});

test('whole-page settings, accent and per-script fonts', () => {
	const css = T3PUB.designCSS({ base: { global: { font: '"Brill", serif', size: '18px', lineHeight: '1.6', accent: '#123456', color: '#111111', width: '900px', fontGreek: '"GFS Didot"', fontEthiopic: 'Abyssinica SIL' } } });
	assert.match(css, /:root \{ --ink: #111111; --accent: #123456; \}/);
	assert.match(css, /body \{ font-family: "Brill", serif; font-size: 18px; line-height: 1\.6; max-width: 900px; \}/);
	assert.match(css, /:lang\(grc\), :lang\(el\) \{ font-family: "GFS Didot"; \}/);
	assert.match(css, /:lang\(gez\), :lang\(am\) \{ font-family: Abyssinica SIL; \}/);
});

test('the print layer sits inside @media print, with page setup in @page', () => {
	const css = T3PUB.designCSS({ base: { styles: { verseNum: { color: '#aa0000' } } }, print: { global: { size: '10pt' }, styles: { verseNum: { color: '#000000' } },
		page: { size: '6x9', marginTop: '2cm', marginBottom: '2.5cm', marginInner: '2cm', marginOuter: '1.5cm', pageNumbers: 'bottom-outer', runningHead: 'The "Death" of Joseph', columns: 2 } } });
	const [web, print] = css.split('@media print {');
	assert.match(web, /\.vn \{ color: #aa0000; \}/);
	assert.match(print, /body \{ font-size: 10pt; \}\n\.vn \{ color: #000000; \}\n\}/);
	assert.match(css, /@page \{ size: 6in 9in; margin-top: 2cm; margin-bottom: 2\.5cm; @top-center \{ content: "The Death of Joseph"; font-size: 9pt; font-style: italic; \} \}/);
	assert.match(css, /@page :left \{ margin-right: 2cm; margin-left: 1\.5cm; @bottom-left \{ content: counter\(page\); font-size: 9pt; \} \}/);
	assert.match(css, /@page :right \{ margin-left: 2cm; margin-right: 1\.5cm; @bottom-right \{ content: counter\(page\); font-size: 9pt; \} \}/);
	assert.match(css, /@media print \{ \.notes, \.app \{ column-count: 2;/);
	assert.match(T3PUB.designCSS({ print: { page: { size: 'A4', orientation: 'landscape', pageNumbers: 'bottom-center' } } }), /@page \{ size: A4 landscape; @bottom-center \{ content: counter\(page\); font-size: 9pt; \} \}/);
	assert.equal(T3PUB.designCSS({ print: { page: { size: 'Folio', pageNumbers: 'sideways' } } }), '\n');
});

test('every preset compiles, and every style key names a selector the page uses', () => {
	for (const [k, p] of Object.entries(T3PUB.DESIGN_PRESETS)) assert.equal(typeof T3PUB.designCSS(p.design), 'string', k);
	assert.match(T3PUB.designCSS(T3PUB.DESIGN_PRESETS.reader.design), /\.ln \{ display: none; \}/);
	const h = T3PUB.html(T3ED.edition(project), { DOMParser });
	for (const c of ['v', 'vn', 'app', 'wit', 'bibl']) assert.match(h, new RegExp('class="[^"]*\\b' + c + '\\b'), c);
	for (const t of ['<header>', '<h2', '<footer']) assert.ok(h.includes(t), t);
});

test('the reading page carries the design after the built-in CSS and before the raw overrides', () => {
	const h = T3PUB.html(T3ED.edition(project), { DOMParser, design: { base: { styles: { gap: { color: '#00aa00' } } } }, style: { web: 'gap { color: #990000 }' } });
	const a = h.indexOf('.gap { color: #00aa00; }'), b = h.indexOf('.gap { color: #990000 }'), c = h.indexOf('.supplied, .gap { color: var(--soft); }');
	assert.ok(c >= 0 && a > c && b > a, [a, b, c].join());
});

// the print design carried into Word (.docx and .doc) and LaTeX
const DESIGN = { base: { global: { font: 'Brill, serif', size: '12pt', lineHeight: '1.5', fontEthiopic: 'Abyssinica SIL' },
	styles: { verseNum: { bold: false, color: '#aa0000', smallCaps: true }, sigla: { italic: false, underline: true }, text: { align: 'justify', spaceAfter: '6pt', indent: '1em' } } },
	print: { global: { size: '10pt' }, styles: { heading: { color: '#003366', italic: true } },
		page: { size: '6x9', marginTop: '2cm', marginBottom: '2cm', marginInner: '2.5cm', marginOuter: '1.5cm', pageNumbers: 'bottom-outer', runningHead: 'Death of Joseph' } } };

test('designLayer lays print over base, and lenPt converts lengths', () => {
	const l = T3PUB.designLayer(DESIGN, 'print');
	assert.equal(l.global.size, '10pt'); assert.equal(l.global.font, 'Brill, serif');
	assert.equal(l.styles.verseNum.color, '#aa0000'); assert.equal(l.styles.heading.italic, true);
	assert.equal(T3PUB.designLayer(DESIGN, 'web').global.size, '12pt');
	assert.equal(T3PUB.designLayer(DESIGN, 'web').styles.heading, undefined);
	assert.equal(T3PUB.lenPt('1in'), 72); assert.equal(T3PUB.lenPt('2em', 10), 20); assert.equal(T3PUB.lenPt('bad'), null);
});

test('.docx gets named styles, page size, mirrored margins and an outer page number from the design', () => {
	const xml = T3ED.edition(project);
	const plain = Buffer.from(T3PUB.docx(xml, { DOMParser })).toString('utf8');
	assert.doesNotMatch(plain, /VerseNum|footer1/);
	const s = Buffer.from(T3PUB.docx(xml, { DOMParser, design: DESIGN })).toString('utf8');
	assert.match(s, /<w:style w:type="character" w:customStyle="1" w:styleId="VerseNum">.*?<w:b w:val="0"\/>.*?<w:smallCaps\/>.*?<w:color w:val="AA0000"\/>/);
	assert.match(s, /w:styleId="Sigla">.*?<w:i w:val="0"\/>.*?<w:u w:val="single"\/>/);
	assert.match(s, /w:styleId="EditedText">.*?<w:spacing w:after="120"\/><w:ind w:firstLine="200"\/><w:jc w:val="both"\/>/);
	assert.match(s, /<w:rStyle w:val="VerseNum"\/>/, 'verse numbers use the style');
	assert.match(s, /<w:pStyle w:val="EditedText"\/>/, 'the edited text uses its paragraph style');
	assert.match(s, /w:ascii="Brill".*?w:cs="Abyssinica SIL".*?<w:sz w:val="20"\/>/, 'body font, script font and print size');
	assert.match(s, /w:styleId="Heading1">.*?<w:i\/>.*?<w:color w:val="003366"\/>/);
	assert.match(s, /<w:pgSz w:w="8640" w:h="12960"\/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1417"/);
	assert.match(s, /<w:footerReference w:type="default" r:id="rIdF\d"\/>/);
	assert.match(s, /<w:mirrorMargins\/><w:evenAndOddHeaders\/>/);
	assert.match(s, /<w:ftr [^>]*><w:p><w:pPr><w:jc w:val="right"\/><\/w:pPr>.*?PAGE/);
	assert.match(s, /<w:hdr [^>]*>.*?Death of Joseph/);
	assert.match(s, /PartName="\/word\/footer\d\.xml"/);
});

test('.doc HTML embeds the design as CSS on classes the export uses', () => {
	const h = T3PUB.word(T3ED.edition(project), { DOMParser, design: DESIGN });
	assert.match(h, /<b class="vn">/);
	assert.match(h, /\.vn \{ font-weight: 400; color: #aa0000|\.vn \{ color: #aa0000; font-weight: 400/);
	assert.match(h, /body \{ font-family: Brill, serif; font-size: 10pt/);
	assert.doesNotMatch(T3PUB.word(T3ED.edition(project), { DOMParser }), /font-family: Brill/);
});

test('LaTeX gets geometry, fonts, size, running head, page numbers and style macros', () => {
	const xml = T3ED.edition(project);
	const plain = T3PUB.latex(xml, { DOMParser });
	assert.doesNotMatch(plain, /ThreadVerseNum|geometry/);
	const t = T3PUB.latex(xml, { DOMParser, design: DESIGN });
	assert.match(t, /\\documentclass\[10pt,twoside,a4paper\]\{article\}/);
	assert.match(t, /\\usepackage\[paperwidth=432pt,paperheight=648pt,top=56\.69pt,bottom=56\.69pt,inner=70\.87pt,outer=42\.52pt\]\{geometry\}/);
	assert.match(t, /\\setmainfont\{Brill\}/);
	assert.match(t, /\\newfontfamily\\ethiopicfont\{Abyssinica SIL\}/);
	assert.match(t, /\\linespread\{1\.25\}/);
	assert.match(t, /\\fancyhead\[C\]\{\\small\\itshape Death of Joseph\}/);
	assert.match(t, /\\fancyfoot\[LE,RO\]\{\\thepage\}/);
	assert.match(t, /\\newcommand\{\\ThreadVerseNum\}\[1\]\{\\textcolor\[HTML\]\{AA0000\}\{\\textmd\{\\textsc\{#1\}\}\}\}/);
	assert.match(t, /\\newcommand\{\\ThreadSigla\}\[1\]\{\\textup\{\\uline\{#1\}\}\}/);
	assert.match(t, /\\noindent\\ThreadVerseNum\{/);
});

test('two columns, heading and title styles, and the script font reach LaTeX and Word', () => {
	const xml = T3ED.edition(project);
	const D2 = JSON.parse(JSON.stringify(DESIGN));
	D2.base.global.fontGreek = 'GFS Didot'; D2.print.page.columns = 2; D2.print.styles.title = { smallCaps: true, color: '#112233' };
	const t = T3PUB.latex(xml, { DOMParser, design: D2 });
	assert.match(t, /\\usepackage\{multicol\}/);
	assert.match(t, /\\begin\{multicols\}\{2\}\n\\section\*\{Apparatus\}/);
	assert.match(t, /\\end\{multicols\}/);
	assert.match(t, /\\titleformat\*\{\\section\}\{\\normalfont\\Large\\bfseries\\itshape\\color\[HTML\]\{003366\}\}/);
	assert.match(t, /\\title\{\{\\scshape\\color\[HTML\]\{112233\} /);
	assert.match(t, /\\newcommand\{\\ThreadText\}\[1\]\{\{\\greekfont #1\}\}/, 'the Greek text switches to the Greek font');
	assert.doesNotMatch(T3PUB.latex(xml, { DOMParser, design: DESIGN }), /multicol/);
	const s = Buffer.from(T3PUB.docx(xml, { DOMParser, design: D2 })).toString('utf8');
	assert.match(s, /<w:p><w:pPr><w:sectPr>.*?<\/w:sectPr><\/w:pPr><\/w:p><w:p>.*?Apparatus/, 'a section break before the apparatus');
	assert.match(s, /<w:type w:val="continuous"\/><w:pgSz.*?<w:cols w:num="2"/);
	assert.doesNotMatch(Buffer.from(T3PUB.docx(xml, { DOMParser, design: DESIGN })).toString('utf8'), /w:cols/);
});
