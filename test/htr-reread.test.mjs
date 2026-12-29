import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis; globalThis.DOMParser = globalThis.DOMParser || DOMParser;
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3TOOLS: T } = globalThis;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKILL = T3ED.parseSkill(fs.readFileSync(path.join(ROOT, 'data/skill/SKILL.md'), 'utf8'));

const HTR = '<div type="edition"><ab><lb n="1"/>λόγος ἀρχῇ <lb n="2"/>ἐν <unclear>ἀρχῇ</unclear> ἦν <lb n="3"/>καὶ φῶς <lb n="4"/>ὁ λόγος</ab></div>';
const VLM = '<div type="edition"><ab><lb n="1"/>λογος αρχη <lb n="2"/>ἐν ἀρχῇ ἦν <lb n="3"/>καὶ ζωὴ <lb n="4"/>ὁ λόγος</ab></div>';

function htrProject() {
	const p = T3ED.newProject({ witness: 'Test', section: 'Jn 1', language: 'Greek' });
	const htrW = '<div type="edition"><ab><lb n="1"/><zone type="word" xml:id="z1"/>λόγος ἀρχῇ <lb n="2"/>ἐν <unclear>ἀρχῇ</unclear> ἦν</ab></div>';
	const vlmW = '<div type="edition"><ab><lb n="1"/>λογος αρχη <lb n="2"/>ἐν ἀρχῇ ἦν</ab></div>';
	p.phases.transcribe.cycles = [
		{ n: 1, model: 'Kraken PAGE import', blocks: { WORK: htrW } },
		{ n: 2, model: 'gpt-test', blocks: { WORK: vlmW }, curated: { WORK: vlmW } }
	];
	p.phases.transcribe.status = 'approved';
	p.phases.transcribe.approved = { WORK: vlmW };
	return p;
}

