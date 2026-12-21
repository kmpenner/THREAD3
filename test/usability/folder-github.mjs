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
];
