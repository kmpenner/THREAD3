/*
	edition/cycle.js - the guide - draft - curate - approve cycle: starting
	and receiving drafts, requests, approving, skipping, advancing, staleness
	and reopening. Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, PAGE_STAGES = E.PAGE_STAGES;   // constants, from parts loaded earlier
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), changeByPage = late('changeByPage'), changeRate = late('changeRate'), check = late('check'), edited = late('edited'), parseBlocks = late('parseBlocks'), parseJSON = late('parseJSON'), status = late('status'), uid = late('uid');

	/* ---- the cycle ------------------------------------------------------- */

	function startCycle(project, stage, guidance) {
		var ph = project.phases[stage];
		var cyc = { n: ph.cycles.length + 1, guidance: guidance || '', started: new Date().toISOString(),
			response: '', blocks: {}, curated: {}, checks: [], feedback: '', model: '' };
		ph.cycles.push(cyc);
		return cyc;
	}

	/*
		A cycle the editor writes themself, with no model and no prompt. It starts from the last cycle's curated blocks, else
		from the work an earlier phase approved (for phases that mark up the
		same text), else from text a material already holds (transcribe),
		else from empty blocks of the right shape. The cycle is credited to
		opts.by and goes straight to curation.
	*/
	var SAME_TEXT = { reread: ['transcribe'], normalize: ['reread', 'transcribe'], annotate: ['normalize', 'reread', 'transcribe'], entities: ['annotate', 'normalize', 'reread', 'transcribe'] };
	// the TEI each phase's WORK starts from when there is nothing earlier to start from,
	// so a phase written by hand opens in the visual editor, not an empty Source box
	var SKELETON = {
		catalogue: '<msDesc>\n  <msIdentifier>\n    <settlement></settlement>\n    <repository></repository>\n    <idno></idno>\n  </msIdentifier>\n</msDesc>',
		layout: '<div type="layout">\n  <p></p>\n</div>',
		transcribe: '<div type="edition" subtype="diplomatic"{lang}>\n  <ab></ab>\n</div>',
		collate: '<listWit>\n  <witness xml:id="A"><label>A</label></witness>\n</listWit>',
		apparatus: '<div type="apparatus"{lang}>\n  <listApp></listApp>\n</div>',
		translate: '<div type="translation" xml:lang="{target}">\n  <ab></ab>\n</div>',
		parallels: '<div type="parallels">\n  <p></p>\n</div>',
		commentary: '<div type="commentary">\n  <p></p>\n</div>'
	};
	var LANG_CODE = { greek: 'grc', 'ancient greek': 'grc', hebrew: 'hbo', aramaic: 'arc', syriac: 'syc', latin: 'la', coptic: 'cop', "ge'ez": 'gez', geez: 'gez', english: 'en', french: 'fr', german: 'de', spanish: 'es', italian: 'it', korean: 'ko' };
	function skeleton(project, stage) {
		var t = SKELETON[stage];
		if (!t) return '';
		var it = project.item || {};
		var lc = LANG_CODE[String(it.language || '').toLowerCase()] || '', tc = LANG_CODE[String(it.target_language || 'English').toLowerCase()] || 'en';
		return t.replace('{lang}', lc ? ' xml:lang="' + lc + '"' : '').replace('{target}', tc);
	}
	function emptyBlock(name) {
		var sh = late('blockShape')(name);
		return sh ? (sh.type === 'array' ? '[]' : '{}') : '';
	}
	function selfDraft(project, stage, opts) {
		opts = opts || {};
		var ph = project.phases[stage], names = late('mainBlocks')(stage), start = {}, from = 'empty';
		var prev = ph.cycles.slice().reverse().filter(function(c) { return c.curated && Object.keys(c.curated).some(function(k) { return String(c.curated[k] || '').trim(); }); })[0];
		if (prev) { Object.keys(prev.curated).forEach(function(k) { start[k] = prev.curated[k]; }); from = 'previous cycle'; }
		else {
			var up = (SAME_TEXT[stage] || []).filter(function(s) { return approvedWork(project, s); })[0];
			if (up) { start.WORK = approvedWork(project, up); from = up; }
			else if (stage === 'transcribe') {
				var texts = (project.materials || []).filter(function(m) { return m.text && String(m.text).trim(); });
				if (texts.length) { start.WORK = '<div type="edition">\n' + texts.map(function(m) { return String(m.text).trim(); }).join('\n') + '\n</div>'; from = 'material ' + texts.map(function(m) { return m.id; }).join(', '); }
			}
		}
		if (start.WORK == null && names.indexOf('WORK') >= 0 && skeleton(project, stage)) { start.WORK = skeleton(project, stage); from = 'skeleton'; }
		names.forEach(function(k) { if (start[k] == null) start[k] = emptyBlock(k); });
		var cyc = startCycle(project, stage, '');
		var text = Object.keys(start).map(function(k) { return '=== ' + k + ' ===\n' + start[k]; }).join('\n\n');
		receiveDraft(project, stage, cyc, text, { model: '' });
		cyc.self = true; cyc.by = opts.by || 'the editor'; cyc.startedFrom = from;
		ph.draftGuidance = '';
		return cyc;
	}

	function receiveDraft(project, stage, cyc, response, meta) {
		cyc.response = response;
		cyc.blocks = parseBlocks(response);
		cyc.curated = {};
		Object.keys(cyc.blocks).forEach(function(k) { cyc.curated[k] = cyc.blocks[k]; });
		// Layout answers in records; THREAD3 writes the TEI, and keeps the record for the checks
		if (stage === 'layout' && E.isLayoutRecord(cyc.curated.WORK)) {
			cyc.record = cyc.curated.WORK;
			cyc.curated.WORK = E.layoutRecordToTEI(cyc.record);
		}
		// glosses the editor wrote outlive a redraft that brings none, for the words that are unchanged
		if (stage === 'annotate' && !cyc.curated.GLOSSES && cyc.curated.WORK) {
			var cs = project.phases.annotate.cycles, had = cs.slice(0, cs.indexOf(cyc) < 0 ? cs.length : cs.indexOf(cyc)).reverse().filter(function(c) { return c.curated && c.curated.GLOSSES && c.curated.WORK; })[0];
			var kept = had && E.keepGlosses(had.curated.WORK, cyc.curated.WORK, had.curated.GLOSSES);
			if (kept) cyc.curated.GLOSSES = kept;
		}
		if (stage === 'annotate' && !cyc.curated.SENSES && cyc.curated.WORK) {
			var cz = project.phases.annotate.cycles, hs = cz.slice(0, cz.indexOf(cyc) < 0 ? cz.length : cz.indexOf(cyc)).reverse().filter(function(c) { return c.curated && c.curated.SENSES && c.curated.WORK; })[0];
			var ks = hs && E.keepSenses(hs.curated.WORK, cyc.curated.WORK, hs.curated.SENSES);
			if (ks) cyc.curated.SENSES = ks;
		}
		cyc.checks = check(project, stage, cyc.curated);
		cyc.drafted = new Date().toISOString();
		if (meta) { cyc.model = meta.model || ''; cyc.usage = meta.usage || null; cyc.ms = meta.ms || null; }
		// requests are recorded as soon as they are made, so the editor can fulfil them before approving
		if (cyc.blocks.REQUESTS) {
			try {
				parseJSON(cyc.blocks.REQUESTS, 'array').forEach(function(r) {
					if (!r || !r.need) return;
					// a request that restates an earlier one (any phase, any status) is the same request:
					// a declined one stays declined, an open one is marked as wanted here too
					var dup = sameRequest(project.requests, String(r.need));
					if (dup) { if (dup.stage !== stage && (dup.also = dup.also || []).indexOf(stage) < 0) dup.also.push(stage); return; }
					project.requests.push({ id: 'Q' + (project.requests.length + 1), stage: stage, need: String(r.need),
						why: r.why || '', form: r.form || '', kind: r.kind || '', for_stages: r.for_stages || [],
						fallback: r.fallback || null, status: 'open' });
				});
			} catch (e) {}
		}
		return cyc;
	}

	// near-duplicate requests: the same content words, in any order or phrasing (Jaccard >= 0.6)
	var STOP = /^(a|an|the|of|for|to|and|or|in|on|at|by|with|from|this|that|its|is|are|be|please|provide|supply|give|need|needed|any|some)$/;
	function reqWords(t) {
		return String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(function(w) { return w && !STOP.test(w); });
	}
	function sameRequest(list, need) {
		var a = reqWords(need);
		if (!a.length) return null;
		var best = null, score = 0;
		(list || []).forEach(function(q) {
			var b = reqWords(q.need), inter = a.filter(function(w) { return b.indexOf(w) >= 0; }).length;
			var j = inter / (a.length + b.length - inter);
			if (j > score) { score = j; best = q; }
		});
		return score >= 0.6 ? best : null;
	}
	function curatedChanged(cyc) {
		return Object.keys(cyc.curated).some(function(k) { return cyc.curated[k] !== cyc.blocks[k]; });
	}

	// per block, the lines one cycle's blocks lost and gained against another's: [{block, summary, lines: ['- old', '+ new']}]
	function blockChanges(a, b) {
		a = a || {}; b = b || {};
		var keys = Object.keys(a).concat(Object.keys(b)).filter(function(k, i, all) { return all.indexOf(k) === i && k !== 'STATUS'; });
		return keys.map(function(k) {
			var x = String(a[k] || ''), y = String(b[k] || '');
			if (x === y) return null;
			// XML on one line still diffs usefully when split at tags
			var split = function(t) { return t.replace(/>\s*</g, '>\n<').split('\n').map(function(l) { return l.trim(); }).filter(Boolean); };
			var xs = split(x), ys = split(y), cx = {}, cy = {};
			xs.forEach(function(l) { cx[l] = (cx[l] || 0) + 1; });
			ys.forEach(function(l) { cy[l] = (cy[l] || 0) + 1; });
			var gone = xs.filter(function(l) { return cy[l] ? (cy[l]--, false) : true; });
			var came = ys.filter(function(l) { return cx[l] ? (cx[l]--, false) : true; });
			var lines = gone.map(function(l) { return '- ' + l; }).concat(came.map(function(l) { return '+ ' + l; }));
			return { block: k, summary: !x ? 'new' : !y ? 'removed' : came.length + ' added, ' + gone.length + ' removed', lines: lines };
		}).filter(Boolean);
	}

	// identification claims still flagged verify, from a JSON string or object
	function unverifiedClaims(id) {
		var o = id;
		if (typeof o === 'string') { try { o = JSON.parse(o || '{}'); } catch (e) { return []; } }
		return Object.keys(o || {}).filter(function(k) { var v = o[k]; return v && typeof v === 'object' && v.verify; }).map(function(k) { return k.replace(/_/g, ' '); });
	}
	// what is still to verify across the edition: unchecked identification claims and every deferred warning
	function openClaims(project) {
		var out = unverifiedClaims(project.identification).map(function(k) { return { stage: 'identification', msg: 'Unverified claim: ' + k }; });
		STAGES.forEach(function(s) { (project.phases[s].deferred || []).forEach(function(d) { if (d.code !== 'unverified') out.push({ stage: s, msg: d.msg }); }); });
		return out;
	}

	// approve the latest cycle: fold its blocks into the project and move on
	// an imported text, kept beside the phase before another text is approved in its place:
	// Reread compares the two (htrTextOf in tools/reread.js). A phase whose import was already
	// replaced keeps nothing, for what is approved there now is not the import
	function keepImport(ph) {
		if (!ph.imported || ph.imported.work != null || !ph.approved || !ph.approved.WORK) return;
		if (importReplaced(ph)) return;
		ph.imported.work = ph.approved.WORK;
	}
	function importReplaced(ph) { return (ph.cycles || []).some(function(c) { return c.approved && c.approved > ph.imported.date; }); }
	// the text as it was imported, or ''
	function importedWork(ph) {
		if (!ph || !ph.imported) return '';
		return ph.imported.work || (!importReplaced(ph) && ph.approved && ph.approved.WORK) || '';
	}

	function approve(project, stage) {
		var ph = project.phases[stage];
		var cyc = ph.cycles[ph.cycles.length - 1];
		if (!cyc) throw new Error('nothing to approve');
		// a prepared cycle whose draft has not come in yet: approving it would replace the phase's text with nothing
		if (!Object.keys(cyc.curated || {}).some(function(k) { return String(cyc.curated[k] || '').trim(); }))
			throw new Error('Nothing to approve: ' + stage + ' has no draft yet.');
		var up = STAGES.slice(0, STAGES.indexOf(stage)).filter(function(s) { return isStale(project, s); });
		if (up.length) throw new Error('Re-approve ' + up.join(', ') + ' first: they are out of date, and this phase rests on them.');
		var errs = check(project, stage, cyc.curated).filter(function(c) { return c.level === 'error'; });
		if (errs.length) throw new Error(errs[0].msg);
		var b = cyc.curated;
		// a human approval replaces a machine one (Autopilot sets these again after calling approve)
		delete ph.approvedBy; delete ph.approvedModel; delete cyc.autopilot;
		keepImport(ph);
		cyc.approved = new Date().toISOString();
		// what the curator acknowledged in order to approve, kept with the cycle
		var sheet = E.approvalSheet(project, stage, check(project, stage, b), cyc.acks);
		if (sheet.warnings.length) cyc.approvedWith = sheet.warnings.map(function(w) { return { code: w.code, msg: w.msg, acked: w.acked }; });
		// warnings ticked to go on are deferred, not resolved: the phase record says so
		ph.deferred = sheet.warnings.filter(function(w) { return w.acked; }).map(function(w) { return { code: w.code, msg: w.msg, cycle: ph.cycles.length }; });
		if (b.WORK && cyc.blocks && cyc.blocks.WORK != null) {
			cyc.change = { all: changeRate(cyc.blocks.WORK, b.WORK) };
			if (PAGE_STAGES.indexOf(stage) >= 0) cyc.change.pages = changeByPage(cyc.blocks.WORK, b.WORK);
		}

		if (b.IDENTIFICATION) { var idr = late('readBlock')('IDENTIFICATION', b.IDENTIFICATION); if (!idr.unchanged) project.identification = idr.repaired != null ? idr.repaired : b.IDENTIFICATION; }
		if (b.STANDARDS && !/^unchanged\.?$/i.test(b.STANDARDS.trim())) project.standards = b.STANDARDS;
		if (b.BRIEFS) project.briefs = parseJSON(b.BRIEFS, 'object');
		if (b['PLAN CHANGES']) {
			try {
				var pc = parseJSON(b['PLAN CHANGES'], 'object');
				Object.keys(pc).forEach(function(s) {
					if (STAGES.indexOf(s) <= STAGES.indexOf(stage)) return;   // only stages not yet run
					project.briefs[s] = Object.assign({}, project.briefs[s] || {}, pc[s]);
				});
			} catch (e) {}
		}
		if (b.NOTES && b.NOTES.trim()) {
			project.notes = project.notes.filter(function(n) { return n.stage !== stage; });
			project.notes.push({ stage: stage, text: b.NOTES.trim() });
		}
		ph.approved = {};
		Object.keys(b).forEach(function(k) { ph.approved[k] = b[k]; });
		ph.needsReview = null;
		stampApproval(project, stage);
		// the editor's regularisations become rules for the next witness
		if (stage === 'normalize' && b.WORK && typeof T3TOOLS !== 'undefined')
			project.rules = (project.rules || []).concat(T3TOOLS.learnRules(b.WORK, project.rules));
		ph.status = status(b) === 'not_applicable' ? 'skipped' : 'approved';
		if (ph.status === 'approved' && b.WORK) reviveTextSkips(project, stage);
		advance(project);
		return nextDue(project);
	}

	/*
		Where the work goes next: the first phase, in order, that is not yet
		approved or whose approval rests on an earlier phase that has changed
		since. Approve moves here, so a reopen cannot be stepped over on the way
		to Publish.
	*/
	function nextDue(project) {
		for (var i = 0; i < STAGES.length; i++) {
			var s = STAGES[i], st = project.phases[s].status;
			if (isStale(project, s)) return s;
			if (st !== 'approved' && st !== 'skipped') return s;
		}
		return null;
	}
	/*
		Re-approve a phase, keeping its work: its checks run again on the earlier
		phases as they now are. With opts.reviewed an editor has read this phase,
		so a machine approval becomes theirs; without it (re-approving several at
		once) the "not reviewed" mark stays. A phase that is not out of date keeps
		its stamp, so approving it unchanged puts no later phase out of date.
	*/
	function reapprove(project, stage, opts) {
		var ph = project.phases[stage];
		if (!ph || ph.status !== 'approved' || !ph.approved) throw new Error('Only an approved phase can be re-approved.');
		var up = STAGES.slice(0, STAGES.indexOf(stage)).filter(function(s) { return isStale(project, s); });
		if (up.length) throw new Error('Re-approve ' + up[0] + ' first: this phase rests on it.');
		var errs = check(project, stage, ph.approved).filter(function(c) { return c.level === 'error'; });
		if (errs.length) throw new Error('Cannot re-approve as it stands: ' + errs[0].msg + ' Reopen it to fix this.');
		if (opts && opts.reviewed) {
			delete ph.approvedBy; delete ph.approvedModel;
			var cyc = ph.cycles[ph.cycles.length - 1];
			if (cyc) delete cyc.autopilot;
		}
		if (isStale(project, stage)) stampApproval(project, stage);
		project.updated = new Date().toISOString();
		return nextDue(project);
	}

	function skip(project, stage, reason) {
		var ph = project.phases[stage];
		ph.status = 'skipped';
		ph.skipReason = reason || 'skipped by the editor';
		stampApproval(project, stage);
		advance(project);
	}

	// other witnesses come only from an imported baseline; correctors (w.of) are not witnesses
	// the model this phase drafts with, resolved by kind of task (model-routing plan R1):
	// the project's per-phase choice, else the tier model for the stage's task class
	// (project.tiers, filled by the editor or a preset), else ''. 'independent' is the
	// blind reading inside Reread; it falls back to the reread choice.
	// Entities is a light task only when authority candidates are supplied as materials;
	// without them it is reasoning over evidence the model must find itself.
	var TIER_ORDER = ['cheap', 'middle', 'top'];
	function cleanModel(v) { var s = String(v || '').trim(); return /\s/.test(s) ? '' : s; }
	function taskClass(project, stage) {
		var cls = (E.TASK_CLASS || {})[stage] || 'reasoning';
		if (stage === 'entities') {
			var mats = (project && project.materials) || [];
			var supplied = mats.some(function(m) { return m && (m.stage === 'entities' || /entit|authorit|gazetteer/i.test(String(m.label || '') + ' ' + String(m.kind || '') + ' ' + String(m.provenance || ''))); });
			return supplied ? 'light' : 'reasoning';
		}
		return cls;
	}
	function tierOfClass(cls) { return cls === 'vision' ? 'vision' : ((E.CLASS_TIER || {})[cls] || 'cheap'); }
	function modelFor(project, stage, globalModel) {
		var models = (project && project.models) || {};
		var perPhase = cleanModel(models[stage] || (stage === 'independent' ? models.reread : ''));
		var cls = taskClass(project, stage), tier = tierOfClass(cls);
		if (perPhase) return { model: perPhase, tier: tier, cls: cls, source: 'phase' };
		var tierModel = cleanModel(project && project.tiers ? project.tiers[tier] : '');
		if (tierModel) return { model: tierModel, tier: tier, cls: cls, source: 'tier' };
		return { model: cleanModel(globalModel), tier: tier, cls: cls, source: 'global' };
	}
	function phaseModel(project, stage) { return modelFor(project, stage, '').model; }
	function nextTierModel(project, stage) {
		var tiers = (project && project.tiers) || {}, cls = taskClass(project, stage);
		if (cls === 'vision') { var v = cleanModel(tiers.visionTop); return v ? { model: v, tier: 'visionTop' } : null; }
		var i = TIER_ORDER.indexOf(tierOfClass(cls));
		for (var k = i + 1; k < TIER_ORDER.length; k++) { var m = cleanModel(tiers[TIER_ORDER[k]]); if (m) return { model: m, tier: TIER_ORDER[k] }; }
		return null;
	}
	function tierLadder(project, stage) {
		var tiers = (project && project.tiers) || {}, out = [], seen = {};
		function push(m) { m = cleanModel(m); if (m && !seen[m]) { seen[m] = 1; out.push(m); } }
		if (taskClass(project, stage) === 'vision') { push(tiers.vision); push(tiers.visionTop); }
		else { push(tiers[tierOfClass(taskClass(project, stage))]); var n = nextTierModel(project, stage); if (n) push(n.model); }
		return out;
	}
	// The vendor family of a model id (model-routing plan R3): the maker behind a router
	// prefix (openrouter/anthropic/… hosts Anthropic weights), kept beside the host so a
	// second reader can be required to differ in maker, not merely in endpoint.
	var HOST_ROUTERS = { openrouter: 1, cerebras: 1, groq: 1, together: 1, fireworks: 1, novita: 1, vercel: 1, requesty: 1 };
	var MAKER_ALIASES = { 'meta-llama': 'meta', meta: 'meta', anthropic: 'anthropic', openai: 'openai', google: 'google', mistralai: 'mistral', mistral: 'mistral', deepseek: 'deepseek', qwen: 'qwen', moonshotai: 'moonshot', cerebras: 'cerebras', amazon: 'amazon', nvidia: 'nvidia', microsoft: 'microsoft', 'x-ai': 'xai', xai: 'xai' };
	function familyInfo(modelId) {
		var parts = String(modelId || '').trim().split('/').filter(Boolean);
		if (!parts.length) return { host: '', maker: '' };
		var host = parts[0].toLowerCase(), maker = host;
		if (HOST_ROUTERS[host] && parts.length > 1) { var seg = parts[1].toLowerCase(); maker = MAKER_ALIASES[seg] || host; }
		else maker = MAKER_ALIASES[host] || host;
		return { host: host, maker: maker };
	}
	function family(modelId) { return familyInfo(modelId).maker; }
	// A second opinion must come from another maker (model-routing plan R3): resolve the
	// stage's model, and when its family is the family of the text it reviews, prefer
	// project.tiers.second when that differs; say so (sameFamily) when nothing differs.
	function secondReaderModel(project, stage, againstModelId) {
		var r = modelFor(project, stage, ''), against = String(againstModelId || '').trim();
		if (!r.model || !against || family(r.model) !== family(against)) return { model: r.model, swapped: false, family: family(r.model) };
		var second = cleanModel(project && project.tiers ? project.tiers.second : '');
		if (second && family(second) !== family(against)) return { model: second, swapped: true, family: family(second) };
		return { model: r.model, swapped: false, family: family(r.model), sameFamily: true };
	}
	function setPhaseModel(project, stage, model) {
		project.models = project.models || {};
		model = (model || '').trim();
		// a model id has no spaces; anything else (a password manager's autofill, a key label) is refused
		if (/\s/.test(model)) model = '';
		if (model) project.models[stage] = model; else delete project.models[stage];
	}
	function singleWitness(project) {
		var ws = (project.baseline && project.baseline.witnesses) || [];
		return ws.filter(function(w) { return !w.of; }).length < 2;
	}

	/*
		The plan is written before there is any text. Phases it skipped
		because "no transcription exists" come back once Transcribe or
		Reread is approved with a text: their brief is reset and they are
		drafted in turn. Returns the phases brought back.
	*/
	var NO_TEXT = /no (transcri|text|transcribed|edited text)|not (yet )?transcribed|nothing (was )?transcribed|declined/i;
	function reviveTextSkips(project, stage) {
		if (stage !== 'transcribe' && stage !== 'reread') return [];
		var idx = STAGES.indexOf(stage), back = [];
		STAGES.slice(idx + 1).forEach(function(s) {
			var ph = project.phases[s], br = project.briefs[s];
			if (!ph || ph.status !== 'skipped' || ph.cycles.length) return;
			var byPlan = ph.skippedBy === 'plan' || (!ph.skippedBy && br && br.applicable === false && ph.skipReason === (br.reason || 'the plan judged this stage not applicable'));
			if (!byPlan || !NO_TEXT.test(ph.skipReason || '')) return;
			project.briefs[s] = { goal: 'The plan skipped this phase because no text existed yet (' + ph.skipReason + '). The ' + stage + ' text is now approved: do this phase on it, following the standards.' };
			ph.status = 'pending';
			delete ph.skipReason; delete ph.skippedBy; delete ph.approvedAt;
			back.push(s);
		});
		if (back.length) project.notes.push({ stage: stage, text: 'Brought back after ' + stage + ' was approved, because the plan had skipped them only for want of a text: ' + back.join(', ') + '.' });
		return back;
	}

	// move to the first phase not yet done, honouring briefs that switch a phase off
	function advance(project) {
		for (var i = 0; i < STAGES.length; i++) {
			var s = STAGES[i], ph = project.phases[s];
			if (ph.status === 'approved' || ph.status === 'skipped') continue;
			var br = project.briefs[s];
			if (br && br.applicable === false && !ph.cycles.length) {
				ph.status = 'skipped';
				ph.skipReason = br.reason || 'the plan judged this stage not applicable';
				ph.skippedBy = 'plan';
				continue;
			}
			// with one witness there is nothing to collate and no apparatus of variants
			// nor readings to choose between, and nothing to choose from once the collation is switched off
			if (s === 'constitute' && !ph.cycles.length && (singleWitness(project) || (project.phases.collate && project.phases.collate.status === 'skipped'))) {
				ph.status = 'skipped';
				ph.skipReason = 'No collation: there are no readings to choose between. Collate other witnesses to bring this phase back.';
				ph.skippedBy = 'one_witness';
				continue;
			}
			if ((s === 'collate' || s === 'apparatus') && !ph.cycles.length && singleWitness(project)) {
				ph.status = 'skipped';
				ph.skipReason = 'Only one witness: there are no variants to collate' + (s === 'apparatus' ? ' or to record in an apparatus' : '') + '. Add a baseline with other witnesses to bring this phase back.';
				ph.skippedBy = 'one_witness';
				continue;
			}
			ph.status = 'active';
			project.current = s;
			project.updated = new Date().toISOString();
			return s;
		}
		project.current = null;
		project.updated = new Date().toISOString();
		return null;
	}

	/*
		Staleness is derived, never stored. Each approval records a stamp and
		the stamps of the earlier phases it was approved against (its basis).
		A phase is stale when an earlier phase's stamp no longer matches its
		basis: reopened, redrafted and re-approved, or skipped since. Approving
		a phase again re-reads the basis, so nothing has to remember to clear a
		flag. Projects approved before stamps existed fall back to ph.stale.
	*/
	function stampOf(ph) {
		return ph && (ph.status === 'approved' || ph.status === 'skipped') ? (ph.approvedAt || 'legacy') : null;
	}
	function stampApproval(project, stage) {
		var ph = project.phases[stage], i = STAGES.indexOf(stage), basis = {};
		STAGES.slice(0, i).forEach(function(s) { basis[s] = stampOf(project.phases[s]); });
		ph.approvedAt = new Date().toISOString() + '#' + uid();
		ph.basis = basis;
		delete ph.stale;
	}
	// the earlier phases that changed since this phase was approved; [] when it is current
	function staleFrom(project, stage) {
		var ph = project.phases[stage];
		if (!ph || ph.status !== 'approved') return [];
		if (!ph.basis) return ph.stale ? ['an earlier phase'] : [];
		return STAGES.slice(0, STAGES.indexOf(stage)).filter(function(s) {
			return s in ph.basis && ph.basis[s] !== stampOf(project.phases[s]);
		});
	}
	/*
		A cycle's checks are a function of its curated blocks and of every
		earlier phase it reads, so they are kept with the key they were run
		on and re-run when that key changes: an upstream re-approval (Layout
		recounted at 89 lines) reaches Transcribe's checks without a redraft.
	*/
	var CHECKS_VERSION = 14; // 3: missing_units counts <seg n> as well as <ab n>; 4: reread gains reference_checkable and smoothing-rate reporting; 5: runaway_repeat; 6: parallel_type; 7: bare_text ignores comments; 8: ink_lines_far; 9: leiden_shorthand leaves Syriac points alone; 10: a word with two forms is checked by one; 11: blank_lines; 12: barely_read; 13: reread compares an imported HTR text; 14: apparatus lines are paratext
	function checksKey(project, stage, cyc) {
		var i = STAGES.indexOf(stage), t = CHECKS_VERSION + '|' + JSON.stringify(cyc.curated || {}) + '|'
			+ STAGES.slice(0, i).map(function(s) { return stampOf(project.phases[s]) || '-'; }).join(',') + '|'
			+ (project.materials || []).map(function(m) { return m.id; }).join(',')
			+ (stage === 'annotate' && project.senseList ? '|' + JSON.stringify(project.senseList) : '') // the senses check reads the list
			+ ((stage === 'transcribe' || stage === 'reread') && project.wordList ? '|' + project.wordList.sha + project.wordList.pairs : '')
			+ E.glyphKey(project);
		var h = 5381;
		for (var k = 0; k < t.length; k++) h = (h * 33 + t.charCodeAt(k)) >>> 0;
		return h.toString(36) + ':' + t.length;
	}
	function freshChecks(project, stage, cyc) {
		if (!cyc || !cyc.curated) return cyc && cyc.checks;
		var key = checksKey(project, stage, cyc);
		if (cyc.checksKey !== key) {
			// keep checks added from outside check() (truncation, validation) that still apply to this text
			var kept = (cyc.checks || []).filter(function(c) { return c.code === 'truncated'; });
			cyc.checks = kept.concat(check(project, stage, cyc.curated));
			cyc.checksKey = key;
		}
		return cyc.checks;
	}
	function isStale(project, stage) { return staleFrom(project, stage).length > 0; }
	// the approved later phases whose work rests on this one (what a reopen affects)
	function downstream(project, stage) {
		var i = STAGES.indexOf(stage);
		return STAGES.slice(i + 1).filter(function(s) { return project.phases[s].status === 'approved'; });
	}

	// reopen an approved phase; later phases keep their outputs and become stale (derived)
	function reopen(project, stage, why) {
		var i = STAGES.indexOf(stage), ph0 = project.phases[stage], br = project.briefs && project.briefs[stage];
		// reopening a phase the plan switched off means the editor wants it: the brief must not tell the model it does not apply
		if (ph0 && ph0.status === 'skipped' && br && br.applicable === false) {
			project.briefs[stage] = { goal: 'The editor reopened this phase, which the plan had judged not applicable (' + (br.reason || 'no reason given') + '). Do this phase, following the standards.' };
			project.notes.push({ stage: stage, text: 'The editor reopened ' + stage + ', which the plan had switched off; its brief was reset.' });
		}
		if (ph0) { if (why) ph0.reopenWhy = why; else delete ph0.reopenWhy; }
		if (ph0) { delete ph0.skipReason; delete ph0.skippedBy; delete ph0.partial; }
		STAGES.forEach(function(s, k) {
			var ph = project.phases[s];
			if (k === i) ph.status = 'active';
			else if (k > i && ph.status === 'active') ph.status = 'pending';
			else if (k > i && ph.status === 'approved') ph.stale = true;
		});
		project.current = stage;
	}

	E.startCycle = startCycle; E.receiveDraft = receiveDraft; E.selfDraft = selfDraft; E.curatedChanged = curatedChanged; E.blockChanges = blockChanges; E.unverifiedClaims = unverifiedClaims; E.openClaims = openClaims; E.approve = approve; E.keepImport = keepImport; E.importedWork = importedWork; E.skip = skip; E.advance = advance; E.singleWitness = singleWitness; E.phaseModel = phaseModel; E.setPhaseModel = setPhaseModel; E.modelFor = modelFor; E.taskClass = taskClass; E.tierLadder = tierLadder; E.nextTierModel = nextTierModel; E.family = family; E.familyInfo = familyInfo; E.secondReaderModel = secondReaderModel; E.reviveTextSkips = reviveTextSkips; E.reopen = reopen; E.staleFrom = staleFrom; E.nextDue = nextDue; E.reapprove = reapprove; E.isStale = isStale; E.sameRequest = sameRequest; E.checksKey = checksKey; E.freshChecks = freshChecks; E.downstream = downstream; E.stampApproval = stampApproval;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
