/*
	Line boxes (Layout): the curator sets a box round each column and each
	written line of a page image, by dragging the edges and corners of
	boxes the ink finder proposes (T3ED.findBoxes). Saved to
	P.lineBoxes['<material>/<image>'] with a JPEG crop per line, which
	Transcribe and Reread send beside the whole page (edition/inputs.js).
*/
var Boxes = (function() {
	'use strict';
	var st = null;   // { m, im, key, img, scale, data, sel: {col, line} }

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
			+ '<p class="hint u-m0">A box round each column and each written line. Find lines proposes them from the ink; drag a box to move it, its edges or corners to resize it. Select a box and press Delete to remove it.</p>'
			+ '<div class="t3b-bar"><select id="t3bImg">' + ims.map(function(x, i) { return '<option value="' + i + '">' + esc(x.key) + (T3ED.boxesFor(P, x.m.id, x.im.name) ? ' ✓' : '') + '</option>'; }).join('') + '</select>'
			+ ' <label class="hint">Columns <input type="number" id="t3bCols" min="1" max="6" value="1" style="width:3.5em"></label>'
			+ ' <button id="t3bFind">Find lines</button> <button id="t3bAsk" title="Ask the model for boxes instead of the ink finder (costs a call; the ink finder is steadier)">Ask the model</button> <button id="t3bAdd">Add line</button> <button id="t3bDel">Delete box</button> <label class="hint" title="Helps clear hands; on faint or crowded scripts it made readings worse in testing"><input type="checkbox" id="t3bSend"> Send line crops to Transcribe and Reread</label> <label class="hint" title="In Reread, each line the blind reading disputes is read once more from its crop alone, shown neither reading (about one small call per disputed line, up to 40)"><input type="checkbox" id="t3bCheck"' + (P.lineCheck === false ? '' : ' checked') + '> Blind line check in Reread</label> <button id="t3bSave" class="primary">Save boxes</button> <button id="t3bClear" class="link">Clear page</button> <span id="t3bMsg" class="hint"></span></div>'
			+ '<div id="t3bStage" class="t3b-stage" tabindex="0"></div></details>';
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
			st = { m: x.m, im: x.im, key: x.key, img: img, sel: null,
				data: have ? JSON.parse(JSON.stringify({ width: have.width, height: have.height, columns: have.columns, words: have.words, graft: have.graft })) : { width: img.naturalWidth, height: img.naturalHeight, columns: [] } };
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
		var w = stage.clientWidth || 800;
		st.scale = w / st.data.width;
		stage.innerHTML = '';
		stage.style.height = Math.round(st.data.height * st.scale) + 'px';
		stage.style.backgroundImage = 'url("' + st.img.src.replace(/"/g, '%22') + '")';
		st.data.columns.forEach(function(c, ci) {
			box(stage, c.box, { col: ci, line: -1 }, 'col', 'column ' + (ci + 1));
			c.lines.forEach(function(l, li) { box(stage, l, { col: ci, line: li }, 'line', (st.data.columns.length > 1 ? (ci + 1) + '.' : '') + (li + 1)); });
		});
		msg(T3ED.lineCount(st.data) + ' lines in ' + st.data.columns.length + ' column' + (st.data.columns.length === 1 ? '' : 's'));
	}
	function ref(r) { return r.line < 0 ? st.data.columns[r.col].box : st.data.columns[r.col].lines[r.line]; }
	function box(stage, b, r, cls, label) {
		var k = st.scale, d = document.createElement('div');
		d.className = 't3b-box t3b-' + cls + (st.sel && st.sel.col === r.col && st.sel.line === r.line ? ' t3b-sel' : '');
		d.style.left = b[0] * k + 'px'; d.style.top = b[1] * k + 'px'; d.style.width = (b[2] - b[0]) * k + 'px'; d.style.height = (b[3] - b[1]) * k + 'px';
		d.innerHTML = '<span class="t3b-lbl">' + esc(label) + '</span>' + ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(function(h) { return '<i class="t3b-h t3b-' + h + '" data-h="' + h + '"></i>'; }).join('');
		d.addEventListener('pointerdown', function(e) { start(e, r, e.target.getAttribute('data-h') || 'move', d); });
		stage.appendChild(d);
	}
	function start(e, r, h, el) {
		e.preventDefault(); e.stopPropagation();
		st.sel = r;
		var b0 = ref(r).slice(), x0 = e.clientX, y0 = e.clientY, k = st.scale;
		$('#t3bStage .t3b-sel').removeClass('t3b-sel'); $(el).addClass('t3b-sel');
		el.setPointerCapture(e.pointerId);
		function mv(ev) {
			var dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k, b = ref(r), W = st.data.width, H = st.data.height;
			if (h === 'move') { dx = Math.max(-b0[0], Math.min(W - b0[2], dx)); dy = Math.max(-b0[1], Math.min(H - b0[3], dy)); b[0] = b0[0] + dx; b[2] = b0[2] + dx; b[1] = b0[1] + dy; b[3] = b0[3] + dy; }
			else {
				if (/w/.test(h)) b[0] = Math.max(0, Math.min(b0[2] - 4, b0[0] + dx));
				if (/e/.test(h)) b[2] = Math.min(W, Math.max(b0[0] + 4, b0[2] + dx));
				if (/n/.test(h)) b[1] = Math.max(0, Math.min(b0[3] - 4, b0[1] + dy));
				if (/s/.test(h)) b[3] = Math.min(H, Math.max(b0[1] + 4, b0[3] + dy));
			}
			el.style.left = b[0] * k + 'px'; el.style.top = b[1] * k + 'px'; el.style.width = (b[2] - b[0]) * k + 'px'; el.style.height = (b[3] - b[1]) * k + 'px';
		}
		function up() {
			el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up);
			var b = ref(r); for (var i = 0; i < 4; i++) b[i] = Math.round(b[i]);
			if (r.line >= 0) st.data.columns[r.col].lines.sort(function(a, c) { return a[1] - c[1]; });
			draw();
		}
		el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
	}

	function find() {
		if (!st) return;
		try { st.data = T3ED.findBoxes(gray(st.img), st.data.width, st.data.height, +$('#t3bCols').val() || 1); }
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
			st.data = b; st.sel = null; draw();
			msg(T3ED.lineCount(b) + ' lines from the model' + (r.usage && r.usage.cost ? ' ($' + (+r.usage.cost).toFixed(3) + ')' : '') + '. Check them: model boxes are often tight or shifted.');
		}, function(e) { msg('The model call failed: ' + (e && e.message || e)); });
	}
	// the latest transcription of this page: Reread's if drafted, else Transcribe's
	function transcription() {
		var out = null;
		['reread', 'transcribe'].some(function(s) {
			var ph = P.phases && P.phases[s], c = ph && ph.cycles && ph.cycles[ph.cycles.length - 1], w = c && c.curated && c.curated.WORK;
			if (!w) return false;
			var L = T3ED.transcriptionLines(w, st.im.name);
			if (L.length) out = { stage: s, lines: L };
			return !!out;
		});
		return out;
	}
	function add() {
		if (!st) return;
		if (!st.data.columns.length) st.data.columns.push({ box: [0, 0, st.data.width, st.data.height], lines: [] });
		var ci = st.sel ? st.sel.col : 0, c = st.data.columns[ci], last = c.lines[c.lines.length - 1];
		var hgt = last ? last[3] - last[1] : Math.round(st.data.height / 30), y = last ? Math.min(st.data.height - hgt, last[3]) : c.box[1];
		c.lines.push([c.box[0], y, c.box[2], y + hgt]);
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
				var w = l[2] - l[0], h = l[3] - l[1], k = Math.min(1, 1600 / w), cv = document.createElement('canvas');
				cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
				cv.getContext('2d').drawImage(st.img, l[0], l[1], w, h, 0, 0, cv.width, cv.height);
				out.push({ col: ci + 1, n: li + 1, url: cv.toDataURL('image/jpeg', 0.85) });
			});
		});
		return out;
	}
	function saveBoxes() {
		if (!st) return;
		P.lineBoxes = P.lineBoxes || {};
		var rec = { width: st.data.width, height: st.data.height, columns: st.data.columns, words: st.data.words, graft: st.data.graft, sendCrops: $('#t3bSend').prop('checked') };
		try { rec.crops = crops(); } catch (e) { msg('Saved the boxes, but this image\'s server does not allow cropping, so no line crops go to the model.'); }
		P.lineBoxes[st.key] = rec;
		save();
		if (rec.crops) msg('Saved ' + T3ED.lineCount(rec) + ' boxes' + (rec.sendCrops ? '; ' + rec.crops.length + ' line crops go to Transcribe and Reread.' : '. Line crops are not sent (tick the box to send them).'));
	}
	function clear() { if (st) { st.data.columns = []; st.sel = null; draw(); } }

	document.addEventListener('toggle', function(e) { if (e.target.matches && e.target.matches('details[data-fold="layout:boxes"]') && e.target.open) { st = null; load(+$('#t3bImg').val() || 0); } }, true);
	$(document).on('change', '#t3bImg', function() { load(+this.value); });
	$(document).on('change', '#t3bCheck', function() { P.lineCheck = this.checked ? undefined : false; save(); });
	$(document).on('click', '#t3bFind', find).on('click', '#t3bAsk', ask).on('click', '#t3bAdd', add).on('click', '#t3bDel', del).on('click', '#t3bSave', saveBoxes).on('click', '#t3bClear', clear);
	$(document).on('keydown', '#t3bStage', function(e) { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); } });

	return { panelHTML: panelHTML, _state: function() { return st; } };
})();
