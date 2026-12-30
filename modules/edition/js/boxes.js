/*
	Line boxes (Layout): the curator sets a box round each column and each
	written line of a page image, by dragging the edges and corners of
	boxes the ink finder proposes (T3ED.findBoxes). A line that slopes or
	bends is drawn as it runs, with three round handles to bend it, and its
	crop is cut along it, so the crop is level. Saved to
	P.lineBoxes['<material>/<image>'] with a JPEG crop per line, which
	Transcribe and Reread send beside the whole page (edition/inputs.js).
*/
var Boxes = (function() {
	'use strict';
	var st = null;   // { m, im, key, img, scale, data, sel: {col, line}, area, tool: 'split' | 'join', first, was, undo, redo }
	var ZOOM = [1, 1.5, 2, 3, 4, 6], zoom = 1;

	function imagesWithKeys() {
		var out = [];
		(P.materials || []).forEach(function(m) { (m.images || []).forEach(function(im) { if (im.url) out.push({ m: m, im: im, key: m.id + '/' + im.name }); }); });
		return out;
	}
	function panelHTML(s) {
		if (s !== 'layout' && s !== 'transcribe' && s !== 'reread') return '';
		var ims = imagesWithKeys();
		if (!ims.length) return '';
		var set = ims.filter(function(x) { return T3ED.boxesFor(P, x.m.id, x.im.name); }).length;
		return '<details class="block fold" data-fold="layout:boxes"><summary class="u-pointer"><strong>Line boxes</strong> <span class="hint">' + set + ' of ' + ims.length + ' page' + (ims.length > 1 ? 's' : '') + ' set; Transcribe and Reread can read a crop of each line</span></summary>'
			+ '<p class="hint u-m0">A box round each column and each written line. Find lines proposes them from the ink and follows each line where it slopes or bends. If it takes in notes or the edge of the page, press Draw text area, drag a box round the main text (one for each column), and press Find lines again. Drag a line to move it, its square handles to resize it, its round ones to bend it. Split line and Join lines work by clicking lines; Undo takes back any change. Select a box and press Delete to remove it.</p>'
			+ '<div class="t3b-bar"><select id="t3bImg">' + ims.map(function(x, i) { return '<option value="' + i + '">' + esc(x.key) + (T3ED.boxesFor(P, x.m.id, x.im.name) ? ' ✓' : '') + '</option>'; }).join('') + '</select>'
			+ ' <label class="hint">Columns <input type="number" id="t3bCols" min="1" max="6" value="1" style="width:3.5em"></label>'
			+ ' <button id="t3bArea" aria-pressed="false">Draw text area</button> <button id="t3bFind">Find lines</button> <button id="t3bAsk" title="Ask the model for boxes instead of the ink finder (costs a call; the ink finder is steadier)">Ask the model</button> <button id="t3bAdd">Add line</button> <button id="t3bSplit" aria-pressed="false" title="Then click a line where it should be cut">Split line</button> <button id="t3bJoin" aria-pressed="false" title="Then click the two lines that belong together">Join lines</button> <button id="t3bDel">Delete box</button> <button id="t3bUndo" title="Ctrl+Z" disabled>Undo</button> <button id="t3bRedo" title="Ctrl+Shift+Z" disabled>Redo</button> <span role="group" aria-label="Zoom"><button id="t3bOut" aria-label="Zoom out">−</button> <span id="t3bZoom" class="hint">100%</span> <button id="t3bIn" aria-label="Zoom in">+</button></span> <label class="hint" title="Helps clear hands; on faint or crowded scripts it made readings worse in testing"><input type="checkbox" id="t3bSend"> Send line crops to Transcribe and Reread</label> <label class="hint" title="In Reread, each line the blind reading disputes is read once more from its crop alone, shown neither reading (about one small call per disputed line, up to 40)"><input type="checkbox" id="t3bCheck"' + (P.lineCheck === false ? '' : ' checked') + '> Blind line check in Reread</label> <button id="t3bSave" class="primary">Save boxes</button> <button id="t3bClear" class="link">Clear page</button> <span id="t3bMsg" class="hint"></span></div>'
			+ '<div id="t3bView" class="t3b-view"><div id="t3bStage" class="t3b-stage" tabindex="0"></div></div></details>';
	}

	function gray(img) {
		var c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
		var x = c.getContext('2d'); x.drawImage(img, 0, 0);
		var d = x.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
		for (var i = 0; i < g.length; i++) g[i] = (d[4 * i] * 0.299 + d[4 * i + 1] * 0.587 + d[4 * i + 2] * 0.114) | 0;
		return g;
	}
	function load(i) {
		var x = imagesWithKeys()[i];
		if (!x) return;
		var img = new Image();
		img.crossOrigin = 'anonymous';
		img.onload = function() {
			var have = P.lineBoxes && P.lineBoxes[x.key];
			st = { m: x.m, im: x.im, key: x.key, img: img, sel: null, undo: [], redo: [],
				data: have ? JSON.parse(JSON.stringify({ width: have.width, height: have.height, columns: have.columns, words: have.words, graft: have.graft, asked: have.asked ? JSON.stringify(have.columns) : undefined })) : { width: img.naturalWidth, height: img.naturalHeight, columns: [] } };
			$('#t3bSend').prop('checked', !!(have && have.sendCrops));
			draw();
		};
		img.onerror = function() { msg('Cannot load this image.'); };
		img.src = x.im.url;
	}
	function msg(t) { $('#t3bMsg').text(t); }

	function draw() {
		var stage = document.getElementById('t3bStage');
		if (!stage || !st) return;
		remember();
		stage.style.width = zoom * 100 + '%';
		$('#t3bView').toggleClass('t3b-zoomed', zoom > 1);
		$('#t3bZoom').text(Math.round(zoom * 100) + '%');
		$('#t3bOut').prop('disabled', zoom === ZOOM[0]); $('#t3bIn').prop('disabled', zoom === ZOOM[ZOOM.length - 1]);
		$('#t3bUndo').prop('disabled', !st.undo.length); $('#t3bRedo').prop('disabled', !st.redo.length);
		$('#t3bSplit').attr('aria-pressed', String(st.tool === 'split')); $('#t3bJoin').attr('aria-pressed', String(st.tool === 'join'));
		if (st.tool) stage.setAttribute('data-tool', st.tool); else stage.removeAttribute('data-tool');
		var w = stage.clientWidth || 800;
		st.scale = w / st.data.width;
		stage.innerHTML = '';
		stage.style.height = Math.round(st.data.height * st.scale) + 'px';
		stage.style.backgroundImage = 'url("' + st.img.src.replace(/"/g, '%22') + '")';
		st.data.columns.forEach(function(c, ci) {
			box(stage, c.box, { col: ci, line: -1 }, 'col', 'column ' + (ci + 1));
			c.lines.forEach(function(l, li) { box(stage, l, { col: ci, line: li }, 'line', (st.data.columns.length > 1 ? (ci + 1) + '.' : '') + (li + 1)); });
		});
		$('#t3bArea').attr('aria-pressed', String(!!st.area));
		if (st.area) areaLayer(stage);
		msg(T3ED.lineCount(st.data) + ' lines in ' + st.data.columns.length + ' column' + (st.data.columns.length === 1 ? '' : 's') + (st.area ? '. Drag a box round the main text.' : '.' + countNote()));
	}
	// every change ends in draw(), so this is where the state before it is kept
	function remember() {
		var now = JSON.stringify(st.data);
		if (st.was && st.was !== now) { st.undo.push(st.was); if (st.undo.length > 100) st.undo.shift(); st.redo = []; }
		st.was = now;
	}
	function back(from, to) {
		if (!st || !st[from].length) return;
		st[to].push(st.was); st.was = st[from].pop(); st.data = JSON.parse(st.was);
		st.sel = null; st.first = null; draw();
	}
	// zoom about a point of the window, or else its middle; the page stays where it was under that point
	function zoomTo(step, cx, cy) {
		if (!st) return;
		var v = document.getElementById('t3bView'), r = v.getBoundingClientRect(), i = Math.max(0, Math.min(ZOOM.length - 1, ZOOM.indexOf(zoom) + step)), b = st.sel && ref(st.sel);
		if (ZOOM[i] === zoom) return;
		var x = cx == null ? v.clientWidth / 2 : cx - r.left, y = cy == null ? v.clientHeight / 2 : cy - r.top, k = st.scale;
		var px = b && cx == null ? (b[0] + b[2]) / 2 : (v.scrollLeft + x) / k, py = b && cx == null ? (b[1] + b[3]) / 2 : (v.scrollTop + y) / k;
		zoom = ZOOM[i]; draw();
		if (cy == null) y = v.clientHeight / 2;
		v.scrollLeft = px * st.scale - x; v.scrollTop = py * st.scale - y;
	}
	var HOW = { split: 'Click a line where it should be cut.', join: 'Click the first of the two lines.' };
	function tool(t) {
		if (!st) return;
		st.tool = st.tool === t ? null : t; st.first = null; st.area = false; st.sel = null; draw();
		if (st.tool) { msg(HOW[st.tool]); document.getElementById('t3bStage').focus({ preventScroll: true }); }
	}
	function columnAt(x, own) {
		var inside = function(c) { return x >= c.box[0] && x <= c.box[2]; };
		if (inside(st.data.columns[own])) return own;
		var i = st.data.columns.findIndex(inside);
		return i < 0 ? own : i;
	}
	function order(a, b) { return T3ED.lineOrder(a, b, T3ED.textDir(P.item && P.item.language) === 'rtl'); }
	function put(col, l) { var L = st.data.columns[col].lines; L.push(l); L.sort(order); return { col: col, line: L.indexOf(l) }; }
	function useTool(e, r) {
		if (r.line < 0) return;
		var l = ref(r), x = (e.clientX - document.getElementById('t3bStage').getBoundingClientRect().left) / st.scale;
		if (st.tool === 'split') {
			var two = T3ED.splitLine(l, x);
			if (!two) { msg('Too near the end of the line. Click further in.'); return; }
			st.data.columns[r.col].lines.splice(r.line, 1);
			two.forEach(function(p) { put(columnAt((p[0] + p[2]) / 2, r.col), p); });
			draw(); msg('Cut in two. Click another line, or press Esc.' + countNote());
			return;
		}
		if (!st.first) { st.first = l; st.sel = r; draw(); msg('Now click the line it belongs with.'); return; }
		if (st.first === l) { st.first = null; st.sel = null; draw(); msg(HOW.join); return; }
		var one = T3ED.joinLines(st.first, l), col = st.sel.col;
		st.data.columns.forEach(function(c) { c.lines = c.lines.filter(function(q) { return q !== l && q !== st.first; }); });
		st.first = null; st.sel = null; put(col, one); draw();
		msg('Joined. Click the first of another pair, or press Esc.' + countNote());
	}
	// how the boxes compare with the text of this page, if it has been transcribed
	function counts() {
		var all = Object.assign({}, P, { lineBoxes: Object.assign({}, P.lineBoxes) }), r = null;
		all.lineBoxes[st.key] = st.data;
		['reread', 'transcribe'].some(function(s) {
			var ph = P.phases && P.phases[s], c = ph && ph.cycles && ph.cycles[ph.cycles.length - 1], w = c && c.curated && c.curated.WORK || ph && ph.approved && ph.approved.WORK;
			if (w) r = T3ED.lineCounts(all, st.key, w);
			return !!r;
		});
		return r;
	}
	function countNote() {
		var c = T3ED.lineCount(st.data) ? counts() : null;
		return !c ? '' : c.same ? ' The transcription has the same.' : ' The transcription has ' + c.text.join(' + ') + ', the boxes ' + c.found.join(' + ') + '. One of them is wrong, or a note is counted in only one.';
	}
	function areaLayer(stage) {
		var lay = document.createElement('div'), a = null;
		lay.className = 't3b-area';
		lay.addEventListener('pointerdown', function(e) {
			e.preventDefault(); lay.setPointerCapture(e.pointerId);
			var r = lay.getBoundingClientRect(), d = document.createElement('div'), x0 = e.clientX - r.left, y0 = e.clientY - r.top;
			d.className = 't3b-box t3b-col'; lay.appendChild(d);
			function mv(ev) {
				var x = Math.max(0, Math.min(r.width, ev.clientX - r.left)), y = Math.max(0, Math.min(r.height, ev.clientY - r.top));
				a = [Math.min(x, x0), Math.min(y, y0), Math.max(x, x0), Math.max(y, y0)];
				d.style.left = a[0] + 'px'; d.style.top = a[1] + 'px'; d.style.width = a[2] - a[0] + 'px'; d.style.height = a[3] - a[1] + 'px';
			}
			lay.addEventListener('pointermove', mv);
			lay.addEventListener('pointerup', function() {
				st.area = false;
				if (a && a[2] - a[0] > 10 && a[3] - a[1] > 10) {
					// the first area drawn replaces the columns that were only proposed
					st.data.columns = st.data.columns.filter(function(c) { return c.drawn; });
					st.data.columns.push({ box: a.map(function(v) { return Math.round(v / st.scale); }), lines: [], drawn: true });
					st.data.columns.sort(function(p, q) { return p.box[0] - q.box[0]; });
					st.sel = null;
				}
				draw();
				if (a) msg('Text area set. Draw another for the next column, or press Find lines.');
			}, { once: true });
		});
		stage.appendChild(lay);
	}
	function ref(r) { return r.line < 0 ? st.data.columns[r.col].box : st.data.columns[r.col].lines[r.line]; }
	function box(stage, b, r, cls, label) {
		var k = st.scale, d = document.createElement('div');
		d.className = 't3b-box t3b-' + cls + (st.sel && st.sel.col === r.col && st.sel.line === r.line ? ' t3b-sel' : '');
		d.style.left = b[0] * k + 'px'; d.style.top = b[1] * k + 'px'; d.style.width = (b[2] - b[0]) * k + 'px'; d.style.height = (b[3] - b[1]) * k + 'px';
		d.innerHTML = '<span class="t3b-lbl">' + esc(label) + '</span>' + ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function(h) { return '<i class="t3b-h t3b-' + h + '" data-h="' + h + '"></i>'; }).join('');
		if (r.line >= 0) { course(d, b); d.insertAdjacentHTML('beforeend', [0, 1, 2].map(function(p) { return '<i class="t3b-h t3b-bend" data-bend="' + p + '" title="Drag up or down to bend the line"></i>'; }).join('')); bends(d, b); }
		d.addEventListener('pointerdown', function(e) { start(e, r, e.target.getAttribute('data-bend') || e.target.getAttribute('data-h') || 'move', d); });
		stage.appendChild(d);
	}
	// the line drawn as it runs, inside its box
	function course(d, b) {
		var old = d.querySelector('svg'), k = st.scale;
		if (old) old.remove();
		d.classList.toggle('t3b-bent', !!b[4]);
		if (!b[4]) return;
		var pts = function(l) { return l.map(function(p) { return ((p[0] - b[0]) * k).toFixed(1) + ',' + ((p[1] - b[1]) * k).toFixed(1); }).join(' '); };
		d.insertAdjacentHTML('afterbegin', '<svg aria-hidden="true"><polygon points="' + pts(T3ED.linePolygon(b)) + '"/><polyline points="' + pts(b[4].mid) + '"/></svg>');
	}
	function bends(d, b) {
		d.querySelectorAll('.t3b-bend').forEach(function(h, i) {
			var x = b[0] + (b[2] - b[0]) * i / 2;
			h.style.left = (x - b[0]) * st.scale - 6 + 'px'; h.style.top = (T3ED.lineYAt(b, x) - b[1]) * st.scale - 6 + 'px';
		});
	}
	function start(e, r, h, el) {
		e.preventDefault(); e.stopPropagation();
		// or the keys would go to whatever had the focus before
		document.getElementById('t3bStage').focus({ preventScroll: true });
		if (st.tool) { useTool(e, r); return; }
		st.sel = r;
		var moved = false, b0 = ref(r).slice(), x0 = e.clientX, y0 = e.clientY, k = st.scale;
		$('#t3bStage .t3b-sel').removeClass('t3b-sel'); $(el).addClass('t3b-sel');
		el.setPointerCapture(e.pointerId);
		function mv(ev) {
			var dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k, b = ref(r), W = st.data.width, H = st.data.height;
			var line = r.line >= 0 && (b0[4] || /^[012]$/.test(h)), set = function(l) { b = st.data.columns[r.col].lines[r.line] = l; };
			moved = moved || Math.abs(dx) + Math.abs(dy) > 1;
			if (/^[012]$/.test(h)) set(T3ED.bendLine(b0, +h, dy, W, H));
			else if (line && h === 'move') set(T3ED.moveLine(b0, Math.max(-b0[0], Math.min(W - b0[2], dx)), Math.max(-b0[1], Math.min(H - b0[3], dy))));
			else if (line) set(T3ED.resizeLine(b0, [/w/.test(h) ? Math.max(0, Math.min(b0[2] - 4, b0[0] + dx)) : b0[0], /n/.test(h) ? b0[1] + dy : b0[1], /e/.test(h) ? Math.min(W, Math.max(b0[0] + 4, b0[2] + dx)) : b0[2], /s/.test(h) ? b0[3] + dy : b0[3]]));
			else if (h === 'move') { dx = Math.max(-b0[0], Math.min(W - b0[2], dx)); dy = Math.max(-b0[1], Math.min(H - b0[3], dy)); b[0] = b0[0] + dx; b[2] = b0[2] + dx; b[1] = b0[1] + dy; b[3] = b0[3] + dy; }
			else {
				if (/w/.test(h)) b[0] = Math.max(0, Math.min(b0[2] - 4, b0[0] + dx));
				if (/e/.test(h)) b[2] = Math.min(W, Math.max(b0[0] + 4, b0[2] + dx));
				if (/n/.test(h)) b[1] = Math.max(0, Math.min(b0[3] - 4, b0[1] + dy));
				if (/s/.test(h)) b[3] = Math.min(H, Math.max(b0[1] + 4, b0[3] + dy));
			}
			if (r.line >= 0) { course(el, b); bends(el, b); }
			el.style.left = b[0] * k + 'px'; el.style.top = b[1] * k + 'px'; el.style.width = (b[2] - b[0]) * k + 'px'; el.style.height = (b[3] - b[1]) * k + 'px';
		}
		function up() {
			el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up);
			if (!moved) { draw(); return; }   // only selected: nothing to undo
			var b = ref(r); for (var i = 0; i < 4; i++) b[i] = Math.round(b[i]);
			if (r.line >= 0) { st.data.columns[r.col].lines.sort(order); st.sel = { col: r.col, line: st.data.columns[r.col].lines.indexOf(b) }; }
			else st.data.columns[r.col].drawn = true;   // set by hand: Find lines looks inside it
			draw();
		}
		el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
	}

	function find() {
		if (!st) return;
		var drawn = st.data.columns.filter(function(c) { return c.drawn; });
		try {
			st.data = T3ED.findBoxes(gray(st.img), st.data.width, st.data.height, +$('#t3bCols').val() || 1, drawn.map(function(c) { return c.box; }));
			if (drawn.length) st.data.columns.forEach(function(c) { c.drawn = true; });
		}
		catch (e) { msg('Cannot read this image\'s pixels (its server does not allow it): draw the boxes by hand.'); return; }
		st.sel = null; draw();
	}
	function ask() {
		if (!st) return;
		var k = Math.min(1, 2000 / Math.max(st.data.width, st.data.height)), cv = document.createElement('canvas'), w = st.data.width, h = st.data.height;
		cv.width = Math.round(w * k); cv.height = Math.round(h * k);
		var url;
		try { cv.getContext('2d').drawImage(st.img, 0, 0, cv.width, cv.height); url = cv.toDataURL('image/jpeg', 0.85); }
		catch (e) { url = st.im.url; }
		msg('Asking the model…');
		T3LLM.complete({ parts: [{ type: 'image_url', image_url: { url: url } }, { type: 'text', text: T3ED.modelBoxesPrompt(+$('#t3bCols').val() || 1) }] }, { settings: { effort: 'low' } }).then(function(r) {
			var b = T3ED.parseModelBoxes(r.text, w, h);
			if (!T3ED.lineCount(b)) { msg('The model returned no boxes I could read.'); return; }
			// until something is moved they are the model's, which is too rough for Kraken to read by
			b.asked = JSON.stringify(b.columns);
			st.data = b; st.sel = null; draw();
			msg(T3ED.lineCount(b) + ' lines from the model' + (r.usage && r.usage.cost ? ' ($' + (+r.usage.cost).toFixed(3) + ')' : '') + '. Check them: model boxes are often tight or shifted.');
		}, function(e) { msg('The model call failed: ' + (e && e.message || e)); });
	}
	function add() {
		if (!st) return;
		if (!st.data.columns.length) st.data.columns.push({ box: [0, 0, st.data.width, st.data.height], lines: [] });
		var ci = st.sel ? st.sel.col : 0, c = st.data.columns[ci], last = c.lines[c.lines.length - 1];
		var hgt = last ? last[3] - last[1] : Math.round(st.data.height / 30), y = last ? Math.min(st.data.height - hgt, last[3]) : c.box[1];
		// after a line that slopes, one with the same slope
		if (last && last[4]) c.lines.push(T3ED.moveLine(last, 0, Math.min(st.data.height - last[3], Math.round(last[4].half * 1.6))));
		else c.lines.push([c.box[0], y, c.box[2], y + hgt]);
		st.sel = { col: ci, line: c.lines.length - 1 }; draw();
	}
	function del() {
		if (!st || !st.sel) return;
		if (st.sel.line < 0) st.data.columns.splice(st.sel.col, 1); else st.data.columns[st.sel.col].lines.splice(st.sel.line, 1);
		st.sel = null; draw();
	}
	function crops() {
		var out = [];
		st.data.columns.forEach(function(c, ci) {
			c.lines.forEach(function(l, li) {
				var w = l[2] - l[0], h = l[4] ? 2 * l[4].half : l[3] - l[1], k = Math.min(1, 1600 / w), cv = document.createElement('canvas');
				cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
				var cx = cv.getContext('2d');
				cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
				// slice by slice along the line, so that it comes out level; each a pixel wide of the next, to leave no seam
				T3ED.cropSlices(l).forEach(function(s) { var to = Math.round((s.x - l[0]) * k), wide = Math.ceil(s.w * k) + 1; cx.drawImage(st.img, s.x, s.y, wide / k, s.h, to, 0, wide, cv.height); });
				out.push({ col: ci + 1, n: li + 1, url: cv.toDataURL('image/jpeg', 0.85) });
			});
		});
		return out;
	}
	function saveBoxes() {
		if (!st) return;
		P.lineBoxes = P.lineBoxes || {};
		var rec = { width: st.data.width, height: st.data.height, columns: st.data.columns, words: st.data.words, graft: st.data.graft, sendCrops: $('#t3bSend').prop('checked') };
		if (st.data.asked && st.data.asked === JSON.stringify(st.data.columns)) rec.asked = true;
		try { rec.crops = crops(); } catch (e) { msg('Saved the boxes, but this image\'s server does not allow cropping, so no line crops go to the model.'); }
		P.lineBoxes[st.key] = rec;
		save();
		var c = counts();
		if (rec.crops && c && !c.same) msg('Saved ' + T3ED.lineCount(rec) + ' boxes.' + countNote() + ' Until they agree, no crop is used, since it could show the wrong line.');
		else if (rec.crops) msg('Saved ' + T3ED.lineCount(rec) + ' boxes' + (rec.sendCrops ? '; ' + rec.crops.length + ' line crops go to Transcribe and Reread.' : '. Line crops are not sent (tick the box to send them).'));
	}
	function clear() { if (st) { st.data.columns = []; st.sel = null; draw(); } }

	document.addEventListener('toggle', function(e) { if (e.target.matches && e.target.matches('details[data-fold="layout:boxes"]') && e.target.open) { st = null; load(+$('#t3bImg').val() || 0); } }, true);
	$(document).on('change', '#t3bImg', function() { load(+this.value); });
	$(document).on('change', '#t3bCheck', function() { P.lineCheck = this.checked ? undefined : false; save(); });
	$(document).on('click', '#t3bArea', function() { if (st) { st.area = !st.area; st.tool = null; draw(); } }).on('click', '#t3bFind', find).on('click', '#t3bAsk', ask).on('click', '#t3bAdd', add).on('click', '#t3bDel', del).on('click', '#t3bSplit', function() { tool('split'); }).on('click', '#t3bJoin', function() { tool('join'); })
		.on('click', '#t3bUndo', function() { back('undo', 'redo'); }).on('click', '#t3bRedo', function() { back('redo', 'undo'); }).on('click', '#t3bIn', function() { zoomTo(1); }).on('click', '#t3bOut', function() { zoomTo(-1); })
		.on('click', '#t3bSave', saveBoxes).on('click', '#t3bClear', clear);
	$(document).on('keydown', 'details[data-fold="layout:boxes"]', function(e) {
		if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
		if ((e.key === 'Delete' || e.key === 'Backspace') && e.target.id === 't3bStage') { e.preventDefault(); del(); }
		else if (e.key === 'Escape' && st && st.tool) { e.preventDefault(); tool(st.tool); }
		else if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); if (e.shiftKey || /y/i.test(e.key)) back('redo', 'undo'); else back('undo', 'redo'); }
	});
	document.addEventListener('wheel', function(e) {
		if (!e.ctrlKey || !st || !e.target.closest || !e.target.closest('#t3bView')) return;
		e.preventDefault(); zoomTo(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY);
	}, { passive: false });

	return { panelHTML: panelHTML, _state: function() { return st; } };
})();
