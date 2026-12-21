/*
	edition/drafter.js - how a draft is made, for the page and for an agent
	alike. A draft is a set of jobs, each one model
	call: one per page when the section is drafted page by page, and, for
	Reread with images, a blind reading of each page first, which that page's
	reading then adjudicates. planDraft lists the jobs, draftPrompt gives a
	job's prompt once the jobs it depends on have replied, and finishDraft
	joins the replies into the one text receiveDraft takes. Who runs the jobs
	(the page's API calls, an agent's subagents) is up to the caller.
	Part of T3ED (thread3-edition.js).
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var pages = late('pages'), buildPrompt = late('buildPrompt'), buildIndependentPrompt = late('buildIndependentPrompt'),
		parseBlocks = late('parseBlocks'), mergeWork = late('mergeWork'), mergePageReplies = late('mergePageReplies'),
		promptToText = late('promptToText');

	// the pages to draft one by one, or null to draft the section in one reply
	function draftPages(project, stage) {
		var pg = pages(project, stage);
		return pg.length > 1 && project.phases[stage].byPage !== false ? pg : null;
	}

	// Reread with images reads each page blind first, from the images alone
	function blindFirst(project, stage) {
		return stage === 'reread' && project.materials.some(function(m) { return m.images && m.images.length; });
	}

	function workOf(reply) { return reply == null ? null : (parseBlocks(reply).WORK || reply); }

	/*
		opts: { guidance, previous, keep: [reply or null per page] }. A page
		with a kept reply gets no job. Each job: { key, index, page, kind:
		'blind'|'draft', dependsOn: key or null }. Keys are 'all' or 'p1', 'p2'
		..., and 'p1-blind' for a blind reading.
	*/
	function planDraft(project, stage, opts) {
		opts = opts || {};
		var pg = draftPages(project, stage), blind = blindFirst(project, stage), jobs = [];
		(pg || [null]).forEach(function(page, i) {
			if (pg && opts.keep && opts.keep[i]) return;
			var key = pg ? 'p' + (i + 1) : 'all';
			if (blind) jobs.push({ key: key + '-blind', index: i, page: page, kind: 'blind', dependsOn: null });
			jobs.push({ key: key, index: i, page: page, kind: 'draft', dependsOn: blind ? key + '-blind' : null });
		});
		return { stage: stage, pages: pg, blind: blind, jobs: jobs };
	}

	// a job's prompt; replies holds the replies so far, by key
	function draftPrompt(project, stage, skill, job, opts, replies) {
		opts = opts || {};
		if (job.kind === 'blind') return buildIndependentPrompt(project, skill, job.page);
		var indep = job.dependsOn ? (replies || {})[job.dependsOn] : null;
		if (job.dependsOn && indep == null) throw new Error(job.key + ' waits for ' + job.dependsOn);
		return buildPrompt(project, stage, skill, { guidance: opts.guidance, previous: opts.previous, page: job.page, independent: workOf(indep), lineReads: opts.lineReads });
	}

	// the jobs whose replies are not in yet and whose dependencies' are
	function readyJobs(plan, replies) {
		replies = replies || {};
		return plan.jobs.filter(function(j) { return replies[j.key] == null && (!j.dependsOn || replies[j.dependsOn] != null); });
	}

	/*
		The replies joined: { text, pageReplies (by page, kept ones included),
		independent (the blind readings' WORK, in page order) }, or an error
		naming the jobs still missing.
	*/
	function finishDraft(plan, replies, keep) {
		var missing = plan.jobs.filter(function(j) { return replies[j.key] == null; });
		if (missing.length) throw new Error('replies missing for ' + missing.map(function(j) { return j.key; }).join(', '));
		var out = {};
		if (plan.blind) {
			var works = plan.jobs.filter(function(j) { return j.kind === 'blind'; }).map(function(j) { return workOf(replies[j.key]); });
			out.independent = '=== WORK ===\n' + mergeWork(works);
		}
		if (plan.pages) {
			out.pageReplies = plan.pages.map(function(p, i) { return replies['p' + (i + 1)] != null ? replies['p' + (i + 1)] : (keep && keep[i]) || null; });
			out.text = mergePageReplies(out.pageReplies, plan.pages);
		}
		else out.text = replies.all;
		return out;
	}

	// a job's prompt as the cycle records it
	function jobPromptText(plan, job, prompt) {
		return (plan.pages && job.kind === 'draft' ? '######## PAGE ' + (job.index + 1) + ' of ' + plan.pages.length + '\n\n' : '') + promptToText(prompt);
	}

	E.draftPages = draftPages; E.blindFirst = blindFirst; E.planDraft = planDraft; E.draftPrompt = draftPrompt;
	E.readyJobs = readyJobs; E.finishDraft = finishDraft; E.jobPromptText = jobPromptText;
})((typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {})));
