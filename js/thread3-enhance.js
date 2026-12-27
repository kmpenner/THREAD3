/*
	thread3-enhance.js - making a page easier to read, without a model.

	The course's imaging step (RELS 398, Lesson 3.2): greyscale, a contrast
	stretch and deskewing are rules applied to the pixels, so they add nothing
	the page does not hold. They help the editor's eye. They are offered to the
	model only on request and are off by default: a cleaner image of a famous
	page is also an easier one to recognise, and a model that recognises a page
	recites the printed edition instead of reading the ink.

	T3ENH.enhance({ width, height, data }, { low, high })  → the same image, greyscale and stretched
		low, high: the share of pixels clipped to black and to white (default 0.01, 0.01).
	T3ENH.skew({ width, height, data }, { range, step })   → degrees the lines slope (clockwise positive)
		The angle whose horizontal projection profile is sharpest. Pure; runs under node.
	T3ENH.url(url, { maxHeight, deskew })                  → Promise of { dataURL, angle }
		Browser only: loads the image (CORS), enhances it, and rotates it level.
*/
var T3ENH = (function() {

	function gray(img) {
		var n = img.width * img.height, g = new Uint8Array(n), d = img.data;
		for (var i = 0; i < n; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
		return g;
	}

	function enhance(img, opts) {
		opts = opts || {};
		var g = gray(img), n = g.length, h = new Array(256).fill(0);
		for (var i = 0; i < n; i++) h[g[i]]++;
		var lo = 0, hi = 255, acc = 0, cl = n * (opts.low == null ? 0.01 : opts.low), ch = n * (opts.high == null ? 0.01 : opts.high);
		for (acc = 0, lo = 0; lo < 255 && acc + h[lo] <= cl; lo++) acc += h[lo];
		for (acc = 0, hi = 255; hi > lo && acc + h[hi] <= ch; hi--) acc += h[hi];
		var span = Math.max(1, hi - lo), out = new Uint8ClampedArray(n * 4);
		for (i = 0; i < n; i++) {
			var v = Math.max(0, Math.min(255, Math.round((g[i] - lo) * 255 / span)));
			out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
		}
		return { width: img.width, height: img.height, data: out, low: lo, high: hi };
	}

	// the sharpness of the row profile when the ink is read along lines sloping by a degrees
	function sharpness(ink, W, H, a) {
		var t = Math.tan(a * Math.PI / 180), rows = new Float64Array(H + W), off = Math.ceil(Math.abs(t) * W);
		for (var k = 0; k < ink.length; k++) {
			var x = ink[k] % W, y = (ink[k] - x) / W, r = Math.round(y - x * t) + off;
			if (r >= 0 && r < rows.length) rows[r]++;
		}
		var s = 0;
		for (var i = 1; i < rows.length; i++) { var d = rows[i] - rows[i - 1]; s += d * d; }
		return s;
	}

	function skew(img, opts) {
		opts = opts || {};
		var range = opts.range || 5, step = opts.step || 0.25, W = img.width, H = img.height, g = gray(img);
		var sum = 0; for (var i = 0; i < g.length; i++) sum += g[i];
		var cut = sum / g.length * 0.7, ink = [];
		// the middle of the page, clear of margins and frame edges
		for (var y = Math.round(H * 0.1); y < H * 0.9; y++) for (var x = Math.round(W * 0.15); x < W * 0.85; x++) if (g[y * W + x] < cut) ink.push(y * W + x);
		if (ink.length < 50) return 0;
		var best = 0, bestS = -1;
		for (var a = -range; a <= range + 1e-9; a += step) {
			var s = sharpness(ink, W, H, a);
			if (s > bestS) { bestS = s; best = a; }
		}
		return Math.round(best * 100) / 100;
	}

	function url(src, opts) {
		opts = opts || {};
		var maxH = opts.maxHeight || 2000;
		return new Promise(function(resolve, reject) {
			var im = new Image();
			im.crossOrigin = 'anonymous';
			im.onload = function() {
				var scale = Math.min(1, maxH / im.naturalHeight), W = Math.round(im.naturalWidth * scale), H = Math.round(im.naturalHeight * scale);
				var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
				var cx = cv.getContext('2d', { willReadFrequently: true });
				cx.drawImage(im, 0, 0, W, H);
				try {
					var e = enhance(cx.getImageData(0, 0, W, H));
					cx.putImageData(new ImageData(e.data, W, H), 0, 0);
					var angle = 0;
					if (opts.deskew !== false) {
						// the skew is measured on a smaller copy, which is quicker and as good
						var k = Math.min(1, 700 / H), sm = document.createElement('canvas');
						sm.width = Math.round(W * k); sm.height = Math.round(H * k);
						var sx = sm.getContext('2d', { willReadFrequently: true }); sx.drawImage(cv, 0, 0, sm.width, sm.height);
						angle = skew(sx.getImageData(0, 0, sm.width, sm.height));
					}
					if (angle) {
						var out = document.createElement('canvas'); out.width = W; out.height = H;
						var ox = out.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, W, H);
						ox.translate(W / 2, H / 2); ox.rotate(-angle * Math.PI / 180); ox.drawImage(cv, -W / 2, -H / 2);
						cv = out;
					}
					resolve({ dataURL: cv.toDataURL('image/jpeg', 0.9), angle: angle });
				} catch (err) { reject(new Error('The image cannot be read (the server does not allow it): ' + err.message)); }
			};
			im.onerror = function() { reject(new Error('Could not load ' + src)); };
			im.src = src;
		});
	}

	/*
		A page's columns cut out for the model (T3ED.planStrips says where):
		target is one of T3ED.stripTargets, with rtl. The lines are found from
		the ink unless the editor has set boxes. → Promise of [{ plan, url }].
	*/
	function strips(src, target) {
		return new Promise(function(resolve, reject) {
			var im = new Image();
			im.crossOrigin = 'anonymous';
			im.onload = function() {
				try {
					var W = im.naturalWidth, H = im.naturalHeight, boxes = target.boxes && target.boxes.width === W && target.boxes.height === H ? target.boxes : null, own = !!boxes, cv;
					if (!boxes) {
						cv = document.createElement('canvas'); cv.width = W; cv.height = H;
						var cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
						var d = cx.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
						for (var i = 0; i < g.length; i++) g[i] = (d[4 * i] * 0.299 + d[4 * i + 1] * 0.587 + d[4 * i + 2] * 0.114) | 0;
						boxes = T3ED.findBoxes(g, W, H, target.cols || 1);
						cv.width = cv.height = 0;
					}
					resolve(T3ED.planStrips(boxes, { lines: target.lines, trusted: own, rtl: target.rtl }).map(function(p) {
						var b = p.box, k = p.scale, w = Math.round((b[2] - b[0]) * k), h = Math.round((b[3] - b[1]) * k), m = p.numbers.length ? 70 : 0;
						var c = document.createElement('canvas'); c.width = w + m; c.height = h;
						var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w + m, h);
						x.imageSmoothingQuality = 'high'; x.drawImage(im, b[0], b[1], b[2] - b[0], b[3] - b[1], m, 0, w, h);
						x.fillStyle = '#c80000'; x.font = 'bold 34px sans-serif'; x.textAlign = 'right'; x.textBaseline = 'middle';
						p.numbers.forEach(function(q) { x.fillText(String(q.n), m - 8, q.y); });
						return { plan: p, url: c.toDataURL('image/jpeg', 0.92) };
					}));
				} catch (err) { reject(new Error('The image cannot be cut (the server does not allow it): ' + err.message)); }
			};
			im.onerror = function() { reject(new Error('Could not load ' + src)); };
			im.src = src;
		});
	}

	/*
		Small pieces of an image, enlarged: boxes are [x0, y0, x1, y1] in shares
		of the image. Each comes out up to 3 times its size, about 300 pixels
		high or 1600 wide. A box with a fifth member, [[x, dy], ...], follows
		its line: it is cut in upright slices, each moved by dy there, so that
		a sloping or bent line comes out level. → Promise of data URLs.
	*/
	function shiftAt(mid, x) {
		if (x <= mid[0][0]) return mid[0][1];
		for (var i = 1; i < mid.length; i++) if (x <= mid[i][0]) return mid[i - 1][1] + (mid[i][1] - mid[i - 1][1]) * (x - mid[i - 1][0]) / ((mid[i][0] - mid[i - 1][0]) || 1);
		return mid[mid.length - 1][1];
	}
	function level(x, im, b, k, left, top, wide, high) {
		var W = im.naturalWidth, H = im.naturalHeight, h = (b[3] - b[1]) * H;
		for (var to = 0; to < wide; to += 4) {
			x.save(); x.beginPath(); x.rect(left + to, top, Math.min(4, wide - to), high); x.clip();
			x.drawImage(im, b[0] * W + (to - 8) / k, (b[1] + shiftAt(b[4], b[0] + (to + 2) / k / W)) * H, 20 / k, h, left + to - 8, top, 20, high);
			x.restore();
		}
	}
	/*
		Many lines on numbered sheets, each cut level: lines are those of one
		page from T3ED.checkPages. → Promise of data URLs.
	*/
	function sheets(src, lines) {
		return new Promise(function(resolve, reject) {
			var im = new Image();
			im.crossOrigin = 'anonymous';
			im.onload = function() {
				try {
					resolve(T3ED.checkSheets(lines, im.naturalWidth, im.naturalHeight).map(function(s) {
						var c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
						var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, s.w, s.h);
						s.rows.forEach(function(r) { level(x, im, r.box[4] ? r.box : r.box.concat([[[0, 0]]]), r.k, r.x, r.y, r.w, r.h); });
						x.fillStyle = '#c80000'; x.font = 'bold 28px sans-serif'; x.textAlign = 'right'; x.textBaseline = 'middle';
						s.rows.forEach(function(r) { x.fillText(String(r.i), r.x - 8, r.y + r.h / 2); });
						return c.toDataURL('image/jpeg', 0.92);
					}));
				} catch (err) { reject(new Error('The image cannot be cut (the server does not allow it): ' + err.message)); }
			};
			im.onerror = function() { reject(new Error('Could not load the page image')); };
			im.src = src;
		});
	}
	function cut(src, boxes) {
		return new Promise(function(resolve, reject) {
			var im = new Image();
			im.crossOrigin = 'anonymous';
			im.onload = function() {
				try {
					var W = im.naturalWidth, H = im.naturalHeight;
					resolve(boxes.map(function(b) {
						var w = Math.max(1, (b[2] - b[0]) * W), h = Math.max(1, (b[3] - b[1]) * H), k = Math.min(3, 1600 / w, 300 / h);
						var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
						var x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
						if (!b[4]) x.drawImage(im, b[0] * W, b[1] * H, w, h, 0, 0, c.width, c.height);
						else {
							// each slice is drawn a little wider than it is shown, so that no seam is left between them
							x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
							level(x, im, b, k, 0, 0, c.width, c.height);
						}
						return c.toDataURL('image/jpeg', 0.92);
					}));
				} catch (err) { reject(new Error('The image cannot be cut (the server does not allow it): ' + err.message)); }
			};
			im.onerror = function() { reject(new Error('Could not load the page image')); };
			im.src = src;
		});
	}

	return { enhance: enhance, skew: skew, url: url, strips: strips, sheets: sheets, cut: cut };
})();
if (typeof window !== 'undefined') window.T3ENH = T3ENH;
if (typeof module !== 'undefined') module.exports = T3ENH;
