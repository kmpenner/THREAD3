/*
	cli/commands-pdfpages.mjs - pages of a PDF as a project's page images, made with the user's own pdftoppm (Poppler).
	The PDF is a file the editor already has: nothing is fetched. Google Books, for one, answers a request for a page
	picture with "image not available", and refuses programs that ask often.
*/
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fs, path, T3ED, load, save, sha } from './lib.mjs';

// "30-33,40" -> [30, 31, 32, 33, 40]
export function pageList(s) {
	const out = [];
	for (const part of String(s).split(',')) {
		const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part);
		if (!m || !+m[1] || (m[2] && +m[2] < +m[1])) throw new Error(`--pages ${s}: give the PDF's pages as 30, 30-33 or 30-33,40`);
		if ((m[2] || m[1]) - m[1] >= 1000) throw new Error(`--pages ${s}: too many pages at once`);
		for (let n = +m[1]; n <= +(m[2] || m[1]); n++) if (!out.includes(n)) out.push(n);
	}
	return out;
}
function runs(a) {
	const out = [];
	for (const n of a) { const r = out[out.length - 1]; if (r && r[1] === n - 1) r[1] = n; else out.push([n, n]); }
	return out;
}
const spell = a => runs(a).map(r => r[0] === r[1] ? r[0] : r.join('–')).join(', ');
const whole = (o, k, least) => {
	if (o[k] === undefined) return null;
	if (!/^\d+$/.test(o[k]) || +o[k] < least) throw new Error(`--${k} takes a number, ${least} or more`);
	return +o[k];
};

export const pdfPagesCommands = {
	'pdf-pages'(dir, o) {
		if (typeof o.file !== 'string') throw new Error('give --file BOOK.pdf');
		if (typeof o.pages !== 'string') throw new Error("give --pages, counting the PDF's own pages: --pages 30-33");
		if (!fs.existsSync(o.file)) throw new Error(`no file ${o.file}`);
		const pdf = fs.readFileSync(o.file);
		if (!pdf.subarray(0, 1024).includes('%PDF-')) throw new Error(`${o.file} is not a PDF. A download that was refused is often a web page saved under the book's name: open it and see`);
		const want = pageList(o.pages), first = whole(o, 'printed', 1), dpi = whole(o, 'dpi', 72) || 300;
		if (dpi > 1200) throw new Error('--dpi takes 1200 at most');
		const printed = n => first + n - want[0];
		if (first && want.some(n => printed(n) < 1)) throw new Error('--printed is the number on the first page listed; a page before it would have none');
		const p = load(dir), names = want.map(n => first ? `p${printed(n)}.jpg` : `pdf-${n}.jpg`);
		for (const m of p.materials) for (const im of m.images || []) if (names.includes(im.name)) throw new Error(`${im.name} is already in ${m.id}. Nothing was added`);
		const book = typeof o.source === 'string' ? T3ED.googleBook(o.source) : null;
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3pdf-'));
		let images;
		try {
			images = want.map((n, i) => {
				const at = path.join(tmp, String(n));
				const r = spawnSync('pdftoppm', ['-r', String(dpi), '-f', String(n), '-l', String(n), '-singlefile', '-jpeg', '-jpegopt', 'quality=90', path.resolve(o.file), at], { encoding: 'utf8', timeout: 120000 });
				if (r.error && r.error.code === 'ENOENT') throw new Error('pdftoppm was not found. It is part of Poppler: install poppler-utils (Linux) or poppler (Homebrew)');
				if (r.error || r.status !== 0 || !fs.existsSync(at + '.jpg')) throw new Error(`page ${n} of ${path.basename(o.file)} could not be made into an image: ${(r.stderr || (r.error && r.error.message) || '').trim().split('\n').pop() || 'the PDF may have fewer pages'}`);
				return { name: names[i], url: 'data:image/jpeg;base64,' + fs.readFileSync(at + '.jpg').toString('base64') };
			});
		} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
		const provenance = [
			typeof o.provenance === 'string' ? o.provenance.replace(/\.?\s*$/, '.') : '',
			book ? `Google Books ${book.id}, ${book.url}.` : typeof o.source === 'string' ? `${o.source} .` : '',
			`PDF page${want.length === 1 ? '' : 's'} ${spell(want)}${first ? ` (printed page${want.length === 1 ? '' : 's'} ${spell(want.map(printed))})` : ''} of ${path.basename(o.file)}, sha256 ${sha(pdf)}, made into images at ${dpi} dpi with pdftoppm.`,
			book ? 'A “Digitized by Google” mark on a page is not part of the book.' : ''
		].filter(Boolean).join(' ');
		const label = typeof o.label === 'string' ? o.label : first ? `${want.length === 1 ? 'p.' : 'pp.'} ${spell(want.map(printed))}` : `PDF pages ${spell(want)} of ${path.basename(o.file)}`;
		const m = T3ED.addMaterial(p, { kind: 'images', label, provenance, images });
		save(dir, p);
		console.log(`Added ${m.id}: ${images.length} page image${images.length === 1 ? '' : 's'} (${names.join(', ')}).`);
		for (const g of T3ED.repeatedImages(images)) console.log(`Look at ${g.join(', ')}: they are the same picture. Blank pages can be; pages of text cannot.`);
		if (first) console.log(`Open ${names[0]} and check that ${first} is the number printed on it.`);
		if (images.length > 10) console.log('That is a lot for one project: an edition goes best with a section of up to about ten pages.');
	}
};
