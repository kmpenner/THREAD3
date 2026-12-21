// thread3-enhance.js: greyscale, contrast stretch and skew, without a model
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const T3ENH = createRequire(import.meta.url)('../js/thread3-enhance.js');

// a pale page with dark lines of writing sloping by a degrees
function page(a, W = 400, H = 400) {
	const data = new Uint8ClampedArray(W * H * 4), t = Math.tan(a * Math.PI / 180);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const yy = y - x * t, ink = ((yy % 20) + 20) % 20 < 4 && (x % 9) < 6;
		const v = ink ? 110 : 190, i = (y * W + x) * 4;
		data[i] = v; data[i + 1] = v - 10; data[i + 2] = v - 30; data[i + 3] = 255;
	}
	return { width: W, height: H, data };
}

test('enhance: greyscale, and the contrast stretched to the full range', () => {
	const e = T3ENH.enhance(page(0));
	const vals = new Set();
	for (let i = 0; i < e.data.length; i += 4) { assert.equal(e.data[i], e.data[i + 1]); assert.equal(e.data[i], e.data[i + 2]); vals.add(e.data[i]); }
	assert.ok(vals.has(0) && vals.has(255), [...vals].join(','));
});

test('skew: the slope of the lines is found, either way', () => {
	assert.ok(Math.abs(T3ENH.skew(page(0))) <= 0.25);
	assert.ok(Math.abs(T3ENH.skew(page(2)) - 2) <= 0.5, String(T3ENH.skew(page(2))));
	assert.ok(Math.abs(T3ENH.skew(page(-3)) + 3) <= 0.5, String(T3ENH.skew(page(-3))));
});
