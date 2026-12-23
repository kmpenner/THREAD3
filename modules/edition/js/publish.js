/* Guided Edition: publishing, TEI import/export and the library. Plain global script; load order matters (see index.html). */
var PUB_LABELS = { site: 'Download website (.zip)', html: 'Download web page', pdf: 'Print or save as PDF', latex: 'Download LaTeX (.tex)', docx: 'Download Word (.docx)',
	readingPdf: 'Reading text: print or save as PDF', readingHtml: 'Reading text: web page', readingDocx: 'Reading text: Word (.docx)' };
function publishPanel() {
	var pub = T3ED.publication(P);
	if (!pub) return '<div class="panel">Approve Assemble before publishing.</div>';
	var chosen = (pub.settings.formats || []).filter(function(x) { return PUB_LABELS[x]; });
	if (!chosen.length) chosen = T3ED.PUBLISH_FORMATS.slice();
	// every format stays one click away: the SETTINGS choice orders them, it does not hide any
	var rest = T3ED.PUBLISH_FORMATS.filter(function(x) { return chosen.indexOf(x) < 0; });
	var btn = function(x, i) { return '<button class="' + (i ? '' : 'primary') + '" data-pub="' + x + '">' + PUB_LABELS[x] + '</button>'; };
	return '<div class="panel"><h2>Publication files</h2><p>THREAD3 makes files for you to save; it puts nothing online. To publish on the web, upload the website (.zip, unpacked) to a host such as GitHub Pages or your institution’s server.</p>'
		+ '<p class="hint">Formats chosen in SETTINGS:</p><div class="actions">' + chosen.map(btn).join('') + '</div>'
		+ (rest.length ? '<p class="hint">Also available (not in SETTINGS):</p><div class="actions">' + rest.map(function(x) { return btn(x, 1); }).join('') + '</div>' : '')
		+ '<p class="actions"><button id="previewSite">Preview website</button> <span class="hint">The pages of the website download, shown here before you save it.</span></p>'
		+ '<h3>Reading text</h3><p class="hint">The normalized text set line for line as the witness has it: running head with page and shelfmark, line numbers, verse numbers, and the apparatus as lettered notes at the foot of each page.</p>'
		+ '<div class="actions">' + ['readingPdf', 'readingHtml', 'readingDocx'].map(function(x) { return btn(x, 1); }).join('') + '</div>'
		+ '<p class="hint">The LaTeX file compiles with XeLaTeX or LuaLaTeX. It uses Gentium Plus if installed (free from SIL), else Noto Serif or TeX Gyre Pagella.</p>'
		+ '<ul class="checks" id="pubStatus">' + pubStatusHTML() + '</ul>' + References.panelHTML(pub) + designEditorHTML(pub) + styleEditorHTML(pub) + '</div>';
}
// a short file name: the first words of the title and the build date, not the whole description
function pubName(pub) {
	var t = String(pub.settings.short || pub.settings.title || P.item.title || P.item.witness || 'edition').split(/[:;(]/)[0];
	var slug = t.replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '');
	if (slug.length > 40) slug = slug.slice(0, 40).replace(/_[^_]*$/, '');
	return (slug || 'edition') + '-' + new Date().toISOString().slice(0, 10);
}
/*
	Presentation per medium (T3PUB.styleRules): the schema's renditions as
	defaults, the editor's overrides for this medium on top. Overrides are
	kept on the project and apply at export; they do not reopen any phase.
*/
var PUB_MEDIA_LABEL = { web: 'Web (website, web page, TEI view)', print: 'Print and PDF' };
function styleEditorHTML(pub) {
	P.pubStyle = P.pubStyle || {};
	return '<details class="pub-style"' + (Object.keys(P.pubStyle).some(function(k) { return P.pubStyle[k]; }) ? ' open' : '') + '><summary>Advanced: CSS by medium</summary>'
		+ '<p class="hint">For what the Design panel above cannot express; these rules apply last and win. Defaults come from the schema’s renditions (<code>&lt;rendition scheme="css" selector="gap"&gt;</code>). Override them for one medium as <code>selector { css }</code>, for example <code>gap { color: #900 }</code>. LaTeX and Word exports do not use CSS.</p>'
		+ T3PUB.MEDIA.map(function(m) {
			var r = T3PUB.styleRules(pubOpts(pub), m);
			var defs = r.rules.filter(function(x) { return x.from === 'schema'; });
			return '<h3>' + esc(PUB_MEDIA_LABEL[m]) + '</h3>'
				+ (defs.length ? '<p class="hint">From the schema: ' + defs.map(function(x) { return '<code>' + esc(x.selector + ' { ' + x.css + ' }') + '</code>'; }).join(' ') + '</p>' : '<p class="hint">The schema sets no renditions for this medium.</p>')
				+ '<textarea class="code pub-style-rules" data-medium="' + m + '" rows="3" placeholder="selector { css }">' + esc(typeof P.pubStyle[m] === 'string' ? P.pubStyle[m] : '') + '</textarea>'
				+ (r.invalid.length ? '<p class="warn">Not a TEI element selector, ignored: ' + r.invalid.map(esc).join(', ') + '</p>' : '');
		}).join('') + '</details>';
}
$(document).on('change', '.pub-style-rules', function() {
	P.pubStyle = P.pubStyle || {};
	P.pubStyle[$(this).data('medium')] = this.value;
	save(); renderMain();
});
/*
	Design (T3PUB.designCSS): named styles edited with form controls, kept on
	the project as data (P.pubDesign = {base, print}) and compiled to CSS at
	export. Web is the base layer; Print & PDF holds only what differs on paper.
*/
var designTab = 'base', designKey = 'verseNum';
var DESIGN_FONTS = ['', '"Gentium Plus", serif', '"Noto Serif", serif', 'Georgia, serif', '"Times New Roman", Times, serif', '"Palatino Linotype", Palatino, "TeX Gyre Pagella", serif', '"EB Garamond", Garamond, serif', '"Brill", serif', '"SBL BibLit", serif', '"GFS Didot", serif', '"Noto Sans", sans-serif', 'system-ui, sans-serif', 'Arial, Helvetica, sans-serif', '"Courier New", monospace'];
function designOf(tab) { P.pubDesign = P.pubDesign || {}; var l = P.pubDesign[tab] = P.pubDesign[tab] || {}; l.global = l.global || {}; l.styles = l.styles || {}; if (tab === 'print') l.page = l.page || {}; return l; }
function designEmpty() { var d = P.pubDesign; return !d || JSON.stringify(d).replace(/[{}":,]|global|styles|page|base|print/g, '') === ''; }
function dField(label, path, val, kind, opts) {
	var ph = opts && opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : '';
	var inp;
	if (kind === 'font') inp = '<input list="designFonts" data-dpath="' + path + '" value="' + esc(val || '') + '"' + ph + '>';
	else if (kind === 'color') inp = '<input type="color" data-dpath="' + path + '" value="' + esc(val || '#000000') + '"' + (val ? '' : ' class="unset"') + '> <button type="button" class="link dclear" data-dclear="' + path + '" title="Back to default">×</button>';
	else if (kind === 'select') inp = '<select data-dpath="' + path + '">' + opts.choices.map(function(c) { return '<option value="' + esc(c[0]) + '"' + (String(val || '') === c[0] ? ' selected' : '') + '>' + esc(c[1]) + '</option>'; }).join('') + '</select>';
	else inp = '<input data-dpath="' + path + '" value="' + esc(val || '') + '" size="7"' + ph + '>';
	return '<label class="dfield"><span>' + esc(label) + '</span>' + inp + '</label>';
}
function dToggle(label, path, val, title) {
	var st = val === true ? 'on' : val === false ? 'off' : '';
	return '<button type="button" class="dtog ' + st + '" data-dtog="' + path + '" title="' + esc(title + ': ' + (st === 'on' ? 'on' : st === 'off' ? 'off (removes the default)' : 'default') + '. Click to cycle.') + '">' + label + '</button>';
}
var D_ALIGN = [['', 'default'], ['left', 'left'], ['center', 'centre'], ['right', 'right'], ['justify', 'justify']];
function designEditorHTML(pub) {
	var tab = designTab, L = designOf(tab), g = L.global, st = L.styles[designKey] || {}, sp = 'styles.' + designKey + '.';
	var head = '<div class="design-tabs">' + [['base', 'Web'], ['print', 'Print & PDF']].map(function(t) { return '<button type="button" class="' + (t[0] === tab ? 'on' : '') + '" data-dtab="' + t[0] + '">' + t[1] + '</button>'; }).join('')
		+ '<select id="designPreset"><option value="">Apply a preset…</option>' + Object.keys(T3PUB.DESIGN_PRESETS).map(function(k) { return '<option value="' + k + '">' + esc(T3PUB.DESIGN_PRESETS[k].label) + '</option>'; }).join('') + '</select>'
		+ '<button type="button" id="designExport">Export design</button><button type="button" id="designImport">Import design</button><button type="button" id="designReset">Reset</button></div>';
	var hint = tab === 'print' ? '<p class="hint">Print & PDF starts from the Web design; set here only what should differ on paper. Empty fields mean “same as web”.</p>' : '<p class="hint">Empty fields keep THREAD3’s default. Sizes take a unit (17px, 1.1em, 11pt); colours apply when picked (× returns to the default).</p>';
	var whole = '<fieldset><legend>Whole page</legend>' + dField('Font', 'global.font', g.font, 'font') + dField('Size', 'global.size', g.size, 'len', { placeholder: tab === 'print' ? '11pt' : '17px' })
		+ dField('Line height', 'global.lineHeight', g.lineHeight, 'len', { placeholder: '1.55' }) + dField('Text colour', 'global.color', g.color, 'color') + dField('Accent', 'global.accent', g.accent, 'color')
		+ dField('Faint colour', 'global.soft', g.soft, 'color') + dField('Background', 'global.background', g.background, 'color') + dField('Alignment', 'global.align', g.align, 'select', { choices: D_ALIGN })
		+ (tab === 'base' ? dField('Text width', 'global.width', g.width, 'len', { placeholder: '1100px' }) : '')
		+ '<details><summary>Fonts by script</summary>' + T3PUB.DESIGN_SCRIPTS.map(function(sc) { return dField(sc.label, 'global.' + sc.key, g[sc.key], 'font'); }).join('') + '</details></fieldset>';
	var styles = '<fieldset><legend>Styles</legend><div class="design-styles"><ul class="dstyle-list">' + T3PUB.DESIGN_STYLES.map(function(x) {
		var set = L.styles[x.key] && Object.keys(L.styles[x.key]).length;
		return '<li><button type="button" data-dkey="' + x.key + '" class="' + (x.key === designKey ? 'on' : '') + '">' + esc(x.label) + (set ? ' •' : '') + '</button></li>'; }).join('') + '</ul><div class="dstyle-props">'
		+ '<div class="dtogs">' + dToggle('<b>B</b>', sp + 'bold', st.bold, 'Bold') + dToggle('<i>I</i>', sp + 'italic', st.italic, 'Italic') + dToggle('<u>U</u>', sp + 'underline', st.underline, 'Underline')
		+ dToggle('<s>S</s>', sp + 'strike', st.strike, 'Strikethrough') + dToggle('<span style="font-variant:small-caps">Sc</span>', sp + 'smallCaps', st.smallCaps, 'Small caps') + dToggle('Hide', sp + 'hidden', st.hidden, 'Hidden')
		+ dField('Position', sp + 'position', st.position, 'select', { choices: [['', 'default'], ['sup', 'superscript'], ['sub', 'subscript'], ['normal', 'baseline']] }) + '</div>'
		+ '<h4>Character</h4>' + dField('Font', sp + 'font', st.font, 'font') + dField('Size', sp + 'size', st.size, 'len') + dField('Colour', sp + 'color', st.color, 'color') + dField('Highlight', sp + 'background', st.background, 'color')
		+ dField('Letter spacing', sp + 'letterSpacing', st.letterSpacing, 'len', { placeholder: '0.05em' }) + dField('Case', sp + 'transform', st.transform, 'select', { choices: [['', 'default'], ['none', 'as written'], ['uppercase', 'UPPERCASE'], ['lowercase', 'lowercase'], ['capitalize', 'Capitalized']] })
		+ '<h4>Paragraph</h4>' + dField('Alignment', sp + 'align', st.align, 'select', { choices: D_ALIGN }) + dField('Line height', sp + 'lineHeight', st.lineHeight, 'len') + dField('Space before', sp + 'spaceBefore', st.spaceBefore, 'len')
		+ dField('Space after', sp + 'spaceAfter', st.spaceAfter, 'len') + dField('First-line indent', sp + 'indent', st.indent, 'len') + dField('Hanging indent', sp + 'hanging', st.hanging, 'len') + dField('Left margin', sp + 'marginLeft', st.marginLeft, 'len')
		+ dToggle('Keep with next', sp + 'keepWithNext', st.keepWithNext, 'Keep with next (print)') + '</div></div></fieldset>';
	var page = '';
	if (tab === 'print') {
		var pg = L.page;
		page = '<fieldset><legend>Page</legend>' + dField('Size', 'page.size', pg.size, 'select', { choices: [['', 'browser default']].concat(Object.keys(T3PUB.PAGE_SIZES).map(function(k) { return [k, k === '6x9' ? '6 × 9 in' : k === 'Royal' ? 'Royal (156 × 234 mm)' : k]; })) })
			+ dField('Orientation', 'page.orientation', pg.orientation, 'select', { choices: [['', 'portrait'], ['landscape', 'landscape']] })
			+ dField('Top margin', 'page.marginTop', pg.marginTop, 'len', { placeholder: '2cm' }) + dField('Bottom margin', 'page.marginBottom', pg.marginBottom, 'len', { placeholder: '2cm' })
			+ dField('Inner margin', 'page.marginInner', pg.marginInner, 'len', { placeholder: '1.8cm' }) + dField('Outer margin', 'page.marginOuter', pg.marginOuter, 'len', { placeholder: '1.8cm' })
			+ dField('Page numbers', 'page.pageNumbers', pg.pageNumbers, 'select', { choices: [['', 'browser default'], ['none', 'none'], ['bottom-center', 'bottom centre'], ['bottom-outer', 'bottom outer corner'], ['top-center', 'top centre'], ['top-outer', 'top outer corner']] })
			+ dField('Running head', 'page.runningHead', pg.runningHead, 'text', { placeholder: 'short title' })
			+ dField('Apparatus and notes', 'page.columns', pg.columns, 'select', { choices: [['', 'one column'], ['2', 'two columns']] })
			+ '<p class="hint">Page numbers and running heads need a recent Chrome or Edge print dialog (with “Headers and footers” off).</p></fieldset>';
	}
	return '<details class="pub-design"' + (designEmpty() ? '' : ' open') + '><summary>Design: fonts, styles and page</summary>' + head + hint
		+ '<datalist id="designFonts">' + DESIGN_FONTS.filter(Boolean).map(function(f) { return '<option value="' + esc(f) + '">'; }).join('') + '</datalist>'
		+ '<div class="design-grid"><div class="design-form">' + whole + styles + page + '</div>'
		+ '<div class="design-preview"><p class="hint">Preview (' + (tab === 'print' ? 'print styles' : 'web') + ')</p><iframe id="designPreview" title="Design preview" sandbox="allow-same-origin"></iframe></div></div></details>';
}
function designPreview() {
	var fr = document.getElementById('designPreview'), pub = T3ED.publication(P);
	if (!fr || !pub) return;
	// scripts stay out: the preview shows styles only, in a frame that may not run them
	var h = T3PUB.html(pub.xml, pubOpts(pub, designTab === 'print' ? 'print' : 'web')).replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/\son[a-z]+="[^"]*"/gi, '');
	// the print preview shows the print rules on screen
	if (designTab === 'print') h = h.replace(/@media print\b/g, '@media all').replace('</style>', 'body{background:#fff;padding:1.5cm}</style>');
	fr.srcdoc = h;
}
function designSet(path, val) {
	var o = designOf(designTab), parts = path.split('.'), last = parts.pop();
	parts.forEach(function(k) { o = o[k] = o[k] || {}; });
	if (val === '' || val == null) delete o[last]; else o[last] = val;
	if (parts[0] === 'styles' && !Object.keys(o).length) delete designOf(designTab).styles[parts[1]];
	save();
}
function designRedraw() { var d = $('.pub-design'), open = d.prop('open'); d.replaceWith(designEditorHTML(T3ED.publication(P))); $('.pub-design').prop('open', open !== false); designPreview(); }
$(document).on('change', '[data-dpath]', function() {
	var v = this.value; if (this.getAttribute('data-dpath') === 'page.columns' && v) v = Number(v);
	designSet(this.getAttribute('data-dpath'), v); $(this).removeClass('unset'); designPreview();
});
$(document).on('click', '[data-dclear]', function() { designSet(this.getAttribute('data-dclear'), ''); designRedraw(); });
$(document).on('click', '[data-dtog]', function() {
	var path = this.getAttribute('data-dtog'), o = designOf(designTab);
	path.split('.').forEach(function(k) { o = o && o[k]; });
	designSet(path, o === undefined ? true : o === true ? false : ''); designRedraw();
});
$(document).on('click', '[data-dtab]', function() { designTab = this.getAttribute('data-dtab'); designRedraw(); });
$(document).on('click', '[data-dkey]', function() { designKey = this.getAttribute('data-dkey'); designRedraw(); });
document.addEventListener('toggle', function(e) { if (e.target.classList && e.target.classList.contains('pub-design') && e.target.open) designPreview(); }, true);
$(document).on('change', '#designPreset', function() {
	var p = T3PUB.DESIGN_PRESETS[this.value]; if (!p) return;
	P.pubDesign = JSON.parse(JSON.stringify(p.design)); save(); designRedraw(); T3.toast('Applied the ' + p.label + ' design.');
});
$(document).on('click', '#designReset', function() { P.pubDesign = {}; save(); designRedraw(); });
$(document).on('click', '#designExport', function() { saveAs(JSON.stringify({ thread3Design: 1, design: P.pubDesign || {} }, null, 2), 'application/json', 'edition-design.json'); });
$(document).on('click', '#designImport', function() {
	var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
	inp.onchange = function() { var f = inp.files[0]; if (!f) return; f.text().then(function(t) {
		var j = JSON.parse(t), d = j && (j.design || j);
		if (!d || typeof d !== 'object' || !(d.base || d.print)) throw new Error('not a THREAD3 design file');
		P.pubDesign = { base: d.base || {}, print: d.print || {} }; save(); designRedraw(); T3.toast('Design imported.');
	}).catch(function(e) { T3.toast('Could not import the design: ' + e.message); }); };
	inp.click();
});
// the libraries a website bundles so it works offline: CETEIcean, the side-by-side viewer and OpenSeadragon
function siteAssets(o) {
	var get = function(u) { return fetch(u).then(function(r) { return r.ok ? r.text() : null; }).catch(function() { return null; }); };
	return Promise.all([get('../../js/lib/ceteicean/CETEI.js'), get('../../js/lib/edition-viewer/viewer.html'), get('../../js/lib/openseadragon/openseadragon.min.js')])
		.then(function(a) { o.ceteicean = a[0]; o.viewer = a[1]; o.openseadragon = a[2]; return o; });
}
// what each export did, so a blocked pop-up or failed build is never silent
var pubLog = [];
function pubStatusHTML() { return pubLog.map(function(e) { return '<li class="' + (e.ok ? 'ok' : 'error') + '">' + esc(e.msg)
	+ (e.href ? ' <a href="' + e.href + '" download="' + esc(e.file) + '">Save ' + esc(e.file) + '</a>' : '') + '</li>'; }).join(''); }
function pubDone(ok, msg, href, file) { pubLog.unshift({ ok: ok, msg: msg, href: href, file: file }); pubLog = pubLog.slice(0, 6); $('#pubStatus').html(pubStatusHTML()); }
function pubOpts(pub, medium, p) { p = p || P; return { date: new Date().toISOString().slice(0, 10), settings: pub.settings, odd: pub.odd, project: p, images: T3PUB.imagesOf(p), pageImages: T3PUB.pageImagesOf(p), style: p.pubStyle || {}, design: p.pubDesign || null, look: p.look || null, medium: medium || 'web', index: T3ED.nameIndex ? T3ED.nameIndex(p) : [] }; }
$(document).on('click', '[data-pub]', function() {
	var pub = T3ED.publication(P), f = $(this).data('pub');
	if (!pub) { T3.toast('There is no assembled edition yet.'); return; }
	var o = pubOpts(pub, /pdf/i.test(f) ? 'print' : 'web'), name = pubName(pub);
	function out(data, type, file) {
		var size = data && (data.byteLength || data.size || data.length) || 0;
		var href = saveAs(data, type, file, true);
		// the link stays on the panel: a browser that blocks a second automatic download still saves on a click
		pubDone(true, file + ' built (' + (size > 2048 ? Math.round(size / 1024) + ' KB' : size + ' bytes') + ') and handed to the browser. If it is not in your downloads (browsers often block a second automatic download from one page), use this link:', href, file);
	}
	try {
		if (f === 'html') out(T3PUB.html(pub.xml, o), 'text/html', name + '.html');
		else if (f === 'latex') out(T3PUB.latex(pub.xml, o), 'application/x-tex', name + '.tex');
		else if (f === 'docx') out(T3PUB.docx(pub.xml, o), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name + '.docx');
		else if (f === 'readingHtml') out(T3READ.html(pub.xml, o), 'text/html', name + '-reading.html');
		else if (f === 'readingDocx') out(T3READ.docx(pub.xml, o), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name + '-reading.docx');
		else if (f === 'site') {
			// CETEIcean goes into the site so its tei.html view works offline
			o.project = P; siteAssets(o).then(function() { out(T3PUB.site(pub.xml, o), 'application/zip', name + '-site.zip'); })
				.catch(function(e) { pubDone(false, 'Website failed: ' + e.message); });
		}
		else if (f === 'pdf' || f === 'readingPdf') {
			var w = window.open('', '_blank');
			if (!w) { pubDone(false, 'Print blocked: the browser refused a new window. Allow pop-ups for this page, or use Download web page and print that.'); return; }
			w.document.open(); w.document.write(f === 'pdf' ? T3PUB.html(pub.xml, o) : T3READ.html(pub.xml, o)); w.document.close();
			setTimeout(function() { try { w.focus(); w.print(); pubDone(true, 'Print view opened in a new window with the print styles.'); } catch (e) { pubDone(false, 'Print failed: ' + e.message); } }, 600);
		}
	} catch (e) { pubDone(false, PUB_LABELS[f] + ' failed: ' + e.message); }
});
var NEED_TRANS_IDS = 'Needs an approved translation and a text whose words have ids (Annotate, or Normalize with <w xml:id>).';
// pages whose words were placed on the image (Line boxes → Place the transcription), as JPEG + word boxes
function placedPages() {
	var recs = P.lineBoxes || {}, jobs = [];
	(P.materials || []).forEach(function(m) {
		(m.images || []).forEach(function(im) {
			var r = recs[m.id + '/' + im.name];
			if (!r || !r.words || !im.url) return;
			var words = [];
			Object.keys(r.words).forEach(function(k) { r.words[k].forEach(function(w) { words.push({ t: w.t, b: w.b }); }); });
			jobs.push(new Promise(function(ok, fail) {
				var img = new Image(); img.crossOrigin = 'anonymous';
				img.onload = function() {
					var c = document.createElement('canvas'); c.width = r.width; c.height = r.height;
					c.getContext('2d').drawImage(img, 0, 0, r.width, r.height);
					try { c.toBlob(function(b) { b.arrayBuffer().then(function(a) { ok({ jpeg: new Uint8Array(a), width: r.width, height: r.height, words: words }); }, fail); }, 'image/jpeg', 0.9); }
					catch (e) { fail(new Error(im.name + ': its server does not allow the image to be copied')); }
				};
				img.onerror = function() { fail(new Error('Cannot load ' + im.name)); };
				img.src = im.url;
			}));
		});
	});
	return jobs.length ? Promise.all(jobs) : null;
}
var PHASE_EXPORTS = [
	{ id: 'dlSearchPDF', stage: ['transcribe', 'reread'], group: 'Phase exports', label: 'Searchable facsimile PDF',
		title: 'Each page image with the transcription laid over it, invisible, word by word, so a PDF reader can search and copy the text where it stands (pages placed with Line boxes → Place the transcription)',
		mime: 'application/pdf', suffix: '-facsimile.pdf', empty: 'No page has its words placed yet: open Line boxes, Place the transcription, and Save boxes.',
		build: function() { var j = placedPages(); return j && j.then(function(pages) { return T3PUB.searchablePDF(pages, { title: P.item.title || '' }); }); } },
	{ id: 'dlPhaseTEI', group: 'Phase exports', label: 'Export this phase as TEI',
		title: 'This phase as a standalone TEI file, to work on elsewhere and import back with Project → Import TEI',
		mime: 'application/xml', suffix: function() { return '-' + view + '.xml'; }, empty: 'This phase has no approved work.',
		build: function() { return T3ED.exportTEI(P, view); } },
	{ id: 'dlTess', stage: 'parallels', group: 'Phase exports', label: 'Export for Tesserae (.tess)',
		title: 'The text as a Tesserae .tess file (one line per verse), to search Tesserae\'s Latin and Greek corpus for parallels THREAD3 does not hold',
		mime: 'text/plain', suffix: '.tess', empty: 'Needs an approved Normalize (or Reread) phase whose verses carry <ab n> or <l n>.',
		build: function() { return T3ED.tessExport(P); } },
	{ id: 'dlCommentaryWA', stage: 'commentary', group: 'Phase exports', label: 'Export annotations (JSON-LD)',
		title: 'The commentary notes as W3C Web Annotation JSON-LD, for Recogito, CATMA or digitalmappa; import it back with Project → Import',
		mime: 'application/ld+json', suffix: '-commentary.jsonld', empty: 'Approve the Commentary phase first.',
		build: function() { var j = T3ED.commentaryAnnotations(P); return j && j.items.length ? JSON.stringify(j, null, 2) : null; } },
	{ id: 'dlAlpheios', stage: 'translate', group: 'Alignment', label: 'Export the alignment for Alpheios',
		title: 'The text and its translations with their word alignment, as JSON for the Alpheios alignment editor (alignment.alpheios.net); import it back with Project → Import',
		mime: 'application/json', suffix: '-alignment.json', empty: NEED_TRANS_IDS,
		build: function() { return T3ED.alpheiosExport(P); } },
	{ id: 'dlPairs', stage: 'translate', group: 'Alignment', label: 'Export translation pairs',
		title: 'Aligned source–translation pairs as a TSV spreadsheet for Excel/LibreOffice (Ugarit-style)',
		mime: 'text/tab-separated-values', suffix: '-pairs.tsv', empty: NEED_TRANS_IDS,
		build: function() { return T3ED.translationPairsExport(P); } },
	{ id: 'dlTMX', stage: 'translate', group: 'Alignment', label: 'Export TMX',
		title: 'Aligned segments as a TMX translation memory, for CAT tools',
		mime: 'application/x-tmx+xml', suffix: '.tmx', empty: NEED_TRANS_IDS,
		build: function() { return T3ED.tmxExport(P); } },
	{ id: 'dlNaacl', stage: 'translate', group: 'Alignment', label: 'Export NAACL links',
		title: 'Word links as NAACL 2003 lines (block i j S|P), to score against a gold standard',
		mime: 'text/plain', suffix: '-links.naacl', empty: NEED_TRANS_IDS,
		build: function() { return T3ED.naaclExport(P); } },
	{ id: 'dlHexapla', stage: 'translate', group: 'Alignment', label: 'Export for Hexapla',
		title: 'Bundle for hexapla (config.yaml, source.xml, source.conllu, links.tsv) — static bilingual reading edition',
		mime: 'application/zip', suffix: '-hexapla.zip', empty: NEED_TRANS_IDS,
		build: function() { var src = T3ED.alignedSource(P), tr = T3ED.translations(T3ED.approvedWork(P, 'translate') || ''); var b = (src && tr.length) ? T3TOOLS.hexaplaExport(src, tr[0].xml, { title: (P.item && (P.item.title || P.item.witness)) || '', lang: (P.item && P.item.lang) || '', targetLang: tr[0].lang || '' }) : null; return b ? T3PUB.zip([{ name: 'config.yaml', data: b['config.yaml'] }, { name: 'source.xml', data: b['source.xml'] }, { name: 'source.conllu', data: b['source.conllu'] }, { name: 'links.tsv', data: b['links.tsv'] }]) : null; } },
	{ id: 'dlHub', stage: 'translate', group: 'Alignment', label: 'Export Scripture Burrito alignment',
		title: 'Word alignment in Clear\'s AlignmentHub format (the Scripture Burrito alignment proposal): alignment JSON; the token files are the next two buttons',
		mime: 'application/json', suffix: '-alignment-hub.json', empty: NEED_TRANS_IDS,
		build: function() { var h = T3ED.alignmentHub(P, { book: hubBook() }); return h && h.alignment; } },
	{ id: 'dlHubSrc', stage: 'translate', group: 'Alignment', label: 'Source tokens (TSV)',
		title: 'The text\'s words with the identifiers the Scripture Burrito alignment uses', mime: 'text/tab-separated-values', suffix: '-source.tsv', empty: NEED_TRANS_IDS,
		build: function() { var h = T3ED.alignmentHub(P, { book: hubBook() }); return h && h.source; } },
	{ id: 'dlHubTgt', stage: 'translate', group: 'Alignment', label: 'Target tokens (TSV)',
		title: 'The translation\'s words with the identifiers the Scripture Burrito alignment uses', mime: 'text/tab-separated-values', suffix: '-target.tsv', empty: NEED_TRANS_IDS,
		build: function() { var h = T3ED.alignmentHub(P, { book: hubBook() }); return h && h.target; } },
	{ id: 'projectNames', stage: 'translate', group: 'Alignment', label: 'Project names',
		title: 'Wrap each translation seg aligned wholly to a tagged name of the text in the same persName/placeName/orgName and @ref, so the translation links to the same authority records' },
	{ id: 'decideLinks', stage: 'translate', group: 'Alignment', label: 'Check links (decision model)',
		title: 'Ask a decision model (OpenRouter, Gemini Decision 2 by default) whether each word link is sure, possible or wrong; confident answers are applied to the draft, the rest listed' },
	{ id: 'showEquiv', stage: 'translate', group: 'Alignment', label: 'Equivalences',
		title: 'Every rendering of each word across the translations' }
];
// the book, as a USFM code, from the section ("p. 175 (Isaiah 1:16b–24a)") or the identification's work
function hubBook() {
	if (typeof T3PUB === 'undefined' || !T3PUB.usfmBook) return null;
	var work = ''; try { var j = JSON.parse(P.identification || '{}'); work = j.work && (j.work.value || j.work) || ''; } catch (e) {}
	var sec = (/\(([^)]*)\)/.exec((P.item && P.item.section) || '') || [])[1] || '';
	return T3PUB.usfmBook(sec.replace(/\s*\d.*$/, '')) || T3PUB.usfmBook(String(work));
}
function phaseExportsHTML(s) {
	var groups = {}, order = [];
	PHASE_EXPORTS.forEach(function(ex) {
		if (ex.stage && [].concat(ex.stage).indexOf(s) < 0) return;
		if (!groups[ex.group]) { groups[ex.group] = []; order.push(ex.group); }
		groups[ex.group].push('<button id="' + ex.id + '" title="' + esc(ex.title) + '">' + esc(ex.label) + '</button>');
	});
	return '<div class="act-groups">' + order.map(function(g) {
		return '<div class="act-grp"><span class="act-lbl">' + esc(g) + '</span>' + groups[g].join('') + '</div>';
	}).join('') + '</div>';
}
PHASE_EXPORTS.forEach(function(ex) {
	if (!ex.build) return;
	$(document).on('click', '#' + ex.id, function() {
		var x = ex.build(P, view);
		if (!x) { T3.toast(ex.empty); return; }
		var base = (P.item.title || P.item.witness || 'edition').replace(/[^\w\-]+/g, '_');
		var suf = typeof ex.suffix === 'function' ? ex.suffix() : ex.suffix;
		if (x.then) x.then(function(y) { if (y) saveAs(y, ex.mime, base + suf); else T3.toast(ex.empty); }, function(e) { T3.toast(ex.label + ' failed: ' + (e && e.message || e)); });
		else saveAs(x, ex.mime, base + suf);
	});
});
$(document).on('click', '#projectNames', function() {
	var src = T3ED.alignedSource(P), c = lastCycle(view), n = 0;
	if (!src || !c || !c.curated) { T3.toast('Needs a draft translation and an approved Entities (or Annotate) phase whose words have ids.'); return; }
	Object.keys(c.curated).forEach(function(b) { var r = T3ED.projectEntities(src, c.curated[b]); n += r.projected; c.curated[b] = r.xml; });
	if (!n) { T3.toast('No translation seg is aligned wholly to a tagged name.'); return; }
	c.checks = T3ED.check(P, view, c.curated); save(); renderMain();
	T3.toast('Tagged ' + n + ' name' + (n === 1 ? '' : 's') + ' in the translation.');
});
$(document).on('click', '#decideLinks', function() {
	var src = T3ED.alignedSource(P), c = lastCycle(view), btn = $(this);
	if (!src || !c || !c.curated) { T3.toast('Needs a draft translation and a text whose words have ids (Annotate, or Normalize with <w xml:id>).'); return; }
	var jobs = Object.keys(c.curated).map(function(b) { return { b: b, q: T3ED.linkQuestions(src, c.curated[b]) }; }).filter(function(j) { return Object.keys(j.q.questions).length; });
	if (!jobs.length) { T3.toast('The draft has no word links yet.'); return; }
	btn.prop('disabled', true);
	var tot = { removed: 0, possible: 0, sure: 0, unchanged: 0, doubtful: 0 }, doubt = [], cost = 0;
	jobs.reduce(function(p, j) {
		return p.then(function() {
			return T3LLM.decide(j.q.state, j.q.questions).then(function(r) {
				var a = T3ED.applyLinkDecisions(c.curated[j.b], j.q.links, r.answers);
				c.curated[j.b] = a.xml;
				Object.keys(tot).forEach(function(k) { tot[k] += a.counts[k]; });
				doubt = doubt.concat(a.doubtful);
				cost += (r.usage && r.usage.cost) || 0;
			});
		});
	}, Promise.resolve()).then(function() {
		c.checks = T3ED.check(P, view, c.curated); save(); renderMain();
		T3.toast('Links checked: ' + tot.removed + ' removed, ' + tot.possible + ' marked possible, ' + tot.sure + ' made sure, ' + tot.unchanged + ' confirmed, ' + tot.doubtful + ' left for you' + (cost ? ' ($' + cost.toFixed(4) + ')' : '') + '.');
	}).catch(function(e) { T3.toast('Decision model: ' + e.message); }).then(function() { btn.prop('disabled', false); });
});
$(document).on('click', '#showEquiv', function() {
	var e = T3ED.equivalences(P);
	if (!e.length) { T3.toast('Needs an approved translation and a text whose words have ids.'); return; }
	var rows = e.map(function(w) {
		return '<tr><td>' + esc(w.n) + '</td><td>' + esc(w.word) + '</td><td>' + esc(w.lemma) + '</td><td>' + (w.renderings.length ? w.renderings.map(function(r) { return esc(r.text) + (r.lang ? ' <small>' + esc(r.lang) + '</small>' : '') + (r.possible ? '?' : ''); }).join('; ') : '<em>untranslated</em>') + '</td></tr>';
	}).join('');
	var d = $('<dialog class="equiv"><h3>Equivalences</h3><div style="max-height:70vh;overflow:auto"><table><tr><th>Unit</th><th>Word</th><th>Lemma</th><th>Renderings</th></tr>' + rows + '</table></div><button>Close</button></dialog>').appendTo('body');
	d.find('button').on('click', function() { d[0].close(); d.remove(); });
	d[0].showModal();
});
$(document).on('click', '#skipOneWitness', function() {
	['collate', 'apparatus'].forEach(function(s) {
		if (P.phases[s].status !== 'approved') T3ED.skip(P, s, 'Only one witness: no other witness of this text was found in the library');
	});
	save(); location.hash = P.current; render();
});
var teiPending = null;
function handleTEIFile(f) {
	if (!f) return;
	f.text().then(function(t) {
		var parts = T3ED.readTEI(t), ks = Object.keys(parts);
		if (!ks.length) throw new Error('nothing in it that THREAD3 can use');
		teiPending = { file: f.name, xml: t };
		$('#teiImport').html('<div class="panel"><h2>Import ' + esc(f.name) + '</h2><p>Found in the file; each part ticked becomes that phase’s approved work, and is checked like a draft. Web Annotation JSON-LD (Recogito, CATMA) and Hypothes.is annotations become Commentary notes. Text phases before it that are not yet begun are marked as covered by the file.</p>'
			+ ks.map(function(s) {
				var ph = P.phases[s], had = ph.status === 'approved' || ph.cycles.length;
				return '<label style="display:block"><input type="checkbox" name="teiPart" value="' + s + '"' + (s === 'assemble' || had ? '' : ' checked') + '> <b>' + esc(info(s).label) + '</b> <span class="hint">(' + parts[s].length + ' characters'
					+ (s === 'assemble' ? '; the whole file as the finished edition' : '') + (had ? '; replaces the work already in this phase' : '') + ')</span></label>';
			}).join('')
			+ '<div class="actions"><button class="primary" id="teiGo">Import</button><button id="teiCancel">Cancel</button></div></div>');
	}).catch(function(e) { T3.toast('Could not read the file: ' + e.message); });
}
$(document).on('change', '#impTEIFile', function() {
	var f = this.files[0]; this.value = '';
	handleTEIFile(f);
});
$(document).on('click', '#teiCancel', function() { teiPending = null; $('#teiImport').empty(); });
$(document).on('click', '#teiGo', function() {
	var st = $('input[name=teiPart]:checked').map(function() { return this.value; }).get();
	if (!st.length || !teiPending) { T3.toast('Tick at least one part.'); return; }
	try {
		var r = T3ED.importTEI(P, teiPending.xml, { file: teiPending.file, stages: st });
		teiPending = null; save();
		var n = st.filter(function(s) { return P.phases[s].needsReview; }).length;
		T3.toast('Imported ' + r.stages.map(function(s) { return info(s).label; }).join(', ') + (n ? '; ' + n + ' marked for review' : '') + '.');
		location.hash = r.stages[0]; render();
	} catch (e) { T3.toast('Import failed: ' + e.message); }
});
$(document).on('click', '#dlODD', function() {
	var x = T3ED.approvedWork(P, 'odd');
	if (!x) { T3.toast('The schema is not approved yet.'); return; }
	saveAs(T3PUB.oddDocument(x), 'application/xml', 'odd.xml');
});
function editionHTML() {
	var x = T3ED.edition(P);
	return x ? T3PUB.html(x, { date: new Date().toISOString().slice(0, 10), images: T3PUB.imagesOf(P) }) : null;
}
$(document).on('click', '#dlEditionHTML', function() {
	var h = editionHTML();
	if (!h) { T3.toast('There is no assembled edition yet.'); return; }
	var a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([h], { type: 'text/html' }));
	a.download = 'edition.html'; a.click();
	setTimeout(function() { URL.revokeObjectURL(a.href); }, 5000);
});
$(document).on('click', '#dlEditionDoc', function() {
	var x = T3ED.edition(P);
	if (!x) { T3.toast('There is no assembled edition yet.'); return; }
	saveAs(T3PUB.word(x, { date: new Date().toISOString().slice(0, 10), design: P.pubDesign || null }), 'application/msword', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '.doc');
});
$(document).on('click', '#dlEditionTex', function() {
	var x = T3ED.edition(P);
	if (!x) { T3.toast('There is no assembled edition yet.'); return; }
	saveAs(T3PUB.latex(x, { date: new Date().toISOString().slice(0, 10), design: P.pubDesign || null }), 'application/x-tex', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '.tex');
});
$(document).on('click', '#dlEditionEpub', function() {
	var x = T3ED.edition(P);
	if (!x) { T3.toast('There is no assembled edition yet.'); return; }
	saveAs(T3PUB.epub(x, { title: P.item && P.item.title, date: new Date().toISOString().slice(0, 10) }), 'application/epub+zip', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '.epub');
});
$(document).on('click', '#dlGoldJSONL', function() {
	var jsonl = T3ED.exportGoldJSONL(P);
	saveAs(jsonl, 'application/x-ndjson', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '-gold.jsonl');
});
$(document).on('click', '#dlIIIFAnno', function() {
	var list = T3ED.iiifAnnotationList(P);
	if (!list) { T3.toast('Approve a transcription or layout phase first.'); return; }
	saveAs(JSON.stringify(list, null, 2), 'application/json', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '-iiif-annotations.json');
});
$(document).on('click', '#dlIIIF3', function() {
	var m = T3ED.iiifManifest3(P);
	if (!m) { T3.toast('Approve a transcription or layout phase first.'); return; }
	saveAs(JSON.stringify(m, null, 2), 'application/ld+json', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '-iiif-manifest.json');
});
$(document).on('click', '#quireView', function() {
	T3.modal('Quire view', T3ED.quireHTML(T3ED.quires(P)) + '<p class="hint">A sketch from the collation formula; a lost leaf is assumed at the end of its quire. Use VisColl for a full model.</p>');
});
$(document).on('click', '#dlPAGE, #dlALTO', function() {
	var fmt = this.id === 'dlALTO' ? 'alto' : 'page', files = T3ED.layoutExport(P, fmt);
	if (!files.length) { T3.toast('No line zones yet: approve a layout (or an imported PAGE/ALTO transcription) first.'); return; }
	saveAs(T3PUB.zip(files), 'application/zip', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '-' + fmt + '.zip');
});
$(document).on('click', '#printEdition', function() {
	var h = editionHTML();
	if (!h) { T3.toast('There is no assembled edition yet.'); return; }
	var w = window.open('', '_blank');
	if (!w) { T3.toast('Allow pop-ups for this page to print the edition.'); return; }
	w.document.open(); w.document.write(h); w.document.close();
	setTimeout(function() { try { w.focus(); w.print(); } catch (e) {} }, 600);
});

