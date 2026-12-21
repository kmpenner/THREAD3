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
