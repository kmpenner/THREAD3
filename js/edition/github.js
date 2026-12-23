/*
	edition/github.js - the project folder (store.js) kept straight in a
	GitHub repo through the REST API, which allows CORS, so the site stays
	static. Part of T3ED.

	gh = { repo: 'owner/name', branch: 'main', token, fetch? }
	ghPublish(project, gh, { message, author: {name, email} })
		-> Promise<{ commit, written: [paths], held: [paths] }>
		One commit (blobs, one tree, the commit, the ref moved). Only files
		whose git blob differs are sent. A phases/ file someone edited on
		GitHub since THREAD3 last wrote it is held, not overwritten, and so is
		any file already there that THREAD3 never wrote (a README made on GitHub).
	ghFiles(project, gh) -> Promise<{ files, head, by: { path: [{author, message, sha, date}] } }>
		The branch as a files map for folderChanges; files unchanged from what
		THREAD3 would write are taken locally rather than downloaded. by lists,
		per path, the commits since opts.since (the last commit THREAD3 made).

	ghOpen(gh) -> Promise<{ project, head, seen, repo, branch }>
		A published project as a new local one. No token is needed for a public repo.
	ghChanges(project, r, seen) -> folderChanges for what ghFiles read, but
		judged against what this browser last saw, not against the manifest: a
		colleague who publishes from THREAD3 rewrites the manifest too.
	ghAddress(text) -> { repo, branch } from owner/name or a github.com address.

	seen = { 'phases/x.xml': git blob sha }: the phase files on GitHub this
	browser has published, opened or reviewed. ghPublish takes opts.seen and
	returns the new one; a phase file on GitHub that is not the one seen is held.
	Without opts.seen only edits made outside THREAD3 are recognised.

	The token is the caller's: THREAD3 keeps it in this browser's settings,
	never in a project or an export.
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var toFolder = late('toFolder'), sha256 = late('sha256'), fromFolder = late('fromFolder'), folderChanges = late('folderChanges');
	var PHASE = /^(phases\/|team\.json$)/, OWNERS = '.github/CODEOWNERS'; // PHASE: files two people may both change

	function utf8(s) { return new TextEncoder().encode(s); }
	function bytes(d) { return typeof d === 'string' ? utf8(d) : d; }
	function b64(b) {
		var s = '';
		for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
		return btoa(s);
	}
	function unb64(s) {
		var t = atob(String(s).replace(/\s/g, '')), b = new Uint8Array(t.length);
		for (var i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
		return b;
	}

	// SHA-1, for git's blob ids: sha1("blob <n>\0" + data)
	function sha1(b) {
		var n = b.length, len = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(len);
		m.set(b); m[n] = 0x80;
		var dv = new DataView(m.buffer), bits = n * 8;
		dv.setUint32(len - 4, bits >>> 0); dv.setUint32(len - 8, Math.floor(bits / 4294967296));
		var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0, w = new Uint32Array(80);
		for (var o = 0; o < len; o += 64) {
			for (var i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
			for (i = 16; i < 80; i++) { var x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
			var a = h0, bb = h1, c = h2, d = h3, e = h4;
			for (i = 0; i < 80; i++) {
				var f, k;
				if (i < 20) { f = (bb & c) | (~bb & d); k = 0x5A827999; }
				else if (i < 40) { f = bb ^ c ^ d; k = 0x6ED9EBA1; }
				else if (i < 60) { f = (bb & c) | (bb & d) | (c & d); k = 0x8F1BBCDC; }
				else { f = bb ^ c ^ d; k = 0xCA62C1D6; }
				var t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
				e = d; d = c; c = (bb << 30) | (bb >>> 2); bb = a; a = t;
			}
			h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
		}
		return [h0, h1, h2, h3, h4].map(function(v) { return ('00000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
	}
	function gitSha(data) {
		var b = bytes(data), head = utf8('blob ' + b.length + '\0'), all = new Uint8Array(head.length + b.length);
		all.set(head); all.set(b, head.length);
		return sha1(all);
	}

	function api(gh) {
		if (!/^[\w.-]+\/[\w.-]+$/.test(gh.repo || '')) throw new Error('the repo must be owner/name');
		var f = gh.fetch || (typeof fetch !== 'undefined' && fetch.bind(globalThis)), base = 'https://api.github.com/repos/' + gh.repo;
		return function(method, path, body) {
			return f(base + path, {
				method: method,
				headers: Object.assign({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, gh.token ? { Authorization: 'Bearer ' + gh.token } : null, body ? { 'Content-Type': 'application/json' } : null),
				body: body ? JSON.stringify(body) : undefined
			}).then(function(r) {
				if (r.status === 204) return null;
				return r.json().catch(function() { return {}; }).then(function(j) {
					if (r.ok) return j;
					var why = !gh.token && r.status === 404 ? 'no public repo or branch by that name (a private one needs a token)'
						: !gh.token && (r.status === 403 || r.status === 429) ? 'too many requests without a token; try again in an hour, or give a token'
						: r.status === 401 ? 'the token was refused' : r.status === 403 ? 'the token may not do this (it needs Contents: read and write on this repo)'
						: r.status === 404 ? 'no such repo or branch, or the token cannot see it' : r.status === 409 ? 'the repo is empty: add a first commit (a README) on GitHub' : (j.message || 'HTTP ' + r.status);
					var e = new Error('GitHub: ' + why); e.status = r.status; throw e;
				});
			});
		};
	}
	function branch(gh) { return String(gh.branch || 'main').split('/').map(encodeURIComponent).join('/'); }

	// head commit, its tree as {path: blob sha}, and the manifest THREAD3 last wrote there
	function remote(call, gh, base) {
		// a branch that does not exist yet (autopilot/<date>) is made from the base branch
		var ref = gh.sha ? Promise.resolve({ object: { sha: gh.sha } }) : call('GET', '/git/ref/heads/' + branch(gh));
		if (base) ref = ref.catch(function(e) {
			if (e.status !== 404) throw e;
			return call('GET', '/git/ref/heads/' + encodeURIComponent(base)).then(function(b) {
				return call('POST', '/git/refs', { ref: 'refs/heads/' + gh.branch, sha: b.object.sha });
			});
		});
		return ref.then(function(ref) {
			var head = ref.object.sha;
			return call('GET', '/git/commits/' + head).then(function(c) {
				return call('GET', '/git/trees/' + c.tree.sha + '?recursive=1');
			}).then(function(t) {
				if (t.truncated) throw new Error('GitHub: the repo tree is too large to read in one go');
				var tree = {};
				t.tree.forEach(function(x) { if (x.type === 'blob') tree[x.path] = x.sha; });
				var meta = tree['thread3.json'] ? read(call, gh, head, 'thread3.json', tree['thread3.json']).then(function(b) { try { return JSON.parse(new TextDecoder().decode(b)); } catch (e) { return null; } }) : Promise.resolve(null);
				return meta.then(function(m) { return { head: head, treeSha: t.sha, tree: tree, meta: m }; });
			});
		});
	}
	// without a token the API allows 60 requests an hour, so files come from the raw host, which has no such limit
	function read(call, gh, head, path, sha) {
		if (gh.token) return call('GET', '/git/blobs/' + sha).then(function(j) { return unb64(j.content); });
		var f = gh.fetch || fetch.bind(globalThis);
		return f('https://raw.githubusercontent.com/' + gh.repo + '/' + head + '/' + path.split('/').map(encodeURIComponent).join('/')).then(function(r) {
			if (!r.ok) throw new Error('GitHub: could not read ' + path + ' (HTTP ' + r.status + ')');
			return r.arrayBuffer().then(function(b) { return new Uint8Array(b); });
		});
	}
	function ghAddress(text) {
		var m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([^?#]+?))?\/?(?:[?#].*)?$/.exec(String(text || '').trim());
		if (!m || m[1] === 'github.com') return null;
		var br = m[3] || '';
		try { br = decodeURIComponent(br); } catch (e) {}
		return { repo: m[1] + '/' + m[2], branch: br };
	}
	function seenOf(tree) { var s = {}; Object.keys(tree).forEach(function(k) { if (PHASE.test(k)) s[k] = tree[k]; }); return s; }

	function ghPublish(project, gh, opts) {
		opts = opts || {};
		var call = api(gh), files = toFolder(project, opts), held = [], written = [], owners = null;
		return remote(call, gh, opts.base).then(function(r) {
			// who GitHub should ask to review: ours to write unless the repo has its own
			var own = E.codeowners(project), there = r.tree[OWNERS];
			if (!there) { if (own) owners = own; return r; }
			if (gitSha(own) === there) return r;
			return read(call, gh, r.head, OWNERS, there).then(function(b) { if (E.isOurOwners(new TextDecoder().decode(b))) owners = own || '# Written by THREAD3: no editor has a GitHub name.\n'; if (owners && gitSha(owners) === there) owners = null; return r; });
		}).then(function(r) {
			if (r.meta && r.meta.projectId && r.meta.projectId !== project.id) throw new Error('GitHub: ' + gh.repo + ' already holds another project, “' + (r.meta.title || r.meta.projectId) + '”. Use another repo or branch.');
			var man = (r.meta && r.meta.files) || {}, seen = opts.seen;
			function nowSeen() {
				var s = Object.assign({}, seen);
				Object.keys(want).forEach(function(k) { if (PHASE.test(k) && held.indexOf(k) < 0) s[k] = want[k]; });
				return s;
			}
			var paths = Object.keys(files).filter(function(k) { return k !== 'thread3.json'; });
			var want = {};
			paths.forEach(function(k) { want[k] = gitSha(files[k]); });
			var send = paths.filter(function(k) { return r.tree[k] !== want[k]; });
			// a phase file changed on GitHub since THREAD3 wrote it is a person's edit
			if (seen) send.forEach(function(k) { if (PHASE.test(k) && r.tree[k] && r.tree[k] !== seen[k]) held.push(k); });
			return Promise.all(send.filter(function(k) { return !seen && PHASE.test(k) && r.tree[k] && man[k]; }).map(function(k) {
				return read(call, gh, r.head, k, r.tree[k]).then(function(b) { if (sha256(b) !== man[k].sha256) held.push(k); });
			})).then(function() {
				// a file already there that THREAD3 did not write (a README made on GitHub) is theirs
				send.forEach(function(k) { if (r.tree[k] && !man[k] && !(seen && PHASE.test(k)) && held.indexOf(k) < 0) held.push(k); });
				send = send.filter(function(k) { return held.indexOf(k) < 0; });
				var meta = JSON.parse(files['thread3.json']);
				held.forEach(function(k) { if (man[k]) meta.files[k] = man[k]; else delete meta.files[k]; });
				var metaText = held.length ? JSON.stringify(meta, null, 1) + '\n' : files['thread3.json'];
				var same = r.meta && JSON.stringify(Object.assign({}, r.meta, { written: 0 })) === JSON.stringify(Object.assign({}, JSON.parse(metaText), { written: 0 }));
				if (!send.length && same && !owners) return { commit: r.head, written: [], held: held, seen: nowSeen() };
				var entries = send.map(function(k) { return { path: k, data: files[k] }; }).concat([{ path: 'thread3.json', data: metaText }], owners ? [{ path: OWNERS, data: owners }] : []);
				return Promise.all(entries.map(function(x) {
					return call('POST', '/git/blobs', { content: b64(bytes(x.data)), encoding: 'base64' }).then(function(j) { return { path: x.path, mode: '100644', type: 'blob', sha: j.sha }; });
				})).then(function(tree) {
					return call('POST', '/git/trees', { base_tree: r.treeSha, tree: tree });
				}).then(function(t) {
					var now = new Date().toISOString(), c = { message: opts.message || 'Update from THREAD3', tree: t.sha, parents: [r.head] };
					if (opts.author && opts.author.name) c.author = { name: opts.author.name, email: opts.author.email || 'thread3@users.noreply.github.com', date: now };
					return call('POST', '/git/commits', c);
				}).then(function(c) {
					return call('PATCH', '/git/refs/heads/' + branch(gh), { sha: c.sha }).then(function() {
						written = send.slice();
						return { commit: c.sha, written: written, held: held, seen: nowSeen() };
					}, function(e) {
						if (e.status === 422) throw new Error('GitHub: someone else published at the same moment. Check GitHub for changes, then publish again.');
						throw e;
					});
				});
			});
		});
	}

	function ghFiles(project, gh, opts) {
		opts = opts || {};
		var call = api(gh), mine = project ? toFolder(project) : {};
		return remote(call, gh).then(function(r) {
			var files = {}, TEXT = /\.(xml|md|json|txt|csv)$/i;
			var paths = Object.keys(r.tree).filter(function(k) { return !k.split('/').some(function(s) { return s[0] === '.' && s !== '.thumbs'; }); });
			return Promise.all(paths.map(function(k) {
				if (k !== 'thread3.json' && mine[k] != null && gitSha(mine[k]) === r.tree[k]) { files[k] = mine[k]; return null; }
				return read(call, gh, r.head, k, r.tree[k]).then(function(b) { files[k] = TEXT.test(k) ? new TextDecoder().decode(b) : b; });
			})).then(function() {
				if (!opts.since || opts.since === r.head) return {};
				return call('GET', '/compare/' + opts.since + '...' + r.head).then(function(cmp) {
					var by = {}, commits = cmp.commits || [];
					// the compare lists files for the whole range; ask per commit only when there are few
					return Promise.all(commits.slice(-20).map(function(c) {
						return call('GET', '/commits/' + c.sha).then(function(full) {
							(full.files || []).forEach(function(f) {
								(by[f.filename] = by[f.filename] || []).push({ sha: c.sha, author: (c.commit.author || {}).name || (c.author || {}).login || '', message: c.commit.message, date: (c.commit.author || {}).date });
							});
						});
					})).then(function() { return by; });
				}).catch(function() { return {}; });
			}).then(function(by) { return { files: files, head: r.head, by: by, seen: seenOf(r.tree) }; });
		});
	}

	// someone else's project, before it is let in: names THREAD3 itself makes must look like ones it makes
	function strange(p) {
		var NAME = /^[\w.:-]{1,80}$/, bad = '';
		if (!p || !p.item || !p.phases) return 'it is not a complete THREAD3 project';
		if (!NAME.test(p.id)) return 'its project id is malformed';
		(p.materials || []).concat(p.requests || []).forEach(function(x) { if (!x || !NAME.test(x.id)) bad = 'a material or request has a malformed id'; });
		Object.keys(p.phases).forEach(function(s) {
			var ph = p.phases[s] || {};
			if (!/^\w*$/.test(ph.status || '')) bad = 'the ' + s.slice(0, 20) + ' phase has a malformed status';
			(ph.cycles || []).forEach(function(c) { if (c && c.n != null && typeof c.n !== 'number') bad = 'a cycle has a malformed number'; });
		});
		return bad;
	}

	function ghOpen(gh) {
		gh = Object.assign({}, gh);
		var call = api(gh);
		return (gh.branch ? Promise.resolve() : call('GET', '').then(function(j) { gh.branch = j.default_branch || 'main'; })).then(function() {
			return ghFiles(null, gh);
		}).then(function(r) {
			if (r.files['thread3.json'] == null) throw new Error(gh.repo + ' (branch ' + gh.branch + ') holds no THREAD3 project: there is no thread3.json.');
			var p = fromFolder(r.files), odd = strange(p);
			if (odd) throw new Error(gh.repo + ' was not opened: ' + odd + '.');
			return { project: p, head: r.head, seen: r.seen, repo: gh.repo, branch: gh.branch };
		});
	}

	function ghChanges(project, r, seen) {
		if (!seen) return folderChanges(project, r.files);
		var mine = toFolder(project), meta = JSON.parse(r.files['thread3.json'] || 'null'), sha = {};
		if (!meta) return folderChanges(project, r.files);
		meta.files = meta.files || {};
		Object.keys(mine).forEach(function(k) { if (PHASE.test(k)) sha[k] = gitSha(mine[k]); });
		Object.keys(r.seen).forEach(function(k) {
			var known = r.seen[k] === seen[k] || r.seen[k] === sha[k];
			meta.files[k] = Object.assign({}, meta.files[k], { sha256: known ? sha256(r.files[k]) : '' });
		});
		var c = folderChanges(project, Object.assign({}, r.files, { 'thread3.json': JSON.stringify(meta) }));
		c.edits.forEach(function(ed) { ed.conflict = ed.paths.some(function(k) { return sha[k] !== seen[k]; }); });
		if (c.team) c.team.base = sha['team.json'] === seen['team.json'] ? project.team || [] : null;
		c.conflicts = c.edits.filter(function(ed) { return ed.conflict; }).map(function(ed) { return ed.stage; });
		return c;
	}

	// a commit message for what changed since the last publish
	function ghMessage(project, written) {
		var st = {};
		(written || []).forEach(function(p) { var m = /^phases\/(\w+)\./.exec(p); if (m) st[m[1]] = 1; });
		var parts = Object.keys(st).map(function(s) {
			var ph = project.phases[s] || {}, n = (ph.cycles || []).length;
			return (ph.status === 'approved' ? 'Approve ' : 'Update ') + s + (n ? ' (cycle ' + n + ')' : '');
		});
		return (parts.length ? parts.join('; ') : 'Update ' + (project.item.title || project.id)) + ' · THREAD3';
	}

	E.ghRemote = remote; E.ghRead = read;
	E.ghBlob = function(call, data) { return call('POST', '/git/blobs', { content: b64(bytes(data)), encoding: 'base64' }).then(function(j) { return j.sha; }); };
	E.ghCall = api; E.ghPublish = ghPublish; E.ghFiles = ghFiles; E.ghMessage = ghMessage; E.gitSha = gitSha;
	E.ghOpen = ghOpen; E.ghChanges = ghChanges; E.ghAddress = ghAddress;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
