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
];
