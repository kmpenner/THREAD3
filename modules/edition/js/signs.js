/*
	The sign list in Transcribe and Reread: how this edition writes each letter
	form and abbreviation mark. The editor settles it after the first page or
	two, and every later draft is sent it (js/edition/signs.js).
*/
var Signs = (function() {
	var choices = null, draftText = null, owner = null;   // the proposal on screen, until it is saved
	function work() {
		var c = (view === 'transcribe' || view === 'reread') && lastCycle(view);
		return (c && c.curated && c.curated.WORK) || T3ED.approvedWork(P, 'reread') || T3ED.approvedWork(P, 'transcribe') || '';
	}
	return {
		panelHTML: function(s) {
			if (s !== 'transcribe' && s !== 'reread') return '';
			if (owner !== P.id) { owner = P.id; choices = null; draftText = null; }
			var l = P.signList, has = !!work();
			return '<details class="block" id="signList"' + (draftText != null ? ' open' : '') + '><summary><strong>Sign list</strong> <span class="hint">' + (l ? 'set ' + esc(l.date.slice(0, 10)) + '; sent with every page' : 'not set') + '</span></summary>'
				+ '<p class="hint">Pages are read one at a time, so two pages can write the same sign in two ways. Say here how to write each letter form and abbreviation mark, one to a line. The list goes with every later draft of Transcribe and Reread; it does not change pages already read.</p>'
				+ (choices && choices.length ? '<div id="signChoices"><p class="u-m0"><strong>Written in two ways so far.</strong> Keep one of each pair in the list:</p><ul>' + choices.map(function(c) { return '<li>' + esc(c.text) + '</li>'; }).join('') + '</ul></div>' : '')
				+ '<label for="signText">One sign to a line</label><textarea class="feedback" id="signText" rows="8" placeholder="- a raised 9 at the end of a word (us): write ꝰ, as in corpꝰ.">' + esc(draftText != null ? draftText : l ? l.text : '') + '</textarea>'
				+ '<div class="actions"><button type="button" class="primary" id="signSave">Save the sign list</button>'
				+ (has ? '<button type="button" id="signPropose" title="Lists the signs in the text on this page, with examples. No model is called.">Propose from the pages read so far</button>' : '')
				+ (l ? '<button type="button" id="signDrop">Remove the list</button>' : '') + '</div></details>';
		},
		draw: function(open) {
			var el = $('#signList'); if (!el.length) return;
			el.replaceWith(Signs.panelHTML(view));
			if (open) $('#signList').prop('open', true);
		},
		typed: function(v) { draftText = v; },
		propose: function() {
			var now = $('#signText').val().trim(), r = T3ED.proposeSignList(work());
			if (!r.text) { T3.toast('The text has no special letters or marks.'); return; }
			if (now && now !== r.text && !confirm('Replace the list in the box with a new proposal?')) return;
			draftText = r.text; choices = r.choices; Signs.draw(true);
			T3.toast(r.signs.length + ' signs found. Correct the list, then save it.');
		},
		save: function() {
			T3ED.setSignList(P, $('#signText').val()); draftText = null; choices = null;
			Signs.draw(true); $('#signSave').trigger('focus');
			T3.toast(P.signList ? 'Sign list saved. The next draft follows it.' : 'The list is empty, so none is sent.');
			return save();
		},
		drop: function() {
			if (!confirm('Remove the sign list from this project?')) return;
			T3ED.setSignList(P, ''); draftText = null; choices = null; Signs.draw(true); return save();
		}
	};
})();
$(document).on('input', '#signText', function() { Signs.typed(this.value); });
$(document).on('click', '#signSave', function() { Signs.save(); });
$(document).on('click', '#signPropose', function() { Signs.propose(); });
$(document).on('click', '#signDrop', function() { Signs.drop(); });
$(document).on('change', '#useStrips', function() { if (this.checked) delete P.strips; else P.strips = false; save(); updatePromptPreview(); });
