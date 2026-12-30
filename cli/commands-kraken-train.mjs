/*
	cli/commands-kraken-train.mjs - teach the user's own Kraken a hand, a page at a time: iiif-pages brings the images,
	kraken (commands-kraken.mjs) reads them, kraken-sheet lets the editor correct the lines, and kraken-train makes a
	model from the corrected pages, for kraken --add --model to read the next with. The rules are in
	js/edition/kraken-train.js; Kraken's training runs through kraken_train.py, here or on another computer.
*/
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fs, path, ROOT, T3ED, load, save, sha } from './lib.mjs';
import { bytes, imageOf, textOf } from './commands-check.mjs';
import { DATA, findModel, krakenPython, python, putText } from './commands-kraken.mjs';
import { unchecked } from './commands-kraken-match.mjs';
import { sheetHTML } from './kraken-sheet.mjs';

const UA = { 'User-Agent': 'THREAD3' }, many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, pause = ms => new Promise(r => setTimeout(r, ms));
const list = v => [].concat(v === undefined ? [] : v).filter(x => typeof x === 'string').flatMap(x => x.split(',')).map(x => x.trim()).filter(Boolean);
const num = (o, k, dflt, lo, hi) => { if (o[k] === undefined) return dflt; const n = +o[k]; if (!(n >= lo && n <= hi)) throw new Error(`--${k} takes a number from ${lo} to ${hi}`); return n; };
const pct = (n, d) => d ? `${(100 * n / d).toFixed(1)}%` : 'none';
const EXT = b => b[0] === 0x89 ? '.png' : b[0] === 0x49 || b[0] === 0x4d ? '.tif' : b[0] === 0x52 ? '.webp' : '.jpg';

// one page image: the largest the library gives, and politely (a refusal ends it; only an unknown size is asked again)
async function pageImage(url, width) {
	const base = /^(.*)\/full\/!2000,2000\/0\/default\.jpg$/.exec(url), tries = base ? (width ? [`${width},`] : ['full', 'max', '!2000,2000']).map(s => `${base[1]}/full/${s}/0/default.jpg`) : [url];
	let status = 0;
	for (const u of tries) {
		const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(120000) });
		status = r.status;
		if (r.ok) {
			const type = String(r.headers.get('content-type') || '').split(';')[0], b = Buffer.from(await r.arrayBuffer());
			if (!/^image\//.test(type)) throw new Error('the library sent something other than an image');
			return { url: `data:${type};base64,${b.toString('base64')}`, size: b.length };
		}
		if ([401, 403, 429, 503].includes(status)) break;
		await pause(500);
	}
	throw new Error(`the library refused the image (${status})`);
}

