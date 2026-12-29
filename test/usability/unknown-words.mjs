/* Unknown words in Transcribe: add a list, find a word in the draft, change the letter pairs, tick a word as checked, correct it. */
export const blocks = [
	{ name: 'unknown words: a list, find, pairs, checked, corrected', run: async ({ page, check }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash, mode: blockMode.WORK }));
		const list = '# name: Trial list\n# licence: CC0\nܢܘܗܪܐ\t900\nܕܢܘܗܪܐ\t311\nܡܘܫܐ\t800\nܐܠܗܐ\t5000\n';
		try {
			await page.evaluate(async () => {
				const work = '<div type="edition" subtype="diplomatic" xml:lang="syr"><pb n="1"/><ab>\n<lb n="1"/>ܡܘܼܫܹܐ ܕܫܘܼܗܪܵܐ\n<lb n="2"/>ܐܲܠܵܗܵܐ ܨܝܘܢ</ab></div>';
				const p = T3ED.newProject({ title: 'Words', witness: 'W', section: 'S' }); p.id = 'words-test';
				T3ED.STAGES.forEach(s => { p.phases[s].status = T3ED.STAGES.indexOf(s) < T3ED.STAGES.indexOf('transcribe') ? 'skipped' : 'pending'; });
				p.phases.transcribe = Object.assign(p.phases.transcribe, { status: 'active', cycles: [{ n: 1, guidance: '', response: '=== WORK ===\n' + work, blocks: { WORK: work }, curated: { WORK: work }, checks: [], feedback: '', model: 'test' }] });
				p.current = 'transcribe'; await Store.put(p); await loadProjects();
				openProject(projects.find(x => x.id === 'words-test')); view = 'transcribe'; blockMode.WORK = 'read'; render();
			});
			const bare = await page.$eval('#unknownWords', e => e.innerText);
			await page.evaluate(t => { document.getElementById('uwList').open = true; const d = new DataTransfer(); d.items.add(new File([t], 'l.tsv')); const f = document.getElementById('uwFile'); f.files = d.files; f.dispatchEvent(new Event('change', { bubbles: true })); }, list);
			await page.waitForSelector('.uw-word');
			const got = await page.evaluate(() => ({ rows: $('#unknownWords .uw-word').map((i, e) => e.innerText.replace(/\s+/g, ' ')).get(), sum: $('#uwList summary').text(), open: document.getElementById('uwList').open }));
			check('a word list shows the unknown words and similar known ones', /Add a word list/.test(bare) && got.rows.length === 2 && /ܕܢܘܗܪܐ \(311 times\)/.test(got.rows[0]) && !/Similar/.test(got.rows[1]) && /Trial list, 4 forms/.test(got.sum) && got.open, JSON.stringify([bare, got]));

			await page.click('[data-uw-find]');
			const sel = await page.evaluate(() => { const t = document.activeElement; return t.value && t.value.slice(t.selectionStart, t.selectionEnd); });
			check('clicking a word selects it, points and all, in the source', sel === 'ܕܫܘܼܗܪܵܐ', String(sel));

			const pairs = await page.evaluate(() => { $('#uwPairs').val('ܕܪ').trigger('change'); const n = $('#unknownWords').text().includes('Similar and known'); $('#uwPairs').val('ܫܢ, x').trigger('change'); return [n, $('#unknownWords').text().includes('Similar and known'), $('#uwPairs').val()]; });
			check('the letter pairs decide what is offered', !pairs[0] && pairs[1] && pairs[2] === 'ܫܢ', JSON.stringify(pairs));

			await page.evaluate(() => { $('.uw-word').last().find('[data-uw-ok]').trigger('click'); });
			const kept = await page.evaluate(async () => { await save(); await loadProjects(); openProject(projects.find(x => x.id === 'words-test')); view = 'transcribe'; blockMode.WORK = 'edit'; render(); return { done: $('#uwDone summary').text(), left: $('#unknownWords > .uw-list .uw-word').length, list: P.wordList.words }; });
			check('a checked word and the list are kept with the project', kept.done === 'Checked (1)' && kept.left === 1 && kept.list === 4, JSON.stringify(kept));

			const fixed = await page.evaluate(async () => {
				const t = $('.block[data-block="WORK"] textarea.code')[0]; t.value = t.value.replace('ܕܫܘܼܗܪܵܐ', 'ܕܢܘܼܗܪܵܐ'); $(t).trigger('input');
				await new Promise(r => setTimeout(r, 600));
				const c = lastCycle('transcribe'), q = JSON.stringify(previousFor(c)) + $('#promptPreview').text();
				return { left: $('#unknownWords > .uw-list .uw-word').length, msg: c.checks.find(x => x.code === 'unknown_word').msg, told: /unknown_word|Trial list|311/.test(q) };
			});
			check('correcting the word clears it, and the model is told nothing', fixed.left === 0 && /^1 of 4/.test(fixed.msg) && !fixed.told, JSON.stringify(fixed));
			if (process.env.SHOT) { await page.evaluate(() => document.getElementById('unknownWords').scrollIntoView()); await page.screenshot({ path: 'scratch/uw1.png' }); await page.setViewport({ width: 390, height: 800 }); await page.evaluate(() => document.getElementById('unknownWords').scrollIntoView()); await page.screenshot({ path: 'scratch/uw2.png' }); console.log('OVERFLOW', await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await page.setViewport({ width: 1280, height: 900 }); }
		} finally {
			await page.evaluate(async b => {
				await Store.del('words-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				if (b.mode) blockMode.WORK = b.mode; else delete blockMode.WORK;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
