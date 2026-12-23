/*
	GitHub as far as forks and pull requests need it: ed/iso (the project) and
	ana/iso (Ana's fork), one object store, and tokens that may write only to
	their own repository. Self-contained, so that a page can run it from its source.
*/
export function forkMock(gitSha) {
	const blobs = {}, trees = {}, commits = {}, enc = new TextEncoder(), log = [], pulls = [], TOK = { 'ed-token': 'ed/iso', 'ana-token': 'ana/iso' };
	let n = 0;
	const id = () => (++n).toString(16).padStart(40, 'a');
	const blob = b => { const s = gitSha(b); blobs[s] = b; return s; };
	const tree = m => { const s = id(); trees[s] = m; return s; };
	const commit = c => { const s = id(); commits[s] = c; return s; };
	const first = commit({ tree: tree({ 'README.md': blob(enc.encode('# edition\n')) }), parents: [], message: 'init', author: { name: 'Ed' } });
	const refs = { 'ed/iso': { main: first }, 'ana/iso': { main: first } };
	const G = { log, pulls, refs, stale: false, blind: false };
	const line = s => { const out = []; while (s) { out.push(s); s = commits[s].parents[0]; } return out; };
	const map = s => trees[commits[s].tree];
	G.file = (repo, br, p) => { const s = map(refs[repo][br])[p]; return s && new TextDecoder().decode(blobs[s]); };
	G.edit = (repo, br, p, fn, name) => { refs[repo][br] = commit({ tree: tree({ ...map(refs[repo][br]), [p]: blob(enc.encode(fn(G.file(repo, br, p)))) }), parents: [refs[repo][br]], message: 'edit', author: { name } }); };
	G.open = (url, login) => { const u = new URL(url), br = decodeURIComponent(u.pathname.split(':')[2]); pulls.push({ number: 7 + pulls.length, state: 'open', title: u.searchParams.get('title'), body: u.searchParams.get('body'), user: { login }, br }); return pulls[pulls.length - 1]; };
	const pull = p => ({ ...p, head: { ref: p.br, sha: refs['ana/iso'][p.br] } });
	G.fetch = async (url, init = {}) => {
		const ok = j => ({ ok: true, status: 200, json: async () => j }), no = (status, message) => ({ ok: false, status, json: async () => ({ message }) });
		let r = /^https:\/\/raw\.githubusercontent\.com\/([\w-]+\/[\w-]+)\/(\w+)\/(.+)$/.exec(url);
		if (r) { const b = blobs[map(r[2])[decodeURIComponent(r[3])]]; return { ok: !!b, status: b ? 200 : 404, arrayBuffer: async () => b.slice().buffer }; }
		r = /^https:\/\/api\.github\.com\/repos\/([\w-]+\/[\w-]+)(.*)$/.exec(url);
		const repo = r[1], m = r[2], verb = init.method || 'GET', body = init.body && JSON.parse(init.body), tok = (init.headers.Authorization || '').replace('Bearer ', '');
		log.push(verb + ' ' + repo + m.replace(/[0-9a-f]{40}/g, 'SHA') + (tok ? '' : ' (no token)'));
		if (!refs[repo]) return no(404, 'Not Found');
		if (verb !== 'GET' && TOK[tok] !== repo) return no(403, 'Resource not accessible by personal access token');
		if (m === '') return ok(repo === 'ana/iso' ? { fork: true, parent: { full_name: 'Ed/iso' }, default_branch: 'main' } : { fork: false, default_branch: 'main' });
		if ((r = /^\/git\/ref\/heads\/(.+)$/.exec(m))) return refs[repo][r[1]] ? ok({ object: { sha: refs[repo][r[1]] } }) : no(404, 'Not Found');
		if ((r = /^\/git\/commits\/(\w+)$/.exec(m))) return ok({ tree: { sha: commits[r[1]].tree } });
		if ((r = /^\/git\/trees\/(\w+)\?/.exec(m))) return ok({ sha: r[1], tree: Object.entries(trees[r[1]]).map(([path, sha]) => ({ path, type: 'blob', sha })) });
		if ((r = /^\/git\/blobs\/(\w+)$/.exec(m))) return ok({ content: btoa(String.fromCharCode(...blobs[r[1]])) });
		if (m === '/git/blobs') return ok({ sha: blob(Uint8Array.from(atob(body.content), c => c.charCodeAt(0))) });
		if (m === '/merge-upstream') { refs[repo].main = refs['ed/iso'].main; G.stale = false; return ok({}); }
		if (m === '/git/trees') { if (G.stale && repo === 'ana/iso') return no(404, 'Not Found'); const t = { ...trees[body.base_tree] }; body.tree.forEach(x => { t[x.path] = x.sha; }); return ok({ sha: tree(t) }); }
		if (m === '/git/commits') return ok({ sha: commit(body) });
		if (m === '/git/refs') { const b = body.ref.replace('refs/heads/', ''); if (refs[repo][b]) return no(422, 'Reference already exists'); refs[repo][b] = body.sha; return ok({}); }
		if (verb === 'PATCH' && (r = /^\/git\/refs\/heads\/(.+)$/.exec(m))) { if (commits[body.sha].parents[0] !== refs[repo][r[1]]) return no(422, 'not a fast forward'); refs[repo][r[1]] = body.sha; return ok({}); }
		if (/^\/pulls\?/.test(m)) {
			if (G.blind && tok === 'ed-token') return no(403, 'Resource not accessible by personal access token');
			const q = new URLSearchParams(m.slice(7)), head = q.get('head');
			return ok(pulls.filter(p => (q.get('state') === 'all' || p.state === 'open') && (!head || head === 'ana:' + p.br)).map(pull));
		}
		if ((r = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(m))) {
			const a = line(refs[repo][r[1]] || r[1]), b = line(r[2]), base = b.find(s => a.includes(s)), was = map(base), now = map(r[2]);
			return ok({ merge_base_commit: { sha: base }, commits: b.slice(0, b.indexOf(base)).reverse().map(s => ({ sha: s, commit: { message: commits[s].message, author: commits[s].author } })), files: Object.keys(now).filter(k => now[k] !== was[k]).map(k => ({ filename: k, status: was[k] ? 'modified' : 'added' })) });
		}
		if ((r = /^\/commits\/(\w+)$/.exec(m))) return ok({ files: [] });
		return no(404, 'Not Found');
	};
	return G;
}
