/*
	cli/commands-blind-check.mjs - a measured error rate for the approved text: --draw picks lines at random and writes a
	page for a second reader, --read takes the readings and writes a page for the editor, --settle takes the decisions.
	The rules are in js/edition/blind-check.js, the pages in blind-sheet.mjs.
*/
import crypto from 'node:crypto';
import { fs, path, T3ED, load, save } from './lib.mjs';
import { bytes, imageOf } from './commands-check.mjs';
import { magick } from './strips.mjs';
import { blindHTML } from './blind-sheet.mjs';

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
// one line of a page image, with a little room round it
function crop(buf, size, l) {
	const q = l.points.split(' ').map(p => p.split(',').map(Number)), xs = q.map(p => p[0]), ys = q.map(p => p[1]), sx = size[0] / (l.width || size[0]), sy = size[1] / (l.height || size[1]), h = Math.max(...ys) - Math.min(...ys);
	const x0 = Math.max(0, Math.floor((Math.min(...xs) - h * 1.5) * sx)), y0 = Math.max(0, Math.floor((Math.min(...ys) - h * .15) * sy)), x1 = Math.min(size[0], Math.ceil((Math.max(...xs) + h * .6) * sx)), y1 = Math.min(size[1], Math.ceil((Math.max(...ys) + h * .15) * sy));
	const w = Math.max(1, x1 - x0), jpg = magick(['-', '-auto-orient', '-crop', `${w}x${Math.max(1, y1 - y0)}+${x0}+${y0}`, '+repage', '-resize', `${Math.round(Math.min(1400, w * 3))}x`, '-strip', '-quality', '90', 'jpeg:-'], buf);
	if (!jpg) throw new Error('the line images could not be cut: this needs ImageMagick (magick or convert)');
	return 'data:image/jpeg;base64,' + jpg.toString('base64');
}
async function crops(p, lines) {
	const out = new Map();
	for (const im of new Set(lines.map(l => l.image))) {
		const mine = lines.filter(l => l.image === im), m = (p.materials || []).find(m => (!mine[0].at || mine[0].at === `${m.id}/${im}`) && (m.images || []).some(i => i.name === im));
		if (!m) throw new Error(`the image ${im} is no longer in the project`);
		const buf = await bytes(imageOf(p, `${m.id}/${im}`)), id = magick(['-', '-auto-orient', '-format', '%w %h\n', 'info:'], buf), size = id && id.toString().trim().split('\n')[0].split(' ').map(Number);
		if (!size || !(size[0] > 0)) throw new Error(`${im} cannot be cut into lines: this needs ImageMagick (magick or convert) and an image it can read`);
		for (const l of mine) out.set(l.key, crop(buf, size, l));
	}
	return out;
}
const differ = (c, l) => { if (l.unread || l.read === undefined) return false; const e = T3ED.blindCompare(l.text, l.read, c.marks); return e.wrong + e.marksWrong > 0; };
// the page the check is waiting for
async function sheet(dir, p, c, o) {
	const read = !c.reader, lines = read ? c.lines : c.lines.filter(l => differ(c, l)), cut = await crops(p, lines), lang = p.item.language || '';
	const file = path.resolve(typeof o.out === 'string' ? o.out : path.join(dir, `blind-${read ? 'read' : 'settle'}-${c.seed}.html`));
	fs.writeFileSync(file, blindHTML({ project: p.id, seed: c.seed, step: read ? 'read' : 'settle', marks: c.marks, language: lang, rtl: T3ED.textDir(lang) === 'rtl', title: `${p.item.witness}: ${read ? 'random check' : 'settle the differences'}`,
		lines: lines.map(l => { const swap = T3ED.blindSwap(c.seed, l.key), where = `${l.image.replace(/\.\w+$/, '')}, line ${l.line}`; return read ? { key: l.key, where, crop: cut.get(l.key) } : { key: l.key, where, crop: cut.get(l.key), a: swap ? l.read : l.text, b: swap ? l.text : l.read }; }) }));
	console.log(read ? `${file}\nGive this page to the second reader. It holds ${many(lines.length, 'line image')} and nothing of the text. Then: blind-check ${dir} --read FILE.json`
		: `${file}\nThe edition and the reader differ on ${many(lines.length, 'line')}. Open this page, choose what each image shows, and then: blind-check ${dir} --settle FILE.json`);
}
function finish(p, c) {
	c.done = new Date().toISOString();
	const r = T3ED.blindReport(p);
	console.log(T3ED.blindSays(r).join('\n'));
	for (const m of r.mistakes) console.log(`  ${m.image}, line ${m.line}\n    edition: ${m.was}\n    image:   ${m.truth}`);
	if (r.bad) console.log('Correct these lines in the text and approve it again. The figure stays as it was found, and says that they were corrected.');
	console.log('The website gives this under How this edition was made, and so does the project report.');
}
function taken(file, step, p, c) {
	let d;
	try { d = JSON.parse(fs.readFileSync(String(file), 'utf8')); } catch (e) { throw new Error(`${file} is not a file from the ${step} page: ${e.message}`); }
	if (d.thread3 !== 'blind ' + step || !Array.isArray(d.lines)) throw new Error(`${file} is not a file from the ${step} page of blind-check`);
	if (d.project !== p.id) throw new Error('this file belongs to another project');
	if (!c || d.seed !== c.seed) throw new Error('this file belongs to another draw');
	return new Map(d.lines.map(l => [l.key, l])).set('', d);
}

