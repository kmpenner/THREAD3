/*
	The interlinear in Annotate: a gloss and a place in the reading order for
	each word. It can be changed after the phase is approved, without
	reopening it, because no later phase's checks rest on it.
*/
var Interlinear = (function() {
	var PER = 10, page = 0, forProject = '';
	function blocks() { var ph = P.phases.annotate, c = lastCycle('annotate'); return ph.status === 'approved' ? ph.approved : (c && c.curated) || {}; }
	function units() { return T3ED.interlinearUnits(blocks().WORK, blocks().GLOSSES); }
	function trans() { return T3ED.translations(T3ED.approvedWork(P, 'translate') || '')[0]; }
	function lang() { var m = /<spanGrp\b[^>]*xml:lang="([^"]+)"/.exec(blocks().GLOSSES || ''), t = trans(); return m ? m[1] : P.glossLang || P.glossDraft || (t && t.lang) || 'en'; }
	function keep(us) {
		T3ED.setGlosses(P, T3ED.glossesXML(us, lang()));
		var c = lastCycle('annotate');
		if (P.phases.annotate.status !== 'approved' && c) { c.checks = T3ED.freshChecks(P, 'annotate', c); $('#checks').html(checksHTML(c.checks)); }
		return save();
	}
	function reads(u) { return u.words.slice().sort(function(a, b) { return a.place - b.place; }).map(function(w) { return w.gloss; }).filter(Boolean).join(' '); }
	function unitHTML(u, i, dir) {
		return '<div class="il-unit" data-unit="' + i + '"><h3>' + esc(u.n || 'Text') + '</h3><div class="il-words" dir="' + dir + '">' + u.words.map(function(w) {
			var m = w.msd && T3PUB.readMsd(w.msd);
			return '<div class="il-word" data-w="' + esc(w.id) + '"><b>' + esc(w.word) + '</b><span>' + esc(w.lemma || '') + '</span><span class="hint" dir="ltr">' + esc(m ? m.text : w.msd || '') + '</span>'
				+ '<input type="text" class="il-g" dir="auto" value="' + esc(w.gloss) + '" aria-label="' + esc('Gloss for ' + w.word) + '" placeholder="gloss"/>'
				+ '<label class="hint" dir="ltr">Place <input type="number" class="il-p" min="1" max="' + u.words.length + '" value="' + w.place + '" aria-label="' + esc('Place of ' + w.word + ' in the reading order') + '"/></label></div>';
		}).join('') + '</div><p class="il-reads hint">' + (reads(u) ? 'Reads: ' + esc(reads(u)) : '') + '</p></div>';
	}
	return {
		panelHTML: function() {
			if (!blocks().WORK) return '';
			if (forProject !== P.id) { forProject = P.id; page = 0; }
			var us = units(), all = 0, done = 0, pages = Math.ceil(us.length / PER), t = trans();
			if (!us.length) return '';
			page = Math.max(0, Math.min(page, pages - 1));
			us.forEach(function(u) { u.words.forEach(function(w) { all++; if (w.gloss) done++; }); });
			var dir = T3ED.textDir((/xml:lang="([^"]+)"/.exec(blocks().WORK) || [])[1] || (P.item && P.item.language));
			return '<div class="panel" id="interlinear"><h2>Interlinear <span class="sp"></span><span class="hint" id="ilCount">' + done + ' of ' + all + ' words glossed</span></h2>'
				+ '<p class="hint u-mt0">Give each word a short gloss, and change its place where the translation reads the words in another order. Correct lemmas and parsing in the annotated text. Changes are saved as you make them, and show in the published interlinear views and in the TEI.</p>'
				+ '<div class="actions"><label>Gloss language <input type="text" id="ilLang" size="6" value="' + esc(lang()) + '" title="A language code, such as en or fr"/></label>'
				+ (t && /<seg\b[^>]*corresp=/.test(t.xml) ? '<button id="ilFill" title="Fills only empty glosses, and takes the translation’s order in verses whose order you have not changed">Fill empty glosses from the translation</button>' : '')
				+ (pages > 1 ? '<span class="sp"></span><button data-il-page="-1"' + (page ? '' : ' disabled') + '>Earlier</button><span class="hint">' + (page + 1) + ' of ' + pages + '</span><button data-il-page="1"' + (page < pages - 1 ? '' : ' disabled') + '>Later</button>' : '') + '</div>'
				+ us.slice(page * PER, page * PER + PER).map(function(u, i) { return unitHTML(u, page * PER + i, dir); }).join('') + '</div>';
		},
		guideHTML: function() {
			return '<p class="hint"><label class="u-pointer"><input type="checkbox" id="glDraft"' + (P.glossDraft ? ' checked' : '') + '/> Also draft an interlinear: a gloss for each word</label> <label>in <input type="text" id="glLang" size="6" value="' + esc(P.glossDraft || lang()) + '" title="A language code, such as en or fr"/></label></p>';
		},
		draw: function() { $('#interlinear').replaceWith(Interlinear.panelHTML()); },
		turn: function(by) { page += by; Interlinear.draw(); },
		gloss: function(i, id, t) {
			var us = units(); us[i].words.forEach(function(w) { if (w.id === id) w.gloss = t.replace(/\s+/g, ' ').trim(); });
			var n = 0, all = 0; us.forEach(function(u) { u.words.forEach(function(w) { all++; if (w.gloss) n++; }); });
			$('#ilCount').text(n + ' of ' + all + ' words glossed');
			$('.il-unit[data-unit="' + i + '"] .il-reads').text(reads(us[i]) ? 'Reads: ' + reads(us[i]) : '');
			return keep(us);
		},
		move: function(i, id, to) {
			var us = units(); T3ED.moveWord(us[i], id, +to);
			us[i].words.forEach(function(w) { $('.il-unit[data-unit="' + i + '"] .il-word').filter(function() { return $(this).data('w') === w.id; }).find('.il-p').val(w.place); });
			$('.il-unit[data-unit="' + i + '"] .il-reads').text(reads(us[i]) ? 'Reads: ' + reads(us[i]) : '');
			return keep(us);
		},
		fill: function() { var us = units(), n = T3ED.fillGlosses(us, trans().xml); keep(us); Interlinear.draw(); T3.toast(n + ' gloss' + (n === 1 ? '' : 'es') + ' filled from the translation. A phrase stands under its first word.'); },
		setLang: function(l) { P.glossLang = l.trim() || 'en'; if (blocks().GLOSSES) T3ED.setGlosses(P, T3ED.glossesXML(units(), P.glossLang)); return save(); },
		// Translate: a first draft from the glosses, with no model
		draftTranslation: function() {
			var g = T3ED.projectGlosses(P), c = lastCycle('translate');
			if (c && !c.redrafted && !c.response) P.phases.translate.cycles.pop();
			c = T3ED.startCycle(P, 'translate', $('#guidance').val());
			P.phases.translate.draftGuidance = '';
			T3ED.receiveDraft(P, 'translate', c, '=== WORK ===\n' + T3ED.glossTranslation(T3ED.interlinearUnits(T3ED.approvedWork(P, 'annotate'), g.xml), g.lang) + '\n\n=== NOTES ===\nStarted from the interlinear glosses of Annotate, in their reading order.\n\n=== STATUS ===\ndone', { model: '' });
			c.self = true; c.startedFrom = 'the interlinear';
			try { c.by = localStorage.getItem('thread3-collab-by') || 'the editor'; } catch (e) { c.by = 'the editor'; }
			save(); render(); T3.toast('Over to you: turn the glosses into a translation, then approve.');
		}
	};
})();
function ilAt(el) { return [+$(el).closest('.il-unit').data('unit'), $(el).closest('.il-word').data('w')]; }
$(document).on('change', '.il-g', function() { var a = ilAt(this); Interlinear.gloss(a[0], a[1], this.value); });
$(document).on('change', '.il-p', function() { var a = ilAt(this); Interlinear.move(a[0], a[1], this.value); });
$(document).on('change', '#ilLang', function() { Interlinear.setLang(this.value); });
$(document).on('click', '#ilFill', function() { Interlinear.fill(); });
$(document).on('click', '[data-il-page]', function() { Interlinear.turn(+$(this).data('il-page')); });
$(document).on('change', '#glDraft, #glLang', function() { if ($('#glDraft').prop('checked')) P.glossDraft = $('#glLang').val().trim() || 'en'; else delete P.glossDraft; save(); });
$(document).on('click', '#draftGlosses', function() { Interlinear.draftTranslation(); });
