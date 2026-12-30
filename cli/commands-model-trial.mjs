/*
	cli/commands-model-trial.mjs - `thread3 model-trial`: the models the editor names, and Kraken, each read a few pages the
	editor has corrected, once and blind, with the same prompt; the scores and costs are shown side by side. Without --run it
	only says what would be done and what it would cost. The scoring is in js/edition/model-trial.js.
*/
import os from 'node:os';
import http from 'node:http';
import https from 'node:https';
import { fs, path, T3ED, load, save, sha, skill, taskDir } from './lib.mjs';
import { bytes, imageOf } from './commands-check.mjs';
import { DATA, findModel, krakenPython, python } from './commands-kraken.mjs';
import { corrected } from './commands-kraken-train.mjs';

const list = v => [...new Set([].concat(v === undefined ? [] : v).filter(x => typeof x === 'string').flatMap(x => x.split(',')).map(x => x.trim()).filter(Boolean))];
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, bare = s => String(s).replace(/\.\w+$/, ''), pause = ms => new Promise(r => setTimeout(r, ms));
const pct = (n, d) => d ? `${(100 * n / d).toFixed(1)}%` : '-', usd = x => x === 0 ? 'free' : x < .01 ? `$${x.toFixed(4)}` : `$${x.toFixed(2)}`;
const typeOf = b => b[0] === 0x89 ? 'png' : b[0] === 0x49 || b[0] === 0x4d ? 'tiff' : b[0] === 0x52 ? 'webp' : 'jpeg';
const HOSTED = 'https://openrouter.ai/api/v1', LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/;

// the pages a Kraken model was taught, back through the models it was made from. known is false where the record ends
function taught(file, seen = []) {
	const f = path.join(path.dirname(file), 'thread3.json');
	if (seen.includes(f) || !fs.existsSync(f)) return { pages: [], known: T3ED.KRAKEN_MODELS.some(m => m.file === path.basename(file)) };
	const r = JSON.parse(fs.readFileSync(f, 'utf8')), held = String(r.heldBack || '').split(', '), pages = (r.pages || []).filter(g => !held.includes(g.image));
	const from = r.from || {}, name = bare(from.title || '');
	if (from.doi) return { pages, known: true };
	const before = path.join(DATA, 'kraken-models', name, name + '.safetensors'), more = name && fs.existsSync(before) ? taught(before, [...seen, f]) : { pages: [], known: false };
	return { pages: [...pages, ...more.pages], known: more.known };
}
// not fetch: it gives up after five minutes without an answer, and a model that thinks can take longer
const post = (url, headers, body) => new Promise((res, rej) => {
	const q = (url.startsWith('https:') ? https : http).request(url, { method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, timeout: 900000 }, r => {
		const got = [];
		r.on('data', d => got.push(d)); r.on('error', rej); r.on('end', () => res({ status: r.statusCode, after: r.headers['retry-after'], text: Buffer.concat(got).toString('utf8') }));
	});
	q.on('timeout', () => q.destroy(new Error('no answer in 15 minutes'))); q.on('error', rej); q.end(body);
});
// one page, once. A refusal before anything is read is asked again; nothing else is, because it may have been charged
async function ask(endpoint, key, body) {
	const t0 = Date.now();
	for (let k = 0; ; k++) {
		const r = await post(endpoint + '/chat/completions', { 'Content-Type': 'application/json', 'User-Agent': 'THREAD3', ...(key ? { Authorization: 'Bearer ' + key } : {}) }, JSON.stringify(body)), t = r.text;
		let j = null;
		try { j = JSON.parse(t); } catch (e) { /* said below */ }
		if ([429, 503].includes(r.status) && k < 3) { await pause(Math.min(60, +r.after || 5 * 2 ** k) * 1000); continue; }
		if (r.status !== 200 || !j || j.error) throw Object.assign(new Error(String(j && j.error && (j.error.message || j.error) || `HTTP ${r.status}`).slice(0, 200)), { free: r.status !== 200 });
		const c = (j.choices || [])[0] || {}, m = (c.message || {}).content;
		return { text: Array.isArray(m) ? m.map(x => x.text || '').join('') : m || '', finish: c.finish_reason || '', usage: j.usage || null, ms: Date.now() - t0 };
	}
}
const row = (r, best) => `  ${(r.label + (r === best ? ' *' : '')).padEnd(38)} ${pct(r.wrong, r.letters).padStart(7)} ${String(r.wrong).padStart(6)} ${String(r.added).padStart(6)}   ${(r.marks ? pct(r.marksWrong, r.marks) : '-').padStart(7)}   ${r.cost == null ? '-' : usd(r.cost)}`;

