/*
	edition/line-follow.js - follow each written line across the page, up,
	down or bent, so its box and its crop hold that line and not its
	neighbours. Part of T3ED (thread3-edition.js).

	The image itself is never turned. A line stays the box [x0, y0, x1, y1]
	that every other part reads, with a fifth member when its course is known:
	  [x0, y0, x1, y1, { mid: [[x, y], ...], half }]
	mid runs through the middle of the writing from left to right, and the
	line reaches half above it and half below. The box is the course's bounds.

	followLines(gray, w, h, box) -> lines, top to bottom
	textBlocks(gray, w, h, n)    -> boxes round the n blocks of writing with the most ink, left to right
	linePolygon(line)            -> [[x, y], ...]: along the top, back along the bottom
	polygonLine(points)          -> a line, from a polygon made that way; else null
	lineYAt(line, x)             -> the middle of the writing at x
	moveLine(line, dx, dy)       -> the line moved, its course with it
	resizeLine(line, box)        -> the line with its ends, top and bottom moved to those of box
	bendLine(line, part, dy, w, h) -> the line bent: part 0 its left end, 1 its middle, 2 its right end
	lineOrder(a, b)              -> for sort: which of two lines stands higher, where both have writing;
	                                pieces of one line come in reading order (rtl: the right one first)
	cropSlices(line)             -> [{ x, y, w, h }]: upright slices that, set side by side, show the line level

	The method: ink is what is darker than the paper round it; writing is ink
	that changes often along a row, which a shadow or a page edge does not. The
	block is cut into upright strips, and each strip's rows are slid up or down
	to match its neighbours'. No DOM; runs under node.
*/
(function(E) {
	'use strict';
	var WORK_HEIGHT = 1500, STRIPS = 60, ZONES = 5, R = 18, FAINT = .45, NEAR = 8;

	function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
	function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
	function smooth(p, k) {
		var n = p.length, out = new Float64Array(n), c = new Float64Array(n + 1), i;
		for (i = 0; i < n; i++) c[i + 1] = c[i] + p[i];
		for (i = 0; i < n; i++) { var a = Math.max(0, i - k), b = Math.min(n, i + k + 1); out[i] = (c[b] - c[a]) / (b - a); }
		return out;
	}
	function at(p, y) {
		if (y <= 0) return p[0];
		if (y >= p.length - 1) return p[p.length - 1];
		var i = y | 0; return p[i] + (p[i + 1] - p[i]) * (y - i);
	}
	// the box, averaged down so that it is no taller than WORK_HEIGHT
	function shrink(gray, w, box) {
		var bw = box[2] - box[0], bh = box[3] - box[1], k = Math.max(1, bh / WORK_HEIGHT, bw / (2 * WORK_HEIGHT));
		var W = Math.max(1, Math.floor(bw / k)), H = Math.max(1, Math.floor(bh / k)), g = new Float32Array(W * H);
		for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
			var s = 0, n = 0, y1 = Math.max(Math.floor(y * k) + 1, Math.floor((y + 1) * k)), x1 = Math.max(Math.floor(x * k) + 1, Math.floor((x + 1) * k));
			for (var j = Math.floor(y * k); j < y1; j++) for (var i = Math.floor(x * k); i < x1; i++) { s += gray[(box[1] + j) * w + box[0] + i]; n++; }
			g[y * W + x] = s / n;
		}
		return { g: g, w: W, h: H, k: k };
	}
	// 1 where the picture is darker than its neighbourhood, by a share of the spread there and by enough
	// beside the darkest strokes: the grain of the parchment and writing showing through are paler
	function inkMask(m) {
		var w = m.w, h = m.h, A = new Float64Array((w + 1) * (h + 1)), B = new Float64Array((w + 1) * (h + 1)), out = new Uint8Array(w * h), deep = new Float32Array(w * h), hist = new Uint32Array(256), x, y;
		for (y = 0; y < h; y++) {
			var a = 0, b = 0;
			for (x = 0; x < w; x++) { var v = m.g[y * w + x]; a += v; b += v * v; var i = (y + 1) * (w + 1) + x + 1; A[i] = A[i - w - 1] + a; B[i] = B[i - w - 1] + b; }
		}
		for (y = 0; y < h; y++) {
			var y0 = Math.max(0, y - R) * (w + 1), y1 = Math.min(h, y + R + 1) * (w + 1);
			for (x = 0; x < w; x++) {
				var x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), n = (y1 - y0) / (w + 1) * (x1 - x0);
				var mean = (A[y1 + x1] - A[y1 + x0] - A[y0 + x1] + A[y0 + x0]) / n, sq = (B[y1 + x1] - B[y1 + x0] - B[y0 + x1] + B[y0 + x0]) / n;
				var d = mean - m.g[y * w + x];
				if (d > Math.max(8, .45 * Math.sqrt(Math.max(0, sq - mean * mean)))) { deep[y * w + x] = d; hist[Math.min(255, d | 0)]++; }
			}
		}
		var left = sum(hist) * .1, dark = 255;
		while (dark > 0 && (left -= hist[dark]) > 0) dark--;
		for (x = 0; x < out.length; x++) if (deep[x] > dark * FAINT) out[x] = 1;
		return out;
	}
	// where ink starts or stops along a row
	function edges(ink, w, h) {
		var out = new Uint8Array(w * h);
		for (var y = 0; y < h; y++) for (var x = 1; x < w; x++) if (ink[y * w + x] !== ink[y * w + x - 1]) out[y * w + x] = 1;
		return out;
	}
	function runs(p, floor) {
		var out = [], s = -1;
		for (var i = 0; i <= p.length; i++) { var on = i < p.length && p[i] > floor; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([s, i]); s = -1; } }
		return out;
	}
	function whole(w, h) { return [0, 0, w, h]; }

	// the spacing of the lines: each strip compared with itself moved down, so a slope does not matter
	function spacing(P, H) {
		var top = Math.max(12, Math.floor(H * .6)), a = new Float64Array(top + 1);
		P.forEach(function(p) {
			var base = smooth(p, 90), q = p.map(function(v, i) { return v - base[i]; });
			for (var l = 0; l <= top; l++) { var s = 0; for (var i = l; i < H; i++) s += q[i] * q[i - l]; a[l] += s; }
		});
		var i = 1, best = 0, l0;
		while (i < top && a[i] < a[i - 1]) i++;   // off the peak at no shift
		l0 = i;
		for (; i <= top; i++) if (a[i] > a[best || l0]) best = i;
		best = best || l0;
		for (i = Math.max(l0, 8); i < best; i++) if (a[i] >= a[i - 1] && a[i] >= a[i + 1] && a[i] > .4 * a[best]) return i;
		return best;
	}
	function peaks(p, pitch) {
		var q = smooth(p, Math.max(1, Math.round(pitch * .12))), order = [], out = [], i;
		for (i = 0; i < q.length; i++) if (q[i] > 0 && (i === 0 || q[i] >= q[i - 1]) && (i === q.length - 1 || q[i] >= q[i + 1])) order.push(i);
		order.sort(function(a, b) { return q[b] - q[a]; }).forEach(function(y) { if (out.every(function(z) { return Math.abs(z - y) >= pitch * .55; })) out.push(y); });
		var strong = out.slice(0, Math.max(1, Math.ceil(out.length / 2))), ref = q[strong[strong.length >> 1]];
		return out.filter(function(y) { return q[y] >= ref * .25; }).sort(function(a, b) { return a - b; });
	}
	/*
		How far each strip's rows have moved from the middle strip's, by row.
		Working outward, a strip is matched with the few before it, in ZONES
		overlapping bands, since the top of a page may bend otherwise than its foot.
	*/
	function shifts(P, H, pitch) {
		var S = P.length, mid = S >> 1, sh = P.map(function() { return new Float64Array(H); }), L = Math.max(2, Math.round(pitch * .22));
		// a band with little writing in it, beside the page as a whole, is no evidence of a bend
		var all = new Float64Array(H), usual = 0;
		P.forEach(function(p) { for (var y = 0; y < H; y++) all[y] += p[y] / S; });
		var am = sum(all) / H; for (var k = 0; k < H; k++) usual += Math.pow(all[k] - am, 2) / H;
		// slide strip s against ref, which is made of n strips, starting from the shifts in from
		function match(s, ref, n, from, reach, cost) {
			var vals = [], out = new Float64Array(H), y, z;
			for (z = 0; z < ZONES; z++) {
				var a = Math.max(0, Math.floor(H * (z / ZONES - .08))), b = Math.min(H, Math.ceil(H * ((z + 1) / ZONES + .08))), mr = 0, rr = 0, score = [];
				for (y = a; y < b; y++) mr += ref[y]; mr /= b - a;
				for (y = a; y < b; y++) rr += Math.pow(ref[y] - mr, 2);
				rr = Math.max(rr, usual * n * n * (b - a)) / n;
				for (var d = -reach; d <= reach; d++) {
					var c = 0; for (y = a; y < b; y++) c += (ref[y] - mr) * at(P[s], y + from[y] + d);
					score.push(c - Math.abs(d) * cost * rr);
				}
				var k = score.indexOf(Math.max.apply(null, score)), bend = k > 0 && k < 2 * reach ? 2 * score[k] - score[k - 1] - score[k + 1] : 0;
				vals.push(k - reach + (bend > 0 ? (score[k + 1] - score[k - 1]) / (2 * bend) : 0));
			}
			for (y = 0; y < H; y++) { var f = clamp(y / H * ZONES - .5, 0, ZONES - 1), i = Math.min(ZONES - 2, f | 0); out[y] = from[y] + vals[i] + (vals[i + 1] - vals[i]) * (f - i); }
			return out;
		}
		function one(s, back) {
			var ref = new Float64Array(H), n = 0;
			for (var t = s + back; n < 5 && t >= 0 && t < S && (back < 0 ? t >= mid : t <= mid); t += back, n++) for (var y = 0; y < H; y++) ref[y] += at(P[t], y + sh[t][y]);
			sh[s] = match(s, ref, n, sh[s + back], L, .004);
		}
		for (var s = mid + 1; s < S; s++) one(s, -1);
		for (s = mid - 1; s >= 0; s--) one(s, 1);
		// small errors add up from strip to strip, so match each again with the whole line as it now stands
		for (var pass = 0; pass < 2 && S > 2; pass++) {
			var full = new Float64Array(H);
			for (s = 0; s < S; s++) for (k = 0; k < H; k++) full[k] += at(P[s], k + sh[s][k]);
			sh = sh.map(function(v, s) { return match(s, full.map(function(f, y) { return f - at(P[s], y + v[y]); }), S - 1, v, Math.max(2, Math.round(pitch * .08)), .01); });
		}
		// a straight piece fitted round each strip, a strip with more writing counting for more: the ends of lines are often bare
		var ink = P.map(sum), least = sum(ink) / S * .02;
		return sh.map(function(v, s) {
			var a = Math.max(0, s - NEAR), b = Math.min(S - 1, s + NEAR), w = 0, wx = 0, wxx = 0, j;
			for (j = a; j <= b; j++) { var i = ink[j] + least; w += i; wx += i * (j - s); wxx += i * (j - s) * (j - s); }
			var det = w * wxx - wx * wx;
			return v.map(function(_, y) {
				var t = 0, tx = 0;
				for (var j = a; j <= b; j++) { var q = (ink[j] + least) * sh[j][y]; t += q; tx += q * (j - s); }
				return det > 1e-6 * w * w ? (wxx * t - wx * tx) / det : t / w;
			});
		});
	}
	function strips(T, W, H, x0, x1) {
		var S = clamp(Math.floor((x1 - x0) / 12), 1, STRIPS), P = [];
		for (var s = 0; s < S; s++) {
			var p = new Float64Array(H), a = x0 + Math.floor(s * (x1 - x0) / S), b = x0 + Math.floor((s + 1) * (x1 - x0) / S);
			for (var y = 0; y < H; y++) for (var x = a; x < b; x++) p[y] += T[y * W + x];
			P.push(smooth(p, 2));
		}
		return P;
	}
	function followLines(gray, w, h, box) {
		box = (box || whole(w, h)).map(Math.round);
		box = [clamp(box[0], 0, w), clamp(box[1], 0, h), clamp(box[2], 0, w), clamp(box[3], 0, h)];
		if (box[2] - box[0] < 8 || box[3] - box[1] < 8) return [];
		var m = shrink(gray, w, box), W = m.w, H = m.h, T = edges(inkMask(m), W, H), P = strips(T, W, H, 0, W), S = P.length, x, y, s;
		if (!sum(P.map(sum))) return [];
		var pitch = spacing(P, H), sh = shifts(P, H, pitch), total = new Float64Array(H);
		for (s = 0; s < S; s++) for (y = 0; y < H; y++) total[y] += at(P[s], y + sh[s][y]);
		var ys = peaks(total, pitch);
		return ys.map(function(y0, i) {
			var up = i ? y0 - ys[i - 1] : pitch, down = i < ys.length - 1 ? ys[i + 1] - y0 : pitch, half = Math.min(up, down, pitch * 1.3) * .62;
			var c = function(px) { var f = clamp((px + .5) * S / W - .5, 0, S - 1), j = Math.min(S - 1, f | 0), n = Math.min(S - 1, j + 1); return y0 + sh[j][y0] + (sh[n][y0] - sh[j][y0]) * (f - j); };
			// where the writing starts and stops: the outermost stretches with writing in them
			var col = new Float64Array(W);
			for (var px = 0; px < W; px++) { var cy = c(px); for (y = Math.max(0, Math.round(cy - pitch * .3)); y <= Math.min(H - 1, cy + pitch * .3); y++) col[px] += T[y * W + px]; }
			var on = runs(smooth(col, Math.max(2, Math.round(pitch * .25))), .35);
			if (!on.length) return null;
			var x0 = Math.max(0, on[0][0] - 3), x1 = Math.min(W, on[on.length - 1][1] + 3), n = Math.max(1, Math.min(16, Math.round((x1 - x0) / (W / 16)))), pts = [];
			for (var q = 0; q <= n; q++) { var X = x0 + (x1 - x0) * q / n; pts.push([box[0] + X * m.k, box[1] + clamp(c(X), 0, H - 1) * m.k]); }
			return withCourse(pts, half * m.k, w, h);
		}).filter(Boolean);
	}
	/*
		The blocks of writing, each as [x0, y0, x1, y1]: upright runs of rows
		and columns where ink often starts and stops. A guide only: a margin
		full of notes looks like text, so the editor can draw the block instead.
	*/
	function textBlocks(gray, w, h, n) {
		var m = shrink(gray, w, whole(w, h)), W = m.w, H = m.h, T = edges(inkMask(m), W, H), p = new Float64Array(W), x, y;
		for (y = 0; y < H; y++) for (x = 0; x < W; x++) p[x] += T[y * W + x];
		p = smooth(p, Math.max(3, Math.round(W * .01)));
		var top = Math.max.apply(null, Array.from(p));
		if (!top) return [];
		// a narrow gap is a gap between words, unless it takes one to make up the columns asked for
		n = Math.max(1, n || 1);
		var rs = runs(p, top * .3), cuts = [];
		for (x = 1; x < rs.length; x++) cuts.push({ at: x, gap: rs[x][0] - rs[x - 1][1] });
		cuts.sort(function(a, b) { return b.gap - a.gap; });
		var wide = cuts.filter(function(c) { return c.gap >= W * .015; }).length, blocks;
		for (;; wide++) {
			var ends = cuts.slice(0, wide).map(function(c) { return c.at; }).sort(function(a, b) { return a - b; }).concat([rs.length]);
			blocks = ends.map(function(to, i) { var r = [rs[i ? ends[i - 1] : 0][0], rs[to - 1][1]]; return { r: r, ink: sum(p.subarray(r[0], r[1])) }; });
			var most = Math.max.apply(null, blocks.map(function(b) { return b.ink; }));
			// the edge of the next leaf is no column
			blocks = blocks.filter(function(b) { return b.r[1] - b.r[0] >= W * .04 && b.ink >= most * .2; });
			if (blocks.length >= n || wide >= cuts.length) break;
		}
		rs = blocks;
		rs.sort(function(a, b) { return b.ink - a.ink; });
		return rs.slice(0, n).map(function(o) { return o.r; }).sort(function(a, b) { return a[0] - b[0]; }).map(function(r) {
			var q = new Float64Array(H), pitch = spacing(strips(T, W, H, r[0], r[1]), H), k = Math.max(6, Math.round(pitch * .8));
			for (y = 0; y < H; y++) for (x = r[0]; x < r[1]; x++) q[y] += T[y * W + x];
			q = smooth(q, k);
			var inked = function(b) { return sum(q.subarray(b[0], b[1])); }, bands = runs(q, Math.max.apply(null, Array.from(q)) * .2);
			var main = bands.reduce(function(a, b) { return inked(b) > inked(a) ? b : a; }), i = bands.indexOf(main), from = i, to = i, least = inked(main) * .3;
			// a paragraph set apart belongs to the block; a stray note, or the library's stamp below the page, does not
			while (from > 0 && bands[from][0] - bands[from - 1][1] < 4 * pitch && inked(bands[from - 1]) > least) from--;
			while (to < bands.length - 1 && bands[to + 1][0] - bands[to][1] < 4 * pitch && inked(bands[to + 1]) > least) to++;
			var band = [bands[from][0], bands[to][1]];
			var pad = Math.round(W * .012);
			return [Math.max(0, r[0] - pad), band[0], Math.min(W, r[1] + pad), band[1]].map(function(v) { return Math.round(v * m.k); });
		});
	}

	function r1(v) { return Math.round(v * 10) / 10; }
	function withCourse(mid, half, w, h) {
		var ys = mid.map(function(p) { return p[1]; });
		mid = mid.map(function(p) { return [Math.round(p[0]), r1(p[1])]; });
		return [mid[0][0], Math.round(Math.max(0, Math.min.apply(null, ys) - half)), mid[mid.length - 1][0], Math.round(Math.min(h == null ? Infinity : h, Math.max.apply(null, ys) + half)), { mid: mid, half: r1(half) }];
	}
	function course(l) { return l && l[4] && l[4].mid && l[4].mid.length > 1 ? l[4] : null; }
	function lineYAt(l, x) {
		var c = course(l), i;
		if (!c) return (l[1] + l[3]) / 2;
		var m = c.mid;
		if (x <= m[0][0]) return m[0][1];
		for (i = 1; i < m.length; i++) if (x <= m[i][0]) return m[i - 1][1] + (m[i][1] - m[i - 1][1]) * (x - m[i - 1][0]) / Math.max(1, m[i][0] - m[i - 1][0]);
		return m[m.length - 1][1];
	}
	function linePolygon(l) {
		var c = course(l);
		if (!c) return [[l[0], l[1]], [l[2], l[1]], [l[2], l[3]], [l[0], l[3]]];
		return c.mid.map(function(p) { return [p[0], r1(p[1] - c.half)]; }).concat(c.mid.slice().reverse().map(function(p) { return [p[0], r1(p[1] + c.half)]; }));
	}
	function polygonLine(pts) {
		var n = pts.length / 2, half = n >= 2 && n % 1 === 0 ? (pts[2 * n - 1][1] - pts[0][1]) / 2 : 0, mid = [];
		if (!(half > 0)) return null;
		for (var i = 0; i < n; i++) {
			var a = pts[i], b = pts[2 * n - 1 - i];
			if (Math.abs(a[0] - b[0]) > 1 || Math.abs((b[1] - a[1]) / 2 - half) > 1 || i && a[0] <= pts[i - 1][0]) return null;
			mid.push([a[0], (a[1] + b[1]) / 2]);
		}
		return withCourse(mid, half);
	}
	function moveLine(l, dx, dy) {
		var out = [l[0] + dx, l[1] + dy, l[2] + dx, l[3] + dy], c = course(l);
		if (c) out.push({ mid: c.mid.map(function(p) { return [Math.round(p[0] + dx), r1(p[1] + dy)]; }), half: c.half });
		return out;
	}
	function resizeLine(l, b) {
		var c = course(l);
		if (!c) return b.slice(0, 4);
		var n = Math.max(1, c.mid.length - 1), mid = [], up = b[1] - l[1], down = b[3] - l[3], half = Math.max(2, c.half + (down - up) / 2);
		for (var i = 0; i <= n; i++) { var x = b[0] + (b[2] - b[0]) * i / n; mid.push([x, lineYAt(l, x) + (up + down) / 2]); }
		return withCourse(mid, half);
	}
	function bendLine(l, part, dy, w, h) {
		var c = course(l), mid = c ? c.mid : [], half = c ? c.half : (l[3] - l[1]) / 2, i;
		if (!c) for (i = 0; i <= 8; i++) mid.push([l[0] + (l[2] - l[0]) * i / 8, (l[1] + l[3]) / 2]);
		return withCourse(mid.map(function(p) {
			var t = (p[0] - l[0]) / Math.max(1, l[2] - l[0]) * 2;   // 0 left, 1 middle, 2 right
			return [p[0], clamp(p[1] + dy * Math.max(0, 1 - Math.abs(t - part)), 0, h == null ? Infinity : h)];
		}), half, w, h);
	}
	// cut in two at x; null when x is too near an end
	function splitLine(l, x) {
		x = Math.round(x);
		if (x - l[0] < 8 || l[2] - x < 8) return null;
		return [resizeLine(l, [l[0], l[1], x, l[3]]), resizeLine(l, [x, l[1], l[2], l[3]])].map(function(p, i) {
			// a piece keeps the height of the whole and its own part of the course
			var c = course(l);
			if (!c) return p;
			var a = i ? x : l[0], b = i ? l[2] : x, mid = [[a, lineYAt(l, a)]].concat(c.mid.filter(function(q) { return q[0] > a + 1 && q[0] < b - 1; }), [[b, lineYAt(l, b)]]);
			return withCourse(mid, c.half);
		});
	}
	// two lines as one: halves side by side, or strips one above the other
	function joinLines(a, b) {
		var x0 = Math.min(a[0], b[0]), x1 = Math.max(a[2], b[2]), over = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
		var stacked = over > .5 * Math.min(a[2] - a[0], b[2] - b[0]), level = Math.abs(a[1] + a[3] - b[1] - b[3]) <= 4;
		if (!course(a) && !course(b) && (stacked || level)) return [x0, Math.min(a[1], b[1]), x1, Math.max(a[3], b[3])];
		var reach = function(l) { var c = course(l); return c ? c.half : (l[3] - l[1]) / 2; }, half = Math.max(reach(a), reach(b)), xs = [x0, x1], mid = [];
		[a, b].forEach(function(l) { var c = course(l); xs = xs.concat(c ? c.mid.map(function(p) { return p[0]; }) : [l[0], l[2]]); });
		xs.map(Math.round).sort(function(p, q) { return p - q; }).forEach(function(x) {
			if (mid.length && x - mid[mid.length - 1][0] < 2 && x !== x1) return;
			var on = [a, b].filter(function(l) { return x >= l[0] && x <= l[2]; });
			if (!on.length || mid.length && x <= mid[mid.length - 1][0]) return;
			var top = Math.min.apply(null, on.map(function(l) { return lineYAt(l, x) - reach(l); })), bottom = Math.max.apply(null, on.map(function(l) { return lineYAt(l, x) + reach(l); }));
			if (stacked) half = Math.max(half, (bottom - top) / 2);
			mid.push([x, (top + bottom) / 2]);
		});
		return withCourse(mid, half);
	}
	function lineOrder(a, b, rtl) {
		var from = Math.max(a[0], b[0]), to = Math.min(a[2], b[2]);
		if (from >= to) {
			// pieces of one line, side by side: compare them where they come nearest, not at their middles, for a line may slope
			var left = a[0] < b[0], gap = left ? lineYAt(a, a[2]) - lineYAt(b, b[0]) : lineYAt(a, a[0]) - lineYAt(b, b[2]);
			var half = Math.min.apply(null, [a, b].map(function(l) { var c = course(l); return c ? c.half : (l[3] - l[1]) / 2; }));
			return Math.abs(gap) < half ? (left === !rtl ? -1 : 1) : gap;
		}
		return lineYAt(a, (from + to) / 2) - lineYAt(b, (from + to) / 2);
	}
	function cropSlices(l) {
		var c = course(l);
		if (!c) return [{ x: l[0], y: l[1], w: l[2] - l[0], h: l[3] - l[1] }];
		var step = Math.max(2, Math.round((l[2] - l[0]) / 200)), out = [];
		for (var x = l[0]; x < l[2]; x += step) { var w = Math.min(step, l[2] - x); out.push({ x: x, y: lineYAt(l, x + w / 2) - c.half, w: w, h: 2 * c.half }); }
		return out;
	}

	E.followLines = followLines; E.textBlocks = textBlocks; E.linePolygon = linePolygon; E.polygonLine = polygonLine;
	E.lineYAt = lineYAt; E.moveLine = moveLine; E.resizeLine = resizeLine; E.bendLine = bendLine; E.lineOrder = lineOrder; E.splitLine = splitLine; E.joinLines = joinLines; E.cropSlices = cropSlices;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
