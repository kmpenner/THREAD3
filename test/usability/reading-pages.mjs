/*
 * test/usability/reading-pages.mjs - published reading page popup, hexapla views, search page.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: '--', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// --- published reading page: the word popup ---------------------------
	for (const f of scripts(['thread3-edition', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
	const sample = JSON.parse(fs.readFileSync('test/fixtures/marchalianus-p175-v1.json', 'utf8'));
	ctx.site = globalThis.T3PUB.siteFiles(globalThis.T3ED.publication(sample).xml, { DOMParser, settings: { title: 'Isaiah' } });
	const wp = await browser.newPage();
	wp.on('pageerror', e => errors.push('reading page: ' + e.message));
	await wp.setContent(ctx.site.find(f => f.name === 'index.html').data);
	const pop = await wp.evaluate(() => {
		const ws = [...document.querySelectorAll('.w[data-lemma]')];
		const counts = {}; ws.forEach(w => { const l = w.dataset.lemma; counts[l] = (counts[l] || 0) + 1; });
		const w = ws.find(x => counts[x.dataset.lemma] > 1 && /=/.test(x.dataset.msd || ''));
		w.click();
		const p = document.querySelector('.wpop'), txt = p ? p.textContent : '';
		const hb = p && p.querySelector('.lhb'); if (hb) hb.click();
		return { txt, link: !!(p && p.querySelector('.occ a[href^="search.html?q="]')), lit: document.querySelectorAll('.lhl').length, n: counts[w.dataset.lemma] };
	});
	check('reading page: the word popup gives readable morphology and an occurrence count with a search link',
		/Occurrences/.test(pop.txt) && /(nominative|genitive|dative|accusative|indicative|infinitive|participle|singular|plural)/.test(pop.txt) && pop.link, pop.txt);
	check('reading page: Highlight all marks every occurrence of the lemma', pop.lit > 1, pop.lit + ' of ' + pop.n);
	const pres = await wp.evaluate(() => {
		const sel = document.getElementById('t3Pres');
		if (!sel) return { has: false };
		sel.value = 'content'; sel.dispatchEvent(new Event('change'));
		const content = document.body.classList.contains('t3-pres-content');
		const fnHidden = (() => { const r = document.querySelector('.fn-row'); return r ? getComputedStyle(r).display === 'none' : true; })();
		sel.value = 'form'; sel.dispatchEvent(new Event('change'));
		return { has: true, content, fnHidden, back: document.body.classList.contains('t3-pres-form') };
	});
	check('reading page: Presentation Content hides the apparatus rows, Form restores them', pres.has && pres.content && pres.fnHidden && pres.back, JSON.stringify(pres));
	await wp.close();
	} },
	{ name: '--', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
// --- hexapla views: lexicon filter, insights matrices, review-queue filters (Phase 1)
const alignedSample = JSON.parse(fs.readFileSync('data/sample/marchalianus-p175.json', 'utf8'));
const hexSite = globalThis.T3PUB.siteFiles(globalThis.T3ED.publication(alignedSample).xml, { DOMParser, project: alignedSample, settings: { title: 'Isaiah' } });
const hx = await browser.newPage();
hx.on('pageerror', e => errors.push('hexapla views: ' + e.message));
await hx.setContent(hexSite.find(f => f.name === 'lexicon.html').data);
const lexView = await hx.evaluate(() => {
	const f = document.getElementById('lexFilter'), rows = [...document.querySelectorAll('#lexRows tr')];
	const visible = () => rows.filter(r => !r.hidden).length;
	f.value = 'ἀφαιρέω'; f.dispatchEvent(new Event('input'));
	const hit = visible();
	f.value = 'zzz-no-such-lemma'; f.dispatchEvent(new Event('input'));
	const miss = visible();
	f.value = ''; f.dispatchEvent(new Event('input'));
	return { total: rows.length, hit, miss, cleared: visible() };
});
check('hexapla views: the lexicon page filters by lemma and clearing restores all rows',
	lexView.total > 50 && lexView.hit >= 1 && lexView.hit < lexView.total && lexView.miss === 0 && lexView.cleared === lexView.total, JSON.stringify(lexView));
await hx.setContent(hexSite.find(f => f.name === 'insights.html').data);
const insView = await hx.evaluate(() => ({
	matrices: document.querySelectorAll('details.matrix').length,
	hits: document.querySelectorAll('td.hit').length,
	text: document.body.textContent
}));
check('hexapla views: the insights page shows the POS matrix and per-unit alignment matrices',
	insView.matrices > 0 && insView.hits > 0 && /POS Correspondence/.test(insView.text), JSON.stringify({ matrices: insView.matrices, hits: insView.hits }));
await hx.setContent(hexSite.find(f => f.name === 'review-queue.html').data);
const rqView = await hx.evaluate(() => {
	const s = document.getElementById('rqStage'), rows = [...document.querySelectorAll('#rqRows tr')];
	const vis = () => rows.filter(r => !r.hidden).length;
	s.value = 'annotate'; s.dispatchEvent(new Event('change'));
	const none = vis();
	s.value = 'transcribe'; s.dispatchEvent(new Event('change'));
	const some = vis();
	s.value = ''; s.dispatchEvent(new Event('change'));
	return { total: rows.length, none, some, all: vis(), count: document.getElementById('rqCount').textContent };
});
check('hexapla views: the review queue filters by stage',
	rqView.total > 0 && rqView.none === 0 && rqView.some > 0 && rqView.all === rqView.total, JSON.stringify(rqView));
await hx.close();
	} },
	{ name: '--', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// --- published search page: transliteration, match modes, morphology facets
	const sp = await browser.newPage();
	sp.on('pageerror', e => errors.push('search page: ' + e.message));
	await sp.setContent(ctx.site.find(f => f.name === 'search.html').data);
	const srch = await sp.evaluate(() => {
		const q = document.getElementById('q'), mode = document.getElementById('mode'), count = () => parseInt(document.getElementById('count').textContent) || 0;
		const type = v => { q.value = v; q.dispatchEvent(new Event('input')); };
		type('psychōn'); const latin = count();
		type('ψυχων'); const greek = count();
		type('souls'); const english = count();
		type('ψυχ'); mode.value = 'exact'; mode.dispatchEvent(new Event('change')); const exact = count();
		mode.value = 'starts'; mode.dispatchEvent(new Event('change')); const starts = count();
		mode.value = 'contains'; type('');
		const legends = [...document.querySelectorAll('#facets legend')].map(l => l.textContent);
		const box = document.querySelector('#facets input[data-g="Mood"][value="imperative"]');
		box.click(); const imp = count();
		document.querySelector('#facets input[data-g="Person"][value="1st person"]')?.click();
		const impFirst = count();
		return { latin, greek, english, exact, starts, legends, imp, impFirst };
	});
	check('search page: Latin letters find the Greek, and English still finds the translation',
		srch.latin > 0 && srch.latin === srch.greek && srch.english > 0, JSON.stringify(srch));
	check('search page: "starts with" finds a stem that "whole word" does not', srch.starts > 0 && srch.exact === 0, JSON.stringify(srch));
	check('search page: morphology facets, all on one word', srch.legends.includes('Mood') && srch.legends.includes('Case') && srch.imp > 0 && srch.impFirst < srch.imp, JSON.stringify(srch));
	await sp.close();
	// --- a search that can be cited, downloaded and explained, at an address of its own
	const cp = await browser.newPage(), site = ctx.site.find(f => f.name === 'search.html').data;
	cp.on('pageerror', e => errors.push('search page: ' + e.message));
	await cp.setRequestInterception(true);
	cp.on('request', r => r.respond(/^http:\/\/search\.test\/search\.html/.test(r.url()) ? { contentType: 'text/html; charset=utf-8', body: site } : { status: 404 }));
	await cp.goto('http://search.test/search.html');
	await cp.evaluate(() => { URL.createObjectURL = b => { window.saved = b; return 'blob:x'; }; HTMLAnchorElement.prototype.click = function() { window.savedAs = this.download; }; });
	await cp.type('#q', 'psychōn'); await cp.select('#mode', 'exact');
	await cp.evaluate(() => { for (const d of document.querySelectorAll('#filters, #facets details')) d.open = true; });
	await cp.click('#facets input[data-g="Mood"][value="imperative"]');
	const one = await cp.evaluate(() => ({ url: location.search, hits: document.getElementById('hits').innerHTML, count: document.getElementById('count').textContent }));
	await cp.click('#csv');
	const csv = await cp.evaluate(async () => ({ text: await window.saved.text(), name: window.savedAs }));
	await cp.goto('http://search.test/search.html' + one.url);
	const two = await cp.evaluate(() => ({ hits: document.getElementById('hits').innerHTML, mode: document.getElementById('mode').value, box: document.querySelector('#facets input[data-g="Mood"][value="imperative"]').checked }));
	check('search page: a link brings back the words, the way of matching and the boxes ticked', parseInt(one.count) > 0 && two.hits === one.hits && two.mode === 'exact' && two.box, JSON.stringify({ url: one.url, count: one.count, mode: two.mode, box: two.box }));
	check('search page: the passages found download as a table with a link to each', /^\ufeff?passage,place,text,translation,notes,link,review\r\n/.test(csv.text) && csv.text.trim().split('\r\n').length === parseInt(one.count) + 1 && /http:\/\/search\.test\/index\.html#v/.test(csv.text) && /^search-psychōn\.csv$/.test(csv.name), csv.name + csv.text.slice(0, 300));
	await cp.evaluate(() => { const q = document.getElementById('q'); q.value = 'souls zzz'; q.dispatchEvent(new Event('input')); });
	const none = await cp.$eval('#why', e => e.textContent);
	check('search page: when nothing is found it says which word is to blame', /“souls” [1-9]\d*, “zzz” 0/.test(none), none);
	// a name by one spelling, then by all: the box, the offer and the lit words
	const nm = await cp.evaluate(() => {
		const $ = id => document.getElementById(id), box = [...document.querySelectorAll('#facets input[data-g="Persons"]')].find(b => b.value === 'Κύριος'), q = $('q');
		document.querySelectorAll('#facets input:checked').forEach(b => { b.checked = false; });
		q.value = 'ψυχων'; q.dispatchEvent(new Event('input')); const none = $('names').textContent;
		q.value = 'κυρίου'; q.dispatchEvent(new Event('input')); const offer = $('names').textContent, before = parseInt($('count').textContent);
		$('names').querySelector('button').click();
		return { none, offer, before, after: parseInt($('count').textContent), box: box && box.checked, q: q.value, said: $('names').textContent, lit: [...document.querySelectorAll('#hits mark')].map(m => m.textContent).join(' '), url: decodeURIComponent(location.search) };
	});
	check('search page: one spelling of a name offers the rest, and finds them all', /The name Κύριος/.test(nm.offer) && nm.after > nm.before && nm.box && nm.q === '' && /Κυρίου/.test(nm.said) && /Κυρίου/.test(nm.lit) && /θεῷ/.test(nm.lit) && nm.none === '' && nm.url === '?match=exact&f=Persons:Κύριος', JSON.stringify(nm));
	await cp.setViewport({ width: 360, height: 700 });
	await cp.evaluate(() => { const q = document.getElementById('q'); q.value = 'souls'; q.dispatchEvent(new Event('input')); });
	check('search page: fits a phone', await cp.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	await cp.close();
	} },
];
