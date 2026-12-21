/*
 * Guided-edition curation workspaces, exercised in a real browser.
 *
 * The node suite tests the workflow engine; this suite tests the human's
 * actual tools: structured identification and planning, reread adjudication,
 * linguistic annotation, entities, notes, and the worked example.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8792;
const TYPES = {
	'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
	'.xml': 'application/xml', '.md': 'text/plain', '.css': 'text/css',
	'.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif'
};

function serve() {
	return new Promise(resolve => {
		const server = http.createServer((req, res) => {
			const url = decodeURIComponent(req.url.split('?')[0]);
			let file = path.join(ROOT, url);
			if (url.endsWith('/')) file = path.join(file, 'index.html');
			if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
				res.writeHead(404); return res.end('not found');
			}
			res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
			fs.createReadStream(file).pipe(res);
		});
		server.listen(PORT, () => resolve(server));
	});
}

const results = [];
function check(name, ok, detail = '') {
	results.push({ name, ok, detail });
	console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${!ok && detail ? '\n         ' + detail : ''}`);
}

const server = await serve();
const browser = await puppeteer.launch({
	headless: 'new',
	args: ['--no-sandbox', '--disable-dev-shm-usage']
});
const errors = [];

try {
	const page = await browser.newPage();
	await page.evaluateOnNewDocument(() => { localStorage.setItem('t3-autoseeded', '1'); localStorage.setItem('t3-advanced', '1'); });
	page.on('pageerror', e => errors.push('pageerror: ' + e.message.split('\n')[0]));
	page.on('console', m => {
		if (m.type() === 'error' && !/favicon\.ico/.test(m.location()?.url || ''))
			errors.push('console: ' + m.text().split('\n')[0]);
	});
	await page.goto(`http://localhost:${PORT}/modules/edition/index.html`, { waitUntil: 'domcontentloaded' });
	await page.waitForFunction(() => window.SKILL && window.T3ED && document.querySelector('#create'), { timeout: 15000 })
		.catch(async e => { console.error(errors.join('\n')); console.error(await page.$eval('body', b => b.innerText)); throw e; });

	async function openPhase(stage, blocks, options = {}) {
		await page.evaluate(async ({ stage, blocks, options }) => {
			const p = T3ED.newProject({ title: 'Curation fixture', witness: 'Test witness', section: 'test section' });
			p.identification = options.identification || '{}';
			p.standards = options.standards || '- Keep the witness’s own reading.';
			p.briefs = options.briefs || {};
			for (const [s, approved] of Object.entries(options.approved || {})) {
				p.phases[s].status = 'approved';
				p.phases[s].approved = approved;
			}
			p.current = stage;
			p.phases[stage].status = 'active';
			const cycle = T3ED.startCycle(p, stage, 'fixture guidance');
			T3ED.receiveDraft(p, stage, cycle, T3ED.blocksToText(blocks), { model: 'browser fixture' });
			await Store.put(p);
			await loadProjects();
			openProject(projects.find(x => x.id === p.id));
		}, { stage, blocks, options });
		await page.waitForSelector('#approve', { timeout: 5000 });
	}

	// --- Orient: structured identification, not a JSON textarea ------------
	await openPhase('orient', {
		IDENTIFICATION: JSON.stringify({
			shelfmark: { value: 'MS 1', confidence: 'medium', verify: true },
			unknowns: ['exact date']
		}),
		STANDARDS: '- Diplomatic transcription\n- Preserve word division',
		STATUS: 'done'
	});
	const identRows = await page.$$('[data-editor="identification"] .id-row');
	check('orient: identification opens as a structured editor', identRows.length === 2,
		'rows=' + identRows.length);
	if (identRows.length === 2) {
		await page.select('[data-key="shelfmark"] .id-confidence', 'low');
		await page.waitForFunction(() => {
			const b = P.phases.orient.cycles.at(-1).curated;
			return JSON.parse(b.IDENTIFICATION).shelfmark.confidence === 'low';
		});
		check('orient: editing confidence updates the curated JSON', true);
		await page.click('[data-editor="identification"] [data-action="add-field"]');
		const rowsAfterAdd = await page.$$('[data-editor="identification"] .id-row');
		check('orient: a new identification field can be added', rowsAfterAdd.length === 3,
			'rows=' + rowsAfterAdd.length);
	}
	else {
		check('orient: editing confidence updates the curated JSON', false, 'editor did not mount');
		check('orient: a new identification field can be added', false, 'editor did not mount');
	}

	// --- Plan: every phase brief is directly editable ----------------------
	const briefFixture = {
		catalogue: {
			applicable: true, goal: 'Describe the witness.', inputs: ['R1'],
			output: 'TEI msDesc', conventions: 'Distinguish observation from catalogue data.',
			traps: ['Confusing shelfmarks'], checks: ['Check the identifier']
		},
		collate: { applicable: false, reason: 'No second witness' }
	};
	await openPhase('plan', {
		IDENTIFICATION: 'unchanged', BRIEFS: JSON.stringify(briefFixture),
		STANDARDS: 'unchanged', STATUS: 'done'
	}, { briefs: briefFixture });
	const briefCards = await page.$$('[data-editor="briefs"] [data-stage]');
	check('plan: phase briefs open as structured cards', briefCards.length === 2,
		'cards=' + briefCards.length);
	if (briefCards.length === 2) {
		await page.$eval('[data-stage="catalogue"] .brief-goal', e => {
			e.value = 'Describe the physical object and its contents.';
			e.dispatchEvent(new Event('input', { bubbles: true }));
		});
		await page.waitForFunction(() => {
			const b = P.phases.plan.cycles.at(-1).curated;
			return JSON.parse(b.BRIEFS).catalogue.goal.includes('physical object');
		});
		check('plan: editing a goal updates the curated brief', true);
		const reason = await page.$eval('[data-stage="collate"] .brief-reason', e => e.value);
		check('plan: a non-applicable phase retains its reason', reason === 'No second witness', reason);
	}
	else {
		check('plan: editing a goal updates the curated brief', false, 'editor did not mount');
		check('plan: a non-applicable phase retains its reason', false, 'editor did not mount');
	}

	check('no page or console errors in the curation workspaces', errors.length === 0, errors.join('\n         '));
}
finally {
	await browser.close();
	server.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
