/* Senses in Annotate: load a list, tag by hand, take a model's proposals, check them, publish and search; and a second gloss language. */
export const blocks = [
	{ name: 'senses: a list, tags, proposals, the published word and a search by meaning', run: async ({ page, check, browser }) => {
		const before = await page.evaluate(() => { window._sn = { ready: T3LLM.ready, complete: T3LLM.complete, confirm: window.confirm }; return { id: P && P.id, view, side: sideTab, hash: location.hash }; });
		const pg = await browser.newPage(), errs = [];
		await page.bringToFront();
		try {
			await page.evaluate(async () => {
				const p = T3ED.upgrade(await (await fetch('../../data/sample/marchalianus-p175.json')).json());
				p.id = 'sense-test'; delete p.sample; await Store.put(p); await loadProjects();
				openProject(projects.find(x => x.id === 'sense-test')); view = 'annotate'; render();
			});
			await page.type('#snName', 'Trial list');
			await page.click('#snPublish');
			await page.evaluate(() => $('#snText').val('code\tsense\tdomain\tlemma\n20\tHarm\n33\tCommunication\n33.69\tspeak\t\tλέγω\n88\tMoral qualities\n88.1\tgood\n88.2\tevil'));
			await page.click('#snLoad');
			const loaded = await page.$eval('#snList summary', e => e.textContent);
			const id = await page.evaluate(() => T3ED.senseUnits(T3ED.approvedWork(P, 'annotate'), '', null)[0].words.find(w => /πονηρ/.test(w.lemma)).id);
			const w = `.sn-word[data-w="${id}"]`;
			await page.click(w + ' [data-sn-open]');
			await page.type(w + ' .sn-q', 'evi');
			const offered = await page.$$eval(w + ' [data-sn-pick]', b => b.map(x => x.textContent));
			await page.click(w + ' [data-sn-pick]');
			const tagged = await page.$eval(w, e => ({ t: e.textContent, focus: e.contains(document.activeElement) }));
			check('a list loads, and a word is tagged by searching it', /Trial list, 6 entries/.test(loaded) && offered.join() === '88.2 evil Moral qualities' && /88\.2 evil/.test(tagged.t) && tagged.focus, JSON.stringify([loaded, offered, tagged]));

			// the model answers about one word, wrongly about the tagged one, and with a code that is not in the list
			const said = await page.evaluate(async id => {
				let n = 0; T3LLM.ready = () => true;
				T3LLM.complete = async q => { n++; const t = q.parts[0].text, ws = t.split('\n').filter(l => /^\* /.test(l)).map(l => l.slice(2).split('\t')); const speak = ws.find(x => x[2] === 'λέγω'); return { text: `${id}\t20\n${ws[0][0]}\t99\n` + (speak ? speak[0] + '\t33.69' : '') }; };
				Senses.draw(); $('#snDraft').trigger('click');
				for (let i = 0; i < 100 && ($('#snStop').length || !n); i++) await new Promise(r => setTimeout(r, 30));
				const us = T3ED.senseUnits(P.phases.annotate.approved.WORK, P.phases.annotate.approved.SENSES, P.senseList), l = us.flatMap(u => u.words).filter(x => x.senses.length);
				return { n, l: l.map(x => [x.lemma, x.senses.join(), x.draft]), count: $('#snCount').text(), status: $('#senses [role=status]').text(), xml: T3ED.publication(P).xml.includes('sem-33.69'), stale: T3ED.isStale(P, 'translate'), again: $('#snAgain').length };
			}, id);
			const got = new Map(said.l.map(x => [x[0], x]));
			check('proposals wait unchecked and unpublished, and leave the editor’s tag alone', got.get('λέγω')[1] === '33.69' && got.get('λέγω')[2] === true && said.l.some(x => x[1] === '88.2' && !x[2]) && !said.xml && /to check/.test(said.count) && /not in the list/.test(said.status) && !said.stale && said.again === 1, JSON.stringify(said));
			await page.evaluate(() => { $('#snNext').trigger('click'); });
			await page.click('[data-sn-ok]');
			const site = await page.evaluate(async () => { const open = $('#snCount').text(); while ($('#snNext').length) { $('#snNext').trigger('click'); $('[data-sn-all]').first().trigger('click'); } await save(); await loadProjects(); openProject(projects.find(x => x.id === 'sense-test')); view = 'annotate'; render(); const x = T3ED.publication(P), f = T3PUB.siteFiles(x.xml, pubOpts(x)); return { open, kept: $('#snCount').text(), index: f[0].data, search: f.find(y => y.name === 'search.html').data }; });
			check('confirming them persists', /^\d+ of \d+ words tagged$/.test(site.kept), site.open + ' / ' + site.kept);

			pg.on('pageerror', e => errs.push(e.message));
			await pg.setRequestInterception(true);
			pg.on('request', r => { const u = new URL(r.url()); if (u.hostname !== 'edition.test') return r.abort(); r.respond({ contentType: 'text/html; charset=utf-8', body: /search/.test(u.pathname) ? site.search : site.index }); });
			await pg.goto('http://edition.test/index.html', { waitUntil: 'domcontentloaded' }); await pg.bringToFront();
			await pg.click('.col-norm .w[data-sem="sem-33.69"]');
			const pop = await pg.$eval('.wpop', e => e.innerText);
			check('clicking a word on the published page gives its sense and domain', /Sense speak \(33\.69\)/.test(pop) && /Domain Communication/.test(pop), pop);
			await pg.goto('http://edition.test/search.html', { waitUntil: 'domcontentloaded' });
			await pg.type('#q', 'moral');
			const text = await pg.$$eval('#hits li a', a => a.map(x => x.textContent));
			await pg.click('#q', { clickCount: 3 }); await pg.keyboard.press('Backspace');
			await pg.click('#filters > summary');
			await pg.click('input[data-g="Semantic domain"][value="33 Communication"]');
			const facet = await pg.$$eval('#hits li a', a => a.map(x => x.textContent));
			check('the search finds passages by meaning', text.includes('Isa.1.16b') && facet.length > 0 && !facet.includes('Isa.1.16b') && !errs.length, JSON.stringify([text, facet, errs]));
			await page.bringToFront();

			// a second gloss language
			await page.type('#ilAlso', 'fr'); await page.keyboard.press('Tab');
			await page.evaluate(() => new Promise(r => setTimeout(r, 60)));
			const box = '.il-word[data-w="s1_16b-w1"] [data-gl="fr"]';
			await page.type(box, 'ôtez'); await page.keyboard.press('Tab');
			const fr = await page.evaluate(async () => { await save(); await loadProjects(); openProject(projects.find(x => x.id === 'sense-test')); view = 'annotate'; render(); return { box: $('.il-word[data-w="s1_16b-w1"] [data-gl="fr"]').val(), html: T3PUB.html(T3ED.publication(P).xml, {}).includes('<span class="ig" lang="fr" dir="ltr">ôtez</span>') }; });
			check('a word can be glossed in a second language', fr.box === 'ôtez' && fr.html, JSON.stringify(fr));
			if (process.env.SHOT) {
				await page.evaluate(id => { Senses.open(id); document.getElementById('senses').scrollIntoView(); }, id); await page.screenshot({ path: 'scratch/s1.png' });
				await page.evaluate(() => { document.getElementById('interlinear').scrollIntoView(); }); await page.screenshot({ path: 'scratch/s2.png' });
				await page.setViewport({ width: 390, height: 800 }); await page.evaluate(() => { document.getElementById('senses').scrollIntoView(); }); await page.screenshot({ path: 'scratch/s3.png' });
				console.log('OVERFLOW', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await page.setViewport({ width: 1280, height: 900 });
			}
		} finally {
			await pg.close(); await page.bringToFront();
			await page.evaluate(async b => {
				T3LLM.ready = window._sn.ready; T3LLM.complete = window._sn.complete;
				await Store.del('sense-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
