/*
 * test/usability/folder-github.mjs - project folder round-trips and mocked GitHub publish.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'the project written as a readable folder (a mocked directory handle), edited there, and the edit reviewed', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the project written as a readable folder (a mocked directory handle), edited there, and the edit reviewed
	ctx.repoBefore = await page.evaluate(() => ({ view, side: sideTab, hash: location.hash }));
	await page.evaluate(() => {
		function dir(name) {
			const kids = new Map();
			return { kind: 'directory', name, kids,
				getDirectoryHandle: async (n, o) => { if (!kids.has(n)) { if (!(o && o.create)) throw new DOMException('no', 'NotFoundError'); kids.set(n, dir(n)); } return kids.get(n); },
				getFileHandle: async (n, o) => { if (!kids.has(n)) { if (!(o && o.create)) throw new DOMException('no', 'NotFoundError'); kids.set(n, file(n)); } return kids.get(n); },
				values: () => kids.values()[Symbol.iterator] ? (function() { const it = [...kids.values()][Symbol.iterator](); return { next: async () => it.next() }; })() : null,
				queryPermission: async () => 'granted', requestPermission: async () => 'granted' };
		}
		function file(name) {
			const f = { kind: 'file', name, data: '' };
			f.getFile = async () => new Blob([f.data]);
			f.createWritable = async () => ({ write: async d => { f.data = d; }, close: async () => {} });
			return f;
		}
		window._repo = dir('my-edition');
		window.showDirectoryPicker = async () => window._repo;
		window._get = async p => { let h = window._repo; const parts = p.split('/'), n = parts.pop(); for (const d of parts) h = await h.getDirectoryHandle(d); const f = await h.getFileHandle(n); return f; };
		window._wasSample = P.sample; delete P.sample;
		sideTab = 'project'; renderSide();
	});
	check('the project tab offers to write the project to a folder', await page.$('#repoLink') !== null, await page.evaluate(() => JSON.stringify({ s: P.sample, st: Repo.state(), h: ($('#repoPanel').html() || 'none').slice(0, 200) })));
	await page.evaluate(() => { $('#repoPanel').prop('open', true); });
	await page.click('#repoLink');
	await page.waitForSelector('#repoCheck', { timeout: 5000 }).catch(() => {});
	const written = await page.evaluate(async () => {
		const x = await window._get('phases/transcribe.xml');
		return { xml: String(x.data), meta: !!window._repo.kids.get('thread3.json'), check: !!document.querySelector('#repoCheck') };
	});
	check('the folder gets the phase as TEI and the machine file', /λούσασθε/.test(written.xml) && written.meta && written.check, JSON.stringify(written).slice(0, 200));
	await page.evaluate(async () => {
		const f = await window._get('phases/transcribe.xml');
		f.data = String(f.data).replace('καθαροὶ', 'καθαροί');
		await save(); await new Promise(r => setTimeout(r, 1900));
	});
	const kept = await page.evaluate(async () => /καθαροί/.test(String((await window._get('phases/transcribe.xml')).data)));
	check('a person\'s edit in the folder is not overwritten when THREAD3 saves', kept);
	await page.click('#repoCheck');
	await page.waitForSelector('.repo-edit[data-stage="transcribe"]', { timeout: 5000 }).catch(() => {});
	const rv = await page.evaluate(() => ({ diff: $('.repo-edit[data-stage="transcribe"] .repo-diff .add').text(), n: P.phases.transcribe.cycles.length }));
	check('Check folder shows the edit as a diff', /καθαροί/.test(rv.diff), JSON.stringify(rv));
	await page.click('[data-repo-accept="transcribe"]');
	const acc = await page.evaluate(n => { const ph = P.phases.transcribe, c = ph.cycles[ph.cycles.length - 1]; return { more: ph.cycles.length === n + 1, st: ph.status, src: c.source, gone: !document.querySelector('.repo-edit[data-stage="transcribe"]') }; }, rv.n);
	check('accepting records a cycle from the repo and reopens the phase', acc.more && acc.st === 'active' && acc.src === 'repo' && acc.gone, JSON.stringify(acc));
	await page.click('#repoUnlink');
	await page.waitForSelector('#repoLink', { timeout: 3000 }).catch(() => {});
	check('unlinking the folder offers to link again', await page.$('#repoLink') !== null);
	} },
	{ name: 'the same folder as a .zip, edited outside and checked back in (as from GitHubs Download ZIP)', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the same folder as a .zip, edited outside and checked back in (as from GitHub's Download ZIP)
	await page.evaluate(() => { $('#repoPanel').prop('open', true); });
	await page.click('#repoZip');
	await wait(1500);
	const zf = fs.readdirSync(dl).filter(f => /^thread3-.*\.zip$/.test(f))[0];
	check('the folder downloads as a .zip', zf && fs.readFileSync(path.join(dl, zf)).subarray(0, 2).toString() === 'PK', String(zf));
	if (zf) {
		const ed = path.join(dl, 'edited.zip');
		(await import('node:child_process')).execFileSync('python3', ['-c', [
			'import zipfile,sys', 'a=zipfile.ZipFile(sys.argv[1]); b=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED)',
			'for n in a.namelist():', '  d=a.read(n)', '  if n=="phases/transcribe.xml": d=d.replace("λούσασθε".encode(),"λούσασθαι".encode())', '  b.writestr("my-edition-main/"+n,d)', 'b.close()'].join('\n'), path.join(dl, zf), ed]);
		await (await page.$('#repoZipFile')).uploadFile(ed);
		await page.waitForSelector('.repo-edit[data-stage="transcribe"]', { timeout: 5000 }).catch(() => {});
		check('an edited .zip shows its edit for review', /λούσασθαι/.test(await page.evaluate(() => $('.repo-edit[data-stage="transcribe"] .repo-diff .add').text())));
		await page.click('[data-repo-reject="transcribe"]');
		check('rejecting removes the edit from the review', await page.$('.repo-edit[data-stage="transcribe"]') === null);
		await page.click('#repoClose');
	}
	// an unreviewed (Autopilot) edition publishes only to its own branch by design; this
	// section tests publishing a reviewed edition to main, so mark the sample reviewed
	await page.evaluate(() => { Object.values(P.phases).forEach(ph => { if (ph.approvedBy === 'autopilot') ph.approvedBy = 'test-editor'; }); return save(); });
	} },
	{ name: 'GitHub, against an in-page mock of the Git Data API', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// GitHub, against an in-page mock of the Git Data API
	await page.evaluate(() => {
		const blobs = {}, trees = {}, commits = {}, enc = new TextEncoder();
		const b64 = u => { let s = ''; u.forEach(c => { s += String.fromCharCode(c); }); return btoa(s); };
		const unb = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
		const pb = u => { const k = T3ED.gitSha(u); blobs[k] = u; return k; };
		let n = 0; const pt = m => { const k = 't' + (++n); trees[k] = m; return k; }, pc = c => { const k = 'c' + (++n); commits[k] = c; return k; };
		const G = window._gh = { ref: pc({ tree: pt({ 'README.md': pb(enc.encode('# mine\n')) }), parents: [], message: 'init', author: { name: 'Ken' } }) };
		G.edit = (p, f, who, msg) => { const t = trees[commits[G.ref].tree], m = { ...t, [p]: pb(enc.encode(f(new TextDecoder().decode(blobs[t[p]])))) }; G.ref = pc({ tree: pt(m), parents: [G.ref], message: msg, author: { name: who }, files: [p] }); };
		const real = window.fetch;
		window.fetch = async (url, init) => {
			if (!String(url).startsWith('https://api.github.com/repos/me/ed')) return real(url, init);
			const m = String(url).slice(34), body = init.body && JSON.parse(init.body), ok = j => new Response(JSON.stringify(j), { status: 200 });
			let r;
			if (m === '/git/ref/heads/main') return ok({ object: { sha: G.ref } });
			if ((r = /^\/git\/commits\/(\w+)$/.exec(m))) return ok({ tree: { sha: commits[r[1]].tree } });
			if ((r = /^\/git\/trees\/(\w+)\?/.exec(m))) return ok({ sha: r[1], tree: Object.entries(trees[r[1]]).map(([p, s]) => ({ path: p, type: 'blob', sha: s })) });
			if ((r = /^\/git\/blobs\/(\w+)$/.exec(m))) return ok({ content: b64(blobs[r[1]]) });
			if (m === '/git/blobs') return ok({ sha: pb(unb(body.content)) });
			if (m === '/git/trees') { const t = { ...trees[body.base_tree] }; body.tree.forEach(x => { t[x.path] = x.sha; }); return ok({ sha: pt(t) }); }
			if (m === '/git/commits') return ok({ sha: pc({ ...body, files: [] }) });
			if (m === '/git/refs/heads/main') { G.ref = body.sha; return ok({}); }
			if ((r = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(m))) { const l = []; let c = r[2]; while (c && c !== r[1]) { l.unshift(c); c = commits[c].parents[0]; } return ok({ commits: l.map(s => ({ sha: s, commit: { message: commits[s].message, author: commits[s].author } })) }); }
			if ((r = /^\/commits\/(\w+)$/.exec(m))) return ok({ files: commits[r[1]].files.map(f => ({ filename: f })) });
			return new Response('{}', { status: 404 });
		};
		G.file = p => new TextDecoder().decode(blobs[trees[commits[G.ref].tree][p]]);
		$('#repoPanel').prop('open', true);
	});
	check('the project tab offers to connect GitHub', await page.$('#ghSave') !== null);
	await page.type('#ghRepo', 'me/ed'); await page.type('#ghToken', 'test-token');
	await page.click('#ghSave');
	await page.waitForSelector('#ghPublish', { timeout: 3000 }).catch(() => {});
	await page.click('#ghPublish');
	await page.waitForFunction(() => document.querySelector('#ghPublish') && !document.querySelector('#ghPublish').disabled && /last published/.test($('#repoPanel').text()), { timeout: 5000 }).catch(() => {});
	const ghPub = await page.evaluate(() => ({ xml: /λούσασθε/.test(_gh.file('phases/transcribe.xml')), readme: _gh.file('README.md'), saved: /last published/.test($('#repoPanel').text()), tokenInProject: JSON.stringify(P).includes('test-token') }));
	check('Publish to GitHub commits the phase files and keeps the repo\'s own README', ghPub.xml && ghPub.readme === "# mine\n" && ghPub.saved && !ghPub.tokenInProject, JSON.stringify(ghPub));
	await page.evaluate(() => _gh.edit('phases/transcribe.xml', t => t.replace('λούσασθε', 'λούεσθε'), 'Ted', 'Fix the imperative'));
	await page.click('#ghCheck');
	await page.waitForSelector('.repo-edit[data-stage="transcribe"]', { timeout: 5000 }).catch(() => {});
	const ghr = await page.evaluate(() => ({ diff: $('.repo-edit[data-stage="transcribe"] .repo-diff .add').text(), who: $('.repo-edit[data-stage="transcribe"]').text() }));
	check('Check GitHub shows a colleague\'s commit with its author and message', /λούεσθε/.test(ghr.diff) && /Ted: “Fix the imperative”/.test(ghr.who), JSON.stringify(ghr).slice(0, 300));
	await page.click('[data-repo-accept="transcribe"]');
	check('accepting a GitHub edit records its author', await page.evaluate(() => { const c = P.phases.transcribe.cycles; return c[c.length - 1].by === 'Ted'; }));
	await page.click('#repoClose').catch(() => {});
	await page.click('#ghForget');
	await page.waitForSelector('#ghSave', { timeout: 3000 }).catch(() => {});
	check('disconnecting removes the repo and token from this browser', await page.$('#ghSave') !== null);
	await page.evaluate(b => { if (window._wasSample) P.sample = window._wasSample; location.hash = b.hash; view = b.view; sideTab = b.side; render(); }, ctx.repoBefore);

	ctx.kicker = await page.evaluate(() => ($('#main .t3-kicker').text() || '').trim());
	const bc = await page.evaluate(() => {
		const keep = { odd: P.phases.odd, tr: P.phases.transcribe, brief: P.briefs.transcribe, v: view };
		P.phases.transcribe = Object.assign({}, keep.tr, { status: 'current', cycles: [] });
		P.phases.odd = { status: 'approved', cycles: [], approved: { WORK: '<schemaSpec ident="t"><moduleRef key="tei"/><moduleRef key="core" include="p lb"/></schemaSpec>' } };
		P.briefs.transcribe = { conventions: ['use <seg>'] };
		view = 'transcribe'; render();
		const shown = $('.brief-conflict code').map(function() { return $(this).text(); }).get();
		$('#reopenSchema').trigger('click');
		const went = view === 'odd' && $('.t3-dialog-msg').length > 0;
		$('.t3-dialog-msg').closest('div,dialog').parent().find('button').filter(function() { return /cancel/i.test($(this).text()); }).first().trigger('click');
		P.phases.odd = keep.odd; P.phases.transcribe = keep.tr; P.briefs.transcribe = keep.brief; view = keep.v; render();
		return { shown, went };
	});
	check('a brief naming a forbidden element is flagged before drafting, with Reopen Schema', bc.shown.includes('seg') && bc.went, JSON.stringify(bc));
	} },
	{ name: 'a shared project opened from GitHub in a second browser, changed there, and offered to the first', run: async (ctx) => {
		const { page, check, browser, PORT } = ctx;
	const blobs = {}, trees = {}, commits = {}; let n = 0, ref;
	const put = async (page2, b64) => { const k = await page2.evaluate(s => T3ED.gitSha(Uint8Array.from(atob(s), c => c.charCodeAt(0))), b64); blobs[k] = b64; return k; };
	trees.t0 = {}; commits.c0 = { tree: 't0', parents: [], message: 'init', author: { name: 'x' } }; ref = 'c0';
	// one repo, held here, served to both browsers
	const hook = async pg => {
		await pg.exposeFunction('_sharedNet', async (method, url, bodyText, auth) => {
			const body = bodyText && JSON.parse(bodyText); let r;
			if ((r = /^https:\/\/raw\.githubusercontent\.com\/me\/shared\/(\w+)\/(.+)$/.exec(url))) return { raw: blobs[trees[commits[r[1]].tree][decodeURIComponent(r[2])]] };
			const m = url.slice('https://api.github.com/repos/me/shared'.length);
			if (method !== 'GET' && auth !== 'Bearer tok') return { status: 401, json: {} };
			if (m === '') return { json: { default_branch: 'main' } };
			if (m === '/git/ref/heads/main') return { json: { object: { sha: ref } } };
			if ((r = /^\/git\/commits\/(\w+)$/.exec(m))) return { json: { tree: { sha: commits[r[1]].tree } } };
			if ((r = /^\/git\/trees\/(\w+)\?/.exec(m))) return { json: { sha: r[1], tree: Object.entries(trees[r[1]]).map(([p, s]) => ({ path: p, type: 'blob', sha: s })) } };
			if ((r = /^\/git\/blobs\/(\w+)$/.exec(m))) return { json: { content: blobs[r[1]] } };
			if (m === '/git/blobs') return { json: { sha: await put(pg, body.content) } };
			if (m === '/git/trees') { const k = 't' + (++n); trees[k] = { ...trees[body.base_tree] }; body.tree.forEach(x => { trees[k][x.path] = x.sha; }); return { json: { sha: k } }; }
			if (m === '/git/commits') { const k = 'c' + (++n), old = trees[commits[body.parents[0]].tree]; commits[k] = { ...body, files: Object.keys(trees[body.tree]).filter(p => old[p] !== trees[body.tree][p]) }; return { json: { sha: k } }; }
			if (m === '/git/refs/heads/main') { ref = body.sha; return { json: {} }; }
			if ((r = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(m))) { const l = []; let c = r[2]; while (c && c !== r[1]) { l.unshift(c); c = commits[c].parents[0]; } return { json: { commits: l.map(s => ({ sha: s, commit: { message: commits[s].message, author: commits[s].author || {} } })) } }; }
			if ((r = /^\/commits\/(\w+)$/.exec(m))) return { json: { files: commits[r[1]].files.map(f => ({ filename: f })) } };
			return { status: 404, json: {} };
		});
		await pg.evaluate(() => {
			const real = window.fetch;
			window.fetch = async (url, init) => {
				if (!/^https:\/\/(api\.github\.com\/repos|raw\.githubusercontent\.com)\/me\/shared/.test(String(url))) return real(url, init);
				const r = await _sharedNet((init && init.method) || 'GET', String(url), init && init.body, init && init.headers && init.headers.Authorization);
				return r.raw != null ? new Response(Uint8Array.from(atob(r.raw), c => c.charCodeAt(0))) : new Response(JSON.stringify(r.json), { status: r.status || 200 });
			};
		});
	};
	const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash, by: localStorage.getItem('thread3-collab-by') }));
	await hook(page);
	const WORK = '<div type="edition" xml:lang="grc"><ab n="1"><lb n="1"/>λούσασθε καθαροὶ</ab></div>';
	const publish = async pg => {
		await pg.evaluate(() => { sideTab = 'project'; renderSide(); $('#repoPanel').prop('open', true); });
		await pg.evaluate(() => Repo.ghPublish());
	};
	await page.evaluate(async W => {
		const p = T3ED.newProject({ witness: 'Shared witness', section: 'f. 1', title: 'Shared edition' }), b = { WORK: W, NOTES: '', STATUS: 'ok' };
		Object.assign(p.phases.transcribe, { status: 'approved', approvedAt: '2026-01-01', approved: b, cycles: [{ n: 1, guidance: '', prompt: 'P', response: 'R', blocks: b, curated: b }] });
		await Store.put(p); await loadProjects(); openProject(p); await Repo.init(p);
		await Repo.ghSave('me/shared', 'main', 'tok');
		window._sharedId = p.id;
	}, WORK);
	await publish(page);
	const ctx2 = await browser.createBrowserContext(), two = await ctx2.newPage();
	await two.setViewport(page.viewport() || { width: 1400, height: 900 });
	two.on('dialog', d => d.accept());
	await two.goto(`http://localhost:${PORT}/modules/edition/index.html?github=me%2Fshared&branch=main`, { waitUntil: 'domcontentloaded' });
	await two.waitForFunction(() => window.SKILL && document.querySelector('#ghOpenAddr') && $('#ghOpenAddr').val(), { timeout: 15000 }).catch(() => {});
	const link = await two.evaluate(() => ({ addr: $('#ghOpenAddr').val(), search: location.search, opened: !!P }));
	check('a colleague\'s link fills in the start screen and waits for a click', link.addr === 'me/shared/tree/main' && !link.search && !link.opened, JSON.stringify(link));
	await hook(two);
	await two.click('#ghOpen');
	await two.waitForFunction(() => window.P && P.item.title === 'Shared edition', { timeout: 8000 }).catch(() => {});
	const got = await two.evaluate(() => ({ title: P && P.item.title, work: P && T3ED.approvedWork(P, 'transcribe'), msg: $('#ghOpenMsg').text() }));
	check('Open from GitHub gives the second browser the project, without a token', got.title === 'Shared edition' && got.work === WORK, JSON.stringify(got));
	await two.evaluate(async () => {
		sideTab = 'project'; renderSide(); await Repo.init(P);
		const ph = P.phases.transcribe, b = { ...ph.approved, WORK: ph.approved.WORK.replace('λούσασθε', 'λούεσθε') };
		ph.cycles.push({ ...ph.cycles[0], n: 2, blocks: b, curated: b, by: 'Ted' }); ph.approved = b; save();
		localStorage.setItem('thread3-collab-by', 'Ted');
		renderSide();
	});
	check('without a token the second browser may check but not publish', await two.evaluate(() => $('#ghPublish').prop('disabled') && !$('#ghCheck').prop('disabled')));
	await two.evaluate(() => { $('#repoPanel').prop('open', true); });
	await two.type('#ghToken', 'tok'); await two.click('#ghSave');
	await two.waitForFunction(() => $('#ghPublish').length && !$('#ghPublish').prop('disabled'), { timeout: 4000 }).catch(() => {});
	await publish(two);
	await page.evaluate(() => Repo.ghCheck());
	const seen = await page.evaluate(() => ({ add: $('.repo-edit[data-stage="transcribe"] .repo-diff .add').text(), who: $('.repo-edit[data-stage="transcribe"]').text(), force: $('[data-repo-accept="transcribe"][data-force]').length }));
	check('the first browser is offered what the second published, by name and without a conflict', /λούεσθε/.test(seen.add) && /Ted/.test(seen.who) && !seen.force, JSON.stringify(seen).slice(0, 300));
	await page.click('[data-repo-accept="transcribe"]');
	check('accepting it credits the colleague', await page.evaluate(() => { const c = P.phases.transcribe.cycles; return c[c.length - 1].by === 'Ted' && /λούεσθε/.test(JSON.stringify(c[c.length - 1].curated)); }));
	await ctx2.close();
	await page.evaluate(async b => {
		await Store.del(window._sharedId); await loadProjects();
		if (b.hash) location.hash = b.hash;
		openProject(projects.filter(p => p.id === b.id)[0] || null); view = b.view; sideTab = b.side; render();
	}, before);
	} },
	{ name: 'the kind of each parallel, chosen in Tools and filtered by readers', run: async (ctx) => {
		const { page, check, browser } = ctx;
	const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
	await page.evaluate(async () => {
		const W = '<div type="parallels"><note target="#Isa.1.1"><ref cRef="Isa 1:18">Isa 1:18</ref> (R1) one.</note>\n<note target="#Isa.1.2" type="parallel" subtype="echo">(R1) two.</note></div>';
		const p = T3ED.newProject({ witness: 'Kinds witness', section: 'f. 1', title: 'Kinds' }), b = { WORK: W, NOTES: '', STATUS: 'ok' };
		p.phases.parallels.status = 'active'; p.phases.parallels.cycles = [{ n: 1, guidance: '', prompt: 'P', response: 'R', blocks: b, curated: { ...b } }]; p.current = 'parallels';
		await Store.put(p); await loadProjects(); openProject(p); view = 'parallels'; render(); window._kindsId = p.id;
	});
	const shown = await page.$$eval('[data-par-kind]', e => e.map(x => x.value + (x.disabled ? ' off' : '')));
	check('Parallels lists each parallel with its kind', JSON.stringify(shown) === '["","echo"]', JSON.stringify(shown));
	await page.select('[data-par-kind="0"]', 'allusion').catch(() => {});
	const set = await page.evaluate(() => ({ w: lastCycle('parallels').curated.WORK, sum: $('#parKinds summary').text(), focus: $(document.activeElement).data('par-kind') }));
	check('choosing a kind writes it into the TEI', /<note target="#Isa.1.1" type="parallel" subtype="allusion">/.test(set.w) && /all 2 classified/.test(set.sum) && set.focus === 0, JSON.stringify(set));
	const html = await page.evaluate(W => T3PUB.html('<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc><p>x</p></sourceDesc></fileDesc></teiHeader><text><body><div type="edition" subtype="normalized" xml:lang="grc"><ab n="v1">α</ab><ab n="v2">β</ab></div>' + W + '</body></text></TEI>', {}), set.w);
	const reader = await browser.newPage(); await reader.setContent(html);
	await reader.select('#t3Kind', 'echo').catch(() => {});
	const vis = () => reader.$$eval('#t3-parallels > *', e => e.filter(x => x.offsetHeight).map(x => x.tagName));
	const one = await vis(); await reader.select('#t3Kind', '').catch(() => {}); const all = await vis();
	check('a reader can show one kind of parallel, and all again', one.join() === 'H3,P' && all.join() === 'H3,P,H3,P', JSON.stringify({ one, all }));
	await reader.close();
	await page.evaluate(async b => {
		await Store.del(window._kindsId); await loadProjects();
		if (b.hash) location.hash = b.hash;
		openProject(projects.filter(p => p.id === b.id)[0] || null); view = b.view; sideTab = b.side; render();
	}, before);
	} },
	{ name: 'editors and assignments', run: async (ctx) => {
		const { page, check, wait } = ctx;
	const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
	await page.evaluate(async () => {
		const p = T3ED.newProject({ witness: 'Team witness', section: 'f. 1', title: 'Team' });
		await Store.put(p); await loadProjects(); openProject(p); view = 'transcribe'; sideTab = 'project'; render(); $('#teamPanel').prop('open', true); window._teamId = p.id;
	});
	check('a project without editors shows no assignment', await page.$('.assigned') === null);
	await page.type('#teamName', 'Ken'); await page.click('#teamSave');
	await page.type('#teamName', 'Ana'); await page.click('#teamSave');
	check('a phase editor needs a phase', await page.$eval('#teamMsg', e => /at least one phase/.test(e.textContent)));
	await page.click('#teamPhases input[value="transcribe"]'); await page.type('#teamGh', '@ana-gh'); await page.click('#teamSave');
	const s = await page.evaluate(() => { const at = $('.assigned').text(); view = 'translate'; render(); return { at, other: $('.assigned').text(), team: P.team.map(m => [m.name, m.role, m.phases.join(), m.github].join('|')) }; });
	check('each phase shows who is responsible for it', s.at === 'Assigned to Ana' && s.other === 'Assigned to Ken' && s.team.join(' ') === 'Ken|corpus|| Ana|phase|transcribe|ana-gh', JSON.stringify(s));
	await page.evaluate(() => { const f = T3ED.toFolder(P), t = JSON.parse(f['team.json']); t.push({ id: 'ted', name: 'Ted', role: 'phase', phases: ['translate'], github: '', orcid: '' }); f['team.json'] = JSON.stringify(t); Repo.review(f, 'the folder'); });
	const offer = await page.$eval('[data-team="1"]', e => e.textContent).catch(() => '');
	await page.click('[data-team-take="1"]').catch(() => {});
	const got = await page.evaluate(() => P.team.map(m => m.name).join() + ' ' + $('.assigned').text());
	check('a colleague\'s assignment is offered and merged', /Ted: added as Phase editor \(Translate\)/.test(offer) && got === 'Ken,Ana,Ted Assigned to Ted', offer + ' / ' + got);
	await page.evaluate(async b => {
		await Store.del(window._teamId); await loadProjects(); $('#repoClose').trigger('click');
		if (b.hash) location.hash = b.hash;
		openProject(projects.filter(p => p.id === b.id)[0] || null); view = b.view; sideTab = b.side; render();
	}, before);
	} },
	{ name: 'a reader suggests a correction on the published page, and the editor accepts it', run: async (ctx) => {
		const { page, check } = ctx;
	const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
	const html = await page.evaluate(async () => {
		const p = T3ED.upgrade(await (await fetch('../../data/sample/marchalianus-p175.json')).json());
		p.id = 'sug-test'; delete p.sample; p.suggestTo = 'me/ed'; window._sugFetch = window.fetch;
		await Store.put(p); await loadProjects(); openProject(p); view = 'entities'; sideTab = 'project'; render();
		return T3PUB.html(T3ED.publication(P).xml, { project: P });
	});
	const pg = await page.browser().newPage(), errs = [];
	pg.on('pageerror', e => errs.push(e.message));
	await pg.setContent(html);
	await pg.evaluate(() => { HTMLAnchorElement.prototype.click = function() { window._url = this.href; }; });
	const n = await pg.$$eval('.col-norm .sug', b => b.length);
	await pg.click('.col-norm .sug');
	const now = await pg.$eval('#sugNow', e => e.value);
	await pg.click('#sugForm button[type=submit]');
	const refused = await pg.$eval('#sugMsg', e => e.textContent);
	await pg.$eval('#sugNew', e => { e.value = e.value.replace('παύσασθε', 'παύσασθαι'); });
	await pg.type('#sugWhy', 'The scribe wrote αι'); await pg.type('#sugName', 'Mary');
	await pg.click('#sugForm button[type=submit]');
	const url = new URL(await pg.evaluate(() => window._url || 'about:blank'));
	await pg.close();
	check('each verse of a published page has a suggestion form that opens a filled-in issue', n > 5 && /παύσασθε/.test(now) && /same as the current/.test(refused) && url.pathname === '/me/ed/issues/new' && !errs.length, JSON.stringify([n, now, refused, url.pathname, errs]));
	await page.evaluate(body => {
		window.fetch = (u, i) => /api\.github\.com\/repos\/me\/ed\/issues/.test(u) ? Promise.resolve(new Response(JSON.stringify([{ number: 3, body, user: { login: 'mary-r' }, created_at: '2026-12-22T00:00:00Z' }]))) : window._sugFetch(u, i);
		$('#sugPanel').prop('open', true);
	}, url.searchParams.get('body') || '');
	await page.click('#sugCheck'); await page.waitForSelector('[data-sug="3"]', { timeout: 5000 }).catch(() => {});
	const card = await page.$eval('#sugList', e => e.textContent);
	await page.click('[data-sug-do="accept"]').catch(() => {});
	const got = await page.evaluate(() => ({ st: P.phases.entities.status, work: /παύσασθαι/.test(P.phases.entities.cycles.at(-1).curated.WORK), done: P.contributions, left: $('[data-sug]').length }));
	check('the suggestion is listed, accepted into the text and credited', /Mary \(@mary-r\)/.test(card) && /The scribe wrote αι/.test(card) && got.st === 'active' && got.work && got.done[0].name === 'Mary' && got.left === 0, card + JSON.stringify(got));
	await page.evaluate(async b => {
		window.fetch = window._sugFetch; await Store.del('sug-test'); await loadProjects();
		if (b.hash) location.hash = b.hash;
		openProject(projects.filter(p => p.id === b.id)[0] || null); view = b.view; sideTab = b.side; render();
	}, before);
	} },
	{ name: 'two editions as one corpus: state, website and a search across both', run: async (ctx) => {
		const { page, check, browser } = ctx;
	const before = await page.evaluate(() => ({ id: P && P.id, view, side: sideTab, hash: location.hash }));
	await page.evaluate(async () => {
		const get = async (id, title) => { const p = T3ED.upgrade(await (await fetch('../../data/sample/marchalianus-p175.json')).json()); p.id = id; p.item.title = title; delete p.sample; return p; };
		const a = await get('corp-a', 'First Isaiah'), b = await get('corp-b', 'Second Isaiah');
		b.phases.entities.approved.WORK = b.phases.entities.approved.WORK.replace('παύσασθε', 'μοναδικόν');
		b.team = [{ id: 'k', name: 'Ken', role: 'corpus', phases: [], github: '', orcid: '' }];
		await Store.put(a); await Store.put(b); await loadProjects(); openProject(null);
	});
	await page.select('#projPick', '__corpus'); await page.waitForSelector('#corpusPick', { timeout: 5000 });
	for (const id of ['corp-a', 'corp-b']) { await page.select('#corpusPick', id); await page.click('#corpusAdd'); await page.waitForSelector(`[data-work="${id}"]`, { timeout: 5000 }); }
	const t = await page.evaluate(() => ({ rows: $('[data-work]').length, cells: $('[data-work="corp-b"] td.cs').length, who: $('[data-work="corp-b"] td.cs-machine').first().attr('title') }));
	check('the corpus page shows every phase of each work, with who is responsible', t.rows === 2 && t.cells === await page.evaluate(() => T3ED.STAGES.length) && /not reviewed\. Ken$/.test(t.who), JSON.stringify(t));
	const site = await page.evaluate(async () => { const r = await Corpus.files(); const g = n => (r.files.find(f => f.name === n) || {}).data; return { index: g('index.html'), search: g('search.html'), names: r.files.map(f => f.name) }; });
	const pg = await browser.newPage(), errs = [];
	pg.on('pageerror', e => errs.push(e.message));
	await pg.setContent(site.index);
	const works = await pg.$$eval('li h2 a', a => a.map(x => x.getAttribute('href')));
	await pg.setContent(site.search);
	const find = q => pg.evaluate(q => { document.getElementById('q').value = q; document.getElementById('q').dispatchEvent(new Event('input')); return [...document.querySelectorAll('#hits a')].map(a => a.textContent + ' ' + a.getAttribute('href')); }, q);
	const both = await find('πονηριας'), one = await find('μοναδικον');
	await pg.select('#work', 'First Isaiah'); const chosen = await find('πονηριας');
	await pg.close();
	check('one page lists both works and one search covers both', works.join() === 'works/first-isaiah/index.html,works/second-isaiah/index.html' && works.every(w => site.names.includes(w)) && both.length === 2 && one.join() === 'Second Isaiah, Isa.1.16b works/second-isaiah/index.html#vIsa.1.16b' && chosen.length === 1 && !errs.length, JSON.stringify({ works, both, one, chosen, errs }));
	await page.click('[data-work="corp-a"] [data-corpus-open]');
	check('a work opens from the corpus page', await page.evaluate(() => P && P.id === 'corp-a'));
	await page.evaluate(async b => {
		await Corpus.show(); await Corpus.remove('corp-a'); await Corpus.remove('corp-b'); Corpus.off();
		await Store.del('corp-a'); await Store.del('corp-b'); await loadProjects();
		if (b.hash) location.hash = b.hash;
		openProject(projects.filter(p => p.id === b.id)[0] || null); view = b.view; sideTab = b.side; render();
	}, before);
	} },
];
