/*
 * The edition's first-run and safety features, in a real browser: the
 * sample edition, scopes, backups, and checks that point to their place.
 * Scenario blocks live in test/usability/*.mjs and run in order on one shared
 * page (Phase A modularization); a failing block no longer aborts the rest.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';
import { blocks as blocks_start_scope } from './usability/start-scope.mjs';
import { blocks as blocks_backup_sample } from './usability/backup-sample.mjs';
import { blocks as blocks_publish_ui } from './usability/publish-ui.mjs';
import { blocks as blocks_collate } from './usability/collate.mjs';
import { blocks as blocks_materials_model } from './usability/materials-model.mjs';
import { blocks as blocks_folder_github } from './usability/folder-github.mjs';
import { blocks as blocks_approval_themes } from './usability/approval-themes.mjs';
import { blocks as blocks_collation_exports } from './usability/collation-exports.mjs';
import { blocks as blocks_reading_pages } from './usability/reading-pages.mjs';
import { blocks as blocks_interlinear } from './usability/interlinear.mjs';
import { blocks as blocks_senses } from './usability/senses.mjs';
import { blocks as blocks_unknown } from './usability/unknown-words.mjs';
import { blocks as blocks_signs } from './usability/signs.mjs';
import { blocks as blocks_settle } from './usability/settle.mjs';
import { blocks as blocks_draftCheck } from './usability/draft-check.mjs';
import { blocks as blocks_line_follow } from './usability/line-follow.mjs';
import { blocks as blocks_notes } from './usability/notes.mjs';
import { blocks as blocks_references } from './usability/references.mjs';
import { blocks as blocks_proposals } from './usability/proposals.mjs';
import { blocks as blocks_apparatus_pick } from './usability/apparatus-pick.mjs';
import { blocks as blocks_autopilot_scope } from './usability/autopilot-scope.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8793;
const TYPES = {
	'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
	'.xml': 'application/xml', '.rng': 'application/xml', '.md': 'text/plain', '.css': 'text/css',
	'.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.wasm': 'application/wasm'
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
const wait = ms => new Promise(r => setTimeout(r, ms));

try {
	const page = await browser.newPage();
	await page.evaluateOnNewDocument(() => { try { localStorage.setItem('t3-autoseeded', '1'); localStorage.setItem('t3-advanced', '1'); } catch (e) {} });
	page.on('pageerror', e => errors.push('pageerror: ' + e.message.split('\n')[0]));
	page.on('console', m => {
		// the fixtures' example.org/archive.org images cannot be read to count lines from the ink (no CORS)
		if (m.type() === 'error' && !/favicon\.ico|example\.org|archive\.org/.test((m.location()?.url || '') + ' ' + m.text()))
			errors.push('console: ' + m.text().split('\n')[0]);
	});
	const cdp = await page.createCDPSession();
	const dl = path.join(ROOT, 'scratch', 'dl-usability');
	fs.rmSync(dl, { recursive: true, force: true }); fs.mkdirSync(dl, { recursive: true });
	await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });

	await page.goto(`http://localhost:${PORT}/modules/edition/index.html`, { waitUntil: 'domcontentloaded' });
	await page.waitForFunction(() => window.SKILL && document.querySelector('#create'), { timeout: 15000 });

	await page.$eval('#manualProject', d => { d.open = true; });
	const ctx = { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT };
	const suites = [
		{ name: 'start-scope', blocks: blocks_start_scope },
		{ name: 'backup-sample', blocks: blocks_backup_sample },
		{ name: 'publish-ui', blocks: blocks_publish_ui },
		{ name: 'collate', blocks: blocks_collate },
		{ name: 'materials-model', blocks: blocks_materials_model },
		{ name: 'folder-github', blocks: blocks_folder_github },
		{ name: 'apparatus-pick', blocks: blocks_apparatus_pick },
		{ name: 'interlinear', blocks: blocks_interlinear },
		{ name: 'references', blocks: blocks_references },
		{ name: 'senses', blocks: blocks_senses },
		{ name: 'unknown words', blocks: blocks_unknown },
		{ name: 'sign list', blocks: blocks_signs },
		{ name: 'settle readings', blocks: blocks_settle },
		{ name: 'draft check', blocks: blocks_draftCheck },
		{ name: 'line boxes', blocks: blocks_line_follow },
		{ name: 'notes', blocks: blocks_notes },
		{ name: 'proposals', blocks: blocks_proposals },
		{ name: 'approval-themes', blocks: blocks_approval_themes },
		{ name: 'collation-exports', blocks: blocks_collation_exports },
		{ name: 'reading-pages', blocks: blocks_reading_pages },
		{ name: 'autopilot-scope', blocks: blocks_autopilot_scope },
	];
	for (const suite of suites) {
		for (const block of suite.blocks) {
			try { await block.run(ctx); }
			catch (e) { check(`suite ${suite.name}/${block.name} ran to the end`, false, e.stack); }
		}
	}
	check('no page or console errors', errors.length === 0, errors.join('\n         '));
} catch (e) {
	check('suite ran to the end', false, e.stack);
} finally {
	await browser.close();
	server.close();
	const failed = results.filter(r => !r.ok).length;
	console.log(`\n${results.length - failed}/${results.length} checks passed`);
	process.exit(failed ? 1 : 0);
}
