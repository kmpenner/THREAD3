/*
	The project folder format (js/edition/store.js): a project written as
	readable files comes back exactly, and a person's edit to phases/ comes
	back as a new cycle by them that reopens the phase.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new DOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T3ED = createRequire(import.meta.url)(path.join(ROOT, 'js/thread3-edition.js'));
const S = T3ED.STAGES;

const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 250, 0xff, 0xd9]).toString('base64');
const WORK = '<div type="edition" xml:lang="gez"><pb n="162r" facs="R1/EMML_1939-177.jpg"/><lb n="1"/>ወአመ፡ ሞተ፡\n<lb n="2"/>ዮሴፍ፡ <unclear>ጻድቅ</unclear></div>';

function sample() {
	const p = T3ED.newProject({ witness: 'EMML 1939', section: 'fols 162r-168r', title: 'Death of Joseph' });
	p.materials.push({ id: 'R1', kind: 'image', label: 'EMML 1939', provenance: 'HMML', text: '',
		images: [{ name: 'EMML_1939-177.jpg', url: JPEG, thumb: JPEG }, { name: 'p2.jpg', url: 'https://example.org/iiif/p2/full/1500,/0/default.jpg' }],
		manifest: { url: 'https://example.org/manifest', label: 'EMML 1939', metadata: [] } });
	p.inkLines = { 'R1/EMML_1939-177.jpg': { lines: 22 } };
	const approve = (s, blocks, cycles) => {
		const ph = p.phases[s];
		ph.cycles = cycles || [{ n: 1, guidance: 'g', prompt: 'PROMPT for ' + s + '\n', response: '=== WORK ===\n' + (blocks.WORK || ''), blocks, curated: blocks, model: 'm', usage: { in: 3 } }];
		T3ED.skip(p, s, 'x'); ph.status = 'approved'; delete ph.skipReason;
		ph.approved = blocks;
	};
	approve('orient', { STATUS: 'done', IDENTIFICATION: 'EMML 1939', STANDARDS: 'Diplomatic.', REQUESTS: '', NOTES: 'Note one\nline two' });
	approve('layout', { WORK: '<div type="layout"><pb n="162r"/></div>', NOTES: '', STATUS: 'ok' });
	approve('transcribe', { WORK, NOTES: 'Read under UV.', STATUS: 'ok' });
	p.phases.reread.status = 'active';
	p.phases.reread.cycles = [{ n: 1, guidance: '', response: 'r', blocks: { WORK }, curated: { WORK: WORK.replace('ጻድቅ', 'ጻድቃን') } }];
	p.current = 'reread';
	return p;
}

test('a project written as a folder comes back exactly', () => {
	const p = sample(), files = T3ED.toFolder(p);
	assert.deepEqual(T3ED.fromFolder(files), JSON.parse(JSON.stringify(p)));
});

test('the folder is readable: TEI per phase, blocks as Markdown, prompts as text, data images as files, online images pointed to', () => {
	const files = T3ED.toFolder(sample());
	const xml = files['phases/transcribe.xml'];
	assert.match(xml, /^<\?xml[^>]*\?>\n<TEI xmlns="http:\/\/www.tei-c.org\/ns\/1.0">/);
	assert.match(xml, /\n<lb n="1"\/>ወአመ፡/);
	assert.equal(T3ED.unwrapXML(xml), WORK);
	assert.match(files['phases/orient.md'], /<!-- thread3:block NOTES -->\nNote one\nline two\n/);
	assert.equal(files['history/transcribe-1/prompt.md'], 'PROMPT for transcribe\n');
	assert.ok(files['images/R1/EMML_1939-177.jpg'] instanceof Uint8Array);
	assert.ok(files['images/R1/.thumbs/EMML_1939-177.jpg']);
	assert.ok(!Object.keys(files).some(k => /p2\.jpg/.test(k)), 'an online image is not copied');
	const meta = JSON.parse(files['thread3.json']);
	assert.equal(meta.thread3Store, 1);
	assert.match(meta.project.materials[0].images[1].url, /^https:/);
	assert.ok(!/base64/.test(files['thread3.json']), 'no image data in the machine file');
	// the reread phase is not approved: its curated work is shown, from cycle 1
	assert.match(T3ED.unwrapXML(files['phases/reread.xml']), /ጻድቃን/);
	assert.equal(meta.files['phases/reread.xml'].from, 'reread cycle 1 WORK');
});

test('sha256 matches the standard digest', () => {
	assert.equal(T3ED.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
	assert.equal(T3ED.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
	assert.equal(T3ED.sha256('ዮሴፍ'), (await_sha('ዮሴፍ')));
});
function await_sha(s) { return createRequire(import.meta.url)('node:crypto').createHash('sha256').update(s).digest('hex'); }

test('an unchanged folder reports no changes', () => {
	const p = sample();
	const c = T3ED.folderChanges(p, T3ED.toFolder(p));
	assert.deepEqual([c.edits, c.invalid, c.tampered, c.conflicts], [[], [], [], []]);
});

test('a one-letter edit to an approved phase comes back as a cycle by its author, reopening the phase and staling later ones', () => {
	const p = sample(), files = T3ED.toFolder(p);
	// layout approved after transcribe would rest on it; make reread approved downstream instead
	files['phases/transcribe.xml'] = files['phases/transcribe.xml'].replace('ጻድቅ', 'ጻድቃ');
	const c = T3ED.folderChanges(p, files);
	assert.equal(c.edits.length, 1);
	assert.equal(c.edits[0].stage, 'transcribe');
	assert.deepEqual(c.edits[0].paths, ['phases/transcribe.xml']);
	assert.equal(c.edits[0].conflict, false);
	assert.match(c.edits[0].blocks.WORK, /ጻድቃ</);
	assert.equal(c.edits[0].blocks.NOTES, 'Read under UV.', 'unedited blocks of the phase are kept');
	const n = p.phases.transcribe.cycles.length;
	assert.deepEqual(T3ED.applyFolderEdits(p, c, { by: 'Ken', commit: 'abc123' }), ['transcribe']);
	const ph = p.phases.transcribe, cyc = ph.cycles[ph.cycles.length - 1];
	assert.equal(ph.cycles.length, n + 1);
	assert.equal(ph.status, 'active');
	assert.equal(p.current, 'transcribe');
	assert.equal(cyc.by, 'Ken');
	assert.equal(cyc.source, 'repo');
	assert.match(cyc.feedback, /Edited in the repo: phases\/transcribe.xml \(abc123\)/);
	assert.ok(Array.isArray(cyc.checks), 'the phase checks ran on the edit');
	assert.equal(p.phases.reread.status, 'pending', 'the active phase after it waits again');
});

test('reopening an approved phase from the folder makes later approved phases stale', () => {
	const p = sample(), files = T3ED.toFolder(p);
	files['phases/orient.md'] = files['phases/orient.md'].replace('Diplomatic.', 'Diplomatic, with expansions.');
	const c = T3ED.folderChanges(p, files);
	assert.equal(c.edits[0].stage, 'orient');
	assert.equal(c.edits[0].blocks.STANDARDS, 'Diplomatic, with expansions.');
	T3ED.applyFolderEdits(p, c, { by: 'A. Editor' });
	assert.deepEqual(T3ED.staleFrom(p, 'layout'), ['orient']);
	assert.deepEqual(T3ED.staleFrom(p, 'transcribe'), ['orient']);
});

test('malformed XML is reported and never applied', () => {
	const p = sample(), files = T3ED.toFolder(p);
	files['phases/transcribe.xml'] = files['phases/transcribe.xml'].replace('</unclear>', '');
	const c = T3ED.folderChanges(p, files);
	assert.equal(c.edits.length, 0);
	assert.equal(c.invalid.length, 1);
	assert.equal(c.invalid[0].path, 'phases/transcribe.xml');
});

test('changes to history, images or the machine file are flagged, not applied', () => {
	const p = sample(), files = T3ED.toFolder(p);
	files['history/transcribe-1/prompt.md'] += 'tampered';
	files['images/R1/EMML_1939-177.jpg'] = new Uint8Array([1, 2, 3]);
	files['README.md'] += 'my notes';
	const c = T3ED.folderChanges(p, files);
	assert.deepEqual(c.tampered, ['history/transcribe-1/prompt.md', 'images/R1/EMML_1939-177.jpg']);
	assert.equal(c.edits.length, 0);
});

test('an edit to a phase THREAD3 has also changed since writing is a conflict, left alone unless forced', () => {
	const p = sample(), files = T3ED.toFolder(p);
	p.phases.transcribe.cycles.push({ n: 2, guidance: 'more', blocks: { WORK }, curated: { WORK } });
	files['phases/transcribe.xml'] = files['phases/transcribe.xml'].replace('ጻድቅ', 'ጻድቃ');
	const c = T3ED.folderChanges(p, files);
	assert.deepEqual(c.conflicts, ['transcribe']);
	assert.deepEqual(T3ED.applyFolderEdits(p, c, { by: 'Ken' }), []);
	assert.equal(p.phases.transcribe.status, 'approved');
	assert.deepEqual(T3ED.applyFolderEdits(p, c, { by: 'Ken', force: ['transcribe'] }), ['transcribe']);
});

test('a folder from a newer format is refused with a reason', () => {
	const files = T3ED.toFolder(sample()), meta = JSON.parse(files['thread3.json']);
	meta.thread3Store = 2;
	files['thread3.json'] = JSON.stringify(meta);
	assert.throws(() => T3ED.fromFolder(files), /format 2.*reads format 1/);
	assert.throws(() => T3ED.fromFolder({ 'thread3.json': '{}' }), /not a THREAD3 project folder/);
});

test('editors adding Windows line ends or indentation outside text still read back', () => {
	const p = sample(), files = T3ED.toFolder(p);
	files['phases/orient.md'] = files['phases/orient.md'].replace(/\n/g, '\r\n');
	const back = T3ED.fromFolder(files);
	assert.equal(back.phases.orient.approved.NOTES, 'Note one\nline two');
});

test('the folder as a zip comes back exactly', async () => {
	const p = sample(), zip = T3ED.folderZip(p);
	assert.deepEqual([...zip.slice(0, 4)], [0x50, 0x4B, 0x03, 0x04]);
	const files = await T3ED.unzipFolder(zip);
	assert.deepEqual(T3ED.fromFolder(files), JSON.parse(JSON.stringify(p)));
	assert.deepEqual(T3ED.folderChanges(p, files).edits, []);
});

test('a GitHub "Download ZIP" (deflated, inside repo-main/) reads back, and an edit in it is found', async () => {
	const fs = await import('node:fs'), os = await import('node:os'), { execFileSync } = await import('node:child_process');
	const p = sample(), files = T3ED.toFolder(p);
	files['phases/transcribe.xml'] = files['phases/transcribe.xml'].replace('ጻድቅ', 'ጻድቃ');
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 't3zip-')), root = path.join(tmp, 'my-edition-main');
	for (const [k, d] of Object.entries(files)) { const f = path.join(root, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); }
	fs.mkdirSync(path.join(root, '.github'), { recursive: true }); fs.writeFileSync(path.join(root, '.github/x.yml'), 'a: 1');
	execFileSync('python3', ['-c', 'import zipfile,os,sys\nz=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED)\nfor d,_,fs in os.walk(sys.argv[2]):\n  for f in fs: p=os.path.join(d,f); z.write(p,os.path.relpath(p,os.path.dirname(sys.argv[2])))\nz.close()', path.join(tmp, 'z.zip'), root]);
	const back = await T3ED.unzipFolder(fs.readFileSync(path.join(tmp, 'z.zip')));
	assert.ok(!Object.keys(back).some(k => /\.github/.test(k)));
	const c = T3ED.folderChanges(p, back);
	assert.deepEqual(c.edits.map(e => e.stage), ['transcribe']);
	assert.deepEqual(c.tampered, []);
	fs.rmSync(tmp, { recursive: true });
});

test('a zip that is not a project folder is refused with a reason', async () => {
	await assert.rejects(T3ED.unzipFolder(new Uint8Array([1, 2, 3])), /not a zip/);
});
