/* An imported draft checked line by line: the button, what is sent, the changed lines beside the image, put back, stop and failure. */
export const blocks = [
	{ name: 'line-by-line check of an imported draft', run: async ({ page, check }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		try {
			await page.evaluate(async () => {
				const cv = document.createElement('canvas'); cv.width = 1000; cv.height = 600; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 600); x.strokeStyle = '#000'; x.lineWidth = 6;
				let ls = '';
				['una prima linea', 'secunda liuea hic', 'tertia quoque est'].forEach((t, i) => { const y = 100 + 100 * i; x.beginPath(); x.moveTo(100, y); x.lineTo(900, y + 60); x.stroke(); ls += `<TextLine id="l${i}"><Coords points="100,${y - 40} 900,${y + 20} 900,${y + 80} 100,${y + 20}"/><Baseline points="100,${y} 900,${y + 60}"/><TextEquiv><Unicode>${t}</Unicode></TextEquiv></TextLine>`; });
				const p = T3ED.newProject({ title: 'Check', witness: 'W', section: 'S', language: 'Latin' }); p.id = 'draft-check-test';
				p.materials = [{ id: 'M1', kind: 'image', label: 'page', images: [{ name: '1.png', url: cv.toDataURL('image/png') }] }];
				T3ED.importTEI(p, `<PcGts><Page imageFilename="1.png" imageWidth="1000" imageHeight="600"><TextRegion id="r">${ls}</TextRegion></Page></PcGts>`, { file: 'kraken.xml' });
				await Store.put(p); await loadProjects();
				window._dc = { ready: T3LLM.ready, complete: T3LLM.complete, asked: null }; T3LLM.ready = () => true;
				openProject(projects.find(q => q.id === 'draft-check-test')); view = 'transcribe'; render();
			});
			const s = await page.evaluate(() => (document.getElementById('draftCheck') || {}).innerText || '');
			check('Line check: an imported text with its layout offers it, with the number of lines and calls', /3 lines, 1 call/.test(s), s);
			await page.evaluate(() => { T3LLM.complete = async () => ({ text: 'Sorry, I cannot.' }); document.getElementById('draftCheckGo').click(); });
			await page.waitForFunction(() => /No check made/.test(document.body.innerText) && document.getElementById('draftCheckGo'), { timeout: 8000 });
			check('Line check: a reply in another form changes nothing', await page.evaluate(() => P.phases.transcribe.status === 'approved' && !P.phases.transcribe.cycles.length));
			await page.evaluate(() => { T3LLM.complete = async (q, o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(new Error('aborted'))); }); document.getElementById('draftCheckGo').click(); });
			await page.waitForFunction(() => document.getElementById('draftCheckStop'), { timeout: 8000 });
			await new Promise(r => setTimeout(r, 400));
			await page.evaluate(() => document.getElementById('draftCheckStop').click());
			await page.waitForFunction(() => document.getElementById('draftCheckGo'), { timeout: 8000 });
			check('Line check: Stop leaves the text as it was', await page.evaluate(() => P.phases.transcribe.status === 'approved'));
			await page.evaluate(() => { T3LLM.complete = async q => { window._dc.asked = q; return { text: '2\tsecunda linea hic\n3\ttertia quoqve est', model: 'test/seer', usage: { cost: .01 } }; }; document.getElementById('draftCheckGo').click(); });
			await page.waitForFunction(() => document.querySelectorAll('#draftCheckList [data-dc-pic][src]').length === 2, { timeout: 8000 });
			const r = await page.evaluate(async () => {
				const q = window._dc.asked, url = q.parts.find(p => p.type === 'image_url').image_url.url, im = new Image(); im.src = url; await im.decode();
				const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
				const at = px => { const d = x.getImageData(px, 0, 1, 100).data; let t = 0, n = 0; for (let i = 0; i < 100; i++) if (d[4 * i] < 90) { t += i; n++; } return t / n; };
				const cy = lastCycle('transcribe');
				return { slope: Math.abs(at(250) - at(c.width - 250)), draft: q.parts[q.parts.length - 1].text, status: P.phases.transcribe.status, mode: mode('transcribe'), work: cy.curated.WORK, cost: cy.usage && cy.usage.cost, list: document.getElementById('draftCheckList').innerText, wide: document.getElementById('draftCheckList').scrollWidth <= document.getElementById('draftCheckList').clientWidth + 1 };
			});
			check('Line check: the model gets level, numbered lines beside the draft', r.slope < 3 && /2\tsecunda liuea hic/.test(r.draft), JSON.stringify([r.slope, r.draft]));
			check('Line check: the changes are a draft to go through, each beside its image, and not approved', r.status === 'active' && r.mode === 'curate' && /linea hic/.test(r.work) && r.cost === .01 && /2 of 3 lines/i.test(r.list) && r.wide, JSON.stringify(r));
			await page.evaluate(() => document.querySelector('[data-dc-undo="1"]').click());
			const u = await page.evaluate(() => ({ w: lastCycle('transcribe').curated.WORK, t: document.getElementById('draftCheckList').innerText, pics: document.querySelectorAll('#draftCheckList [data-dc-pic][src]').length }));
			check('Line check: a change can be put back, and the others stay', /quoque est/.test(u.w) && /linea hic/.test(u.w) && /Put back as it was/.test(u.t) && /1 of 3 lines/i.test(u.t) && u.pics === 2, JSON.stringify(u));
		} finally {
			await page.evaluate(async b => {
				if (window._dc) { T3LLM.ready = window._dc.ready; T3LLM.complete = window._dc.complete; delete window._dc; }
				await Store.del('draft-check-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
