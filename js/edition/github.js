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

	The token is the caller's: THREAD3 keeps it in this browser's settings,
	never in a project or an export.
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var toFolder = late('toFolder'), sha256 = late('sha256');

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
				headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + gh.token, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			}).then(function(r) {
				if (r.status === 204) return null;
				return r.json().catch(function() { return {}; }).then(function(j) {
					if (r.ok) return j;
					var why = r.status === 401 ? 'the token was refused' : r.status === 403 ? 'the token may not do this (it needs Contents: read and write on this repo)'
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
		var ref = call('GET', '/git/ref/heads/' + branch(gh));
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
				var meta = tree['thread3.json'] ? blob(call, tree['thread3.json']).then(function(b) { try { return JSON.parse(new TextDecoder().decode(b)); } catch (e) { return null; } }) : Promise.resolve(null);
				return meta.then(function(m) { return { head: head, treeSha: t.sha, tree: tree, meta: m }; });
			});
		});
	}
	function blob(call, sha) { return call('GET', '/git/blobs/' + sha).then(function(j) { return unb64(j.content); }); }

	function ghPublish(project, gh, opts) {
		opts = opts || {};
		var call = api(gh), files = toFolder(project, opts), held = [], written = [];
		return remote(call, gh, opts.base).then(function(r) {
			var man = (r.meta && r.meta.files) || {};
			var paths = Object.keys(files).filter(function(k) { return k !== 'thread3.json'; });
			var want = {};
			paths.forEach(function(k) { want[k] = gitSha(files[k]); });
			var send = paths.filter(function(k) { return r.tree[k] !== want[k]; });
			// a phase file changed on GitHub since THREAD3 wrote it is a person's edit
			return Promise.all(send.filter(function(k) { return /^phases\//.test(k) && r.tree[k] && man[k]; }).map(function(k) {
				return blob(call, r.tree[k]).then(function(b) { if (sha256(b) !== man[k].sha256) held.push(k); });
			})).then(function() {
				// a file already there that THREAD3 did not write (a README made on GitHub) is theirs
				send.forEach(function(k) { if (r.tree[k] && !man[k] && held.indexOf(k) < 0) held.push(k); });
				send = send.filter(function(k) { return held.indexOf(k) < 0; });
				var meta = JSON.parse(files['thread3.json']);
				held.forEach(function(k) { if (man[k]) meta.files[k] = man[k]; else delete meta.files[k]; });
				var metaText = held.length ? JSON.stringify(meta, null, 1) + '\n' : files['thread3.json'];
				var same = r.meta && JSON.stringify(Object.assign({}, r.meta, { written: 0 })) === JSON.stringify(Object.assign({}, JSON.parse(metaText), { written: 0 }));
				if (!send.length && same) return { commit: r.head, written: [], held: held };
				var entries = send.map(function(k) { return { path: k, data: files[k] }; }).concat([{ path: 'thread3.json', data: metaText }]);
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
						return { commit: c.sha, written: written, held: held };
					});
				});
			});
		});
	}

	function ghFiles(project, gh, opts) {
		opts = opts || {};
		var call = api(gh), mine = toFolder(project);
		return remote(call, gh).then(function(r) {
			var files = {}, TEXT = /\.(xml|md|json|txt|csv)$/i;
			var paths = Object.keys(r.tree).filter(function(k) { return !k.split('/').some(function(s) { return s[0] === '.' && s !== '.thumbs'; }); });
			return Promise.all(paths.map(function(k) {
				if (k !== 'thread3.json' && mine[k] != null && gitSha(mine[k]) === r.tree[k]) { files[k] = mine[k]; return null; }
				return blob(call, r.tree[k]).then(function(b) { files[k] = TEXT.test(k) ? new TextDecoder().decode(b) : b; });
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
			}).then(function(by) { return { files: files, head: r.head, by: by }; });
		});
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

	E.ghPublish = ghPublish; E.ghFiles = ghFiles; E.ghMessage = ghMessage; E.gitSha = gitSha;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