function saveAs(text, type, name, keep) {
	var a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([text], { type: type }));
	a.download = name; a.click();
	if (!keep) setTimeout(function() { URL.revokeObjectURL(a.href); }, 5000);
	return a.href;
}
$(document).on('click', '#dlReport', function() {
	saveAs(T3PUB.report(T3ED.report(P), { date: new Date().toISOString().slice(0, 10) }), 'text/html', 'report.html');
});
$(document).on('click', '#dlReportCSV', function() { saveAs(T3PUB.reportCSV(T3ED.report(P)), 'text/csv', 'report.csv'); });

$(document).on('change', '#libFile', function() {
	var f = this.files[0];
	if (f) f.text().then(function(t) { $('#libText').val(t); });
});
$(document).on('click', '#libAdd', function() {
	var w = { siglum: $('#libSig').val().trim(), book: $('#libBook').val().trim(), text: $('#libText').val() }, list = [w], added = [];
	// collation units (Standalone Collation Editor, transcribEdit): each witness in them, or the one named by the siglum
	if (T3TOOLS.isCollationUnits(w.text)) {
		try { list = T3TOOLS.readCollationUnits(w.text).witnesses; } catch (e) { $('#libMsg').text(e.message); return; }
		if (w.siglum) list = list.length === 1 ? [{ siglum: w.siglum, text: list[0].text }] : list.filter(function(x) { return x.siglum === w.siglum; });
		if (!list.length) { $('#libMsg').text('No witness ' + w.siglum + ' in those collation units.'); return; }
		list = list.map(function(x) { return { siglum: x.siglum, book: w.book, text: x.text }; });
	}
	var shelf = $('#libShelf').val().trim();
	for (var i = 0; i < list.length; i++) {
		var x = list[i], r;
		try { r = T3BASE.witnessTEI(x); } catch (e) { $('#libMsg').text((added.length ? 'Added ' + added.join('; ') + '. ' : '') + e.message); break; }
		var m = T3ED.addMaterial(P, { kind: 'text', label: 'Witness ' + x.siglum + (shelf ? ' (' + shelf + ')' : ''), provenance: $('#libSrc').val().trim(), text: r.xml });
		m.siglum = x.siglum;
		added.push(x.siglum + ': ' + r.verses + ' verse(s), as material ' + m.id);
	}
	if (!added.length) return;
	if (added.length === list.length) $('#libMsg').text('Added ' + added.join('; ') + '.');
	$('#libText').val(''); $('#libSig').val('');
	if (/⚠/.test(w.text)) T3.toast('Some lines were still marked ⚠ from OCR: check that witness.');
	save(); renderSide(); ensureBaseline();
});

