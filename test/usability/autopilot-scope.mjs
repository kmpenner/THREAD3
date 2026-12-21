/*
 * test/usability/autopilot-scope.mjs - Autopilot stub run, scope toggles, model-list warning.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'Autopilot with a stub model', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// Autopilot with a stub model: reopen Translate, run, machine-approve, then a human approval converts it
	await page.evaluate(() => openProject(null));
	await page.evaluate(() => openSample());
	await page.waitForFunction(() => window.P && P.sample, { timeout: 15000 });
	await wait(500);
	const ap = await page.evaluate(async () => {
		// the sample's other phases are Autopilot-approved; mark them reviewed so that
		// converting Translate alone is what clears the unreviewed state at the end
		Object.values(P.phases).forEach(ph => { if (ph.approvedBy === 'autopilot') ph.approvedBy = 'test-editor'; });
		const good = Object.assign({}, P.phases.translate.approved);
		delete P.phases.translate.approved; P.phases.translate.status = 'open';
		if (P.phases.publish) P.phases.publish.status = 'skipped';
		T3LLM.ready = () => true;
		window.draft = (s, g) => new Promise(function(res) { setTimeout(function() {
			const c = T3ED.startCycle(P, s, g || '');
			T3ED.receiveDraft(P, s, c, Object.keys(good).map(k => '=== ' + k + ' ===\n' + good[k]).join('\n\n'), { model: 'stub/model', usage: { cost: 0.01 } });
			res();
		}, 400); });
		view = 'orient'; history.replaceState(null, '', '#orient');
		sideTab = 'project'; render();
		const panel = !!document.querySelector('#apBox #apStart');
		document.querySelector('#apFrom').value = 'translate';
		document.querySelector('#apStart').click();
		let saw = {};
		for (let i = 0; i < 100 && Autopilot.running(); i++) { const cur = Autopilot.current(); if (cur) saw = { cur, view, lock: Autopilot.lockFor(cur) }; await new Promise(r => setTimeout(r, 100)); }
		render();
		const machine = T3ED.isMachineApproved(P, 'translate'), rail = !!document.querySelector('.phases .approved.machine'),
			unreviewed = T3ED.isUnreviewed(P), report = !!document.querySelector('.ap-report');
		const followed = saw.cur === 'translate' && saw.view === 'translate', lockDuring = !!saw.lock,
			finalView = view, lockAfter = Autopilot.lockFor('translate'),
			railNowAfter = [...document.querySelectorAll('.phases .mach-flag')].some(e => e.textContent.includes('Autopilot now'));
		T3ED.approve(P, 'translate'); render();
		return { panel, machine, rail, unreviewed, report, followed, lockDuring, finalView, lockAfter, railNowAfter, after: T3ED.isUnreviewed(P), railAfter: !!document.querySelector('.phases .approved.machine') };
	});
	check('Autopilot: the panel runs a stub model and machine-approves Translate', ap.panel && ap.machine && ap.rail && ap.unreviewed && ap.report, JSON.stringify(ap));
	check('Autopilot: the page follows the working phase and locks it while Autopilot owns it', ap.followed && ap.lockDuring && ap.finalView === 'translate' && ap.lockAfter === '' && !ap.railNowAfter, JSON.stringify(ap));
	check('Autopilot: a human approval converts the phase and clears unreviewed', !ap.after && !ap.railAfter, JSON.stringify(ap));
	} },
	{ name: 'the Project panels scope list toggles a phase off and back on; the model list warns about an unlisted model', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the Project panel's scope list toggles a phase off and back on; the model list warns about an unlisted model
	const scopeCheck = await page.evaluate(async () => {
		sideTab = 'project'; render();
		const boxes = [...document.querySelectorAll('#scopeBox .scopePhase')];
		const box = boxes.find(b => !b.disabled);
		const wasChecked = box.checked, stage = box.value, before = P.phases[stage].status;
		box.click();
		await new Promise(r => setTimeout(r, 50));
		const toggled = P.phases[stage].status;
		const el2 = document.querySelector('#scopeBox .scopePhase[value="' + stage + '"]');
		if (el2 && !el2.disabled) el2.click();
		await new Promise(r => setTimeout(r, 50));
		const restored = P.phases[stage].status;
		sideTab = 'model'; render();
		T3LLM.listModels = async () => [{ id: 'someone/else', vision: false }];
		if (document.querySelector('#sEndpoint')) document.querySelector('#sEndpoint').value = 'https://example.org/v1';
		if (document.querySelector('#sKey')) document.querySelector('#sKey').value = 'sk-test';
		if (document.querySelector('#sModel')) document.querySelector('#sModel').value = 'not/listed-model';
		fetchModelList(true);
		await new Promise(r => setTimeout(r, 100));
		const memberWarn = (document.querySelector('#modelListStatus') || {}).textContent || '';
		return { count: boxes.length, stage, wasChecked, before, toggled, restored, memberWarn };
	});
	check('Scope: the Project panel lists the optional phases and toggles one off and back', scopeCheck.count > 0 && ((scopeCheck.wasChecked && scopeCheck.toggled === 'skipped') || (!scopeCheck.wasChecked && scopeCheck.toggled !== 'skipped')) && scopeCheck.restored === scopeCheck.before, JSON.stringify(scopeCheck));
	check('Model list: a selected model the endpoint does not list is flagged', /not in this endpoint/.test(scopeCheck.memberWarn), JSON.stringify(scopeCheck.memberWarn));
	} },
];
