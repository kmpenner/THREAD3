/* Settle readings in Reread: marking the lines, cards with the page image, a proposed reading, another reading, can't tell, undo. */
export const blocks = [
	{ name: 'settle readings: cards, choose, own reading, unsure, undo', run: async ({ page, check }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		try {
			await page.evaluate(async () => {
				const w = l2 => '<div type="edition" xml:lang="he"><pb n="1"/><ab>\n<lb n="1"/>באו בני ' + l2 + ' ליטול\n<lb n="2"/>היה <unclear>גנות</unclear> שם\n<lb n="3"/>ויהי אחד מהם</ab></div>';
				const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 2000; const x = cv.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 1600, 2000); x.fillStyle = '#222'; x.font = '60px serif'; x.fillText('באו בני בנימן ליטול', 1500, 60);
				const p = T3ED.newProject({ title: 'Settle', witness: 'W', section: 'S' }); p.id = 'settle-test';
				T3ED.STAGES.forEach(s => { p.phases[s].status = T3ED.STAGES.indexOf(s) < T3ED.STAGES.indexOf('reread') ? 'skipped' : 'pending'; });
				p.phases.transcribe = Object.assign(p.phases.transcribe, { status: 'approved', approved: { WORK: w('בנימין') } });
				p.phases.reread = Object.assign(p.phases.reread, { status: 'active', cycles: [{ n: 1, guidance: '', response: 'x', blocks: { WORK: w('בנימין'), DECISIONS: '' }, curated: { WORK: w('בנימין'), DECISIONS: '' }, independent: '=== WORK ===\n' + w('בנימן').replace('אחד', 'אחר'), checks: [], feedback: '', model: 'test' }] });
				p.materials = [{ id: 'M1', kind: 'image', label: 'page', images: [{ name: '1.png', url: cv.toDataURL('image/png') }] }];
				p.current = 'reread'; await Store.put(p); await loadProjects();
				openProject(projects.find(x => x.id === 'settle-test')); view = 'reread'; render();
			});
			await new Promise(r => setTimeout(r, 300));
			const s = await page.evaluate(() => ({ cards: document.querySelectorAll('.st-card').length, wins: document.querySelectorAll('.st-win').length, text: document.querySelector('.st-list').innerText }));
			check('Settle readings: one card per doubtful place, and it does not say whose reading is whose', s.cards === 3 && s.wins === 0 && !/blind|transcription/i.test(s.text), JSON.stringify(s));
			await page.evaluate(() => document.querySelector('[data-st-mark]').click());
			await new Promise(r => setTimeout(r, 200));
			const step = await page.evaluate(() => {
				const at = (x, y) => { const e = document.getElementById('stPage'), r = e.querySelector('img').getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height })); };
				at(.9, .1); const t = document.getElementById('stStep').innerText; at(.1, .1); at(.9, .2); at(.1, .2); return t;
			});
			await new Promise(r => setTimeout(r, 300));
			const m = await page.evaluate(() => ({ pts: Object.values(P.linePoints || {}).map(x => x.points.length), wins: document.querySelectorAll('.st-big').length, scroll: [document.querySelector('.st-win').scrollLeft, document.querySelectorAll('.st-win')[1].scrollTop] }));
			check('Settle readings: four clicks mark the lines, and each card shows the page at its place', /the end of the first line.*2 of 4/.test(step) && m.pts[0] === 4 && m.wins === 3 && m.scroll[0] > 0 && m.scroll[1] > 0, JSON.stringify([step, m]));
			const state = () => page.evaluate(() => { const c = lastCycle('reread'); return { w: c.curated.WORK, d: c.curated.DECISIONS, open: document.querySelectorAll('.st-card').length, done: (document.querySelector('.st-done') || {}).textContent || '' }; });
			await page.evaluate(() => { [...document.querySelectorAll('.st-card')[0].querySelectorAll('[data-st-pick]')].find(b => b.textContent === 'בנימן').click(); });
			let r = await state();
			check('Settle readings: a choice goes into the text and DECISIONS, and then says whose it was', r.w.includes('בני בנימן ליטול') && /the editor read “בנימן”/.test(r.d) && r.open === 2 && /blind reading/.test(r.done), JSON.stringify(r));
			await page.evaluate(() => { const c = document.querySelectorAll('.st-card')[0]; c.querySelector('input').value = 'גגות'; c.querySelector('[data-st-own]').click(); });
			await page.evaluate(() => document.querySelector('.st-card [data-st-unsure]').click());
			r = await state();
			check('Settle readings: another reading, and can’t tell', r.w.includes('היה גגות שם') && r.w.includes('<unclear>אחד</unclear>') && r.open === 0, JSON.stringify(r));
			await page.evaluate(() => document.querySelector('[data-st-undo]').click());
			r = await state();
			check('Settle readings: undo puts the text and the card back', r.w.includes('בני בנימין ליטול') && !/בנימן/.test(r.d) && r.open === 1, JSON.stringify(r));
		} finally {
			await page.evaluate(async b => {
				await Store.del('settle-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
