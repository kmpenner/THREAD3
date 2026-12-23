/*
	thread3-lines.js - counting lines of writing from the ink, without a model.

	The course's deterministic step for layout (RELS 398, Lessons 3.2 and 4.2):
	a rule that reads the ink and nothing else, so it cannot recall a printed
	edition and cannot invent a line. It finds the page (the bright region),
	then the ink on it (darker than its neighbourhood), sums the ink in each row of the
	middle of the page (a horizontal projection profile), estimates the line
	spacing from the profile's autocorrelation, and counts one peak per line.

	It is approximate: a damaged page, a drawing or a heavily ruled leaf can
	add or drop a line. Its count is given to the model as evidence and checked
	against the model's count; a gross disagreement is the
	editor's to accept or correct before approving, and stops Autopilot.

	T3LINES.count({ width, height, data })  → { lines, spacing, top, bottom, peaks, confidence }
		data: RGBA bytes, as from canvas getImageData. Pure; runs under node.
	T3LINES.measure(url, { maxHeight })    → Promise of the same, with scale
		Browser only: loads the image (CORS) onto a canvas first.
*/
var T3LINES = (function() {
	// raise when the rule changes, so counts kept in a project are made again
	var RULE = 2;

	function gray(img) {
		var n = img.width * img.height, g = new Uint8Array(n), d = img.data;
		for (var i = 0; i < n; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
		return g;
	}

	// Otsu's threshold over the pixels in a box
	function otsu(g, W, x0, y0, x1, y1) {
		var h = new Array(256).fill(0), n = 0;
		for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) { h[g[y * W + x]]++; n++; }
		var sum = 0; for (var i = 0; i < 256; i++) sum += i * h[i];
		var sB = 0, wB = 0, best = 0, t = 127;
		for (i = 0; i < 256; i++) {
			wB += h[i]; if (!wB) continue;
			var wF = n - wB; if (!wF) break;
			sB += i * h[i];
			var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
			if (v > best) { best = v; t = i; }
		}
		return t;
	}

	// the longest run of indices where f(i) holds
	function longestRun(n, f) {
		var bs = 0, be = 0, s = -1;
		for (var i = 0; i <= n; i++) {
			if (i < n && f(i)) { if (s < 0) s = i; }
			else if (s >= 0) { if (i - s > be - bs) { bs = s; be = i; } s = -1; }
		}
		return [bs, be];
	}

	// the same, bridging short breaks: on a scan with a white background the
	// threshold falls close to the vellum, and a row of dense writing or a dark
	// edge drops below it and would cut the page in two
	function longestSpan(n, f) {
		var gap = Math.round(n * 0.05), on = [], last = -1;
		for (var i = 0; i < n; i++) on[i] = !!f(i);
		for (i = 0; i < n; i++) if (f(i)) {
			if (last >= 0 && i - last <= gap) for (var j = last + 1; j < i; j++) on[j] = true;
			last = i;
		}
		return longestRun(n, function(i) { return on[i]; });
	}

	function smooth(a, r) {
		var out = new Float64Array(a.length);
		for (var i = 0; i < a.length; i++) {
			var s = 0, k = 0;
			for (var j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; k++; }
			out[i] = s / k;
		}
		return out;
	}

	/*
		A line of writing is a broad hump with clear gaps above and below.
		Three things look like extra lines and are removed:
		  - tall display capitals, whose hump has two crests with a shallow dip
		    between (the lower crest is dropped);
		  - a faint crest (low prominence);
		  - a ruled line or frame edge, a spike far narrower than writing;
		  - a damaged, darkened edge: a first or last crest standing more than
		    1.4 line-spacings off the block and narrower than display capitals,
		    or crowded closer than 0.8 spacings against it.
	*/
	function refine(p, peaks, spacing) {
		function valley(a, b) { var m = Infinity; for (var i = a; i <= b; i++) if (p[i] < m) m = p[i]; return m; }
		function proms(pk) {
			return pk.map(function(v, i) {
				var l = valley(Math.max(0, i ? pk[i - 1] : v - spacing), v), r = valley(v, Math.min(p.length - 1, i < pk.length - 1 ? pk[i + 1] : v + spacing));
				return p[v] - Math.max(l, r);
			});
		}
		function median(a) { var b = a.slice().sort(function(x, y) { return x - y; }); return b.length ? b[b.length >> 1] : 0; }
		var full = peaks.map(function(v) {
			var l = valley(Math.max(0, v - spacing), v), r = valley(v, Math.min(p.length - 1, v + spacing));
			return p[v] - Math.max(l, r);
		}), med = median(full);
		// shallow dip between neighbours: one line
		for (var i = 1; i < peaks.length; i++) {
			var a = peaks[i - 1], b = peaks[i];
			if (Math.min(p[a], p[b]) - valley(a, b) < med * 0.3) { peaks.splice(p[a] < p[b] ? i - 1 : i, 1); i--; }
		}
		var pr = proms(peaks);
		peaks = peaks.filter(function(v, i) { return pr[i] >= med * 0.35; });
		pr = proms(peaks);
		// width at half prominence
		var wd = peaks.map(function(v, i) {
			var h = p[v] - pr[i] / 2, l = v, r = v;
			while (l > 0 && p[l - 1] >= h) l--;
			while (r < p.length - 1 && p[r + 1] >= h) r++;
			return r - l + 1;
		});
		peaks = peaks.filter(function(v, i) { return wd[i] >= spacing * 0.22; });
		wd = wd.filter(function(w) { return w >= spacing * 0.22; });
		// a first or last crest standing apart from the block is an edge, unless
		// it is as broad as display capitals
		var gap = spacing * 1.4;
		while (peaks.length > 2 && peaks[peaks.length - 1] - peaks[peaks.length - 2] > gap && wd[wd.length - 1] < spacing * 0.9) { peaks.pop(); wd.pop(); }
		while (peaks.length > 2 && peaks[1] - peaks[0] > gap && wd[0] < spacing * 0.9) { peaks.shift(); wd.shift(); }
		// and one crowded against the block is the fragment's edge, not a line
		var near = spacing * 0.8;
		if (peaks.length > 2 && peaks[peaks.length - 1] - peaks[peaks.length - 2] < near) peaks.pop();
		if (peaks.length > 2 && peaks[1] - peaks[0] < near) peaks.shift();
		return peaks;
	}

	function count(img) {
		var W = img.width, H = img.height, g = gray(img);
		// 1. the page: rows and columns that are mostly bright
		var t0 = otsu(g, W, 0, 0, W, H);
		var colB = new Float64Array(W), rowB = new Float64Array(H);
		for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (g[y * W + x] > t0) { colB[x]++; rowB[y]++; }
		var cx = longestSpan(W, function(x) { return colB[x] / H > 0.5; }), cy = longestSpan(H, function(y) { return rowB[y] / W > 0.5; });
		if (cx[1] - cx[0] < W * 0.2 || cy[1] - cy[0] < H * 0.2) { cx = [0, W]; cy = [0, H]; }
		// the middle of the page, clear of margins, frame edges and gutter
		var pw = cx[1] - cx[0], ph = cy[1] - cy[0];
		var x0 = Math.round(cx[0] + pw * 0.2), x1 = Math.round(cx[1] - pw * 0.2);
		var y0 = Math.round(cy[0] + ph * 0.02), y1 = Math.round(cy[1] - ph * 0.02);
		// 2. ink on the page: darker than its neighbourhood (an adaptive
		// threshold, so vellum that darkens towards an edge is not read as ink)
		var R = Math.max(4, Math.round(ph / 60)), I = new Float64Array((W + 1) * (H + 1));
		for (y = 0; y < H; y++) { var run = 0; for (x = 0; x < W; x++) { run += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + run; } }
		var local = function(x, y) {
			var a = Math.max(0, x - R), b = Math.max(0, y - R), c = Math.min(W, x + R + 1), d = Math.min(H, y + R + 1);
			return (I[d * (W + 1) + c] - I[b * (W + 1) + c] - I[d * (W + 1) + a] + I[b * (W + 1) + a]) / ((c - a) * (d - b));
		};
		var prof = new Float64Array(y1 - y0);
		for (y = y0; y < y1; y++) { var k = 0; for (x = x0; x < x1; x++) if (g[y * W + x] < local(x, y) * 0.85) k++; prof[y - y0] = k / (x1 - x0); }
		var p = smooth(prof, Math.max(1, Math.round(ph / 400)));
		// 3. line spacing from the autocorrelation of the profile
		var n = p.length, mean = 0; for (var i = 0; i < n; i++) mean += p[i]; mean /= n;
		var c = p.map(function(v) { return v - mean; }), ac = [], lo = Math.max(3, Math.round(ph / 120)), hi = Math.round(ph / 6);
		for (var lag = 0; lag <= hi && lag < n; lag++) { var s = 0; for (i = 0; i + lag < n; i++) s += c[i] * c[i + lag]; ac[lag] = s; }
		var spacing = 0, bestAC = -Infinity;
		for (lag = lo; lag < ac.length - 1; lag++)
			if (ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1] && ac[lag] > bestAC) { bestAC = ac[lag]; spacing = lag; }
		if (!spacing) return { lines: 0, spacing: 0, top: y0, bottom: y0, peaks: [], confidence: 0 };
		// 4. one peak per line: the strongest row in each spacing-wide neighbourhood
		var sorted = Array.prototype.slice.call(p).sort(function(a, b) { return a - b; });
		var floor = sorted[Math.floor(n * 0.2)], top = sorted[Math.floor(n * 0.98)];
		var need = floor + (top - floor) * 0.25, half = Math.max(1, Math.round(spacing * 0.45)), peaks = [];
		for (i = 0; i < n; i++) {
			if (p[i] < need) continue;
			var isMax = true;
			for (var j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) if (p[j] > p[i] || (p[j] === p[i] && j < i)) { isMax = false; break; }
			if (isMax) peaks.push(i + y0);
		}
		peaks = refine(p, peaks.map(function(v) { return v - y0; }), spacing).map(function(v) { return v + y0; });
		// confidence: how regular the gaps are
		var gaps = peaks.slice(1).map(function(v, i) { return v - peaks[i]; });
		var irregular = gaps.filter(function(d) { return d < spacing * 0.7 || d > spacing * 1.4; }).length;
		return {
			lines: peaks.length, spacing: spacing, peaks: peaks,
			top: peaks.length ? peaks[0] : y0, bottom: peaks.length ? peaks[peaks.length - 1] : y0,
			confidence: gaps.length ? Math.round(100 * (1 - irregular / gaps.length)) : 0
		};
	}

	function measure(url, opts) {
		opts = opts || {};
		var maxH = opts.maxHeight || 1400;
		return new Promise(function(resolve, reject) {
			var im = new Image();
			im.crossOrigin = 'anonymous';
			im.onload = function() {
				var scale = Math.min(1, maxH / im.naturalHeight);
				var cv = document.createElement('canvas');
				cv.width = Math.round(im.naturalWidth * scale); cv.height = Math.round(im.naturalHeight * scale);
				var cx = cv.getContext('2d', { willReadFrequently: true });
				cx.drawImage(im, 0, 0, cv.width, cv.height);
				try {
					var r = count(cx.getImageData(0, 0, cv.width, cv.height));
					r.scale = scale; r.width = im.naturalWidth; r.height = im.naturalHeight;
					resolve(r);
				} catch (e) { reject(new Error('The image cannot be read (the server does not allow it): ' + e.message)); }
			};
			im.onerror = function() { reject(new Error('Could not load ' + url)); };
			im.src = url;
		});
	}

	return { RULE: RULE, count: count, measure: measure };
})();
if (typeof window !== 'undefined') window.T3LINES = T3LINES;
if (typeof module !== 'undefined') module.exports = T3LINES;
