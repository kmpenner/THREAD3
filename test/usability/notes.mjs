/* A reader's notes on the published page: private until shared, kept across a reload and a new version of the text. */
export const blocks = [
	{ name: 'reader notes: write, reload, share, and a changed text', run: async ({ page, check, browser }) => {
		const html = await page.evaluate(async () => {
			const p = T3ED.upgrade(await (await fetch('../../data/sample/marchalianus-p175.json')).json());
			p.suggestTo = 'me/ed';
			return T3PUB.html(T3ED.publication(p).xml, { project: p });
		});
		const cx = await browser.createBrowserContext(), pg = await cx.newPage(), errs = [], sent = [];
		let body = html;
		try {
			pg.on('pageerror', e => errs.push(e.message));
			await pg.setRequestInterception(true);
			pg.on('request', r => { const u = new URL(r.url()); if (u.protocol === 'data:' || u.protocol === 'blob:') return r.continue(); if (u.hostname === 'edition.test') return r.respond({ contentType: 'text/html; charset=utf-8', body }); sent.push(r.method() + ' ' + u.href + (r.postData() || '')); r.abort(); });
			await pg.evaluateOnNewDocument(() => {
				window.confirm = () => true;
				const click = HTMLAnchorElement.prototype.click;
				HTMLAnchorElement.prototype.click = function() { if (this.target === '_blank') window._url = this.href; else if (this.download) window._file = fetch(this.href).then(r => r.text()); else click.call(this); };
				Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window._copied = t; return Promise.resolve(); } } });
			});
			const load = async () => { await pg.goto('http://edition.test/isa/', { waitUntil: 'domcontentloaded' }); await pg.bringToFront(); };
			await load();
			// select a word of 1:17 as a reader would
			const pick = (id, word, layer = 'self') => pg.evaluate((id, word, layer) => {
				let v = document.getElementById(id); if (layer === 'trans') v = v.nextElementSibling;
				const w = document.createTreeWalker(v, NodeFilter.SHOW_TEXT); let n;
				while ((n = w.nextNode())) if (n.data.includes(word)) { const i = n.data.indexOf(word); v.scrollIntoView({ block: 'center' }); getSelection().setBaseAndExtent(n, i, n, i + word.length); return true; }
				return false;
			}, id, word, layer);
			const found = await pick('vIsa.1.17', 'μάθετε');
			await pg.waitForSelector('#t3NoteAdd:not([hidden])', { timeout: 3000 });
			await pg.click('#t3NoteAdd');
			await pg.click('#t3NoteForm button[type=submit]');
			const empty = await pg.$eval('#t3NoteForm [role=alert]', e => e.textContent);
			await pg.type('#t3NoteText', 'private-thought <b>x</b>');
			await pg.click('#t3NoteForm button[type=submit]');
			const state = () => pg.evaluate(() => ({ open: document.getElementById('t3NotesOpen').textContent, list: document.querySelector('#t3Notes ol').textContent, html: document.querySelectorAll('#t3Notes ol b').length, marks: CSS.highlights ? [...CSS.highlights.get('t3-notes')].map(r => r.toString()) : [], badges: [...document.querySelectorAll('.t3-nb')].map(b => b.closest('.v').id || b.closest('.v').className) }));
			const wrote = await state();
			check('a reader selects words and adds a note to them', found && /Write something/.test(empty) && wrote.open === 'My notes (1)' && wrote.marks.join() === 'μάθετε' && wrote.badges.join() === 'vIsa.1.17' && /private-thought <b>x<\/b>/.test(wrote.list) && !wrote.html, JSON.stringify([found, empty, wrote]));
			await load();
			const again = await state();
			check('the note survives a reload, and nothing about it was sent', again.open === 'My notes (1)' && again.marks.join() === 'μάθετε' && !sent.some(s => /private-thought/.test(decodeURIComponent(s))), JSON.stringify([again, sent]));

			await pg.click('#t3NotesOpen'); await pg.click('#t3NoteNew');
			await pg.select('#t3NoteRow', 'vIsa.1.18'); await pg.type('#t3NoteText', 'whole verse'); await pg.click('#t3NoteForm button[type=submit]');
			await pg.click('#t3NotesSave');
			const file = await pg.evaluate(() => window._file);
			const kept = await pg.evaluate(t => {
				const f = document.querySelector('.t3-file input'), d = new DataTransfer();
				[...document.querySelectorAll('#t3Notes li button')].filter(b => b.textContent === 'Delete').forEach(() => document.querySelector('#t3Notes li button:last-child').click());
				const gone = document.getElementById('t3NotesOpen').textContent;
				d.items.add(new File([t], 'n.json')); f.files = d.files; f.dispatchEvent(new Event('change'));
				return gone;
			}, file);
			await pg.waitForFunction(() => /2 notes added/.test(document.getElementById('t3NotesSay').textContent), { timeout: 3000 });
			check('notes are deleted, and come back from the downloaded file', kept === 'My notes' && (await state()).open === 'My notes (2)' && (await page.evaluate(t => T3ED.isWebAnnotations(t) && /μάθετε/.test(T3ED.readWebAnnotations(t).commentary), file)), kept);

			const share = async id => { await pg.evaluate(() => [...document.querySelectorAll('#t3Notes li button')].find(b => b.textContent === 'Share…').click()); await pg.type('#t3ShareName', 'Mary'); await pg.click(id); await pg.waitForFunction(() => !document.getElementById('t3Share').open, { timeout: 3000 }); return new URL(await pg.evaluate(() => window._url)); };
			const gh = await share('#t3ShareEditor');
			const s = await page.evaluate(b => T3ED.readSuggestion({ number: 4, body: b, user: { login: 'mary-r' } }), gh.searchParams.get('body'));
			check('sharing with the editor opens an issue THREAD3 reads as information', gh.pathname === '/me/ed/issues/new' && s && s.kind === 'information' && s.name === 'Mary' && /Isa\.1\.17/.test(s.place) && /“μάθετε”\s+private-thought/.test(s.text), JSON.stringify([gh.href, s]));
			const hy = await share('#t3ShareHyp');
			const copied = await pg.evaluate(() => window._copied);
			check('sharing on Hypothes.is copies the note and opens the page there, with no note in the address', hy.host === 'hyp.is' && hy.searchParams.get('url') === 'http://edition.test/isa/' && /private-thought/.test(copied) && !/private/.test(hy.href) && /Opened for sharing/.test((await state()).list), hy.href);

			// the editor publishes a new version: the marked word is gone
			body = html.replace(/μάθετε/g, 'μάθεται'); await load();
			const lost = await state();
			check('when the marked words change, the note stays with its passage and says so', /words you marked have changed/.test(lost.list) && lost.badges.includes('vIsa.1.17') && !lost.marks.length, JSON.stringify(lost));
			await pg.setViewport({ width: 390, height: 800 }); await pg.click('#t3NotesOpen');
			check('the notes fit a phone', await pg.evaluate(() => document.getElementById('t3Notes').getBoundingClientRect().right <= innerWidth && document.getElementById('t3Notes').scrollWidth <= document.getElementById('t3Notes').clientWidth + 1));
			if (process.env.SHOT) { body = html; await load(); await pg.click('#t3NotesOpen'); await pg.screenshot({ path: 'scratch/n390.png' }); await pg.setViewport({ width: 1100, height: 1000 }); await pg.evaluate(() => document.getElementById('t3Notes').scrollIntoView()); await pg.screenshot({ path: 'scratch/n1100.png' }); await pg.evaluate(() => [...document.querySelectorAll('#t3Notes li button')].find(b => b.textContent === 'Share…').click()); await pg.screenshot({ path: 'scratch/nshare.png' }); }
			check('no errors on the page', !errs.length, errs.join('; '));
		} finally { await cx.close(); await page.bringToFront(); }
	} }
];
