/* Readers choose the apparatus: the published page, driven as a reader would, on screen and in print. */
export const blocks = [
	{ name: 'readers choose the apparatus', run: async ({ page, check, browser }) => {
		const html = await page.evaluate(() => T3PUB.html('<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><sourceDesc><listWit><witness xml:id="A"/><listWit><head>fam</head><witness xml:id="B"/><witness xml:id="C"/></listWit><witness xml:id="D"/></listWit></sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized"><ab n="1">one two</ab><ab n="2">three</ab></div><div type="apparatus"><listApp>'
			+ '<app loc="1"><lem wit="#A #D">one</lem><rdg wit="#B #C">uno</rdg></app><app loc="1"><lem wit="#A #B #C">two</lem><rdg wit="#D"/></app>'
			+ '<app loc="2"><lem type="conjecture">three</lem><rdg wit="#A #B">tree</rdg><rdg wit="#C">free</rdg><witDetail type="lac" wit="#D"/></app></listApp></div></body></text></TEI>', { settings: { title: 'T' } }));
		const pg = await browser.newPage(), errs = [];
		pg.on('pageerror', e => errs.push(e.message));
		await pg.setRequestInterception(true);
		pg.on('request', r => r.respond(/reader\.test\/$/.test(r.url()) ? { contentType: 'text/html; charset=utf-8', body: html } : { status: 404 }));
		await pg.goto('http://reader.test/');
		const app = () => pg.$$eval('.app p', ps => ps.map(p => p.innerText.replace(/\s+/g, ' ').trim()));
		const tick = s => pg.click(`#appPick input[value="${s}"]`);
		const first = await app();
		check('the editor’s groups are used from the start', first.join('/') === '1one A D] uno fam | two fam A] om. D/2three] tree A B free C', first.join('/'));
		await pg.click('#appPick summary');
		await tick('D');
		const noD = await app();
		check('leaving out a witness removes its readings and the entries left without variation', noD.join('/') === '1one A] uno fam/2three] tree A B free C', noD.join('/'));
		await pg.reload();
		const kept = await app();
		await pg.emulateMediaType('print');
		const print = await pg.evaluate(() => ({ pick: getComputedStyle(document.getElementById('appPick')).display, note: document.getElementById('appNote').innerText, app: document.querySelector('.app').getClientRects().length }));
		await pg.emulateMediaType('screen');
		check('the choice is kept, and is what prints, with a line that says so', kept.join() === noD.join() && print.pick === 'none' && print.app > 0 && /chosen by the reader, 2 of 3 entries\. Left out: D\./.test(print.note), JSON.stringify({ kept, print }));
		await pg.click('#appPick summary'); await pg.click('#appReset'); await pg.select('#appBase', 'D');
		const base = await app();
		check('a witness as base text gives the lemma, and says where it is lacking', base.join('/') === '1one A D] uno fam | om. D] two fam A/2three] (D is lacking here) tree A B free C', base.join('/'));
		await pg.select('#appBase', 'C');
		const c = await app();
		check('the edition’s own reading becomes a variant, marked when no witness has it', c[1] === '2free C] three ed. tree A B', c.join('/'));
		await pg.click('#appReset'); await tick('B'); await tick('C');
		await pg.type('#appGroup', '<i>AD</i>'); await pg.click('#appMake');
		const g = await app();
		check('a reader’s group stands for its members, its name as typed', g[0] === '1one <i>AD</i>] uno fam | two fam A] om. D', g.join('/'));
		await pg.click('#appReset');
		check('the editor’s apparatus comes back', (await app()).join() === first.join() && !errs.length, errs.join());
		await pg.setViewport({ width: 390, height: 800 });
		check('the panel fits a phone', await pg.evaluate(() => document.getElementById('appPick').getBoundingClientRect().right <= innerWidth));
		await pg.close();
	} },
	{ name: 'scholars and notes stay with their readings', run: async ({ page, check, browser }) => {
		const html = await page.evaluate(() => T3PUB.html('<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><sourceDesc><listWit><witness xml:id="A"/><witness xml:id="B"/></listWit><listBibl><bibl xml:id="Kl"><abbr type="siglum">Klotzius</abbr> Opera, 1889.</bibl></listBibl></sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized"><ab n="1">a</ab></div><div type="apparatus"><listApp>'
			+ '<app loc="1"><lem wit="#A">one</lem><note>bene</note><rdg wit="#B">uno</rdg><rdg source="#Kl">una</rdg><note>dubitanter</note></app></listApp></div></body></text></TEI>', { settings: { title: 'T' } }));
		const pg = await browser.newPage(), errs = [];
		pg.on('pageerror', e => errs.push(e.message));
		await pg.setRequestInterception(true);
		pg.on('request', r => r.respond(/scholars\.test\/$/.test(r.url()) ? { contentType: 'text/html; charset=utf-8', body: html } : { status: 404 }));
		await pg.goto('http://scholars.test/');
		const app = () => pg.$eval('.app p', p => p.innerText.replace(/\s+/g, ' ').trim());
		const first = await app();
		await pg.click('#appPick summary'); await pg.click('#appPick input[value="B"]');
		const noB = await app();
		await pg.click('#appPick input[value="B"]'); await pg.select('#appBase', 'B');
		const base = await app();
		check('names and notes follow their reading when a reader leaves out a witness or changes the base text', first === '1one A (bene)] uno B una Klotzius (dubitanter)' && noB === '1one A (bene)] una Klotzius (dubitanter)' && base === '1uno B] one A (bene) una Klotzius (dubitanter)', [first, noB, base].join(' / '));
		await pg.click('.srcs summary');
		const full = await pg.$eval('.srcs p', p => p.innerText);
		check('the scholars cited can be opened in full below the apparatus', /Klotzius Opera, 1889/.test(full) && !errs.length, full + errs.join());
		await pg.close(); await page.bringToFront();
	} }
];