describe('Phase 6: HTR vs model disagreement in Reread', function() {
	it('htrDisagreements classifies over-normalization, guesses at damage, and genuine readings', function() {
		const d = T.htrDisagreements(HTR, VLM);
		assert.deepEqual(d.rows.map(r => r.n + ':' + r.kind), ['1:overnormalized', '2:guess', '3:reading']);
		assert.deepEqual(d.counts, { overnormalized: 1, guess: 1, reading: 1, layout: 0, spacing: 0 });
		// line 2 spells the same in both: the HTR marks it unclear, the model reads it fluently — still a guess
		const guess = d.rows.find(r => r.kind === 'guess');
		assert.equal(guess.htr, guess.vlm);
	});

	it('a low-confidence HTR word the model reads fluently is also a guess', function() {
		const htr = '<div><ab><lb n="1"/>καὶ <w cert="low">θεός</w></ab></div>';
		const vlm = '<div><ab><lb n="1"/>καὶ θεός</ab></div>';
		const d = T.htrDisagreements(htr, vlm);
		assert.deepEqual(d.rows.map(r => r.kind), ['guess']);
	});

	it('htrTextOf finds the layout-import cycle and ignores model-only cycles', function() {
		assert.match(T.htrTextOf(htrProject()), /<zone type="word"/);
		const plain = T3ED.newProject({ witness: 'x', section: 'y', language: 'Greek' });
		plain.phases.transcribe.cycles = [{ n: 1, model: 'gpt-test', blocks: { WORK: VLM } }];
		assert.equal(T.htrTextOf(plain), '');
	});

	it('the reread prompt and guide note surface HTR disagreements', function() {
		const txt = T3ED.promptToText(T3ED.buildPrompt(htrProject(), 'reread', SKILL, {}));
		assert.match(txt, /HTR transcription vs model reading/);
		assert.match(txt, /line 1 \[over-normalized\]/);
		assert.match(txt, /line 2 \[possible guess\]/);
		assert.match(txt, /normalization belongs to the Normalize stage/);
		assert.match(T.note(htrProject(), 'reread', ''), /Against the HTR transcription: 1 over-normalized line\(s\), 1 possible guess/);
	});

	it('the reread check warns overnormalized and htr_guess on the fidelity axis', function() {
		const p = htrProject();
		const got = T3ED.check(p, 'reread', { WORK: p.phases.transcribe.approved.WORK, STATUS: 'done' });
		const codes = got.map(k => k.code);
		assert.ok(codes.includes('overnormalized') && codes.includes('htr_guess'), codes.join(','));
		assert.match(got.find(k => k.code === 'overnormalized').msg, /line 1/);
		assert.equal(T3ED.checkAxis('overnormalized'), 'fidelity');
		assert.equal(T3ED.checkAxis('htr_guess'), 'fidelity');
		// without an HTR cycle, neither warning fires
		const plain = T3ED.newProject({ witness: 'x', section: 'Jn 1', language: 'Greek' });
		plain.phases.transcribe.cycles = [{ n: 1, model: 'gpt-test', blocks: { WORK: VLM }, curated: { WORK: VLM } }];
		plain.phases.transcribe.status = 'approved';
		plain.phases.transcribe.approved = { WORK: VLM };
		const clean = T3ED.check(plain, 'reread', { WORK: VLM, STATUS: 'done' });
		assert.ok(!clean.some(k => k.code === 'overnormalized' || k.code === 'htr_guess'), clean.map(k => k.code).join(','));
	});

	// a layout file taken in as THREAD3 really stores it: approved work, with no cycle
	const PAGE = '<PcGts xmlns="http://schema.primaresearch.org/PAGE/gts/pagecontent/2019-07-15"><Page imageFilename="1.png" imageWidth="1000" imageHeight="1000"><TextRegion id="r"><Coords points="0,0 900,0 900,900 0,900"/>'
		+ [['λόγος ἀρχῇ', .99], ['ἐν ἀρχῇ ἦν', .3], ['καὶ φῶς', .99]].map(([t, c], i) => `<TextLine id="l${i}"><Coords points="10,${100 * i + 10} 800,${100 * i + 10} 800,${100 * i + 60} 10,${100 * i + 60}"/>`
			+ t.split(' ').map((w, k) => `<Word id="w${i}${k}"><Coords points="${10 + 200 * k},${100 * i + 10} ${190 + 200 * k},${100 * i + 10} ${190 + 200 * k},${100 * i + 60} ${10 + 200 * k},${100 * i + 60}"/><TextEquiv conf="${c}"><Unicode>${w}</Unicode></TextEquiv></Word>`).join('')
			+ `<TextEquiv><Unicode>${t}</Unicode></TextEquiv></TextLine>`).join('') + '</TextRegion></Page></PcGts>';
	const redraft = (p, work) => { T3ED.reopen(p, 'transcribe', 'test'); const c = T3ED.startCycle(p, 'transcribe', ''); T3ED.receiveDraft(p, 'transcribe', c, T3ED.blocksToText({ WORK: work, STATUS: 'done' }), { model: 'gpt-test' }); T3ED.approve(p, 'transcribe'); };

	it('an imported reading is still there to compare after another text is approved', function() {
		const p = T3ED.newProject({ witness: 'Test', section: 'Jn 1', language: 'Greek' });
		T3ED.importTEI(p, PAGE, { file: 'one.xml' });
		const own = p.phases.transcribe.approved.WORK;
		assert.equal(T.htrTextOf(p), own);
		assert.doesNotMatch(T3ED.promptToText(T3ED.buildPrompt(p, 'reread', SKILL, {})), /HTR transcription vs model/, 'nothing to compare with yet');
		const plain = '<div type="edition" subtype="diplomatic"><ab><lb n="1"/>λογος αρχη <lb n="2"/>ἐν ἀρχῇ ἦν <lb n="3"/>καὶ ζωὴ</ab></div>';
		redraft(p, plain);
		assert.equal(T.htrTextOf(p), own);
		const d = T.htrDisagreements(T.htrTextOf(p), p.phases.transcribe.approved.WORK);
		assert.deepEqual(d.rows.map(r => r.n + ':' + r.kind), ['1:overnormalized', '2:guess', '3:reading']);
		assert.match(T3ED.promptToText(T3ED.buildPrompt(p, 'reread', SKILL, {})), /line 1 \[over-normalized\]/);
		assert.match(T.note(p, 'reread', ''), /1 over-normalized line\(s\), 1 possible guess/);
		// a second approval, a saved file, and a new import
		redraft(p, plain.replace('ζωὴ', 'φῶς'));
		assert.equal(T.htrTextOf(JSON.parse(JSON.stringify(p))), own);
		T3ED.importTEI(p, PAGE.replace(/φῶς/g, 'φάος'), { file: 'two.xml' });
		assert.match(T.htrTextOf(p), /φάος/);
	});
	it('a project whose import was replaced before copies were kept is not compared with the wrong text', function() {
		const p = T3ED.newProject({ witness: 'Test', section: 'Jn 1', language: 'Greek' });
		T3ED.importTEI(p, PAGE, { file: 'one.xml' });
		const own = p.phases.transcribe.approved.WORK;
		redraft(p, own.replace('φῶς', 'ζωὴ'));
		delete p.phases.transcribe.imported.work;
		assert.equal(T.htrTextOf(p), '');
		redraft(p, own);
		assert.equal(p.phases.transcribe.imported.work, undefined);
	});
	it('an imported edition with no place on the image is not a machine reading', function() {
		const p = T3ED.newProject({ witness: 'Test', section: 'Jn 1', language: 'Greek' });
		T3ED.importTEI(p, '<TEI><text><body>' + VLM.replace('type="edition"', 'type="edition" subtype="diplomatic"') + '</body></text></TEI>', { file: 'ed.xml' });
		assert.equal(T.htrTextOf(p), '');
	});
});
