/* Guided Edition: the start screen and the described-project suggestion. Plain global script, loaded after events.js (see index.html). */
/* start screen */
function pickPhases() {
	var sc = T3ED.SCOPES[$('input[name=scope]:checked').val()] || T3ED.SCOPES.full;
	var item = { language: $('#npSrc').val(), target_language: $('#npLang').val() || 'English' }, sug = T3ED.suggestSkips(item);
	$('input[name=phase]').each(function() {
		var v = this.value;
		this.checked = sc.off.indexOf(v) < 0 && !sug.some(function(x) { return x.stage === v; });
	});
	$('#skipHint').text(sug.map(function(x) { return info(x.stage).label + ' is left out: ' + x.reason + '.'; }).join(' '));
	var on = T3ED.STAGES.length - $('input[name=phase]').filter(function() { return !this.checked; }).length;
	$('#createScope').text(sc.label + ': ' + on + ' phases.');
}
// the description names what is wanted: pick the matching scope until the editor picks one by hand
var scopeByHand = false;
$(document).on('click', 'input[name=scope]', function() { scopeByHand = true; });
$(document).on('input', '#descText', function() {
	if (scopeByHand) return;
	var k = T3ED.scopeFromText($(this).val());
	if (k && $('input[name=scope]:checked').val() !== k) $('input[name=scope][value="' + k + '"]').prop('checked', true).trigger('change');
});
$(document).on('change', 'input[name=scope]', pickPhases);
$(document).on('input', '#npSrc, #npLang', pickPhases);
$(document).on('input', '#npWitness, #npSection', function() { $('#createErr').remove(); });
$(document).on('click', '#create', function() {
	var w = $('#npWitness').val().trim(), sec = $('#npSection').val().trim();
	$('#createErr').remove();
	if (!w || !sec) {
		$('#manualProject').prop('open', true);
		var missing = [!w && 'witness', !sec && 'section'].filter(Boolean).join(' and ');
		var msg = 'Please fill in the ' + missing + ' before creating the project.';
		$(this).closest('.actions').before('<p class="err" id="createErr" role="alert">' + esc(msg) + '</p>');
		var $first = !w ? $('#npWitness') : $('#npSection');
		if ($first.length) { $first[0].scrollIntoView({ behavior: 'smooth', block: 'center' }); $first.focus(); }
		T3.toast('Name the witness and the section.');
		return;
	}
	var scope = $('input[name=scope]:checked').val(), sc = T3ED.SCOPES[scope] || T3ED.SCOPES.full;
	var off = $('input[name=phase]').filter(function() { return !this.checked; }).map(function() { return this.value; }).get(), why = {};
	var item = { title: $('#npTitle').val().trim(), witness: w, section: sec, target_language: $('#npLang').val().trim() || 'English', language: $('#npSrc').val().trim() };
	T3ED.suggestSkips(item).forEach(function(x) { why[x.stage] = x.reason; });
	off.forEach(function(s) { if (!why[s] && sc.off.indexOf(s) >= 0) why[s] = sc.label.toLowerCase(); });
	item.notes = $('#npNotes').val().trim(); item.scope = scope; item.off = off; item.offReasons = why;
	var p = T3ED.newProject(item);
	if ($('#npNoAI').prop('checked')) p.noAI = true;
	var preset = $(this).data('preset');
	if (preset && preset.image && preset.witness === w)
		T3ED.addMaterial(p, { kind: 'image', label: 'Image of ' + sec, provenance: preset.image.prov, images: [{ name: preset.image.name, url: preset.image.url }] });
	var given = Object.assign({}, $(this).data('orient') || {}, { standards: $('#npStd').val() });
	if (given.identification && !Object.keys(given.identification).some(function(k) { return /witness|shelfmark/i.test(k); })) given.identification.witness = { value: w, confidence: 'medium', verify: true };
	var next = T3ED.setupOrient(p, given);
	Store.put(p).then(loadProjects).then(function() {
		location.hash = next || 'orient';
		openProject(p);
		T3.toast(next === 'orient' ? 'Project created. Orient needs a look before Plan.' : 'Project created; the setup is Orient. Next: ' + (next || 'plan') + '.');
	});
});

