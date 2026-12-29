/*
	Unknown words in Transcribe and Reread: the words that are in no text of the
	word list the editor supplied, for the editor to compare with the image.
	Nothing here is sent to a model (js/edition/unknown-words.js).
*/
var UnknownWords = (function() {
	function cyc() { return (view === 'transcribe' || view === 'reread') ? lastCycle(view) : null; }
	function work() { var c = cyc(); return (c && c.curated && c.curated.WORK) || ''; }
	function recheck() { var c = cyc(); if (c && c.curated) { c.checks = T3ED.freshChecks(P, view, c); $('#checks').html(checksHTML(c.checks)); } return save(); }
	function place(w) { return (w.page ? 'p. ' + w.page + ', ' : '') + 'l. ' + (w.line || '?'); }
	function rowHTML(w) {
		return '<li class="uw-word" data-uw="' + esc(w.key) + '">' + '<button type="button" class="wordchip" data-uw-find title="Find it in the draft"><bdi lang="syr">' + esc(w.raw) + '</bdi> <span class="hint">' + esc(place(w)) + '</span></button> '
			+ (w.similar.length ? '<span>Similar and known: ' + w.similar.map(function(s) { return '<bdi lang="syr">' + esc(s.word) + '</bdi> <span class="hint">(' + s.count + ' times)</span>'; }).join(', ') + '</span> ' : '')
			+ '<label class="u-nowrap"><input type="checkbox" data-uw-ok' + (w.checked ? ' checked' : '') + '/> Checked against the image</label></li>';
	}
	function listHTML() {
		var l = P.wordList;
		return '<details id="uwList"><summary>' + (l ? 'The word list: ' + esc(l.name || 'unnamed') + ', ' + l.words.toLocaleString('en') + ' forms' : 'Add a word list') + '</summary><div class="form">'
			+ (l ? '<p class="hint">' + esc([l.source, l.licence, l.date].filter(Boolean).join(' · ') || 'No source or licence is recorded for this list.') + '</p>'
				+ '<label for="uwPairs">Letters this hand makes alike, in pairs</label><input type="text" id="uwPairs" dir="rtl" lang="syr" value="' + esc(l.pairs) + '"/>'
				+ '<p class="hint">Used only to offer similar words. Change them to suit the scribe.</p>' : '')
			+ '<p class="hint">A plain text file with one Syriac word to a line, and its count after a tab. Lines such as <b># name: …</b>, <b># source: …</b> and <b># licence: …</b> at the top describe it. The list is saved in the project, so anyone you share the project file with gets it.</p></div>'
			+ '<div class="actions"><label for="uwFile">' + (l ? 'Replace it with' : 'Open') + ' a file</label> <input type="file" id="uwFile" accept=".tsv,.txt,.csv"/>' + (l ? '<button type="button" id="uwDrop">Remove the list</button>' : '') + '</div></details>';
	}
	return {
		panelHTML: function(s, c) {
			if ((s !== 'transcribe' && s !== 'reread') || !c || !c.curated) return '';
			var xml = c.curated.WORK || '', r = P.wordList ? T3ED.unknownWords(P, xml) : null;
			if (!P.wordList && !/[\u0710-\u072f]/.test(xml)) return '';
			var open = r ? r.unknown.filter(function(w) { return !w.checked; }) : [], done = r ? r.unknown.filter(function(w) { return w.checked; }) : [];
			return '<div class="block" id="unknownWords"><div class="block-head"><h3>Unknown words' + (r ? ' <span class="hint">(' + r.unknown.length + ' of ' + r.total + ')</span>' : '') + '</h3></div>'
				+ '<p class="u-m0 hint">' + (r ? 'These words are in no text of the list. Compare each with the image: it may be a misreading, a name or a rare form. A misreading that makes another real word is not found, so an empty list does not mean there are no errors.'
					+ (r.marked ? ' ' + r.marked + ' word' + (r.marked === 1 ? '' : 's') + ' already marked as doubtful, supplied or abbreviated ' + (r.marked === 1 ? 'is' : 'are') + ' left out.' : '') + ' The model is not told about any of this.'
					: P.wordList ? 'The word list could not be read. Add it again.' : 'With a list of known Syriac words, THREAD3 can point out the words that no known text has.') + '</p>'
				+ (open.length ? '<ul class="uw-list">' + open.map(rowHTML).join('') + '</ul>' : r ? '<p class="u-m0">' + (done.length ? 'All of them are checked.' : 'Every word it looked at is in the list.') + '</p>' : '')
				+ (done.length ? '<details id="uwDone"><summary class="hint">Checked (' + done.length + ')</summary><ul class="uw-list">' + done.map(rowHTML).join('') + '</ul></details>' : '')
				+ listHTML() + '</div>';
		},
		draw: function() {
			var el = $('#unknownWords'), c = cyc(); if (!el.length || !c) return;
			var was = ['uwList', 'uwDone'].filter(function(i) { var d = document.getElementById(i); return d && d.open; });
			el.replaceWith(UnknownWords.panelHTML(view, c));
			was.forEach(function(i) { var d = document.getElementById(i); if (d) d.open = true; });
		},
		load: function(text, file) {
			var r = T3ED.setWordList(P, text, /^#\s*name\s*:/im.test(text) ? null : { name: file });
			if (r.words) { recheck(); UnknownWords.draw(); }
			T3.toast((r.words ? r.words.toLocaleString('en') + ' forms loaded. ' : '') + r.problems.join(' '));
		},
		pairs: function(v) { if (!P.wordList) return; P.wordList.pairs = T3ED.wordPairs(v).join(' '); recheck(); UnknownWords.draw(); },
		drop: function() { if (!confirm('Remove the word list from this project?')) return; delete P.wordList; recheck(); UnknownWords.draw(); },
		// select the word in the source; its place is worked out afresh, since the text may have been edited
		find: function(key) {
			var w = (T3ED.unknownWords(P, work()) || { unknown: [] }).unknown.filter(function(x) { return x.key === key; })[0];
			if (!w) { T3.toast('That word is no longer in the text.'); return; }
			if (blockMode.WORK !== 'edit') { blockMode.WORK = 'edit'; renderMain(); }
			var ta = $('.block[data-block="WORK"] textarea.code')[0];
			if (!ta) { T3.toast('No source to search.'); return; }
			$(ta).closest('details').prop('open', true);
			ta.focus(); ta.setSelectionRange(w.start, w.end);
			var lineH = parseFloat(getComputedStyle(ta).lineHeight) || 18;
			ta.scrollTop = Math.max(0, ta.value.slice(0, w.start).split('\n').length * lineH - ta.clientHeight / 2);
			ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
		},
		check: function(key, on) {
			P.wordChecks = P.wordChecks || {};
			if (on) P.wordChecks[key] = 1; else delete P.wordChecks[key];
			save(); UnknownWords.draw();
			var next = document.querySelector('#unknownWords [data-uw-ok]:not(:checked)') || document.querySelector('#uwDone summary');
			if (next) next.focus();
		}
	};
})();
$(document).on('change', '#uwFile', function() { var f = this.files[0]; if (f) f.text().then(function(t) { UnknownWords.load(t, f.name.replace(/\.\w+$/, '')); }); });
$(document).on('change', '#uwPairs', function() { UnknownWords.pairs(this.value); });
$(document).on('click', '#uwDrop', function() { UnknownWords.drop(); });
$(document).on('click', '[data-uw-find]', function() { UnknownWords.find($(this).closest('[data-uw]').attr('data-uw')); });
$(document).on('change', '[data-uw-ok]', function() { UnknownWords.check($(this).closest('[data-uw]').attr('data-uw'), this.checked); });
