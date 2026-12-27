/*
	cli/strips.mjs - cuts a page's columns for an agent's task, as the page's
	canvas does in the browser. THREAD3 has no image library of its own, so
	this uses ImageMagick when it is installed; without it the task holds the
	whole page only, and says so once.
*/
import { spawnSync } from 'node:child_process';

let tool, told = false;
export function magick(args, input) {
	if (tool === undefined) tool = ['magick', 'convert'].find(t => { const r = spawnSync(t, ['-version'], { encoding: 'utf8' }); return !r.error && /ImageMagick/.test(r.stdout); }) || null;
	if (!tool) return null;
	const r = spawnSync(tool, args, { input, maxBuffer: 1 << 29 });
	return r.status === 0 && r.stdout.length ? r.stdout : null;
}
const cache = new Map();
function cut(T3ED, buf, t) {
	const head = magick(['-', '-auto-orient', '-colorspace', 'Gray', '-depth', '8', '-strip', 'pgm:-'], buf);
	const m = head && /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(head.subarray(0, 40).toString('latin1'));
	if (!m) return [];
	const W = +m[1], H = +m[2], own = t.boxes && t.boxes.width === W && t.boxes.height === H;
	const boxes = own ? t.boxes : T3ED.findBoxes(new Uint8Array(head.subarray(m[0].length)), W, H, t.cols || 1);
	return T3ED.planStrips(boxes, { lines: t.lines, trusted: own, rtl: t.rtl }).map(plan => {
		const [x0, y0, x1, y1] = plan.box, crop = ['-', '-auto-orient', '-crop', `${x1 - x0}x${y1 - y0}+${x0}+${y0}`, '+repage', ...(plan.scale > 1 ? ['-resize', `${Math.round(plan.scale * 100)}%`] : [])];
		const marks = plan.numbers.length ? ['-background', 'white', '-gravity', 'West', '-splice', '70x0', '-gravity', 'NorthWest', '-fill', '#c80000', '-pointsize', '34',
			...plan.numbers.flatMap(q => ['-annotate', `+${q.n > 9 ? 16 : 36}+${Math.max(0, q.y - 20)}`, String(q.n)])] : [];
		let out = magick([...crop, ...marks, '-quality', '92', 'jpeg:-'], buf);
		// a machine without fonts cannot draw the numbers: send the piece without them
		if (!out && marks.length) { plan = { ...plan, numbers: [] }; out = magick([...crop, '-quality', '92', 'jpeg:-'], buf); }
		return out && { plan, url: 'data:image/jpeg;base64,' + out.toString('base64') };
	}).filter(Boolean);
}
export function cutStrips(T3ED, p, prompt) {
	const pieces = {}, rtl = T3ED.textDir(String(p.item && p.item.language || '')) === 'rtl';
	for (const t of T3ED.stripTargets(p, prompt)) {
		const url = prompt.parts[t.at].image_url.url, m = /^data:[^;]+;base64,(.*)$/.exec(url);
		if (!m) continue;
		if (!cache.has(url)) cache.set(url, cut(T3ED, Buffer.from(m[1], 'base64'), { ...t, rtl }));
		pieces[t.key] = cache.get(url);
		if (!tool && !told) { told = true; console.log('ImageMagick is not installed: the task holds the whole page only, not its columns at full resolution.'); }
	}
	return T3ED.insertStrips(prompt, pieces);
}