const flat = s => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();
const materialOf = (p, g) => { const name = g.image, m = (p.materials || []).find(m => (!g.key || g.key === `${m.id}/${name}`) && (m.images || []).some(i => i.name === name)); if (!m) throw new Error(`the image ${name} is no longer in the project`); return m; };
// a page with its lines where the editor has set them in the browser, which are better than those Kraken found
function byBoxes(p, m, g) {
	if (g.tied) return g;
	const rec = (p.lineBoxes || {})[`${m.id}/${g.image}`], set = T3ED.placeByBoxes(g, rec);
	if (set) console.log(`${g.image}: the lines are cut as set in Line boxes.`);
	else if (rec && !rec.asked && T3ED.lineCount(rec)) console.log(`${g.image}: the text has ${many(g.lines.length, 'line')} and Line boxes ${T3ED.lineCount(rec)}, or they do not stand in the same places, so the lines are cut as Kraken found them.`);
	return set || g;
}
// who made the reading an editor is about to correct
const readerOf = p => (p.phases.transcribe.cycles.slice().reverse().find(c => c.model && c.model !== 'the editor') || {}).model || p.lineReading && p.lineReading.by || '';
// the boxes a page's lines were matched to by their number, to know them again
const boxMark = g => sha(g.lines.map(l => l.points).join('|')).slice(0, 16);
// the corrected pages of a project, as training lines
export function corrected(dir) {
	const p = load(dir), done = p.linesChecked || {}, out = [], all = T3ED.tiePages(p, textOf(p, 'transcribe'), textOf(p, 'layout'));
	for (const g of all.untied) if (done[g.image]) console.log(`${g.image} was corrected, but it is not used: ${g.why}.`);
	for (const g of all.pages) {
		const c = done[g.image];
		if (!c) continue;
		if (g.tied && c.boxes !== boxMark(g)) { console.log(`${g.image} was corrected, but it is not used: its line boxes have changed since. Make its correction page again: kraken-sheet ${dir} --page ${g.image}`); continue; }
		const m = materialOf(p, g), set = byBoxes(p, m, g), t = T3ED.trainingLines(set, { skip: c.unsure });
		// a line drafted again or changed since the editor looked at it has not been checked
		if (c.texts) t.lines = t.lines.filter((l, i) => c.texts[l.id] === flat(l.text) || !t.left.push({ line: i + 1, id: l.id, why: 'a change made since the page was corrected' }));
		out.push({ dir, image: g.image, key: `${m.id}/${g.image}`, p, width: g.width, height: g.height, all: set.lines, check: c, ...t });
	}
	return { p, pages: out };
}
// how a model reads lines, against the corrected text
async function score(py, model, items, tmp, rtl) {
	const sum = { letters: 0, wrong: 0, marks: 0, marksWrong: 0 }, pages = [...new Set(items.map(x => x.page))], pts = s => s.split(' ').map(q => q.split(',').map(Number));
	for (const g of pages) {
		const mine = items.filter(x => x.page === g).map((x, i) => ({ id: i, b: pts(x.line.baseline), p: pts(x.line.points), text: x.line.text })), f = path.join(tmp, 'score');
		fs.writeFileSync(f + '.in.json', JSON.stringify(mine));
		await python(py, ['read', path.join(tmp, g.file), f + '.out.json', '--lines', f + '.in.json', '--model', model, '--direction', rtl ? 'rtl' : 'ltr', '--threads', String(Math.max(1, Math.floor(os.cpus().length / 2)))]);
		const by = new Map(JSON.parse(fs.readFileSync(f + '.out.json', 'utf8')).lines.map(l => [l.id, l.chars.map(c => c[0]).join('')]));
		for (const l of mine) { const e = T3ED.readingErrors(by.get(l.id) || '', l.text); for (const k in sum) sum[k] += e[k]; }
	}
	return sum;
}
const run = (cmd, args, what, ms) => {
	const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: ms, maxBuffer: 1 << 26 });
	if (r.error || r.status !== 0) throw new Error(`${what}: ${(r.stderr || (r.error && r.error.message) || '').trim().split('\n').filter(Boolean).slice(-2).join(' ') || 'exit ' + r.status}`);
	return r;
};
// train in the folder here, or carry it to the other computer and bring the model back
function train(tmp, py, o, minutes) {
	const script = path.join(ROOT, 'cli/kraken_train.py'), ms = (minutes + 10) * 60000, said = r => r.stderr.split('\n').filter(l => / was started again| COULD NOT BE STARTED|not running|graphics card/.test(l)).forEach(l => console.log(l));
	if (!o.on) { said(run(py, [script, tmp], 'Kraken', ms)); return; }
	const host = String(o.on), there = `.cache/thread3-train-${path.basename(tmp)}`, ssh = (c, what, t = 60000) => run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=30', host, c], what, t);
	const far = o['remote-python'] ? `'${String(o['remote-python']).replace(/'/g, "'\\''")}'` : '"$HOME/.local/share/kraken-venv/bin/python"';
	ssh(`mkdir -p .cache && test -x ${far}`, `no Python with Kraken on ${host} (name it with --remote-python)`);
	fs.copyFileSync(script, path.join(tmp, 'kraken_train.py'));
	try {
		run('scp', ['-rqB', tmp, `${host}:${there}`], `the pages could not be copied to ${host}`, 600000);
		said(ssh(`${far} ${there}/kraken_train.py ${there}`, `on ${host}`, ms));
		for (const f of ['best.safetensors', 'result.json']) run('scp', ['-qB', `${host}:${there}/${f}`, tmp], `the model could not be copied from ${host}`, 600000);
	} finally {
		try { ssh(`rm -rf ${there}`, 'clean-up'); } catch (e) { console.log(`The training folder ~/${there} is still on ${host}: ${e.message}`); }
	}
}

