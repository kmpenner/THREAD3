/* Several reference systems: added in Publish, then found, cited and linked on the published page and its search. */
export const blocks = [
	{ name: 'reference systems: add one, then find a passage by each', run: async ({ page, check, browser }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		await page.evaluate(async () => {
			const p = T3ED.upgrade(await (await fetch('../../data/sample/marchalianus-p175.json')).json());
			p.id = 'refs-test'; delete p.sample; await Store.put(p); await loadProjects();
			openProject(projects.find(x => x.id === 'refs-test')); view = 'publish'; render();
		});
		const have = await page.$eval('#refHave', e => e.textContent);
		check('Publish lists the systems the edition already has', /Chapter and verse: Isa\.1\.16b to Isa\.1\.24/.test(have) && /Page and line: p\. 175, line 1 to p\. 175, line 29/.test(have), have);
		await page.evaluate(() => { document.querySelector('.pub-refs').open = true; });
		await page.click('#refAdd');
		const type = async (f, v) => { await page.click(`[data-ref-f="${f}"]`, { clickCount: 3 }); await page.keyboard.type(v); await page.keyboard.press('Tab'); await page.evaluate(() => new Promise(r => setTimeout(r, 60))); };
		await type('name', 'Old editor');
		await page.click('[data-ref-fill="0"]');
		const filled = await page.$eval('[data-ref-f="table"]', e => e.value);
		await page.evaluate(() => $('[data-ref-f="table"]').val('Isa.1.16b = 1.1\nIsa.1.17 = 1.2\nIsa.1.18 = 2.1\nnowhere = 9.9').trigger('change'));
		await page.waitForFunction(() => /3 of 9/.test($('.ref-status').text()));
		const kept = await page.evaluate(async () => { await save(); await loadProjects(); openProject(projects.find(x => x.id === 'refs-test')); view = 'publish'; render(); return { s: P.refSchemes[0], status: $('.ref-status').text(), have: $('#refHave').text(), ok: T3ED.STAGES.every(k => P.phases[k].status !== 'stale') }; });
		check('a table adds a system, says what does not fit, and persists', filled.split('\n').length === 10 && kept.s.id === 'old-editor' && /Not a passage of this edition: nowhere/.test(kept.status) && /Old editor: chapter 1, section 1 to chapter 2, section 1/.test(kept.have) && kept.ok, JSON.stringify([filled, kept]));

		const site = await page.evaluate(() => { const x = T3ED.publication(P), f = T3PUB.siteFiles(x.xml, pubOpts(x)); return { index: f[0].data, search: f.find(y => y.name === 'search.html').data }; });
		const pg = await browser.newPage(), errs = [];
		try {
			pg.on('pageerror', e => errs.push(e.message));
			await pg.setRequestInterception(true);
			pg.on('request', r => { const u = new URL(r.url()); if (u.hostname !== 'edition.test') return r.abort(); r.respond({ contentType: 'text/html; charset=utf-8', body: /search/.test(u.pathname) ? site.search : site.index }); });
			await pg.goto('http://edition.test/index.html', { waitUntil: 'domcontentloaded' });
			const state = () => pg.evaluate(() => ({ out: document.getElementById('t3RefOut').innerText, hits: [...document.querySelectorAll('.col-norm.t3-ref-hit')].map(x => x.id), hash: decodeURIComponent(location.hash), links: [...document.querySelectorAll('#t3RefOut a')].map(a => decodeURIComponent(a.hash)), n: document.querySelector('.col-norm .vn').textContent, top: (x => x ? x.getBoundingClientRect().top : -1)(document.querySelector('.col-norm.t3-ref-hit')), h: innerHeight }));
			const find = async (sys, q) => { await pg.select('#t3RefPick', sys); await pg.click('#t3RefQ', { clickCount: 3 }); await pg.type('#t3RefQ', q); await pg.keyboard.press('Enter'); return state(); };
			const line = await find('lines', 'p. 175, line 22');
			check('a passage is found by page and line, and cited and linked under every system', line.hits.join() === 'vIsa.1.22,vIsa.1.23' && line.hash === '#ref=lines:175.22' && /Page and line: p\. 175, line 22/.test(line.out) && line.links.includes('#ref=text:Isa.1.22-Isa.1.23') && line.top >= 0 && line.top < line.h, JSON.stringify(line));
			check('the switch renumbers the text by the system chosen', line.n === '175.1–4' && (await find('text', '1:17')).n === 'Isa.1.16b');
			const other = await find('text', '175.5');
			check('a reference typed under another system is still found', other.hash === '#ref=lines:175.5' && other.hits.join() === 'vIsa.1.17', JSON.stringify(other));
			check('a wrong reference is explained', /“176\.4” is not a reference in this edition/.test((await find('lines', '176.4')).out));
			await pg.goto('about:blank');
			await pg.goto('http://edition.test/index.html#ref=old-editor:1.2', { waitUntil: 'domcontentloaded' });
			await new Promise(r => setTimeout(r, 500));
			const linked = await state();
			check('a link opens its passage under its own system, and the address stays', linked.hits.join() === 'vIsa.1.17' && linked.n === '1.1' && linked.hash === '#ref=old-editor:1.2' && /chapter 1, section 2/.test(linked.out), JSON.stringify(linked));
			await pg.click('#vIsa\\.1\\.18 .vn');
			check('clicking a number gives its references', /^Chapter and verse: Isa\.1\.18 · Page and line: p\. 175, line 8 – p\. 175, line 12 · Old editor: chapter 2, section 1/.test((await state()).out), (await state()).out);
			await pg.setViewport({ width: 390, height: 800 });
			const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			check('the reference bar fits a phone', over <= 0, over + 'px too wide');
			await pg.goto('http://edition.test/search.html', { waitUntil: 'domcontentloaded' });
			await pg.type('#q', '175.5');
			const place = await pg.$eval('#place', e => e.innerHTML);
			check('the search page takes a reference to its passage', /href="index\.html#ref=lines:175\.5"/.test(place), place);
			check('no errors on the published pages', !errs.length, errs.join('; '));
		} finally { await pg.close(); await page.bringToFront(); }
		await page.evaluate(async b => {
			await Store.del('refs-test'); await loadProjects();
			if (b.hash) location.hash = b.hash;
			openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
		}, before);
	} }
];