// Preview website: the pages of T3PUB.siteFiles in sandboxed iframes (scripts, no same-origin, so a page cannot reach the workbench or its keys).
// Files a page loads (edition.xml, scripts) are inlined as data: URLs; a link to another page switches tab.
function previewDataURL(f) {
	var type = /\.xml$/.test(f.name) ? 'application/xml' : /\.js$/.test(f.name) ? 'text/javascript' : 'text/plain';
	return 'data:' + type + ';charset=utf-8,' + encodeURIComponent(f.data);
}
function previewPages(files) {
	var pages = files.filter(function(f) { return /\.html$/.test(f.name); }), other = files.filter(function(f) { return !/\.html$/.test(f.name) && typeof f.data === 'string'; });
	var nav = '<script>document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");'
		+ 'if(/^[\\w.-]+\\.html(#.*)?$/.test(h)){e.preventDefault();parent.postMessage({t3preview:h.split("#")[0]},"*");}},true);<\/script>';
	return pages.map(function(pg) {
		var html = pg.data;
		other.forEach(function(f) { html = html.split('"' + f.name + '"').join('"' + previewDataURL(f) + '"'); });
		html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, nav + '</body>') : html + nav;
		return { name: pg.name, html: html };
	});
}
$(document).on('click', '#previewSite', function() {
	var pub = T3ED.publication(P);
	if (!pub) { T3.toast('There is no assembled edition yet.'); return; }
	var o = pubOpts(pub, 'web');
	siteAssets(o).then(function() {
		var pages = previewPages(T3PUB.siteFiles(pub.xml, o));
		var tabs = pages.map(function(pg, i) { return '<button type="button" class="' + (i ? '' : 'primary') + '" data-preview-tab="' + esc(pg.name) + '">' + esc(pg.name) + '</button>'; }).join(' ');
		T3.modal('Preview website', '<div class="actions preview-tabs">' + tabs + '</div><iframe id="sitePreview" class="site-preview" sandbox="allow-scripts allow-popups" title="Website preview"></iframe>'
			+ '<p class="hint">What the website (.zip) will contain. Nothing is uploaded; links to other sites open in a new window.</p>');
		var show = function(name) {
			var pg = pages.filter(function(p) { return p.name === name; })[0];
			if (!pg) return;
			$('#sitePreview').attr('srcdoc', pg.html);
			$('[data-preview-tab]').removeClass('primary').filter(function() { return this.getAttribute('data-preview-tab') === name; }).addClass('primary');
		};
		$(document).off('click.preview').on('click.preview', '[data-preview-tab]', function() { show(this.getAttribute('data-preview-tab')); });
		$(window).off('message.preview').on('message.preview', function(e) { var d = e.originalEvent.data; if (d && d.t3preview) show(d.t3preview); });
		show('index.html');
	}).catch(function(e) { T3.toast('Preview failed: ' + e.message); });
});