export const krakenTrainCommands = {
	async 'iiif-pages'(dir, o) {
		if (typeof o.manifest !== 'string') throw new Error("give --manifest, the address of the book's IIIF manifest, or a file");
		let text;
		if (/^https?:/.test(o.manifest)) {
			const r = await fetch(o.manifest, { headers: UA, signal: AbortSignal.timeout(60000) });
			if (!r.ok) throw new Error(`the manifest could not be fetched (${r.status})`);
			text = await r.text();
		} else text = fs.readFileSync(o.manifest, 'utf8');
		let m;
		try { m = T3ED.parseIIIFManifest(text); } catch (e) { throw new Error(`this is not a IIIF manifest: ${e.message}`); }
		if (!m.canvases.length) throw new Error('the manifest has no page images');
		if (o.list) { console.log(`${m.label}: ${many(m.canvases.length, 'image')}\n${m.canvases.map(c => c.label).join(', ')}`); return; }
		if (typeof o.pages !== 'string') throw new Error("give --pages with the manifest's own labels, such as 95-97, or --list to see them");
		const width = num(o, 'width', 0, 200, 20000), want = T3ED.pickCanvases(m.canvases, o.pages), p = load(dir);
		if (want.length > 60) throw new Error(`that is ${want.length} pages; take at most 60 at a time`);
		const name = c => String(c.label).replace(/[^\p{L}\p{N}._-]+/gu, '_') + '.jpg', names = want.map(name);
		if (new Set(names).size < names.length) throw new Error('two of these pages have the same label; take them one at a time');
		for (const q of p.materials) for (const im of q.images || []) if (names.includes(im.name)) throw new Error(`${im.name} is already in ${q.id}. Nothing was added`);
		const images = [];
		let size = 0;
		for (const [i, c] of want.entries()) {
			if (i) await pause(1200);
			let im;
			try { im = await pageImage(c.url, width); } catch (e) { throw new Error(`${c.label}: ${e.message}. Nothing was added`); }
			images.push({ name: names[i], url: im.url }); size += im.size;
		}
		const from = /^https?:/.test(o.manifest) ? o.manifest : path.basename(o.manifest);
		const mat = T3ED.addMaterial(p, { kind: 'images', label: typeof o.label === 'string' ? o.label : `${m.label}, ${o.pages}`, images,
			provenance: `${m.provenance}. IIIF manifest ${from}, fetched ${new Date().toISOString().slice(0, 10)}: ${want.map(c => c.id || c.label).join(', ')}`, manifest: { url: from, label: m.label, metadata: m.metadata } });
		save(dir, p);
		console.log(`Added ${mat.id}: ${many(images.length, 'page image')} (${names.join(', ')}), ${(size / 1e6).toFixed(1)} MB. ${m.provenance}\nThe images are in the project. Look at the library's terms before you publish them.`);
	},

	async 'kraken-sheet'(dir, o) {
		const p = load(dir), work = textOf(p, 'transcribe');
		if (!work) throw new Error('there is no text to correct: read a page first with kraken');
		const all = T3ED.tiePages(p, work, textOf(p, 'layout')), pages = all.pages, done = p.linesChecked || {};
		if (o.take) {
			let d;
			try { d = JSON.parse(fs.readFileSync(String(o.take), 'utf8')); } catch (e) { throw new Error(`${o.take} is not a file of corrections: ${e.message}`); }
			if (d.thread3 !== 'corrected lines' || !Array.isArray(d.lines)) throw new Error(`${o.take} is not a file of corrections from kraken-sheet`);
			if (d.project !== p.id) throw new Error('these corrections belong to another project');
			const g = pages.find(g => g.image === d.page) || all.untied.find(g => g.image === d.page), size = g && (g.lines.length || g.lines);
			if (!g) throw new Error(`the page ${d.page} is not in the text`);
			if ((g.tied || d.boxes) && d.matched !== true) throw new Error('these corrections do not say that every line stands under its own image. Tick that on the correction page, or set the boxes right in Line boxes and make the page again');
			const met = g.image && Array.isArray(g.lines) ? unchecked(p, g) : null;
			if (met && d.matched !== true) throw new Error('these lines took their text from a known transcription, and the corrections do not say that you compared them with the image. Make the correction page again, and tick that on it');
			const r = T3ED.takeLines(all.work, d.lines), unsure = d.lines.filter(l => l.unsure).map(l => l.id), note = `${d.page} corrected against the image by the editor: ${r.changes.length} of ${size} lines changed.`;
			// the first reading, and whose it was, stay on record through a second round of corrections
			const old = done[d.page] || met || {}, again = l => old.was && old.was[l.id] !== undefined && (old.texts || {})[l.id] === flat(l.read), by = d.lines.some(again) ? old.readBy : readerOf(p);
			const was = Object.fromEntries(d.lines.map(l => [l.id, again(l) ? old.was[l.id] : flat(l.read)]));
			const now = T3ED.untie(r.xml);
			if (now !== work) putText(p, 'transcribe', now, note, 'the editor');
			// a correction that could not be put in is no ground truth
			p.linesChecked = { ...done, [d.page]: { at: new Date().toISOString(), lines: size, changed: r.changes.length, texts: Object.fromEntries(d.lines.map(l => [l.id, flat(l.corrected)])), unsure: [...new Set([...unsure, ...r.held.map(h => h.id)])], readBy: by || '', was, ...(d.boxes ? { boxes: d.boxes } : {}) } };
			save(dir, p);
			console.log(note + (unsure.length ? ` ${many(unsure.length, 'line')} marked unsure will not be used for training.` : ''));
			for (const h of r.held) console.log(`  not changed, ${h.id}: ${h.why}\n    ${h.text}`);
			const e = d.lines.filter(l => !l.unsure).reduce((s, l) => { const x = T3ED.readingErrors(met ? was[l.id] : l.read, l.corrected); for (const k in s) s[k] += x[k]; return s; }, { letters: 0, wrong: 0, marks: 0, marksWrong: 0 });
			console.log(`The reading had ${e.wrong} of ${e.letters} letters wrong (${pct(e.wrong, e.letters)})${e.marks ? ` and ${e.marksWrong} of ${e.marks} accents and marks (${pct(e.marksWrong, e.marks)})` : ''}.`);
			if (p.phases.transcribe.status !== 'approved') console.log(`The corrected text is a draft. To approve it: approve ${dir} transcribe`);
			return;
		}
		const cannot = all.untied.find(g => o.page && (g.image === o.page || g.image.replace(/\.\w+$/, '') === String(o.page) || g.page === String(o.page)));
		if (cannot) throw new Error(`the lines of page ${cannot.page || cannot.image} have no known place on the image: ${cannot.why}`);
		if (!pages.length) throw new Error(all.untied.length ? `no line of this text has a known place on an image. ${all.untied.map(g => `Page ${g.page || g.image}: ${g.why}`).join('. ')}` : 'no line of this text has a known place on an image');
		let g = o.page ? pages.find(g => g.image === o.page || g.image.replace(/\.\w+$/, '') === String(o.page)) : pages.find(g => !done[g.image]);
		if (!g) throw new Error(o.page ? `no page ${o.page} in the text; it has ${pages.map(g => g.image).join(', ')}` : 'every page read so far has been corrected');
		const m = materialOf(p, g), met = unchecked(p, g);
		g = byBoxes(p, m, g);
		const b = await bytes(imageOf(p, `${m.id}/${g.image}`)), out = path.resolve(typeof o.out === 'string' ? o.out : path.join(dir, `correct-${g.image.replace(/\.\w+$/, '')}.html`));
		const lines = T3ED.trainingLines({ lines: g.lines.map(l => ({ ...l, raw: l.raw.replace(/<\/?(?:unclear|supplied|gap|add|del|subst|space|damage|surplus|hi|g)\b[^>]*>/g, '') })) }).lines;
		fs.writeFileSync(out, sheetHTML({ project: p.id, page: g.image, title: `${p.item.witness}, ${g.image.replace(/\.\w+$/, '')}`, language: p.item.language || '', rtl: T3ED.textDir(p.item.language || '') === 'rtl', width: g.width, height: g.height, boxes: g.tied ? boxMark(g) : undefined, from: met ? met.from : undefined,
			image: `data:image/${{ '.png': 'png', '.webp': 'webp', '.tif': 'tiff' }[EXT(b)] || 'jpeg'};base64,${b.toString('base64')}`, lines: lines.map(l => ({ id: l.id, read: l.text, points: l.points, ...(met && met.weak[l.id] ? { why: met.weak[l.id].why, known: met.weak[l.id].text } : {}) })) }));
		console.log(`${out}: ${many(lines.length, 'line')} of ${g.image}. Open it in a browser, correct the lines, and press Download corrections.\nThen: kraken-sheet ${dir} --take FILE.json`);
	},

	async 'kraken-train'(dir, o) {
		const dirs = [dir, ...o._], name = String(o.name || '');
		if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(name)) throw new Error('give --name, a name for the new model, such as marchalianus-r3');
		const home = path.join(DATA, 'kraken-models', name), minutes = num(o, 'minutes', 60, 1, 1440);
		if (fs.existsSync(home)) throw new Error(`there is already a model ${name}: choose another name`);
		if (T3ED.KRAKEN_MODELS.some(m => m.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is the name of another model`);
		if (o.on !== undefined && !/^[\w][\w.@-]*$/.test(String(o.on))) throw new Error('--on takes the name of a computer you reach with ssh');
		if (o['pause-service'] !== undefined && !/^[\w][\w.@-]*$/.test(String(o['pause-service']))) throw new Error('--pause-service takes the name of a user service');
		const got = dirs.map(corrected), pages = got.flatMap(g => g.pages), lang = got[0].p.item.language || '', rtl = T3ED.textDir(lang) === 'rtl';
		if (!pages.length) throw new Error(`no page has been corrected yet: kraken-sheet ${dir}`);
		if (new Set(pages.map(g => g.image)).size < pages.length) throw new Error('two of these projects have a page of the same name');
		const start = findModel(o.from || T3ED.krakenModel(lang).name), py = krakenPython(o.python), test = list(o.test).map(t => (pages.find(g => g.image === t || g.image.replace(/\.\w+$/, '') === t) || { image: t }).image);
		const h = T3ED.holdOut(pages, test), left = pages.flatMap(g => g.left.map(l => ({ ...l, page: g.image })));
		console.log(`${many(pages.length, 'corrected page')}: ${many(h.train.length, 'line')} to train on, ${h.dev.length} to tell when to stop, ${h.test.length} held back to compare the models (${h.how}).`);
		if (left.length) { const why = {}; left.forEach(l => { why[l.why] = (why[l.why] || 0) + 1; }); console.log(`Left out: ${Object.entries(why).map(([k, n]) => `${n} with ${k}`).join(', ')}.`); }
		if (h.train.length < 10 || !h.dev.length || !h.test.length) throw new Error('that is too few lines to train on: correct another page');
		if (pages.length < 3) console.log('The lines held back are from the same pages as the lines taught, so the comparison will flatter the new model a little.');
		if (o['dry-run']) return;
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3train-'));
		try {
			for (const [i, g] of pages.entries()) { const b = await bytes(imageOf(g.p, g.key)); g.file = `img-${i}${EXT(b)}`; fs.writeFileSync(path.join(tmp, g.file), b); }
			const now = new Date().toISOString().slice(0, 19);
			for (const part of ['train', 'dev']) {
				const files = pages.map((g, i) => [g, i, h[part].filter(x => x.page === g).map(x => x.line)]).filter(x => x[2].length);
				for (const [g, i, lines] of files) fs.writeFileSync(path.join(tmp, `${part}-${i}.xml`), T3ED.pageXMLOf({ image: g.file, id: g.image, width: g.width, height: g.height, lines }, now));
				fs.writeFileSync(path.join(tmp, part + '.lst'), files.map(x => `${part}-${x[1]}.xml`).join('\n') + '\n');
			}
			fs.copyFileSync(start.file, path.join(tmp, 'start' + path.extname(start.file)));
			// a few lines make a short round, so more rounds are given before it is said to have settled
			const batch = num(o, 'batch', 8, 1, 128), steps = Math.ceil(h.train.length / batch);
			fs.writeFileSync(path.join(tmp, 'job.json'), JSON.stringify({ model: 'start' + path.extname(start.file), minutes, epochs: num(o, 'epochs', Math.max(40, Math.ceil(2000 / steps)), 1, 1000), lag: Math.max(5, Math.ceil(150 / steps)), batch, rate: 0.0003, device: typeof o.device === 'string' ? o.device : '', service: o['pause-service'] || '' }));
			console.log(`Training from ${start.title}${o.on ? ` on ${o.on}` : ''}, ${minutes} minutes at most...`);
			train(tmp, py, o, minutes);
			const made = JSON.parse(fs.readFileSync(path.join(tmp, 'result.json'), 'utf8')), best = path.join(tmp, 'best.safetensors');
			const before = await score(py, start.file, h.test, tmp, rtl), after = await score(py, best, h.test, tmp, rtl);
			const say = e => `${e.wrong} of ${e.letters} letters wrong (${pct(e.wrong, e.letters)})${e.marks ? `, ${e.marksWrong} of ${e.marks} accents and marks (${pct(e.marksWrong, e.marks)})` : ''}`;
			console.log(`Trained in ${Math.round(made.seconds / 60) || 'under 1'} min on ${made.device}${made.stopped ? `; stopped ${made.stopped}` : ''}. On the ${many(h.test.length, 'line')} held back:\n  ${start.title}: ${say(before)}\n  ${name}: ${say(after)}`);
			const all = e => e.wrong + e.marksWrong;
			if (all(after) >= all(before)) { console.log('The new model is no better, so it was not kept.'); process.exitCode = 2; return; }
			fs.mkdirSync(home, { recursive: true });
			fs.copyFileSync(best, path.join(home, name + '.safetensors'));
			fs.writeFileSync(path.join(home, 'thread3.json'), JSON.stringify({ name, made: new Date().toISOString(), from: { title: start.title, doi: start.doi || '', sha256: sha(fs.readFileSync(start.file)) }, sha256: sha(fs.readFileSync(best)), kraken: made.version, language: lang, unicode: made.unicode, seconds: made.seconds,
				pages: pages.map(g => ({ witness: g.p.item.witness, image: g.image, lines: g.lines.length, leftOut: g.left.length })), lines: { train: h.train.length, dev: h.dev.length, test: h.test.length }, heldBack: h.how, before, after }, null, 1) + '\n');
			console.log(`Kept as ${name}, in ${home}. ${start.doi ? `It was made from ${start.title}, whose licence applies if you share it: https://doi.org/${start.doi}` : `Before you share it, look at the licence of ${start.title}, which it was made from.`}\nRead the next page with it: kraken ${dir} --add --model ${name}`);
		} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
	}
};
