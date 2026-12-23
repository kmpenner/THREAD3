/*
	edition/proposals.js - larger contributions from people who may not write to
	the project's repository: through their own fork and a pull request. Part of T3ED.

	gh = { repo, branch, token?, fetch? }   the project's repository, as in github.js
	fork = { repo, token }                  the contributor's own fork, and a token for it alone

	ghProposable(project, gh, seen) -> Promise<[{ stage, paths, approved, machine, behind }]>
		the phases that differ here from the repository. behind: someone has
		changed the phase there since this copy was made (seen, as in ghPublish)
	ghPropose(project, gh, fork, { stages, title, note, author, seen, branch }) -> Promise<{ branch, commit, written, url, pull }>
		One commit on a branch of the fork, holding only the phase files of those
		stages, so that the pull request shows the work and nothing else. url is
		GitHub's page to open the pull request, filled in; pull is the one already
		open for that branch, which the commit has updated. A branch whose pull
		request was closed or merged is not used again.
	ghProposals(gh) -> Promise<[{ number, repo, title, note, login, url, draft, head }]>   open pull requests
	ghProposalReview(project, gh, proposal) -> Promise<{ files, changes, authors, others, partial }>
		changes as from folderChanges, for the phase files the pull request itself
		changes and no others: a proposal begun some time ago does not undo what
		has been done since. others: what else it changes, to be looked at on GitHub.
	creditProposal(project, proposal, stage)   records accepted work in project.contributions

	Nothing is posted in anyone's name: the contributor opens the pull request on
	GitHub, and the curator closes it there.
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var STAGES = E.STAGES, INFO = E.INFO;
	var ghCall = late('ghCall'), ghRemote = late('ghRemote'), ghRead = late('ghRead'), ghBlob = late('ghBlob'), gitSha = late('gitSha'), toFolder = late('toFolder');
	function stageOf(path) { var m = /^phases\/(\w+)\.(xml|md)$/.exec(path); return m && STAGES.indexOf(m[1]) >= 0 ? m[1] : ''; }
	function label(s) { return (INFO[s] && INFO[s].label) || s; }
	function refPath(b) { return String(b).split('/').map(encodeURIComponent).join('/'); }
	function sameRepo(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }
	function otherProject(project, meta) { return meta && meta.projectId && meta.projectId !== project.id; }

	function differing(project, r, seen) {
		var files = toFolder(project), by = {}, out = [];
		if (!r.meta) throw new Error('GitHub: that repository holds no THREAD3 project to propose changes to.');
		if (otherProject(project, r.meta)) throw new Error('GitHub: that repository holds another project, “' + (r.meta.title || r.meta.projectId) + '”.');
		Object.keys(files).forEach(function(k) {
			var s = stageOf(k), mine = s && gitSha(files[k]);
			// the same as there, or as it was when this copy was made: not this person's change
			if (!s || mine === r.tree[k] || (seen && seen[k] === mine)) return;
			var x = by[s] = by[s] || { stage: s, paths: [], behind: false };
			x.paths.push(k);
			if (seen && r.tree[k] !== seen[k]) x.behind = true;
		});
		STAGES.forEach(function(s) {
			if (!by[s]) return;
			var ph = project.phases[s];
			by[s].approved = ph.status === 'approved'; by[s].machine = by[s].approved && ph.approvedBy === 'autopilot';
			out.push(by[s]);
		});
		return { list: out, files: files };
	}
	function ghProposable(project, gh, seen) {
		return ghRemote(ghCall(gh), gh).then(function(r) { return differing(project, r, seen).list; });
	}

	function checkFork(gh, fork) {
		if (sameRepo(gh.repo, fork.repo)) return Promise.reject(new Error('That is the project’s own repository. Give the address of your fork of it.'));
		return ghCall(fork)('GET', '').then(function(j) {
			var from = [j.parent, j.source].map(function(x) { return x && x.full_name; });
			if (!j.fork || !from.some(function(n) { return sameRepo(n, gh.repo); })) throw new Error('GitHub: ' + fork.repo + ' is not a fork of ' + gh.repo + '.');
			return j;
		});
	}
	// GitHub's page for a new pull request. A long note in a non-Latin script grows ninefold in an address, and GitHub refuses very long ones
	function pullURL(gh, fork, branch, title, body) {
		var t = String(title).slice(0, 200), b = String(body), cut = false;
		while (encodeURIComponent(b).length > 5000) { b = Array.from(b).slice(0, -50).join(''); cut = true; }
		return 'https://github.com/' + gh.repo + '/compare/' + refPath(gh.branch || 'main') + '...' + fork.repo.replace('/', ':') + ':' + refPath(branch)
			+ '?quick_pull=1&title=' + encodeURIComponent(t) + '&body=' + encodeURIComponent(b + (cut ? '…' : ''));
	}
	function pullBody(list, note) {
		return (note ? note.trim() + '\n\n' : '') + 'Phases changed:\n' + list.map(function(x) {
			return '- ' + label(x.stage) + (x.machine ? ' (approved by Autopilot, not reviewed by a person)' : x.approved ? ' (approved by the contributor)' : ' (in progress)');
		}).join('\n') + '\n\nMade with THREAD3. To review it there, open the project and choose **Check for proposals** in the Project tab.';
	}

	function ghPropose(project, gh, fork, opts) {
		opts = opts || {};
		var up = ghCall(gh), own = ghCall(fork), stages = opts.stages || [], owner = fork.repo.split('/')[0], title, list, files;
		function pullOf(branch) {
			return up('GET', '/pulls?state=all&per_page=20&head=' + encodeURIComponent(owner + ':' + branch)).then(function(l) {
				l = (Array.isArray(l) ? l : []).filter(function(p) { return p.head && p.head.ref === branch; });
				return { any: l.length > 0, open: l.filter(function(p) { return p.state === 'open'; })[0] || null };
			});
		}
		return checkFork(gh, fork).then(function() { return ghRemote(up, gh); }).then(function(r) {
			var d = differing(project, r, opts.seen);
			files = d.files;
			list = d.list.filter(function(x) { return stages.indexOf(x.stage) >= 0; });
			if (!list.length) throw new Error('Choose at least one changed phase to propose.');
			var stale = list.filter(function(x) { return x.behind; });
			if (stale.length) throw new Error(stale.map(function(x) { return label(x.stage); }).join(', ') + ' changed on GitHub since your copy was made. Check GitHub for changes first.');
			title = String(opts.title || '').trim() || 'Propose ' + list.map(function(x) { return label(x.stage); }).join(', ');
			if (!opts.branch) return { from: r, pull: null };
			return pullOf(opts.branch).then(function(p) {
				if (p.any && !p.open) return { from: r, pull: null };
				return ghRemote(own, { repo: fork.repo, branch: opts.branch, token: fork.token, fetch: fork.fetch }).then(function(mine) { return { from: mine, branch: opts.branch, pull: p.open }; }, function(e) { if (e.status === 404) return { from: r, pull: null }; throw e; });
			});
		}).then(function(to) {
			var branch = to.branch || 'thread3-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14);
			var send = [].concat.apply([], list.map(function(x) { return x.paths; })).filter(function(k) { return gitSha(files[k]) !== to.from.tree[k]; });
			var done = { branch: branch, commit: to.from.head, written: send, pull: to.pull ? { number: to.pull.number, url: 'https://github.com/' + gh.repo + '/pull/' + Number(to.pull.number) } : null, url: pullURL(gh, fork, branch, title, pullBody(list, opts.note || '')) };
			if (!send.length) return done;
			function commit() {
				return Promise.all(send.map(function(k) { return ghBlob(own, files[k]).then(function(sha) { return { path: k, mode: '100644', type: 'blob', sha: sha }; }); })).then(function(tree) {
					return own('POST', '/git/trees', { base_tree: to.from.treeSha, tree: tree });
				}).then(function(t) {
					var c = { message: title + ' · THREAD3', tree: t.sha, parents: [to.from.head] };
					if (opts.author && opts.author.name) c.author = { name: opts.author.name, email: opts.author.email || 'thread3@users.noreply.github.com', date: new Date().toISOString() };
					return own('POST', '/git/commits', c);
				}).then(function(c) {
					done.commit = c.sha;
					return to.branch ? own('PATCH', '/git/refs/heads/' + refPath(branch), { sha: c.sha }) : own('POST', '/git/refs', { ref: 'refs/heads/' + branch, sha: c.sha });
				});
			}
			return commit().catch(function(e) {
				if (to.branch || (e.status !== 404 && e.status !== 422 && e.status !== 409)) throw e;
				// an old fork may not hold the project's latest commit yet: bring it up to date once, as GitHub's Sync fork does
				return own('POST', '/merge-upstream', { branch: gh.branch || 'main' }).then(commit).catch(function() {
					throw new Error('GitHub: the fork could not take the proposal (' + e.message.replace(/^GitHub: /, '') + '). Open ' + fork.repo + ' on GitHub, choose Sync fork, and try again.');
				});
			}).then(function() { return done; });
		});
	}

	/* ---- the curator's side ---------------------------------------------- */

	// a token made for publishing may not cover pull requests; a public repository's can be read without one
	function reading(gh, fn) {
		return fn(gh).catch(function(e) {
			if (!gh.token || (e.status !== 403 && e.status !== 404)) throw e;
			return fn(Object.assign({}, gh, { token: '' })).catch(function(e2) {
				throw e2.status === 404 ? new Error('GitHub: the token cannot read this private repository’s pull requests. Give it Pull requests: read.') : e2;
			});
		});
	}
	function ghProposals(gh) {
		return reading(gh, function(g) { return ghCall(g)('GET', '/pulls?state=open&per_page=100&base=' + encodeURIComponent(g.branch || 'main')); }).then(function(l) {
			return (Array.isArray(l) ? l : []).filter(function(p) { return p && Number.isInteger(p.number) && p.head && /^[0-9a-f]{40}$/.test(p.head.sha || ''); }).map(function(p) {
				return { number: p.number, repo: gh.repo, title: String(p.title || '').slice(0, 300), note: String(p.body || '').slice(0, 3000), login: E.githubName((p.user || {}).login), url: 'https://github.com/' + gh.repo + '/pull/' + p.number, draft: !!p.draft, head: p.head.sha };
			});
		});
	}
	function ghProposalReview(project, gh, pr) {
		return reading(gh, function(g) {
			var call = ghCall(g);
			return call('GET', '/compare/' + refPath(g.branch || 'main') + '...' + pr.head).then(function(cmp) {
				var touched = (cmp.files || []).filter(function(f) { return stageOf(f.filename) && f.status !== 'removed'; }).map(function(f) { return f.filename; });
				var others = (cmp.files || []).filter(function(f) { return touched.indexOf(f.filename) < 0; }).map(function(f) { return String(f.filename); });
				return Promise.all([ghRemote(call, Object.assign({}, g, { sha: pr.head })), ghRemote(call, Object.assign({}, g, { sha: cmp.merge_base_commit.sha }))]).then(function(two) {
					var head = two[0], base = two[1];
					if (!base.meta) throw new Error('GitHub: ' + gh.repo + ' holds no THREAD3 project.');
					if (otherProject(project, base.meta) || otherProject(project, head.meta)) throw new Error('That proposal is for another project.');
					var mine = toFolder(project), files = Object.assign({}, mine);
					return Promise.all(touched.map(function(k) {
						return head.tree[k] === base.tree[k] || !head.tree[k] ? null : ghRead(call, g, pr.head, k, head.tree[k]).then(function(b) { files[k] = new TextDecoder().decode(b); });
					})).then(function() {
						var c = E.folderChanges(project, files), last = (cmp.commits || [])[(cmp.commits || []).length - 1];
						c.edits.forEach(function(ed) { ed.conflict = ed.paths.some(function(k) { return (mine[k] == null ? undefined : gitSha(mine[k])) !== base.tree[k]; }); });
						c.conflicts = c.edits.filter(function(ed) { return ed.conflict; }).map(function(ed) { return ed.stage; });
						var name = String((((last || {}).commit || {}).author || {}).name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
						pr.name = name || pr.login || 'a contributor';
						var by = {}, who = { sha: pr.head, author: pr.name + (pr.login && pr.login !== pr.name ? ' (@' + pr.login + ')' : ''), message: pr.title };
						touched.forEach(function(k) { by[k] = [who]; });
						return { files: files, changes: c, authors: by, others: others, partial: (cmp.files || []).length >= 300 };
					});
				});
			});
		});
	}
	function creditProposal(project, pr, stage) {
		var l = project.contributions = project.contributions || [], c = l.filter(function(x) { return x.issue === pr.number && x.repo === pr.repo; })[0];
		if (!c) l.push(c = { issue: pr.number, repo: pr.repo, proposal: true, login: pr.login, name: pr.name || pr.login || 'a contributor', place: '', status: 'accepted', stages: [] });
		if (c.stages.indexOf(stage) < 0) c.stages.push(stage);
		c.place = STAGES.filter(function(s) { return c.stages.indexOf(s) >= 0; }).map(label).join(', ');
		c.when = new Date().toISOString();
	}

	E.ghProposable = ghProposable; E.ghPropose = ghPropose; E.ghProposals = ghProposals; E.ghProposalReview = ghProposalReview; E.creditProposal = creditProposal;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
