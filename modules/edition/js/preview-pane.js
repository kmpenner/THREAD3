/*
	Guided Edition: the edition preview in Curate.
	One page at a time, with three views that can be combined: the page image,
	the diplomatic transcription, and the full reading text (hovers, notes,
	apparatus), each rendered by the publish layer (T3PUB.html) from
	T3ED.previewDoc, so the preview cannot drift from the published edition.
	Docked below the sheet; Pop out moves it to its own window, kept in sync
	by postMessage, and closing that window docks it again. Rendered on
	demand (Refresh), never on each keystroke. Plain global script, loaded
	after curate.js.
*/
var PV = { open: {}, closed: {}, page: 1, pages: 1, show: { image: true, dipl: true, full: true }, when: 'after', win: null, height: null };
var PV_NONE = ['orient', 'plan', 'odd'];   // no reading view: metadata and schema only

function pvDraft(s) {
	// unsaved edits in the WORK source editor count: the preview shows what is on screen
	var ta = $('#main .block[data-block="WORK"] textarea.code');
	if (ta.length) return ta.val();
	var c = lastCycle(s);
	return c && c.curated ? c.curated.WORK : null;
}
function pvOpts() {
	var o = { date: new Date().toISOString().slice(0, 10), images: T3PUB.imagesOf(P), style: P.pubStyle || {}, design: P.pubDesign || null, look: P.look || null, medium: 'web' };
	try { if (T3ED.nameIndex) o.index = T3ED.nameIndex(P); } catch (e) {}
	return o;
}
// the script put into each rendered page: choose the view, show one page, report the page count
function pvScript(kind, page) {
	return '<script>(function(){'
		+ 'var r=document.getElementById(' + JSON.stringify(kind === 'dipl' ? 'vm-dipl' : 'vm-norm') + ');if(r)r.checked=true;'
		+ 'var bar=document.querySelector(".vbar");if(bar)bar.style.display="none";'
		+ 'var rows=[].slice.call(document.querySelectorAll(".facing > *")),n=0,pg=' + (+page || 1) + ',seen=false;'
		+ 'rows.forEach(function(e){if(e.classList.contains("pbrow")){n++;seen=true;}var p=seen?n:1;e.style.display=(p===pg)?"":"none";});'
		+ 'try{parent.postMessage({t3pv:"pages",n:Math.max(1,n)},"*");}catch(e){}'
		+ '})();</' + 'script>';
}
function pvFrame(xml, kind, page) {
	var h;
	try { h = T3PUB.html(xml, pvOpts()); } catch (e) { return '<p class="err">Cannot render: ' + esc(e.message) + '</p>'; }
	h = h.replace(/<\/body>/i, pvScript(kind, page) + '</body>');
	return '<iframe class="pv-frame" data-kind="' + kind + '" title="' + (kind === 'dipl' ? 'Diplomatic transcription' : 'Full reading text') + '" sandbox="allow-scripts" srcdoc="' + esc(h) + '"></iframe>';
}
function pvBodyHTML(s) {
	var draft = pvDraft(s);
	var views = T3ED.previewViews(P, s, draft);
	var doc = PV.when === 'before' ? T3ED.previewDoc(P, s) : T3ED.previewDoc(P, s, draft);
	var hasBefore = !!T3ED.previewDoc(P, s);
	var ims = pageImages(), im = ims[PV.page - 1];
	var tog = function(k, label, ok, from) {
		return '<label class="pv-tog' + (ok ? '' : ' off') + '"' + (ok ? '' : ' title="Nothing to show yet: ' + esc(from) + ' supplies it"') + '><input type="checkbox" data-pvshow="' + k + '"' + (PV.show[k] && ok ? ' checked' : '') + (ok ? '' : ' disabled') + '> ' + label + '</label>';
	};
	var bar = '<div class="pv-bar">'
		+ tog('image', 'Image', views.image.ok, views.image.from)
		+ tog('dipl', 'Diplomatic', views.diplomatic.ok, views.diplomatic.from)
		+ tog('full', 'Full text', views.full.ok, views.full.from)
		+ '<span class="pv-nav"><button data-pvpage="-1" aria-label="Previous page"' + (PV.page <= 1 ? ' disabled' : '') + '>‹</button> <span class="pv-pg">Page ' + PV.page + ' of ' + Math.max(PV.pages, ims.length || 1) + '</span> <button data-pvpage="1" aria-label="Next page"' + (PV.page >= Math.max(PV.pages, ims.length || 1) ? ' disabled' : '') + '>›</button></span>'
		+ '<span class="seg pv-when" title="Text views only: the approved state, or the draft you are curating"><button data-pvwhen="before" class="' + (PV.when === 'before' ? 'on' : '') + '"' + (hasBefore ? '' : ' disabled title="Nothing approved yet to compare with"') + '>Before</button><button data-pvwhen="after" class="' + (PV.when === 'after' ? 'on' : '') + '">After</button></span>'
		+ '<span class="sp"></span><button data-pvact="refresh" title="Render again from the draft as it stands">Refresh</button>'
		+ (PV.win ? '' : '<button data-pvact="popout" title="Open the preview in its own window, to move or resize">Pop out</button>')
		+ '<button data-pvact="close" title="Close the preview">Close</button></div>';
	var partial = s !== 'assemble' && s !== 'publish' && !(P.phases.assemble && P.phases.assemble.status === 'approved')
		? '<p class="hint pv-partial">Partial preview: later phases add ' + esc(pvLater(s)) + '.</p>' : '';
	var cols = [];
	if (PV.show.image && views.image.ok) cols.push(im ? '<div class="pv-col pv-img"><img src="' + esc(im.url) + '" alt="Page image ' + PV.page + '"></div>' : '<div class="pv-col"><p class="hint">No image for page ' + PV.page + '.</p></div>');
	if (doc) {
		if (PV.show.dipl && views.diplomatic.ok) cols.push('<div class="pv-col">' + pvFrame(doc, 'dipl', PV.page) + '</div>');
		if (PV.show.full && views.full.ok) cols.push('<div class="pv-col">' + pvFrame(doc, 'full', PV.page) + '</div>');
	} else if (PV.show.dipl || PV.show.full) cols.push('<div class="pv-col"><p class="hint">No text to preview yet: it arrives with Transcribe.</p></div>');
	if (T3ED.isUnreviewed(P)) bar = '<div class="t3-unreviewed" role="note"><b>Not checked by an editor:</b> ' + esc(T3ED.STAGES.filter(function(x) { return P.phases[x] && P.phases[x].status === 'approved' && P.phases[x].approvedBy === 'autopilot'; }).map(function(x) { return (T3ED.INFO[x] || {}).label || x; }).join(', ')) + '.</div>' + bar;
	return bar + partial + '<div class="pv-cols">' + (cols.join('') || '<p class="hint">Choose a view above.</p>') + '</div>';
}
function pvLater(s) {
	var all = { normalize: 'the normalized text', translate: 'the translation', apparatus: 'the apparatus', commentary: 'the commentary', assemble: 'the full header' };
	var i = T3ED.STAGES.indexOf(s);
	return Object.keys(all).filter(function(k) { return T3ED.STAGES.indexOf(k) > i && !(P.phases[k] && P.phases[k].status === 'approved'); }).map(function(k) { return all[k]; }).join(', ') || 'nothing more';
}
function pvRender() {
	var s = view;
	if (!s || !P) return;
	var html = pvBodyHTML(s);
	var $dock = $('#pvDock');
	if (PV.win && !PV.win.closed) {
		var root = PV.win.document.getElementById('pvRoot');
		if (root) root.innerHTML = html;
		$dock.html('<p class="hint">The preview is in its own window. <button data-pvact="dock">Dock it here</button></p>');
	} else $dock.html(html);
}
// called from enhanceCurate after each redraw of the Curate panel
function pvMount() {
	var s = view;
	if (!s || PV_NONE.indexOf(s) >= 0 || !$('#approvalSheet').length) return;
	if (!$('#pvOpen').length) $('<button id="pvOpen" title="See the edition as a reader would, built from this draft and the approved phases">Preview</button>').insertBefore('#approve');
	// Student view opens it on entering Curate, unless closed for this phase
	if (document.body.classList.contains('simple') && !PV.closed[s]) PV.open[s] = true;
	if (!PV.open[s]) return;
	if (!$('#pvDock').length) $('#approvalSheet').closest('.panel').after('<div id="pvDock" class="pv-dock" aria-label="Edition preview"' + (PV.height ? ' style="height:' + PV.height + 'px"' : '') + '></div>');
	pvRender();
}
function pvPopout() {
	var w = window.open('', 't3preview', 'width=960,height=820,resizable=yes');
	if (!w) { T3.toast('The browser blocked the new window. Allow pop-ups for this page.'); return; }
	PV.win = w;
	var css = [].slice.call(document.querySelectorAll('link[rel="stylesheet"]')).map(function(l) { return '<link rel="stylesheet" href="' + l.href + '">'; }).join('');
	w.document.open();
	w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Edition preview</title>' + css + '</head><body class="pv-window"><div id="pvRoot" class="pv-dock"></div>'
		+ '<script>document.addEventListener("click",function(e){var b=e.target.closest("button,input");if(!b)return;var d=b.dataset;if(d.pvact||d.pvpage||d.pvwhen)opener.postMessage({t3pv:"cmd",d:Object.assign({},d)},"*");});'
		+ 'document.addEventListener("change",function(e){var d=e.target.dataset;if(d.pvshow)opener.postMessage({t3pv:"cmd",d:{pvshow:d.pvshow,checked:e.target.checked}},"*");});'
		+ 'window.addEventListener("message",function(e){if(e.data&&e.data.t3pv==="pages")opener.postMessage(e.data,"*");});'
		+ 'window.addEventListener("pagehide",function(){try{opener.postMessage({t3pv:"closed"},"*");}catch(x){}});</' + 'script></body></html>');
	w.document.close();
	pvRender();
}
function pvCmd(d) {
	var s = view;
	if (d.pvpage) PV.page = Math.max(1, PV.page + (+d.pvpage));
	else if (d.pvwhen) PV.when = d.pvwhen;
	else if (d.pvshow) PV.show[d.pvshow] = d.checked;
	else if (d.pvact === 'close') {
		PV.open[s] = false; PV.closed[s] = true;
		if (PV.win && !PV.win.closed) PV.win.close();
		PV.win = null; $('#pvDock').remove(); return;
	}
	else if (d.pvact === 'popout') { pvPopout(); return; }
	else if (d.pvact === 'dock') { if (PV.win && !PV.win.closed) PV.win.close(); PV.win = null; }
	pvRender();
}
$(document).on('click', '#pvOpen', function() {
	var s = view;
	PV.open[s] = true; PV.closed[s] = false;
	if (PV.win && !PV.win.closed) { PV.win.focus(); pvRender(); return; }
	pvMount();
	var d = document.getElementById('pvDock'); if (d) d.scrollIntoView({ block: 'nearest' });
});
$(document).on('click', '#pvDock button', function() {
	var d = this.dataset;
	if (d.pvact || d.pvpage || d.pvwhen) pvCmd(d);
});
$(document).on('change', '#pvDock [data-pvshow]', function() { pvCmd({ pvshow: this.dataset.pvshow, checked: this.checked }); });
// the pane's own height (its resize handle) is kept across redraws
$(document).on('mouseup', '#pvDock', function() { var h = this.offsetHeight; if (h) PV.height = h; });
window.addEventListener('message', function(e) {
	var m = e.data;
	if (!m || !m.t3pv) return;
	if (m.t3pv === 'pages') {
		if (m.n !== PV.pages) { PV.pages = m.n; if (PV.page > Math.max(PV.pages, pageImages().length || 1)) PV.page = 1; pvRender(); }
	} else if (m.t3pv === 'cmd') pvCmd(m.d);
	else if (m.t3pv === 'closed') { PV.win = null; if (PV.open[view]) setTimeout(pvRender, 50); }
});
// a new phase starts on its first page
var pvLastView = null;
function pvPhaseChanged() { if (view !== pvLastView) { PV.page = 1; PV.pages = 1; PV.when = 'after'; pvLastView = view; } }
