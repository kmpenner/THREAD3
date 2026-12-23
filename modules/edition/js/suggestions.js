/*
	What readers suggest: the switch that puts "Suggest a correction" on the
	published edition, and the list the editor accepts, changes or declines.
	Suggestions are GitHub issues (T3ED.ghSuggestions); each stays open there
	until the editor closes it, so nothing is posted in the editor's name.
*/
var Suggest = (function() {
	var got = null, busy = false; // got: { id, list, error }
	function at(n) { return got && (got.list || []).filter(function(s) { return s.issue === n; })[0]; }
	function card(s) {
		var stages = s.kind === 'correction' ? T3ED.suggestionStages(P, s) : [], st = stages.indexOf(s.stage) >= 0 ? s.stage : stages[0];
		var next = s.edited == null ? s.proposed : s.edited, ed = st ? T3ED.suggestionEdit(P, s, st, next) : { why: 'no phase holds this text' };
		var h = '<div class="repo-edit" data-sug="' + s.issue + '"><p><b>' + esc(s.place || s.about) + '</b> · ' + esc(s.name) + (s.login && s.login !== s.name ? ' (@' + esc(s.login) + ')' : '') + ' · <a href="' + esc(s.url) + '" target="_blank" rel="noopener">issue ' + s.issue + '</a></p>';
		if (s.kind === 'information') return h + '<p class="hint">' + esc(s.about) + '</p><p class="sug-text">' + esc(s.text) + '</p>' + (s.reason ? '<p class="hint">Source or reason: ' + esc(s.reason) + '</p>' : '')
			+ '<p class="hint">Accepting adds this to the materials, marked as not verified.</p><div class="actions"><button class="primary" data-sug-do="accept">Add to materials</button><button data-sug-do="decline">Decline</button></div></div>';
		h += '<p>Now: <span class="sug-text">' + esc(s.current) + '</span></p><label for="sugNext' + s.issue + '">Proposed (you can change it)</label><textarea id="sugNext' + s.issue + '" class="sug-next" rows="2">' + esc(next) + '</textarea>'
			+ (s.reason ? '<p class="hint">Reason: ' + esc(s.reason) + '</p>' : '');
		if (stages.length) h += '<label for="sugStage' + s.issue + '">Correct it in</label><select id="sugStage' + s.issue + '" class="sug-stage">' + stages.map(function(x) { return '<option value="' + x + '"' + (x === st ? ' selected' : '') + '>' + esc(info(x).label) + '</option>'; }).join('') + '</select>';
		if ((P.team || []).length && st) h += '<p class="hint">Responsible for this phase: ' + (T3ED.assignedTo(P, st).map(function(m) { return esc(m.name); }).join(', ') || 'nobody yet') + '</p>';
		if (ed.why) h += '<p class="backup-warn">THREAD3 cannot make this change itself: ' + esc(ed.why) + '. Reopen the phase, change it by hand, then click <b>I made this change</b> to credit the reader.</p>'
			+ '<div class="actions">' + (st ? '<button data-sug-do="open">Go to ' + esc(info(st).label) + '</button><button data-sug-do="hand">I made this change</button>' : '') + '<button data-sug-do="decline">Decline</button></div>';
		else h += '<p class="hint">Accepting makes the change, credits ' + esc(s.name) + ' and reopens ' + esc(info(st).label) + ' for your approval. Approved phases after it will need another look.' + (ed.words ? ' Check the word’s lemma and parsing as well.' : '') + '</p>'
			+ '<div class="actions"><button class="primary" data-sug-do="accept">Accept</button><button data-sug-do="decline">Decline</button></div>';
		return h + '</div>';
	}
	return {
		panel: function() {
			if (!P) return '';
			var g = Repo.github(), repo = P.suggestTo || (g && g.repo), done = (P.contributions || []).filter(function(c) { return c.status === 'accepted' && !c.proposal; }).length;
			var h = '<details class="u-mt5" id="sugPanel"' + (got && got.id === P.id ? ' open' : '') + '><summary><b>Suggestions from readers</b>' + (done ? ' (' + done + ' accepted)' : '') + '</summary>';
			if (!repo) return h + '<p class="hint">Readers of the published edition can suggest corrections through your GitHub repository. Connect one under <b>Share through GitHub or a folder</b> first.</p></details>';
			// the sample's address is part of the sample
			if (P.sample) h += '<p class="hint">Readers’ suggestions for the sample go to ' + esc(repo) + '. Checking for them changes only your own copy.</p>'
				+ '<div class="actions"><button id="sugCheck"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Checking…' : 'Check for suggestions') + '</button></div><div id="sugList" aria-live="polite">';
			else h += '<label class="u-pointer"><input type="checkbox" id="sugOn"' + (P.suggestTo ? ' checked' : '') + '/> Invite suggestions in the published edition</label>'
				+ '<p class="hint">Adds a button beside each verse or line that opens a filled-in issue on ' + esc(repo) + '. The repository must be public, and readers need a GitHub account. Publish the edition again after changing this.</p>'
				+ '<div class="actions"><button id="sugCheck"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Checking…' : 'Check for suggestions') + '</button></div><div id="sugList" aria-live="polite">';
			if (got && got.id === P.id) {
				var list = (got.list || []).filter(function(s) { return !T3ED.suggestionDone(P, s); });
				h += got.error ? '<p class="backup-warn">' + esc(got.error) + '</p>' : list.length ? '<p class="hint">' + list.length + ' to consider. Close each issue on GitHub when you have dealt with it.</p>' + list.map(card).join('') : '<p class="hint">Nothing waiting.</p>';
			}
			return h + '</div></details>';
		},
		check: function() {
			var p = P, g = Repo.github(), repo = p.suggestTo || (g && g.repo);
			if (busy || !repo) return Promise.resolve();
			busy = true; renderSide();
			return T3ED.ghSuggestions({ repo: repo, token: g && g.repo === repo ? g.token : '' }).then(function(l) { got = { id: p.id, list: l }; }, function(e) { got = { id: p.id, error: e.message }; })
				.then(function() { busy = false; renderSide(); });
		},
		set: function(n, k, v) { var s = at(n); if (s) { s[k] = v; renderSide(); } },
		act: function(n, what) {
			var s = at(n), r;
			if (!s || got.id !== P.id) return;
			var st = s.stage || T3ED.suggestionStages(P, s)[0];
			if (what === 'open') { view = st; render(); return; }
			if (what === 'decline') T3ED.declineSuggestion(P, s);
			else {
				r = T3ED.acceptSuggestion(P, s, { stage: st, proposed: s.edited, byHand: what === 'hand' });
				if (r.why) { T3.toast('Not changed: ' + r.why + '.'); return; }
			}
			save(); if (r && r.stage && what === 'accept') view = r.stage;
			render(); renderSide();
			T3.toast(!r ? 'Declined. You can reply and close the issue on GitHub.' : r.material ? 'Added to the materials as ' + r.material + '.' : what === 'hand' ? s.name + ' is credited.' : info(r.stage).label + ' reopened with the correction, for your approval.');
		}
	};
})();
$(document).on('change', '#sugOn', function() { var g = Repo.github(); if (this.checked && g) P.suggestTo = g.repo; else delete P.suggestTo; save(); renderSide(); $('#sugPanel').prop('open', true); });
$(document).on('click', '#sugCheck', function() { Suggest.check(); });
$(document).on('change', '.sug-next', function() { Suggest.set($(this).closest('[data-sug]').data('sug'), 'edited', this.value); });
$(document).on('change', '.sug-stage', function() { Suggest.set($(this).closest('[data-sug]').data('sug'), 'stage', this.value); });
$(document).on('click', '[data-sug-do]', function() {
	var $c = $(this).closest('[data-sug]'), n = $c.data('sug');
	Suggest.act(n, $(this).data('sug-do'));
});
