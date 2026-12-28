/*
 * test/usability/materials-model.mjs - IIIF loader, model list/frontier/provider, TEI import.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'IIIF manifest loader in Materials panel', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// IIIF manifest loader in Materials panel
	const iiifOk = await page.evaluate(async () => {
		sideTab = 'materials'; matForm = {}; renderSide();
		const manifest = JSON.stringify({
			label: 'Vat. gr. 2125', attribution: 'BAV',
			sequences: [{ canvases: [{ label: 'p. 175', images: [{ resource: { '@id': 'https://example.org/p175.jpg' } }] }] }]
		});
		$('#iiifInput').val(manifest);
		$('#iiifFetch').click();
		await new Promise(r => setTimeout(r, 100));
		$('#iiifRange').val('1-2'); $('#iiifRangeSet').click();
		$('#iiifUseSelected').click();
		return $('#mLabel').val() === 'Vat. gr. 2125' && /https:\/\/example\.org\/p175\.jpg/.test($('#mUrls').val());
	});
	check('IIIF manifest loader populates material label, provenance and canvas URLs', iiifOk);
	} },
	{ name: 'Google Books address, PDF and repeated picture in the materials form', run: async (ctx) => {
		const { page, check } = ctx;
	const r = await page.evaluate(async () => {
		const wait = ms => new Promise(f => setTimeout(f, ms)), before = P.materials.slice(), toast = T3.toast, said = [];
		const until = async ok => { for (let i = 0; i < 60 && !ok(); i++) await wait(50); };
		const form = () => { sideTab = 'materials'; matForm = {}; renderSide(); };
		const put = fs => { const t = new DataTransfer(); fs.forEach(f => t.items.add(f)); $('#mFiles')[0].files = t.files; };
		const o = {};
		T3.toast = m => said.push(m);
		try {
			form();
			$('#mUrls').val('https://books.google.com/books/content?id=ALgpAAAAYAAJ&pg=PA20&img=1'); $('#saveMat').click();
			o.google = $('#matMsg').text(); o.googleAdded = P.materials.length - before.length;
			// a web page under a PDF's name, then a PDF of four pages: text, a JBIG2 scan, a JPEG 2000 scan, a blank
			form(); put([new File(['<html>sorry</html>'], 'refused.pdf', { type: 'application/pdf' })]); $('#mFiles').trigger('change');
			await until(() => /could not be opened/.test($('#mPdf').text()));
			o.refused = $('#mPdf').text();
			const bytes = await (await fetch('/test/fixtures/pdf/scan.pdf')).arrayBuffer(), pdf = () => new File([bytes], 'scan.pdf', { type: 'application/pdf' });
			form(); put([pdf()]); $('#mFiles').trigger('change');
			await until(() => $('#mPdfView canvas').length);
			o.asks = $('#mPdf').text(); o.label = $('#mLabel').val();
			$('#mPdfOn').click(); await until(() => /Page 2/.test($('#mPdfView canvas').attr('aria-label')));
			o.shown = $('#mPdfView canvas').attr('aria-label');
			$('#saveMat').click(); await until(() => /give the pages/.test($('#matMsg').text())); o.noPages = $('#matMsg').text();
			$('#mPdfPages').val('3-9'); $('#saveMat').click(); await until(() => /no page/.test($('#matMsg').text())); o.tooMany = $('#matMsg').text();
			o.pdfAdded = P.materials.length - before.length;
			$('#mPdfPages').val('1-4'); $('#mPdfPrinted').val('17'); $('#mProv').val('https://books.google.ca/books?id=ALgpAAAAYAAJ&hl=en'); $('#saveMat').click();
			await until(() => P.materials.length > before.length);
			const m = P.materials[P.materials.length - 1];
			o.names = m.images.map(i => i.name).join(); o.prov = m.provenance; o.mLabel = m.label; o.blank = said.filter(x => /Nothing could be seen/.test(x)).join();
			// how dark the left and the right half of each page is
			o.ink = [];
			for (const im of m.images) {
				const img = new Image(); img.src = im.url; await img.decode();
				const c = document.createElement('canvas'); c.width = 20; c.height = 30; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 20, 30);
				const dark = at => { const d = x.getImageData(at, 0, 10, 30).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] < 128; return n; };
				o.ink.push([dark(0), dark(10), img.width, img.height]);
			}
			P.materials = before.slice();
			const cv = document.createElement('canvas'); cv.width = cv.height = 20; cv.getContext('2d').fillRect(2, 2, 9, 9);
			const blob = await new Promise(f => cv.toBlob(f, 'image/png'));
			form(); put(['same1.png', 'same2.png'].map(n => new File([blob], n, { type: 'image/png' }))); $('#saveMat').click();
			await until(() => said.some(m => /same picture/.test(m)));
			o.same = said.filter(m => /same picture/.test(m)).join(); o.sameAdded = P.materials.length - before.length;
		} finally { T3.toast = toast; P.materials = before; matForm = null; save(); renderSide(); }
		return o;
	});
	check('a Google Books page address is refused, with the PDF route', /Download the book’s PDF/.test(r.google) && r.googleAdded === 0, JSON.stringify(r));
	check('a web page under a PDF\'s name is refused, saying why', /refused\.pdf could not be opened as a PDF/.test(r.refused), JSON.stringify(r));
	check('a PDF is opened, looked through, and asks for its pages', /it has 4/.test(r.asks) && r.label === '' && r.shown === 'Page 2 of the PDF' && /give the pages/.test(r.noPages) && /has 4 pages, so there is no page 5/.test(r.tooMany) && r.pdfAdded === 0, JSON.stringify(r));
	check('pages of a PDF come in by printed page, with their source', r.names === 'p17.jpg,p18.jpg,p19.jpg,p20.jpg' && r.mLabel === 'pp. 17–20'
		&& /Google Books ALgpAAAAYAAJ, .*PDF pages 1–4 \(printed pages 17–20\) of scan\.pdf, sha256 [0-9a-f]{64}, made into images with PDF\.js/.test(r.prov), JSON.stringify(r));
	const ink = r.ink || [];
	check('text, JBIG2 and JPEG 2000 pages are drawn; a blank one is pointed out', ink.length === 4 && ink[0][0] > 5 && ink[1][0] > 60 && ink[1][1] === 0 && ink[2][0] === 0 && ink[2][1] > 60
		&& ink[3][0] + ink[3][1] === 0 && /p20\.jpg/.test(r.blank) && !/p1[789]/.test(r.blank), JSON.stringify(r));
	check('one picture under two names is added and pointed out', /same1\.png = same2\.png/.test(r.same) && r.sameAdded === 1, JSON.stringify(r));
	} },
	{ name: 'dynamic model list population in Model tab', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// dynamic model list population in Model tab
	const modelListOk = await page.evaluate(async () => {
		sideTab = 'model'; renderSide();
		const origFetch = window.fetch;
		window.fetch = async (url, init) => {
			if (/\/models$/.test(url)) {
				return {
					ok: true, status: 200,
					text: async () => JSON.stringify({
						data: [
							{ id: 'custom/auto-vision-1', architecture: { modality: 'text+image->text' } },
							{ id: 'custom/auto-text-2' }
						]
					}),
					json: async () => ({
						data: [
							{ id: 'custom/auto-vision-1', architecture: { modality: 'text+image->text' } },
							{ id: 'custom/auto-text-2' }
						]
					})
				};
			}
			return origFetch(url, init);
		};
		$('#sEndpoint').val('https://api.example.com/v1');
		$('#sKey').val('sk-test-key');
		$('#refreshModels').click();
		await new Promise(r => setTimeout(r, 100));
		window.fetch = origFetch;
		const options = $('#modelList option').map(function() { return this.value; }).get();
		const statusText = $('#modelListStatus').text();
		return options.includes('custom/auto-vision-1') && /2 models available/.test(statusText);
	});
	check('model tab refreshes model list dynamically from endpoint and shows status', modelListOk);
	} },
	{ name: 'the benchmark frontier follows the provider', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the benchmark frontier follows the provider: AI Studio ids for Google, nothing for an unbenchmarked provider
	const frontierOk = await page.evaluate(() => {
		$('#sProvider').val('openrouter').trigger('change');
		const or = $('#frontierLine .frontierPick').map(function() { return $(this).data('model'); }).get();
		$('#sProvider').val('google').trigger('change');
		const g = $('#frontierLine .frontierPick').map(function() { return $(this).data('model'); }).get();
		const named = /on Google AI Studio/.test($('#frontierLine').text()) && /v2\.1, \d{4}-\d\d-\d\d/.test($('#frontierLine').text());
		$('#sProvider').val('local').trigger('change');
		const none = $('#frontierLine').text() === '' && !$('#modelStepUp').length;
		return { ok: or.length > 2 && or.every(m => m.includes('/')) && g.length && g.every(m => /^gem/.test(m)) && named && none, or, g, named, none };
	});
	check('the benchmark frontier changes with the provider', frontierOk.ok, JSON.stringify(frontierOk));
	} },
	{ name: 'picking a free provider fills its endpoint, model and privacy note', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// picking a free provider fills its endpoint, model and privacy note
	const providerOk = await page.evaluate(() => {
		$('#sProvider').val('groq').trigger('change');
		return $('#sEndpoint').val() === 'https://api.groq.com/openai/v1' && /no retention/i.test($('#providerNote').text()) && $('#sProvider option').length >= 5
			&& $('#getKey').attr('href') === 'https://console.groq.com/keys' && !$('#getKey').prop('hidden') && /console\.groq\.com/.test($('#keySteps').text());
	});
	check('provider picker fills endpoint and shows the privacy note', providerOk);
	} },
	{ name: 'a TEI file from another platform, imported from the Project tab', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// a TEI file from another platform, imported from the Project tab
	const teiPath = path.join(dl, 'elsewhere.xml');
	fs.writeFileSync(teiPath, '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader/><text><body><pb n="1r"/><lb n="1"/>λούσασθε καθαροὶ</body></text></TEI>');
	await page.evaluate(() => { sideTab = 'project'; renderSide(); });
	await (await page.$('#impTEIFile')).uploadFile(teiPath);
	await page.waitForSelector('#teiGo', { timeout: 5000 }).catch(() => {});
	const unticked = await page.evaluate(() => !$('input[name=teiPart][value=transcribe]').prop('checked'));
	check('importing does not replace a phase\'s work unless asked', unticked);
	await page.evaluate(() => $('input[name=teiPart][value=transcribe]').prop('checked', true));
	await page.click('#teiGo').catch(() => {});
	await page.waitForFunction(() => P.phases.transcribe.imported, { timeout: 5000 }).catch(() => {});
	const imp = await page.evaluate(() => ({ st: P.phases.transcribe.status, file: (P.phases.transcribe.imported || {}).file, layout: P.phases.layout.skipReason || P.phases.layout.status, exp: !!T3ED.exportTEI(P, 'transcribe') }));
	check('a TEI file imports as an approved phase, and exports back', imp.st === 'approved' && imp.file === 'elsewhere.xml' && imp.exp, JSON.stringify(imp));
	} },
];
