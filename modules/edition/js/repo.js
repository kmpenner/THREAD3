/*
	Project folder (readable). The editor links this project to a folder —
	typically a clone of a GitHub repo — and THREAD3 writes the project there
	as readable files (T3ED.toFolder) whenever it is saved, writing only files
	whose content changed. Edits a person makes to phases/ in that folder are
	never overwritten: "Check folder for changes" reads the folder back and
	shows each edit as a diff, to accept (a new cycle by its author, which
	reopens the phase) or reject (remembered until the file changes again).
	Needs the File System Access API (Chrome, Edge).

	Or straight to GitHub (T3ED.ghPublish / ghFiles): the repo, branch and a
	fine-grained token for that repo alone are kept in this browser's settings
	(IndexedDB), never in the project or its exports. Publishing makes one
	commit; checking reads what others committed since, with who and why.
*/
var Repo = (function() {
	var dirs = {}, states = {}, timers = {}, review = null, rejected = {}, gh = {}, busy = false;
	var TEXT = /\.(xml|md|json|txt|csv)$/i;
	function kv(mode, fn) {
		return new Promise(function(res, rej) {
			var r = indexedDB.open('thread3-settings', 1);
			r.onupgradeneeded = function() { r.result.createObjectStore('kv'); };
			r.onerror = function() { rej(r.error); };
			r.onsuccess = function() {
				var t, q;
				try { t = r.result.transaction('kv', mode); q = fn(t.objectStore('kv')); } catch (e) { rej(e); return; }
				t.oncomplete = function() { res(q && q.result); }; t.onerror = function() { rej(t.error); };
			};
		});
	}
	function by() { try { return localStorage.getItem('thread3-collab-by') || ''; } catch (e) { return ''; } }
	function sha(x) { return T3ED.sha256(x); }

	// a directory handle and a slash path → the file handle, making folders on the way
	function fileAt(root, path, create) {
		var parts = path.split('/'), name = parts.pop();
		return parts.reduce(function(pr, d) {
			return pr.then(function(h) { return h.getDirectoryHandle(d, { create: !!create }); });
		}, Promise.resolve(root)).then(function(h) { return h.getFileHandle(name, { create: !!create }); });
	}
	function readFile(root, path) {
		return fileAt(root, path, false).then(function(h) { return h.getFile(); })
			.then(function(f) { return TEXT.test(path) ? f.text() : f.arrayBuffer().then(function(b) { return new Uint8Array(b); }); })
			.catch(function() { return null; });
	}
	function writeFile(root, path, data) {
		return fileAt(root, path, true).then(function(h) { return h.createWritable(); })
			.then(function(w) { return w.write(data).then(function() { return w.close(); }); });
	}
	// every file under the folder, as {path: text | bytes}; .git and dotfolders other than .thumbs skipped
	function readAll(root) {
		var out = {};
		function walk(h, pre) {
			var kids = [];
			var it = h.values();
			function next() {
				return it.next().then(function(r) {
					if (r.done) return Promise.all(kids);
					var e = r.value, p = pre + e.name;
					if (e.kind === 'directory') { if (e.name[0] !== '.' || e.name === '.thumbs') kids.push(walk(e, p + '/')); }
					else if (e.name[0] !== '.') kids.push(e.getFile().then(function(f) {
						return TEXT.test(e.name) ? f.text() : f.arrayBuffer().then(function(b) { return new Uint8Array(b); });
					}).then(function(d) { out[p] = d; }));
					return next();
				});
			}
			return next();
		}
		return walk(root, '').then(function() { return out; });
	}

	/*
		Writes the project. A file the folder holds that differs both from what
		THREAD3 last wrote (the manifest in thread3.json) and from what it would
		write now is a person's edit: it is left alone, and the folder is flagged
		as having edits to review.
	*/
	function write(p) {
		var root = dirs[p.id];
		if (!root || states[p.id] !== 'granted') return Promise.resolve();
		var files = T3ED.toFolder(p), held = [];
		return readFile(root, 'thread3.json').then(function(old) {
			var man = {};
			try { man = (JSON.parse(old || '{}').files) || {}; } catch (e) {}
			var paths = Object.keys(files).filter(function(k) { return k !== 'thread3.json'; });
			return Promise.all(paths.map(function(k) {
				var want = sha(files[k]);
				if (man[k] && man[k].sha256 === want) return null; // unchanged since last write
				return readFile(root, k).then(function(cur) {
					if (cur != null) {
						var h = sha(cur);
						if (h === want) return null;
						if (/^(phases\/|team\.json$)/.test(k) && man[k] && h !== man[k].sha256 && h !== states[p.id + ':team']) { held.push(k); return null; }
					}
					return writeFile(root, k, files[k]).then(function() { return k; });
				});
			}));
		}).then(function(done) {
			done = done.filter(Boolean);
			if (held.length) {
				// keep the old manifest entries for held files, so the edit still shows as one
				var meta = JSON.parse(files['thread3.json']);
				return readFile(root, 'thread3.json').then(function(old) {
					var man = {}; try { man = JSON.parse(old || '{}').files || {}; } catch (e) {}
					held.forEach(function(k) { if (man[k]) meta.files[k] = man[k]; });
					return writeFile(root, 'thread3.json', JSON.stringify(meta, null, 1) + '\n');
				}).then(function() { states[p.id + ':held'] = held; renderRail(); });
			}
			delete states[p.id + ':held'];
			if (done.length) return writeFile(root, 'thread3.json', files['thread3.json']);
		}).catch(function(e) { console.warn('project folder', e); T3.toast('Project folder: ' + e.message); });
	}

	function diffHTML(a, b) {
		var d = T3ED.diffLines(a, b), keep = d.lines.map(function(l, i) { return l.op !== 'same' ? i : -1; }).filter(function(i) { return i >= 0; });
		return '<pre class="repo-diff">' + d.lines.map(function(l, i) {
			var near = keep.some(function(k) { return Math.abs(k - i) <= 2; });
			if (!near) return null;
			return '<span class="' + l.op + '">' + (l.op === 'add' ? '+ ' : l.op === 'del' ? '− ' : '  ') + esc(l.text) + '</span>';
		}).filter(function(x, i, a) { return x !== null || (i && a[i - 1] !== null); }).map(function(x) { return x === null ? '<span class="gap">⋯</span>' : x; }).join('\n') + '</pre>';
	}
	function blocksText(bl) { return Object.keys(bl || {}).map(function(k) { return '## ' + k + '\n' + (typeof bl[k] === 'string' ? bl[k] : JSON.stringify(bl[k])); }).join('\n\n'); }
	function editAuthors(ed) {
		var a = review && review.authors, out = [];
		if (a) ed.paths.forEach(function(p) { (a[p] || []).forEach(function(x) { if (!out.some(function(y) { return y.sha === x.sha; })) out.push(x); }); });
		return out;
	}
	function rejKey(ed) { return ed.stage + ':' + ed.paths.map(function(p) { return sha(review.files[p] || ''); }).join(','); }

	function ghKeep(p) { return kv('readwrite', function(s) { return s.put(gh[p.id], 'gh:' + p.id); }).catch(function() {}); }
	// a colleague's phase, accepted or rejected, is now one this browser has seen: the next publish may write over it
	function ghReviewed(p, ed) {
		var g = gh[p.id];
		if (!g || !review || !review.seen) return;
		g.seen = Object.assign({}, g.seen);
		ed.paths.forEach(function(k) { if (review.seen[k]) g.seen[k] = review.seen[k]; });
		ghKeep(p);
	}

	return {
		init: function(p) {
			if (!p || dirs[p.id] !== undefined) return Promise.resolve();
			dirs[p.id] = null;
			return Promise.all([
				kv('readonly', function(s) { return s.get('repo:' + p.id); }),
				kv('readonly', function(s) { return s.get('repoRej:' + p.id); }),
				kv('readonly', function(s) { return s.get('gh:' + p.id); })
			]).then(function(r) {
				rejected[p.id] = r[1] || {};
				if (r[2]) { gh[p.id] = r[2]; if (P && sideTab === 'project') renderSide(); }
				if (!r[0] || !window.showDirectoryPicker) return;
				dirs[p.id] = r[0];
				return r[0].queryPermission({ mode: 'readwrite' }).then(function(st) { states[p.id] = st; if (P && sideTab === 'project') renderSide(); });
			}).catch(function() {});
		},
		changed: function(p) {
			if (!p || p.sample || states[p.id] !== 'granted') return;
			clearTimeout(timers[p.id]);
			timers[p.id] = setTimeout(function() { write(p); }, 1500);
		},
		link: function() {
			var p = P;
			return window.showDirectoryPicker({ mode: 'readwrite', id: 'thread3-repo' }).then(function(h) {
				return readFile(h, 'thread3.json').then(function(old) {
					var meta = null; try { meta = old && JSON.parse(old); } catch (e) {}
					if (meta && meta.projectId && meta.projectId !== p.id && !confirm('“' + h.name + '” holds another project (' + (meta.title || meta.projectId) + '). Write this one over it?')) throw { name: 'AbortError' };
					dirs[p.id] = h; states[p.id] = 'granted';
					return kv('readwrite', function(s) { return s.put(h, 'repo:' + p.id); }).catch(function(e) { console.warn('folder not remembered', e); });
				}).then(function() { return write(p); });
			}).then(function() { T3.toast('This project is now written to “' + dirs[p.id].name + '” as readable files.'); renderSide(); })
			.catch(function(e) { if (e.name !== 'AbortError') T3.toast('Project folder: ' + e.message); });
		},
		resume: function() {
			var p = P;
			return dirs[p.id].requestPermission({ mode: 'readwrite' }).then(function(st) { states[p.id] = st; if (st === 'granted') return write(p); })
				.then(function() { renderSide(); });
		},
		unlink: function() {
			var p = P; dirs[p.id] = null; states[p.id] = 'none'; review = null;
			return kv('readwrite', function(s) { return s.delete('repo:' + p.id); }).then(function() { renderSide(); });
		},
		check: function() {
			var p = P, root = dirs[p.id];
			if (!root) return Promise.resolve();
			return readAll(root).then(function(files) { Repo.review(files); })
				.catch(function(e) { T3.toast('Reading the folder: ' + e.message); });
		},
		// files from a folder or a zip: this project's → the review; another project's → offer it as a new project
		review: function(files, from, authors, remote) {
			var p = P, meta = null, c;
			try { meta = JSON.parse(files['thread3.json'] || 'null'); } catch (e) {}
			if (meta && meta.projectId && meta.projectId !== p.id) {
				var known = projects.filter(function(x) { return x.id === meta.projectId; })[0];
				if (known) { review = { id: p.id, error: (from || 'This folder') + ' holds “' + (meta.title || meta.projectId) + '”, another of your projects: open that project and check it there.' }; renderSide(); return; }
				if (!confirm((from || 'This folder') + ' holds another project, “' + (meta.title || meta.projectId) + '”. Import it as a new project?')) return;
				var np;
				try { np = T3ED.fromFolder(files); } catch (e) { T3.toast(e.message); return; }
				return Store.put(np).then(loadProjects).then(function() { openProject(np); T3.toast('Project imported from the folder.'); });
			}
			try { c = remote ? T3ED.ghChanges(p, remote, gh[p.id] && gh[p.id].seen) : T3ED.folderChanges(p, files); } catch (e) { review = { id: p.id, error: e.message }; renderSide(); return; }
			if (!rejected[p.id]) rejected[p.id] = {};
			review = { id: p.id, files: files, changes: c, from: from, authors: authors || null, seen: remote && remote.seen };
			c.edits = c.edits.filter(function(ed) { return !rejected[p.id][rejKey(ed)]; });
			sideTab = 'project'; renderSide();
			var el = document.getElementById('repoReview'); if (el) el.scrollIntoView({ block: 'start' });
		},
		zip: function() {
			saveAs(T3ED.folderZip(P), 'application/zip', 'thread3-' + (P.item.title || P.id).replace(/[^\w\-]+/g, '_').slice(0, 60) + '.zip');
		},
		zipIn: function(file) {
			return file.arrayBuffer().then(T3ED.unzipFolder).then(function(files) { return Repo.review(files, '“' + file.name + '”'); })
				.catch(function(e) { T3.toast(file.name + ': ' + e.message); });
		},
		accept: function(stage, force) {
			var p = P, ed = review.changes.edits.filter(function(e) { return e.stage === stage; })[0];
			if (!ed) return;
			var who = editAuthors(ed)[0];
			var done = T3ED.applyFolderEdits(p, { edits: [ed] }, { by: (who && who.author) || by() || 'editor', commit: review.proposal ? review.proposal.repo + ' pull request ' + review.proposal.number : '', force: force ? [stage] : null });
			if (done.length) ghReviewed(p, ed);
			if (done.length && review.proposal) T3ED.creditProposal(p, review.proposal, stage);
			review.changes.edits = review.changes.edits.filter(function(e) { return e !== ed; });
			if (done.length) { save(); render(); renderSide(); T3.toast(info(stage).label + ' reopened with the ' + (review.proposal ? 'proposed work, for your approval.' : 'edit from the folder.')); }
		},
		reject: function(stage) {
			var p = P, ed = review.changes.edits.filter(function(e) { return e.stage === stage; })[0];
			if (!ed) return;
			rejected[p.id][rejKey(ed)] = new Date().toISOString();
			ghReviewed(p, ed);
			review.changes.edits = review.changes.edits.filter(function(e) { return e !== ed; });
			kv('readwrite', function(s) { return s.put(rejected[p.id], 'repoRej:' + p.id); });
			renderSide();
		},
		// the editors as someone else left them, merged with mine member by member, or mine kept
		team: function(take) {
			var p = P, t = review && review.changes.team;
			if (!t) return;
			if (take) p.team = T3ED.mergeTeam(t.base, p.team, t.theirs).team;
			states[p.id + ':team'] = sha(review.files['team.json']);
			ghReviewed(p, { paths: ['team.json'] });
			delete review.changes.team;
			save(); render(); renderSide();
			T3.toast(take ? 'Editors updated.' : 'Your list of editors is kept; it replaces theirs when you next publish.');
		},
		close: function() { review = null; renderSide(); },
		ghSave: function(repo, branch, token) {
			var p = P, old = gh[p.id] || {};
			repo = String(repo || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '');
			if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { T3.toast('Give the repo as owner/name.'); return Promise.resolve(); }
			gh[p.id] = { repo: repo, branch: String(branch || '').trim() || 'main', token: String(token || '').trim() || old.token || '', last: old.repo === repo ? old.last : null };
			if (old.repo === repo && old.fork) gh[p.id].fork = old.fork;
			if (old.repo === repo && old.branch === gh[p.id].branch) gh[p.id].seen = old.seen;
			else gh[p.id].seen = {};
			if (!gh[p.id].token) { T3.toast('Paste a token for the repo.'); if (old.repo) gh[p.id] = old; else delete gh[p.id]; return Promise.resolve(); }
			return kv('readwrite', function(s) { return s.put(gh[p.id], 'gh:' + p.id); }).catch(function() {}).then(function() { renderSide(); });
		},
		// the contributor's own fork and its token, kept beside the repo's (proposals.js)
		ghFork: function(fork, project) {
			var p = project || P, g = gh[p.id];
			if (!g) return Promise.resolve();
			if (fork) g.fork = fork; else delete g.fork;
			return ghKeep(p).then(function() { renderSide(); });
		},
		// a pull request's phases, reviewed like any other change; what this browser has seen of the branch itself stays as it was
		reviewProposal: function(pr, r) {
			var p = P;
			if (!rejected[p.id]) rejected[p.id] = {};
			review = { id: p.id, files: r.files, changes: r.changes, from: 'pull request ' + pr.number + ', “' + pr.title + '”', authors: r.authors, proposal: pr, others: r.others, partial: r.partial };
			r.changes.edits = r.changes.edits.filter(function(ed) { return !rejected[p.id][rejKey(ed)]; });
			sideTab = 'project'; renderSide();
			var el = document.getElementById('repoReview'); if (el) el.scrollIntoView({ block: 'start' });
		},
		ghForget: function() {
			var p = P; delete gh[p.id];
			return kv('readwrite', function(s) { return s.delete('gh:' + p.id); }).catch(function() {}).then(function() { renderSide(); });
		},
		ghPublish: function() {
			var p = P, g = gh[p.id];
			if (!g || busy) return Promise.resolve();
			busy = true; renderSide();
			var files = T3ED.toFolder(p), written = Object.keys(files);
			// an unreviewed (Autopilot) edition goes only to its own branch, never the one the editor publishes to
			var target = T3ED.isUnreviewed(p) ? Object.assign({}, g, { branch: 'autopilot/' + new Date().toISOString().slice(0, 10) }) : g;
			return T3ED.ghPublish(p, target, { base: g.branch || 'main', seen: target === g ? g.seen || (g.last ? undefined : {}) : undefined, message: T3ED.ghMessage(p, written.filter(function(k) { return /^phases\//.test(k); })), author: by() ? { name: by() } : null }).then(function(r) {
				if (target === g) { if (r.written.length) g.last = r.commit; g.seen = r.seen; ghKeep(p); }
				var heldPh = r.held.filter(function(k) { return /^(phases\/|team\.json$)/.test(k); });
				T3.toast(r.written.length ? 'Published ' + r.written.length + ' file' + (r.written.length > 1 ? 's' : '') + ' to ' + g.repo + (target !== g ? ', branch ' + target.branch + ' (unreviewed)' : '') + '.' : 'GitHub already has this version.');
				if (heldPh.length) T3.toast('Edits on GitHub not yet reviewed were kept: ' + heldPh.join(', ') + '. Check GitHub for changes.');
			}).catch(function(e) { T3.toast(e.message); }).then(function() { busy = false; renderSide(); });
		},
		ghCheck: function() {
			var p = P, g = gh[p.id];
			if (!g || busy) return Promise.resolve();
			busy = true; renderSide();
			return T3ED.ghFiles(p, g, { since: g.last }).then(function(r) {
				busy = false;
				return Repo.review(r.files, g.repo, r.by, r);
			}).catch(function(e) { busy = false; T3.toast(e.message); renderSide(); });
		},
		// a published project, opened from its GitHub address as a new local project
		ghOpen: function(address, token) {
			var a = T3ED.ghAddress(address);
			if (!a) return Promise.reject(new Error('Give a GitHub repository as owner/name, or its address.'));
			return T3ED.ghOpen({ repo: a.repo, branch: a.branch, token: String(token || '').trim() }).then(function(r) {
				var np = r.project;
				if (!np || typeof np.id !== 'string' || !np.item || !np.phases) throw new Error(r.repo + ' does not hold a readable THREAD3 project.');
				var have = projects.filter(function(x) { return x.id === np.id; })[0];
				if (have) {
					// never over the local copy: open that one, and let the editor check GitHub from it
					openProject(have);
					return Repo.init(have).then(function() {
						if (!gh[np.id]) { gh[np.id] = { repo: r.repo, branch: r.branch, token: String(token || '').trim(), last: null, seen: {} }; ghKeep(have); }
						sideTab = 'project'; renderSide();
						T3.toast('You already have this project; your copy was opened. Use Check GitHub for changes to see what differs.', 7000);
						return have;
					});
				}
				delete np.sample;
				dirs[np.id] = null;
				gh[np.id] = { repo: r.repo, branch: r.branch, token: String(token || '').trim(), last: r.head, seen: r.seen };
				return Store.put(np).then(function() { return ghKeep(np); }).then(loadProjects).then(function() {
					location.hash = np.current && np.phases[np.current] ? np.current : 'orient';
					openProject(np);
					T3.toast('Opened “' + (np.item.title || np.id) + '” from ' + r.repo + '. This is your own copy; to send changes back, publish or propose them in the Project tab.', 7000);
					return np;
				});
			});
		},
		ghLink: function() {
			var g = gh[P.id], u = location.origin + location.pathname + '?github=' + encodeURIComponent(g.repo) + '&branch=' + encodeURIComponent(g.branch);
			return navigator.clipboard.writeText(u).then(function() { T3.toast('Link copied. It opens this project from GitHub; for a private repo your colleague also needs a token.'); }, function() { T3.prompt('Copy this link:', { title: 'Link for a colleague', defaultValue: u, okLabel: 'Close' }); });
		},
		github: function() { return (P && gh[P.id]) || null; },
		state: function() {
			var p = P;
			return { supported: !!window.showDirectoryPicker, folder: p && dirs[p.id] ? dirs[p.id].name : null, state: p && states[p.id], held: p && states[p.id + ':held'] || [] };
		},
		panel: function() {
			if (!P || P.sample) return '';
			this.init(P);
			var s = this.state();
			var h = '<details class="u-mt5"' + (s.folder || review || gh[P.id] ? ' open' : '') + ' id="repoPanel"><summary><b>Share through GitHub or a folder</b></summary>';
			if (!s.supported) h += '<p class="hint">Writing straight to a folder needs Chrome or Edge; here, download the folder as a .zip and check an edited .zip back.</p>';
			else if (!s.folder) h += '<p class="hint">Writes this project as TEI and Markdown files you can read, edit and commit — choose a clone of your GitHub repo. Edits made there come back for review.</p>'
				+ '<div class="actions"><button id="repoLink">Write this project to a folder…</button></div>';
			else {
				h += '<p class="hint">' + (s.state === 'granted' ? 'Writing to “' + esc(s.folder) + '” as you work.' : 'Folder “' + esc(s.folder) + '” linked, but paused.') + '</p>';
				if (s.held.length) h += '<p class="backup-warn">The folder has edits THREAD3 has not reviewed (' + s.held.map(esc).join(', ') + '); they were not overwritten.</p>';
				h += '<div class="actions">' + (s.state !== 'granted' ? '<button id="repoResume">Resume</button>' : '<button id="repoCheck" class="primary">Check folder for changes</button>') + '<button id="repoUnlink">Unlink</button></div>';
			}
			h += '<div class="actions"><button id="repoZip" title="The same readable files, in one .zip: unzip into a repo and commit">Download as a folder (.zip)</button>'
				+ '<button id="repoZipIn" title="A .zip of the folder — yours, or GitHub’s Download ZIP of the repo — with edits to review, or another project to import">Check a .zip…</button></div>'
				+ '<input type="file" id="repoZipFile" accept=".zip,application/zip" style="display:none"/>';
			var g = gh[P.id];
			h += '<h4 class="u-mt5">GitHub</h4>';
			if (!g) h += '<p class="hint">Publish straight to a GitHub repo. Make a fine-grained token for that one repo with <i>Contents: read and write</i> (GitHub → Settings → Developer settings) and paste it here; it stays in this browser only.</p>'
				+ '<div class="gh-form"><input id="ghRepo" placeholder="owner/name" aria-label="Repo (owner/name)"/><input id="ghBranch" placeholder="main" aria-label="Branch"/>'
				+ '<input id="ghToken" type="password" autocomplete="off" placeholder="token" aria-label="Token"/></div><div class="actions"><button id="ghSave">Connect</button></div>';
			else h += '<p class="hint">' + esc(g.repo) + ' · ' + esc(g.branch) + (g.last ? ' · last published ' + esc(g.last.slice(0, 7)) : ' · not yet published from here') + '</p>'
				+ (g.token ? '' : '<p class="hint">Opened without a token, so you can check for changes but not publish. To publish, get write access to the repo and paste a fine-grained token with <i>Contents: read and write</i>. Without write access, propose your changes instead (below).</p>'
					+ '<input type="hidden" id="ghRepo" value="' + esc(g.repo) + '"/><input type="hidden" id="ghBranch" value="' + esc(g.branch) + '"/>'
					+ '<div class="gh-form"><input id="ghToken" type="password" autocomplete="off" placeholder="token" aria-label="Token"/></div><div class="actions"><button id="ghSave">Add token</button></div>')
				+ '<div class="actions"><button id="ghPublish" class="primary"' + (busy || !g.token ? ' disabled' : '') + '>Publish to GitHub</button><button id="ghCheck"' + (busy ? ' disabled' : '') + '>Check GitHub for changes</button><button id="ghLink" title="A link that opens this project from GitHub in a colleague’s browser">Copy link for a colleague</button><button id="ghForget" title="Removes the repo and token from this browser">Disconnect</button></div>';
			if (g) h += Proposals.curateHTML() + Proposals.contributeHTML(g);
			return h + (review && review.id === P.id ? reviewHTML() : '') + '</details>';
		}
	};

	function reviewHTML() {
		if (review.error) return '<div id="repoReview" class="repo-review"><p class="backup-warn">' + esc(review.error) + '</p><button id="repoClose">Close</button></div>';
		var c = review.changes, h = '<div id="repoReview" class="repo-review"><h4>Changes in ' + (review.authors ? esc(review.from) : 'the folder') + '</h4>';
		if (!c.edits.length && !c.invalid.length && !c.tampered.length && !c.team) h += '<p class="hint">' + (review.proposal ? 'Nothing left to review: no phase in this proposal differs from yours, or you have already dealt with it.' : 'No changes to review: the folder matches what THREAD3 last wrote.') + '</p>';
		if (c.team) {
			var tm = T3ED.mergeTeam(c.team.base, P.team, c.team.theirs), whoT = editAuthors({ paths: ['team.json'] });
			h += '<div class="repo-edit" data-team="1"><p><b>Editors and assignments</b></p>' + (whoT.length ? '<p class="hint">' + whoT.map(function(a) { return esc(a.author) + ': “' + esc(String(a.message).split('\n')[0]) + '”'; }).join('; ') + '</p>' : '')
				+ (tm.changes.length ? '<ul>' + tm.changes.map(function(x) { return '<li><b>' + esc(x.name) + '</b>: ' + esc(x.what) + '</li>'; }).join('') + '</ul>' : '<p class="hint">Your list already has everything in theirs.</p>')
				+ (tm.conflicts.length ? '<p class="backup-warn">You both changed ' + tm.conflicts.map(esc).join(', ') + '. Accepting takes their version of ' + (tm.conflicts.length > 1 ? 'these' : 'this') + '.</p>' : '')
				+ '<div class="actions"><button class="primary" data-team-take="1">Accept</button><button data-team-take="0">Keep my list</button></div></div>';
		}
		c.edits.forEach(function(ed) {
			var L = info(ed.stage).label, later = T3ED.STAGES.slice(T3ED.STAGES.indexOf(ed.stage) + 1).filter(function(s) { return P.phases[s].status === 'approved'; });
			var checks = [];
			try { checks = T3ED.check(P, ed.stage, ed.blocks) || []; } catch (e) {}
			var probs = checks.filter(function(x) { return x.level === 'error' || x.level === 'warn'; });
			h += '<div class="repo-edit" data-stage="' + ed.stage + '"><p><b>' + esc(L) + '</b> · ' + ed.paths.map(esc).join(', ') + (ed.from ? ' <span class="hint">(written from ' + esc(ed.from) + ')</span>' : '') + '</p>'
				+ (editAuthors(ed).length ? '<p class="hint">' + editAuthors(ed).map(function(a) { return esc(a.author) + ': “' + esc(String(a.message).split('\n')[0]) + '”'; }).join('; ') + '</p>' : '')
				+ ((P.team || []).length ? '<p class="hint">Responsible for this phase: ' + (T3ED.assignedTo(P, ed.stage).map(function(m) { return esc(m.name); }).join(', ') || 'nobody yet') + '</p>' : '')
				+ (ed.conflict ? '<p class="backup-warn">THREAD3 has also changed this phase since ' + (review.proposal ? 'this proposal was begun. Accepting replaces that work with the proposed version' : 'the folder was written. Accepting replaces that work with the folder’s version') + '.</p>' : '')
				+ diffHTML(blocksText(ed.before), blocksText(ed.blocks))
				+ (probs.length ? '<ul class="hint">' + probs.map(function(x) { return '<li>' + esc(x.message || x.msg || String(x)) + '</li>'; }).join('') + '</ul>' : '<p class="hint">The phase checks pass.</p>')
				+ '<p class="hint">Accepting adds a cycle by ' + esc((editAuthors(ed)[0] || {}).author || by() || 'you') + ' and reopens ' + esc(L) + ' for approval' + (later.length ? '; approved phases after it (' + later.map(function(s) { return esc(info(s).label); }).join(', ') + ') will be marked stale.' : '.') + '</p>'
				+ '<div class="actions">' + (ed.conflict ? '<button data-repo-accept="' + ed.stage + '" data-force="1">Accept anyway</button>' : '<button class="primary" data-repo-accept="' + ed.stage + '">Accept</button>')
				+ '<button data-repo-reject="' + ed.stage + '">Reject</button><button data-repo-open="' + ed.stage + '">Open phase</button></div></div>';
		});
		if (c.invalid.length) h += '<p class="backup-warn">Not readable, so not offered: ' + c.invalid.map(function(x) { return esc(x.path) + ' — ' + esc(x.error); }).join('; ') + '</p>';
		if (c.tampered.length) h += '<p class="backup-warn">Changed in the folder but kept by THREAD3 (history, images and the machine file are not edited there; THREAD3 restores them when it next writes): ' + c.tampered.map(esc).join(', ') + '</p>';
		if ((review.others || []).length) h += '<p class="backup-warn">This proposal also changes files that THREAD3 does not take in: ' + review.others.slice(0, 12).map(esc).join(', ') + (review.others.length > 12 ? ' and ' + (review.others.length - 12) + ' more' : '') + '. Look at them on GitHub.</p>';
		if (review.partial) h += '<p class="backup-warn">GitHub lists only the first 300 files, so some phases may be missing here.</p>';
		return h + '<div class="actions"><button id="repoClose">Close</button></div></div>';
	}
})();
$(document).on('click', '#repoLink', function() { Repo.link(); });
$(document).on('click', '#repoResume', function() { Repo.resume(); });
$(document).on('click', '#repoUnlink', function() { Repo.unlink(); });
$(document).on('click', '#repoCheck', function() { Repo.check(); });
$(document).on('click', '#repoZip', function() { Repo.zip(); });
$(document).on('click', '#repoZipIn', function() { $('#repoZipFile').val('').click(); });
$(document).on('change', '#repoZipFile', function() { if (this.files[0]) Repo.zipIn(this.files[0]); });
$(document).on('click', '#repoClose', function() { Repo.close(); });
$(document).on('click', '[data-repo-accept]', function() { Repo.accept($(this).data('repo-accept'), !!$(this).data('force')); });
$(document).on('click', '[data-repo-reject]', function() { Repo.reject($(this).data('repo-reject')); });
$(document).on('click', '[data-repo-open]', function() { view = $(this).data('repo-open'); render(); });
$(document).on('click', '#ghSave', function() { Repo.ghSave($('#ghRepo').val(), $('#ghBranch').val(), $('#ghToken').val()); });
$(document).on('click', '#ghForget', function() { Repo.ghForget(); });
$(document).on('click', '#ghPublish', function() { Repo.ghPublish(); });
$(document).on('click', '#ghCheck', function() { Repo.ghCheck(); });
$(document).on('click', '[data-team-take]', function() { Repo.team($(this).data('team-take') === 1); });
$(document).on('click', '#ghLink', function() { Repo.ghLink(); });
// start screen: open a shared project from its address
$(document).on('click', '#ghOpen', function() {
	var $b = $(this).prop('disabled', true);
	$('#ghOpenMsg').text('Reading the project from GitHub…');
	Repo.ghOpen($('#ghOpenAddr').val(), $('#ghOpenToken').val()).catch(function(e) { $('#ghOpenMsg').text(e.message); }).then(function() { $b.prop('disabled', false); });
});
$(document).on('keydown', '#ghOpenAddr, #ghOpenToken', function(e) { if (e.key === 'Enter') $('#ghOpen').trigger('click'); });
/* ?github=owner/name&branch=x: a colleague's link. It only fills in the start screen; nothing is read until the person clicks Open. */
function openFromLink() {
	var q = new URLSearchParams(location.search), a = T3ED.ghAddress(q.get('github') || '');
	if (!q.get('github')) return false;
	history.replaceState(null, '', location.pathname);
	openProject(null);
	if (!a) { $('#ghOpenMsg').text('That link does not name a GitHub repository.'); return true; }
	$('#ghOpenAddr').val(a.repo + (q.get('branch') ? '/tree/' + q.get('branch') : ''));
	$('#ghOpenMsg').text('A link asks to open this project. Open it if you know whose it is.');
	$('#ghOpenPanel')[0].scrollIntoView({ block: 'center' });
	$('#ghOpen').trigger('focus');
	return true;
}
