/*
	Autopilot: the project-page form, the run driver and its
	report. The loop itself is T3ED.runAutopilot (js/edition/autopilot.js); this
	file supplies the UI draft call, the IIIF fill and the progress strip.
*/
var Autopilot = (function() {
	var running = false, stopFlag = false, rows = {}, last = null;
// follow mode: the page tracks the phase Autopilot is working on until the editor navigates away;
// lockStage is the phase Autopilot owns (drafting, checking, redrafting, pilot) and the editor may only view
var follow = false, returnView = null, currentStage = null, lockStage = null, lockLabel = '', inDraftCall = false, lastRailKey = '';

	function model() { try { return (T3LLM.settings() || {}).model || ''; } catch (e) { return ''; } }
	function firstOpen() {
		var s = T3ED.STAGES.filter(function(k) { return P.phases[k] && P.phases[k].status !== 'approved' && P.phases[k].status !== 'skipped'; })[0];
		return s || T3ED.STAGES[0];
	}

	function panel() {
		if (!P || aiOff() || !(window.T3LLM && T3LLM.ready())) return '';
		var from = firstOpen();
		return '<details class="u-mt5" id="apBox"' + (running || last ? ' open' : '') + '><summary><b>Autopilot</b> <span class="hint">run every phase with no editor</span></summary>'
			+ '<p class="hint">Drafts, checks and redrafts each phase not yet approved by you, fills materials requests from open IIIF sources where it can, and machine-approves what passes the checks. The result is marked <b>unreviewed</b> until you approve every phase. Phases you approved are kept. The page follows the phase Autopilot is working on; open another phase to stop following (a Follow button appears).</p>'
			+ '<div class="actions"><span>Model: <code>' + esc(model() || '(none)') + '</code></span>'
			+ '<label>Cap US$ <input id="apCap" type="number" min="0" step="0.5" value="5" style="width:5em"></label>'
			+ '<label>Redrafts <input id="apRedrafts" type="number" min="0" max="10" value="3" style="width:4em"></label>'
			+ '<label title="Models to try on one pilot page of Transcribe and Reread, cheapest first, separated by commas. The first whose page passes the checks, with no more than 20% of its lines unclear or gaps, drafts every page. Leave empty to use the model above.">Ladder <input id="apLadder" placeholder="cheap/model, better/model" style="width:22em" value="' + esc((P.autopilotLadder || []).join(', ')) + '"></label>'
			+ '<label>From <select id="apFrom">' + T3ED.STAGES.filter(function(k) { return P.phases[k]; }).map(function(k) { return '<option' + (k === from ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label></div>'
			+ '<div class="actions"><button class="primary" id="apStart"' + (running ? ' disabled' : '') + '>Start Autopilot</button><button id="apStop"' + (running ? '' : ' disabled') + '>Stop</button></div>'
			+ '<div class="ap-strip" id="apStrip">' + stripHTML() + '</div>'
			+ (last ? reportHTML(last) : '') + '</details>';
	}

	function stripHTML() {
		return Object.keys(rows).map(function(s) { var r = rows[s]; return '<span class="' + r.cls + '">' + esc(s) + ': ' + esc(r.state) + (r.note ? ' (' + esc(r.note) + ')' : '') + '</span>'; }).join('');
	}
	// states in which Autopilot owns the phase: the editor may view but not curate, approve or redraft it
	function ownsState(state) { return state === 'drafting' || state === 'pilot page' || state === 'checking' || state === 'fetching material' || state === 'paused' || /^redraft/.test(state || ''); }
	function lockFor(s) { return lockStage === s ? lockLabel : ''; }
	function nowHTML() {
		if (!running || !currentStage) return '';
		var r = rows[currentStage];
		return 'Autopilot: <b>' + esc(currentStage) + '</b> — ' + esc(r ? r.state : 'working') + (r && r.note ? ' (' + esc(r.note) + ')' : '')
			+ (follow ? '' : ' <button type="button" id="apFollow" class="link">Follow</button>');
	}
	function followNow() {
		if (!running || !currentStage) return;
		follow = true;
		if (view !== currentStage) { view = currentStage; history.replaceState(null, '', '#' + currentStage); }
		render();
	}
	// a manual navigation (rail link, hash, back button) away from Autopilot's phase ends following;
	// programmatic follow moves use replaceState, which does not fire hashchange, so they never detach
	function detach(h) { if (running && follow && h && h !== currentStage) follow = false; }
	function progress(s, state, note) {
		if (s) rows[s] = { state: state, note: note, cls: state === 'machine-approved' || state === 'kept' ? 'ok' : state === 'stopped' ? 'stop' : state === 'paused' ? 'pause' : 'now' };
		if (s && ownsState(state)) { lockStage = s; lockLabel = note && state === 'pilot page' ? 'trying ' + note : state; currentStage = s; }
		else if (s && (state === 'machine-approved' || state === 'kept' || state === 'stopped')) { if (lockStage === s) { lockStage = null; lockLabel = ''; } }
		if (!s) { lockStage = null; lockLabel = ''; }   // progress(null, 'done', …) at the end of a finished run
		var $st = $('#apStrip'); if ($st.length) $st.html(stripHTML());
		var $now = $('#apNow'); if ($now.length) $now.html(nowHTML());
		var railKey = (s || '') + '|' + state;
		if (typeof renderRail === 'function' && railKey !== lastRailKey && state !== 'paused') { lastRailKey = railKey; renderRail(); }
		if (follow && s && currentStage === s && (state === 'drafting' || state === 'pilot page' || /^redraft/.test(state || '')) && view !== s) {
			view = s; history.replaceState(null, '', '#' + s); render();
		}
	}

	function reportHTML(run) {
		var rep = T3ED.autopilotReport(P, run.id);
		var lines = run.phases.map(function(p) {
			if (p.kept) return '<li>' + esc(p.stage) + ': kept (your approval)</li>';
			return '<li>' + esc(p.stage) + ': ' + (p.approved ? 'machine-approved' : 'not approved') + ', ' + p.drafts + ' draft' + (p.drafts === 1 ? '' : 's')
				+ (p.redrafts ? ', ' + p.redrafts + ' redraft' + (p.redrafts > 1 ? 's' : '') : '')
				+ (p.warnings && p.warnings.length ? ', ' + p.warnings.length + ' warning' + (p.warnings.length > 1 ? 's' : '') : '')
				+ (p.filled.length ? ', filled ' + p.filled.map(function(f) { return f.id + ' from ' + f.source; }).join('; ') : '')
				+ (p.declined.length ? ', declined ' + p.declined.map(function(f) { return f.id + (f.blocked ? ' (source blocked)' : ''); }).join(', ') : '')
				+ (p.decisions.length ? ', ' + p.decisions.length + ' decision block' + (p.decisions.length > 1 ? 's' : '') + ' to review' : '')
				+ (p.pilot ? ', pilot page ' + esc(p.pilot.page) + ': ' + p.pilot.tries.map(function(t) { return esc(t.model) + (t.ok ? ' chosen' : ' failed'); }).join(', ') : '')
				+ (p.pauses && p.pauses.length ? ', ' + p.pauses.length + ' quota pause' + (p.pauses.length > 1 ? 's' : '') : '')
				+ (p.error ? ' — ' + esc(p.error) : '') + '</li>';
		}).join('');
		return '<div class="ap-report"><p><b>Last run</b> ' + esc(run.id) + ' with <code>' + esc(run.model) + '</code>: $' + (run.spent || 0).toFixed(2) + ' spent. '
			+ (run.stoppedAt ? 'Stopped at ' + esc(run.stoppedAt) + ': ' + esc(run.reason) : 'Finished.') + '</p><ul>' + lines + '</ul>'
			+ (rep && rep.found.length ? '<p><b>Materials found by machine, to check:</b> ' + rep.found.map(function(m) { return esc(m.id) + (m.request ? ' for ' + esc(m.request) : '') + ' (' + esc(m.foundBy) + (m.provenance ? ', ' + esc(m.provenance) : '') + ')'; }).join('; ') + '</p>' : '')
			+ '<div class="actions">' + (run.paused && !running ? '<button class="primary" id="apResume" data-from="' + esc(run.paused.stage) + '">Resume from ' + esc(run.paused.stage) + '</button>' : '') + '<button id="apReport">Report (JSON)</button><button id="apLog"' + (rep && rep.log.length ? '' : ' disabled') + '>Redraft log (JSON Lines)</button></div></div>';
	}

	// IIIF: a manifest the project already has, and canvases whose label matches the folio or page the request names
	function tokens(need) {
		var out = [], re = /\b(?:f(?:ol(?:io)?)?\.?|p(?:age|p)?\.?)\s*(\d+\s*[rv]?)|\b(\d+\s*[rv])\b/gi, m;
		while ((m = re.exec(need))) out.push((m[1] || m[2]).replace(/\s+/g, '').toLowerCase());
		return out;
	}
	function canvases(man) {
		if (man.sequences) return (man.sequences[0] || {}).canvases.map(function(c) {
			var img = ((c.images || [])[0] || {}).resource || {};
			return { label: String(c.label || ''), url: img['@id'] || '' };
		});
		return (man.items || []).map(function(c) {
			var lab = c.label; if (lab && typeof lab === 'object') lab = (lab[Object.keys(lab)[0]] || [])[0];
			var body = (((((c.items || [])[0] || {}).items || [])[0] || {}).body) || {};
			return { label: String(lab || ''), url: body.id || '' };
		});
	}
	function fill(r) {
		var want = tokens(r.need || '');
		var mat = P.materials.filter(function(m) { return m.manifest && m.manifest.url; })[0];
		if (!want.length || !mat) return Promise.resolve(null);
		var src = mat.manifest.url;
		return fetch(src).then(function(res) { if (!res.ok) throw new Error(res.status); return res.json(); }).then(function(man) {
			var hits = canvases(man).filter(function(c) {
				var l = c.label.replace(/\s+/g, '').toLowerCase().replace(/^(fol|f|p)\.?/, '');
				return c.url && want.indexOf(l) >= 0;
			});
			if (!hits.length) return null;
			return { source: src, material: { kind: 'image', label: hits.map(function(h) { return h.label; }).join(', ') + ' (IIIF)', images: hits.map(function(h) { return { name: h.label, url: h.url }; }),
				provenance: 'Canvases ' + hits.map(function(h) { return h.label; }).join(', ') + ' from ' + src, manifest: mat.manifest } };
		}, function() { return { blocked: true, source: src.replace(/^https?:\/\//, '').replace(/\/.*/, '') }; });
	}

	// one page with one model, drafted without a cycle: for the ladder's pilot
	function pilot(s, model, page) {
		var prompt = T3ED.buildPrompt(P, s, SKILL, { page: page });
		return pageStrips(s)(prompt).then(function(pr) { return T3LLM.complete(pr, { settings: { model: model } }); }).then(function(r) { return { text: r.text, cost: r.usage && r.usage.cost }; });
	}

	function start(from) {
		if (running) return;
		if (typeof from === 'string') $('#apFrom').val(from);
		running = true; stopFlag = false; rows = {};
		follow = true; returnView = view; currentStage = null; lockStage = null; lockLabel = ''; lastRailKey = '';
		var opts = {
			ladder: (P.autopilotLadder = String($('#apLadder').val() || '').split(',').map(function(m) { return m.trim(); }).filter(Boolean)), pilot: pilot,
			model: model(), cap: +$('#apCap').val(), redrafts: +$('#apRedrafts').val(), from: $('#apFrom').val(),
			draft: function(s, g, prev) { inDraftCall = true; var p = Promise.resolve(draft(s, g, prev && lastCycle(s) ? previousFor(lastCycle(s)) : null)); return p.then(function() { inDraftCall = false; save(); }, function(e) { inDraftCall = false; throw e; }); },
			validate: function(s) { return validatePhase(s); }, fill: fill, stopped: function() { return stopFlag; }, progress: progress
		};
		// the cap, counted while a draft runs: spent before the run plus what the current draft has cost so far
		var base = T3ED.spend(P).cost;
		window.draftGuard = function(sofar) { return !stopFlag && T3ED.spend(P).cost - base + sofar < opts.cap; };
		$('#apStart').prop('disabled', true); $('#apStop').prop('disabled', false);
		T3ED.runAutopilot(P, opts).then(function(run) {
			last = run; running = false; follow = false; lockStage = null; lockLabel = ''; inDraftCall = false;
			T3.toast(run.paused ? 'Autopilot paused at ' + run.stoppedAt + ': the model\'s quota is used up.' : run.stoppedAt ? 'Autopilot stopped at ' + run.stoppedAt + '.' : 'Autopilot finished: the edition is unreviewed.');
		}, function(e) { running = false; follow = false; lockStage = null; lockLabel = ''; inDraftCall = false; T3.toast('Autopilot failed: ' + e.message); }).then(function() { window.draftGuard = null; save(); render(); });
	}

	$(document).on('click', '#apStart', function() { start(); })
		.on('click', '#apResume', function() { start($(this).data('from')); })
		.on('click', '#apFollow', function() { followNow(); })
		.on('click', '#apStop, .apStopBtn', function() { stopFlag = true; $('#apStop').prop('disabled', true); $('.apStopBtn').prop('disabled', true); T3.toast('Autopilot stops after the current call.'); })
		.on('click', '#apReport', function() { saveAs(JSON.stringify(T3ED.autopilotReport(P), null, 2), 'application/json', 'autopilot-report.json'); })
		.on('click', '#apLog', function() { var r = T3ED.autopilotReport(P); saveAs(T3ED.autopilotJSONL(r ? r.log : []), 'application/x-ndjson', 'autopilot-log.jsonl'); });

	return { panel: panel, fill: fill, tokens: tokens, running: function() { return running; }, inDraft: function() { return inDraftCall; },
		current: function() { return currentStage; }, following: function() { return follow; }, lockFor: lockFor, nowHTML: nowHTML, detach: detach, followNow: followNow };
})();
