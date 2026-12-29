/*
 * test/usability/publish-ui.mjs - publish panel: exports, design panel, site preview, report.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'searchable facsimile PDF', run: async (ctx) => {
		const { page, check, wait, dl, fs, path } = ctx;
	// ocrgraft lessons: placed line words export as a searchable PDF
	await page.evaluate(() => { location.hash = 'transcribe'; render(); });
	await page.waitForSelector('#dlSearchPDF', { timeout: 10000 });
	check('Transcribe offers the searchable PDF', await page.evaluate(() => !!document.getElementById('dlSearchPDF')));
	const saved = await page.evaluate(() => {
		const m = P.materials.find(x => x.id === 'R3'), im = m.images[0], keep = { url: im.url, boxes: P.lineBoxes };
		const c = document.createElement('canvas'); c.width = 400; c.height = 300;
		const x = c.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 400, 300);
		im.url = c.toDataURL('image/jpeg');
		const L = T3ED.transcriptionLines(lastCycle('transcribe').curated.WORK, im.name);
		const g = T3ED.graftWords(L.slice(0, 3), L.slice(0, 3).map((l, i) => ({ text: l.text, box: [20, 20 + i * 40, 380, 50 + i * 40] })));
		P.lineBoxes = Object.assign({}, P.lineBoxes, { ['R3/' + im.name]: T3ED.graftRecord(g, { width: 400, height: 300 }) });
		window.__pdfKeep = keep;
		return L.slice(0, 3).map(l => l.text);
	});
	for (const f of fs.readdirSync(dl)) if (f.endsWith('-facsimile.pdf')) fs.rmSync(path.join(dl, f), { force: true });
	await page.click('#dlSearchPDF');
	for (let i = 0; i < 40 && !fs.readdirSync(dl).some(f => f.endsWith('-facsimile.pdf')); i++) await wait(150);
	await page.evaluate(() => { const m = P.materials.find(x => x.id === 'R3'); m.images[0].url = __pdfKeep.url; P.lineBoxes = __pdfKeep.boxes; if (!P.lineBoxes) delete P.lineBoxes; });
	const pf = fs.readdirSync(dl).filter(f => f.endsWith('-facsimile.pdf'))[0];
	const pdf = pf ? fs.readFileSync(path.join(dl, pf)) : Buffer.alloc(0);
	const first = (saved[0] || '').split(' ')[0];
	check('the searchable PDF downloads with the placed words in its text layer', pdf.slice(0, 5).toString() === '%PDF-' && /3 Tr/.test(pdf.toString('latin1')) && saved.length === 3 && !!first, pf + ' ' + pdf.length);
	} },
	{ name: 'commentary interoperability', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// commentary interoperability: export notes as Web Annotation JSON-LD
	await page.evaluate(() => { location.hash = 'commentary'; render(); });
	await page.waitForSelector('#dlCommentaryWA', { timeout: 10000 });
	for (const f of fs.readdirSync(dl)) if (f.endsWith('-commentary.jsonld')) fs.rmSync(path.join(dl, f), { force: true });
	await page.click('#dlCommentaryWA');
	for (let i = 0; i < 40 && !fs.readdirSync(dl).some(f => f.endsWith('-commentary.jsonld')); i++) await wait(150);
	const waFile = fs.readdirSync(dl).filter(f => f.endsWith('-commentary.jsonld'))[0];
	let wa = '';
	try { wa = fs.readFileSync(path.join(dl, waFile), 'utf8'); } catch (e) {}
	check('commentary exports as Web Annotation JSON-LD',
		/"@context": "http:\/\/www\.w3\.org\/ns\/anno\.jsonld"/.test(wa) && /"items": \[/.test(wa) && /TextQuoteSelector/.test(wa), wa.slice(0, 100));
	await page.evaluate(() => { location.hash = 'assemble'; render(); });
	await page.waitForSelector('#dlEditionHTML', { timeout: 10000 });
	const htmlPath = path.join(dl, 'edition.html');
	fs.rmSync(htmlPath, { force: true });
	await page.click('#dlEditionHTML');
	for (let i = 0; i < 40 && !fs.existsSync(htmlPath); i++) await wait(150);
	const pub = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
	check('the edition downloads as a reading page', /<h2>Text and translation<\/h2>/.test(pub) && /class="vn"/.test(pub) && /@media print/.test(pub), pub.slice(0, 80));
	} },
	{ name: 'the reading text', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the reading text: witness lines, line numbers, lettered notes
	await page.evaluate(() => { $('body').append('<div id="pubProbe">' + publishPanel() + '</div>'); });
	await page.waitForSelector('#pubProbe [data-pub="readingHtml"]', { timeout: 10000 });
	for (const f of fs.readdirSync(dl)) if (f.endsWith('-reading.html')) fs.rmSync(path.join(dl, f), { force: true });
	await page.click('#pubProbe [data-pub="readingHtml"]');
	for (let i = 0; i < 40 && !fs.readdirSync(dl).some(f => f.endsWith('-reading.html')); i++) await wait(150);
	const rdFile = fs.readdirSync(dl).filter(f => f.endsWith('-reading.html'))[0];
	let rd = '';
	try { rd = fs.readFileSync(path.join(dl, rdFile), 'utf8'); } catch (e) {}
	check('the reading text downloads with numbered lines and the shelfmark', /class="lno">1</.test(rd) && /class="lno">29</.test(rd) && /Vat\. gr\. 2125/.test(rd), rd.slice(0, 80));
	await page.evaluate(() => $('#pubProbe').remove());
	} },
	{ name: 'the Design panel', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the Design panel: a named style edited with buttons, shown live in the preview, carried into the export
	await page.evaluate(() => { P.pubDesign = {}; $('body').append('<div id="pubProbe">' + publishPanel() + '</div>'); $('#pubProbe .pub-design').prop('open', true); designPreview(); });
	await page.click('#pubProbe [data-dkey="verseNum"]');
	await page.click('#pubProbe [data-dtog="styles.verseNum.italic"]');
	await page.evaluate(() => { const i = document.querySelector('#pubProbe [data-dpath="styles.verseNum.color"]'); i.value = '#00aa00'; $(i).trigger('change'); });
	await wait(600);
	const dfr = await (await page.$('#pubProbe #designPreview')).contentFrame();
	const vnStyle = dfr ? await dfr.evaluate(() => { const v = document.querySelector('.vn'); const c = v && getComputedStyle(v); return c ? c.fontStyle + ' ' + c.color : 'no .vn'; }).catch(e => String(e)) : 'no frame';
	check('the Design panel styles verse numbers, live in the preview', vnStyle === 'italic rgb(0, 170, 0)', vnStyle);
	await page.click('#pubProbe [data-dtab="print"]');
	await page.evaluate(() => { const s = document.querySelector('#pubProbe [data-dpath="page.size"]'); s.value = 'A5'; $(s).trigger('change'); });
	const dsaved = await page.evaluate(() => ({ d: P.pubDesign, h: T3PUB.html(T3ED.publication(P).xml, pubOpts(T3ED.publication(P), 'print')) }));
	check('the design is kept on the project and the export carries it, print page setup included', dsaved.d.base.styles.verseNum.italic === true && dsaved.d.print.page.size === 'A5' && /\.vn \{ color: #00aa00; font-style: italic; \}/.test(dsaved.h) && /@page \{ size: A5; \}/.test(dsaved.h), JSON.stringify(dsaved.d));
	await page.evaluate(() => { P.pubDesign = {}; save(); $('#pubProbe').remove(); });
	} },
	{ name: 'the website preview', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the website preview: a modal with one tab per page, the viewer among them
	await page.evaluate(() => { $('body').append('<div id="pubProbe">' + publishPanel() + '</div>'); });
	await page.click('#pubProbe #previewSite');
	await page.waitForSelector('iframe#sitePreview', { timeout: 15000 });
	await wait(800);
	const prev = await page.evaluate(() => ({ tabs: $('[data-preview-tab]').map((i, b) => $(b).data('preview-tab')).get(), doc: ($('#sitePreview').attr('srcdoc') || '').length, sandbox: $('#sitePreview').attr('sandbox') }));
	check('Preview website shows the site in a sandboxed frame, with a viewer tab', prev.doc > 1000 && prev.tabs.includes('index.html') && prev.tabs.includes('viewer.html') && !/same-origin/.test(prev.sandbox), JSON.stringify(prev));
	await page.click('[data-preview-tab="viewer.html"]');
	await wait(2500);
	const fr = page.frames().find(f => f.parentFrame() && f.url() === 'about:srcdoc');
	const vtext = fr ? await fr.evaluate(() => document.body.innerText.length).catch(e => -1) : -2;
	check('the viewer tab renders the edition text', vtext > 500, String(vtext));
	await page.evaluate(() => { $('dialog.t3-dialog').each((i, d) => d.close && d.close()); $('dialog.t3-dialog').remove(); $('#pubProbe').remove(); });
	} },
	{ name: 'the project report', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the project report
	await page.evaluate(() => { $('body').append('<div id="repProbe">' + projectPanel() + '</div>'); });
	const repPath = path.join(dl, 'report.html');
	fs.rmSync(repPath, { force: true });
	await page.click('#repProbe #dlReport');
	for (let i = 0; i < 40 && !fs.existsSync(repPath); i++) await wait(150);
	const rep = fs.existsSync(repPath) ? fs.readFileSync(repPath, 'utf8') : '';
	check('the project report downloads', /Project report:/.test(rep) && /17 \/ 17/.test(rep), rep.slice(0, 80));
	} },
	{ name: 'phase export and import for collaboration', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// phase export and import for collaboration
	await page.evaluate(() => {
		const det = document.querySelector('#repProbe #expPhase').closest('details');
		if (det) det.open = true;
		$('#repProbe #colStage').val('transcribe'); $('#repProbe #colBy').val('KMP'); $('#repProbe #colNote').val('Looks good on line 3.');
		$('#repProbe #expPhase').click();
	});
	let phFiles = [];
	for (let i = 0; i < 40 && !phFiles.length; i++) {
		await wait(150);
		phFiles = fs.readdirSync(dl).filter(f => /^thread3-phase-.*-transcribe\.json$/.test(f));
	}
	const pkt = phFiles.length ? JSON.parse(fs.readFileSync(path.join(dl, phFiles[0]), 'utf8')) : null;
	const importedOk = pkt ? await page.evaluate(pkt => {
		const copy = T3ED.newProject({ witness: 'Q', section: 'p. 175' });
		const r = T3ED.importPhase(copy, pkt);
		return r.status === 'approved' && copy.phases.transcribe.cycles.at(-1).by === 'KMP'
			&& /Looks good on line 3/.test(copy.phases.transcribe.cycles.at(-1).feedback);
	}, pkt) : false;
	check('a phase exports and imports with reviewer attribution and note', importedOk, phFiles.join(','));
	await page.evaluate(() => $('#repProbe').remove());
	} },
	{ name: 'a check that points to its place', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// a check that points to its place
	await page.evaluate(() => {
		const ph = P.phases.entities; ph.status = 'active';
		ph.cycles.push({ n: 2, response: 'x', blocks: { ...ph.approved }, curated: { ...ph.approved }, checks: [] });
		const c = ph.cycles[ph.cycles.length - 1];
		c.curated.WORK = c.curated.WORK.replace('προσέχοντες', 'Προσέχοντες');	// a capital outside any name tag
		c.checks = T3ED.check(P, 'entities', c.curated);
		location.hash = 'entities'; render();
	});
	await wait(800);
	const go = await page.$('.checks .goto a');
	check('checks carry links to their places', !!go);
	if (go) {
		const find = await page.evaluate(a => a.dataset.find, go);
		await go.click(); await wait(400);
		const sel = await page.evaluate(() => { const t = document.querySelector('.block[data-block="WORK"] textarea.code'); return t && t.value.slice(t.selectionStart, t.selectionEnd); });
		check('a link selects the place in the source', sel === find, sel + ' vs ' + find);
	}
	} },
];
