/*
 * test/usability/backup-sample.mjs - backup/restore and the sample edition.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'backup reminder and bundle', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// backup reminder and bundle
	await page.evaluate(() => { localStorage.removeItem('thread3-backup-at'); const c = T3ED.startCycle(P, 'orient', ''); return save().then(loadProjects).then(renderRail); });
	check('unbacked work raises a reminder', await page.$('#rail #backupAll') !== null);
	await page.click('#rail #backupAll');
	await wait(1500);
	const files = fs.readdirSync(dl).filter(f => /^thread3-backup-.*\.json$/.test(f));
	ctx.bundle = files.length ? JSON.parse(fs.readFileSync(path.join(dl, files[0]), 'utf8')) : null;
	check('one file holds every project', ctx.bundle && ctx.bundle.thread3Backup === 1 && ctx.bundle.projects.some(p => p.item.witness === 'Test witness'), files.join(','));
	check('the reminder goes once backed up', await page.$('#rail #backupAll') === null);
	} },
	{ name: 'restore from the bundle', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// restore from the bundle
	await page.evaluate(() => Store.all().then(ps => Promise.all(ps.map(p => Store.del(p.id)))).then(loadProjects));
	await page.evaluate(() => openProject(null));
	await page.evaluate(b => {
		const f = new File([JSON.stringify(b)], 'b.json', { type: 'application/json' });
		const dt = new DataTransfer(); dt.items.add(f);
		$('body').append('<input type="file" id="impFile">');
		const el = document.getElementById('impFile'); el.files = dt.files; $(el).trigger('change');
	}, ctx.bundle);
	await wait(800);
	check('a backup restores its projects', await page.evaluate(() => projects.some(p => p.item.witness === 'Test witness')));
	} },
	{ name: 'the sample', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the sample
	await page.evaluate(() => openProject(null));
	await page.click('#openSample');
	await page.waitForFunction(() => window.P && P.sample, { timeout: 15000 });
	await wait(500);
	const sm = await page.evaluate(() => ({ prog: T3ED.progress(P), banner: !!document.querySelector('.banner #closeSampleBanner') }));
	check('the sample opens, finished, with a guide banner', sm.prog.done === sm.prog.total && sm.prog.total === 17 && sm.banner, JSON.stringify(sm));
	check('the sample banner says most phases are unreviewed', await page.$eval('.banner', e => /machine-approved and not reviewed/.test(e.textContent)));
	// the sample carries no usage (its cycles were stripped), so give two drafts usage and watch the rail total them
	await page.evaluate(() => { [['orient', 62000, 0.61], ['plan', 63000, 0.62]].forEach(([s, tok, cost]) => { const c = P.phases[s].cycles[0]; if (c) c.usage = { total_tokens: tok, cost }; }); save(); renderRail(); });
	const spend = await page.$eval('#rail .spend', e => e.textContent).catch(() => '');
	check('the rail shows what the drafts cost', /Spent so far: \$\d+\.\d+ · \d+k tokens in \d+ drafts/.test(spend), spend);
	check('the sample is not nagged about backups', await page.$('#rail #backupAll') === null);
	} },
	{ name: 'review machine work', run: async (ctx) => {
		const { check, wait, browser, PORT } = ctx;
	// an editor signs off the sample's machine-approved phases, in the simple view, in a browser profile of its own
	const own = await browser.createBrowserContext(), page = await own.newPage();
	try {
	await page.setViewport({ width: 1400, height: 1000 });
	await page.goto(`http://localhost:${PORT}/modules/edition/index.html`, { waitUntil: 'domcontentloaded' });
	await page.waitForFunction(() => window.T3ED && [...document.querySelectorAll('button')].some(e => /sample/i.test(e.innerText)));
	await wait(800);
	await page.evaluate(() => [...document.querySelectorAll('button')].find(e => /sample/i.test(e.innerText)).click());
	await page.waitForFunction(() => window.P && P.sample, { timeout: 15000 });
	const go = async s => { await page.evaluate(s => { location.hash = s; }, s); await wait(300); };
	const press = t => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.offsetParent && e.innerText.trim() === t).pop(); if (b) b.click(); return !!b; }, t);
	const mach = s => page.evaluate(s => T3ED.isMachineApproved(P, s), s);
	const settled = s => page.waitForFunction(s => !T3ED.isMachineApproved(P, s) && P.phases[s].status === 'approved', { timeout: 30000 }, s).then(() => true, () => false);
	await go('odd');
	const pressed = await press('Approve as it stands'), done = await settled('odd');
	const stale = await page.evaluate(() => T3ED.progress(P).stale.length);
	check('Approve as it stands marks a machine-approved phase as reviewed and leaves later phases current', pressed && done && stale === 0 && await mach('catalogue'), JSON.stringify({ pressed, done, stale }));
	// a wrong count of lines from the ink asks for a decision; it does not block
	await page.evaluate(() => { P.materials.forEach(m => (m.images || []).forEach(im => { (P.inkLines = P.inkLines || {})[m.id + '/' + im.name] = { rule: T3LINES.RULE, page: T3ED.inkPage(m, im), lines: 5 }; })); });
	await go('layout');
	await press('Reopen phase'); await wait(300); await press('Reopen'); await wait(500);
	const self = await press('Write it yourself'); await wait(500);
	const far = await page.evaluate(() => { const c = P.phases.layout.cycles.slice(-1)[0], w = T3ED.check(P, 'layout', c.curated).filter(x => /^ink_lines/.test(x.code)); return { simple: document.body.classList.contains('simple'), lv: w.map(x => x.level + ' ' + x.code) }; });
	await page.evaluate(() => { document.querySelectorAll('#approvalSheet details').forEach(d => { d.open = true; }); const b = document.querySelector('#deferAll') || document.querySelector('#approvalSheet input.ack'); if (b) b.click(); });
	await wait(300);
	await press('Approve and continue →');
	const ok = await settled('layout');
	check('Write it yourself is in the simple view, and a wrong line count can be accepted', self && far.simple && far.lv.join() === 'warn ink_lines_far' && ok, JSON.stringify({ self, far, ok }));
	// later phases are now out of date: in bulk they stay unreviewed, one at a time they are signed off
	await go('transcribe');
	const label = await press('Re-approve as it stands'), signed = await settled('transcribe');
	await press('Advanced'); await wait(300);
	const all = await press('re-approve all'); await wait(1500);
	const bulk = await page.evaluate(() => T3ED.isMachineApproved(P, 'reread') && !T3ED.isStale(P, 'reread'));
	check('re-approving a phase marks it reviewed; re-approving all does not', label && signed && all && bulk, JSON.stringify({ label, signed, all, bulk }));
	} finally { await own.close(); }
	} },
];
