/* The interlinear in Annotate, its two published views, and a translation started from it. */
export const blocks = [
	{ name: 'interlinear: gloss, order, both views and a translation from it', run: async ({ page, check, browser }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		await page.evaluate(async () => {
			const p = T3ED.upgrade(await (await fetch('../../data/sample/marchalianus-p175.json')).json());
			p.id = 'inter-test'; delete p.sample; await Store.put(p); await loadProjects();
			openProject(projects.find(x => x.id === 'inter-test')); view = 'annotate'; render();
		});
		const word = '.il-word[data-w="s1_16b-w1"]';
		await page.click('#ilFill');
		check('empty glosses fill from the translation', await page.$eval(word + ' .il-g', e => e.value) === 'Remove');
		const type = async (sel, v) => { await page.click(sel, { clickCount: 3 }); await page.type(sel, v); await page.keyboard.press('Tab'); };
		await type(word + ' .il-g', 'take away');
		await type(word + ' .il-p', '3');
		const live = await page.evaluate(async () => { await save(); await loadProjects(); openProject(projects.find(x => x.id === 'inter-test')); view = 'annotate'; render(); return { gloss: $('.il-word[data-w="s1_16b-w1"] .il-g').val(), place: $('.il-word[data-w="s1_16b-w1"] .il-p').val(), reads: $('.il-reads').first().text(), stale: T3ED.isStale(P, 'translate') }; });
		check('a gloss and a place persist, and later phases stay approved', live.gloss === 'take away' && live.place === '3' && /^Reads: the evil deeds take away from/.test(live.reads) && !live.stale, JSON.stringify(live));
		const pub = await page.evaluate(() => { const x = T3ED.publication(P); return { xml: x.xml, html: T3PUB.html(x.xml, pubOpts(x)) }; });
		const pg = await browser.newPage(), errs = [];
		pg.on('pageerror', e => errs.push(e.message));
		await pg.setContent(pub.html);
		const see = async (id, col) => { await pg.click(`label[for="${id}"]`); return pg.$eval(col, e => e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ') : ''); };
		const inter = await see('vm-inter', '.col-inter'), rev = await see('vm-rev', '.col-rev');
		check('both published views show the gloss and its place, and the TEI has them', /ἀφέλετε take away ἀφαιρέω verb, aorist active imperative, 2nd person plural 3/.test(inter) && /Remove ἀφέλετε take away/.test(rev) && /<span target="#s1_16b-w1">take away<\/span>/.test(pub.xml) && !errs.length, JSON.stringify([inter.slice(0, 200), rev.slice(0, 200), errs]));
		await pg.setViewport({ width: 390, height: 800 });
		const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		check('the published views fit a phone', over <= 0, over + 'px too wide');
		await pg.close();
		const draft = await page.evaluate(() => { T3ED.reopen(P, 'translate'); const c = lastCycle('translate'); if (c) c.redrafted = true; view = 'translate'; render(); $('#draftGlosses').trigger('click'); const d = lastCycle('translate'); return { from: d.startedFrom, work: d.curated.WORK.slice(0, 260), mode: mode('translate') }; });
		check('Translate starts from the interlinear, in its order and aligned', draft.mode === 'curate' && draft.from === 'the interlinear' && draft.work.indexOf('#s1_16b-w2') > 0 && draft.work.indexOf('#s1_16b-w2') < draft.work.indexOf('>take away<'), JSON.stringify(draft));
		await page.evaluate(async b => {
			await Store.del('inter-test'); await loadProjects();
			if (b.hash) location.hash = b.hash;
			openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
		}, before);
	} }
];
