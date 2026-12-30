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
	} },
	{ name: 'line boxes: zoom, undo, split, join', run: async ({ page, check }) => {
		const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
		const pause = ms => new Promise(r => setTimeout(r, ms));
		try {
			await page.evaluate(async () => {
				const cv = document.createElement('canvas'); cv.width = 900; cv.height = 600; const x = cv.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 900, 600);
				const p = T3ED.newProject({ title: 'Tools', witness: 'W', section: 'S' }); p.id = 'line-tools-test';
				p.materials = [{ id: 'M1', kind: 'image', label: 'page', images: [{ name: '1.png', url: cv.toDataURL('image/png') }] }];
				p.lineBoxes = { 'M1/1.png': { width: 900, height: 600, columns: [{ box: [50, 50, 420, 550], lines: [[60, 100, 840, 130], [60, 200, 400, 230]] }, { box: [480, 50, 850, 550], lines: [[490, 300, 840, 330]] }] } };
				p.phases.transcribe.status = 'approved'; p.phases.transcribe.approved = { WORK: '<ab><lb n="1"/>aaa<lb n="2"/>bbb<cb/><lb n="3"/>ccc</ab>' };
				p.current = 'transcribe'; await Store.put(p); await loadProjects();
				openProject(projects.find(q => q.id === 'line-tools-test')); view = 'transcribe'; render();
				document.querySelector('details[data-fold="layout:boxes"]').open = true;
			});
			await pause(500);
			const lines = () => page.evaluate(() => Boxes._state().data.columns.map(c => c.lines.map(l => l.slice(0, 4).map(Math.round))));
			const press = id => page.evaluate(i => document.getElementById(i).click(), id);
			// a point of the page image, in the window; the stage is brought into view first
			const at = (x, y) => page.evaluate((x, y) => {
				const s = document.getElementById('t3bStage'), k = Boxes._state().scale; let r = s.getBoundingClientRect();
				window.scrollBy(0, r.top + y * k - innerHeight / 2);
				const v = document.getElementById('t3bView'); v.scrollLeft = x * k - v.clientWidth / 2;
				document.querySelectorAll('*').forEach(e => { if (e !== document.documentElement && e.contains(s) && e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { r = s.getBoundingClientRect(); e.scrollTop += r.top + y * k - innerHeight / 2; } });
				r = s.getBoundingClientRect(); const X = r.left + x * k, Y = r.top + y * k, h = document.elementFromPoint(X, Y);
				return { x: X, y: Y, hit: !!h && s.contains(h) };
			}, x, y);
			const click = async (x, y) => { const p = await at(x, y); await page.mouse.click(p.x, p.y); return p.hit; };
			const keys = async (...k) => { for (const q of k.slice(0, -1)) await page.keyboard.down(q); await page.keyboard.press(k[k.length - 1]); for (const q of k.slice(0, -1)) await page.keyboard.up(q); };
			const first = JSON.stringify(await lines());

			await press('t3bSplit');
			const hit = await click(450, 115); await page.keyboard.press('Escape');
			let l = await lines();
			check('Line boxes: Split line cuts where it is clicked, and the far half goes to its own column', hit && l[0].length === 2 && l[1].length === 2 && Math.abs(l[0][0][2] - 450) <= 2 && l[1][0][0] === l[0][0][2] && l[1][0][2] === 840, JSON.stringify([hit, l]));
			const off = await page.evaluate(() => [Boxes._state().tool, document.getElementById('t3bSplit').getAttribute('aria-pressed')]);
			check('Line boxes: Esc leaves the tool', !off[0] && off[1] === 'false', JSON.stringify(off));

			await press('t3bJoin'); await click(200, 115); await click(700, 115); await page.keyboard.press('Escape');
			l = await lines();
			check('Line boxes: Join lines makes the halves one line again', JSON.stringify(l) === first, JSON.stringify(l));

			await click(200, 215);
			const steps = await page.evaluate(() => Boxes._state().undo.length);
			await keys('Control', 'z'); const cut = await lines(); await keys('Control', 'z'); const whole = await lines();
			await keys('Control', 'Shift', 'Z'); const again = await lines();
			check('Line boxes: undo and redo step through the changes, and a click alone is not one', steps === 2 && cut[1].length === 2 && JSON.stringify(whole) === first && JSON.stringify(again) === JSON.stringify(cut), JSON.stringify({ steps, cut, whole, again }));
			await press('t3bUndo'); await press('t3bClear'); await press('t3bUndo');
			check('Line boxes: Clear can be undone', JSON.stringify(await lines()) === first, JSON.stringify(await lines()));

			const scale = () => page.evaluate(() => Boxes._state().scale), k0 = await scale();
			await press('t3bIn'); await press('t3bIn'); const k2 = await scale();
			const p = await at(200, 215); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x, p.y + 10 * k2, { steps: 4 }); await page.mouse.up();
			l = await lines();
			check('Line boxes: zoomed in, a drag moves a line by the right amount on the page', Math.abs(k2 / k0 - 2) < .1 && p.hit && Math.abs(l[0][1][1] - 210) <= 1 && l[0][1][0] === 60, JSON.stringify([k0, k2, p, l]));
			// the wheel zooms about the pointer
			const q = await at(300, 215), under = () => page.evaluate(q => { const r = document.getElementById('t3bStage').getBoundingClientRect(), k = Boxes._state().scale; return [(q.x - r.left) / k, (q.y - r.top) / k]; }, q);
			await page.mouse.move(q.x, q.y); const u0 = await under();
			await page.keyboard.down('Control'); await page.mouse.wheel({ deltaY: -100 }); await page.keyboard.up('Control'); await pause(100);
			const u1 = await under(), k3 = await scale();
			check('Line boxes: Ctrl and the wheel zoom about the pointer', k3 > k2 * 1.3 && Math.abs(u1[0] - u0[0]) < 6 && Math.abs(u1[1] - u0[1]) < 6, JSON.stringify([k2, k3, u0, u1]));
			if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
			await press('t3bOut'); await press('t3bOut'); await press('t3bOut'); await press('t3bSave');
			const saved = await page.evaluate(() => { const r = P.lineBoxes['M1/1.png']; return { n: r.crops.length, extra: Object.keys(r).sort().join() }; });
			check('Line boxes: the saved record holds the edited lines and no history', saved.n === 3 && !/undo|redo|tool/.test(saved.extra), JSON.stringify(saved));
			// a model's own boxes are marked as such until something is moved, also when the page is opened again
			const asked = await page.evaluate(async () => {
				const real = T3LLM.complete, out = [], save = () => { document.getElementById('t3bSave').click(); out.push(P.lineBoxes['M1/1.png'].asked === true); };
				const settle = () => new Promise(r => setTimeout(r, 300));
				T3LLM.complete = () => Promise.resolve({ text: '[{"col":1,"line":1,"box_2d":[100,100,150,900]},{"col":1,"line":2,"box_2d":[200,100,250,900]}]' });
				try {
					document.getElementById('t3bAsk').click(); await settle(); save();
					$('#t3bImg').trigger('change'); await settle(); save();
					Boxes._state().sel = { col: 0, line: 1 }; document.getElementById('t3bDel').click(); save();
				} finally { T3LLM.complete = real; }
				return out;
			});
			check('Line boxes: a model\'s boxes are marked as its own until one is changed', asked.join() === 'true,true,false', JSON.stringify(asked));
		} finally {
			await page.evaluate(async b => {
				await Store.del('line-tools-test'); await loadProjects();
				if (b.hash) location.hash = b.hash;
				openProject(projects.find(p => p.id === b.id) || null); view = b.view; sideTab = b.side; render();
			}, before);
		}
	} }
];
