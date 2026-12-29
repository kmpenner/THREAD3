/*
	The sign list in Transcribe and Reread: how this edition writes each letter
	form and abbreviation mark. The editor settles it after the first page or
	two, and every later draft is sent it (js/edition/signs.js).
*/
var Signs = (function() {
	var choices = null, draftText = null, owner = null;   // the proposal on screen, until it is saved
	var glyphs = null;   // the glyph rows on screen, until they are saved
	function glyphRow(g, i) {
		function f(k, label, hint) { return '<td><input type="text" data-k="' + k + '" aria-label="' + label + ', sign ' + (i + 1) + '" value="' + esc(k === 'char' && /^\p{M}/u.test(g.char) ? '\u25cc' + g.char : g[k]) + '" placeholder="' + hint + '"></td>'; }
		return '<tr>' + f('char', 'Character', 'ᵃ') + f('name', 'Name', 'two-peaks') + f('desc', 'Description', 'two peaks above the letter; ra, a, er or re') + '<td><button type="button" class="glyphDel" aria-label="Remove sign ' + (i + 1) + '">✕</button></td></tr>';
	}
	function glyphHTML() {
		var l = glyphs || (P.glyphs && P.glyphs.list) || [], out = T3ED.glyphsLacking(P);
		return '<div id="glyphs"><p><strong>Signs described in the TEI</strong> <span class="hint">' + (P.glyphs ? P.glyphs.list.length + ' saved ' + esc(P.glyphs.date.slice(0, 10)) : 'none yet') + '</span></p>'
			+ '<p class="hint">The text keeps one plain character for each sign. In the TEI you download or publish, each sign listed here is marked with <code>&lt;g&gt;</code> wherever it stands in an abbreviation, and described once in the header. You can change a name or description at any time without touching the text. To change a character, change it in the text too.</p>'
			+ (out.length ? '<p class="warn">Your approved Schema leaves out ' + esc(out.map(function(n) { return '<' + n + '>'; }).join(', ')) + ', so the TEI will not have these. Allow the gaiji module in Schema first.</p>' : '')
			+ '<div class="tablewrap"><table id="glyphTable"><thead><tr><th scope="col">Character</th><th scope="col">Name</th><th scope="col">Description</th><td></td></tr></thead><tbody>' + l.map(glyphRow).join('') + '</tbody></table></div>'
			+ '<div class="actions"><button type="button" id="glyphSave">Save the signs</button><button type="button" id="glyphAdd">Add a sign</button><button type="button" id="glyphFill" title="Adds a row for each sign in the list above that the table lacks">Fill from the list above</button></div></div>';
	}
	function readGlyphRows() {
		return $('#glyphTable tbody tr').map(function() { var r = {}; $(this).find('input').each(function() { r[this.dataset.k] = this.value; }); return r; }).get();
	}
	function work() {
		var c = (view === 'transcribe' || view === 'reread') && lastCycle(view);
		return (c && c.curated && c.curated.WORK) || T3ED.approvedWork(P, 'reread') || T3ED.approvedWork(P, 'transcribe') || '';
	}
	return {
		panelHTML: function(s) {
			if (s !== 'transcribe' && s !== 'reread') return '';
			if (owner !== P.id) { owner = P.id; choices = null; draftText = null; glyphs = null; }
			var l = P.signList, has = !!work();
			return '<details class="block" id="signList"' + (draftText != null || glyphs ? ' open' : '') + '><summary><strong>Sign list</strong> <span class="hint">' + (l ? 'set ' + esc(l.date.slice(0, 10)) + '; sent with every page' : 'not set') + '</span></summary>'
				+ '<p class="hint">Pages are read one at a time, so two pages can write the same sign in two ways. Say here how to write each letter form and abbreviation mark, one to a line. The list goes with every later draft of Transcribe and Reread; it does not change pages already read.</p>'
				+ (choices && choices.length ? '<div id="signChoices"><p class="u-m0"><strong>Written in two ways so far.</strong> Keep one of each pair in the list:</p><ul>' + choices.map(function(c) { return '<li>' + esc(c.text) + '</li>'; }).join('') + '</ul></div>' : '')
				+ '<label for="signText">One sign to a line</label><textarea class="feedback" id="signText" rows="8" placeholder="- a raised 9 at the end of a word (us): write ꝰ, as in corpꝰ.">' + esc(draftText != null ? draftText : l ? l.text : '') + '</textarea>'
				+ '<div class="actions"><button type="button" class="primary" id="signSave">Save the sign list</button>'
				+ (has ? '<button type="button" id="signPropose" title="Lists the signs in the text on this page, with examples. No model is called.">Propose from the pages read so far</button>' : '')
				+ (l ? '<button type="button" id="signDrop">Remove the list</button>' : '') + '</div>' + glyphHTML() + '</details>';
		},
		draw: function(open) {
			var el = $('#signList'); if (!el.length) return;
			el.replaceWith(Signs.panelHTML(view));
			if (open) $('#signList').prop('open', true);
		},
		typed: function(v) { draftText = v; },
		glyphTyped: function() { glyphs = readGlyphRows(); },
		glyphAdd: function() { glyphs = readGlyphRows().concat({ char: '', name: '', desc: '' }); Signs.draw(true); $('#glyphTable tbody tr:last input:first').trigger('focus'); },
		glyphDel: function(i) { glyphs = readGlyphRows(); glyphs.splice(i, 1); Signs.draw(true); $('#glyphAdd').trigger('focus'); },
		glyphFill: function() {
			var now = readGlyphRows(), have = now.map(function(g) { return g.char.replace('\u25cc', '').trim().normalize('NFD'); });
			var more = T3ED.glyphsFromSigns($('#signText').val()).filter(function(g) { return have.indexOf(g.char) < 0; });
			if (!more.length) { T3.toast('The list above has no sign that the table lacks.'); return; }
			glyphs = now.concat(more); Signs.draw(true); $('#glyphFill').trigger('focus');
			T3.toast(more.length + ' sign(s) added. Check the names and descriptions, then save.');
		},
		glyphSave: function() {
			try { T3ED.setGlyphs(P, readGlyphRows()); } catch (e) { T3.toast(e.message); return; }
			glyphs = null; Signs.draw(true); $('#glyphSave').trigger('focus');
			T3.toast(P.glyphs ? 'Signs saved. The TEI now describes them.' : 'The table is empty, so the TEI describes no signs.');
			return save();
		},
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
$(document).on('input', '#glyphTable input', function() { Signs.glyphTyped(); });
$(document).on('click', '#glyphAdd', function() { Signs.glyphAdd(); });
$(document).on('click', '#glyphFill', function() { Signs.glyphFill(); });
$(document).on('click', '#glyphSave', function() { Signs.glyphSave(); });
$(document).on('click', '.glyphDel', function() { Signs.glyphDel($(this).closest('tr').index()); });
$(document).on('click', '#signDrop', function() { Signs.drop(); });
$(document).on('change', '#useStrips', function() { if (this.checked) delete P.strips; else P.strips = false; save(); updatePromptPreview(); });
