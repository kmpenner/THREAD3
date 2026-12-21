/*
 * test/usability/collate.mjs - witness library, spelling variants, OCR page, diff/pinned/preview.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'a witness added to the library joins the alignment', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// a witness added to the library joins the alignment
	await page.evaluate(() => { const ph = P.phases.collate; ph.status = 'active'; ph.cycles = []; delete ph.approved; location.hash = 'collate'; render(); });
	await page.waitForSelector('#libPanel', { timeout: 10000 });
	await page.waitForFunction(() => P.baseline && P.baseline.key === baselineKey(), { timeout: 15000 });
	const before = await page.evaluate(() => P.baseline.witnesses.length);
	await page.evaluate(() => {
		document.querySelector('#libPanel').open = true;
		$('#libSig').val('X'); $('#libBook').val('Isa');
		$('#libText').val('1:16 λούσασθε καθαροὶ γένεσθε ἀφέλετε τὰς πονηρίας\n1:17 μάθετε καλὸν ποιεῖν');
	});
	await page.click('#libAdd');
	await page.waitForFunction(n => P.baseline && P.baseline.witnesses.length === n + 1 && P.baseline.key === baselineKey(), { timeout: 15000 }, before).catch(() => {});
	const lib = await page.evaluate(() => ({ ids: P.baseline.witnesses.map(w => w.id), note: $('#baselineNote').text(), list: $('#libList').text() }));
	check('an added witness joins the alignment', lib.ids.includes('X') && /X/.test(lib.note) , JSON.stringify(lib));
	} },
	{ name: 'the spelling-variant dictionary (collation only)', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the spelling-variant dictionary (collation only): a field in the Collate panel stores parsed pairs and recollates
	const vd = await page.evaluate(async () => {
		const has = !!$('#collVariantDict').length;
		$('#collVariantDict').val('ει=ι; ſ=s').trigger('change');
		await new Promise(r => setTimeout(r, 800));
		const got = JSON.stringify(P.collationSettings.variantDict || []);
		$('#collVariantDict').val('').trigger('change');
		await new Promise(r => setTimeout(r, 800));
		return { has, got };
	});
	check('the Collate panel takes a spelling-variant dictionary (collation only) and stores the parsed pairs',
		vd.has && vd.got === JSON.stringify([{ from: 'ει', to: 'ι' }, { from: 'ſ', to: 's' }]), JSON.stringify(vd));
	} },
	{ name: 'a removed witness leaves the baseline', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	await page.evaluate(() => { P.materials = P.materials.filter(m => m.siglum !== 'X'); save(); renderSide(); ensureBaseline(); });
	await page.waitForFunction(() => P.baseline && !P.baseline.witnesses.some(w => w.id === 'X'), { timeout: 15000 }).catch(() => {});
	check('and leaves it when removed', await page.evaluate(() => !P.baseline.witnesses.some(w => w.id === 'X')));
	} },
	{ name: 'diff view, pinned conventions bar, and needs-review flag in curation', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// diff view, pinned conventions bar, and needs-review flag in curation
	const curEnh = await page.evaluate(() => {
		const ph = P.phases.transcribe;
		ph.status = 'active';
		const c = ph.cycles[ph.cycles.length - 1];
		c.redrafted = false;
		c.blocks = c.blocks || { WORK: ph.approved.WORK };
		c.curated = { ...(c.curated || ph.approved), WORK: (c.blocks.WORK || '') + '\n<!-- edited line -->' };
		T3ED.markNeedsReview(P, 'transcribe', 'Check first word');
		view = 'transcribe';
		blockMode.WORK = 'diff';
		render();
		return {
			hasDiffBtn: !!document.querySelector('.block[data-block="WORK"] button[data-m="diff"]'),
			diffAdd: $('.diff-view .dl.add').text(),
			hasConvBar: !!document.querySelector('.conv-bar'),
			hasRevBanner: /Flagged for review: Check first word/.test($('.rev-bar').text()),
			hasRailFlag: !!document.querySelector('#rail .phases li.review .rev-flag')
		};
	});
	check('curation shows Diff view, pinned conventions strip, and Needs Review flag',
		curEnh.hasDiffBtn && /edited line/.test(curEnh.diffAdd) && curEnh.hasConvBar && curEnh.hasRevBanner && curEnh.hasRailFlag,
		JSON.stringify(curEnh));
	} },
	{ name: 'the edition preview in Curate', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the edition preview in Curate
	const pvA = await page.evaluate(() => {
		blockMode.WORK = 'source'; render();
		const btn = document.getElementById('pvOpen');
		if (btn) btn.click();
		const dock = document.getElementById('pvDock');
		return { btn: !!btn, dock: !!dock, frames: dock ? dock.querySelectorAll('iframe.pv-frame').length : 0, togs: dock ? dock.querySelectorAll('[data-pvshow]').length : 0, pg: $('#pvDock .pv-pg').text() };
	});
	check('Preview opens a docked pane with the three view toggles', pvA.btn && pvA.dock && pvA.togs === 3 && pvA.frames >= 1, JSON.stringify(pvA));
	await new Promise(r => setTimeout(r, 600));
	const pvText = async () => page.evaluate(() => {
		const f = document.querySelector('#pvDock iframe.pv-frame[data-kind="dipl"]') || document.querySelector('#pvDock iframe.pv-frame');
		return f && f.contentDocument ? f.contentDocument.body.innerText : (f ? 'sandboxed:' + /λούσασθε|ΠΡΟΒΑ/.test(f.srcdoc) + ':' + /ΠΡΟΒΑΤΕΣΤ/.test(f.srcdoc) : '');
	});
	const srcHas = (re) => page.evaluate((s) => [...document.querySelectorAll('#pvDock iframe.pv-frame')].some(f => new RegExp(s).test(f.srcdoc)), re);
	check('the preview renders the draft text', (await pvText()).length > 0 && await srcHas('<body'), (await pvText()).slice(0, 120));
	const pvB = await page.evaluate(() => {
		const ta = $('#main .block[data-block="WORK"] textarea.code');
		if (ta.length) ta.val(ta.val().replace('ΑΠΟΤΩΝ', 'ΠΡΟΒΑΤΕΣΤΑΠΟΤΩΝ'));
		else { const c = lastCycle('transcribe'); c.curated.WORK = c.curated.WORK.replace('ΑΠΟΤΩΝ', 'ΠΡΟΒΑΤΕΣΤΑΠΟΤΩΝ'); }
		$('#pvDock button[data-pvact="refresh"]').click();
		const toggles = [...document.querySelectorAll('#pvDock [data-pvshow]')].filter(x => !x.disabled);
		const before = document.querySelectorAll('#pvDock .pv-col').length;
		const t = toggles[toggles.length - 1];
		if (t) { t.checked = false; $(t).trigger('change'); }
		const after = document.querySelectorAll('#pvDock .pv-col').length;
		return { ta: ta.length > 0, before, after };
	});
	check('Refresh shows an edit, and a toggle hides its view', await srcHas('ΠΡΟΒΑΤΕΣΤ') && pvB.after === pvB.before - 1, JSON.stringify(pvB));
	const pvC = await page.evaluate(() => { $('#pvDock button[data-pvact="close"]').click(); render(); return { dock: !!document.getElementById('pvDock'), btn: !!document.getElementById('pvOpen') }; });
	check('Close removes the pane and keeps the Preview button', !pvC.dock && pvC.btn, JSON.stringify(pvC));
	} },
];
