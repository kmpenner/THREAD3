/*
	Browser smoke test.

	The node tests cover the storage, API, search and versification layers, but
	none of them execute a line of the module UIs: those are jQuery pages that
	need a real DOM, a real IndexedDB and a real fetch. This drives them in
	headless Chrome against a static server, exactly as a user would.

	It is deliberately not part of `npm test` - it needs a downloaded browser.

	    npm run test:browser
*/

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8791;

const TYPES = {
	'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
	'.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif',
	'.css': 'text/css', '.map': 'application/json', '.rng': 'application/xml', '.wasm': 'application/wasm'
};

function serve() {
	return new Promise((resolve) => {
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
function check(name, ok, detail) {
	results.push({ name, ok, detail });
	console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail && !ok ? '\n         ' + detail : ''}`);
}

/*
	Collect page errors and console errors; both count as failures.

	Two kinds of failed request are expected and must not be treated as bugs:
	the demo dataset's image URLs point at a dev server that no longer exists
	(that is the condition the workspace is supposed to explain), and browsers
	request /favicon.ico unprompted. The fixtures' example.org images cannot be
	read for counting lines from the ink (no CORS), which the workspace reports.
*/
const EXPECTED_FAILURE = /localhost:8080|example\.org|favicon\.ico/;

function watch(page, bag) {
	page.on('pageerror', (e) => bag.push('pageerror: ' + e.message.split('\n')[0]));
	page.on('console', (m) => {
		if (m.type() !== 'error') return;
		if (EXPECTED_FAILURE.test(m.location()?.url || '') || EXPECTED_FAILURE.test(m.text())) return;
		bag.push('console: ' + m.text().split('\n')[0] + ' @ ' + (m.location()?.url || '?'));
	});
	page.on('requestfailed', (r) => {
		if (EXPECTED_FAILURE.test(r.url())) return;
		bag.push('requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || ''));
	});
}

const base = `http://localhost:${PORT}`;

const server = await serve();
const browser = await puppeteer.launch({
	headless: 'new',
	args: ['--no-sandbox', '--disable-dev-shm-usage']
});

try {
	// One browser context throughout, so IndexedDB written by the landing page is
	// visible to the modules - same as a real session.
	const page = await browser.newPage();
	const errors = [];
	watch(page, errors);
	// Images from outside servers (IIIF libraries) are answered with a blank
	// pixel, so a slow or down library cannot hang the run; the demo data's
	// dead dev server still fails, as it does for a real user.
	const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
	await page.setRequestInterception(true);
	page.on('request', (r) => {
		const u = r.url();
		if (/^https?:\/\/localhost:8080\//.test(u)) return r.abort();
		if (r.resourceType() === 'image' && /^https?:/.test(u) && !u.startsWith(base))
			return r.respond({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL });
		r.continue();
	});

	// --- the site root opens the Edition; demo data -----------------------
	await page.goto(`${base}/index.html`, { waitUntil: 'networkidle0' });
	check('site root opens the Edition', /modules\/edition\/index\.html/.test(page.url()), page.url());

	await page.goto(`${base}/modules/library/index.html`, { waitUntil: 'networkidle0' });
	const loaded = await page.evaluate(() => T3.loadDemo().then(n => 'Loaded demo data into ' + n + ' stores.', e => 'failed: ' + e.message));
	check('demo data loads', loaded.includes('Loaded demo data'), loaded);

	const counts = await page.evaluate(() => {
		const names = Object.keys(VMRDB.schema);
		return Promise.all(names.map(n => VMRDB.count(n))).then(c => Object.fromEntries(names.map((n, i) => [n, c[i]]).filter(x => x[1])));
	});
	check('13 stores populated (no regularization rules yet)', Object.keys(counts).length === 13, JSON.stringify(counts));
	check('TRANSCRIPTIONVERSE has the 31 sample verses', counts.TRANSCRIPTIONVERSE === 31,
		'got ' + counts.TRANSCRIPTIONVERSE);

	// --- institution -------------------------------------------------------
	await page.goto(`${base}/modules/institution/index.html`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelectorAll('#instituteCountry option').length > 1,
		{ timeout: 10000 }).catch(() => {});
	const countries = await page.$$eval('#instituteCountry option', o => o.map(x => x.textContent));
	check('institution: country picker populated', countries.includes('VA'), JSON.stringify(countries));

	await page.waitForFunction(() => document.querySelectorAll('#instituteName option').length > 1,
		{ timeout: 10000 }).catch(() => {});
	const instOpts = await page.$$eval('#instituteName option', o => o.map(x => x.textContent));
	check('institution: name picker populated',
		instOpts.some(t => t.includes('Vaticana')), JSON.stringify(instOpts));

	// selecting an institution must fill the detail form
	const instValue = await page.$$eval('#instituteName option',
		o => (o.find(x => x.value && x.value !== '') || {}).value);
	if (instValue) {
		await page.select('#instituteName', instValue);
		await page.waitForFunction(() => document.querySelector('#name')?.value,
			{ timeout: 10000 }).catch(() => {});
		const name = await page.$eval('#name', e => e.value).catch(() => '');
		check('institution: selecting one fills the form', name.includes('Vaticana'), 'name=' + name);
		const place = await page.$eval('#place', e => e.value).catch(() => '');
		check('institution: attributes and child elements both render',
			place === 'Vatican City', 'place=' + place);
	}
	else check('institution: an institution is selectable', false, 'no option had a value');

	// --- documentdetails ---------------------------------------------------
	await page.goto(`${base}/modules/documentdetails/index.html?docID=20002`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelector('#gaNum')?.value,
		{ timeout: 10000 }).catch(() => {});
	const ga = await page.$eval('#gaNum', e => e.value).catch(() => '');
	check('documentdetails: loads B', ga === 'B', 'gaNum=' + ga);

	const fields = await page.evaluate(() => ({
		early:  document.querySelector('#originYearEarly')?.value,
		late:   document.querySelector('#originYearLate')?.value,
		lines:  document.querySelector('#lineCount')?.value,
		height: document.querySelector('#height')?.value,
		lang:   document.querySelector('#lang')?.value
	}));
	check('documentdetails: grouped dimension fields populate',
		fields.early === '300' && fields.late === '350' && fields.height === '270',
		JSON.stringify(fields));

	const bodyText = await page.$eval('body', e => e.innerText);
	check('documentdetails: sections are not blank (UserPref defaults applied)',
		bodyText.includes('Origin Year') && bodyText.includes('Content Overview'),
		bodyText.slice(0, 200));

	// --- library tools ---------------------------------------------------
	await page.goto(`${base}/modules/library/index.html`, { waitUntil: 'networkidle0' });
	const tools = await page.$$eval('#modules a', a => a.map(x => x.getAttribute('href')));
	check('library tools: links to records, transcription and page viewer',
		tools.join() === '../documentdetails/index.html,../transcriptedit/index.html,../workspace/index.html', JSON.stringify(tools));
	const nav = await page.$$eval('.t3-nav a', a => a.map(x => [x.textContent, x.hasAttribute('aria-current')]));
	check('library tools: nav has only the Edition',
		nav.length === 1 && nav[0][0] === 'Edition', JSON.stringify(nav));

	// --- catalog -----------------------------------------------------------
	await page.goto(`${base}/modules/catalog/index.html`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelectorAll('#language option').length > 1,
		{ timeout: 10000 }).catch(() => {});
	const langs = await page.$$eval('#language option', o => o.map(x => x.value).filter(Boolean));
	check('catalog: facets populate from the data', langs.includes('grc'), JSON.stringify(langs));

	await page.type('#gaNum', 'B');
	await page.click('button[type=submit]');
	await page.waitForFunction(() => document.querySelectorAll('#results tbody tr').length > 0,
		{ timeout: 10000 }).catch(() => {});
	const rows = await page.$$eval('#results tbody tr', r => r.length);
	check('catalog: a search returns rows', rows > 0, 'rows=' + rows);

	const summary = await page.$eval('#summary', e => e.textContent);
	check('catalog: summary reports the result count', /Results: \d+/.test(summary), summary);

	// a biblical-content query exercises the versification module in the browser
	await page.evaluate(() => {
		document.querySelector('#gaNum').value = '';
		document.querySelector('#biblicalContent').value = 'Isa 1:25';
	});
	await page.click('button[type=submit]');
	await page.waitForFunction(
		() => document.querySelector('#summary')?.textContent.includes('Results:'),
		{ timeout: 10000 }).catch(() => {});
	const bcRows = await page.$$eval('#results tbody tr td:nth-child(2)', c => c.map(x => x.textContent));
	check('catalog: biblical content search works in the browser',
		bcRows.join() === 'B', JSON.stringify(bcRows));

	// --- workspace ---------------------------------------------------------
	await page.goto(`${base}/modules/workspace/index.html?docID=20001`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelectorAll('#pages li').length > 0,
		{ timeout: 15000 }).catch(() => {});
	const pageItems = await page.$$eval('#pages li', l => l.length);
	check('workspace: page list renders', pageItems > 0, 'items=' + pageItems);

	const meta = await page.$eval('#docMeta', e => e.textContent);
	check('workspace: manuscript metadata shown', meta.includes('Q'), 'meta=' + meta);

	const osd = await page.evaluate(() => !!document.querySelector('#openseadragon canvas'));
	check('workspace: OpenSeadragon initialised', osd);

	const imaged = await page.$$eval('#pages li:not(.noimage)', l => l.length);
	check('workspace: the sample page has its IIIF image', imaged === 1, 'imaged=' + imaged);

	// --- transcription panel ----------------------------------------------
	// Q (20001) page 175 carries Isa 1:16b-24a, transcribed
	await page.goto(`${base}/modules/workspace/index.html?docID=20001`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelectorAll('#pages li').length > 0,
		{ timeout: 15000 }).catch(() => {});
	await page.click('#pages li');
	await page.waitForFunction(() => document.querySelectorAll('#verses .verse').length > 0,
		{ timeout: 15000 }).catch(() => {});

	const verseCount = await page.$$eval('#verses .verse', v => v.length);
	check('workspace: transcription renders for the page', verseCount > 0, 'verses=' + verseCount);

	const firstRef = await page.$eval('#verses .verse .ref', e => e.textContent).catch(() => '');
	check('workspace: verses are labelled with their reference', firstRef === 'Isa 1:16', 'ref=' + firstRef);

	const verseText = await page.$eval('#verses .verse .text', e => e.textContent).catch(() => '');
	check('workspace: the Greek text is rendered', verseText.includes('ἀφέλετε'), 'text=' + verseText.slice(0, 80));

	// the TEI semantics must survive into the DOM, not just the text
	const tei = await page.evaluate(() => ({
		words:    document.querySelectorAll('#verses .tei-w').length,
		marked:   document.querySelectorAll('#verses .tei-abbr, #verses .tei-supplied, #verses .tei-unclear, #verses .tei-gap').length
	}));
	check('workspace: TEI markup renders with its semantics', tei.words > 0, JSON.stringify(tei));

	const legend = await page.$eval('#verses .legend', e => e.textContent).catch(() => '');
	// Q p. 175 uses no editorial conventions, so the legend lists none
	check('workspace: the legend lists only the conventions used',
		tei.marked ? legend.length > 0 : legend === '', JSON.stringify(tei) + ' legend=' + legend);

	// --- collation ---------------------------------------------------------
	await page.goto(`${base}/modules/collate/index.html?reference=Isa%201:23`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(
		() => document.querySelector('#summary')?.textContent.includes('witnesses'),
		{ timeout: 20000 }).catch(() => {});

	const collSummary = await page.$eval('#summary', e => e.textContent);
	check('collate: Isa 1:23 collates in the browser',
		/2 witnesses/.test(collSummary), collSummary);

	const variantText = await page.$eval('#variants', e => e.innerText).catch(() => '');
	check('collate: the real variant is shown',
		variantText.includes('χήρας') && variantText.includes('χηρῶν'), variantText.slice(0, 200));

	// --- shelf instances ----------------------------------------------------
	await page.goto(`${base}/modules/shelfinstance/index.html?docID=20001`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelectorAll('#dataTable tr').length > 0,
		{ timeout: 15000 }).catch(() => {});

	const shelfRows = await page.$$eval('#dataTable tr', r => r.length);
	check('shelfinstance: holdings list renders from ?docID', shelfRows > 0, 'rows=' + shelfRows);

	const shelfText = await page.$eval('#dataTable', e => e.innerText).catch(() => '');
	check('shelfinstance: the holding is shown', shelfText.includes('Vat. gr. 2125'),
		shelfText.slice(0, 160));

	// --- features -----------------------------------------------------------
	await page.goto(`${base}/modules/features/index.html?docID=20001`, { waitUntil: 'networkidle0' });
	await page.waitForFunction(() => document.querySelectorAll('#featureTable tr').length > 0,
		{ timeout: 15000 }).catch(() => {});

	const featText = await page.$eval('#featureTable', e => e.innerText).catch(() => '');
	check('features: a manuscript\'s features render from ?docID',
		featText.includes('Parchment'), featText.slice(0, 160));

	// --- indexing -------------------------------------------------------------
	await page.goto(`${base}/modules/indexing/index.html?docID=20001&pageID=175`,
		{ waitUntil: 'networkidle0' });
	await new Promise(r => setTimeout(r, 1500));
	const idxBody = await page.$eval('body', e => e.innerText).catch(() => '');
	check('indexing: the page loads with a manuscript selected',
		idxBody.includes('Document ID: 20001'), idxBody.slice(0, 160));
	// folio and index coverage are input values, not text
	const idxFields = await page.evaluate(() => ({
		folio: document.querySelector('#pageFolio175')?.value,
		cover: document.querySelector('#pageBC175')?.value
	}));
	check('indexing: the page folio and its recorded verse coverage populate',
		idxFields.folio === '175' && /Isa 1:16/.test(idxFields.cover || ''),
		JSON.stringify(idxFields));

	const idxPages = await page.$$eval('tr.pagerow', r => r.length);
	check('indexing: the sample page of Q is listed', idxPages === 1, 'rows=' + idxPages);

	// --- transcription editor ----------------------------------------------
	// Q (20001) page 175 carries Isa 1:16b-24a, transcribed. The editor's own
	// load path concatenates transcript/get verse records and hands them to
	// the vendored wce-ote/TinyMCE editor - exercising it end to end is the
	// only way to catch a bad TEI wrapper (it once died on a malformed
	// <?xml-model?> processing instruction before any test could see it).
	await page.goto(`${base}/modules/transcriptedit/index.html?docID=20001&pageID=175`,
		{ waitUntil: 'networkidle0' });
	await page.waitForFunction(
		() => window.tinymce && tinymce.activeEditor && tinymce.activeEditor.initialized,
		{ timeout: 20000 }).catch(() => {});
	await new Promise(r => setTimeout(r, 1000));

	const tedit = await page.evaluate(() => ({
		hasEditor: !!(window.tinymce && tinymce.activeEditor),
		text: tinymce.activeEditor ? tinymce.activeEditor.getContent({ format: 'text' }) : '',
		pageOpts: [...document.querySelectorAll('#pageSelect option')].map(o => o.textContent)
	}));
	check('transcriptedit: the editor instantiates', tedit.hasEditor);
	check('transcriptedit: the page transcription loads into the editor',
		tedit.text.includes('ἀφέλετε') && tedit.text.includes('χήρας'),
		tedit.text.slice(0, 120));
	check('transcriptedit: the sample page of Q is selectable',
		tedit.pageOpts.join(',') === '175', JSON.stringify(tedit.pageOpts));

	// --- guided edition ------------------------------------------------------
	// a fresh tab: the transcription editor holds its page open on unload
	const ed = await browser.newPage();
	watch(ed, errors);
	await ed.goto(`${base}/modules/edition/index.html`, { waitUntil: 'domcontentloaded' });
	await ed.waitForSelector('#create', { timeout: 15000 });
	check('edition: start screen lists the seventeen phases',
		(await ed.$$('.flow span')).length === 17);
	await ed.$eval('#npWitness', e => { e.value = 'Test witness, MS 1'; });
	await ed.$eval('#npSection', e => { e.value = 'f. 1r'; });
	check('edition: manual project settings start collapsed', await ed.$eval('#manualProject', d => !d.open));
	await ed.$eval('#manualProject', d => { d.open = true; });
	await ed.click('#create');
	await ed.waitForFunction(() => document.querySelector('.ph-head h1')?.textContent === 'Plan', { timeout: 10000 }).catch(() => {});
	check('edition: creating a project approves Orient from the setup and opens at Plan',
		(await ed.$eval('.ph-head h1', e => e.textContent)) === 'Plan' && (await ed.$$('.phases li.approved')).length === 1);
	// the Orient cycle itself, on a project whose Orient was not filled by the setup
	await ed.evaluate(() => { const p = T3ED.newProject({ witness: 'Test witness, MS 1', section: 'f. 1r' }); return Store.put(p).then(loadProjects).then(() => { location.hash = 'orient'; openProject(p); }); });
	await ed.waitForSelector('#guidance', { timeout: 10000 });
	check('edition: an unfilled Orient opens in the guide step',
		(await ed.$eval('.ph-head h1', e => e.textContent)) === 'Orient');
	await ed.type('#guidance', 'Prefer the holding library\'s own shelfmark.');
	await ed.click('#draftManual');
	await ed.waitForSelector('#pasted');
	check('edition: the prompt carries the editor\'s guidance',
		(await ed.$eval('#manualPrompt', e => e.textContent)).includes('holding library'));
	// the reply arrives as a person's would: copied in the chat, then Paste reply
	await browser.defaultBrowserContext().overridePermissions(new URL(ed.url()).origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
	await ed.evaluate(() => navigator.clipboard.writeText('=== IDENTIFICATION ===\n{"shelfmark":{"value":"MS 1","confidence":"high"}}\n=== STANDARDS ===\n- diplomatic\n=== STATUS ===\ndone'));
	await ed.click('.pasteReply');
	await ed.waitForFunction(() => document.querySelector('#pasted').value.includes('MS 1'), { timeout: 5000 }).catch(() => {});
	check('edition: Paste reply fills the reply box from the clipboard',
		(await ed.$eval('#pasted', e => e.value)).includes('=== STATUS ==='));
	await ed.click('#usePasted');
	await ed.waitForSelector('#approve');
	check('edition: the draft is shown for curation',
		(await ed.$eval('[data-editor="identification"] .id-value', e => e.value)).includes('MS 1'));
	// the approval sheet: open warnings keep Approve disabled until each is ticked
	const acks = await ed.$$eval('#approvalSheet input.ack', a => a.length);
	if (acks) {
		check('edition: Approve waits until every open issue is acknowledged',
			await ed.$eval('#approve', b => b.disabled && /to tick or resolve/.test(document.querySelector('#approveWhy').textContent)));
		for (let i = 0; i < acks; i++) await ed.click('#approvalSheet input.ack:not(:checked)');
	}
	check('edition: acknowledging every open issue enables Approve', await ed.$eval('#approve', b => !b.disabled));
	await ed.click('#approve');
	await ed.waitForFunction(() => document.querySelector('.ph-head h1')?.textContent === 'Plan' && document.querySelectorAll('.phases li.approved').length === 1, { timeout: 5000 }).catch(() => {});
	check('edition: approving moves on to Plan',
		(await ed.$eval('.ph-head h1', e => e.textContent)) === 'Plan'
		&& (await ed.$$('.phases li.approved')).length === 1);

	// by hand, Reread first asks for a blind reading, then carries it into the reread prompt
	await ed.evaluate(() => {
		T3ED.addMaterial(P, { kind: 'image', label: 'f. 1r', images: [{ name: 'f1r.jpg', url: 'https://example.org/f1r.jpg' }] });
		P.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: '<div type="edition"><ab><lb n="1"/>FIRSTREADING</ab></div>' } };
		P.phases.reread.status = 'active'; P.current = 'reread'; save(); location.hash = 'reread';
	});
	await ed.waitForFunction(() => view === 'reread', { timeout: 5000 });
	await ed.evaluate(() => draftManual('reread', '', null));
	await ed.waitForSelector('#pasted');
	const blind = await ed.evaluate(() => ({ step: lastCycle('reread').manualStep, prompt: document.querySelector('#manualPrompt').textContent }));
	check('edition: by hand, Reread starts with a blind reading that cannot see the transcription',
		blind.step === 'blind' && !blind.prompt.includes('FIRSTREADING'), blind.step);
	await ed.$eval('#pasted', e => { e.value = '=== WORK ===\n<div type="edition"><ab><lb n="1"/>BLINDREADING</ab></div>\n=== STATUS ===\ndone'; });
	await ed.click('#usePasted');
	await ed.waitForFunction(() => lastCycle('reread').manualStep === 'adjudicate', { timeout: 5000 }).catch(() => {});
	const adj = await ed.$eval('#manualPrompt', e => e.textContent).catch(() => '');
	check('edition: the reread prompt then carries both readings', adj.includes('BLINDREADING') && adj.includes('FIRSTREADING'));

	// --- errors ------------------------------------------------------------
	check('no page or console errors anywhere', errors.length === 0, errors.join('\n         '));
}
finally {
	await browser.close();
	server.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
