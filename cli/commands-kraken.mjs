/*
	cli/commands-kraken.mjs - read a project's pages with the user's own Kraken: find the lines, put them in order,
	read them, take the text in as Layout and Transcribe, and prepare the line-by-line check (commands-check.mjs).
	Kraken runs in its own Python through kraken_read.py; js/edition/kraken.js does the rest.
*/
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fs, path, ROOT, T3ED, load, save, taskDir } from './lib.mjs';
import { bytes, checkCommands, textOf } from './commands-check.mjs';

const HOME = os.homedir();
export const DATA = process.env.XDG_DATA_HOME || path.join(HOME, '.local/share');
const VENV = path.join(DATA, 'kraken-venv');
const SETUP = `python3 -m venv ${VENV} && ${VENV}/bin/python -m pip install "kraken>=7"`;
const inVenv = v => [path.join(v, 'bin/python'), path.join(v, 'Scripts/python.exe')].find(f => fs.existsSync(f));

// the Python that has Kraken: named, else the suggested place, else the one behind a kraken on the PATH, else python3
export function krakenPython(named) {
	const tries = [];
	if (named || process.env.THREAD3_KRAKEN) tries.push(named || process.env.THREAD3_KRAKEN);
	else {
		tries.push(inVenv(VENV));
		for (const d of (process.env.PATH || '').split(path.delimiter)) {
			const f = path.join(d, 'kraken');
			if (d && fs.existsSync(f)) { const m = /^#!\s*(\S+)/.exec(fs.readFileSync(f, 'utf8').slice(0, 300)); if (m) tries.push(m[1]); }
		}
		tries.push('python3');
	}
	for (const t of tries.filter(Boolean)) {
		const py = fs.existsSync(t) && fs.statSync(t).isDirectory() ? inVenv(t) : t;
		if (py && spawnSync(py, ['-c', 'import importlib.util,sys;sys.exit(0 if importlib.util.find_spec("kraken") else 1)']).status === 0) return py;
	}
	throw new Error(`Kraken was not found${named || process.env.THREAD3_KRAKEN ? ` with ${tries[0]}` : ''}. Install it with:\n  ${SETUP}\nor name the Python that has it: --python FILE, or THREAD3_KRAKEN`);
}
// a model file, by its path or by one of THREAD3's names, from where people and `kraken get` put them
export function findModel(name) {
	if (fs.existsSync(name) && fs.statSync(name).isFile()) return { file: path.resolve(name), title: path.basename(name) };
	const known = T3ED.KRAKEN_MODELS.find(m => m.name.toLowerCase() === String(name).toLowerCase());
	const places = [process.env.THREAD3_KRAKEN_MODELS, path.join(DATA, 'kraken-models'), path.join(DATA, 'htrmopo')].filter(d => d && fs.existsSync(d));
	const files = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? fs.readdirSync(path.join(d, e.name)).map(f => path.join(d, e.name, f)) : [path.join(d, e.name)]).filter(f => /\.(mlmodel|safetensors)$/.test(f));
	for (const d of places) {
		const all = files(d), hit = known ? all.find(f => path.basename(f) === known.file) : all.find(f => path.basename(path.dirname(f)) === name || path.basename(f) === name);
		if (hit) return known ? { ...known, file: hit } : { file: hit, title: path.basename(hit) };
	}
	if (known) throw new Error(`the model ${known.title} is not on this computer. Get it with:\n  kraken get ${known.doi}\nor give --model FILE. It is not part of THREAD3; its licence is on https://doi.org/${known.doi}`);
	throw new Error(`no model "${name}": give a file, or one of ${T3ED.KRAKEN_MODELS.filter(m => !m.finds).map(m => m.name).join(', ')}`);
}
export function python(py, args) {
	return new Promise((res, rej) => {
		const c = spawn(py, [path.join(ROOT, 'cli/kraken_read.py'), ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
		let err = '';
		c.stderr.on('data', d => { err = (err + d).slice(-4000); });
		c.on('error', rej);
		c.on('close', code => code === 0 ? res() : rej(new Error(`Kraken stopped: ${err.trim().split('\n').pop() || 'exit ' + code}`)));
	});
}
// at most n at a time; the first failure ends it
async function pool(jobs, n) {
	let next = 0;
	const out = [], one = async () => { while (next < jobs.length) { const i = next++; try { out[i] = await jobs[i](); } catch (e) { next = jobs.length; throw e; } } };
	await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, one));
	return out;
}
// lines whose outline hardly rises above the baseline, against the page's taller ones: only their feet would be read
export function cutLines(lines) {
	const rise = lines.map(l => l.b.reduce((a, q) => a + q[1], 0) / l.b.length - Math.min(...l.p.map(q => q[1])));
	const tall = rise.slice().sort((a, b) => a - b)[Math.floor(rise.length * 0.9)] || 0;
	return lines.filter((l, i) => rise[i] < 0.4 * tall);
}
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const named = m => m.title + (m.doi ? ` (doi:${m.doi})` : '');
const many = (n, one, more) => `${n} ${n === 1 ? one : more || one + 's'}`;

