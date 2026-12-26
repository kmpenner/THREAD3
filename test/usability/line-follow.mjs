/* Line boxes: sloping lines found and drawn as they run, an area drawn by hand, a line bent, level crops saved, and a count that disagrees with the text. */
export const blocks = [
	{ name: 'line boxes: sloping lines, text area, bend, crops', run: async ({ page, check }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		const pause = ms => new Promise(r => setTimeout(r, ms));
		try {
			await page.evaluate(async () => {
				const cv = document.createElement('canvas'); cv.width = 900; cv.height = 700; const x = cv.getContext('2d');
				x.fillStyle = '#eee'; x.fillRect(0, 0, 900, 700); x.fillStyle = '#222';
				for (let i = 0; i < 10; i++) for (let k = 0; k < 75; k++) if (k % 7 !== 6) x.fillRect(100 + k * 9, 90 + i * 45 + k * .6 - (k % 5 ? 8 : 14), 4, k % 5 ? 16 : 22);
				const p = T3ED.newProject({ title: 'Follow', witness: 'W', section: 'S' }); p.id = 'follow-test';
				p.materials = [{ id: 'M1', kind: 'image', label: 'page', images: [{ name: '1.png', url: cv.toDataURL('image/png') }] }];
				p.phases.transcribe.status = 'approved'; p.phases.transcribe.approved = { WORK: '<ab>' + Array.from({ length: 10 }, (_, i) => '<lb n="' + (i + 1) + '"/>aaa').join('') + '</ab>' };
				p.current = 'transcribe'; await Store.put(p); await loadProjects();
				openProject(projects.find(x => x.id === 'follow-test')); view = 'transcribe'; render();
				document.querySelector('details[data-fold="layout:boxes"]').open = true;
			});
			await pause(500);
			const state = () => page.evaluate(() => { const c = Boxes._state().data.columns; return { lines: c.map(x => x.lines.length), bent: document.querySelectorAll('.t3b-bent polygon').length, slope: c[0] && c[0].lines[0] && c[0].lines[0][4] ? T3ED.lineYAt(c[0].lines[0], 750) - T3ED.lineYAt(c[0].lines[0], 120) : null, msg: document.getElementById('t3bMsg').textContent }; });
			await page.evaluate(() => document.getElementById('t3bFind').click());
			let s = await state();
			check('Line boxes: sloping lines are found, drawn as they run, and counted against the text', s.lines[0] === 10 && s.bent === 10 && Math.abs(s.slope - 42) < 8 && /has the same/.test(s.msg), JSON.stringify(s));
			// a bend, by its right-hand handle; then save
			const bend = await page.evaluate(() => {
				const el = document.querySelector('.t3b-line'), h = el.querySelector('[data-bend="2"]'), y0 = T3ED.lineYAt(Boxes._state().data.columns[0].lines[0], 775), left0 = T3ED.lineYAt(Boxes._state().data.columns[0].lines[0], 100);
				el.setPointerCapture = () => {};
				const ev = (t, on, y) => on.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, clientX: 0, clientY: y }));
				ev('pointerdown', h, 100); ev('pointermove', el, 105); ev('pointerup', el, 105);
				const l = Boxes._state().data.columns[0].lines[0];
				return { right: (T3ED.lineYAt(l, 775) - y0) * Boxes._state().scale, left: T3ED.lineYAt(l, 100) - left0 };
			});
			check('Line boxes: a round handle bends its end of the line and leaves the other', bend.right > 3.5 && bend.right < 5.5 && Math.abs(bend.left) < 1, JSON.stringify(bend));
			await page.evaluate(() => { document.getElementById('t3bFind').click(); document.getElementById('t3bSave').click(); });
			const crop = await page.evaluate(async () => {
				const c = P.lineBoxes['M1/1.png'].crops, im = new Image(); await new Promise(r => { im.onload = r; im.src = c[4].url; });
				const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const x = cv.getContext('2d'); x.drawImage(im, 0, 0);
				// the middle of the ink in the left and right fifths: level if they agree
				const mid = (a, b) => { const d = x.getImageData(a, 0, b - a, im.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 110) { s += Math.floor(i / 4 / (b - a)); n++; } return n ? s / n : -1; };
				return { n: c.length, h: im.height, l: mid(0, im.width / 5 | 0), r: mid(im.width * 4 / 5 | 0, im.width) };
			});
			check('Line boxes: the crop of a sloping line is level and holds that line alone', crop.n === 10 && crop.h < 70 && crop.l > 0 && Math.abs(crop.l - crop.r) < 5, JSON.stringify(crop));
			// an area drawn round the first lines only: the count then disagrees, and the crops are held back
			await page.evaluate(() => {
				document.getElementById('t3bArea').click();
				const a = document.querySelector('.t3b-area'), r = a.getBoundingClientRect(), k = Boxes._state().scale; a.setPointerCapture = () => {};
				const ev = (t, x, y) => a.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, clientX: r.left + x * k, clientY: r.top + y * k }));
				ev('pointerdown', 80, 60); ev('pointermove', 800, 340); ev('pointerup', 800, 340);
				document.getElementById('t3bFind').click(); document.getElementById('t3bSave').click();
			});
			s = await state();
			const held = await page.evaluate(() => ({ crop: T3ED.cropFor(P, '', '1'), drawn: Boxes._state().data.columns[0].drawn }));
			check('Line boxes: lines are looked for only in the area drawn, and crops are held back when the counts differ', s.lines.length === 1 && s.lines[0] < 9 && held.drawn && held.crop === '' && /no crop is used/.test(s.msg), JSON.stringify([s, held]));
		} finally {
			await page.evaluate(async b => {
				await Store.del('follow-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
