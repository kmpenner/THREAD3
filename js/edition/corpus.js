/*
	edition/corpus.js - several works as one corpus. Part of T3ED.

	A corpus is a list, corpus.json: which works belong together and where each
	is kept. Every work stays a THREAD3 project of its own.
	  { thread3Corpus: 1, title, description,
	    works: [{ id: project id, slug, title, witness, section, language, repo: 'owner/name' or '', branch }] }

	cleanCorpus(x)                 -> a well-formed corpus from anything, or null when x is not one
	corpusAdd(corpus, project, gh) -> the corpus with the project added, or its entry brought up to date
	corpusStatus(project)          -> { done, total, phases: [{ stage, state, who: [names] }] }
	                                  state: approved | machine | stale | skipped | active | pending
	ghCorpus(gh)       -> Promise<{ corpus, sha }>     corpus.json from a repo
	ghCorpusSave(corpus, gh, sha) -> Promise<sha>      one commit; refused when the list there is not the one read
	ghWorkStatus(work, gh) -> Promise<corpusStatus>    from the work's repo, without opening it
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var STAGES = E.STAGES, isStale = late('isStale'), assignedTo = late('assignedTo'), cleanTeam = late('cleanTeam'), gitSha = late('gitSha');
	var FILE = 'corpus.json', REPO = /^[\w.-]+\/[\w.-]+$/;

	function line(t, n) { return String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n || 200); }
	function slugOf(t) { return line(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-$/, '') || 'work'; }
	function cleanCorpus(x) {
		if (!x || typeof x !== 'object' || !x.thread3Corpus || !Array.isArray(x.works)) return null;
		var ids = {}, slugs = {};
		return { thread3Corpus: 1, title: line(x.title) || 'Corpus', description: String(x.description || '').trim().slice(0, 5000), works: x.works.map(function(w) {
			if (!w || !/^[\w.:-]{1,80}$/.test(w.id) || ids['$' + w.id]) return null;
			ids['$' + w.id] = 1;
			var base = slugOf(w.slug || w.title || w.id), slug = base, n = 2;
			while (slugs['$' + slug]) slug = base + '-' + n++;
			slugs['$' + slug] = 1;
			var repo = REPO.test(w.repo || '') ? w.repo : '';
			return { id: w.id, slug: slug, title: line(w.title) || line(w.witness) || w.id, witness: line(w.witness, 400), section: line(w.section), language: line(w.language, 60), repo: repo, branch: repo ? line(w.branch, 200) || 'main' : '' };
		}).filter(Boolean) };
	}
	function corpusAdd(corpus, project, gh) {
		var it = project.item || {}, old = corpus.works.filter(function(w) { return w.id === project.id; })[0];
		var w = { id: project.id, slug: old && old.slug, title: it.title || [it.witness, it.section].filter(Boolean).join(', '), witness: it.witness, section: it.section, language: it.language, repo: gh ? gh.repo : old && old.repo, branch: gh ? gh.branch : old && old.branch };
		return cleanCorpus(Object.assign({}, corpus, { works: old ? corpus.works.map(function(x) { return x === old ? w : x; }) : corpus.works.concat([w]) }));
	}

	function corpusStatus(project) {
		var out = STAGES.map(function(s) {
			var ph = (project.phases || {})[s] || {}, st = ph.status;
			if (st === 'approved') st = isStale(project, s) ? 'stale' : ph.approvedBy === 'autopilot' ? 'machine' : 'approved';
			else if (st !== 'skipped' && st !== 'active') st = 'pending';
			return { stage: s, state: st, who: assignedTo(project, s).map(function(m) { return m.name; }), out: st === 'skipped' && /^Not in the scope/.test(ph.skipReason || '') };
		});
		var scope = out.filter(function(p) { return !p.out; });
		return { done: scope.filter(function(p) { return p.state === 'approved' || p.state === 'skipped'; }).length, total: scope.length, phases: out };
	}

	// one file of a repo as text, null when there is none. Without a token it comes from the raw host, which has no hourly limit
	function ghText(gh, path) {
		if (!REPO.test(gh.repo || '')) return Promise.reject(new Error('the repo must be owner/name'));
		var f = gh.fetch || fetch.bind(globalThis), br = String(gh.branch || 'main');
		return f(gh.token ? 'https://api.github.com/repos/' + gh.repo + '/contents/' + path + '?ref=' + encodeURIComponent(br) : 'https://raw.githubusercontent.com/' + gh.repo + '/' + br.split('/').map(encodeURIComponent).join('/') + '/' + path,
			gh.token ? { headers: { Accept: 'application/vnd.github.raw+json', Authorization: 'Bearer ' + gh.token }, cache: 'no-store' } : { cache: 'no-store' }).then(function(r) {
			if (r.status === 404) return null;
			if (!r.ok) throw new Error('GitHub: ' + (r.status === 401 ? 'the token was refused' : 'could not read ' + path + ' in ' + gh.repo + ' (HTTP ' + r.status + ')'));
			return r.text();
		});
	}
	function parsed(t) { try { return JSON.parse(t); } catch (e) { return null; } }

	function ghCorpus(gh) {
		return ghText(gh, FILE).then(function(t) {
			if (t == null) throw new Error(gh.repo + ' (branch ' + (gh.branch || 'main') + ') has no ' + FILE + ', or it is private and needs a token.');
			var c = cleanCorpus(parsed(t));
			if (!c) throw new Error('The ' + FILE + ' in ' + gh.repo + ' is not a THREAD3 corpus list.');
			return { corpus: c, sha: gitSha(t) };
		});
	}
	function ghCorpusSave(corpus, gh, sha) {
		var text = JSON.stringify(cleanCorpus(corpus), null, 1) + '\n', bin = '';
		if (gitSha(text) === sha) return Promise.resolve(sha);
		new TextEncoder().encode(text).forEach(function(b) { bin += String.fromCharCode(b); });
		return E.ghCall(gh)('PUT', '/contents/' + FILE, Object.assign({ message: 'Update the corpus list · THREAD3', content: btoa(bin), branch: gh.branch || 'main' }, sha ? { sha: sha } : null)).then(function() { return gitSha(text); }, function(e) {
			if (e.status === 409 || e.status === 422) throw new Error('GitHub: ' + gh.repo + ' has a corpus list you have not seen, perhaps a colleague’s. Nothing was overwritten. Open it from GitHub, make your changes there and save again.');
			throw e;
		});
	}
	function ghWorkStatus(w, gh) {
		var g = Object.assign({}, gh, { repo: w.repo, branch: w.branch });
		return Promise.all([ghText(g, 'thread3.json'), ghText(g, 'team.json')]).then(function(r) {
			var m = parsed(r[0]);
			if (!m || !m.project || !m.project.phases) throw new Error('no THREAD3 project found in ' + w.repo);
			if (m.projectId !== w.id) throw new Error(w.repo + ' now holds a different project');
			return corpusStatus({ phases: m.project.phases, team: cleanTeam(parsed(r[1])) });
		});
	}

	E.cleanCorpus = cleanCorpus; E.corpusAdd = corpusAdd; E.corpusStatus = corpusStatus; E.ghCorpus = ghCorpus; E.ghCorpusSave = ghCorpusSave; E.ghWorkStatus = ghWorkStatus;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