export const modelTrialCommands = {
	async 'model-trial'(dir, o) {
		if (o.use !== undefined) {
			const p = load(dir), last = (p.modelTrials || []).at(-1), r = last && last.readers.find(r => r.label === o.use);
			if (!r) throw new Error(last ? `the last trial had no ${o.use}; it had ${last.readers.filter(r => r.kind !== 'text').map(r => r.label).join(', ')}` : 'no trial has been run here yet');
			if (r.kind === 'text') throw new Error('that is the text as it was, not a model');
			if (r.kind === 'kraken') { console.log(`Kraken reads on the command line: kraken ${dir} --add --model ${r.label}`); return; }
			T3ED.setPhaseModel(p, 'transcribe', r.label); save(dir, p);
			console.log(`Transcribe will use ${r.label}.`);
			return;
		}
		const { p, pages: checked } = corrected(dir), models = list(o.model), krakens = list(o.kraken), names = list(o.pages);
		const pages = names.length ? names.map(n => {
			const g = checked.find(g => g.image === n || bare(g.image) === n);
			if (!g) throw new Error(`${n} cannot be the answer key: no person has corrected it line by line, or the text or its boxes have changed since. Make its correction page: kraken-sheet ${dir} --page ${n}`);
			return g;
		}) : checked;
		if (!pages.length) throw new Error(`a trial needs pages that a person has corrected: kraken-sheet ${dir}`);
		if (new Set(pages).size < pages.length) throw new Error('a page is named twice');
		if (!models.length && !krakens.length) throw new Error('name what to compare: --model ID for each language model, --kraken NAME for each Kraken model');
		const num = (k, d) => { if (o[k] === undefined) return d; const n = +o[k]; if (!(n > 0)) throw new Error(`--${k} takes a number above 0`); return n; };
		const endpoint = String(o.endpoint || HOSTED).replace(/\/+$/, ''), local = LOCAL.test(endpoint + '/'), tokens = Math.round(num('tokens', 16000)), cap = num('cap', null), effort = typeof o.effort === 'string' ? o.effort : '';

		// the answer key
		const key = pages.map(g => { const ok = new Map(g.lines.map(l => [l.id, l.text])); return g.all.map(l => ({ id: l.id, text: ok.has(l.id) ? ok.get(l.id) : l.text, counted: ok.has(l.id) })); });
		const size = T3ED.trialScore('', key.flat()), left = pages.flatMap(g => g.left), why = {};
		left.forEach(l => { why[l.why] = (why[l.why] || 0) + 1; });
		if (!size.letters) throw new Error('these pages have no line that can be compared');
		console.log(`Answer key: ${pages.map(g => g.image).join(', ')}, ${many(size.byLine.length, 'line')}, ${many(size.letters, 'letter')}${size.marks ? ` and ${size.marks} accents and other marks` : ''}.`);
		if (left.length) console.log(`Not counted: ${Object.entries(why).map(([k, n]) => `${many(n, 'line')} with ${k}`).join(', ')}.`);

		// Kraken must not be scored on what it was taught
		const kr = krakens.map(name => {
			const m = findModel(name), t = taught(m.file), bad = pages.filter(g => t.pages.some(q => q.image === g.image && q.witness === p.item.witness));
			if (m.finds) throw new Error(`${m.title} finds lines and does not read them`);
			if (bad.length) throw new Error(`${name} was taught ${bad.map(g => g.image).join(', ')}, so it cannot be scored there. Leave it out, or choose other pages`);
			return { kind: 'kraken', label: name, file: m.file, known: t.known };
		});
		const py = kr.length ? krakenPython(o.python) : null;

		// one prompt a page, the same for every model: the image and the standards, never the text as it stands
		const sk = skill(), jobs = [], store = path.join(path.dirname(taskDir(dir, 'x', 1)), 'model-trial');
		const prompts = !models.length ? [] : await Promise.all(pages.map(async g => {
			const [id] = g.key.split('/'), q = T3ED.buildIndependentPrompt(p, sk, { id, file: g.image, index: 1, total: 1 });
			if (!q.parts.some(x => x.type === 'image_url')) throw new Error(`the image ${g.image} is not among the materials Transcribe is given`);
			q.parts = await Promise.all(q.parts.map(async x => { if (x.type !== 'image_url') return x; const b = await bytes(x.image_url.url); return { type: 'image_url', image_url: { url: `data:image/${typeOf(b)};base64,${b.toString('base64')}` } }; }));
			return q;
		}));
		let served = null;
		if (models.length) {
			const r = await fetch(endpoint + '/models', { headers: { 'User-Agent': 'THREAD3' }, signal: AbortSignal.timeout(60000) }).catch(e => ({ ok: false, status: e.message }));
			if (r.ok) served = new Map(((await r.json()).data || []).map(m => [m.id, m]));
			else if (!local) throw new Error(`the list of models and prices could not be fetched (${r.status})`);
		}
		for (const model of models) {
			const m = served && served.get(model), sees = m && ((m.architecture || {}).input_modalities || m.input_modalities);
			if (served && !m) throw new Error(`${model} is not served at ${endpoint}`);
			if (sees && !sees.includes('image')) throw new Error(`${model} does not read images`);
			const price = m && m.pricing || (local ? { prompt: 0, completion: 0 } : null);
			if (T3ED.trialCost(price, { input: 1, output: 1 }) === null) throw new Error(`the price of ${model} is not known, so it is not run`);
			pages.forEach((g, i) => {
				const q = prompts[i], body = { model, messages: [{ role: 'system', content: q.system }, { role: 'user', content: q.parts }], max_tokens: tokens, ...(effort ? endpoint === HOSTED ? { reasoning: { effort } } : { reasoning_effort: effort } : {}) };
				const file = path.join(store, sha(JSON.stringify([endpoint, body])).slice(0, 24) + '.json'), chars = q.system.length + q.parts.reduce((s, x) => s + (x.text || '').length, 0), images = q.parts.filter(x => x.type === 'image_url').length;
				const n = T3ED.trialScore('', key[i].map(l => ({ ...l, counted: true }))).letters, had = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
				jobs.push({ model, page: i, body, file, price, images, had, about: T3ED.trialCost(price, { input: chars / 4 + images * 3000, output: Math.min(tokens, n * 3 + 1500), images }), most: T3ED.trialCost(price, { input: chars / 2 + images * 12000, output: tokens, images }) });
			});
		}
		const todo = jobs.filter(j => !j.had), total = k => todo.reduce((s, j) => s + j[k], 0), paid = total('most') > 0;
		for (const model of models) {
			const mine = todo.filter(j => j.model === model), sum = k => mine.reduce((s, j) => s + j[k], 0), had = pages.length - mine.length;
			console.log(`  ${model}: ${mine.length ? `${many(mine.length, 'page')} to read, ${sum('most') ? `about ${usd(sum('about'))}, at most about ${usd(sum('most'))}` : 'free'}` : ''}${mine.length && had ? '; ' : ''}${had ? `${many(had, 'page')} read before with the same prompt, used again` : ''}`);
		}
		for (const k of kr) console.log(`  ${k.label}: Kraken, on this computer${k.known ? '' : '. THREAD3 has no full record of what it was taught, so make sure it was none of these pages'}`);
		if (paid) console.log(`Estimated cost: about ${usd(total('about'))}, and at most about ${usd(total('most'))} if every reply fills its limit of ${tokens} tokens.`);
		if (!o.run) { console.log(`Nothing has been run. To run it, add --run${paid ? ' --cap USD, the most it may spend' : ''}.`); return; }
		if (paid && cap === null) throw new Error('this trial costs money: give --cap USD, the most it may spend');
		if (paid && total('most') > cap) throw new Error(`this trial could cost ${usd(total('most'))}, more than the ${usd(cap)} allowed. Raise --cap, or name fewer pages or models, or a lower --tokens`);
		const secret = endpoint === HOSTED ? process.env.OPENROUTER_API_KEY : process.env.THREAD3_API_KEY;
		if (todo.length && !local && !secret) throw new Error(`no key for ${endpoint}: set ${endpoint === HOSTED ? 'OPENROUTER_API_KEY' : 'THREAD3_API_KEY'} in your shell`);

		// each model reads its pages one after another, the models side by side; every reply is kept as soon as it comes
		let spent = 0, held = 0;
		if (todo.length) fs.mkdirSync(store, { recursive: true });
		const lost = j => j.failed || j.had && (j.had.finish === 'length' || !j.had.text.trim());
		await Promise.all(models.map(async model => {
			for (const j of todo.filter(j => j.model === model)) {
				// a model that has failed a page cannot be scored, so nothing more is spent on it
				if (jobs.some(q => q.model === model && lost(q))) { j.failed = 'not asked'; continue; }
				if (paid && spent + held + j.most > cap) { j.failed = 'the money allowed would have run out'; continue; }
				held += j.most;
				try {
					const r = await ask(endpoint, secret, j.body), u = r.usage;
					const cost = u && u.cost != null ? +u.cost : u ? T3ED.trialCost(j.price, { input: u.prompt_tokens || 0, output: u.completion_tokens || 0, images: j.images }) : j.most;
					j.had = { model, page: pages[j.page].image, at: new Date().toISOString(), ...r, cost };
					spent += cost;
					fs.writeFileSync(j.file, JSON.stringify(j.had, null, 1));
				} catch (e) { j.failed = e.message; if (!e.free) { j.lost = j.most; spent += j.most; } }
				held -= j.most;
			}
		}));

		const readers = [], add = (r, texts) => {
			const s = texts.map((t, i) => T3ED.trialScore(t, key[i])), sum = {};
			for (const k of ['letters', 'wrong', 'added', 'marks', 'marksWrong']) sum[k] = s.reduce((n, x) => n + x[k], 0);
			readers.push({ ...r, ...sum, byLine: s.flatMap(x => x.byLine) });
		}, unfinished = [];
		for (const model of models) {
			const mine = jobs.filter(j => j.model === model), bad = mine.find(j => lost(j) && j.failed !== 'not asked');
			const cost = mine.reduce((s, j) => s + (j.had ? j.had.cost : j.lost || 0), 0) / pages.length;
			if (bad) unfinished.push({ label: model, why: `${pages[bad.page].image}: ${bad.failed || (bad.had.finish === 'length' ? `the reply was cut off at ${tokens} tokens; raise --tokens` : 'the reply was empty')}` });
			else add({ kind: 'model', label: model, cost }, mine.map(j => T3ED.trialReading(j.had.text)));
		}
		if (kr.length) {
			const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3trial-')), pts = s => s.split(' ').map(q => q.split(',').map(Number)), rtl = T3ED.textDir(p.item.language || '') === 'rtl';
			try {
				for (const [i, g] of pages.entries()) {
					fs.writeFileSync(path.join(tmp, `${i}.img`), await bytes(imageOf(p, g.key)));
					fs.writeFileSync(path.join(tmp, `${i}.json`), JSON.stringify(g.all.map((l, k) => ({ id: k, l })).filter(x => x.l.baseline && x.l.points).map(x => ({ id: x.id, b: pts(x.l.baseline), p: pts(x.l.points) }))));
				}
				for (const k of kr) {
					const texts = [];
					for (const i of pages.keys()) {
						await python(py, ['read', path.join(tmp, `${i}.img`), path.join(tmp, 'out.json'), '--lines', path.join(tmp, `${i}.json`), '--model', k.file, '--direction', rtl ? 'rtl' : 'ltr', '--threads', String(Math.max(1, Math.floor(os.cpus().length / 2)))]);
						texts.push(JSON.parse(fs.readFileSync(path.join(tmp, 'out.json'), 'utf8')).lines.sort((a, b) => a.id - b.id).map(l => l.chars.map(c => c[0]).join('')).join('\n'));
					}
					add({ kind: 'kraken', label: k.label, cost: 0 }, texts);
				}
			} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
		}
		// what doing nothing would score: the text as it was before the editor corrected it
		const ready = [...readers], was = pages.every(g => g.check.was), by = [...new Set(pages.map(g => g.check.readBy).filter(Boolean))];
		if (was) add({ kind: 'text', label: 'the text before you corrected it', cost: null }, pages.map(g => g.all.map(l => g.check.was[l.id] === undefined ? l.text : g.check.was[l.id]).join('\n')));
		const order = r => r.wrong * 1e6 + r.marksWrong;
		readers.sort((a, b) => order(a) - order(b)); ready.sort((a, b) => order(a) - order(b));
		const best = ready[0];
		if (readers.length) console.log(`\n  ${''.padEnd(38)} letters  wrong  added   accents   cost a page\n${readers.map(r => row(r, best)).join('\n')}`);
		for (const u of unfinished) console.log(`  ${u.label}: not scored. ${u.why}`);
		if (paid) console.log(`Spent now: ${usd(spent)}${todo.some(j => j.lost) ? ', counting at its highest a call that broke off, because it may have been charged' : ''}.`);
		const close = best ? ready.slice(1).filter(r => T3ED.trialSurer(best.byLine, r.byLine) < .975) : [];
		if (best) {
			console.log(`\n${best.label} had the fewest letters wrong${close.length ? `, but these pages cannot tell it from ${close.map(r => r.label).join(', ')}: weigh the cost, or correct more pages` : ready.length > 1 ? ', by more than chance would give on these lines' : ''}.`);
			const base = readers.find(r => r.kind === 'text');
			if (base && best.wrong >= base.wrong) console.log(`No reader did better than the text as it was${by.length ? `, which is the reading of ${by.join(' and ')}` : ''}.`);
		}
		if (!was) console.log('What doing nothing would score is not known for these pages: they were corrected before THREAD3 kept the first reading.');
		if (by.length) console.log(`The answer key began as the reading of ${by.join(' and ')}, which favours that reader and any like it.`);
		if (kr.length && models.length) console.log('Kraken was shown where each line stands; the language models had to find the lines themselves.');
		const every = (p.materials || []).flatMap(m => (m.images || []).map(i => `${m.id}/${i.name}`)), rest = every.filter(k => !pages.some(g => g.key === k)), cols = k => ((p.lineBoxes || {})[k] || { columns: [] }).columns.filter(c => (c.lines || []).length).length, tried = pages.map(g => cols(g.key)).filter(Boolean), other = [...new Set(rest.map(cols).filter(n => n && tried.length && !tried.includes(n)))];
		const missing = typeof o.missing === 'string' ? o.missing : '';
		console.log(`Not in this trial: ${[rest.length && `${many(rest.length, 'other page image')} of this project`, other.length && `pages of ${other.join(' or ')} columns`, missing].filter(Boolean).join('; ') || 'nothing THREAD3 knows of'}.${missing ? '' : ' THREAD3 cannot see whether other pages have another hand, damage or another layout: judge that yourself, and record it with --missing "..."'}`);
		if (!readers.length) { process.exitCode = 1; return; }
		// the project may have been saved by someone else while the models read
		const now = load(dir);
		now.modelTrials = [...(now.modelTrials || []), { at: new Date().toISOString(), pages: pages.map(g => g.image), lines: size.byLine.length, letters: size.letters, marks: size.marks, keyFrom: by, endpoint: models.length ? endpoint : '', tokens, effort, missing, spent, unfinished, tooClose: close.map(r => r.label), readers: readers.map(({ byLine, ...r }) => r) }];
		save(dir, now);
		if (best && best.kind === 'model') console.log(`To use one of them for Transcribe: model-trial ${dir} --use ${best.label}`);
	}
};
