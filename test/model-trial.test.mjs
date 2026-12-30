// which model reads the editor's own pages best: scores, costs, and what is refused, with stand-in models
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { scripts } from './scripts.mjs';
globalThis.window = globalThis;
for (const f of scripts(['thread3-tools', 'thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });
const { T3ED } = globalThis, ROOT = path.resolve(import.meta.dirname, '..');
const L = (...t) => t.map(text => ({ text, counted: true })), pick = s => [s.letters, s.wrong, s.added, s.marks, s.marksWrong];

test('a page is scored letter by letter, accents apart, and each error goes to its line', () => {
	assert.deepEqual(pick(T3ED.trialScore('abc def', L('abc', 'def'))), [6, 0, 0, 0, 0]);
	assert.deepEqual(pick(T3ED.trialScore('ABC, d\nef.', L('abc', 'def'))), [6, 0, 0, 0, 0], 'capitals, points and line ends are not compared');
	const s = T3ED.trialScore('abx dzef', L('abc', 'def')); assert.deepEqual(pick(s), [6, 2, 1, 0, 0]); assert.deepEqual(s.byLine.map(l => l.wrong), [1, 1]);
	assert.deepEqual(pick(T3ED.trialScore('λογος', L('λόγος'))), [5, 0, 0, 1, 1]); assert.deepEqual(pick(T3ED.trialScore('λόγοσ', L('λόγος'))), [5, 0, 0, 1, 0]);
	assert.deepEqual(pick(T3ED.trialScore('σοφος', L('ϹΟΦΟϹ'))), [5, 0, 0, 0, 0], 'a lunate sigma is a sigma');
	assert.deepEqual(pick(T3ED.trialScore('', L('λόγος'))), [5, 5, 0, 1, 1]);
	assert.deepEqual(pick(T3ED.trialScore('abcxdef'.repeat(400), L('abcdef'))).slice(0, 1), [6]); assert.equal(T3ED.trialScore('abc'.repeat(1000), L('abc')).wrong, 2997, 'an endless reading is all counted');
	const q = [{ text: 'abc', counted: true }, { text: 'qqq', counted: false }, { text: 'def', counted: true }];
	assert.deepEqual(pick(T3ED.trialScore('abc zzzzz def', q)), [6, 0, 0, 0, 0], 'a line the editor was unsure of counts for nobody');
});
test('the reply is read as it stands on the page', () => {
	assert.equal(T3ED.trialReading('=== WORK ===\n<div><fw>HEAD</fw><note place="margin">n</note><lb n="1"/><choice><abbr>dns</abbr><expan>dominus</expan></choice> <unclear>est</unclear></div>\n=== STATUS ===\ndone').replace(/\s+/g, ' '), 'dns est');
	assert.equal(T3ED.trialReading('Here it is:\n```xml\n<div><lb/>est</div>\n```'), 'est');
});
test('costs and closeness', () => {
	assert.equal(T3ED.trialCost({ prompt: '0.000001', completion: '0.00001', image: '0.001' }, { input: 1000, output: 100, images: 1 }), .003);
	assert.equal(T3ED.trialCost({ prompt: '-1', completion: '-1' }, { input: 1, output: 1 }), null); assert.equal(T3ED.trialCost(null, { input: 1, output: 1 }), null);
	const w = n => Array.from({ length: 40 }, (_, i) => ({ wrong: i % n ? 0 : 1 })), all = Array.from({ length: 40 }, () => ({ wrong: 1 }));
	assert.ok(T3ED.trialSurer(w(8), all) > .99); assert.equal(T3ED.trialSurer(w(8), w(8)), .5); assert.ok(T3ED.trialSurer(w(8), w(7)) < .975);
});

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const say = (n, word) => Array.from({ length: 10 }, (_, i) => `<lb n="${i + 1}"/>verse ${'abcdefghij'[i]} ${word} ${n}`).join('\n');
// a Kraken that reads a line by the number it is given
const FAKE = `#!/usr/bin/env node
const fs=require('fs'),a=process.argv.slice(2);if(a[0]==='-c')process.exit(0);const o=k=>a[a.indexOf(k)+1],word=fs.readFileSync(o('--model'),'utf8');
fs.writeFileSync(a[3],JSON.stringify({lines:JSON.parse(fs.readFileSync(o('--lines'))).map(l=>({id:l.id,chars:[...('verse '+'abcdefghij'[l.id]+' '+word+' 7')].map(c=>[c,1])}))}));`;
test('a trial: priced first, run once under a cap, scored, and never against an unchecked page', { skip: process.platform === 'win32' && 'needs a script that runs by its first line' }, async () => {
	const base = fs.mkdtempSync(path.join(os.tmpdir(), 't3mt-')), d = path.join(base, 'p'), py = path.join(base, 'python'), file = path.join(d, 'project.json'), asked = [];
	const word = { 'x/good': 'teyt', 'x/poor': 'tabt', 'x/free': 'teyt', 'x/cut': 'teyt', 'x/broken': 'teyt' }, price = { prompt: '0.000001', completion: '0.00001' };
	const srv = http.createServer((q, r) => {
		if (q.url === '/v1/models') { r.end(JSON.stringify({ data: [...Object.keys(word).map(id => ({ id, architecture: { input_modalities: ['text', 'image'] }, pricing: id === 'x/free' ? { prompt: '0', completion: '0' } : price })), { id: 'x/blind', architecture: { input_modalities: ['text'] }, pricing: price }, { id: 'x/auto', pricing: { prompt: '-1', completion: '-1' } }] })); return; }
		let b = ''; q.on('data', x => { b += x; }); q.on('end', () => {
			const j = JSON.parse(b), text = j.messages[1].content.map(x => x.text || '').join('\n'); asked.push({ ...j, text });
			if (j.model === 'x/broken') { r.statusCode = 400; r.end('{"error":{"message":"no such thing"}}'); return; }
			r.end(JSON.stringify({ choices: [{ finish_reason: j.model === 'x/cut' ? 'length' : 'stop', message: { content: `=== WORK ===\n<div>${say(/p(\d)\.png/.exec(text)[1], word[j.model])}</div>\n=== STATUS ===\ndone` } }], usage: { prompt_tokens: 1000, completion_tokens: 100, ...(j.model === 'x/good' ? { cost: .5 } : {}) } }));
		});
	});
	await new Promise(k => srv.listen(0, '127.0.0.1', k));
	const env = { ...process.env, XDG_DATA_HOME: base, THREAD3_KRAKEN: '', THREAD3_KRAKEN_MODELS: '' }, to = ['--endpoint', `http://127.0.0.1:${srv.address().port}/v1`];
	const cli = async (...a) => { try { const r = await promisify(execFile)('node', [path.join(ROOT, 'cli/thread3.mjs'), ...a], { env, timeout: 60000 }); return { ok: true, out: r.stdout + r.stderr }; } catch (e) { return { ok: false, out: (e.stdout || '') + (e.stderr || '') }; } };
	const fine = async (...a) => { const r = await cli(...a); assert.ok(r.ok, r.out); return r.out; }, no = async (re, ...a) => { const r = await cli(...a); assert.ok(!r.ok, r.out); assert.match(r.out, re); }, P = () => JSON.parse(fs.readFileSync(file, 'utf8')), put = f => { const p = P(); f(p); fs.writeFileSync(file, JSON.stringify(p)); };
	const trial = (...a) => ['model-trial', d, ...to, ...a], two = ['--model', 'x/good', '--model', 'x/poor'];
	const correct = async n => {
		await fine('kraken-sheet', d, '--page', `p${n}`); const data = JSON.parse(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(d, `correct-p${n}.html`), 'utf8'))[1]), f = path.join(base, 'c.json');
		fs.writeFileSync(f, JSON.stringify({ thread3: 'corrected lines', project: data.project, page: data.page, boxes: data.boxes, matched: true, lines: data.lines.map((l, i) => ({ id: l.id, read: l.read, corrected: l.read.replace('text', 'teyt'), unsure: i === 9 })) })); await fine('kraken-sheet', d, '--take', f);
	};
	try {
		fs.writeFileSync(py, FAKE, { mode: 0o755 }); await fine('new', d, '--witness', 'W', '--section', 'S');
		put(p => { p.item.language = 'Latin'; T3ED.addMaterial(p, { kind: 'images', label: 'I', images: ['7', '8', '9'].map(n => ({ name: `p${n}.png`, url: `data:image/png;base64,${PNG}` })) });
			Object.assign(p.phases.transcribe, { status: 'approved', approved: { STATUS: 'done', WORK: `<div type="edition">${[7, 8, 9].map(n => `<pb n="${n}"/><ab>${say(n, 'text')}</ab>`).join('')}</div>` } }); p.lineReading = { by: 'x/poor' };
			p.lineBoxes = Object.fromEntries([7, 8, 9].map(n => [`R1/p${n}.png`, { width: 1000, height: 1000, columns: [{ box: [100, 100, 900, 900], lines: Array.from({ length: 10 }, (_, i) => [100, 100 + 40 * i, 900, 130 + 40 * i]) }] }])); });
		await no(/needs pages that a person has corrected/, ...trial(...two)); await correct(7);
		await no(/p8 cannot be the answer key: no person has corrected it/, ...trial(...two, '--pages', 'p7,p8')); await correct(8);

		const plan = await fine(...trial(...two)); assert.match(plan, /Answer key: p7\.png, p8\.png, 18 lines/); assert.match(plan, /2 lines with the unsure mark/); assert.match(plan, /x\/good: 2 pages to read, about \$[\d.]+, at most about \$[\d.]+/); assert.match(plan, /Nothing has been run/); assert.equal(asked.length, 0);
		await no(/give --cap USD/, ...trial(...two, '--run')); await no(/more than the \$0\.01 allowed/, ...trial(...two, '--run', '--cap', '0.01'));
		await no(/does not read images/, ...trial('--model', 'x/blind')); await no(/price of x\/auto is not known/, ...trial('--model', 'x/auto')); await no(/x\/none is not served/, ...trial('--model', 'x/none')); assert.equal(asked.length, 0, 'nothing is spent before it is allowed');

		const run = [...trial(...two, '--model', 'x/cut', '--model', 'x/broken'), '--run', '--cap', '9', '--missing', 'the second hand'], out = await fine(...run);
		assert.equal(asked.length, 6, 'each page once, and no more for a model that failed one');
		assert.ok(asked.every(a => !/teyt|verse|text 7/.test(a.text)), 'the readers are not shown the text'); assert.ok(asked.every(a => a.messages[1].content.filter(x => x.type === 'image_url').length === 1));
		// 18 lines of 11 letters: verse, a letter, a word of four, a number
		const t = P().modelTrials[0], R = n => t.readers.find(r => r.label === n); assert.equal(t.letters, 198); assert.deepEqual(t.readers.map(r => [r.label, r.wrong]), [['x/good', 0], ['the text before you corrected it', 18], ['x/poor', 36]]);
		assert.equal(R('x/good').cost, .5); assert.ok(Math.abs(R('x/poor').cost - .002) < 1e-9, 'worked out from the tokens where no cost is given'); assert.ok(Math.abs(t.spent - 1.006) < 1e-9);
		assert.match(out, /x\/cut: not scored\. p7\.png: the reply was cut off/); assert.match(out, /x\/broken: not scored\. p7\.png: no such thing/); assert.match(out, /began as the reading of x\/poor/); assert.match(out, /Not in this trial: 1 other page image of this project; the second hand\./);
		assert.match(out, /x\/good had the fewest letters wrong, by more than chance/);

		const n = asked.length, again = await fine(...trial(...two, '--run')); assert.equal(asked.length, n, 'what was paid for is not asked for twice'); assert.match(again, /2 pages read before/);
		await fine(...trial('--model', 'x/free', '--run')); assert.equal(asked.length, n + 2, 'a free model needs no cap');
		assert.match(await fine('model-trial', d, '--use', 'x/free'), /Transcribe will use x\/free/); assert.equal(P().models.transcribe, 'x/free'); await no(/had no x\/poor/, 'model-trial', d, '--use', 'x/poor');

		// Kraken: not on a page it, or the model it came from, was taught
		const km = (name, text, rec) => { const h = path.join(base, 'kraken-models', name); fs.mkdirSync(h, { recursive: true }); fs.writeFileSync(path.join(h, name + '.safetensors'), text); if (rec) fs.writeFileSync(path.join(h, 'thread3.json'), JSON.stringify(rec)); };
		km('one', 'teyt', { pages: [{ witness: 'W', image: 'p8.png' }, { witness: 'W', image: 'p7.png' }], heldBack: 'p7.png', from: { doi: '10/x', title: 'X' } }); km('two', 'teyt', { pages: [], from: { title: 'one.safetensors' } }); km('odd', 'text');
		const kr = (...a) => ['model-trial', d, '--python', py, ...a];
		await no(/one was taught p8\.png/, ...kr('--kraken', 'one')); await no(/two was taught p8\.png/, ...kr('--kraken', 'two', '--pages', 'p8'));
		const k = await fine(...kr('--kraken', 'one', '--kraken', 'odd', '--pages', 'p7', '--run')); assert.match(k, /odd: Kraken, on this computer\. THREAD3 has no full record/); assert.doesNotMatch(k, /one: Kraken, on this computer\. THREAD3/);
		assert.deepEqual(P().modelTrials.at(-1).readers.map(r => [r.label, r.wrong]), [['one', 0], ['odd', 9], ['the text before you corrected it', 9]]);

		// a second round of corrections keeps the first reading
		await correct(7); assert.match(Object.values(P().linesChecked['p7.png'].was)[0], /verse a text 7/); assert.equal(P().linesChecked['p7.png'].readBy, 'x/poor');
		put(p => { p.phases.transcribe.cycles.forEach(c => { if (c.curated) c.curated.WORK = c.curated.WORK.replace('verse a teyt 7', 'verse a tent 7'); }); if (p.phases.transcribe.approved) p.phases.transcribe.approved.WORK = p.phases.transcribe.approved.WORK.replace('verse a teyt 7', 'verse a tent 7'); });
		assert.match(await fine(...trial(...two)), /1 line with a change made since the page was corrected/);
	} finally { srv.close(); fs.rmSync(base, { recursive: true, force: true }); }
});
