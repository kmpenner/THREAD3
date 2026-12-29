/* The sign list in Transcribe, and the columns a draft is sent: the prompt the model gets, with the model stubbed. */
export const blocks = [
	{ name: 'sign list and columns: propose, save, sent with the draft', run: async ({ page, check }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		try {
			await page.evaluate(async () => {
				const cv = document.createElement('canvas'); cv.width = 800; cv.height = 500;
				const x = cv.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 800, 500); x.fillStyle = '#222';
				for (const x0 of [60, 440]) for (let i = 0; i < 5; i++) for (let k = 0; k < 30; k++) x.fillRect(x0 + k * 10, 60 + i * 80, 6, 30);
				const url = cv.toDataURL('image/png'), work = '<div type="edition" subtype="diplomatic" xml:lang="la"><pb n="1r"/><ab><lb n="1"/>corpꝰ fuiſſe</ab><pb n="1v"/><ab><lb n="1"/>fuisse</ab></div>';
				const p = T3ED.newProject({ title: 'Signs', witness: 'W', section: 'S' }); p.id = 'signs-test';
				p.materials = [{ id: 'R1', kind: 'images', name: 'pages', images: [{ name: '1r.png', url }] }];
				p.lineBoxes = { 'R1/1r.png': { width: 800, height: 500, columns: [60, 440].map(a => ({ box: [a, 60, a + 300, 410], lines: [0, 1, 2, 3, 4].map(i => [a, 60 + i * 80, a + 300, 90 + i * 80]) })) } };
				T3ED.STAGES.forEach(s => { p.phases[s].status = T3ED.STAGES.indexOf(s) < T3ED.STAGES.indexOf('transcribe') ? 'skipped' : 'pending'; });
				p.phases.transcribe = Object.assign(p.phases.transcribe, { status: 'active', cycles: [{ n: 1, guidance: '', response: '=== WORK ===\n' + work, blocks: { WORK: work }, curated: { WORK: work }, checks: [], feedback: '', model: 'test' }] });
				p.current = 'transcribe'; await Store.put(p); await loadProjects();
				openProject(projects.find(x => x.id === 'signs-test')); view = 'transcribe'; render();
				document.getElementById('signList').open = true;
			});
			await page.click('#signPropose');
			const prop = await page.evaluate(() => ({ text: $('#signText').val(), choices: $('#signChoices li').text(), saved: !!P.signList }));
			check('Sign list: a proposal lists the signs and what pages write in two ways, unsaved', /write ꝰ, as in corpꝰ/.test(prop.text) && /never on 1v/.test(prop.choices) && !prop.saved, JSON.stringify(prop));
			await page.evaluate(() => $('#signText').val('- us: write ꝰ here').trigger('input'));
			await page.click('#signSave');
			const kept = await page.evaluate(async () => { await loadProjects(); openProject(projects.find(x => x.id === 'signs-test')); view = 'transcribe'; render(); return { list: P.signList && P.signList.text, sum: $('#signList summary').text(), box: $('#signText').val() }; });
			check('Sign list: saved with the project', kept.list === '- us: write ꝰ here' && /set 20/.test(kept.sum) && kept.box === kept.list, JSON.stringify(kept));
			// the glyph table: filled from the list, saved, in the TEI and not in the text
			const covered = [], press = async sel => {
				// as a person would, with the button in the middle of the window, clear of the bars and messages at its edges
				const on = await page.evaluate(q => { const e = document.querySelector(q); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === e ? '' : q + ' is under ' + (h && (h.id || h.className || h.tagName)); }, sel);
				if (on) covered.push(on);
				await page.click(sel);
			};
			await page.evaluate(() => { document.getElementById('signList').open = true; $('#signText').val('- a raised 9 (us): write ꝰ, as in corpꝰ.\n- long s: write ſ').trigger('input'); });
			await press('#glyphFill');
			const filled = await page.evaluate(() => ({ rows: $('#glyphTable tbody tr').map(function() { return $(this).find('input').map(function() { return this.value; }).get().join('|'); }).get(), saved: !!P.glyphs, list: $('#signText').val() }));
			await press('#glyphAdd');
			await page.type('#glyphTable tbody tr:last-child input[data-k=char]', 'q');
			await press('#glyphSave');
			const refused = await page.evaluate(() => !P.glyphs && $('#glyphTable tbody tr').length === 2);
			await press('#glyphTable tbody tr:last-child .glyphDel');
			await press('#glyphSave');
			const glyph = await page.evaluate(async () => {
				const w = '<div type="edition" xml:lang="la"><ab><lb n="1"/><abbr>corpꝰ</abbr></ab></div>';
				await loadProjects(); openProject(projects.find(x => x.id === 'signs-test')); view = 'transcribe'; render();
				const wide = document.getElementById('glyphTable').getBoundingClientRect().width > 200;
				return { tei: T3ED.phaseTEI(P, 'transcribe', w), work: P.phases.transcribe.cycles[0].curated.WORK, wide };
			});
			check('Sign list: signs are described in the TEI header and marked in the TEI, not in the text',
				filled.rows.join() === 'ꝰ|us|a raised 9 (us)' && !filled.saved && /long s/.test(filled.list) && refused && glyph.wide
				&& /<glyph xml:id="g-us">/.test(glyph.tei) && /corp<g ref="#g-us">ꝰ<\/g><\/abbr>/.test(glyph.tei) && !/<g\b/.test(glyph.work), JSON.stringify({ covered, filled, refused, glyph }));
			await page.evaluate(() => { T3ED.setGlyphs(P, []); T3ED.setSignList(P, '- us: write ꝰ here'); render(); });
			const sent = await page.evaluate(async () => {
				const pr = T3ED.buildPrompt(P, 'transcribe', SKILL, { page: T3ED.pages(P, 'transcribe')[0] }), out = await pageStrips('transcribe')(pr);
				const size = u => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = u; });
				const im = out.parts.filter(x => x.type === 'image_url'), caps = out.parts.filter(x => /^\[column/.test(x.text || '')).map(x => x.text);
				// red numbers in the white margin
				const i = new Image(); await new Promise(r => { i.onload = r; i.src = im[1].image_url.url; });
				const c = document.createElement('canvas'); c.width = 70; c.height = i.naturalHeight; const cx = c.getContext('2d'); cx.drawImage(i, 0, 0);
				const d = cx.getImageData(0, 0, 70, c.height).data; let red = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 150 && d[k + 1] < 80 && d[k + 2] < 80) red++;
				P.strips = false; const off = (await pageStrips('transcribe')(pr)).parts.length === pr.parts.length; delete P.strips;
				const other = (await pageStrips('layout')(pr)).parts.length === pr.parts.length;
				return { n: im.length, caps, size: await size(im[1].image_url.url), red, off, other, list: JSON.stringify(out.parts).includes('write ꝰ here') };
			});
			check('Columns: the page is followed by its columns, enlarged and numbered, and the sign list goes with them',
				sent.n === 3 && sent.caps.join() === '[column 1 of 2, lines 1 to 5],[column 2 of 2, lines 1 to 5]' && sent.size[0] > 600 && sent.red > 200 && sent.off && sent.other && sent.list, JSON.stringify(sent));
		} finally {
			await page.evaluate(async b => {
				await Store.del('signs-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
