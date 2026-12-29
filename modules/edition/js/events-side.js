/* Guided Edition: the side panel: materials, IIIF, the model settings and the project list. Plain global script, loaded after events.js (see index.html). */
var iiifLoaded = null;
$(document).on('click', '#iiifFetch', function() {
	var raw = ($('#iiifInput').val() || '').trim();
	if (!raw) return;
	var p = /^\s*\{/.test(raw) ? Promise.resolve(raw) : fetch(raw).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
	p.then(function(txt) {
		iiifLoaded = T3ED.parseIIIFManifest(txt);
		if (/^https?:/.test(raw)) iiifLoaded.url = raw;
		if (!iiifLoaded.canvases.length) { $('#iiifCanvases').text('No image canvases found in manifest.'); return; }
		if (!$('#mLabel').val() && iiifLoaded.label) $('#mLabel').val(iiifLoaded.label);
		if (!$('#mProv').val()) $('#mProv').val([iiifLoaded.label, iiifLoaded.attribution, /^https?:/.test(raw) ? raw : ''].filter(Boolean).join(' · '));
		var n = iiifLoaded.canvases.length;
		$('#iiifCanvases').html('<div class="u-mb25" style="position:sticky;top:0;background:var(--t3-surface);padding:.2rem 0"><b>' + n + ' canvas(es)</b>. Check the ones you want (shift-click checks a run), or give their numbers: '
			+ '<input id="iiifRange" size="14" placeholder="e.g. 177-183" aria-label="Canvas numbers to check, such as 177-183 or 5, 9-12"> <button id="iiifRangeSet" type="button">Check</button> '
			+ '<span id="iiifCount">0 checked</span> — <a href="#" id="iiifUseSelected">add checked to URLs</a></div>'
			+ iiifLoaded.canvases.map(function(c, i) {
				return '<label style="display:block;margin:.1rem 0"><input type="checkbox" class="iiifCv" value="' + i + '"> ' + (i + 1) + '. ' + esc(c.label) + '</label>';
			}).join(''));
	}).catch(function(e) { $('#iiifCanvases').text('Could not load manifest: ' + e.message); });
});
function iiifCount() { $('#iiifCount').text($('.iiifCv:checked').length + ' checked'); }
// numbers as shown (1 = first canvas): "177-183", "5, 9-12"
function iiifRange(txt, n) {
	var out = [];
	String(txt).split(/[,;\s]+/).forEach(function(part) {
		var m = /^(\d+)(?:[-–](\d+))?$/.exec(part);
		if (!m) return;
		var a = +m[1], b = m[2] ? +m[2] : a;
		if (a > b) { var t = a; a = b; b = t; }
		for (var k = Math.max(1, a); k <= Math.min(n, b); k++) out.push(k - 1);
	});
	return out;
}
$(document).on('click', '#iiifRangeSet', function() {
	if (!iiifLoaded) return;
	var idx = iiifRange($('#iiifRange').val(), iiifLoaded.canvases.length);
	if (!idx.length) { T3.toast('Give canvas numbers between 1 and ' + iiifLoaded.canvases.length + ', such as 177-183.'); return; }
	$('.iiifCv').prop('checked', false);
	idx.forEach(function(i) { $('.iiifCv[value="' + i + '"]').prop('checked', true); });
	var $first = $('.iiifCv[value="' + idx[0] + '"]');
	if ($first.length) $first[0].scrollIntoView({ block: 'nearest' });
	iiifCount();
});
$(document).on('keydown', '#iiifRange', function(e) { if (e.key === 'Enter') { e.preventDefault(); $('#iiifRangeSet').click(); } });
var iiifLast = null;
$(document).on('click', '.iiifCv', function(e) {
	var i = +this.value;
	if (e.shiftKey && iiifLast != null) {
		var on = this.checked;
		for (var k = Math.min(i, iiifLast); k <= Math.max(i, iiifLast); k++) $('.iiifCv[value="' + k + '"]').prop('checked', on);
	}
	iiifLast = i; iiifCount();
});
$(document).on('click', '#iiifUseSelected', function(e) {
	e.preventDefault();
	if (!iiifLoaded) return;
	var urls = $('.iiifCv:checked').map(function() { return iiifLoaded.canvases[+this.value].url; }).get();
	if (!urls.length) { T3.toast('Check some canvases first.'); return; }
	var cur = ($('#mUrls').val() || '').trim();
	$('#mUrls').val((cur ? cur + '\n' : '') + urls.join('\n'));
});

/* side panel */
$(document).on('click', '[data-side]', function() { sideTab = $(this).data('side'); renderSide(); });
$(document).on('change', '#noAI', function() {
	P.noAI = this.checked;
	save(); renderSide(); render();
	T3.toast(P.noAI ? 'Working without AI: no model is offered in this project.' : 'AI drafting is offered again.');
});
$(document).on('click', '[data-tab]', function(e) { e.preventDefault(); sideTab = $(this).data('tab'); renderSide(); });
$(document).on('click', '#addMat', function() { matForm = {}; renderSide(); });
$(document).on('click', '#cancelMat', function() { matForm = null; renderSide(); });
$(document).on('click', '[data-fulfil]', function() { matForm = { request: $(this).data('fulfil') }; sideTab = 'materials'; renderSide(); $('#mLabel').focus(); });
// the last reason given, offered for the next decline (requests come in runs)
var declineReason = '';
function declineRequest(id, why) {
	var r = P.requests.filter(function(x) { return x.id === id; })[0];
	if (r) { r.status = 'declined'; r.reply = why; }
}
$(document).on('click', '[data-decline]', function() {
	var r = P.requests.filter(function(x) { return x.id === $(this).data('decline'); }.bind(this))[0];
	T3.prompt('Tell the model why (it sees your reply):', {
		title: 'Decline request',
		defaultValue: declineReason,
		placeholder: 'e.g. No better scan exists; work from what you have.',
		okLabel: 'Decline'
	}).then(function(why) {
		if (why === null) return;
		declineReason = why;
		declineRequest(r.id, why);
		save(); render(); renderSide();
		T3.toast('Declined ' + r.id + '. The model sees your reply in its next draft; the claim it supported stays flagged as unverified.');
	});
});
$(document).on('click', '[data-reopen]', function() {
	var id = $(this).data('reopen'), r = P.requests.filter(function(x) { return x.id === id; })[0];
	if (!r) return;
	r.status = 'open';
	save(); render(); renderSide();
	T3.toast('Reopened ' + r.id + '. Supply it, or decline it again. Your earlier reply stays on the card.');
});
$(document).on('click', '[data-delmat]', function() {
	var id = $(this).data('delmat');
	T3.confirm('Remove ' + id + '? Phases already approved keep what they drew from it.', {
		title: 'Remove material',
		okLabel: 'Remove',
		danger: true
	}).then(function(ok) {
		if (!ok) return;
		P.materials = P.materials.filter(function(m) { return m.id !== id; });
		save(); renderSide();
	});
});

function downscale(file) {
	return new Promise(function(res, rej) {
		var fr = new FileReader();
		fr.onerror = function() { rej(new Error('could not read ' + file.name)); };
		if (!/^image\//.test(file.type)) {
			if (/^text\/|json|xml|markdown/.test(file.type) || /\.(md|txt|json|xml|tei|csv|tsv|html?)$/i.test(file.name)) {
				fr.onload = function() { res({ name: file.name, text: String(fr.result) }); };
				fr.readAsText(file);
			} else rej(new Error(file.name + ' is neither an image, a PDF nor a text file'));
			return;
		}
		fr.onload = function() {
			var img = new Image();
			img.onerror = function() { rej(new Error(file.name + ' could not be opened as an image')); };
			img.onload = function() {
				var k = Math.min(1, 2400 / Math.max(img.width, img.height));
				var cv = document.createElement('canvas');
				cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
				cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
				res({ name: file.name, url: cv.toDataURL('image/jpeg', 0.88) });
			};
			img.src = fr.result;
		};
		fr.readAsDataURL(file);
	});
}

function matError(msg) { $('#matMsg').text(msg).addClass('err'); T3.toast(msg); }
$(document).on('change', '#mFiles', function() {
	var fs = Array.prototype.slice.call(this.files || []);
	$('#mFileList').text(fs.length ? 'To add: ' + fs.map(function(f) { return f.name; }).join(', ') : '');
	pdfPick(fs);
	if (fs.length && !fs.some(isPdf) && !$('#mLabel').val().trim()) $('#mLabel').val(fs.length === 1 ? fs[0].name : fs[0].name + ' and ' + (fs.length - 1) + ' more');
	$('#matMsg').text('').removeClass('err');
});
$(document).on('click', '#saveMat', function() {
	var $b = $(this);
	if ($b.prop('disabled')) return;
	var urls = $('#mUrls').val().split('\n').map(function(u) { return u.trim(); }).filter(Boolean);
	var files = Array.prototype.slice.call($('#mFiles')[0].files || []);
	var text = $('#mText').val(), prov = ($('#mProv').val() || '').trim();
	if ($('#mReq').val()) matForm = Object.assign({}, matForm, { request: $('#mReq').val() });
	if (urls.some(function(u) { return T3ED.googleBook(u); })) {
		matError('Google Books pages cannot be added by address: Google sends an “image not available” picture instead. Download the book’s PDF there, choose it under Upload files, and put the book’s address under Where it comes from.');
		return;
	}
	var forLink = matForm && matForm.request && /^https?:\/\//i.test(prov);
	// a request can be answered with a link alone: the link becomes the material's text
	if (!files.length && !urls.length && !text.trim() && forLink) text = 'See ' + prov;
	if (!files.length && !urls.length && !text.trim()) { matError('Nothing to add: choose a file, paste text, give an image URL, or (for a request) a link under Where it comes from.'); return; }
	var dup = files.map(function(f) { return f.name; }).concat(urls.map(function(u) { return u.split('/').pop().split('?')[0]; }))
		.map(function(n) { var hit = P.materials.filter(function(m) { return (m.images || []).some(function(im) { return im.name === n; }); })[0]; return hit ? n + ' (already ' + hit.id + ')' : null; }).filter(Boolean);
	if (dup.length) { matError('Not added: ' + dup.join(', ') + ' is already a material. Remove the old one first, or rename the file if it is a different image.'); return; }
	$b.prop('disabled', true); $('#matMsg').text('Reading ' + (files.length || '') + (files.length ? ' file(s)…' : '…')).removeClass('err');
	Promise.all(files.map(function(f) { return isPdf(f) ? pdfImages(f, prov) : downscale(f); })).then(function(up) {
		var pdf = up.filter(function(x) { return x.plan; })[0];
		if (pdf) { prov = pdf.plan.provenance; up = up.filter(function(x) { return !x.plan; }).concat(pdf.images); }
		var images = urls.map(function(u, i) { return { name: (u.split('/').pop().split('?')[0] || 'image' + (i + 1)).slice(-60), url: u }; })
			.concat(up.filter(function(x) { return x.url; }));
		var texts = up.filter(function(x) { return x.text != null; });
		if (texts.length) text = (text.trim() ? text.trim() + '\n\n' : '') + texts.map(function(t) { return (texts.length > 1 || text.trim() ? '## ' + t.name + '\n\n' : '') + t.text; }).join('\n\n');
		var label = $('#mLabel').val().trim() || (pdf ? pdf.plan.label : files.length ? files.map(function(f) { return f.name; }).join(', ').slice(0, 80) : images.length ? images[0].name : '');
		var m = T3ED.addMaterial(P, { kind: images.length ? 'image' : 'text', label: label, provenance: prov,
			text: text, images: images, request: matForm && matForm.request, sameSheetAs: $('#mSame').val() || null,
			manifest: iiifLoaded && images.some(function(im) { return iiifLoaded.canvases.some(function(c) { return c.url === im.url; }); })
				? { url: iiifLoaded.url || '', label: iiifLoaded.label, metadata: iiifLoaded.metadata || [] } : null });
		var forReq = matForm && matForm.request;
		var twice = T3ED.repeatedImages(P.materials.reduce(function(a, x) { return a.concat(x.images || []); }, []))
			.filter(function(g) { return g.some(function(n) { return images.some(function(im) { return im.name === n; }); }); });
		matForm = null;
		pdfClose();
		save(); render(); renderSide();
		if (pdf && pdf.blank.length) T3.toast('Nothing could be seen on ' + pdf.blank.join(', ') + '. Look at the page: it may be blank in the book, or its picture could not be read.', 12000);
		T3.toast(m.id + ' (' + (label || m.kind) + ') added' + (forReq ? ' for ' + forReq + ', which is now fulfilled' : '') + '. The model sees it in the next draft of any phase that uses materials.', 4000);
		if (twice.length) T3.toast('The same picture is there under more than one name: ' + twice.map(function(g) { return g.join(' = '); }).join('; ') + '. Look at it: it may be a page added twice, or a site’s “image not available” picture.', 12000);
	}).catch(function(e) {
		$b.prop('disabled', false);
		matError('Not added: ' + e.message + '. Nothing was saved; the form keeps what you entered.');
	});
});

function readModelForm() {
	T3LLM.save({ endpoint: $('#sEndpoint').val().trim(), key: $('#sKey').val().trim(), model: $('#sModel').val().trim(), decisionModel: ($('#sDecisionModel').val() || '').trim() || 'google/gemini-decision-2', effort: $('#sEffort').val(), maxTokens: +$('#sMaxTokens').val() || 32000, remember: $('#sRemember').prop('checked') });
}

// the last tiny-completion check per endpoint+model, shown as a badge in the model panel
var modelListCache = null;
function recordModelCheck(endpoint, model, ok, msg) {
	try {
		var m = JSON.parse(localStorage.getItem('t3-model-checks') || '{}');
		m[String(endpoint || '') + '|' + String(model || '').trim()] = { ok: !!ok, msg: String(msg || ''), at: new Date().toISOString() };
		localStorage.setItem('t3-model-checks', JSON.stringify(m));
	} catch (e) {}
}
function refreshModelCheckBadge() {
	var $b = $('#modelCheckBadge');
	if ($b.length && typeof modelCheckBadge === 'function') { var s = T3LLM.settings(); $b.html(modelCheckBadge(s.endpoint, s.model)); }
}
function runModelCheck(endpoint, model, announce) {
	if (!endpoint || !model || !T3LLM.checkModel) return Promise.resolve(null);
	return T3LLM.checkModel({ settings: { endpoint: endpoint, model: model } }).then(function(r) {
		recordModelCheck(endpoint, model, true, '');
		refreshModelCheckBadge();
		var $m = $('#modelSaved'); if ($m.length) $m.text('Saved. Drafts now go to ' + model + ' (check: it answers).');
		if (announce) T3.toast('Model check: ' + model + ' answers on this endpoint.');
		return r;
	}, function(e) {
		var msg = T3ED.plainError(e);
		recordModelCheck(endpoint, model, false, msg);
		refreshModelCheckBadge();
		var $m = $('#modelSaved'); if ($m.length) $m.text('Saved, but the model check failed: ' + msg);
		if (announce) T3.toast('Model check failed for ' + model + ': ' + msg, 7000);
		return null;
	});
}

function fetchKeyLimit() {
	var ep = ($('#sEndpoint').val() || '').trim(), key = ($('#sKey').val() || '').trim();
	var $el = $('#keyLimitStatus');
	if (!$el.length) return;
	if (!/openrouter\.ai/i.test(ep) || !key || !T3LLM.keyInfo) { $el.text(''); return; }
	T3LLM.keyInfo({ endpoint: ep, key: key }).then(function(info) {
		if (!info) { $el.text(''); return; }
		var txt = info.limit != null
			? 'Key cap: $' + Number(info.remaining != null ? info.remaining : Math.max(0, info.limit - (info.usage || 0))).toFixed(2) + ' remaining of $' + Number(info.limit).toFixed(2)
			: 'Key cap: unlimited';
		if (info.usage != null) txt += ' ($' + Number(info.usage).toFixed(2) + ' used)';
		$el.text(txt);
	});
}

var modelFetchTimer = null;
function fetchModelList(notify) {
	var ep = ($('#sEndpoint').val() || '').trim();
	var key = ($('#sKey').val() || '').trim();
	if (!ep) return;
	// Do not query openrouter without a key
	if (/openrouter\.ai/i.test(ep) && !key) return;

	var $st = $('#modelListStatus');
	if (notify && $st.length) $st.text('Fetching models…');
	T3LLM.listModels({ endpoint: ep, key: key })
		.then(function(list) {
			if (!list || !list.length) {
				if (notify && $st.length) $st.text('No models returned by endpoint.');
				return;
			}
			var $dl = $('#modelList');
			if ($dl.length) {
				var opts = list.map(function(m) {
					var label = m.name ? m.id + ' (' + m.name + ')' : m.id;
					if (m.vision) label += ' [vision]';
					return '<option value="' + esc(m.id) + '">' + esc(label) + '</option>';
				}).join('');
				$dl.html(opts);
			}
			if ($st.length) {
				modelListCache = { endpoint: ep, ids: list.map(function(m) { return m.id; }) };
				var visionIds = list.filter(function(m) { return m.vision; }).map(function(m) { return m.id; });
				var visionText = visionIds.length
					? ' (' + visionIds.length + ' vision-capable' + (visionIds.length <= 4 ? ': ' + visionIds.join(', ') : ', marked [vision] in the list') + ')'
					: '';
				var selModel = ($('#sModel').val() || '').trim();
				var memberText = selModel && modelListCache.ids.indexOf(selModel) < 0
					? ' The selected model ' + selModel + ' is not in this endpoint\u2019s list \u2014 check the spelling, or it belongs to another provider.'
					: '';
				$st.text(list.length + ' models available' + visionText + '.' + memberText);
			}
		})
		.catch(function(err) {
			if (notify && $st.length) $st.text('Could not fetch models: ' + err.message);
		});
}

function queueFetchModelList() {
	clearTimeout(modelFetchTimer);
	modelFetchTimer = setTimeout(function() { fetchModelList(false); fetchKeyLimit(); }, 600);
}

// the key field always shows the key held for the endpoint in the form, never the previous provider's
function syncKeyField() {
	var ep = ($('#sEndpoint').val() || '').trim();
	$('#sKey').val(T3LLM.keyFor(ep));
	$('#sRemember').prop('checked', T3LLM.remembered(ep));
	$('#sKeyUser').val('THREAD3 key: ' + (ep.replace(/^https?:\/\//, '').split('/')[0]));
	$('#modelSaved').text($('#sKey').val() ? 'Using the key saved for this provider.' : 'No key saved for this provider yet.');
	var $st = $('#modelStatus'); if ($st.length && typeof modelStatusText === 'function') $st.html('<b>' + esc(modelStatusText()) + '</b>');
}
$(document).on('change', '#sEndpoint', syncKeyField);
$(document).on('input', '#sEndpoint, #sKey', queueFetchModelList);
// choosing a provider fills its endpoint and a starting model, then lists its models
$(document).on('change', '#sProvider', function() {
	var p = T3LLM.PROVIDERS.filter(function(x) { return x.id === $('#sProvider').val(); })[0];
	$('.provCard').removeClass('on').filter(function() { return $(this).data('prov') === (p ? p.id : ''); }).addClass('on');
	$('#modelForm').toggleClass('other', !p);
	if (!p) { $('#getKey').prop('hidden', true); $('#keySteps').text(''); $('#providerNote').text('Any OpenAI-compatible endpoint that allows calls from a web page.'); $('#frontierLine').html(''); return; }
	$('#sEndpoint').val(p.endpoint);
	syncKeyField();
	if (p.model) $('#sModel').val(p.model);
	$('#sKey').attr('placeholder', p.keyHint);
	$('#providerNote').text(p.note);
	$('#getKey').attr('href', p.keyUrl).text('Get a free key from ' + p.name.replace(/ \(.*/, '')).prop('hidden', !p.keyUrl);
	$('#keySteps').text(keySteps(p));
	$('#frontierLine').html(frontierLine($('#sModel').val(), p));
	queueFetchModelList();
});
// the provider cards are the visible picker; they drive the hidden select
$(document).on('click', '.provCard', function(e) {
	e.preventDefault();
	$('#sProvider').val($(this).data('prov') || '').trigger('change');
});
// typing a model id keeps the frontier's bold entry and "Next step up" in step
$(document).on('input', '#sModel', function() {
	$('#frontierLine').html(frontierLine($(this).val(), T3LLM.PROVIDERS.filter(function(x) { return x.id === $('#sProvider').val(); })[0]));
});
$(document).on('click', '#refreshModels', function() {
	readModelForm();
	fetchModelList(true);
	fetchKeyLimit();
});
// one-line ping so credential entry ends in a known-good state, not a guess at the first real draft
$(document).on('click', '#testModel', function() {
	readModelForm();
	var $t = $('#modelTest'), s = T3LLM.settings();
	if (!T3LLM.ready()) { $t.text('No key for this endpoint yet — sign in or paste one above, or draft by copy-and-paste.'); return; }
	$t.text('Testing ' + s.model + '…');
	T3LLM.complete({ system: 'Reply briefly.', parts: [{ type: 'text', text: 'Reply with exactly: OK' }] }, { settings: { maxTokens: 2048, effort: 'low' } }).then(function(r) {
		$t.text('OK — ' + r.model + ' answered in ' + Math.round((r.ms || 0) / 1000) + 's. THREAD3 can draft with it.');
		recordModelCheck(s.endpoint, s.model, true, ''); refreshModelCheckBadge();
		var $st = $('#modelStatus'); if ($st.length && typeof modelStatusText === 'function') $st.html('<b>' + esc(modelStatusText()) + '</b>');
	}).catch(function(err) { var msg = T3ED.plainError(err); $t.text('Failed: ' + msg); recordModelCheck(s.endpoint, s.model, false, msg); refreshModelCheckBadge(); });
});
$(document).on('click', '.frontierPick, #modelStepUp', function(e) {
	e.preventDefault();
	var m = $(this).data('model');
	if (!m) return;
	$('#sModel').val(m);
	readModelForm();
	var picked = T3LLM.settings();
	if (P) renderSide(); else render();
	T3.toast('Model set to ' + m + '.');
	if (T3LLM.ready()) runModelCheck(picked.endpoint, picked.model, true);
});
function runScriptProbe(imgUrl) {
	readModelForm();
	var model = T3LLM.settings().model;
	var $res = $('#probeResult').html('Testing ' + esc(model) + ' on one image…');
	var prompt = {
		system: 'You are a paleographer. Transcribe only what you can read.',
		parts: [
			{ type: 'text', text: 'Transcribe the first five lines of text visible on this manuscript page, in the original script, one line per line. Do not translate or explain. If you cannot read the script, say so.' },
			{ type: 'image_url', image_url: { url: imgUrl } }
		]
	};
	T3LLM.complete(prompt, { settings: { maxTokens: 1024 } }).then(function(r) {
		$res.html('<div class="pre" style="max-height:140px;margin:.25rem 0">' + esc(r.text) + '</div>'
			+ '<div class="actions"><button type="button" class="probeVerdict" data-v="ok" data-model="' + esc(model) + '">Reads this script ✓</button>'
			+ '<button type="button" class="probeVerdict" data-v="fail" data-model="' + esc(model) + '">Cannot read ✗</button></div>');
	}).catch(function(err) {
		$res.html('<span class="err">Probe failed: ' + esc(T3ED.plainError(err)) + '</span>');
	});
}
// the page image to test on: not a contact sheet or thumbnail, and the largest of the rest (an embedded image's size stands for its resolution)
function probeImage() {
	if (!P) return null;
	var small = /contact[ _-]?sheet|thumbnail|low[ -]resolution|overview/i, best = null;
	(P.materials || []).forEach(function(m) {
		(m.images || []).forEach(function(im) {
			if (!im.url) return;
			var score = (small.test((m.label || '') + ' ' + (im.name || '')) ? 0 : 1e12) + (/^data:/.test(im.url) ? im.url.length : 1e6);
			if (!best || score > best.score) best = { url: im.url, score: score };
		});
	});
	return best;
}
$(document).on('click', '#probeScript', function() {
	readModelForm();
	if (!T3LLM.ready()) { T3.toast('Add an API key first.'); return; }
	var im = probeImage();
	if (im) runScriptProbe(im.url);
	else $('#probeFile').val('').click();
});
$(document).on('change', '#probeFile', function() {
	var f = this.files && this.files[0];
	if (!f) return;
	downscale(f).then(function(r) { if (r.url) runScriptProbe(r.url); }).catch(function(e) { T3.toast(e.message); });
});
$(document).on('click', '.probeVerdict', function() {
	var v = $(this).data('v'), model = $(this).data('model');
	try {
		var m = JSON.parse(localStorage.getItem('t3-script-probes') || '{}');
		if (P && P.id) m[P.id + '|' + model] = v;
		m[model] = v;
		localStorage.setItem('t3-script-probes', JSON.stringify(m));
	} catch (e) {}
	$('#modelProbeBadge').html(typeof scriptProbeBadge === 'function' ? scriptProbeBadge(model) : '');
	$('#probeResult').text(v === 'ok' ? 'Recorded: ' + model + ' reads this script.' : 'Recorded: ' + model + ' cannot read this script. Try "Next step up →".');
});
$(document).on('submit', '#modelForm', function(e) {
	e.preventDefault();
	readModelForm();
	$('#modelSaved').text(T3LLM.ready() ? 'Saved. Drafts now go to ' + T3LLM.settings().model + '.' : 'Saved. Add a key to draft directly.');
	var $st = $('#modelStatus'); if ($st.length && typeof modelStatusText === 'function') $st.html('<b>' + esc(modelStatusText()) + '</b>');
	if (T3LLM.ready()) runModelCheck(T3LLM.settings().endpoint, T3LLM.settings().model, false);
	if (P) renderMain();
});
$(document).on('click', '#orSignIn', function() {
	readModelForm();
	T3LLM.signIn().catch(function(e) { T3.toast(e.message || String(e)); });
});
$(document).on('click', '#vaultStore', function() {
	readModelForm();
	T3LLM.vaultStore().then(function(ok) { $('#modelSaved').text(ok ? 'Key offered to the password manager.' : 'The password manager did not take the key.'); });
});
$(document).on('click', '#vaultLoad', function() {
	T3LLM.vaultLoad().then(function(ok) { if (ok) render(); else T3.toast('No saved key found.'); });
});
$(document).on('click', '#forgetKey', function() {
	T3LLM.forget(); render(); T3.toast('Key forgotten in this browser. Revoke it at the provider if it may have leaked.');
});

$(document).on('click', '#expProj', function() {
	var a = document.createElement('a');
	a.href = URL.createObjectURL(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }));
	a.download = 'thread3-project-' + (P.item.title || P.id).replace(/[^\w\-]+/g, '_') + '.json';
	a.click();
});
$(document).on('click', '#impProj', function() { $('#impFile').click(); });
$(document).on('change', '#impFile', function() {
	var f = this.files[0];
	if (!f) return;
	f.text().then(function(t) {
		var j = JSON.parse(t);
		var list = j && j.thread3Backup ? j.projects : [j];
		if (!list.length || !list.every(function(p) { return p && p.phases && p.item; })) throw new Error('not a THREAD3 project or backup');
		var clash = list.filter(function(p) { return projects.some(function(x) { return x.id === p.id; }); });
		function doPut() {
			return Promise.all(list.map(function(p) { return Store.put(p); })).then(loadProjects).then(function() {
				openProject(list[0]); T3.toast(list.length > 1 ? list.length + ' projects restored.' : 'Project imported.');
			});
		}
		if (clash.length) {
			return T3.confirm('Replace ' + clash.length + ' project(s) already in this browser with the copies in the file?', {
				title: 'Replace existing projects?',
				okLabel: 'Replace',
				danger: true
			}).then(function(ok) { if (ok) return doPut(); });
		}
		return doPut();
	}).catch(function(e) { T3.toast('Import failed: ' + e.message); });
});
$(document).on('click', '#delProj', function() {
	T3.confirm('Delete this project and all its drafts? This cannot be undone.', {
		title: 'Delete project',
		okLabel: 'Delete',
		danger: true
	}).then(function(ok) {
		if (!ok) return;
		Store.del(P.id).then(loadProjects).then(function() { openProject(projects[0] || null); });
	});
});

$(document).on('change', '#projPick', function() {
	var v = $(this).val();
	if (v === '__corpus') { history.replaceState(null, '', location.pathname); Corpus.show(); return; }
	Corpus.off();
	if (v === '__sample') { openSample(); return; }
	if (v === '__new') { history.replaceState(null, '', location.pathname); openProject(null); return; }
	history.replaceState(null, '', location.pathname);
	openProject(projects.filter(function(p) { return p.id === v; })[0]);
});

$(document).on('input change', '#lookAccent', function(e) { P.look = Object.assign({}, P.look, { accent: this.value }); applyLook(); if (e.type === 'change') { save(); renderRail(); } });
$(document).on('change', '#lookFont', function() { P.look = Object.assign({}, P.look, { font: this.value }); save(); renderRail(); });
$(document).on('click', '#lookReset', function() { delete P.look; save(); renderRail(); });

// per-phase model override (blank = project model)
$(document).on('change', '#phaseModel', function(e) {
	if (!e.originalEvent || /\s/.test($(this).val().trim())) { $(this).val((P.models || {})[view] || ''); return; } // ignore autofill and non-model text
	T3ED.setPhaseModel(P, view, $(this).val());
	save(); render();
	T3.toast(T3ED.phaseModel(P, view) ? 'This phase now drafts with ' + T3ED.phaseModel(P, view) + '.' : 'This phase uses the project model again.');
	var pm = T3ED.phaseModel(P, view);
	if (pm && T3LLM.ready()) runModelCheck(T3LLM.settings().endpoint, pm, true);
});

// the Project panel's scope list: tick a switched-off phase back in, untick to switch one off
$(document).on('change', '.scopePhase', function() {
	var s = $(this).val(), ph = P && P.phases[s];
	if (!ph) return;
	if (ph.status === 'approved') { this.checked = true; T3.toast(info(s).label + ' is approved; reopen it to change it.'); return; }
	if (this.checked) {
		if (ph.status === 'skipped') { T3ED.reopen(P, s); T3.toast(info(s).label + ' is back in scope.'); }
	} else {
		T3ED.skip(P, s, 'Switched off in the project scope by the editor');
		T3.toast(info(s).label + ' switched off.');
	}
	save(); render();
});

// a Dead Sea Scroll from SQE's public API, into the material form (the editor reviews it, then Add)
$(document).on('click', '#sqeFetch', function() {
	var name = ($('#sqeName').val() || '').trim(), frags = ($('#sqeFrag').val() || '').split(',').map(function(x) { return x.trim(); }).filter(Boolean);
	if (!name) return;
	var get = function(u) { return fetch(u).then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status + ' from SQE'); return r.json(); }); };
	$('#sqeMsg').text('Asking SQE for ' + name + '…');
	get(T3TOOLS.sqeEditionsURL()).then(function(list) {
		var hit = T3TOOLS.sqeFind(list, name);
		if (!hit.id) throw new Error('SQE has no public edition ' + name + '.' + (hit.near.length ? ' Similar: ' + hit.near.join(', ') : ''));
		return get(T3TOOLS.sqeTextURL(hit.id)).then(function(full) {
			var r = T3TOOLS.sqeWitness(full, { fragments: frags.length ? frags : null });
			$('#mText').val(r.xml);
			if (!$('#mLabel').val()) $('#mLabel').val(r.name + (frags.length ? ' ' + frags.join(', ') : '') + ' (SQE)');
			$('#mProv').val('Scripta Qumranica Electronica, edition ' + hit.id + ' (' + T3TOOLS.sqeTextURL(hit.id) + '), read ' + new Date().toISOString().slice(0, 10) + '. ' + r.licence);
			$('#sqeMsg').text(r.name + ': ' + r.lines + ' line(s), ' + r.signs + ' letter(s) in the Text box. Review it, then Add.');
		});
	}).catch(function(e) { $('#sqeMsg').text(e.message); });
});
