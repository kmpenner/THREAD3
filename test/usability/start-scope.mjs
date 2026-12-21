/*
 * test/usability/start-scope.mjs - start screen, scopes, writing by hand, image blobs.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'scope', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// scope
	check('the start screen offers four scopes', await page.$$eval('input[name=scope]', x => x.length) === 4);
	// choosing phases: a scope ticks the boxes, and a text already in English needs no translation
	await page.click('input[name=scope][value=critical]');
	await page.type('#npSrc', 'English');
	const pick = await page.evaluate(() => ({ off: $('input[name=phase]').filter(function() { return !this.checked; }).map(function() { return this.value; }).get(), hint: $('#skipHint').text() }));
	check('the phase checklist follows the scope and suggests skipping translation', pick.off.includes('annotate') && pick.off.includes('translate') && !pick.off.includes('collate') && /already in English/.test(pick.hint), JSON.stringify(pick));
	await page.evaluate(() => { $('#npSrc').val('').trigger('input'); });
	await page.click('input[name=scope][value=diplomatic]');
	await page.type('#npWitness', 'Test witness'); await page.type('#npSection', 'f. 1r');
	await page.click('#create');
	await page.waitForFunction(() => window.P && P.item.witness === 'Test witness');
	const sc = await page.evaluate(() => ({ scope: P.scope, skipped: T3ED.STAGES.filter(s => P.phases[s].status === 'skipped'), prog: T3ED.progress(P) }));
	check('a diplomatic project switches off the nine later phases', sc.scope === 'diplomatic' && sc.skipped.length === 9 && !sc.skipped.includes('transcribe'), JSON.stringify(sc));
	check('progress counts only the phases in scope (Orient approved by the setup)', sc.prog.total === 10 && sc.prog.done === 1, JSON.stringify(sc.prog));
	const planPrompt = await page.evaluate(() => T3ED.promptToText(T3ED.buildPrompt(P, 'plan', SKILL, {})));
	check('the plan prompt names the phases switched off', /switched off\n\nnormalize, annotate/.test(planPrompt));
	} },
	{ name: 'scope links', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// scope links: the rail's toggle holds no link (a button cannot nest one); a switched-off row, the rail footer and a skipped page each link to Edit scope
	const viewBefore = await page.evaluate(() => ({ view, side: sideTab, hash: location.hash }));
	const links = await page.evaluate(() => ({
		toggleLinks: $('#railToggle a').length,
		rowLinks: $('#rail li.skipped a[data-tab="project"]').length,
		footer: $('#rail .hint a[data-tab="project"]').length
	}));
	check('the rail keeps its toggle free of links and offers Edit scope from the footer and switched-off rows', links.toggleLinks === 0 && links.footer === 1 && links.rowLinks >= 1, JSON.stringify(links));
	await page.evaluate(() => { location.hash = 'normalize'; view = 'normalize'; render(); });
	await page.click('#main a[data-tab="project"]');
	await wait(300);
	check('a switched-off phase links to the project scope', await page.$eval('[data-side="project"]', b => b.classList.contains('on')).catch(() => false), 'panel did not open on the project tab');
	// restore the view and side tab the next checks expect (the export below reads both)
	await page.evaluate(b => { location.hash = b.hash; view = b.view; sideTab = b.side; render(); }, viewBefore);
	} },
	{ name: 'page by page', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// page by page
	const pbp = await page.evaluate(() => {
		T3ED.addMaterial(P, { kind: 'image', label: 'pages', images: [{ name: 'p1.jpg', url: 'https://example.org/1.jpg' }, { name: 'p2.jpg', url: 'https://example.org/2.jpg' }] });
		window._st = P.phases.transcribe.status; P.phases.transcribe.status = 'active';
		location.hash = 'transcribe'; view = 'transcribe'; render(); updatePromptPreview();
		return { box: !!document.querySelector('#byPage:checked'), prev: $('#promptPreview').text(), est: $('#estimate').text() };
	});
	check('a two-page phase offers to draft page by page', pbp.box && /page 1 of 2/.test(pbp.prev) && /each of the 2 pages/.test(pbp.est), JSON.stringify(pbp).slice(0, 200));
	await page.evaluate(() => { P.materials = []; P.phases.transcribe.status = window._st; location.hash = ''; view = P.current || 'orient'; render(); });
	} },
	{ name: 'writing a phase yourself', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// writing a phase yourself
	ctx.selfBefore = await page.evaluate(() => P.id);
	await page.evaluate(() => { const p = T3ED.newProject({ witness: 'Self test, MS 2', section: 'f. 2r' }); localStorage.setItem('thread3-collab-by', 'Ted'); return Store.put(p).then(loadProjects).then(() => { location.hash = 'orient'; openProject(p); }); });
	await page.waitForSelector('#draftSelf', { timeout: 3000 }).catch(() => {});
	const selfBtn = !!(await page.$('#draftSelf'));
	if (selfBtn) await page.click('#draftSelf');
	await wait(300);
	const selfRun = await page.evaluate(() => { const c = lastCycle(view); return { view, mode: mode(view), self: c && c.self, by: c && c.by, head: $('#main h2').map(function() { return $(this).text(); }).get().join(' | ') }; });
	check('Write it yourself opens the phase for curation, credited to the editor', selfBtn && selfRun.mode === 'curate' && selfRun.self && selfRun.by === 'Ted' && /Written by Ted/.test(selfRun.head), JSON.stringify(selfRun).slice(0, 300));
	} },
	{ name: 'work without AI', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// work without AI: the toggle hides every model control in the project
	await page.evaluate(() => { P.phases.orient.cycles = []; sideTab = 'project'; renderSide(); render(); });
	await page.click('#noAI');
	await wait(300);
	const noAI = await page.evaluate(() => ({ on: P.noAI, modelTab: $('#side [data-side=model]').length, draft: $('#draft, #draftManual, #promptPreview, #guidance').length, self: $('#draftSelf.primary').length,
		head: $('#main h2').first().text() }));
	await page.click('#draftSelf'); await wait(300);
	const noAICur = await page.evaluate(() => ({ redraft: $('#redraft').length, ask: $('#feedback').length, approve: $('#approve').length }));
	check('Work without AI hides the model tab, the draft and prompt controls, and Redraft', noAI.on && !noAI.modelTab && !noAI.draft && noAI.self && /Write this phase/.test(noAI.head)
		&& !noAICur.redraft && !noAICur.ask && noAICur.approve, JSON.stringify([noAI, noAICur]));
	} },
	{ name: 'a phase written by hand opens in the visual editor, from a TEI skeleton, with the spec-driven inspector', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// a phase written by hand opens in the visual editor, from a TEI skeleton, with the spec-driven inspector
	await page.evaluate(() => { P.current = 'transcribe'; P.phases.transcribe.status = 'active'; location.hash = 'transcribe'; });
	await wait(400);
	await page.waitForSelector('#draftSelf', { timeout: 3000 }).catch(() => {});
	if (await page.$('#draftSelf')) await page.click('#draftSelf');
	await page.waitForSelector('#t3xHost [data-t="ab"]', { timeout: 3000 }).catch(() => {});
	const handEd = await page.evaluate(() => {
		const ab = document.querySelector('#t3xHost [data-t="ab"]');
		if (ab) ab.click();
		const add = document.querySelector('[data-addchild]');
		return { view, ab: !!ab, from: lastCycle(view) && lastCycle(view).startedFrom, kids: add ? add.options.length : 0, hasLb: !!(add && add.querySelector('option[value="lb"]')) };
	});
	check('Write it yourself opens Transcribe in the visual editor, from a skeleton, with TEI’s children on offer', handEd.ab && handEd.from === 'skeleton' && handEd.kids > 5 && handEd.hasLb, JSON.stringify(handEd));
	await page.evaluate(() => { sideTab = 'materials'; });
	await page.evaluate(id => { localStorage.removeItem('thread3-collab-by'); const gone = P.id; return Store.del(gone).then(loadProjects).then(() => { openProject(projects.find(p => p.id === id) || projects[0] || null); }); }, ctx.selfBefore);
	} },
	{ name: 'M0', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// M0: image bytes go to the blobs store; the project record holds refs
	const blobRun = await page.evaluate(async () => {
		const img = 'data:image/png;base64,' + btoa(String.fromCharCode(...Array.from({ length: 4000 }, (_, i) => i % 256)));
		P.materials.push({ id: 'BL', kind: 'image', label: 'blob test', images: [{ name: 'b.png', url: img, thumb: img }] });
		await save();
		const raw = await new Promise(res => { const r = indexedDB.open('thread3-editions'); r.onsuccess = () => { const d = r.result, t = d.transaction(['projects', 'blobs']); const out = {}; t.objectStore('projects').get(P.id).onsuccess = e => { out.p = e.target.result; }; t.objectStore('blobs').getAllKeys().onsuccess = e => { out.keys = e.target.result; }; t.oncomplete = () => res(out); }; });
		const m = raw.p.materials.find(x => x.id === 'BL');
		const back = (await Store.all()).find(x => x.id === P.id).materials.find(x => x.id === 'BL');
		P.materials = P.materials.filter(x => x.id !== 'BL'); await save(); await Store.gc();
		const after = await new Promise(res => { const r = indexedDB.open('thread3-editions'); r.onsuccess = () => { r.result.transaction('blobs').objectStore('blobs').getAllKeys().onsuccess = e => res(e.target.result); }; });
		return { ref: m.images[0].url, keys: raw.keys.length, same: back.images[0].url === img && back.images[0].thumb === img, sha: T3ED.sha256(img), after: after.includes(T3ED.sha256(img)) };
	});
	check('a saved image is stored once as a Blob and the project holds its sha', blobRun.ref.$blob === blobRun.sha && blobRun.keys >= 1, JSON.stringify(blobRun).slice(0, 200));
	check('the image comes back whole on load, and is removed once nothing uses it', blobRun.same && !blobRun.after, JSON.stringify(blobRun).slice(0, 200));
	} },
];
