/* Pages of a PDF as page images (cli/commands-pdfpages.mjs), Google Books addresses, and one picture under several names. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { ROOT, scripts } from './scripts.mjs';
globalThis.window = globalThis;
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

const CLI = path.join(ROOT, 'cli/thread3.mjs'), tmp = fs.mkdtempSync(path.join(ROOT, 'scratch', 'pdf-pages-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (...a) => { const r = spawnSync('node', [CLI, ...a], { encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
const noPoppler = spawnSync('pdftoppm', ['-v']).error ? 'pdftoppm is not installed' : false;

// a PDF with one line of text to a page; '' is a blank page
function makePDF(file, texts) {
	const kids = texts.map((t, i) => `${4 + 2 * i} 0 R`).join(' ');
	const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${texts.length} /Kids [${kids}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
	texts.forEach((t, i) => {
		const s = t ? `BT /F1 24 Tf 20 100 Td (${t}) Tj ET` : '';
		objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
	});
	let out = '%PDF-1.4\n'; const at = [];
	objs.forEach((b, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
	const x = out.length;
	out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
	fs.writeFileSync(file, out, 'latin1');
}
const PDF = path.join(tmp, 'book.pdf');
makePDF(PDF, ['one', 'two', 'three', '', '', 'six']);
let n = 0;
const project = () => { const d = path.join(tmp, 'p' + ++n); assert.ok(run('new', d, '--witness', 'W', '--section', 'S').ok); return d; };
const read = d => JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8'));

test('pages are listed as the PDF counts them', () => {
	const plan = (pages, o) => T3ED.pdfPlan({ file: 'b.pdf', how: 'h', pages, ...o }), pageList = s => plan(s).pages;
	assert.deepEqual(pageList('30-33,40'), [30, 31, 32, 33, 40]);
	assert.deepEqual(pageList('5, 5-6'), [5, 6]);
	assert.throws(() => plan('4-7', { count: 6 }), /b\.pdf has 6 pages, so there is no page 7/);
	assert.throws(() => plan('9,3', { printed: 2 }), /a page before it/);
	assert.deepEqual([plan('9', { printed: '12' }).label, plan('9-10').label], ['p. 12', 'PDF pages 9–10 of b.pdf']);
	for (const bad of ['', '0', '7-3', 'xii', '3-', '1-99999']) assert.throws(() => pageList(bad), /^Error: Pages/, bad);
});

test('a Google Books address gives the book, and tells a page picture', () => {
	const id = 'ALgpAAAAYAAJ', clean = 'https://books.google.com/books?id=' + id;
	for (const u of ['https://books.google.ca/books?id=ALgpAAAAYAAJ&newbks=1&printsec=frontcover&hl=en#v=onepage&q&f=false',
		'https://www.google.com/books/edition/_/ALgpAAAAYAAJ?hl=en', 'https://books.google.co.uk/books/about/X.html?id=ALgpAAAAYAAJ'])
		assert.deepEqual(T3ED.googleBook(u), { id, url: clean, image: false }, u);
	assert.equal(T3ED.googleBook('https://books.google.com/books/content?id=ALgpAAAAYAAJ&pg=PA20&img=1').image, true);
	for (const u of ['', 'ALgpAAAAYAAJ', 'https://books.google.com/', 'https://books.google.com.evil.example/books?id=ALgpAAAAYAAJ',
		'https://archive.org/books?id=ALgpAAAAYAAJ', 'javascript:alert(1)']) assert.equal(T3ED.googleBook(u), null, u);
});

test('one picture under several names is found', () => {
	const im = (name, url) => ({ name, url });
	assert.deepEqual(T3ED.repeatedImages([im('a', 'x'), im('b', 'y'), im('c', 'x'), im('d', '')]), [['a', 'c']]);
	assert.deepEqual(T3ED.repeatedImages([im('a', 'x')]), []);
	assert.deepEqual(T3ED.repeatedImages(), []);
});

test('the pages asked for come in, named by printed page, with their source', { skip: noPoppler }, () => {
	const d = project(), r = run('pdf-pages', d, '--file', PDF, '--pages', '2-3,6', '--printed', '17', '--dpi', '72', '--source', 'https://books.google.ca/books?id=ALgpAAAAYAAJ&hl=en');
	assert.ok(r.ok, r.out);
	const m = read(d).materials[0];
	assert.deepEqual(m.images.map(i => i.name), ['p17.jpg', 'p18.jpg', 'p21.jpg']);
	for (const i of m.images) assert.deepEqual([...Buffer.from(i.url.split(',')[1], 'base64').subarray(0, 2)], [0xff, 0xd8]);
	assert.equal(new Set(m.images.map(i => i.url)).size, 3, 'three different pages');
	assert.match(m.provenance, /Google Books ALgpAAAAYAAJ, https:\/\/books\.google\.com\/books\?id=ALgpAAAAYAAJ \. PDF pages 2–3, 6 \(printed pages 17–18, 21\) of book\.pdf, sha256 [0-9a-f]{64}, made into images at 72 dpi/);
	assert.equal(m.label, 'pp. 17–18, 21');
	const again = run('pdf-pages', d, '--file', PDF, '--pages', '3', '--printed', '18');
	assert.ok(!again.ok); assert.match(again.out, /p18\.jpg is already in R1/);
	assert.equal(read(d).materials.length, 1);
});

test('identical pages are pointed out, and still added', { skip: noPoppler }, () => {
	const d = project(), r = run('pdf-pages', d, '--file', PDF, '--pages', '3-5', '--dpi', '72');
	assert.ok(r.ok, r.out);
	assert.match(r.out, /Look at pdf-4\.jpg, pdf-5\.jpg: they are the same picture/);
	assert.equal(read(d).materials[0].images.length, 3);
});

test('a page the PDF lacks, or a file that is no PDF, adds nothing', { skip: noPoppler }, () => {
	const d = project(), web = path.join(tmp, 'refused.pdf');
	fs.writeFileSync(web, '<html>We are sorry</html>');
	const a = run('pdf-pages', d, '--file', PDF, '--pages', '6-7'), b = run('pdf-pages', d, '--file', web, '--pages', '1');
	assert.ok(!a.ok); assert.match(a.out, /page 7 of book\.pdf/);
	assert.ok(!b.ok); assert.match(b.out, /is not a PDF/);
	for (const bad of [['--printed', 'xii'], ['--dpi', '5']]) assert.ok(!run('pdf-pages', d, '--file', PDF, '--pages', '1', ...bad).ok, bad.join(' '));
	assert.equal(read(d).materials.length, 0);
});
