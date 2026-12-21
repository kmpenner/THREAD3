/*
	first-steps.mjs - a guided first run over the bundled sample (the
	telota-agentic-coding-demo lesson: a deliberately inspectable project
	with a validator, so a newcomer or an agent can break and repair it
	safely). Prints each phase's status and the checks on the sample's
	transcription, then exits non-zero if any error-level check fires.

	Usage: node scripts/first-steps.mjs [project.json]
	(default: the Marchalianus sample fixture)
*/
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scripts } from '../test/scripts.mjs';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis;
globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new XDOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } })
			.parseFromString(src, type);
	}
};
for (const f of scripts(['vmr-collate', 'thread3-baseline', 'thread3-tools', 'thread3-edition']))
	vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED } = globalThis;

const file = process.argv[2] || path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json');
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
const p = raw.phases ? T3ED.upgrade(raw) : raw;
console.log(`First steps: ${p.item ? (p.item.title || p.item.witness || 'project') : 'project'} (${path.basename(file)})`);
let errors = 0;
for (const s of T3ED.STAGES) {
	const ph = p.phases[s];
	if (!ph) continue;
	console.log(`  ${s.padEnd(11)} ${ph.status}${ph.cycles ? ` (${ph.cycles.length} cycle${ph.cycles.length === 1 ? '' : 's'})` : ''}`);
}
const work = T3ED.approvedWork(p, 'transcribe');
if (work) {
	const checks = T3ED.check(p, 'transcribe', { WORK: work });
	const bad = checks.filter(c => c.level === 'error');
	errors = bad.length;
	console.log(`Checks on the approved transcription: ${checks.length} (${bad.length} error-level)`);
	bad.forEach(c => console.log(`  error ${c.code}: ${c.msg}`));
} else console.log('No approved transcription to check yet: approve Transcribe, then re-run.');
if (T3ED.publication && p.phases.assemble && p.phases.assemble.status === 'approved') {
	const pub = T3ED.publication(p);
	console.log(`Assembled edition: ${pub.xml.length} characters of TEI.`);
}
console.log(errors ? `first-steps: ${errors} error(s) — see above.` : 'first-steps: sample is consistent. Next: open the site, load this project, and reopen a phase to try a cycle.');
process.exit(errors ? 1 : 0);
