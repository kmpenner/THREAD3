/*
	Guided Edition: pages of a PDF as page images, in the Add material form. PDF.js (js/lib/pdfjs) is loaded when a PDF
	is chosen, and the PDF is read in the browser: it is sent nowhere, and only the pages taken are kept.
	Plain global script, loaded before events-side.js (see index.html).
*/
var pdfjs = null, pdfNow = null; // the PDF chosen: { file, ready: promise of { doc, sha256 }, task, count, at }
var PDF_MOST = 40;

function isPdf(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); }
function pdfClose() { if (pdfNow && pdfNow.task) pdfNow.task.destroy(); pdfNow = null; }

function pdfOpen(file) {
	if (pdfNow && pdfNow.file === file) return pdfNow.ready;
	pdfClose();
	var me = pdfNow = { file: file, task: null, count: 0, at: 1 }, base = new URL('../../js/lib/pdfjs/', document.baseURI).href;
	me.ready = (pdfjs ? Promise.resolve(pdfjs) : import('../../../js/lib/pdfjs/pdf.min.mjs').then(function(m) {
		m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
		return (pdfjs = m);
	}, function() { throw new Error('the PDF reader could not be loaded; it needs a connection the first time'); })).then(function() {
		return file.arrayBuffer();
	}).then(function(buf) {
		var sum = window.crypto && crypto.subtle ? crypto.subtle.digest('SHA-256', buf) : Promise.resolve(null);
		return sum.then(function(h) {
			if (pdfNow !== me) throw new Error('another file was chosen');
			var hex = h ? Array.from(new Uint8Array(h)).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('') : '';
			me.task = pdfjs.getDocument({ data: new Uint8Array(buf), wasmUrl: base + 'wasm/', standardFontDataUrl: base + 'standard_fonts/', cMapUrl: base + 'cmaps/', cMapPacked: true });
			return me.task.promise.then(function(doc) { me.count = doc.numPages; return { doc: doc, sha256: hex }; }, function(e) {
				throw new Error(file.name + (e.name === 'PasswordException' ? ' is locked with a password' : ' could not be opened as a PDF. A download that was refused is often a web page saved under the book’s name'));
			});
		});
	});
	return me.ready;
}

// one page on a canvas, its long side at most `side` pixels and no finer than 400 dpi
function pdfCanvas(doc, n, side) {
	return doc.getPage(n).then(function(page) {
		var v = page.getViewport({ scale: 1 }), cv = document.createElement('canvas');
		v = page.getViewport({ scale: Math.min(400 / 72, side / Math.max(v.width, v.height)) });
		cv.width = Math.round(v.width); cv.height = Math.round(v.height);
		return page.render({ canvas: cv, viewport: v, background: '#ffffff' }).promise.then(function() { page.cleanup(); return cv; });
	});
}
// every pixel nearly the same: a blank page, or a picture PDF.js could not read
function pdfBlank(cv) {
	var s = document.createElement('canvas'); s.width = 200; s.height = 200;
	var c = s.getContext('2d'); c.drawImage(cv, 0, 0, 200, 200);
	var d = c.getImageData(0, 0, 200, 200).data, lo = 255, hi = 0;
	for (var i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); }
	return hi - lo < 12;
}

