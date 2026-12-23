/*
	CLI commands from the ZDE lessons: iiif
	(TOML → manifest), table (CSV → TEI table material), oai (OAI-PMH harvest),
	ner (candidate mentions), attributes (consensus/dissent), material
	--preprocess provenance, and the read-only MCP server over a project.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { ROOT } from './scripts.mjs';

const CLI = path.join(ROOT, 'cli/thread3.mjs');
const dir = fs.mkdtempSync(path.join(ROOT, 'scratch', 'cli-zde-'));
const run = (...a) => execFileSync('node', [CLI, ...a], { encoding: 'utf8', stdio: 'pipe' });
const project = () => JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('iiif writes a Presentation 3 manifest from a TOML declaration', () => {
	fs.writeFileSync(path.join(dir, 'letter.toml'), 'mf_id = "letter_00001.json"\nmf_lang = "en"\nmf_label = "Letter"\n[mf_data]\n"letter_00001_001" = "https://iiif.example.org/a/info.json"');
	assert.match(run('iiif', dir, '--toml', path.join(dir, 'letter.toml')), /1 canvas/);
	const mf = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
	assert.equal(mf.type, 'Manifest');
	assert.equal(mf.items[0].items[0].items[0].body.service[0].id, 'https://iiif.example.org/a');
});

test('table, oai, ner, attributes and material --preprocess land on the project', () => {
	run('new', dir, '--witness', 'Codex X', '--section', 'p. 1');
	fs.writeFileSync(path.join(dir, 't.csv'), 'shelfmark,place\nQ1,Paris\n');
	assert.match(run('table', dir, '--file', path.join(dir, 't.csv')), /Added R1/);
	assert.match(project().materials.at(-1).text, /<cell role="head">shelfmark<\/cell>/);

	fs.writeFileSync(path.join(dir, 'oai.xml'), '<OAI-PMH><ListRecords><record><header><identifier>oai:x:1</identifier></header><metadata><dc xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>T1</dc:title></dc></metadata></record></ListRecords></OAI-PMH>');
	assert.match(run('oai', dir, '--file', path.join(dir, 'oai.xml')), /1 record/);
	assert.match(project().materials.at(-1).text, /<bibl xml:id="oai1"><title>T1<\/title>/);

	fs.writeFileSync(path.join(dir, 'mentions.json'), JSON.stringify([{ text: 'Schmidt', type: 'persName' }, { text: 'Schmitt', type: 'persName' }]));
	assert.match(run('ner', dir, '--file', path.join(dir, 'mentions.json')), /2 mention\(s\) → 1 candidate/);
	assert.equal(project().entityCandidates[0].count, 2);

	fs.writeFileSync(path.join(dir, 'sugg.json'), JSON.stringify([
		{ person: 'Anna', attribute: 'sex', value: 'female', method: 'gnd' },
		{ person: 'Anna', attribute: 'sex', value: 'female', method: 'local_llm' },
		{ person: 'Anna', attribute: 'birth', value: '1740', method: 'a' },
		{ person: 'Anna', attribute: 'birth', value: '1742', method: 'b' }]));
	const out = run('attributes', dir, '--file', path.join(dir, 'sugg.json'), '--accept', 'Anna:sex=female');
	assert.match(out, /consensus female/);
	assert.match(out, /DISSENT 1740/);
	assert.match(out, /<sex>female<\/sex>/);
	assert.equal(project().entityAttributes.Anna.sex.verdict, 'female');

	fs.writeFileSync(path.join(dir, 'note.txt'), 'hello');
	assert.match(run('material', dir, '--text', path.join(dir, 'note.txt'), '--preprocess', 'binarized (Eynollah)'), /Added R3/);
	assert.match(project().materials.at(-1).provenance, /Preprocessing recorded: binarized/);

	// bench: exact hypothesis beats a corrupted one, and the JSON report is written
	fs.writeFileSync(path.join(dir, 'gold.txt'), 'λούσασθε καθαροὶ γένεσθε');
	fs.writeFileSync(path.join(dir, 'exact.txt'), 'λούσασθε καθαροὶ γένεσθε');
	fs.writeFileSync(path.join(dir, 'noisy.txt'), 'λουσασθε καθαροι γενεσθε και επιπλεον');
	const benchOut = run('bench', dir, '--gold', path.join(dir, 'gold.txt'),
		'--hyp', 'exact=' + path.join(dir, 'exact.txt'), '--hyp', 'noisy=' + path.join(dir, 'noisy.txt'),
		'--preprocess', 'binarized', '--out', path.join(dir, 'bench.json'));
	assert.match(benchOut, /exact\s+CER\s+0\.00%/);
	assert.ok(benchOut.indexOf('exact') < benchOut.indexOf('noisy'), 'best first');
	const benchReport = JSON.parse(fs.readFileSync(path.join(dir, 'bench.json'), 'utf8'));
	assert.equal(benchReport.rows[0].label, 'exact');
	assert.deepEqual(benchReport.preprocessing, ['binarized']);
});

test('mcp answers initialize, tools/list, tools/call with provenance, and failure envelopes', () => {
	// approve orient first, the way cli.test.mjs does
	run('prepare', dir, 'orient');
	const taskDir = path.join(dir, 'tasks', 'orient-1');
	fs.writeFileSync(path.join(taskDir, 'reply.md'), '=== IDENTIFICATION ===\n{"witness_siglum": {"value": "Q"}}\n\n=== STANDARDS ===\nDiplomatic.\n\n=== REQUESTS ===\n[]\n\n=== NOTES ===\nnone\n\n=== STATUS ===\ndone');
	fs.writeFileSync(path.join(taskDir, 'run.json'), '{"harness": "test", "model": "none"}');
	run('ingest', dir, 'orient');
	run('approve', dir, 'orient');

	const lines = [
		{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
		{ jsonrpc: '2.0', method: 'notifications/initialized' },
		{ jsonrpc: '2.0', id: 2, method: 'tools/list' },
		{ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_capabilities', arguments: {} } },
		{ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_phase', arguments: { stage: 'orient' } } },
		{ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'run_checks', arguments: { stage: 'orient' } } },
		{ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } }
	];
	const r = spawnSync('node', [CLI, 'mcp', dir], { input: lines.map(x => JSON.stringify(x)).join('\n') + '\n', encoding: 'utf8', timeout: 60000 });
	assert.equal(r.status, 0, r.stderr);
	const replies = r.stdout.trim().split('\n').map(x => JSON.parse(x));
	assert.equal(replies.length, 6, 'the notification gets no reply');
	const byId = Object.fromEntries(replies.map(x => [x.id, x]));
	assert.equal(byId[1].result.serverInfo.name, 'thread3');
	assert.ok(byId[1].result._meta.provenance.projectDir.endsWith(path.basename(dir)));
	assert.deepEqual(byId[2].result.tools.map(t => t.name), ['get_capabilities', 'list_phases', 'read_phase', 'run_checks', 'export_phase', 'search_entities', 'coverage', 'search_text']);
	const caps = byId[3].result.structuredContent;
	assert.equal(caps.limits.network, false);
	assert.equal(caps.limits.writes, false);
	assert.ok(byId[3].result._meta.provenance.at, 'provenance is stamped');
	const read = byId[4].result.structuredContent;
	assert.equal(read.status, 'approved');
	assert.match(read.work, /Q/);
	assert.ok(Array.isArray(byId[5].result.structuredContent.checks));
	assert.match(byId[6].result.structuredContent.error, /unknown tool/);
});
