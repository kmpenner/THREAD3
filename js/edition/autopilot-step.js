/*
	edition/autopilot-step.js - Autopilot one step at a time, for an agent. The page's runAutopilot is one promise
	chain; an agent instead asks what to do next, does it (drafts in task
	folders, finds material), and reports back, perhaps in another session.
	So the run's state lives in the project, in project.autopilot:

	  { mode: 'autopilot'|'interactive', by, why, at, switches: [...],
	    run, redrafts, stage, attempt, refilled, pending, step }

	step is the action handed out and not yet answered. The decisions are the
	page's own (autopilot.js, E.autopilotRules), so both Autopilots approve,
	redraft, fill and stop alike. The agent drops to interactive by itself
	at the redraft limit, when the pilot page fails the gate, when a phase has
	only overview images, or when approval fails; it never approves in
	interactive mode. Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function R() { return E.autopilotRules; }
	function now() { return new Date().toISOString(); }
	function nextStage(s) { var i = E.STAGES.indexOf(s); return i >= 0 && i + 1 < E.STAGES.length ? E.STAGES[i + 1] : null; }
	function lastCyc(project, s) { var c = project.phases[s].cycles; return c[c.length - 1]; }
	function runOf(project) {
		var ap = project.autopilot, runs = project.autopilotRuns || [];
		return runs.filter(function(r) { return ap && r.id === ap.run; })[0] || null;
	}
	function recOf(run, s) {
		var recs = run.phases.filter(function(p) { return p.stage === s && !p.kept && !p.skipped; });
		return recs[recs.length - 1];
	}

	function autopilotSwitch(project, mode, by, why) {
		var ap = project.autopilot;
		if (!ap) throw new Error('Autopilot has not been started');
		if (mode !== 'autopilot' && mode !== 'interactive') throw new Error('mode is autopilot or interactive');
		ap.mode = mode; ap.by = by || 'editor'; ap.why = why || ''; ap.at = now();
		(ap.switches = ap.switches || []).push({ mode: mode, by: ap.by, why: ap.why, at: ap.at });
		return ap;
	}

	/*
		o: { from (stage), redrafts, by, why, harness, model }. A new run; an
		earlier run's state is replaced.
	*/
	function autopilotStart(project, o) {
		o = o || {};
		var max = o.redrafts != null ? +o.redrafts : 3;
		if (o.from && E.STAGES.indexOf(o.from) < 0) throw new Error('no stage "' + o.from + '"');
		project.autopilotLog = project.autopilotLog || [];
		project.autopilotRuns = project.autopilotRuns || [];
		var run = { id: 'AP' + Date.now().toString(36), model: o.model || '', harness: o.harness || '', agent: true, started: now(), cap: null, redrafts: max,
			phases: [], stoppedAt: null, reason: '', spent: 0 };
		project.autopilotRuns.push(run);
		var switches = project.autopilot && project.autopilot.switches || [];
		project.autopilot = { mode: 'interactive', switches: switches, run: run.id, redrafts: max, stage: o.from || E.STAGES[0],
			attempt: 0, refilled: false, pending: null, step: null };
		autopilotSwitch(project, 'autopilot', o.by || 'editor', o.why || 'started');
		return run;
	}

	function stopRun(project, s, why) {
		var run = runOf(project), ap = project.autopilot;
		if (run) { run.stoppedAt = s; run.reason = why; run.ended = now(); }
		ap.step = null;
		autopilotSwitch(project, 'interactive', 'autopilot', why);
		return { do: 'stop', mode: 'interactive', stage: s, why: why };
	}

	/*
		The next action: { do: 'pilot', stage, page: {id, file} } |
		{ do: 'draft', stage, guidance, previous } | { do: 'fill', stage,
		requests: [{id, need}] } | { do: 'stop', mode, why, done? }. Asking again
		before answering gives the same action.
	*/
	function autopilotNext(project) {
		var ap = project.autopilot;
		if (!ap) return { do: 'stop', mode: 'interactive', why: 'Autopilot has not been started.' };
		if (ap.mode !== 'autopilot') return { do: 'stop', mode: 'interactive', why: ap.why || 'interactive mode' };
		if (ap.step) return ap.step;
		var run = runOf(project);
		if (!run) return stopRun(project, ap.stage, 'The run record is missing; start Autopilot again.');
		while (ap.stage) {
			var s = ap.stage, ph = project.phases[s];
			if (!ph) { ap.stage = nextStage(s); continue; }
			if (R().humanApproved(project, s)) { var f0 = R().editorFaults(project, s); run.phases.push(project.phases[s].status === 'skipped' ? { stage: s, kept: true, skipped: true } : f0.length ? { stage: s, kept: true, faults: f0 } : { stage: s, kept: true }); ap.stage = nextStage(s); continue; }
			if (R().keepStale(project, s)) { run.phases.push({ stage: s, kept: true, rechecked: true }); ap.stage = nextStage(s); continue; }
			var thin = R().overviewOnly(project, s);
			if (thin) { run.phases.push({ stage: s, skipped: true }); return stopRun(project, s, thin); }
			var rec = { stage: s, drafts: 0, redrafts: 0, warnings: [], filled: [], declined: [], decisions: [] };
			run.phases.push(rec);
			ap.attempt = 0; ap.refilled = false; ap.pending = null;
			var page = R().PILOT_STAGES.indexOf(s) >= 0 ? E.pilotPage(project, s) : null;
			if (page) {
				rec.pilot = { page: page.id + '/' + page.file, tries: [] };
				return ap.step = { do: 'pilot', stage: s, page: { id: page.id, file: page.file } };
			}
			return ap.step = { do: 'draft', stage: s, guidance: R().reopenGuidance(project, s), previous: false };
		}
		run.ended = now();
		ap.step = null;
		var why = 'Autopilot finished: every stage is approved. Stages it approved are marked unreviewed for the editor.' + R().faultsWhy(run, project);
		autopilotSwitch(project, 'interactive', 'autopilot', why);
		return { do: 'stop', mode: 'interactive', why: why, done: true };
	}

	// the page a pilot action names, as E.pages gives it
	function pilotPageOf(project, step) {
		return (E.pages(project, step.stage) || []).filter(function(p) { return p.id === step.page.id && p.file === step.page.file; })[0] || null;
	}

	function expect(project, kind) {
		var ap = project.autopilot;
		if (!ap || ap.mode !== 'autopilot') throw new Error('not on Autopilot');
		if (!ap.step || ap.step.do !== kind) throw new Error('Autopilot is not waiting for a ' + kind + (ap.step ? ' (it waits for a ' + ap.step.do + ' of ' + ap.step.stage + ')' : ''));
		return ap.step;
	}

	// r: { text, model }: the pilot page's reply. A page that fails the gate ends the run.
	function applyPilot(project, r) {
		var step = expect(project, 'pilot'), s = step.stage, run = runOf(project), rec = recOf(run, s), ap = project.autopilot;
		var g = E.pilotGate(project, s, r && r.text), model = r && r.model || run.model || '';
		rec.pilot.tries.push({ model: model, ok: g.ok, reasons: g.reasons, unsure: g.unsure });
		project.autopilotLog.push({ run: run.id, phase: s, kind: 'pilot', model: model, time: now(), page: rec.pilot.page,
			errors: g.reasons.map(function(x) { return { code: R().PILOT_CODE, level: 'error', msg: x, at: null }; }), outcome: g.ok ? 'chosen' : 'failed' });
		if (!g.ok) return stopRun(project, s, 'The pilot page (' + rec.pilot.page + ') did not pass: ' + g.reasons.join('; '));
		rec.pilot.model = model;
		return ap.step = { do: 'draft', stage: s, guidance: R().reopenGuidance(project, s), previous: false };
	}

	/*
		After the draft is recorded as the phase's newest cycle (cli ingest):
		repairs, checks, then fill or judge. validate(stage) -> Promise, if
		given, is the TEI P5 validation the page runs before Approve; the
		result is then a promise too.
	*/
	function applyDraft(project, validate) {
		var step = expect(project, 'draft'), s = step.stage, rec = recOf(runOf(project), s);
		var cyc = lastCyc(project, s);
		if (!cyc || !cyc.response) throw new Error('no draft of ' + s + ' recorded yet');
		rec.drafts++;
		R().repairDraft(project, cyc, rec);
		if (!validate) return afterChecks(project, s, cyc);
		return Promise.resolve(validate(s)).catch(function() { return null; }).then(function() { return afterChecks(project, s, cyc); });
	}
	function afterChecks(project, s, cyc) {
		var rec = recOf(runOf(project), s), ap = project.autopilot;
		var checks = cyc.checks = E.check(project, s, cyc.curated);
		if (ap.pending != null) { var pe = project.autopilotLog[ap.pending]; if (pe) pe.outcome = R().outcome(pe, checks); ap.pending = null; }
		var open = (project.requests || []).filter(function(r) { return r.stage === s && r.status === 'open'; });
		if (open.length && !ap.refilled) {
			ap.refilled = true;
			return ap.step = { do: 'fill', stage: s, requests: open.map(function(r) { return { id: r.id, need: r.need }; }) };
		}
		open.forEach(function(r) { R().declineRequest(r, rec, false, ''); });
		return judge(project, s, cyc, checks);
	}

	/*
		After the agent has added what it could find (cli material --request Qn
		--found-by agent); r: { declined: { Qn: why } }. What is still open is
		declined; if anything was found, the phase is redrafted once with it.
	*/
	function applyFill(project, r) {
		var step = expect(project, 'fill'), s = step.stage, run = runOf(project), rec = recOf(run, s), ap = project.autopilot;
		var why = r && r.declined || {}, mats = {};
		(project.materials || []).forEach(function(m) { mats[m.id] = m; });
		step.requests.forEach(function(q) {
			var req = (project.requests || []).filter(function(x) { return x.id === q.id; })[0];
			if (!req) return;
			if (req.status === 'fulfilled' && req.material) {
				var m = mats[req.material] || {};
				if (!req.reply) req.reply = 'Supplied by the agent from ' + (m.provenance || 'an open source') + '.';
				rec.filled.push({ id: req.id, need: req.need, source: m.provenance || '', material: req.material });
			} else if (req.status === 'open') {
				R().declineRequest(req, rec, false, why[req.id] || '');
				if (why[req.id]) req.reply = R().DECLINE + ' (' + why[req.id] + ')';
			}
		});
		if (rec.filled.length) return ap.step = { do: 'draft', stage: s, guidance: R().materialGuidance(rec.filled), previous: true };
		var cyc = lastCyc(project, s);
		return judge(project, s, cyc, cyc.checks || E.check(project, s, cyc.curated));
	}

	function judge(project, s, cyc, checks) {
		var run = runOf(project), rec = recOf(run, s), ap = project.autopilot;
		var model = cyc.model || run.model || '';
		checks = R().setAsidePlanChanges(cyc, checks, rec);
		var errs = R().errorsOf(checks);
		if (!errs.length) {
			try { R().approveRecorded(project, s, cyc, rec, model); }
			catch (e) { rec.error = e.message; return stopRun(project, s, 'Could not approve ' + s + ': ' + e.message); }
			ap.step = null; ap.stage = nextStage(s);
			return autopilotNext(project);
		}
		var entry = R().logEntry({ run: run.id, phase: s, attempt: ap.attempt + 1, model: model, cycle: cyc, checks: checks });
		project.autopilotLog.push(entry);
		if (ap.attempt >= ap.redrafts) { entry.outcome = 'gave_up'; return stopRun(project, s, R().gaveUpWhy(errs, ap.redrafts)); }
		ap.attempt++; rec.redrafts++;
		entry.guidance = E.redraftGuidance(checks, cyc.curated && cyc.curated.WORK || '');
		ap.pending = project.autopilotLog.length - 1;
		return ap.step = { do: 'draft', stage: s, guidance: entry.guidance, previous: true };
	}

	function autopilotStatus(project) {
		var ap = project.autopilot;
		if (!ap) return { mode: 'interactive', why: 'Autopilot has not been started.', step: null };
		var run = runOf(project);
		return { mode: ap.mode, by: ap.by, why: ap.why, at: ap.at, stage: ap.stage, attempt: ap.attempt, redrafts: ap.redrafts, step: ap.step,
			run: run ? { id: run.id, started: run.started, ended: run.ended || null, stoppedAt: run.stoppedAt, reason: run.reason,
				phases: run.phases.map(function(p) { return { stage: p.stage, kept: !!p.kept, rechecked: !!p.rechecked, faults: p.faults || [], skipped: !!p.skipped, approved: !!p.approved, drafts: p.drafts || 0, redrafts: p.redrafts || 0 }; }) } : null };
	}

	E.autopilotStart = autopilotStart; E.autopilotSwitch = autopilotSwitch; E.autopilotNext = autopilotNext;
	E.autopilotApplyPilot = applyPilot; E.autopilotApplyDraft = applyDraft; E.autopilotApplyFill = applyFill;
	E.autopilotStatus = autopilotStatus; E.autopilotPilotPage = pilotPageOf;
})((typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {})));