// the pages asked for in the form -> { plan, images: [{ name, url }], blank: [names] }
function pdfImages(file, prov) {
	var pages = ($('#mPdfPages').val() || '').trim(), printed = ($('#mPdfPrinted').val() || '').trim();
	return pdfOpen(file).then(function(r) {
		if (!pages) throw new Error('give the pages of ' + file.name + ' to add, such as 30-33');
		var link = T3ED.googleBook(prov);
		var plan = T3ED.pdfPlan({ file: file.name, pages: pages, count: r.doc.numPages, printed: printed, source: link ? prov : '', provenance: link ? '' : prov,
			sha256: r.sha256, how: 'made into images with PDF.js ' + pdfjs.version });
		if (plan.pages.length > PDF_MOST) throw new Error('that is ' + plan.pages.length + ' pages; take ' + PDF_MOST + ' at most. An edition goes best with a section of up to about ten');
		P.materials.forEach(function(m) { (m.images || []).forEach(function(im) {
			if (plan.names.indexOf(im.name) >= 0) throw new Error(im.name + ' is already in ' + m.id + '. Remove that first, or take other pages');
		}); });
		var out = { plan: plan, images: [], blank: [] };
		return plan.pages.reduce(function(before, n, i) {
			return before.then(function() {
				$('#matMsg').text('Page ' + (i + 1) + ' of ' + plan.pages.length + '…');
				return pdfCanvas(r.doc, n, 2400);
			}).then(function(cv) {
				if (pdfBlank(cv)) out.blank.push(plan.names[i]);
				out.images.push({ name: plan.names[i], url: cv.toDataURL('image/jpeg', 0.88) });
				cv.width = cv.height = 0;
			});
		}, Promise.resolve()).then(function() { return out; });
	});
}

// a PDF among the files chosen: ask which pages, with the pages to look through
function pdfPick(files) {
	var pdfs = files.filter(isPdf), $box = $('#mPdf').empty();
	if (!pdfs.length) { pdfClose(); return; }
	if (pdfs.length > 1) {
		pdfClose(); $('#mFiles').val(''); $('#mFileList').text('');
		$box.html('<p class="hint err" role="status">One PDF at a time, please. Add the pages of the first, then choose the next.</p>');
		return;
	}
	$box.html('<p class="hint" role="status">Opening ' + esc(pdfs[0].name) + '…</p>');
	pdfOpen(pdfs[0]).then(function(r) {
		var n = r.doc.numPages;
		$('#mPdf').html('<label for="mPdfPages">Pages of the PDF to add (it has ' + n + ')</label><input type="text" id="mPdfPages" placeholder="such as 30-33"' + (n === 1 ? ' value="1"' : '') + '>'
			+ '<label for="mPdfPrinted">Number printed on the first of them (optional)</label><input type="text" id="mPdfPrinted" inputmode="numeric" size="6">'
			+ '<div class="u-row" style="margin-top:.4rem"><button type="button" id="mPdfBack" aria-label="Previous page of the PDF">‹</button><label for="mPdfAt">Look at page</label><input type="number" id="mPdfAt" min="1" max="' + n + '" value="1" style="width:5.5em"><button type="button" id="mPdfOn" aria-label="Next page of the PDF">›</button></div>'
			+ '<div id="mPdfView" style="margin:.4rem 0"></div>');
		pdfLook(1);
	}).catch(function(e) {
		if (pdfNow && pdfNow.file !== pdfs[0]) return;
		pdfNow = null;
		$('#mPdf').html('<p class="hint err" role="status">' + esc(e.message) + '.</p>');
	});
}
function pdfLook(n) {
	var me = pdfNow;
	if (!me || !me.count) return;
	n = me.at = Math.max(1, Math.min(me.count, Math.round(n) || 1));
	$('#mPdfAt').val(n);
	me.ready.then(function(r) { return pdfNow === me && me.at === n ? pdfCanvas(r.doc, n, 1000) : null; }).then(function(cv) {
		if (!cv || pdfNow !== me || me.at !== n) return;
		cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Page ' + n + ' of the PDF');
		cv.style.cssText = 'max-width:100%;border:1px solid var(--t3-border, #999)';
		$('#mPdfView').empty().append(cv);
	}).catch(function(e) { if (pdfNow === me && me.at === n) $('#mPdfView').text('Page ' + n + ' could not be shown: ' + e.message); });
}
$(document).on('click', '#mPdfBack', function() { if (pdfNow) pdfLook(pdfNow.at - 1); });
$(document).on('click', '#mPdfOn', function() { if (pdfNow) pdfLook(pdfNow.at + 1); });
$(document).on('change', '#mPdfAt', function() { pdfLook(+this.value); });
$(document).on('change', '#mPdfPages', function() { var m = /\d+/.exec(this.value); if (m) pdfLook(+m[0]); });