export const blindCheckCommands = {
	async 'blind-check'(dir, o) {
		const p = load(dir), all = p.blindChecks || [], c = all.find(x => !x.done && !x.dropped);
		if (o.draw !== undefined) {
			const n = o.draw === true ? 60 : +o.draw;
			if (!(Number.isInteger(n) && n >= 10 && n <= 1000)) throw new Error('--draw takes a number of lines from 10 to 1000');
			if (c) {
				if (typeof o.drop !== 'string' || !o.drop.trim()) throw new Error('lines have been drawn already, and drawing again until the lines suit would spoil the check. To give that draw up, add --drop "WHY"; the reason is published with the result');
				c.dropped = { at: new Date().toISOString(), why: o.drop.replace(/\s+/g, ' ').trim().replace(/[.;]+$/, '') };
			}
			const pop = T3ED.blindLines(p);
			if (!pop.stage) throw new Error('there is no approved text to check: approve Transcribe first');
			if (!pop.lines.length) throw new Error('no line of the approved text has a known place on an image. Mark the lines in Line boxes (Layout) in the browser first');
			const seed = crypto.randomBytes(6).toString('hex'), drawn = T3ED.blindDraw(pop.lines, n, seed);
			const now = { seed, drawn: new Date().toISOString(), stage: pop.stage, of: pop.lines.length, left: pop.left, marks: !o['no-marks'], rest: T3ED.blindRest(pop.lines, drawn), lines: drawn };
			await sheet(dir, p, now, o);
			p.blindChecks = [...all, now];
			save(dir, p);
			console.log(`Drawn: ${drawn.length} of ${many(pop.lines.length, 'line')} (draw ${seed}).${pop.left ? ` ${many(pop.left, 'line')} could not be drawn: lost, supplied or altered letters, or no known place on the image.` : ''}`);
			return;
		}
		if (o.read) {
			if (c && c.reader) throw new Error('the readings are in already');
			const got = taken(o.read, 'read', p, c), who = got.get('').reader || {}, lost = c.lines.filter(l => !got.has(l.key) || !got.get(l.key).unread && !String(got.get(l.key).text || '').trim());
			if (lost.length) throw new Error(`${many(lost.length, 'line')} not read yet. Finish the page first`);
			if (!String(who.name || '').trim() || !['other', 'own', 'model'].includes(who.kind)) throw new Error('the file does not say who read the lines');
			for (const l of c.lines) { const g = got.get(l.key); if (g.unread) l.unread = true; else l.read = String(g.text).normalize('NFC').trim(); }
			c.reader = { name: String(who.name).trim(), kind: who.kind, at: new Date().toISOString() };
			const open = c.lines.filter(l => differ(c, l));
			for (const l of c.lines) if (!l.unread && !open.includes(l)) l.truth = l.text;
			if (open.length) await sheet(dir, p, c, o); else { console.log('The readings and the edition agree on every line that was read.'); p.blindChecks = all; finish(p, c); }
			save(dir, p);
			return;
		}
		if (o.settle) {
			if (c && !c.reader) throw new Error('the second reader has not read the lines yet');
			const got = taken(o.settle, 'settle', p, c), open = c.lines.filter(l => differ(c, l)), told = l => { const g = got.get(l.key) || {}; return ['a', 'b', 'open'].includes(g.pick) || g.pick === 'other' && String(g.text || '').trim(); };
			if (!open.every(told)) throw new Error(`${many(open.filter(l => !told(l)).length, 'line')} not settled yet. Finish the page first`);
			for (const l of open) {
				const g = got.get(l.key), swap = T3ED.blindSwap(c.seed, l.key);
				if (g.pick === 'open') l.open = true; else l.truth = g.pick === 'other' ? String(g.text).normalize('NFC').trim() : (g.pick === 'a') === swap ? l.read : l.text;
			}
			finish(p, c);
			save(dir, p);
			return;
		}
		if (c) { await sheet(dir, p, c, o); return; }
		const r = T3ED.blindReport(p);
		console.log(r ? T3ED.blindSays(r).join('\n') : `No random check has been made. To begin: blind-check ${dir} --draw 60`);
	}
};