function openSample() {
	var have = projects.filter(function(p) { return p.sample; })[0];
	if (have) { location.hash = 'orient'; openProject(have); return; }
	fetch('../../data/sample/marchalianus-p175.json').then(function(r) {
		if (!r.ok) throw new Error('HTTP ' + r.status);
		return r.json();
	}).then(function(p) {
		return Store.put(p).then(loadProjects).then(function() { location.hash = 'orient'; openProject(p); });
	}).catch(function(e) { T3.toast('Could not load the sample: ' + e.message); });
}
$(document).on('click', '#openSample', openSample);
$(document).on('click', '#closeSampleBanner', function() { P.sampleSeen = true; save(); renderMain(); });

/* ===== describe a project: the model proposes the New Project form ===== */
function describePromptNow() {
	var t = ($('#descText').val() || '').trim();
	if (!t) { T3.toast('Describe what you want to make first.'); return null; }
	return T3ED.describePrompt(t, T3ED.SCOPES, T3ED.OPTIONAL);
}
function applySuggestion(text) {
	var sg;
	try { sg = T3ED.parseSuggestion(text, T3ED.SCOPES, T3ED.OPTIONAL); }
	catch (e) { $('#descNote').html('<p class="err">The reply is not the JSON object asked for (' + esc(e.message) + ').</p>'); return; }
	$('input[name=scope][value="' + sg.scope + '"]').prop('checked', true).trigger('change');
	sg.off.forEach(function(s) { $('input[name=phase][value="' + s + '"]').prop('checked', false); });
	if (sg.off.length) $('.phasepick').prop('open', true);
	[['#npWitness', sg.witness], ['#npSection', sg.section], ['#npTitle', sg.title], ['#npSrc', sg.language], ['#npLang', sg.target_language], ['#npNotes', sg.notes]]
		.forEach(function(f) { if (f[1]) $(f[0]).val(f[1]); });
	$('#descNote').html('<div class="checks"><p class="hint"><b>Proposed by the model; check every field below before creating.</b> ' + esc(sg.reasoning) + '</p>'
		+ (sg.uncertain.length ? '<p class="hint">Not sure of:</p><ul>' + sg.uncertain.map(function(u) { return '<li class="warn">' + esc(u) + '</li>'; }).join('') + '</ul>' : '') + '</div>');
	if (sg.standards) $('#npStd').val(sg.standards);
	$('#create').data('orient', { identification: sg.identification, requests: sg.requests, model: T3LLM.ready() ? T3LLM.settings().model : 'a chat model' });
	$('#manualProject').prop('open', true);
	$('#npWitness')[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$(document).on('click', '#descSuggest', function() {
	var pr = describePromptNow();
	if (!pr) return;
	if (!T3LLM.ready()) {
		$('#descPrompt').text(T3ED.promptToText(pr)); $('#descManual').show(); return;
	}
	var $b = $(this).prop('disabled', true);
	$('#descNote').html('<p class="hint">Asking the model…</p>');
	T3LLM.complete(pr, {}).then(function(r) { applySuggestion(r.text); })
		.catch(function(e) { $('#descNote').html('<p class="err">' + esc(e.message) + '</p>'); })
		.then(function() { $b.prop('disabled', false); });
});
$(document).on('click', '#descCopy', function() {
	navigator.clipboard.writeText($('#descPrompt').text()).then(function() { T3.toast('Prompt copied.'); });
});
$(document).on('click', '#descUse', function() { applySuggestion($('#descReply').val()); });

/* ===== quick transcription: a linked or uploaded photo to text/TEI/DOCX, no project ===== */
var qtPages = [];   // [{label, url}] in the order the user gave them; the text lives in the textareas
function qtText(i) { var el = document.getElementById('qtText' + i); return el ? el.value : ''; }
function qtClean(t) {
	return String(t || '').replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '').trim();
}
function qtTEI() {
	var surfaces = qtPages.map(function(p, i) {
		return '<surface xml:id="p' + (i + 1) + '" n="' + (i + 1) + '"><graphic url="' + esc(p.url) + '"/></surface>';
	}).join('');
	var lines = qtPages.map(function(p, i) {
		var abs = qtText(i).split('\n').filter(function(x) { return x.trim(); }).map(function(x, k) { return '<ab n="' + (k + 1) + '">' + esc(x.trim()) + '</ab>'; }).join('');
		return '<pb n="' + (i + 1) + '" facs="#p' + (i + 1) + '"/>' + abs;
	}).join('');
	return '<?xml version="1.0" encoding="UTF-8"?>\n<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>Quick transcription</title></titleStmt>'
		+ '<publicationStmt><p>Transcribed with THREAD3 quick transcription; edit before relying on it.</p></publicationStmt>'
		+ '<sourceDesc><p>From the page image(s) named in the facsimile.</p></sourceDesc></fileDesc></teiHeader>'
		+ '<facsimile>' + surfaces + '</facsimile><text><body><div type="edition" subtype="diplomatic">' + lines + '</div></body></text></TEI>\n';
}
function qtHTML() {
	var secs = qtPages.map(function(p, i) {
		return '<section><h2>Page ' + (i + 1) + '</h2><div class="cols"><img src="' + esc(p.url) + '" alt="Page ' + (i + 1) + '"/>'
			+ '<div class="txt">' + esc(qtText(i)).replace(/\n/g, '<br/>') + '</div></div></section>';
	}).join('\n');
	return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"/><title>Quick transcription</title>'
		+ '<style>body{font-family:Georgia,serif;margin:2rem;line-height:1.5}.cols{display:grid;grid-template-columns:1fr 1fr;gap:1.5rem;align-items:start}img{max-width:100%;height:auto}.txt{white-space:normal}</style></head>'
		+ '<body><h1>Quick transcription</h1>' + secs + '</body></html>\n';
}
$(document).on('click', '#qtRun', function() {
	var $st = $('#qtStatus');
	if (typeof T3LLM === 'undefined' || !T3LLM.ready()) {
		$st.text('Add a model key first (Language model panel), then transcribe. Without one, use the guided edition’s copy-and-paste drafting.');
		return;
	}
	var urls = $('#qtUrls').val().split('\n').map(function(x) { return x.trim(); }).filter(function(x) { return /^https?:\/\//.test(x); });
	var files = Array.prototype.slice.call($('#qtFiles')[0].files || []);
	var jobs = files.map(function(f) { return downscale(f).then(function(r) { return { label: r.name || f.name, url: r.url }; }); });
	urls.forEach(function(u, i) { jobs.push(Promise.resolve({ label: 'Page from link ' + (i + 1), url: u })); });
	if (!jobs.length) { $st.text('Give an image link or upload a photo first.'); return; }
	$st.text('Preparing ' + jobs.length + ' page(s)…');
	Promise.all(jobs).then(function(pages) {
		qtPages = pages;
		$('#qtResults').html(pages.map(function(p, i) {
			return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:1rem"><div><img src="' + esc(p.url) + '" alt="' + esc(p.label) + '" style="max-width:100%"/><p class="hint">' + esc(p.label) + '</p></div>'
				+ '<div><label for="qtText' + i + '">Transcription, page ' + (i + 1) + ' (edit me)</label><textarea id="qtText' + i + '" style="min-height:320px" placeholder="The model’s transcription will appear here…"></textarea><p class="hint" id="qtPageStatus' + i + '">Waiting…</p></div></div>';
		}).join(''));
		$('#qtDownloads').prop('hidden', true);
		var chain = Promise.resolve();
		pages.forEach(function(p, i) {
			chain = chain.then(function() {
				$('#qtPageStatus' + i).text('Transcribing with ' + T3LLM.settings().model + '…');
				var prompt = {
					system: 'You are a paleographer. Transcribe only what you can read on the page.',
					parts: [
						{ type: 'text', text: 'Transcribe the text visible on this page only, line by line in the original script and spelling. Plain lines, one line per line: no markdown, no translation, no commentary, no line numbers. Mark anything illegible as […]. If this is not a text page, say so in one line.' },
						{ type: 'image_url', image_url: { url: p.url } }
					]
				};
				return T3LLM.complete(prompt, { settings: { effort: 'low' } }).then(function(r) {
					$('#qtText' + i).val(qtClean(r.text));
					$('#qtPageStatus' + i).text('Done in ' + Math.round((r.ms || 0) / 1000) + 's · ' + ((r.usage && r.usage.total_tokens) || '?') + ' tokens. Edit the text, then download.');
				}).catch(function(e) { $('#qtPageStatus' + i).text('Failed: ' + T3ED.plainError(e)); });
			});
		});
		return chain.then(function() { $('#qtDownloads').prop('hidden', false); $st.text('All page(s) done — edit, then download.'); var r = document.getElementById('qtResults'); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
	}).catch(function(e) { $st.text('Could not prepare the image(s): ' + e.message); });
});
$(document).on('click', '#qtTxt', function() {
	saveAs(qtPages.map(function(p, i) { return '=== Page ' + (i + 1) + ' ===\n' + qtText(i); }).join('\n\n') + '\n', 'text/plain;charset=utf-8', 'quick-transcription.txt');
});
$(document).on('click', '#qtTei', function() { saveAs(qtTEI(), 'application/xml', 'quick-transcription.tei.xml'); });
$(document).on('click', '#qtHtml', function() { saveAs(qtHTML(), 'text/html', 'quick-transcription.html'); });
// a parallel DOCX built directly: page image left, the edited transcription right (T3PUB.docx carries text only)
function qtImgBytes(url) {
	if (/^data:/.test(url)) {
		var m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(url), bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), bytes = new Uint8Array(bin.length);
		for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
		return Promise.resolve({ bytes: bytes, mime: m[1] || 'image/jpeg' });
	}
	return fetch(url).then(function(r) {
		if (!r.ok) throw new Error('image fetch ' + r.status);
		return r.arrayBuffer().then(function(ab) { return { bytes: new Uint8Array(ab), mime: (r.headers.get('content-type') || 'image/jpeg').split(';')[0] }; });
	});
}
function qtImgSize(b) {
	return new Promise(function(res) {
		var u = URL.createObjectURL(new Blob([b.bytes], { type: b.mime })), im = new Image();
		im.onload = function() { URL.revokeObjectURL(u); res({ w: im.naturalWidth || 1200, h: im.naturalHeight || 1600 }); };
		im.onerror = function() { URL.revokeObjectURL(u); res({ w: 1200, h: 1600 }); };
		im.src = u;
	});
}
function qtBuildDocx() {
	return Promise.all(qtPages.map(function(p) {
		return qtImgBytes(p.url).then(function(b) { return qtImgSize(b).then(function(sz) { return { bytes: b.bytes, mime: b.mime, sz: sz, ext: /png/.test(b.mime) ? 'png' : 'jpg' }; }); }).catch(function() { return { bytes: null }; });
	})).then(function(imgs) {
		var rels = '', media = [], body = '';
		imgs.forEach(function(im, i) {
			var rid = 'rId' + (i + 1), cell = '';
			if (im.bytes) {
				media.push({ name: 'word/media/page' + (i + 1) + '.' + im.ext, data: im.bytes });
				rels += '<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page' + (i + 1) + '.' + im.ext + '"/>';
				var cx = 2743200, cy = Math.round(cx * (im.sz.h / im.sz.w));
				cell = '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + (i + 1) + '" name="page' + (i + 1) + '"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="page' + (i + 1) + '.' + im.ext + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
			} else cell = '<w:p><w:r><w:t xml:space="preserve">Image could not be embedded; see ' + esc(qtPages[i].url) + '</w:t></w:r></w:p>';
			var paras = qtText(i).split('\n').map(function(x) { return '<w:p><w:r><w:t xml:space="preserve">' + esc(x) + '</w:t></w:r></w:p>'; }).join('');
			body += '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Page ' + (i + 1) + '</w:t></w:r></w:p>'
				+ '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tr>'
				+ '<w:tc><w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>' + cell + '</w:tc>'
				+ '<w:tc><w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>' + (paras || '<w:p/>') + '</w:tc></w:tr></w:tbl>';
		});
		var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'
			+ body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>';
		var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
		var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
		var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
		return T3PUB.zip([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rootRels }, { name: 'word/document.xml', data: doc }, { name: 'word/styles.xml', data: styles },
			{ name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>' }].concat(media));
	});
}
$(document).on('click', '#qtDocx', function() {
	var $st = $('#qtStatus'); $st.text('Building the Word document with the page image(s)…');
	qtBuildDocx().then(function(bytes) {
		saveAs(bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'quick-transcription.docx');
		$st.text('Word document downloaded (image and transcription side by side).');
	}).catch(function(e) { $st.text('Word export failed: ' + e.message + ' — the TEI and HTML downloads carry the same text.'); });
});

