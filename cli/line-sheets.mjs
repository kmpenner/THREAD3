/*
	cli/line-sheets.mjs - a page's lines cut level and numbered for an agent's
	line check, as T3ENH.sheets does in the browser. ImageMagick reads and
	writes the image; the lines are straightened here.
*/
import { magick } from './strips.mjs';

const at = (mid, x) => {
	if (x <= mid[0][0]) return mid[0][1];
	for (let i = 1; i < mid.length; i++) if (x <= mid[i][0]) return mid[i - 1][1] + (mid[i][1] - mid[i - 1][1]) * (x - mid[i - 1][0]) / ((mid[i][0] - mid[i - 1][0]) || 1);
	return mid[mid.length - 1][1];
};
// buf: the image file. Returns the sheets as JPEG data URLs; throws when they cannot be cut
export function lineSheets(T3ED, buf, lines) {
	const ppm = magick(['-', '-auto-orient', '-colorspace', 'sRGB', '-alpha', 'off', '-type', 'TrueColor', '-depth', '8', '-strip', 'ppm:-'], buf);
	const m = ppm && /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 40).toString('latin1'));
	if (!m) throw new Error('the page image cannot be cut into lines: this needs ImageMagick (magick or convert) and an image it can read');
	const W = +m[1], H = +m[2], src = ppm.subarray(m[0].length);
	return T3ED.checkSheets(lines, W, H).map(s => {
		const out = Buffer.alloc(s.w * s.h * 3, 255);
		for (const r of s.rows) for (let x = 0; x < r.w; x++) {
			const sx = r.box[0] * W + (x + .5) / r.k - .5, dy = r.box[4] ? at(r.box[4], (sx + .5) / W) * H : 0;
			for (let y = 0; y < r.h; y++) {
				const sy = r.box[1] * H + dy + (y + .5) / r.k - .5, x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
				if (x0 < 0 || y0 < 0 || x0 + 1 >= W || y0 + 1 >= H) continue;
				const p = (y0 * W + x0) * 3, q = p + W * 3, o = ((r.y + y) * s.w + r.x + x) * 3;
				for (let c = 0; c < 3; c++) out[o + c] = Math.round((src[p + c] * (1 - fx) + src[p + 3 + c] * fx) * (1 - fy) + (src[q + c] * (1 - fx) + src[q + 3 + c] * fx) * fy);
			}
		}
		const raw = Buffer.concat([Buffer.from(`P6\n${s.w} ${s.h}\n255\n`, 'latin1'), out]);
		const marks = s.rows.flatMap(r => ['-annotate', `+${r.i > 9 ? 16 : 34}+${Math.max(0, Math.round(r.y + r.h / 2 - 18))}`, String(r.i)]);
		// without the numbers the lines cannot be told apart, so there is no fallback here
		const jpg = magick(['ppm:-', '-gravity', 'NorthWest', '-fill', '#c80000', '-pointsize', '30', ...marks, '-quality', '92', 'jpeg:-'], raw);
		if (!jpg) throw new Error('ImageMagick could not number the lines (it may have no fonts installed)');
		return 'data:image/jpeg;base64,' + jpg.toString('base64');
	});
}
