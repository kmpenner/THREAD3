/*
 * Phone width (390 x 844): no page or edition phase may scroll sideways,
 * wide content scrolls inside its own box, and buttons are big enough to tap.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8794;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.rng': 'application/xml', '.md': 'text/plain', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const server = await new Promise(resolve => {
	const s = http.createServer((req, res) => {
		const url = decodeURIComponent(req.url.split('?')[0]);
		let file = path.join(ROOT, url);
		if (url.endsWith('/')) file = path.join(file, 'index.html');
		if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
		res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
		fs.createReadStream(file).pipe(res);
	});
	s.listen(PORT, () => resolve(s));
});
const results = [];
function check(name, ok, detail = '') {
	results.push(ok);
	console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${!ok && detail ? '\n         ' + detail : ''}`);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// elements that stick out past the right edge, outside any box that scrolls on its own
const overflow = () => {
	const cls = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '');
	const W = document.documentElement.clientWidth, out = [];
	const scrolls = el => { for (let e = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
	for (const el of document.body.querySelectorAll('*')) {
		const r = el.getBoundingClientRect();
		if (!r.width || getComputedStyle(el).position === 'fixed') continue;
		if (r.right > W + 1 && !scrolls(el)) out.push(cls(el) + ' ' + Math.round(r.right));
	}
	return { page: document.documentElement.scrollWidth - W, out: out.slice(-6) };
};

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
	const page = await browser.newPage();
	await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
	await page.evaluateOnNewDocument(() => { localStorage.setItem('t3-autoseeded', '1'); localStorage.setItem('t3-advanced', '1'); });
	page.on('dialog', d => d.type() === 'beforeunload' ? d.accept() : d.dismiss());

	const pages = ['index.html', ...fs.readdirSync(path.join(ROOT, 'modules')).filter(m => fs.existsSync(path.join(ROOT, 'modules', m, 'index.html'))).map(m => `modules/${m}/index.html`)];
	for (const p of pages) {
		await page.goto(`http://localhost:${PORT}/${p}`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
		await wait(400);
		const vp = await page.$eval('meta[name=viewport]', m => m.content).catch(() => '');
		check(`${p} sets a device-width viewport`, /width=device-width/.test(vp));
		const o = await page.evaluate(overflow);
		check(`${p} does not scroll sideways`, o.page <= 1 && !o.out.length, JSON.stringify(o));
	}

	// every phase of the finished sample edition, in a fresh page
	await page.goto(`http://localhost:${PORT}/modules/edition/index.html`, { waitUntil: 'domcontentloaded' }).catch(() => {});
	await page.waitForFunction(() => window.SKILL && window.openSample && document.querySelector('#projPick'), { timeout: 15000 });
	await page.evaluate(() => openSample());
	await page.waitForFunction(() => window.P && P.sample, { timeout: 15000 });
	const stages = await page.evaluate(() => T3ED.STAGES.filter(s => P.phases[s].status !== 'skipped'));
	const bad = [];
	for (const s of stages) {
		await page.evaluate(st => { location.hash = st; }, s);
		await wait(350);
		const o = await page.evaluate(overflow);
		if (o.page > 1 || o.out.length) bad.push(s + ': ' + JSON.stringify(o));
	}
	check(`all ${stages.length} sample phases fit a phone`, !bad.length, bad.join('\n         '));

	// the phase list does not push the work below the fold
	const rail = await page.evaluate(() => { const r = document.querySelector('#rail'); return r ? Math.round(r.getBoundingClientRect().height) : 0; });
	check('the phase list is compact on a phone', rail < 200, 'rail height ' + rail);
	const opened = await page.evaluate(async () => {
		const t = document.querySelector('#railToggle'); if (!t) return 'no #railToggle';
		t.click(); await new Promise(r => setTimeout(r, 100));
		const n = [...document.querySelectorAll('#rail a, #rail .phase')].filter(e => e.offsetParent).length;
		t.click(); return n;
	});
	check('the phase list opens from its toggle', typeof opened === 'number' && opened > 3, String(opened));

	// buttons can be tapped
	const small = await page.evaluate(() => [...document.querySelectorAll('.ed button')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.height < 32).length);
	check('visible buttons are at least 32px tall', small === 0, small + ' small');
} finally {
	await browser.close(); server.close();
}
const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