// a new text for a stage, as a draft for the editor. With inPlace an import nobody has worked on is added to as it stands
export function putText(p, stage, work, note, by, inPlace) {
	const ph = p.phases[stage], last = ph.cycles[ph.cycles.length - 1], blocks = { STATUS: 'done', ...(ph.status === 'approved' ? ph.approved : last && last.curated) }, err = T3ED.checkXML(work);
	if (err) throw new Error(`the ${stage} text would not be well-formed: ${err}`);
	blocks.WORK = work; blocks.NOTES = [String(blocks.NOTES || '').trimEnd(), note].filter(Boolean).join('\n');
	if (inPlace && !ph.cycles.length) { ph.approved = blocks; ph.importChecks = T3ED.check(p, stage, blocks); return null; }
	if (ph.status === 'approved') T3ED.reopen(p, stage, note);
	const c = T3ED.startCycle(p, stage, note);
	T3ED.receiveDraft(p, stage, c, T3ED.blocksToText(blocks), { model: by });
	return c;
}
function addRead(p, xml, what, names) {
	const q = T3ED.newProject({ ...p.item });
	q.materials = p.materials;
	T3ED.importTEI(q, xml, { file: what });
	// Layout and the text go on from one number, so that each line still finds its place
	const last = Math.max(...['layout', 'transcribe'].map(s => T3ED.lastPage(textOf(p, s)))), byImage = T3ED.tiePages(p, textOf(p, 'transcribe'), textOf(p, 'layout'));
	for (const s of ['layout', 'transcribe']) {
		const had = textOf(p, s);
		let more = q.phases[s].approved && q.phases[s].approved.WORK;
		if (!more) continue;
		if (!had) { putText(p, s, more.replace(/<[^>]+>/g, t => t.replace(/\bpage-(\d+)(?=[-"\s])/g, (m, n) => `page-${+n + last}`)), `Pages added from ${what}.`, what, true); continue; }
		let all = T3ED.addPages(had, more, last);
		// where the pages have the numbers of the book, the new ones take theirs from the names of their images
		if (s === 'transcribe' && (byImage.pages.some(g => g.tied) || byImage.untied.length)) names.forEach((name, i) => {
			const n = (/(?:^|[^\p{L}\p{N}]|\b(?:p|pp|f|ff|fol)\.?)0*(\d+[rv]?)$/iu.exec(name.replace(/\.\w+$/, '')) || [])[1];
			if (n && !new RegExp(`<pb\\b[^>]*\\bn="${n}"`).test(all)) all = all.replace(new RegExp(`(<pb\\b[^>]*\\bn=")${last + i + 1}(" facs="#page-${last + i + 1}")`), `$1${n}$2`);
		});
		putText(p, s, all, `Pages added from ${what}.`, what, true);
	}
}

export const krakenCommands = {
	async kraken(dir, o) {
		const p = load(dir), lang = o.language ? String(o.language) : p.item.language, add = !!o.add;
		if (add && o.replace) throw new Error('--add keeps the pages already read, and --replace puts new text in their place: give one of them');
		if (!lang) throw new Error('say what language the page is in: --language Latin');
		let images = (p.materials || []).filter(m => !o.material || m.id === o.material).flatMap(m => (m.images || []).filter(i => i.url).map(i => ({ key: `${m.id}/${i.name}`, name: i.name, url: i.url })));
		if (!images.length) throw new Error(o.material ? `no image in ${o.material}` : 'this project has no page image: add one with material DIR --image FILE');
		if (add) {
			// the pages that have no text yet; the rest of the text stays as it is
			const all = T3ED.tiePages(p, textOf(p, 'transcribe'), textOf(p, 'layout')), have = [...all.pages, ...all.untied], lost = all.untied.find(g => !g.key);
			if (lost || textOf(p, 'transcribe') && !have.length) throw new Error(`no page image goes with ${lost && lost.page ? `page ${lost.page} of ` : ''}the text here, so THREAD3 cannot tell which images have been read`);
			images = images.filter(i => !have.some(g => g.keys ? g.keys.includes(i.key) : g.image === i.name));
			if (!images.length) throw new Error('every page image here has been read. Add the next one with iiif-pages or material');
		}
		const busy = add ? [] : ['layout', 'transcribe'].filter(s => p.phases[s].cycles.length || p.phases[s].approved);
		if (busy.length && !o.replace) throw new Error(`${busy.join(' and ')} already ${busy.length > 1 ? 'have' : 'has'} work in it. To put Kraken's text in its place, add --replace`);
		const model = findModel(o.model || T3ED.krakenModel(lang).name);
		if (model.finds) throw new Error(`${model.title} finds lines and does not read them: give it with --lines, and a reading model with --model`);
		// the line finder: the one asked for, else the one made for the same books, else Kraken's own
		let finder = null;
		const own = e => { finder = null; console.log(`Kraken's own line finder is used: ${e.message}`); };
		if (o.lines === 'own') finder = null;
		else if (o.lines) finder = findModel(o.lines);
		else if (model.lines) try { finder = findModel(model.lines); } catch (e) { own(e); }
		if (!o.model && model.print) console.log(`${model.title} is for manuscripts. For a printed book use --model ${model.print}.`);
		const py = krakenPython(o.python), rtl = T3ED.textDir(lang) === 'rtl', way = ['--direction', rtl ? 'rtl' : 'ltr'];
		const cores = os.cpus().length, workers = Math.max(1, Math.min(+o.workers || Math.floor(cores / 3), 8, Math.max(1, Math.floor(os.totalmem() / 4e9)))), threads = ['--threads', String(Math.max(1, Math.floor(cores / workers / 1.5)))];
		const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3kraken-')), t0 = Date.now(), at = n => path.join(tmp, n);
		try {
			await pool(images.map((im, i) => async () => { fs.writeFileSync(at(`${i}.img`), await bytes(im.url)); }), 4);
			console.log(`Finding the lines of ${many(images.length, 'page')}...`);
			const find = () => pool(images.map((im, i) => () => python(py, ['segment', at(`${i}.img`), at(`${i}.seg.json`), ...(finder ? ['--model', finder.file] : []), ...way, ...threads])), workers);
			// a finder THREAD3 chose itself must not stop the reading
			try { await find(); } catch (e) { if (!finder || o.lines) throw e; own(e); await find(); }
			let version = '';
			const pages = images.map((im, i) => {
				const s = read(at(`${i}.seg.json`)), rec = o['ignore-boxes'] ? null : (p.lineBoxes || {})[im.key], set = T3ED.boxRows(rec, s.size[0], s.size[1], { rtl, lines: s.lines });
				if (rec && rec.asked) console.log(`  ${im.key}: its line boxes are a model's and nobody has moved them, so they are not used`);
				const rows = !set && o['one-column'] ? T3ED.columnRows(s.lines, s.size[0], s.size[1], { rtl }) : null;
				if (!set && o['one-column'] && !rows) console.log(`  ${im.key}: no single main column was seen, so its lines are sorted in the usual way`);
				const a = set ? { columns: set.columns, outside: [], split: 0, initials: [], apart: [], set } : rows ? { columns: [rows], outside: [], split: 0, initials: [], apart: [], rows: true } : T3ED.arrangeLines(s.lines, s.size[0], s.size[1], { rtl });
				version = s.version;
				let id = 0;
				a.columns.forEach(c => c.forEach(l => { l.id = id++; }));
				const body = id;
				a.apart.forEach(z => z.lines.forEach(l => { l.id = id++; }));
				return { image: im.name, key: im.key, w: s.size[0], h: s.size[1], ...a, count: body, all: id, cut: cutLines([...a.columns.flat(), ...a.apart.flatMap(z => z.lines)]).length };
			});
			for (const g of pages.filter(g => !g.rows)) {
				console.log(`  ${g.key}: ${many(g.columns.length, 'column')}, ${many(g.count, 'line')}${g.set ? `, ${[g.set.lines && 'as set in Line boxes', g.set.areas && 'found in the text area drawn there'].filter(Boolean).join(' or ')}; the rest of the page is not read` : ''}${g.split ? `; ${many(g.split, 'line')} ran across two columns and ${g.split > 1 ? 'were' : 'was'} cut` : ''}${g.initials.length ? `; ${many(g.initials.length, 'large initial')} set aside, so check that line's first letter` : ''}`);
				if (g.cut) console.log(`    ${many(g.cut, 'line')} found with only the foot of the letters in ${g.cut === 1 ? 'its' : 'their'} outline: expect gibberish there.${finder ? " Try again with Kraken's own line finder: --lines own --replace" : ''}`);
				if (g.apart.length) console.log(`    Kept apart from the text: ${g.apart.map(z => `${{ apparatus: 'apparatus', margin: 'margin', header: 'running head', footer: 'foot of the page' }[z.role]}, ${many(z.lines.length, 'line')}`).join('; ')}`);
				if (g.outside.length) console.log(`    Not read, outside the text: ${g.outside.map(l => `${Math.round(l.b[0][0] / g.w * 100)}% across, ${Math.round(l.b[0][1] / g.h * 100)}% down`).join('; ')}`);
			}
			const some = pages.map((g, i) => [g, i]).filter(x => x[0].count);
			if (!some.length) throw new Error('Kraken found no lines of text');
			console.log(`Reading with ${model.title}...`);
			// each page in as many parts as there are workers to spare
			const parts = Math.max(1, Math.ceil(workers / some.length)), jobs = [];
			for (const [g, i] of some) for (let k = 0; k < parts; k++) {
				const mine = [...g.columns.flat(), ...g.apart.flatMap(z => z.lines)].filter(l => l.id % parts === k);
				if (!mine.length) continue;
				const f = at(`${i}.${k}`);
				fs.writeFileSync(f + '.lines.json', JSON.stringify(mine.map(l => ({ id: l.id, b: l.b, p: l.p }))));
				jobs.push(async () => {
					await python(py, ['read', at(`${i}.img`), f + '.out.json', '--lines', f + '.lines.json', '--model', model.file, ...way, ...threads]);
					const by = new Map(read(f + '.out.json').lines.map(l => [l.id, l.chars]));
					mine.forEach(l => { l.chars = by.get(l.id) || []; });
				});
			}
			await pool(jobs, workers);
			for (const [g] of some.filter(x => x[0].rows)) {
				// the notes above and below: the model hardly reads them, and they are kept apart from the text
				const all = g.columns[0], [a, b] = T3ED.mainBlock(all), notes = all.filter((l, i) => i < a || i > b);
				g.columns = [all.slice(a, b + 1)];
				if (notes.length) g.apart = [{ role: 'margin', lines: notes }];
				console.log(`  ${g.key}: ${many(b - a + 1, 'line')} of main text${notes.length ? `; ${many(a, 'row')} above and ${many(all.length - 1 - b, 'row')} below kept apart as notes` : ''}. Compare the number with the page`);
			}
			const xml = T3ED.krakenPAGE(some.map(x => x[0])), what = `Kraken ${version}, model ${named(model)}${finder ? `, lines found by ${named(finder)}` : ''}`;
			const keep = path.join(path.dirname(taskDir(dir, 'x', 1)), 'kraken');
			fs.mkdirSync(keep, { recursive: true });
			fs.writeFileSync(path.join(keep, 'page.xml'), xml);
			if (o.language) p.item.language = lang;
			if (add && textOf(p, 'transcribe')) addRead(p, xml, what, some.map(x => x[0].image)); else T3ED.importTEI(p, xml, { file: what });
			p.lineReading = { ...p.lineReading, model: model.title, by: what };
			save(dir, p);
			console.log(`Read by ${what} in ${Math.round((Date.now() - t0) / 1000)} s, and taken in as Layout and Transcribe. The PAGE file is ${path.join(keep, 'page.xml')}.`);
		} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
		if (o['no-check']) return;
		await checkCommands.linecheck(dir, { _: ['transcribe'] });
	}
};
