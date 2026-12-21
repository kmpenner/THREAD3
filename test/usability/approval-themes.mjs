/*
 * test/usability/approval-themes.mjs - approval sheet controls, User walkthrough, themes, quires.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'the approval sheets new controls', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the approval sheet's new controls: Supply/Decline on an open request, the line-count answers, the clickable reason
	const sheet = await page.evaluate(() => {
		const keep = JSON.stringify({ ph: P.phases, req: P.requests }), v = view;
		P.phases.layout = { status: 'approved', cycles: [], approved: { WORK: '<div><measure n="1" unit="lines" quantity="3"/></div>', STATUS: 'done' } };
		P.phases.transcribe = { status: 'current', cycles: [] };
		const c = T3ED.startCycle(P, 'transcribe', '');
		T3ED.receiveDraft(P, 'transcribe', c, '=== WORK ===\n<ab><pb n="1"/><lb n="1"/>a\n<lb n="2"/>b</ab>\n=== STATUS ===\ndone\n=== REQUESTS ===\n[{"need":"a sharper scan of leaf 1"}]\n');
		view = 'transcribe'; render();
		const r = { fulfil: $('#approvalSheet [data-fulfil]').length > 0, why: $('#approveWhy').is('a'), lc: $('#lcExplain').length > 0, codes: (c.checks || []).map(x => x.level + ':' + x.code).join(' ') };
		$('#approveWhy').trigger('click');
		// answer the line count in NOTES directly, as #lcExplain does: the warning settles
		c.curated.NOTES = 'Line count: the third line is a catchword outside the text block.';
		r.settled = !T3ED.check(P, 'transcribe', c.curated).some(x => x.code === 'line_count' && x.level !== 'ok');
		const o = JSON.parse(keep); P.phases = o.ph; P.requests = o.req; view = v; render();
		return r;
	});
	check('approval sheet offers Supply on an open request, a clickable reason, and line-count answers', sheet.fulfil && sheet.why && sheet.lc && sheet.settled, JSON.stringify(sheet));
	const inScope = await page.evaluate(() => T3ED.progress(P).inScope.length);
	check('phase header counts the phases in scope', new RegExp('of ' + inScope + '$').test(ctx.kicker) || /Off in this scope$/.test(ctx.kicker), ctx.kicker + ' / ' + inScope);
	} },
	{ name: 'User walkthrough', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// User walkthrough: request buttons name their request, unfilled identification is counted, the end list renders
	const ux = await page.evaluate(() => {
		const r = {};
		const keep = JSON.stringify({ req: P.requests, id: P.identification });
		P.requests = [{ id: 'Q9', stage: 'orient', status: 'open', need: 'the catalogue record' }];
		const d = document.createElement('div'); d.innerHTML = reqHTML(P.requests[0]);
		r.named = !!d.querySelector('[aria-label="Supply Q9"]') && !!d.querySelector('[aria-label="Decline Q9"]') && /Closes when/.test(d.textContent);
		r.markAll = /Record all 2 as checked by me/.test(identAllHTML('{"a":{"value":"x","verify":true},"b":{"value":"","verify":true},"c":{"value":"y","verify":false}}'));
		P.identification = '{"date":{"value":"1850","verify":true}}';
		r.end = /Still to verify \(\d+\)/.test(verifyPanel()) && /Unverified claim: date/.test(verifyPanel());
		// materials form: text files accepted, an open request offered, a link alone answers it
		const keepForm = matForm; matForm = {};
		const m = document.createElement('div'); m.innerHTML = materialsPanel();
		r.form = /\.md/.test(m.querySelector('#mFiles').getAttribute('accept')) && !!m.querySelector('#mReq option[value="Q9"]');
		matForm = keepForm;
		// line-count route: a Layout line_measure warning offers Reopen Schema once Schema is approved
		const keepOdd = P.phases.odd.status; P.phases.odd.status = 'approved';
		const lc = document.createElement('div');
		lc.innerHTML = sheetHTML('layout', { checks: [{ level: 'warn', code: 'line_measure', msg: 'No line counts.' }], acks: {} });
		r.lineRoute = !!lc.querySelector('#reopenSchema') && /Needs your decision \(\d+ open, \d+ deferred\)/.test(lc.textContent);
		P.phases.odd.status = keepOdd;
		r.notesCount = T3ED.check(P, 'layout', { WORK: '<layout columns="1"/>', NOTES: 'Line count: p. 1 = 13', STATUS: 'done' }).some(c => c.code === 'line_measure' && c.level === 'ok');
		// critical walk: bare text offers Wrap in <p>, and the click wraps it in the draft
		const keepPh = JSON.stringify(P.phases.catalogue), v0 = view;
		P.phases.catalogue = { status: 'current', cycles: [] };
		const cc = T3ED.startCycle(P, 'catalogue', '');
		T3ED.receiveDraft(P, 'catalogue', cc, '=== WORK ===\n<msDesc><msIdentifier><idno>1</idno></msIdentifier><physDesc><objectDesc>paper</objectDesc></physDesc></msDesc>\n=== STATUS ===\ndone\n');
		view = 'catalogue'; render();
		r.wrapBtn = $('#wrapBare').length > 0;
		$('#wrapBare').trigger('click');
		r.wrapped = /<objectDesc><p>paper<\/p><\/objectDesc>/.test(lastCycle('catalogue').curated.WORK);
		P.phases.catalogue = JSON.parse(keepPh); view = v0; render();
		// Leiden sigla typed as text offer Convert to TEI, and the click converts the draft
		const keepTr = JSON.stringify(P.phases.transcribe);
		P.phases.transcribe = { status: 'current', cycles: [] };
		const tc = T3ED.startCycle(P, 'transcribe', '');
		T3ED.receiveDraft(P, 'transcribe', tc, '=== WORK ===\n<ab><pb n="1"/><lb n="1"/>ἐν [ἀρχῇ] ἦν ὁ κ(ύριο)ς</ab>\n=== STATUS ===\ndone\n');
		view = 'transcribe'; render();
		r.leidenBtn = $('#leidenToTei').length > 0;
		$('#leidenToTei').first().trigger('click');
		const tl = lastCycle('transcribe');
		r.leiden = /<supplied reason="lost">ἀρχῇ<\/supplied>/.test(tl.curated.WORK) && /<expan>κ<ex>ύριο<\/ex>ς<\/expan>/.test(tl.curated.WORK) && !tl.checks.some(x => x.code === 'leiden_shorthand');
		// the sign palette: in Source a click puts the sign in at the cursor ...
		blockMode.WORK = 'edit'; render();
		const ta = document.querySelector('.block[data-block="WORK"] textarea.code');
		r.srcPal = !!document.querySelector('.block[data-block="WORK"] .signs-pal button[data-sign="※"]');
		const at = ta.value.indexOf('ἦν');
		ta.setSelectionRange(at, at);
		$('.block[data-block="WORK"] .signs-pal button[data-sign="※"]').trigger('click');
		r.srcSign = lastCycle('transcribe').curated.WORK.indexOf('※ἦν') > 0;
		// ... and in the visual editor the Signs button opens the same palette
		blockMode.WORK = 'tei'; render();
		const sb = document.querySelector('#t3xHost [data-tool="_signs"]'), pal = document.querySelector('#t3xHost .t3x-signs');
		r.teiPalHidden = !!pal && pal.hidden;
		sb.click();
		r.teiPalOpen = !pal.hidden && sb.getAttribute('aria-expanded') === 'true' && !!pal.querySelector('[data-group="greek"]');
		const tw = document.createTreeWalker(document.querySelector('#t3xHost .t3x-root'), NodeFilter.SHOW_TEXT);
		let tn; while ((tn = tw.nextNode()) && !/ἦν/.test(tn.data));
		const rg = document.createRange(); rg.setStart(tn, tn.data.indexOf('ἦν')); rg.collapse(true);
		getSelection().removeAllRanges(); getSelection().addRange(rg);
		pal.querySelector('button[data-sign="⸓"]').click();
		r.teiSign = /※⸓ἦν/.test(lastCycle('transcribe').curated.WORK);
		blockMode = {};
		P.phases.transcribe = JSON.parse(keepTr); view = v0; render();
		const o = JSON.parse(keep); P.requests = o.req; P.identification = o.id;
		return r;
	});
	check('loose text in an element-only element offers Wrap in <p>, which fixes the draft', ux.wrapBtn && ux.wrapped, JSON.stringify(ux));
	check('Leiden sigla in a Transcribe draft offer Convert to TEI, which converts them and clears the warning', ux.leidenBtn && ux.leiden, JSON.stringify(ux));
	check('the sign palette puts a sign in at the cursor, in Source and in the visual editor', ux.srcPal && ux.srcSign && ux.teiPalHidden && ux.teiPalOpen && ux.teiSign, JSON.stringify(ux));
	check('request buttons name their request, mark-all counts claims, and the end list renders', ux.named && ux.markAll && ux.end, JSON.stringify(ux));
	check('materials form takes text files and offers an open request', ux.form, JSON.stringify(ux));
	check('line-count route: NOTES counts pass, and a Layout warning offers Reopen Schema', ux.lineRoute && ux.notesCount, JSON.stringify(ux));
	await page.click('#toggleFocus');
	const focusOn = await page.evaluate(() => {
		const ed = document.querySelector('.ed');
		return !!ed && ed.classList.contains('no-rail') && ed.classList.contains('no-side');
	});
	check('#toggleFocus hides rail and side panel', focusOn);
	await page.click('#toggleFocus');
	const focusOff = await page.evaluate(() => {
		const ed = document.querySelector('.ed');
		return !!ed && !ed.classList.contains('no-rail') && !ed.classList.contains('no-side');
	});
	check('#toggleFocus restores rail and side panel', focusOff);
	await page.click('#showShortcuts');
	await page.waitForSelector('dialog.t3-dialog[open] .t3-shortcuts', { timeout: 3000 }).catch(() => {});
	const dlgOpen = await page.evaluate(() => !!document.querySelector('dialog.t3-dialog[open] .t3-shortcuts'));
	check('#showShortcuts opens the keyboard shortcuts dialog', dlgOpen);
	await page.click('dialog.t3-dialog .t3-dialog-acts button').catch(() => {});
	await page.waitForFunction(() => !document.querySelector('dialog.t3-dialog'), { timeout: 3000 }).catch(() => {});
	const dlgClosed = await page.evaluate(() => !document.querySelector('dialog.t3-dialog'));
	check('keyboard shortcuts dialog closes cleanly', dlgClosed);
	} },
	{ name: 'themes', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// themes: the user's choice sets the palette; a project's look sets accent and font, but not under high contrast
	const th = await page.evaluate(() => {
		const root = document.documentElement, pick = document.querySelector('#t3-theme'), r = {};
		r.options = [...pick.options].map(o => o.value).join(',');
		pick.value = 'sepia'; pick.dispatchEvent(new Event('change'));
		r.sepia = root.getAttribute('data-theme') === 'sepia';
		T3THEME.project({ accent: '#225588', font: 'Georgia, serif' });
		r.accent = root.style.getPropertyValue('--t3-accent') === '#225588' && /Georgia/.test(root.style.getPropertyValue('--t3-serif'));
		T3THEME.set('dark');
		r.darkLift = /color-mix/.test(root.style.getPropertyValue('--t3-accent'));
		T3THEME.set('contrast');
		r.contrast = root.getAttribute('data-theme') === 'contrast' && !root.style.getPropertyValue('--t3-accent');
		T3THEME.project(null); T3THEME.set(null);
		r.back = T3THEME.choice() === T3THEME.site() && pick.value === T3THEME.site();
		return r;
	});
	check('theme picker: sepia, project accent and font, lifted in dark, ignored under high contrast, reset', th.options === 'auto,light,dark,sepia,contrast' && th.sepia && th.accent && th.darkLift && th.contrast && th.back, JSON.stringify(th));
	} },
	{ name: 'E2 quire view and D1 authority search in the page (network stubbed)', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// E2 quire view and D1 authority search in the page (network stubbed)
	const qa = await page.evaluate(async () => {
		const r = {};
		$('<button id="quireView">').appendTo('body').trigger('click');
		await new Promise(res => setTimeout(res, 200));
		const d = [...document.querySelectorAll('dialog.t3-dialog')].pop();
		r.quire = !!d && /Quire view/.test(d.textContent);
		if (d) d.remove(); $('#quireView').remove();
		const urls = [], real = window.fetch;
		window.fetch = u => { urls.push(u); return Promise.resolve({ ok: true, json: () => Promise.resolve(/viaf/.test(u) ? { result: [{ displayForm: 'Joseph', viafid: '1' }] } : {}) }); };
		try { const c = await T3TOOLS.authorityCandidates('Yosef', {}, window.fetch); r.viaf = c.candidates.some(x => x.source === 'viaf'); } finally { window.fetch = real; }
		$('body').append(foldGroup('t3test', 'Test fold', '<button id="t3foldBtn">x</button>'));
		const fd = document.querySelector('details.grpfold[data-grpfold="t3test"]');
		fd.open = true; await new Promise(res => setTimeout(res, 50));
		r.foldKept = localStorage.getItem('thread3-fold-t3test') === '1' && /open/.test(foldGroup('t3test', 'T', ''));
		fd.remove(); localStorage.removeItem('thread3-fold-t3test');
		r.onlyName = urls.length > 0 && urls.every(u => /Yosef/.test(u) || /wbgetentities/.test(u));
		return r;
	});
	check('quire view opens; a folded group stays open once opened; authority search sends only the name and includes VIAF', qa.quire && qa.viaf && qa.onlyName && qa.foldKept, JSON.stringify(qa));
	} },
];
