/*
	edition/autopilot.js - Autopilot: a whole edition with no human in the
	loop. The loop itself (runAutopilot) is here, with
	the model call, request filling and stop signal passed in, so node tests
	can run it with a stub model. Machine approvals use the normal approve()
	and are then marked approvedBy 'autopilot'; a human approval clears the
	mark. Every redraft is logged with the checks that caused it
	(project.autopilotLog), to improve prompts and code.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approve = late('approve'), check = late('check'), isStale = late('isStale'), modelFor = late('modelFor'), tierLadder = late('tierLadder'), nextTierModel = late('nextTierModel');

	var DECLINE = 'No curator available; work from what you have.';
	var EXCERPT_MAX = 2000;

	// warnings Autopilot treats as errors: a pointer to nothing, or an element or value the schema cannot hold, ships broken
	var STRICT = { dangling: 1, odd_elements: 1, odd_missing: 1, odd_required: 1, ink_lines_far: 1 };
	function errorsOf(checks) { return (checks || []).filter(function(c) { return c.level === 'error' || (c.level === 'warn' && STRICT[c.code]); }); }

	// the guidance sent with a redraft: the error checks, one per line
	// where a check points: its own line, or the first `at` entry that has one
	function lineOf(c, text) {
		var n = +c.line || 0, at = (c.at || []).filter(function(a) { return a && (a.line || a.find); });
		if (!n && at.length) n = +at[0].line || 0;
		// the parser's own line number comes before a search for the quoted text, which may also stand elsewhere (a note quoting a line)
		var said = !n && /\bon line (\d+)\b/.exec(c.msg || '');
		if (said && text && +said[1] <= String(text).split('\n').length) n = +said[1];
		var find = c.find || (at[0] && at[0].find);
		if (!n && find && text) { var i = String(text).indexOf(find); if (i >= 0) n = String(text).slice(0, i).split('\n').length; }
		return n;
	}
	function linesOf(c) { return (c.at || []).filter(function(a) { return a && a.line; }).map(function(a) { return +a.line; }); }

	// the guidance sent with a redraft: the error checks, one per line, each quoting the draft line it is about
	function redraftGuidance(checks, text) {
		var errs = errorsOf(checks), lines = String(text || '').split('\n');
		if (!errs.length) return '';
		return 'Fix these problems the checks found in your last draft. Change only the lines cited and leave everything else as it was:\n'
			+ errs.map(function(c) {
				var ns = linesOf(c); if (!ns.length) { var n = lineOf(c, text); if (n) ns = [n]; }
				var quote = ns.slice(0, 4).filter(function(n) { return lines[n - 1]; }).map(function(n) {
					var l = lines[n - 1].trim(); return '\n    line ' + n + ': ' + (l.length > 200 ? l.slice(0, 197) + '…' : l);
				}).join('');
				return '- ' + (c.code ? '[' + c.code + '] ' : '') + c.msg + (quote || (ns[0] ? ' (line ' + ns[0] + ')' : ''));
			}).join('\n');
	}

	// the lines around each error, capped at ~2 KB: enough to see the failure, not the whole draft
	function excerpt(text, checks) {
		text = String(text || '');
		var lines = text.split('\n'), keep = {};
		errorsOf(checks).forEach(function(c) {
			var ns = linesOf(c); if (!ns.length) ns = [lineOf(c, text)];
			ns.forEach(function(n) { if (n) for (var k = Math.max(1, n - 2); k <= Math.min(lines.length, n + 2); k++) keep[k] = true; });
		});
		var nums = Object.keys(keep).map(Number).sort(function(a, b) { return a - b; });
		var out = nums.length
			? nums.map(function(n, i) { return (i && nums[i - 1] !== n - 1 ? '…\n' : '') + n + ': ' + lines[n - 1]; }).join('\n')
			: text.slice(0, EXCERPT_MAX);
		return out.length > EXCERPT_MAX ? out.slice(0, EXCERPT_MAX) + '…' : out;
	}

	/*
		A page phase needs pages. When every image it would draft from is a
		contact sheet, a set of thumbnails or an overview, no line can be counted
		or read, and redrafting only spends money: stop and say what is missing.
	*/
	function overviewOnly(project, s) {
		if (E.PAGE_STAGES.indexOf(s) < 0 || !E.pages) return '';
		var pg = E.pages(project, s);
		if (!pg.length) return '';
		var mats = {}; (project.materials || []).forEach(function(m) { mats[m.id] = m; });
		var thin = pg.filter(function(p) { return E.isOverview(mats[p.id], p.file); });
		if (thin.length < pg.length) return '';
		return 'Only an overview image is available for ' + s + ' (' + thin.map(function(p) { return p.id + '/' + p.file; }).slice(0, 3).join(', ')
			+ '): no page can be read from it. Add full-size images of the pages, then run Autopilot again from ' + s + '.';
	}

	function logEntry(o) {
		var cyc = o.cycle || {};
		return {
			run: o.run, phase: o.phase, attempt: o.attempt, model: cyc.model || o.model || '',
			time: new Date().toISOString(), cost: cyc.usage && cyc.usage.cost != null ? +cyc.usage.cost : null,
			errors: errorsOf(o.checks).map(function(c) { return { code: c.code || '', level: c.level, msg: c.msg, at: linesOf(c).length ? linesOf(c) : c.line || c.find || c.where || null }; }),
			excerpt: excerpt(cyc.curated && cyc.curated.WORK || cyc.response || '', o.checks),
			guidance: o.guidance || '',
			outcome: o.outcome || null
		};
	}

	// after the next check: did the redraft fix what the entry logged?
	function outcome(entry, checks) {
		var before = entry.errors.map(function(e) { return e.code; }), after = errorsOf(checks).map(function(c) { return c.code || ''; });
		if (!after.length) return 'fixed';
		if (after.some(function(c) { return before.indexOf(c) < 0; })) return 'new errors';
		return 'persisted';
	}

	// by phase and check code: how often each failure caused a redraft, and how often the redraft fixed it
	function logSummary(log) {
		var rows = {};
		(log || []).forEach(function(e) {
			(e.errors.length ? e.errors : [{ code: '' }]).forEach(function(er) {
				var k = e.phase + '|' + er.code;
				var r = rows[k] = rows[k] || { phase: e.phase, code: er.code, count: 0, fixed: 0, gaveUp: 0 };
				r.count++;
				if (e.outcome === 'fixed') r.fixed++;
				if (e.outcome === 'gave_up') r.gaveUp++;
			});
		});
		return Object.keys(rows).map(function(k) { var r = rows[k]; r.fixRate = r.count ? r.fixed / r.count : 0; return r; })
			.sort(function(a, b) { return b.count - a.count; });
	}

	function toJSONL(log) { return (log || []).map(function(e) { return JSON.stringify(e); }).join('\n') + ((log || []).length ? '\n' : ''); }

	/*
		Warnings only an editor can settle: two readings of the page that share
		almost no text mean that one of them is invented, and a redraft of this
		phase cannot say which. Autopilot stops here instead of ticking them.
	*/
	var EDITOR_ONLY = { blind_divergent: 1 };
	function needsEditor(checks) { return (checks || []).filter(function(c) { return c.level === 'warn' && EDITOR_ONLY[c.code]; }); }

	// the normal approval, then marked as the machine's. Warnings outside STRICT are acknowledged, and listed in the report.
	function machineApprove(project, stage, model) {
		// Review is the editor's reading of the whole edition: Autopilot may draft it, never approve it
		if (stage === 'review') throw new Error('Review is the editor’s to approve: read the findings, settle each, and approve it yourself.');
		var ph = project.phases[stage], cyc = ph.cycles[ph.cycles.length - 1];
		var checks = check(project, stage, cyc.curated), open = needsEditor(checks);
		if (open.length) throw new Error('an editor must decide. ' + open.map(function(c) { return c.msg; }).join(' '));
		var sheet = E.approvalSheet(project, stage, checks, cyc.acks);
		var warns = sheet.warnings || [];
		cyc.acks = cyc.acks || {};
		warns.forEach(function(w) { cyc.acks[w.key] = true; });
		approve(project, stage);
		ph.approvedBy = 'autopilot';
		ph.approvedModel = model || cyc.model || '';
		cyc.autopilot = ph.approvedModel || 'autopilot';
		return warns;
	}

	function isMachineApproved(project, stage) { var ph = project.phases[stage]; return !!(ph && ph.status === 'approved' && ph.approvedBy === 'autopilot'); }
	function isUnreviewed(project) { return E.STAGES.some(function(s) { return isMachineApproved(project, s); }); }
	function humanApproved(project, stage) { var ph = project.phases[stage]; return !!(ph && (ph.status === 'approved' || ph.status === 'skipped') && ph.approvedBy !== 'autopilot' && !isStale(project, stage)); }

	/*
		A stage left stale by an earlier change (a schema redrafted, say) whose
		approved text still passes every check, STRICT warnings included, is
		kept as approved: its basis is brought up to date and nothing is
		redrafted, so an editor's own transcription is not replaced by a fresh
		draft. Returns true when it was kept.
	*/
	// tei_pending only says the validator has not run: a kept stage is validated when approved again, so it does not force a redraft
	// a quote no longer in the transcription means the stage was written against an older one: a stale stage with it is redrafted
	function faultsOf(project, stage, text, stale) { return check(project, stage, text).filter(function(c) { return (errorsOf([c]).length || (stale && c.level === 'warn' && c.code === 'quote_untraced')) && c.code !== 'tei_pending'; }); }
	function keepStale(project, stage) {
		var ph = project.phases[stage];
		if (!ph || ph.status !== 'approved' || !ph.approved) return false;
		// Reread exists to check Transcribe: a Reread approved before Transcribe's current text, or rechecked against it, checks nothing, so it is redrafted (Armenicus trial, 2026-12)
		var tr = project.phases.transcribe;
		if (stage === 'reread' && tr && tr.approvedAt && (ph.rechecked || (ph.basis || {}).transcribe !== tr.approvedAt || String(ph.approvedAt || '') < String(tr.approvedAt))) return false;
		// a stage Autopilot approved earlier that is still current and passes is kept too, not drafted afresh
		if (!isStale(project, stage)) return ph.approvedBy === 'autopilot' && !faultsOf(project, stage, ph.approved).length && !needsEditor(check(project, stage, ph.approved)).length;
		if (faultsOf(project, stage, ph.approved, true).length) return false;
		var i = E.STAGES.indexOf(stage), basis = {};
		E.STAGES.slice(0, i).forEach(function(s) { var p = project.phases[s]; basis[s] = p && (p.status === 'approved' || p.status === 'skipped') ? (p.approvedAt || 'legacy') : null; });
		ph.basis = basis; delete ph.stale;
		ph.rechecked = { by: 'autopilot', at: new Date().toISOString() };
		return true;
	}

	/*
		The rules both Autopilots follow, the page's (runAutopilot) and an
		agent's (autopilot-step.js), so they decide alike.
	*/
	// attributes TEI does not have, and markup written in notes' prose, are repaired here, not sent back to the model to fix
	function repairDraft(project, cyc, rec) {
		if (cyc.curated && cyc.curated.WORK && E.escapeNoteMarkup) {
			var esc = E.escapeNoteMarkup(cyc.curated.WORK);
			if (esc.fixed) { cyc.curated.WORK = esc.work; rec.repairs = (rec.repairs || []).concat([esc.fixed + ' note' + (esc.fixed > 1 ? 's' : '') + ' naming tags in prose: markup written as text']); }
		}
		if (cyc.curated && cyc.curated.WORK && E.repairAttributes) {
			var fixed = E.repairAttributes(cyc.curated.WORK, project);
			if (fixed.removed.length) { cyc.curated.WORK = fixed.work; rec.repairs = (rec.repairs || []).concat(fixed.removed); }
		}
	}
	function declineRequest(r, rec, blocked, source) {
		r.status = 'declined'; r.reply = DECLINE;
		rec.declined.push({ id: r.id, need: r.need, blocked: !!blocked, source: source || '' });
	}
	function materialGuidance(filled) {
		return 'Material you asked for has been added: ' + filled.map(function(f) { return f.material + ' (' + f.need + ')'; }).join('; ') + '. Use it.';
	}
	// PLAN CHANGES only advises; a bad one is set aside rather than redrafting (and re-reading) the whole phase
	function setAsidePlanChanges(cyc, checks, rec) {
		var errs = errorsOf(checks);
		var planOnly = errs.length && errs.every(function(c) { return (c.code === 'json' || c.code === 'shape') && /^PLAN CHANGES\b/.test(c.msg || ''); });
		if (!planOnly || !cyc.curated) return checks;
		rec.decisions.push({ block: 'PLAN CHANGES', text: 'Set aside, not JSON: ' + String(cyc.curated['PLAN CHANGES'] || '').trim().slice(0, 2000) });
		delete cyc.curated['PLAN CHANGES'];
		return checks.filter(function(c) { return errs.indexOf(c) < 0; });
	}
	// machine approval, with its warnings and the model's decisions put on the phase's record; throws if approval fails
	function approveRecorded(project, s, cyc, rec, model) {
		rec.warnings = machineApprove(project, s, model).map(function(w) { return { code: w.code, msg: w.msg }; });
		var b = cyc.curated || {};
		['PLAN CHANGES', 'DECISIONS'].forEach(function(k) { if (b[k] && b[k].trim()) rec.decisions.push({ block: k, text: b[k].trim().slice(0, 2000) }); });
		rec.approved = true;
	}
	function gaveUpWhy(errs, maxRedrafts) {
		return errs.length + ' error' + (errs.length > 1 ? 's' : '') + ' still after ' + maxRedrafts + ' redrafts; left as a draft for an editor.';
	}

	/*
		The unreviewed marks on a published edition: revisionDesc status,
		a publicationStmt note, and a respStmt naming the model. String-based.
	*/
	function markUnreviewed(x, project) {
		if (!isUnreviewed(project)) return x;
		var models = E.STAGES.filter(function(s) { return isMachineApproved(project, s); }).map(function(s) { return project.phases[s].approvedModel; })
			.filter(function(m, i, a) { return m && a.indexOf(m) === i; });
		var esc = late('xmlEsc'), model = models.join(', ') || 'a language model';
		var when = (project.autopilotRuns && project.autopilotRuns.length ? project.autopilotRuns[project.autopilotRuns.length - 1].started : new Date().toISOString()).slice(0, 10);
		var note = '<p>Produced by Autopilot with ' + esc(model) + ' on ' + when + '; not reviewed by an editor.</p>';
		if (/<revisionDesc\b/.test(x)) x = x.replace(/<revisionDesc\b([^>]*)>/, function(m, a) { return '<revisionDesc' + a.replace(/\sstatus="[^"]*"/, '') + ' status="unreviewed">'; });
		else x = x.replace(/<\/teiHeader>/, '<revisionDesc status="unreviewed"><change>' + esc('Machine edition: ' + note.replace(/<[^>]+>/g, '')) + '</change></revisionDesc></teiHeader>');
		if (/<publicationStmt\b[^>]*\/>/.test(x)) x = x.replace(/<publicationStmt\b([^>]*)\/>/, '<publicationStmt$1>' + note + '</publicationStmt>');
		else if (/<\/publicationStmt>/.test(x)) x = x.replace(/<\/publicationStmt>/, note + '</publicationStmt>');
		var resp = '<respStmt xml:id="autopilot"><resp>Machine edition, not reviewed</resp><name type="software">' + esc(model) + ' (THREAD3 Autopilot)</name></respStmt>';
		if (/<\/titleStmt>/.test(x)) x = x.replace(/<\/titleStmt>/, resp + '</titleStmt>');
		// each machine-approved phase's change is attributed to Autopilot
		x = x.replace(/<change\b([^>]*)\bn="([^"]+)"([^>]*)>/g, function(m, a, n, b) {
			return isMachineApproved(project, n) && !/\swho=/.test(a + b) ? '<change' + a + 'n="' + n + '"' + b + ' who="#autopilot">' : m;
		});
		return x;
	}

	/*
		The model ladder: for a page-by-page reading phase, one pilot page is
		drafted with the cheapest model first, and a model moves up only when
		the page fails. Passing the checks is not enough: a page can be valid
		TEI while almost every line is <unclear> or <gap>, so the share of
		such lines is gated too. The model that passes drafts every page.
	*/
	var PILOT_STAGES = ['transcribe', 'reread'], PILOT_CODES = ['xml', 'tei', 'line_count', 'page_all_gap', 'blank_lines', 'interpreted', 'truncated'], PILOT_UNSURE = 0.2, PILOT_CODE = 'pilot';	// not a check: the log's mark for a pilot try
	function pilotPage(project, s) {
		var pg = E.pages ? E.pages(project, s) : [];
		return pg.length > 1 ? pg[Math.floor(pg.length / 2)] : null;	// the middle page: not a flyleaf or a cover
	}
	// where the ladder starts: a page that already has a machine reading is reconciled, not vision-read,
	// so the pilot starts at the middle of the ladder instead of the cheapest vision model (MiDRASH M2)
	function ladderStart(project, models, page) {
		var n = (models || []).length;
		if (n < 3) return 0;
		var has = (project.materials || []).some(function(m) { return m.machineReading && (!m.machineReading.pageId || !page || m.machineReading.pageId === page.id); });
		return has ? Math.floor(n / 2) : 0;
	}
	function pilotGate(project, s, text) {
		var b = E.parseBlocks(String(text || '')), work = b.WORK || '';
		if (!work.trim()) return { ok: false, reasons: ['no WORK block'], unsure: 1 };
		var reasons = errorsOf(check(project, s, Object.assign({ STATUS: 'done' }, b, { WORK: work })))
			.filter(function(c) { return PILOT_CODES.indexOf(c.code) >= 0; }).map(function(c) { return '[' + c.code + '] ' + String(c.msg).slice(0, 160); });
		var lines = work.split(/<lb\b/).slice(1), unsure = 0;
		lines.forEach(function(l) {
			var t = l.replace(/^[^>]*>/, '').replace(/<unclear\b[\s\S]*?<\/unclear>|<gap\b[^>]*\/>|<note\b[\s\S]*?<\/note>/g, '').replace(/<[^>]*>/g, '').replace(/[\s.,:;·]+/g, '');
			if (!t) unsure++;
		});
		var share = lines.length ? unsure / lines.length : 1;
		if (!lines.length) reasons.push('no lines (<lb/>) read');
		else if (share > PILOT_UNSURE) reasons.push(Math.round(share * 100) + '% of lines are only <unclear> or <gap> (limit ' + Math.round(PILOT_UNSURE * 100) + '%)');
		return { ok: !reasons.length, reasons: reasons, unsure: share, lines: lines.length };
	}

	function delay() { return Promise.resolve(); }

	/*
		The loop. opts:
		  draft(stage, guidance, previous) -> Promise; leaves a new cycle on the phase (or none if the call failed)
		  fill(request, project) -> Promise<{material:{...}, source} | {blocked:true, source} | null>
		  stopped() -> true to end after the current call
		  progress(stage, state, detail)
		  model, cap (US$), redrafts, from (stage)
		  ladder: models, cheapest first; pilot(stage, model, page) -> Promise<{text, cost}> drafts one page without a cycle
		Resolves to the run record, also pushed to project.autopilotRuns.
	*/
	var QUOTA_WAIT = 15 * 60 * 1000, QUOTA_CODE = 'quota';	// not a check: the log's mark for a pause	// a quota that resets sooner than this is waited out
	function runAutopilot(project, opts) {
		function phaseModelOf(s) { return modelFor(project, s, opts.model || '').model; }
		opts = opts || {};
		var cap = opts.cap != null ? +opts.cap : 5, maxRedrafts = opts.redrafts != null ? +opts.redrafts : 3;
		var progress = opts.progress || function() {}, stopped = opts.stopped || function() { return false; };
		var fill = opts.fill || function() { return Promise.resolve(null); };
		var sleep = opts.sleep || function(ms) { return new Promise(function(r) { setTimeout(r, ms); }); };
		project.autopilotLog = project.autopilotLog || [];
		project.autopilotRuns = project.autopilotRuns || [];
		var startSpend = E.spend(project).cost;
		var run = { id: 'AP' + Date.now().toString(36), model: opts.model || '', started: new Date().toISOString(), cap: cap, redrafts: maxRedrafts,
			phases: [], stoppedAt: null, reason: '', spent: 0 };
		project.autopilotRuns.push(run);
		var stages = E.STAGES.slice(opts.from ? Math.max(0, E.STAGES.indexOf(opts.from)) : 0);
		var pilotCost = 0;
		function spent() { return E.spend(project).cost - startSpend + pilotCost; }
		function lastCyc(s) { var c = project.phases[s].cycles; return c[c.length - 1]; }
		function stop(s, why) { run.stoppedAt = s; run.reason = why; progress(s, 'stopped', why); }

		function phase(i) {
			run.spent = spent();
			if (i >= stages.length) return Promise.resolve();
			var s = stages[i], ph = project.phases[s];
			if (!ph) return phase(i + 1);
			if (humanApproved(project, s)) { var f0 = editorFaults(project, s); run.phases.push(project.phases[s].status === 'skipped' ? { stage: s, kept: true, skipped: true } : f0.length ? { stage: s, kept: true, faults: f0 } : { stage: s, kept: true }); progress(s, 'kept', (project.phases[s].status === 'skipped' ? 'skipped by the editor' : 'approved by the editor') + (f0.length ? '; now fails: ' + f0.join(', ') : '')); return phase(i + 1); }
			if (keepStale(project, s)) { run.phases.push({ stage: s, kept: true, rechecked: true }); progress(s, 'kept', 'still passes its checks after the earlier change'); return phase(i + 1); }
			if (stopped()) { stop(s, 'Stopped by the editor.'); return Promise.resolve(); }
			if (spent() >= cap) { stop(s, 'Spending cap of $' + cap + ' reached.'); return Promise.resolve(); }
			var thin = overviewOnly(project, s);
			if (thin) { run.phases.push({ stage: s, skipped: true }); stop(s, thin); return Promise.resolve(); }
			var rec = { stage: s, drafts: 0, redrafts: 0, warnings: [], filled: [], declined: [], decisions: [], t0: Date.now() };
			run.phases.push(rec);
			return ladder(s, rec).then(function(r) { return r === 'stop' ? null : body(s, ph, rec, i); });
		}
		// try the pilot page up the ladder; the first model that passes becomes this phase's model
		function ladder(s, rec) {
			var models = (opts.ladder || []).filter(Boolean), page = pilotPage(project, s);
			if (!models.length) models = tierLadder(project, s);	// model-routing plan R1: the tiers are the ladder when none is given
			if (models.length < 2 || !opts.pilot || PILOT_STAGES.indexOf(s) < 0 || !page) return Promise.resolve();
			var startK = ladderStart(project, models, page);
			rec.pilot = { page: page.id + '/' + page.file, tries: [], skipped: startK };
			function step(k) {
				if (k >= models.length) {
					stop(s, 'No model on the ladder read the pilot page (' + rec.pilot.page + ') well enough: ' + rec.pilot.tries.map(function(t) { return t.model + ': ' + t.reasons.join('; '); }).join(' | '));
					return Promise.resolve('stop');
				}
				if (stopped()) { stop(s, 'Stopped by the editor.'); return Promise.resolve('stop'); }
				if (spent() >= cap) { stop(s, 'Spending cap of $' + cap + ' reached.'); return Promise.resolve('stop'); }
				var m = models[k];
				progress(s, 'pilot page', m);
				var cost = 0;
				return Promise.resolve(opts.pilot(s, m, page)).then(function(r) {
					cost = +(r && r.cost) || 0;
					pilotCost += cost;
					return pilotGate(project, s, r && r.text);
				}, function(e) {
					// no credits or a used-up quota says nothing about the model's reading: pause, as a draft would
					if (e && (e.quota || /insufficient credits|quota|HTTP 402/i.test(e.message || ''))) {
						run.paused = { stage: s, resetAt: null };
						stop(s, 'Paused on the pilot page: ' + (e.message || 'quota used up') + ' Resume when the account can pay for calls again.');
						return { halt: true };
					}
					return { ok: false, reasons: ['call failed: ' + (e && e.message || e)] };
				}).then(function(g) {
					if (g.halt) return 'stop';
					rec.pilot.tries.push({ model: m, ok: g.ok, reasons: g.reasons, unsure: g.unsure });
					project.autopilotLog.push({ run: run.id, phase: s, kind: 'pilot', model: m, time: new Date().toISOString(), page: rec.pilot.page,
						errors: g.reasons.map(function(x) { return { code: PILOT_CODE, level: 'error', msg: x, at: null }; }), outcome: g.ok ? 'chosen' : 'failed' });
					if (!g.ok) return step(k + 1);
					rec.pilot.model = m;
					E.setPhaseModel(project, s, m);
					// the pilot page shows what a page costs with this model: a draft that would pass the cap is not started
					var n = (E.pages(project, s) || []).length, est = cost * n, left = cap - spent();
					rec.pilot.pageCost = cost; rec.pilot.estimate = est;
					if (cost && est > left) {
						stop(s, 'Drafting all ' + n + ' pages with ' + m + ' would cost about $' + est.toFixed(2) + ' (the pilot page cost $' + cost.toFixed(2)
							+ '), more than the $' + Math.max(left, 0).toFixed(2) + ' left under the cap. Raise the cap or put a cheaper model on the ladder.');
						return 'stop';
					}
					return null;
				});
			}
			return step(startK);
		}
		function body(s, ph, rec, i) {
			var attempt = 0, pending = null, refilled = false;

			function once(guidance, previous) {
				return once0(guidance, previous).catch(function(e) {
					if (e && e.quota) return onQuota(e, function() { return once(guidance, previous); });
					throw e;
				});
			}
			function once0(guidance, previous) {
				var n = ph.cycles.length;
				delete ph.lastFailure;
				progress(s, attempt ? 'redraft ' + attempt : 'drafting', '');
				return Promise.resolve(opts.draft(s, guidance, previous)).then(function() {
					rec.drafts++;
					if (ph.cycles.length <= n && ph.lastFailure && ph.lastFailure.quota) throw Object.assign(new Error(ph.lastFailure.error || 'quota used up'), { quota: ph.lastFailure.quota });
					if (ph.cycles.length <= n || !lastCyc(s).response) { var why = ph.lastError || (ph.lastFailure && ph.lastFailure.error) || ''; rec.error = why || 'no error text'; throw new Error('the model call failed' + (why ? ': ' + why.replace(/^The model call failed\.\s*/, '') : '')); }
					progress(s, 'checking', '');
					var cyc = lastCyc(s);
					repairDraft(project, cyc, rec);
					// the UI's validator (tei_all for Assemble and Publish), as Approve runs it; then the checks again
					if (!opts.validate) return cyc.checks || check(project, s, cyc.curated);
					return Promise.resolve(opts.validate(s)).catch(function() { return null; }).then(function() { return cyc.checks = check(project, s, cyc.curated); });
				});
			}
			function after(checks) {
				var cyc = lastCyc(s);
				if (pending) { pending.outcome = outcome(pending, checks); pending = null; }
				var errs = errorsOf(checks);
				// requests first: what can be found is added, and the phase redrafted once with it
				var open = (project.requests || []).filter(function(r) { return r.stage === s && r.status === 'open'; });
				if (open.length && !refilled) {
					refilled = true;
					progress(s, 'fetching material', open.length + ' request' + (open.length > 1 ? 's' : ''));
					return open.reduce(function(p, r) {
						return p.then(function() {
							return Promise.resolve(fill(r, project)).catch(function() { return null; }).then(function(got) {
								if (got && got.material) {
									var m = E.addMaterial(project, Object.assign({ request: r.id }, got.material, { foundBy: 'autopilot' }));
									r.status = 'fulfilled'; r.material = m.id; r.reply = 'Supplied by Autopilot from ' + (got.source || 'an open source') + '.';
									rec.filled.push({ id: r.id, need: r.need, source: got.source || '', material: m.id });
								} else declineRequest(r, rec, !!(got && got.blocked), got && got.source || '');
							});
						});
					}, Promise.resolve()).then(function() {
						if (!rec.filled.length || stopped()) return after2(checks, cyc);
						return once(materialGuidance(rec.filled), true).then(after);
					});
				}
				// remaining open requests (from a later draft) are declined
				open.forEach(function(r) { declineRequest(r, rec, false, ''); });
				return after2(checks, cyc);
			}
			function after2(checks, cyc) {
				checks = setAsidePlanChanges(cyc, checks, rec);
				var errs = errorsOf(checks);
				if (!errs.length) {
					progress(s, 'machine-approved', '');
					try { approveRecorded(project, s, cyc, rec, phaseModelOf(s)); }
					catch (e) { rec.error = e.message; stop(s, 'Could not approve ' + s + ': ' + e.message); return Promise.resolve('stop'); }
					return Promise.resolve('next');
				}
				var entry = logEntry({ run: run.id, phase: s, attempt: attempt + 1, model: phaseModelOf(s), cycle: cyc, checks: checks });
				project.autopilotLog.push(entry);
				if (attempt >= maxRedrafts || stopped() || spent() >= cap) {
					// one retry on the next tier up (model-routing plan R1): the current model's
					// redrafts are exhausted, so try once with the stronger tier before giving up
					if (attempt >= maxRedrafts && !stopped() && spent() < cap && !rec.escalated) {
						var nx = nextTierModel(project, s);
						if (nx && nx.model !== phaseModelOf(s)) {
							rec.escalated = { from: phaseModelOf(s), to: nx.model, tier: nx.tier };
							E.setPhaseModel(project, s, nx.model);
							entry.outcome = 'escalated';
							project.autopilotLog.push({ run: run.id, phase: s, kind: 'escalation', model: nx.model, time: new Date().toISOString(), msg: 'Redrafts exhausted with ' + rec.escalated.from + '; retrying once on ' + nx.model + ' (tier ' + nx.tier + ').', errors: [], outcome: 'escalated' });
							progress(s, 'escalating', nx.model);
							entry.guidance = redraftGuidance(checks, cyc.curated && cyc.curated.WORK || '');
							pending = entry;
							return once(entry.guidance, true).then(after);
						}
					}
					entry.outcome = 'gave_up';
					stop(s, attempt >= maxRedrafts ? gaveUpWhy(errs, maxRedrafts)
						: stopped() ? 'Stopped by the editor.' : 'Spending cap of $' + cap + ' reached.');
					return Promise.resolve('stop');
				}
				attempt++; rec.redrafts++;
				entry.guidance = redraftGuidance(checks, cyc.curated && cyc.curated.WORK || '');
				pending = entry;
				return once(entry.guidance, true).then(after);
			}
			// a used-up quota pauses the run: a short reset is waited out and the same call made again
			var quotaWaits = 0;
			function onQuota(e, retry) {
				var resetAt = e.quota.resetAt ? Date.parse(e.quota.resetAt) : NaN, wait = resetAt - Date.now();
				// no reset named (a per-minute limit often names none): try again after 1, 2 and 4 minutes before pausing
				var probe = !isFinite(resetAt) && quotaWaits < 3;
				if (probe) wait = 60000 * Math.pow(2, quotaWaits);
				var short = isFinite(wait) && wait <= QUOTA_WAIT && quotaWaits < 4;
				var entry = { run: run.id, phase: s, kind: 'quota', model: phaseModelOf(s), time: new Date().toISOString(), msg: e.message, errors: [{ code: QUOTA_CODE, level: 'error', msg: e.message, at: null }], resetAt: e.quota.resetAt || null,
					outcome: short ? (probe ? 'waited (no reset named)' : 'waited') : 'paused' };
				project.autopilotLog.push(entry);
				(rec.pauses = rec.pauses || []).push({ time: entry.time, resetAt: entry.resetAt, waited: short });
				if (!short) {
					run.paused = { stage: s, resetAt: entry.resetAt };
					rec.error = e.message;
					stop(s, 'Paused: the model\'s quota is used up' + (entry.resetAt ? ' until ' + new Date(entry.resetAt).toLocaleString() : '')
						+ '. Pages already drafted are kept. Resume when the quota resets, or set this phase\'s Model to another model and resume.');
					throw Object.assign(new Error(e.message), { halted: true });
				}
				quotaWaits++;
				var left = Math.max(wait, 0) + 5000;	// counted down by the time slept
				function tick() {
					if (stopped()) { stop(s, 'Stopped by the editor while waiting for the quota.'); return Promise.reject(Object.assign(new Error('stopped'), { halted: true })); }
					if (left <= 0) return retry();
					progress(s, 'paused', 'quota used up; resuming in ' + Math.ceil(left / 1000) + ' s');
					var step = Math.min(left, 1000);
					return sleep(step).then(function() { left -= step; return tick(); });
				}
				return tick();
			}
			return once(opts.guidance || reopenGuidance(project, s), false).then(after, function(e) {
				if (e && e.halted) return 'stop';
				rec.error = e.message; stop(s, 'The model call failed in ' + s + ': ' + e.message); return 'stop';
			}).then(function(r) {
				rec.ms = Date.now() - rec.t0; delete rec.t0;
				run.spent = spent();
				return r === 'stop' ? null : delay().then(function() { return phase(i + 1); });
			});
		}
		return phase(0).then(function() {
			run.ended = new Date().toISOString(); run.spent = spent();
			if (!run.stoppedAt) progress(null, 'done', faultsWhy(run, project).trim());
			return run;
		});
	}

	// the report as data: the run, its log entries and their summary
	function autopilotReport(project, runId) {
		var runs = project.autopilotRuns || [], run = runId ? runs.filter(function(r) { return r.id === runId; })[0] : runs[runs.length - 1];
		if (!run) return null;
		var log = (project.autopilotLog || []).filter(function(e) { return e.run === run.id; });
		return { run: run, log: log, summary: logSummary(log), found: foundMaterials(project) };
	}
	// materials a machine added (Autopilot or an agent), for the editor to check
	function foundMaterials(project) {
		return (project.materials || []).filter(function(m) { return m.foundBy; })
			.map(function(m) { return { id: m.id, request: m.request || null, foundBy: m.foundBy, provenance: m.provenance || m.source || null, label: m.label || m.kind || '' }; });
	}

	E.pilotGate = pilotGate; E.pilotPage = pilotPage; E.ladderStart = ladderStart; E.redraftGuidance = redraftGuidance; E.autopilotOverviewOnly = overviewOnly; E.autopilotExcerpt = excerpt; E.autopilotLogEntry = logEntry; E.autopilotOutcome = outcome;
	E.autopilotSummary = logSummary; E.autopilotJSONL = toJSONL; E.machineApprove = machineApprove; E.isMachineApproved = isMachineApproved;
	E.isUnreviewed = isUnreviewed; E.markUnreviewed = markUnreviewed; E.runAutopilot = runAutopilot; E.autopilotReport = autopilotReport; E.autopilotFound = foundMaterials;
	E.AUTOPILOT_DECLINE = DECLINE;
	// the editor's reason for reopening a stage, sent with its first draft so the drafter knows what to change
	function lastApproved(ph) {
		var cs = ph.cycles || [], i = cs.length - 1;
		while (i >= 0 && !cs[i].approved) i--;
		return i;
	}
	function reopenGuidance(project, s) {
		// the editor's reason belongs to the reopening it came with: once the stage is approved again it is spent
		var ph = project.phases[s], why = ph && ph.status === 'active' && ph.reopenWhy, out = why ? 'The editor reopened this stage: ' + why : '';
		// a stale stage that failed its re-check is fixed from its approved text, not drafted afresh: the editor may have written it
		// also one kept earlier in the run that a new check now fails
		if (ph && ph.status === 'approved' && ph.approved) {
			var fix = redraftGuidance(faultsOf(project, s, ph.approved, isStale(project, s)).map(function(c) { return Object.assign({}, c, { level: 'error' }); }), ph.approved.WORK || '');
			if (fix) out += (out ? '\n\n' : '') + (isStale(project, s) ? 'An earlier stage changed, and the approved version of this stage no longer passes.' : 'The approved version of this stage no longer passes its checks.') + ' Start from that approved version, given in full below, and change only what these checks ask; keep every other line.\n'
				+ fix.replace(/ in your last draft/, ' in the approved version') + '\n\n# The approved version\n\n' + E.blocksToText(ph.approved);
		}
		// a reopened stage keeps its approved text: with no draft of its own yet, the first draft starts from that text rather than afresh
		// only drafts made since the last approval count: one returned before it is history (fresh-clone test, 2026-12)
		else if (ph && ph.status === 'active' && ph.approved && !(ph.cycles || []).slice(lastApproved(ph) + 1).some(function(c) { return (c.drafted || c.draft) && !c.approved; })) {
			var fix2 = redraftGuidance(check(project, s, ph.approved), ph.approved.WORK || '');
			out += (out ? '\n\n' : '') + 'This stage was approved before it was reopened. Start from the approved version, given in full below, and change only what the editor\'s reason' + (fix2 ? ' and these checks ask' : ' asks') + '; keep every other line.'
				+ (fix2 ? '\n' + fix2.replace(/ in your last draft/, ' in the approved version') : '') + '\n\n# The approved version\n\n' + E.blocksToText(ph.approved);
		}
		return out;
	}
	// an editor-approved stage is never redrafted, but one that now fails a check is named in the run's last word, so the editor knows to reopen it
	function editorFaults(project, stage) {
		var ph = project.phases[stage];
		if (!ph || ph.status !== 'approved' || !ph.approved) return [];
		// tei_pending only says the validator has not run yet: not a fault the editor can fix
		return errorsOf(check(project, stage, ph.approved)).filter(function(c) { return c.code !== 'tei_pending'; }).map(function(c) { return c.code; }).filter(function(c, i, a) { return a.indexOf(c) === i; });
	}
	function faultsWhy(run, project) {
		var f = run.phases.filter(function(p) { return p.faults && p.faults.length; });
		return (f.length ? ' Stages the editor approved that now fail a check, kept as approved: ' + f.map(function(p) { return p.stage + ' (' + p.faults.join(', ') + ')'; }).join('; ') + '. Reopen them to have them fixed.' : '') + rereadSkippedWhy(project);
	}
	// no check can tell an accent or letter the hand wrote from one the model added; Reread, a blind second reading against the image, is the safeguard
	function rereadSkippedWhy(project) {
		var ph = project && project.phases;
		if (!ph || !ph.reread || ph.reread.status !== 'skipped' || !ph.transcribe || ph.transcribe.status !== 'approved') return '';
		return ' Reread was skipped, so no second reading checked the transcription against the image: letters or accents the hand does not have may stand. Reopen Reread, or check the transcription against the image yourself.';
	}
	E.autopilotRules = { reopenGuidance: reopenGuidance, editorFaults: editorFaults, faultsWhy: faultsWhy, rereadSkippedWhy: rereadSkippedWhy, keepStale: keepStale, errorsOf: errorsOf, logEntry: logEntry, outcome: outcome, humanApproved: humanApproved, overviewOnly: overviewOnly,
		repairDraft: repairDraft, declineRequest: declineRequest, materialGuidance: materialGuidance, setAsidePlanChanges: setAsidePlanChanges,
		approveRecorded: approveRecorded, gaveUpWhy: gaveUpWhy, PILOT_STAGES: PILOT_STAGES, PILOT_CODE: PILOT_CODE, DECLINE: DECLINE };
})((typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {})));
