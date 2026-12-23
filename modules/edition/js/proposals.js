/*
	Fork and pull request, from both sides: a contributor sends phases to their
	own fork and opens the pull request on GitHub; a curator lists the open ones
	and reviews each like any change made on GitHub (repo.js). T3ED's
	proposals.js does the work.
*/
var Proposals = (function() {
	var mine = null, theirs = null, busy = ''; // mine: { id, list, sent, error }; theirs: { id, list, error }
	function by() { try { return localStorage.getItem('thread3-collab-by') || ''; } catch (e) { return ''; } }
	function here(x) { return x && P && x.id === P.id ? x : null; }
	function run(what, fn) {
		if (busy) return Promise.resolve();
		busy = what; renderSide();
		return fn().then(function() { busy = ''; renderSide(); });
	}
	function form(m) {
		if (m.error) return '<p class="backup-warn">' + esc(m.error) + '</p>';
		if (m.sent) return '<p>' + (m.sent.written.length ? 'Sent to your fork, branch ' + esc(m.sent.branch) + '.' : 'Your fork already has this version.') + '</p>'
			+ (m.sent.pull ? '<p><a href="' + esc(m.sent.pull.url) + '" target="_blank" rel="noopener">Pull request ' + m.sent.pull.number + '</a> now includes it.</p>'
				: '<p><a id="propOpen" href="' + esc(m.sent.url) + '" target="_blank" rel="noopener"><b>Open the pull request on GitHub</b></a></p><p class="hint">GitHub shows it filled in. Check it there and click <b>Create pull request</b>: until then the editors see nothing.</p>');
		if (!m.list) return '';
		if (!m.list.length) return '<p class="hint">No phase here differs from the project on GitHub.</p>';
		return '<fieldset class="prop-list"><legend>Phases you changed</legend>' + m.list.map(function(x) {
			return '<label class="u-pointer"><input type="checkbox" class="prop-stage" value="' + x.stage + '"' + (x.behind ? ' disabled' : x.approved ? ' checked' : '') + '/> ' + esc(info(x.stage).label)
				+ ' <span class="hint">' + (x.behind ? 'changed on GitHub since your copy: check GitHub for changes first' : x.machine ? 'approved by Autopilot, not reviewed' : x.approved ? 'approved by you' : 'in progress') + '</span></label>';
		}).join('') + '</fieldset><label for="propTitle">Title</label><input id="propTitle" maxlength="200" placeholder="Transcription of fol. 12r"/>'
			+ '<label for="propNote">What you did, and from which images or sources</label><textarea id="propNote" rows="3"></textarea>'
			+ '<p class="hint">Only the work in these phases is sent, not materials or images you added. It will be public.</p>'
			+ '<div class="actions"><button id="propSend" class="primary"' + (busy ? ' disabled' : '') + '>' + (busy === 'send' ? 'Sending…' : 'Send to my fork') + '</button></div>';
	}
	return {
		contributeHTML: function(g) {
			var f = g.fork, m = here(mine), h = '<details class="u-mt5" id="propPanel"' + (!g.token || m ? ' open' : '') + '><summary>Propose changes without write access</summary>';
			if (!f) h += '<ol class="hint"><li><a href="https://github.com/' + esc(g.repo) + '/fork" target="_blank" rel="noopener">Fork ' + esc(g.repo) + '</a> on GitHub, to get your own copy of the repository.</li>'
				+ '<li>Make a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a> for <b>your fork only</b>, with <i>Contents: read and write</i>.</li><li>Enter both here. The token stays in this browser.</li></ol>'
				+ '<div class="gh-form"><input id="forkRepo" placeholder="you/' + esc(g.repo.split('/')[1]) + '" aria-label="Your fork (owner/name)"/><input id="forkToken" type="password" autocomplete="off" placeholder="token for your fork" aria-label="Token for your fork"/></div><div class="actions"><button id="forkSave">Use this fork</button></div>';
			else h += '<p class="hint">Your fork: ' + esc(f.repo) + '</p><div class="actions"><button id="propFind"' + (busy ? ' disabled' : '') + '>' + (busy === 'find' ? 'Comparing…' : 'Propose these changes…') + '</button><button id="forkForget" title="Removes the fork and its token from this browser; nothing on GitHub changes">Forget fork</button></div><div aria-live="polite">' + (m ? form(m) : '') + '</div>';
			return h + '</details>';
		},
		curateHTML: function() {
			var t = here(theirs);
			return '<div class="actions"><button id="propCheck" title="Pull requests from people without write access"' + (busy ? ' disabled' : '') + '>' + (busy === 'check' ? 'Checking…' : 'Check for proposals') + '</button></div><div id="propList" aria-live="polite">'
				+ (!t ? '' : t.error ? '<p class="backup-warn">' + esc(t.error) + '</p>' : !t.list.length ? '<p class="hint">No open proposals.</p>' : t.list.map(function(p) {
					var c = (P.contributions || []).filter(function(x) { return x.proposal && x.issue === p.number && x.repo === p.repo; })[0];
					return '<div class="repo-edit" data-prop="' + p.number + '"><p><b>' + esc(p.title) + '</b> · ' + esc(p.login) + ' · <a href="' + esc(p.url) + '" target="_blank" rel="noopener">pull request ' + p.number + '</a>' + (p.draft ? ' (draft)' : '') + '</p>'
						+ (p.note ? '<p class="hint sug-text">' + esc(p.note.slice(0, 600)) + (p.note.length > 600 ? '…' : '') + '</p>' : '') + (c ? '<p class="hint">You accepted ' + esc(c.place) + '. Once you have approved and published it, close the pull request on GitHub.</p>' : '')
						+ '<div class="actions"><button data-prop-review="' + p.number + '"' + (busy ? ' disabled' : '') + '>' + (busy === 'pr' + p.number ? 'Reading…' : 'Review') + '</button></div></div>';
				}).join('')) + '</div>';
		},
		saveFork: function(repo, token) {
			var a = T3ED.ghAddress(repo);
			if (!a) return T3.toast('Give your fork as owner/name, or its address.');
			if (!String(token || '').trim()) return T3.toast('Paste a token for your fork.');
			if (a.repo.toLowerCase() === Repo.github().repo.toLowerCase()) return T3.toast('That is the project’s own repository. Give the address of your fork.');
			return Repo.ghFork({ repo: a.repo, token: token.trim() });
		},
		forget: function() { mine = null; return Repo.ghFork(null); },
		find: function() {
			var p = P, g = Repo.github();
			return run('find', function() { return T3ED.ghProposable(p, { repo: g.repo, branch: g.branch, token: g.fork.token }, g.seen).then(function(l) { mine = { id: p.id, list: l }; }, function(e) { mine = { id: p.id, error: e.message }; }); });
		},
		send: function() {
			var p = P, g = Repo.github(), f = g.fork, stages = $('.prop-stage:checked').map(function() { return this.value; }).get(), title = $('#propTitle').val(), note = $('#propNote').val();
			if (!stages.length) { T3.toast('Tick at least one phase.'); return Promise.resolve(); }
			return run('send', function() {
				return T3ED.ghPropose(p, { repo: g.repo, branch: g.branch, token: f.token }, f, { stages: stages, title: title, note: note, seen: g.seen, branch: f.branch, author: by() ? { name: by() } : null }).then(function(r) {
					mine = { id: p.id, sent: r }; f.branch = r.branch;
					return Repo.ghFork(f, p);
				}).catch(function(e) { T3.toast(e.message, 8000); });
			}).then(function() { if (P === p && !here(mine).sent) { $('.prop-stage').each(function() { this.checked = stages.indexOf(this.value) >= 0; }); $('#propTitle').val(title); $('#propNote').val(note); } });
		},
		check: function() {
			var p = P, g = Repo.github();
			return run('check', function() { return T3ED.ghProposals(g).then(function(l) { theirs = { id: p.id, list: l }; }, function(e) { theirs = { id: p.id, error: e.message }; }); });
		},
		review: function(n) {
			var p = P, g = Repo.github(), pr = here(theirs) && theirs.list.filter(function(x) { return x.number === n; })[0], got;
			if (!pr) return Promise.resolve();
			return run('pr' + n, function() { return T3ED.ghProposalReview(p, g, pr).then(function(r) { got = r; }, function(e) { T3.toast(e.message, 8000); }); })
				.then(function() { if (got && P === p) Repo.reviewProposal(pr, got); });
		}
	};
})();
$(document).on('click', '#forkSave', function() { Proposals.saveFork($('#forkRepo').val(), $('#forkToken').val()); });
$(document).on('click', '#forkForget', function() { Proposals.forget(); });
$(document).on('click', '#propFind', function() { Proposals.find(); });
$(document).on('click', '#propSend', function() { Proposals.send(); });
$(document).on('click', '#propCheck', function() { Proposals.check(); });
$(document).on('click', '[data-prop-review]', function() { Proposals.review($(this).data('prop-review')); });
