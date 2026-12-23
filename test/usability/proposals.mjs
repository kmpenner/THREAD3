/* Fork and pull request in the Project tab: Ana, who may not write to Ed's repository, gets a phase accepted. */
import { forkMock } from '../fork-mock.mjs';
export const blocks = [
	{ name: 'proposals: a contributor sends a phase, the curator accepts it', run: async ({ page, check, browser }) => {
		const pg = await browser.newPage(), errs = [];
		pg.on('pageerror', e => errs.push(e.message));
		try {
		await pg.goto(page.url().split('#')[0], { waitUntil: 'domcontentloaded' });
		await pg.waitForFunction(() => window.SKILL && window.Proposals && window.projects && document.readyState === 'complete');
		const text = s => pg.$eval(s, e => e.textContent.replace(/\s+/g, ' '));
		await pg.evaluate(async src => {
			window._was = { by: localStorage.getItem('thread3-collab-by'), fetch: window.fetch };
			const G = window._G = (new Function('return ' + src)())(T3ED.gitSha), real = window.fetch;
			window.fetch = (u, i) => /^https:\/\/(api\.github|raw\.githubusercontent)\.com\//.test(u) ? G.fetch(u, i) : real(u, i);
			const p = T3ED.upgrade(await (await real('../../data/sample/marchalianus-p175.json')).json());
			p.id = 'prop-test'; delete p.sample;
			T3ED.STAGES.forEach(s => { if (p.phases[s].approvedBy === 'autopilot') p.phases[s].approvedBy = 'Ed'; });
			window._ed = JSON.parse(JSON.stringify(p));
			const r = await T3ED.ghPublish(p, { repo: 'ed/iso', branch: 'main', token: 'ed-token' }, { seen: {} }); window._seen = r.seen;
			localStorage.setItem('thread3-collab-by', 'Ana <b>B</b>');
			await Repo.ghOpen('ed/iso', '');
			P.phases.translate.approved.WORK = P.phases.translate.approved.WORK.replace('Remove', 'Put away'); await save();
			sideTab = 'project'; renderSide();
		}, forkMock.toString());
		await pg.type('#forkRepo', 'https://github.com/ana/iso'); await pg.type('#forkToken', 'ana-token'); await pg.click('#forkSave');
		await pg.waitForSelector('#propFind'); await pg.click('#propFind');
		await pg.waitForSelector('#propSend');
		check('only the changed phase is offered', await pg.evaluate(() => $('.prop-stage').map(function() { return this.value + this.checked; }).get().join() === 'translatetrue'), await text('#propPanel'));
		await pg.type('#propTitle', 'Isaiah, better verb'); await pg.type('#propNote', 'From R2'); await pg.click('#propSend');
		await pg.waitForSelector('#propOpen');
		const sent = await pg.evaluate(() => ({ url: $('#propOpen').attr('href'), leak: JSON.stringify(P).includes('ana-token'), wrote: _G.log.filter(x => /^(POST|PATCH) ed\/iso/.test(x)).length }));
		await pg.setViewport({ width: 390, height: 800 });
		const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		await pg.setViewport({ width: 1300, height: 900 });
		check('the work goes to the fork, with a filled-in pull request to open', /^https:\/\/github\.com\/ed\/iso\/compare\/main\.\.\.ana:iso:thread3-\d+\?quick_pull=1&title=Isaiah/.test(sent.url) && !sent.leak && over <= 0, JSON.stringify([sent, over]));
		// now as Ed, in Ed's own copy
		await pg.evaluate(async url => {
			_G.open(url, 'ana'); localStorage.setItem('thread3-collab-by', 'Ed');
			await Repo.ghForget(); await Store.put(_ed); await loadProjects(); openProject(projects.find(x => x.id === 'prop-test')); await Repo.init(P);
			await Repo.ghSave('ed/iso', 'main', 'ed-token'); sideTab = 'project'; renderSide();
		}, sent.url);
		await pg.click('#propCheck'); await pg.waitForSelector('[data-prop-review]'); await pg.click('[data-prop-review]');
		await pg.waitForSelector('[data-repo-accept="translate"]');
		const rev = await text('#repoReview');
		check('the curator sees who proposed what, as a comparison', /pull request 7, “Isaiah, better verb”/.test(rev) && /Ana <b>B<\/b> \(@ana\)/.test(rev) && /Put away/.test(rev) && await pg.$$eval('.repo-edit [data-repo-accept]', e => e.length) === 1, rev.slice(0, 300));
		await pg.click('[data-repo-accept="translate"]');
		const done = await pg.evaluate(() => { const c = lastCycle('translate'); return { work: /Put away/.test(c.curated.WORK), status: P.phases.translate.status, by: JSON.stringify(P).includes('Ana <b>B</b> (@ana)'), credit: T3ED.suggestionResp(P), list: $('#propList').text(), review: $('#repoReview').text() }; });
		check('accepting reopens the phase with the work and credits the contributor', done.work && done.status !== 'approved' && done.by && /Contributions accepted \(Translate\).*github\.com\/ana/.test(done.credit) && /You accepted Translate/.test(done.list) && /Nothing left to review/.test(done.review) && !errs.length, JSON.stringify([done, errs]));
		await pg.evaluate(async () => { const w = _was; await Repo.ghForget(); await Store.del('prop-test'); if (w.by == null) localStorage.removeItem('thread3-collab-by'); else localStorage.setItem('thread3-collab-by', w.by); });
		} finally { await pg.close(); await page.bringToFront(); }
	} }
];
