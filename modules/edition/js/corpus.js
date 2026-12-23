/*
	The corpus page: several works as one, with every phase's state at a
	glance, kept in this browser and, if the editor likes, as corpus.json in a
	GitHub repo. One corpus at a time. The works themselves are ordinary
	projects: those in this browser are read here, the others from GitHub.
*/
var Corpus = (function() {
	var on = false, c = null, gh = {}, status = {}, busy = '', loaded = null;
	var LABEL = { approved: 'approved', machine: 'machine-approved, not reviewed', stale: 'needs another look', skipped: 'left out', active: 'in progress', pending: 'not started' };
	var SIGN = { approved: '✓', machine: '?', stale: '!', skipped: '–', active: '●', pending: '·' };
	function store(mode, fn) {
		return new Promise(function(res, rej) {
			var r = indexedDB.open('thread3-settings', 1);
			r.onupgradeneeded = function() { r.result.createObjectStore('kv'); };
			r.onerror = function() { rej(r.error); };
			r.onsuccess = function() { var t = r.result.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = function() { r.result.close(); res(q.result); }; t.onerror = function() { rej(t.error); }; };
		});
	}
	function keep() { return store('readwrite', function(s) { return s.put({ corpus: c, gh: gh }, 'corpus'); }).catch(function(e) { T3.toast('The corpus was not saved: ' + e.message); }); }
	function local(w) { return projects.filter(function(p) { return p.id === w.id; })[0]; }
	function draw() { if (on && !P) renderMain(); }
	function ghFor(w) { return store('readonly', function(s) { return s.get('gh:' + w.id); }).catch(function() {}).then(function(g) { return { token: (g && g.repo === w.repo && g.token) || (gh.repo === w.repo && gh.token) || '' }; }); }
	function refresh() {
		c.works.forEach(function(w) {
			if (local(w) || !w.repo) return;
			ghFor(w).then(function(g) { return T3ED.ghWorkStatus(w, g); }).then(function(s) { status[w.id] = s; }, function(e) { status[w.id] = { error: e.message }; }).then(draw);
		});
	}
	function row(w) {
		var p = local(w), s = p ? T3ED.corpusStatus(p) : status[w.id];
		var h = '<tr data-work="' + esc(w.id) + '"><th scope="row"><b>' + esc(w.title) + '</b><span class="hint">' + [w.witness, w.section].filter(Boolean).map(esc).join(' · ') + '</span><span class="hint">'
			+ (p ? 'In this browser' : w.repo ? 'On GitHub: ' + esc(w.repo) + ', ' + esc(w.branch) : 'Not in this browser, and no repository is recorded') + '</span><span class="actions">'
			+ (p || w.repo ? '<button data-corpus-open>' + (p ? 'Open' : 'Get a copy') + '</button>' : '') + '<button data-corpus-remove aria-label="' + esc('Remove ' + w.title + ' from the corpus') + '">Remove</button></span></th>';
		if (!s || s.error) return h + '<td colspan="' + (T3ED.STAGES.length + 1) + '" class="hint">' + (s ? esc(s.error) : w.repo ? 'Reading its state from GitHub…' : '') + '</td></tr>';
		return h + '<td>' + s.done + '/' + s.total + '</td>' + s.phases.map(function(x) {
			var t = info(x.stage).label + ': ' + LABEL[x.state] + (x.who.length ? '. ' + x.who.join(', ') : '');
			return '<td class="cs cs-' + x.state + '" title="' + esc(t) + '"><span aria-hidden="true">' + SIGN[x.state] + '</span><span class="sr-only">' + esc(t) + '</span></td>';
		}).join('') + '</tr>';
	}
	return {
		isOn: function() { return on; },
		off: function() { on = false; },
		show: function() {
			on = true;
			return (loaded || (loaded = store('readonly', function(s) { return s.get('corpus'); }).catch(function() {}).then(function(r) { c = T3ED.cleanCorpus(r && r.corpus) || { thread3Corpus: 1, title: 'My corpus', description: '', works: [] }; gh = (r && r.gh) || {}; }))).then(function() { openProject(null); refresh(); });
		},
		html: function() {
			var free = projects.filter(function(p) { return !c.works.some(function(w) { return w.id === p.id; }); });
			return '<div class="start" id="corpus"><div class="t3-kicker">Corpus</div><h1>' + esc(c.title) + '</h1><p class="lede">Several works as one: the state of each edition, and one website that lists and searches them all.</p>'
				+ '<div class="panel form"><h2>Works (' + c.works.length + ')</h2>'
				+ (c.works.length ? '<div class="corpus-wrap" tabindex="0" role="region" aria-label="State of every phase"><table class="corpus-t"><thead><tr><th scope="col">Work</th><th scope="col">Done</th>' + T3ED.STAGES.map(function(s) { return '<th scope="col" class="ph"><span>' + esc(info(s).label) + '</span></th>'; }).join('') + '</tr></thead><tbody>' + c.works.map(row).join('') + '</tbody></table></div>'
					+ '<p class="hint">' + Object.keys(LABEL).map(function(k) { return '<span class="cs cs-' + k + '">' + SIGN[k] + '</span> ' + LABEL[k]; }).join(' &#160; ') + '. Done counts phases a person approved or left out.</p>' : '<p class="hint">No works yet. Add the first below.</p>')
				+ (free.length ? '<label for="corpusPick">Add a project from this browser</label><div class="actions"><select id="corpusPick">' + free.map(function(p) { return '<option value="' + esc(p.id) + '">' + esc(p.item.title || p.item.witness) + '</option>'; }).join('') + '</select><button id="corpusAdd">Add</button></div>' : '')
				+ '<label for="corpusAddr">Add a work from GitHub</label><div class="actions"><input id="corpusAddr" type="text" placeholder="owner/name, or its address" autocomplete="off"/><button id="corpusAddGh"' + (busy ? ' disabled' : '') + '>Add</button></div></div>'
				+ '<div class="panel form"><h2>About the corpus</h2><label for="corpusTitle">Title</label><input type="text" id="corpusTitle" value="' + esc(c.title) + '"/><label for="corpusDesc">Introduction for readers</label><textarea id="corpusDesc" rows="4">' + esc(c.description) + '</textarea></div>'
				+ '<div class="panel form"><h2>Website</h2><p class="hint">One .zip with a page listing the works, one search across all of them, and each edition in full. Works in this browser are taken from here, the others from GitHub. A work with no assembled edition is listed as in preparation.</p><div class="actions"><button class="primary" id="corpusSite"' + (busy || !c.works.length ? ' disabled' : '') + '>Download the corpus website</button></div></div>'
				+ '<div class="panel form"><h2>Share the list</h2><p class="hint">Keeps the list as <code>corpus.json</code> in a GitHub repository, so colleagues can open the same corpus. It holds the list only: publish each work from its own Project tab. Saving needs a token with <i>Contents: read and write</i>, kept in this browser only.</p>'
				+ '<label for="corpusRepo">Repository</label><input type="text" id="corpusRepo" placeholder="owner/name" autocomplete="off" value="' + esc(gh.repo ? gh.repo + (gh.branch && gh.branch !== 'main' ? '/tree/' + gh.branch : '') : '') + '"/><label for="corpusToken">Token</label><input type="password" id="corpusToken" autocomplete="off" placeholder="' + (gh.token ? 'kept in this browser' : 'only to save, or for a private repository') + '"/>'
				+ '<div class="actions"><button id="corpusOpenGh"' + (busy ? ' disabled' : '') + '>Open from GitHub</button><button id="corpusSaveGh"' + (busy ? ' disabled' : '') + '>Save to GitHub</button></div></div>'
				+ '<p id="corpusMsg" role="status">' + esc(busy) + '</p></div>';
		},
		// runs a job with its message shown; one at a time
		job: function(msg, fn) {
			if (busy) return Promise.resolve();
			busy = msg; draw();
			return Promise.resolve().then(fn).then(function(m) { busy = ''; draw(); if (m) T3.toast(m, 7000); }, function(e) { busy = ''; draw(); $('#corpusMsg').text(e.message); T3.toast(e.message, 7000); });
		},
		set: function(k, v) { c[k] = v; c = T3ED.cleanCorpus(c); return keep().then(draw); },
		add: function(id) {
			var p = projects.filter(function(x) { return x.id === id; })[0];
			return store('readonly', function(s) { return s.get('gh:' + id); }).catch(function() {}).then(function(g) { c = T3ED.corpusAdd(c, p, g); return keep(); }).then(draw);
		},
		addGh: function(address) {
			var a = T3ED.ghAddress(address);
			return Corpus.job('Reading the project from GitHub…', function() {
				if (!a) throw new Error('Give a GitHub repository as owner/name, or its address.');
				return T3ED.ghOpen({ repo: a.repo, branch: a.branch, token: gh.repo === a.repo ? gh.token : '' }).then(function(r) { c = T3ED.corpusAdd(c, r.project, r); return keep().then(refresh); });
			});
		},
		remove: function(id) { c.works = c.works.filter(function(w) { return w.id !== id; }); return keep().then(draw); },
		open: function(id) {
			var w = c.works.filter(function(x) { return x.id === id; })[0], p = local(w);
			if (p) { on = false; openProject(p); return Promise.resolve(); }
			return Corpus.job('Opening from GitHub…', function() { return ghFor(w).then(function(g) { on = false; return Repo.ghOpen(w.repo + '/tree/' + w.branch, g.token).catch(function(e) { on = true; throw e; }); }).then(function() {}); });
		},
		link: function(address, token) {
			var a = T3ED.ghAddress(address);
			if (!a) throw new Error('Give a GitHub repository as owner/name, or its address.');
			return { repo: a.repo, branch: a.branch || 'main', token: String(token || '').trim() || (gh.repo === a.repo ? gh.token : '') || '', sha: gh.repo === a.repo && (a.branch || 'main') === gh.branch ? gh.sha : '' };
		},
		openGh: function(address, token) {
			return Corpus.job('Reading the list from GitHub…', function() {
				var g = Corpus.link(address, token);
				return T3ED.ghCorpus(g).then(function(r) {
					return (c.works.length && JSON.stringify(c) !== JSON.stringify(r.corpus) ? T3.confirm('Replace the list in this browser (“' + c.title + '”, ' + c.works.length + ' works) with “' + r.corpus.title + '” (' + r.corpus.works.length + ' works) from ' + g.repo + '? Your projects are not affected.', { title: 'Open the corpus', okLabel: 'Replace' }) : Promise.resolve(true)).then(function(ok) {
						if (!ok) return '';
						c = r.corpus; g.sha = r.sha; gh = g; status = {};
						return keep().then(function() { refresh(); return 'Opened “' + c.title + '”.'; });
					});
				});
			});
		},
		saveGh: function(address, token) {
			return Corpus.job('Saving the list to GitHub…', function() {
				var g = Corpus.link(address, token);
				if (!g.token) throw new Error('Paste a token for the repository.');
				var away = c.works.filter(function(w) { return !w.repo; }).length;
				return T3ED.ghCorpusSave(c, g, g.sha).then(function(sha) { g.sha = sha; gh = g; return keep(); }).then(function() { return 'Saved to ' + g.repo + '.' + (away ? ' ' + away + (away > 1 ? ' works have' : ' work has') + ' no repository yet, so colleagues will see only the title.' : ''); });
			});
		},
		// every work's edition, from this browser or from GitHub
		files: function() {
			var eds = {}, missed = [];
			return c.works.reduce(function(pr, w) {
				return pr.then(function() {
					var p = local(w);
					if (p) return T3ED.upgrade(p);
					if (!w.repo) return null;
					return ghFor(w).then(function(g) { return T3ED.ghOpen({ repo: w.repo, branch: w.branch, token: g.token }); }).then(function(r) { if (r.project.id !== w.id) throw new Error('a different project'); return T3ED.upgrade(r.project); }).catch(function() { missed.push(w.title); return null; });
				}).then(function(p) {
					var pub = p && T3ED.publication(p);
					if (!pub) return;
					return siteAssets(pubOpts(pub, 'web', p)).then(function(o) { eds[w.id] = { xml: pub.xml, opts: o }; });
				});
			}, Promise.resolve()).then(function() { return { files: T3PUB.corpusFiles(c, eds), missed: missed }; });
		},
		site: function() {
			return Corpus.job('Building the website…', function() {
				return Corpus.files().then(function(r) {
					saveAs(T3PUB.zip(r.files), 'application/zip', c.title.replace(/[^\p{L}\p{N}-]+/gu, '_').slice(0, 60) + '-corpus.zip');
					return 'The corpus website was downloaded.' + (r.missed.length ? ' Could not read from GitHub, so listed as in preparation: ' + r.missed.join(', ') + '.' : '');
				});
			});
		}
	};
})();
function corpusRow(el) { return $(el).closest('[data-work]').data('work'); }
$(document).on('click', '#openCorpus', function() { Corpus.show(); });
$(document).on('click', '#corpusAdd', function() { Corpus.add($('#corpusPick').val()); });
$(document).on('click', '#corpusAddGh', function() { Corpus.addGh($('#corpusAddr').val()); });
$(document).on('click', '[data-corpus-open]', function() { Corpus.open(corpusRow(this)); });
$(document).on('click', '[data-corpus-remove]', function() { Corpus.remove(corpusRow(this)); });
$(document).on('change', '#corpusTitle', function() { Corpus.set('title', this.value); });
$(document).on('change', '#corpusDesc', function() { Corpus.set('description', this.value); });
$(document).on('click', '#corpusSite', function() { Corpus.site(); });
$(document).on('click', '#corpusOpenGh', function() { Corpus.openGh($('#corpusRepo').val(), $('#corpusToken').val()); });
$(document).on('click', '#corpusSaveGh', function() { Corpus.saveGh($('#corpusRepo').val(), $('#corpusToken').val()); });
