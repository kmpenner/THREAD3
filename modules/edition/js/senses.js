/*
	Senses in Annotate: the project's own list, a sense for each word from it,
	and the model's proposals, which wait for the editor. Like the interlinear,
	it can be changed after the phase is approved without reopening it.
*/
var Senses = (function() {
	var PER = 5, page = 0, forProject = '', openOn = '', asked = {}, busy = null, status = '', prompt = '';
	function blocks() { var ph = P.phases.annotate, c = lastCycle('annotate'); return ph.status === 'approved' ? ph.approved : (c && c.curated) || {}; }
	function units() { var us = T3ED.senseUnits(blocks().WORK, blocks().SENSES, P.senseList); us.forEach(function(u) { u.words.forEach(function(w) { w.asked = !!asked[w.id]; }); }); return us; }
	function word(us, id) { var x = null; us.forEach(function(u) { u.words.forEach(function(w) { if (w.id === id) x = w; }); }); return x; }
	function keep(us) {
		T3ED.setSenses(P, T3ED.sensesXML(us));
		var c = lastCycle('annotate');
		if (P.phases.annotate.status !== 'approved' && c) { c.checks = T3ED.freshChecks(P, 'annotate', c); $('#checks').html(checksHTML(c.checks)); }
		return save();
	}
	function reset() { if (forProject === P.id) return; forProject = P.id; page = 0; openOn = ''; asked = {}; status = ''; prompt = ''; }
	function name(id) { var x = T3ED.senseEntry(P.senseList, id); return x ? x.entry.auto ? x.entry.label : (x.entry.id + ' ' + x.entry.label).trim() : id; }
	function where(id) { var x = T3ED.senseEntry(P.senseList, id); return x ? x.domains.slice().reverse().map(function(d) { return d.label || d.id; }).join(' › ') : ''; }
	function option(e) { var d = where(e.id); return '<button type="button" data-sn-pick="' + esc(e.id) + '" title="' + esc([e.def, d].filter(Boolean).join(' · ')) + '">' + esc(name(e.id)) + (d ? ' <span class="hint">' + esc(d) + '</span>' : '') + '</button>'; }
	function options(w, q) { var l = T3ED.senseFind(P.senseList, q, w.lemma, 12); return l.length ? l.map(option).join('') : '<span class="hint">Nothing in the list matches.</span>'; }
	function wordHTML(w, us) {
		var on = openOn === w.id, h = '<div class="sn-word' + (w.draft ? ' sn-draft' : '') + '" data-w="' + esc(w.id) + '"><b>' + esc(w.word) + '</b><span>' + esc(w.lemma || '') + '</span>';
		h += '<div dir="ltr">' + w.senses.map(function(s) { return '<span class="sn-tag" title="' + esc(where(s)) + '">' + esc(name(s)) + ' <button type="button" data-sn-del="' + esc(s) + '" aria-label="' + esc('Remove ' + name(s) + ' from ' + w.word) + '">×</button></span>'; }).join('')
			+ (w.draft ? '<button type="button" data-sn-ok aria-label="' + esc('Mark the sense of ' + w.word + ' as checked') + '">Right</button>' : '');
		var same = 0;
		if (w.senses.length && !w.draft && w.lemma && on) us.forEach(function(u) { u.words.forEach(function(x) { if (x.id !== w.id && x.lemma === w.lemma && !x.senses.length) same++; }); });
		h += '<button type="button" data-sn-open aria-expanded="' + on + '" aria-label="' + esc((w.senses.length ? 'Change' : 'Choose') + ' the sense of ' + w.word) + '">' + (on ? 'Close' : w.senses.length ? 'Change' : 'Choose') + '</button>'
			+ (same ? '<button type="button" data-sn-same title="They are put in as unchecked, for you to confirm">Propose for ' + same + ' more of this lemma</button>' : '') + '</div>';
		if (on) h += '<div class="sn-pick" dir="ltr"><input type="search" class="sn-q" autocomplete="off" aria-label="' + esc('Search the list for ' + w.word) + '" placeholder="code or sense"/><div class="sn-opts">' + options(w, '') + '</div></div>';
		return h + '</div>';
	}
	function listHTML() {
		var l = P.senseList, n = l ? l.entries.length : 0;
		return '<details id="snList"' + (l ? '' : ' open') + '><summary>' + (l ? 'The list: ' + esc(l.name || 'unnamed') + ', ' + n + (n === 1 ? ' entry' : ' entries') : 'Load a list of senses') + '</summary><div class="form">'
			+ (l ? '' : '<p class="hint">Any list will do: a dictionary’s senses, semantic domains, or your own. Give it as a table with a heading row (<b>code</b>, <b>sense</b>, <b>domain</b>, <b>lemma</b>; only the sense is needed), as JSON, or as a TEI taxonomy.</p>')
			+ '<label for="snName">Name</label><input type="text" id="snName" value="' + esc(l ? l.name : '') + '" placeholder="what the list is called"/>'
			+ '<label for="snSource">Source and terms of use</label><input type="text" id="snSource" value="' + esc(l ? l.source : '') + '" placeholder="who made it, and its licence"/>'
			+ '<label class="u-pointer"><input type="checkbox" id="snPublish"' + (l && l.publish ? ' checked' : '') + '/> The list’s terms allow its wording to be published</label>'
			+ '<p class="hint">Without this the edition carries only the list’s codes. The whole list is saved in the project file, so anyone you share the project with gets it.</p>'
			+ '<label for="snText">' + (l ? 'Replace the list' : 'The list') + '</label><textarea id="snText" class="code" rows="5" placeholder="' + esc('code\tsense\tdomain\tlemma\n1.1\tspeak\tCommunication\tλέγω, λαλέω') + '"></textarea></div>'
			+ '<div class="actions"><button class="primary" id="snLoad">' + (l ? 'Replace' : 'Use this list') + '</button><label for="snFile">or open a file</label> <input type="file" id="snFile" accept=".csv,.tsv,.txt,.json,.xml"/>' + (l ? '<button id="snDrop">Remove the list</button>' : '') + '</div></details>';
	}
	return {
		panelHTML: function() {
			if (!blocks().WORK) return '';
			reset();
			var us = P.senseList ? units() : [], all = 0, done = 0, open = 0, pages = Math.ceil(us.length / PER);
			page = Math.max(0, Math.min(page, pages - 1));
			us.forEach(function(u) { u.words.forEach(function(w) { all++; if (w.senses.length) { if (w.draft) open++; else done++; } }); });
			var dir = T3ED.textDir((/xml:lang="([^"]+)"/.exec(blocks().WORK) || [])[1] || (P.item && P.item.language));
			var h = '<div class="panel" id="senses"><h2>Senses <span class="sp"></span><span class="hint" id="snCount">' + (P.senseList ? done + ' of ' + all + ' words tagged' + (open ? ', ' + open + ' to check' : '') : '') + '</span></h2>'
				+ '<p class="hint u-mt0">Tag each word with its meaning here, from a list you supply. Readers can then search the edition by meaning. Changes are saved as you make them.</p>' + listHTML();
			if (!P.senseList || !us.length) return h + '</div>';
			var next = T3ED.senseBatch(us, 80), n = 0;
			next.forEach(function(u) { u.words.forEach(function(w) { if (!w.senses.length && !w.asked) n++; }); });
			h += '<div class="actions">' + (busy ? '<button id="snStop">Stop</button>' : n && !aiOff() ? (T3LLM.ready() ? '<button id="snDraft">Propose senses <span class="who m">LLM</span></button>' : '') + '<button id="snCopy">Copy prompt</button>' : !n && Object.keys(asked).length ? '<button id="snAgain">Ask again about the words left out</button>' : '')
				+ '<span class="hint" role="status">' + esc(busy ? status : status || (open ? 'Unchecked proposals are not published. Click Right on each that is, or correct it.' : '')) + '</span></div>'
				+ (prompt && !busy ? '<div class="form"><label for="snPrompt">The prompt</label><textarea id="snPrompt" class="code" rows="3" readonly>' + esc(prompt) + '</textarea><label for="snReply">Paste the reply here</label><textarea id="snReply" class="code" rows="4"></textarea></div><div class="actions"><button class="pasteReply" data-target="#snReply">Paste reply</button><button id="snUse">Use the reply</button></div>' : '')
				+ (pages > 1 ? '<div class="actions"><button data-sn-page="-1"' + (page ? '' : ' disabled') + '>Earlier</button><span class="hint">' + (page + 1) + ' of ' + pages + '</span><button data-sn-page="1"' + (page < pages - 1 ? '' : ' disabled') + '>Later</button>' + (open ? '<button id="snNext">Next to check</button>' : '') + '</div>' : '');
			return h + us.slice(page * PER, page * PER + PER).map(function(u, i) {
				var k = u.words.filter(function(w) { return w.draft; }).length;
				return '<div class="il-unit"><h3>' + esc(u.n || 'Text') + (k ? ' <button type="button" data-sn-all="' + (page * PER + i) + '">All ' + k + ' proposed here are right</button>' : '') + '</h3><div class="il-words" dir="' + dir + '">' + u.words.map(function(w) { return wordHTML(w, us); }).join('') + '</div></div>';
			}).join('') + '</div>';
		},
		draw: function() { $('#senses').replaceWith(Senses.panelHTML()); },
		// redraw and put the focus back on the word
		at: function(id, sel) { Senses.draw(); $('.sn-word').filter(function() { return $(this).data('w') === id; }).find(sel || '[data-sn-open]').first().trigger('focus'); },
		load: function(text) {
			var r = T3ED.senseList(text), l = P.senseList, go = function() {
				P.senseList = { name: $('#snName').val().trim(), source: $('#snSource').val().trim(), publish: $('#snPublish').prop('checked'), entries: r.entries };
				asked = {}; status = ''; prompt = ''; save(); Senses.draw();
				T3.toast(r.entries.length + ' entries loaded.' + (r.problems.length ? ' ' + r.problems.join(' ') : ''));
			};
			if (!r.entries.length) { T3.toast(r.problems.join(' ')); return; }
			if (!l) return go();
			var ids = {}, lost = 0; r.entries.forEach(function(e) { ids['$' + e.id] = 1; });
			units().forEach(function(u) { u.words.forEach(function(w) { if (w.senses.some(function(s) { return !ids['$' + s]; })) lost++; }); });
			if (!lost || confirm(lost + ' tagged word' + (lost === 1 ? ' uses an entry' : 's use entries') + ' the new list does not have, and will lose ' + (lost === 1 ? 'it' : 'them') + '. Replace the list?')) go();
		},
		about: function() { var l = P && P.senseList; if (!l) return; l.name = $('#snName').val().trim(); l.source = $('#snSource').val().trim(); l.publish = $('#snPublish').prop('checked'); save(); $('#snList summary').text('The list: ' + (l.name || 'unnamed') + ', ' + l.entries.length + (l.entries.length === 1 ? ' entry' : ' entries')); },
		drop: function() { if (!confirm('Remove the list and every sense tagged from it?')) return; delete P.senseList; T3ED.setSenses(P, ''); asked = {}; prompt = ''; status = ''; save(); Senses.draw(); },
		open: function(id) { openOn = openOn === id ? '' : id; Senses.at(id, openOn ? '.sn-q' : ''); },
		search: function(id, q) { var w = word(units(), id); if (w) $('.sn-word').filter(function() { return $(this).data('w') === id; }).find('.sn-opts').html(options(w, q)); },
		pick: function(id, s) { var us = units(), w = word(us, id); if (!w) return; w.senses = [s].concat(w.draft ? [] : w.senses.filter(function(x) { return x !== s; })).slice(0, 2); w.draft = false; keep(us); Senses.at(id); },
		del: function(id, s) { var us = units(), w = word(us, id); w.senses = w.senses.filter(function(x) { return x !== s; }); if (!w.senses.length) asked[id] = 1; keep(us); Senses.at(id); },
		right: function(id) { var us = units(); word(us, id).draft = false; keep(us); Senses.at(id); },
		rightAll: function(i) { var us = units(); us[i].words.forEach(function(w) { w.draft = false; }); keep(us); Senses.draw(); },
		same: function(id) { var us = units(), w = word(us, id), n = 0; us.forEach(function(u) { u.words.forEach(function(x) { if (x.id !== id && x.lemma === w.lemma && !x.senses.length) { x.senses = w.senses.slice(); x.draft = true; n++; } }); }); keep(us); Senses.at(id); T3.toast(n + ' proposed. Check each in its place.'); },
		turn: function(by) { page += by; openOn = ''; Senses.draw(); },
		next: function() { var us = units(), i = 0, k; for (k = 1; k <= us.length; k++) { i = (page * PER + PER - 1 + k) % us.length; if (us[i].words.some(function(w) { return w.draft; })) break; } page = Math.floor(i / PER); Senses.draw(); },
		again: function() { asked = {}; status = ''; Senses.draw(); },
		take: function(text, batch) {
			var us = units(), r = T3ED.readSenses(us, P.senseList, text);
			batch.forEach(function(u) { u.words.forEach(function(w) { asked[w.id] = 1; }); });
			if (r.set) keep(us);
			return r;
		},
		copy: function() {
			var b = T3ED.senseBatch(units(), 80), q = T3ED.sensePrompt(P, b);
			if (q.empty) { T3.toast('The list ties every entry to a lemma, and none is a lemma of these words. Choose senses by hand.'); return; }
			prompt = q.text; Senses.batch = b; Senses.draw();
			navigator.clipboard.writeText(prompt).then(function() { T3.toast('Prompt copied, for ' + b.length + ' verse' + (b.length === 1 ? '' : 's') + '. Paste the reply below.'); }, function() { $('#snPrompt').trigger('select'); T3.toast('This browser refused to copy. The prompt is selected: copy it yourself.'); });
		},
		use: function() {
			var r = Senses.take($('#snReply').val(), Senses.batch || []);
			if (!r.set) { (Senses.batch || []).forEach(function(u) { u.words.forEach(function(w) { delete asked[w.id]; }); }); T3.toast('No senses from the list were found in that reply.'); return; }
			prompt = ''; status = r.set + ' proposed' + (r.unknown.length ? '; ' + r.unknown.length + ' not in the list were left out' : '') + '.'; Senses.draw();
		},
		draft: function() {
			if (busy) return;
			var p = P, ctl = busy = new AbortController(), set = 0, bad = 0, none = false;
			prompt = '';
			function show(t) { status = t; if (P === p && view === 'annotate') Senses.draw(); }
			function step() {
				// another project was opened: stop there, with what is saved
				if (P !== p || ctl.signal.aborted) return;
				var b = T3ED.senseBatch(units(), 80);
				if (!b.length) return;
				var q = T3ED.sensePrompt(P, b);
				if (q.empty) { b.forEach(function(u) { u.words.forEach(function(w) { asked[w.id] = 1; }); }); none = true; return step(); }
				show('Asking about ' + b[0].n + (b.length > 1 ? ' to ' + b[b.length - 1].n : '') + '…');
				return T3LLM.complete({ parts: [{ type: 'text', text: q.text }] }, { settings: modelFor('annotate'), signal: ctl.signal }).then(function(r) {
					if (P !== p) return;
					var x = Senses.take(r.text, b); set += x.set; bad += x.unknown.length;
					return step();
				});
			}
			return Promise.resolve().then(step).then(function() { return ''; }, function(e) { return ctl.signal.aborted ? '' : ' Stopped: ' + T3ED.plainError(e); }).then(function(err) {
				busy = null;
				show(set + ' proposed' + (bad ? '; ' + bad + ' not in the list were left out' : '') + '.' + (none && !set ? ' The list has no entry for the lemmas of the other words.' : '') + (set ? ' Check each before it is published.' : '') + err);
			});
		},
		stop: function() { if (busy) busy.abort(); }
	};
})();
function snAt(el) { return $(el).closest('.sn-word').data('w'); }
$(document).on('click', '#snLoad', function() { Senses.load($('#snText').val()); });
$(document).on('change', '#snFile', function() { var f = this.files[0]; if (f) f.text().then(function(t) { if (!$('#snName').val().trim()) $('#snName').val(f.name.replace(/\.\w+$/, '')); Senses.load(t); }); });
$(document).on('change', '#snName, #snSource, #snPublish', function() { Senses.about(); });
$(document).on('click', '#snDrop', function() { Senses.drop(); });
$(document).on('click', '#snDraft', function() { Senses.draft(); });
$(document).on('click', '#snStop', function() { Senses.stop(); });
$(document).on('click', '#snAgain', function() { Senses.again(); });
$(document).on('click', '#snCopy', function() { Senses.copy(); });
$(document).on('click', '#snUse', function() { Senses.use(); });
$(document).on('click', '#snNext', function() { Senses.next(); });
$(document).on('click', '[data-sn-page]', function() { Senses.turn(+$(this).data('sn-page')); });
$(document).on('click', '[data-sn-all]', function() { Senses.rightAll(+$(this).data('sn-all')); });
$(document).on('click', '[data-sn-open]', function() { Senses.open(snAt(this)); });
$(document).on('click', '[data-sn-ok]', function() { Senses.right(snAt(this)); });
$(document).on('click', '[data-sn-same]', function() { Senses.same(snAt(this)); });
$(document).on('click', '[data-sn-del]', function() { Senses.del(snAt(this), this.getAttribute('data-sn-del')); });
$(document).on('click', '[data-sn-pick]', function() { Senses.pick(snAt(this), this.getAttribute('data-sn-pick')); });
$(document).on('input', '.sn-q', function() { Senses.search(snAt(this), this.value); });
