/* Guided Edition: drafting, backup and collaboration. Plain global script; load order matters (see index.html). */
/* ===== drafting ===== */
// the pages to draft one by one, or null to draft the section in one reply
function byPage(s) {
	return T3ED.draftPages(P, s);
}

// settings override for a phase's own model ({} when it uses the global one)
function modelFor(s) { return withReasoning(s, modelOnly(s)); }
function modelOnly(s) { var m = T3ED.phaseModel(P, s); if ((s === 'independent' || s === 'review') && T3ED.secondReaderModel) { var against = T3ED.phaseModel(P, s === 'independent' ? 'transcribe' : 'assemble') || T3LLM.settings().model; var r = T3ED.secondReaderModel(P, s, against); if (r.model) return { model: r.model }; } return m ? { model: m } : {}; }
// reading stages ask for minimal reasoning (T3ED.reasoningOf); other stages keep the Model setting's effort
function withReasoning(s, o) { var e = T3ED.reasoningOf && T3ED.reasoningOf(P, s); if (e) o.effort = e; return o; }
function modelName(s) { return T3ED.phaseModel(P, s) || T3LLM.settings().model; }

// what a kept partial draft must match to be reused: the same pages, guidance, model and kind of draft
function pageSig(pg, guidance, previous, s) {
	return JSON.stringify([pg.map(function(p) { return p.file || p.label || p.index; }), guidance || '', !!previous, modelName(s)]);
}

function draft(s, guidance, previous, onlyPages) {
	if (typeof Autopilot !== 'undefined' && Autopilot.running && Autopilot.running() && !(Autopilot.inDraft && Autopilot.inDraft())) {
		T3.toast('Autopilot is running' + (Autopilot.current() ? ' on ' + Autopilot.current() : '') + '; stop it before drafting by hand.');
		return Promise.resolve();
	}
	var prevCycle = onlyPages && onlyPages.length ? lastCycle(s) : null;
	var prevReplies = prevCycle && prevCycle.pageReplies ? prevCycle.pageReplies.slice() : null;
	// pages finished before a call that stopped (a used-up quota) are kept and not asked for again
	var pg0 = byPage(s), kept = P.phases[s].partial;
	if (!(onlyPages && onlyPages.length) && kept && pg0 && kept.sig === pageSig(pg0, guidance, previous, s)) {
		prevReplies = kept.replies.slice();
		onlyPages = prevReplies.map(function(t, i) { return t ? -1 : i; }).filter(function(i) { return i >= 0; });
		T3.toast('Keeping ' + (pg0.length - onlyPages.length) + ' page' + (pg0.length - onlyPages.length === 1 ? '' : 's') + ' drafted before the last call stopped; drafting the other ' + onlyPages.length + '.');
	}
	delete P.phases[s].partial;
	var c = T3ED.startCycle(P, s, guidance);
	P.phases[s].draftGuidance = '';
	var ctl = new AbortController();
	busy[s] = ctl;
	render();
	var t0 = Date.now();
	var tick = setInterval(function() { $('#elapsed').text((ctl.stage2 ? ctl.stage2 + ' · ' : '') + 'elapsed ' + Math.round((Date.now() - t0) / 1000) + ' s'); }, 1000);
	var pg = byPage(s);
	// the jobs, as T3ED.planDraft lists them for an agent too; pages kept from a stopped draft get none
	var keep = pg ? pg.map(function(p, i) { return onlyPages && onlyPages.length && prevReplies && prevReplies[i] && onlyPages.indexOf(i) < 0 ? prevReplies[i] : null; }) : null;
	var dopts = { guidance: guidance, previous: previous, keep: keep };
	var plan = T3ED.planDraft(P, s, dopts), replies = {};
	function jobAt(i, kind) { return plan.jobs.filter(function(j) { return j.index === i && j.kind === kind; })[0]; }
	// progress of every call under way: pages run up to 8 at a time, so the status line adds them up
	// and the preview follows one named page (the one running longest) instead of whichever spoke last
	var prog = {}, pagesDone = 0, charsDone = 0;
	function track(key, name) { prog[key] = { name: name, base: 0, cur: 0, txt: '', step: '', note: '', t: Date.now() }; showProg(); }
	function untrack(key) { var p = prog[key]; if (p) charsDone += p.base + p.cur; delete prog[key]; showProg(); }
	function step(key, what) { var p = prog[key]; if (!p) return; p.base += p.cur; p.cur = 0; p.txt = ''; p.step = what; p.note = ''; showProg(); }
	function showProg() {
		var keys = Object.keys(prog), run = keys.map(function(k) { return prog[k]; });
		var chars = charsDone + run.reduce(function(n, p) { return n + p.base + p.cur; }, 0);
		var notes = run.filter(function(p) { return p.note; }).map(function(p) { return (pg ? p.name + ': ' : '') + p.note; });
		if (pg) ctl.stage2 = 'pages ' + pagesDone + ' of ' + pg.length + ' done · ' + run.length + ' running · ' + chars.toLocaleString() + ' chars' + (notes.length ? ' · ' + notes.join(' · ') : '');
		else {
			var p = run[0], hdrs = p ? (p.txt.match(/^===\s*[A-Z][A-Z0-9 _-]*===/gm) || []) : [];
			var lastH = hdrs.length ? hdrs[hdrs.length - 1].replace(/===/g, '').trim() : '';
			ctl.stage2 = notes.length ? notes.join(' · ') : (p && p.step ? p.step + ' · ' : '') + (lastH ? lastH + ' · ' : '') + chars.toLocaleString() + ' chars';
		}
		var lead = run.filter(function(p) { return p.txt; }).sort(function(a, b) { return a.t - b.t; })[0];
		var $sp = $('#streamPreview');
		if ($sp.length && lead) { $sp.show().text((pg ? '— ' + lead.name + (lead.step ? ', ' + lead.step : '') + ' —\n' : '') + lead.txt.slice(-420)); $sp[0].scrollTop = $sp[0].scrollHeight; }
	}
	function onProgFor(key) { return function(txt) { var p = prog[key]; if (!p) return; p.cur = txt.length; p.txt = txt; p.note = ''; showProg(); }; }
	function onRetryFor(key) { return function(k, ms, e) { var p = prog[key]; if (!p) return; p.note = T3ED.plainError(e, true) + ' Asking again in ' + Math.round(ms / 1000) + ' s (try ' + k + ' of 5).'; showProg(); }; }
	var indeps = [];
	var total = { usage: null, ms: 0, model: '', continued: 0, truncated: [] };
	function add(r, label) {
		total.model = r.model || total.model; total.ms += r.ms || 0; total.continued += r.continued || 0;
		if (r.usage) { total.usage = total.usage || {}; Object.keys(r.usage).forEach(function(k) { if (typeof r.usage[k] === 'number') total.usage[k] = (total.usage[k] || 0) + r.usage[k]; }); }
		if (r.finish === 'length') total.truncated.push(label);
		return r;
	}
	// the editor may ask for the enhanced image to be sent instead of the original (off by default)
	function forModel(prompt) {
		if (!P.enhanceForModel || typeof T3ENH === 'undefined') return Promise.resolve(prompt);
		return Promise.all(prompt.parts.map(function(x) {
			if (x.type !== 'image_url') return x;
			return T3ENH.url(x.image_url.url).then(function(r) { return { type: 'image_url', image_url: { url: r.dataURL } }; }, function() { return x; });
		})).then(function(parts) { return Object.assign({}, prompt, { parts: parts }); });
	}
	// Reread reads from full-resolution strips of the page: its columns as Layout counts them (or two bands for one column)
	function withTiles(prompt, page) {
		if (s !== 'reread' || typeof T3ENH === 'undefined' || !T3ENH.tiles) return Promise.resolve(prompt);
		var cols = T3ED.layoutColumns ? T3ED.layoutColumns(P, page) : 0;
		var rtl = /^(he|ar|syr|arc|fa|ur)\b|hebrew|arabic|syriac|aramaic|persian|urdu/i.test(String(P.item && P.item.language || ''));
		return Promise.all(prompt.parts.map(function(x) {
			if (x.type !== 'image_url') return [x];
			return T3ENH.tiles(x.image_url.url, { cols: cols || 1, rows: 2, rtl: rtl }).then(function(urls) {
				var what = cols > 1 ? 'column' : 'band (top to bottom)';
				return [x].concat([].concat.apply([], urls.map(function(u, k) {
					return [{ type: 'text', text: '[the same page, ' + what + ' ' + (k + 1) + ' of ' + urls.length + ', at full resolution]' }, { type: 'image_url', image_url: { url: u } }];
				})));
			}, function() { return [x]; });
		})).then(function(ps) { return Object.assign({}, prompt, { parts: [].concat.apply([], ps) }); });
	}
	// Reread: each line the two readings dispute is read once more from its crop alone, one call per
	// line and blind to both candidates; the reads go into the reread prompt (P.lineCheck false turns it off)
	dopts.lineReads = {};
	function lineCheck(key, indepWork) {
		if (s !== 'reread' || P.lineCheck === false || !T3ED.cropFor || !T3TOOLS.lineCheckRows) return Promise.resolve();
		var rows = T3TOOLS.lineCheckRows(T3ED.approvedWork(P, 'transcribe'), indepWork, 40).filter(function(r) { return T3ED.cropFor(P, r.pg, r.n); });
		if (!rows.length) return Promise.resolve();
		step(key, 'line check, ' + rows.length + ' line' + (rows.length === 1 ? '' : 's'));
		var lang = P.item && P.item.language || '', next = 0;
		function one() {
			if (next >= rows.length || ctl.signal.aborted) return Promise.resolve();
			var r = rows[next++];
			return T3LLM.complete(T3ED.lineCheckPrompt(lang, T3ED.cropFor(P, r.pg, r.n)), { settings: modelFor('reread'), signal: ctl.signal }).then(function(x) {
				add(x, 'line check'); dopts.lineReads[T3TOOLS.lineKey(r)] = String(x.text || '').trim().split('\n')[0];
			}, function() {}).then(one);
		}
		return Promise.all([one(), one(), one(), one()]).then(function() { c.lineReads = Object.assign({}, dopts.lineReads); });
	}
	// one reply, for the whole section or for one page
	function reply(page, label, key) {
		key = key == null ? 'all' : key;
		var onProg = onProgFor(key), onRetry = onRetryFor(key);
		var bj = jobAt(key === 'all' ? 0 : key, 'blind'), dj = jobAt(key === 'all' ? 0 : key, 'draft');
		var first = bj
			? (step(key, 'blind reading'), forModel(T3ED.draftPrompt(P, s, SKILL, bj, dopts, replies)).then(function(fp) { return withTiles(fp, page); }).then(function(ip) { return T3LLM.complete(ip, { settings: modelFor('independent'), signal: ctl.signal, onProgress: onProg, onRetry: onRetry }); }).then(function(r) {
				add(r, label); step(key, 'adjudicating');
				replies[bj.key] = r.text;
				indeps.push(T3ED.parseBlocks(r.text).WORK || r.text);
				c.independent = '=== WORK ===\n' + T3ED.mergeWork(indeps);
			}).then(function() { return lineCheck(key, T3ED.parseBlocks(replies[bj.key]).WORK || replies[bj.key]); }))
			: Promise.resolve();
		return first.then(function() {
			var prompt = T3ED.draftPrompt(P, s, SKILL, dj, dopts, replies);
			c.prompt = (c.prompt ? c.prompt + '\n\n' : '') + T3ED.jobPromptText(plan, dj, prompt);
			return forModel(prompt).then(function(fp) { return withTiles(fp, page); }).then(function(fp) { return T3LLM.complete(fp, { settings: modelFor(s), signal: ctl.signal, onProgress: onProg, onRetry: onRetry }); });
		}).then(function(r) { replies[dj.key] = r.text; return add(r, label); });
	}
	var done = pg ? (function() {
		var texts = new Array(pg.length), next = 0, workers = [];
		function worker() {
			if (next >= pg.length) return Promise.resolve();
			var i = next++, page = pg[i];
			if (keep[i]) {
				texts[i] = keep[i]; pagesDone++;
				return worker();
			}
			if (failed) return Promise.resolve();
			// Autopilot's spending cap is checked before each page, not only between drafts
			if (typeof draftGuard === 'function' && !draftGuard(total.usage && +total.usage.cost || 0)) {
				failed = Object.assign(new Error('Spending cap reached before page ' + (i + 1) + ' of ' + pg.length + '.'), { cap: true });
				return Promise.resolve();
			}
			var label = 'page ' + (i + 1) + ' of ' + pg.length + ' · ';
			track(i, 'page ' + (i + 1));
			return reply(page, label, i).then(function(r) {
				texts[i] = r.text; pagesDone++; untrack(i);
				return worker();
			}, function(e) { untrack(i); failed = failed || e; });
		}
		// a failed page stops new pages; the pages already under way finish and are kept
		var failed = null;
		for (var w = 0; w < Math.min(8, pg.length); w++) workers.push(worker());
		return Promise.all(workers).then(function() {
			if (failed) {
				if (texts.some(Boolean)) { P.phases[s].partial = { sig: pageSig(pg, guidance, previous, s), replies: texts.map(function(t) { return t || null; }), at: new Date().toISOString() }; failed.keptPages = texts.filter(Boolean).length; }
				throw failed;
			}
			var fin = T3ED.finishDraft(plan, replies, keep);
			c.pageReplies = fin.pageReplies;
			if (fin.independent) c.independent = fin.independent;
			return { text: fin.text, model: total.model, usage: total.usage, ms: total.ms, pages: pg.length };
		});
	})() : (track('all', ''), reply(null, '')).then(function(r) { return { text: r.text, model: total.model, usage: total.usage, ms: total.ms }; });
	return done.then(function(r) {
		T3ED.receiveDraft(P, s, c, r.text, r);
		if (r.pages) c.pages = r.pages;
		if (total.truncated.length) (c.checks = c.checks || []).unshift({ level: 'error', code: 'truncated',
			msg: 'The model stopped at its output limit' + (pg ? ' on ' + total.truncated.map(function(l) { return l.replace(/ · .*$| · $/, ''); }).join(', ') : '') + ', even after being asked to continue, so the draft is incomplete. Narrow the section, draft page by page, or raise the output limit if the model allows.' });
		if (!(typeof Autopilot !== 'undefined' && Autopilot.running && Autopilot.running()))
			T3.toast(r.pages ? 'Draft ready: ' + r.pages + ' pages, joined — over to you.' : total.continued ? 'Draft ready (the model needed ' + (total.continued + 1) + ' replies to finish it).' : 'Draft ready — over to you.');
	}).catch(function(err) {
		c.error = err.name === 'AbortError' ? 'Cancelled.' : 'The model call failed. ' + T3ED.plainError(err);
		c.redrafted = false;
		// a failed cycle leaves the phase ready to try again
		P.phases[s].cycles.pop();
		P.phases[s].lastError = c.error;
		if (err.keptPages) c.error += ' ' + err.keptPages + ' finished page' + (err.keptPages === 1 ? ' is' : 's are') + ' kept for the next draft.';
		P.phases[s].lastFailure = { at: new Date().toISOString(), error: c.error };
		if (err.quota) P.phases[s].lastFailure.quota = { resetAt: err.resetAt || null };   // kept after the toast clears lastError, for Autopilot's record
		P.phases[s].lastErrorMeta = /output limit|reasoning/i.test(c.error)
			? { outOfRoom: true, guidance: guidance, previous: previous, onlyPages: onlyPages || null } : null;
		if (previous) { var pc = lastCycle(s); if (pc) pc.redrafted = true; }
	}).then(function() {
		clearInterval(tick);
		delete busy[s];
		save();
		render();
		if (P.phases[s].lastError) {
			var meta = P.phases[s].lastErrorMeta;
			var btn = '';
			if (meta && meta.outOfRoom) {
				var curLim = (T3LLM.settings().maxTokens || 32000);
				var nextLim = Math.min(128000, Math.max(64000, curLim * 2));
				if (nextLim > curLim) btn = ' <button id="retryHigherLimit" data-limit="' + nextLim + '">Retry with ' + Math.round(nextLim / 1000) + 'k limit</button>';
			}
			T3.toast(P.phases[s].lastError, 8000);
			$('#main .panel').first().prepend('<p class="err">' + esc(P.phases[s].lastError) + btn + '</p>');
			P.phases[s].lastError = null;
		}
	});
}

function draftManual(s, guidance, previous) {
	var c = T3ED.startCycle(P, s, guidance);
	c.manual = true;
	c.previous = !!previous;
	// the same jobs as an API draft: blind readings first for Reread with images, then one prompt per page
	var pg = byPage(s), dopts = { guidance: guidance, previous: previous }, plan = T3ED.planDraft(P, s, dopts);
	function label(j) { return j.page ? j.page.id + '/' + j.page.file : 'all pages'; }
	if (plan.blind) {
		// step 1 of 2: a blind reading from the images alone, in fresh chats; the reread prompts follow from it
		c.manualStep = 'blind';
		c.manualGuidance = guidance;
		c.manualPrevious = previous;
		c.manualPages = plan.jobs.filter(function(j) { return j.kind === 'blind'; }).map(function(j) {
			return { label: label(j), prompt: T3ED.promptToText(T3ED.draftPrompt(P, s, SKILL, j, dopts)) };
		});
		c.prompt = c.manualPages.map(function(m) { return m.prompt; }).join('\n\n');
		if (!pg) delete c.manualPages;
	}
	else if (pg) {
		// one prompt per page, each with only that page's image; the replies are joined on use
		c.manualPages = plan.jobs.map(function(j) { return { label: label(j), prompt: T3ED.promptToText(T3ED.draftPrompt(P, s, SKILL, j, dopts)) }; });
		c.prompt = plan.jobs.map(function(j) { return T3ED.jobPromptText(plan, j, T3ED.draftPrompt(P, s, SKILL, j, dopts)); }).join('\n\n');
	}
	else c.prompt = T3ED.promptToText(T3ED.draftPrompt(P, s, SKILL, plan.jobs[0], dopts));
	save(); render();
}

/*
	A check's places: open WORK as source, select the first match after the
	cursor (so repeated clicks walk through the matches), and scroll to it.
*/
$(document).on('click', '.checks .goto a', function(e) {
	e.preventDefault();
	var find = $(this).data('find') + '';
	if (blockMode.WORK !== 'edit') { blockMode.WORK = 'edit'; renderMain(); }
	var ta = $('.block[data-block="WORK"] textarea.code')[0];
	if (!ta) { T3.toast('No source to search.'); return; }
	var from = ta.selectionEnd || 0, i = ta.value.indexOf(find, from);
	if (i < 0) i = ta.value.indexOf(find);
	if (i < 0) { T3.toast('“' + find + '” is not in the text as written: it may be split by markup.'); return; }
	ta.focus();
	ta.setSelectionRange(i, i + find.length);
	// scroll the textarea so the selection is in view, then the page to the textarea
	var lineH = parseFloat(getComputedStyle(ta).lineHeight) || 18;
	ta.scrollTop = Math.max(0, ta.value.slice(0, i).split('\n').length * lineH - ta.clientHeight / 2);
	ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
});

/*
	Backups. Projects live in this browser's IndexedDB, which clearing site
	data deletes. So: ask the browser to keep the storage; offer one file
	holding every project; remind when work has gone unbacked; and, where the
	browser allows (Chrome, Edge), write each project to a folder the editor
	chooses whenever it is saved.
*/
var Backup = (function() {
	var KEY = 'thread3-backup-at', DAYS = 3;
	var dir = null, dirState = 'none', timers = {};
	function at() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
	function mark() { try { localStorage.setItem(KEY, new Date().toISOString()); } catch (e) {} }
	function settings() {
		return new Promise(function(res, rej) {
			var r = indexedDB.open('thread3-settings', 1);
			r.onupgradeneeded = function() { r.result.createObjectStore('kv'); };
			r.onsuccess = function() { res(r.result); };
			r.onerror = function() { rej(r.error); };
		});
	}
	function kv(mode, fn) {
		return settings().then(function(db) { return new Promise(function(res, rej) {
			var t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
			t.oncomplete = function() { res(q && q.result); }; t.onerror = function() { rej(t.error); };
		}); });
	}
	function fileName(p) { return 'thread3-' + (p.item.title || p.item.witness || p.id).replace(/[^\w\-]+/g, '_').slice(0, 60) + '-' + p.id + '.json'; }
	function write(p) {
		if (!dir || dirState !== 'granted') return Promise.resolve();
		return dir.getFileHandle(fileName(p), { create: true }).then(function(h) { return h.createWritable(); })
			.then(function(w) { return w.write(JSON.stringify(p, null, 1)).then(function() { return w.close(); }); })
			.then(mark).catch(function(e) { console.warn('folder backup', e); dirState = 'prompt'; renderRail(); });
	}
	function needed() {
		if (dirState === 'granted') return false;
		var last = at(), real = projects.filter(function(p) { return !p.sample && p.phases && Object.keys(p.phases).some(function(s) { return p.phases[s].cycles.length; }); });
		if (!real.length) return false;
		if (!last) return true;
		var stale = Date.now() - Date.parse(last) > DAYS * 864e5;
		return stale && real.some(function(p) { return p.updated > last; });
	}
	return {
		init: function() {
			if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function() {});
			if (!window.showDirectoryPicker) return;
			kv('readonly', function(s) { return s.get('dir'); }).then(function(h) {
				if (!h) return;
				dir = h;
				return h.queryPermission({ mode: 'readwrite' }).then(function(st) { dirState = st; if (P) renderRail(); });
			}).catch(function() {});
		},
		changed: function(p) {
			if (dirState !== 'granted' || p.sample) return;
			clearTimeout(timers[p.id]);
			timers[p.id] = setTimeout(function() { write(p); }, 1500);
		},
		all: function() {
			var real = projects.filter(function(p) { return !p.sample; });
			download('thread3-backup-' + new Date().toISOString().slice(0, 10) + '.json',
				JSON.stringify({ thread3Backup: 1, at: new Date().toISOString(), projects: real }), 'application/json');
			mark(); renderRail(); if (sideTab === 'project') renderSide();
		},
		chooseFolder: function() {
			return window.showDirectoryPicker({ mode: 'readwrite', id: 'thread3-backups' }).then(function(h) {
				dir = h; dirState = 'granted';
				return kv('readwrite', function(s) { return s.put(h, 'dir'); });
			}).then(function() {
				return Promise.all(projects.filter(function(p) { return !p.sample; }).map(write));
			}).then(function() { T3.toast('Every project is now saved to “' + dir.name + '” as you work.'); renderRail(); renderSide(); })
			.catch(function(e) { if (e.name !== 'AbortError') T3.toast('Folder backup: ' + e.message); });
		},
		resume: function() {
			return dir.requestPermission({ mode: 'readwrite' }).then(function(st) {
				dirState = st;
				if (st === 'granted') return Promise.all(projects.filter(function(p) { return !p.sample; }).map(write));
			}).then(function() { renderRail(); renderSide(); });
		},
		stop: function() {
			dir = null; dirState = 'none';
			return kv('readwrite', function(s) { return s.delete('dir'); }).then(function() { renderRail(); renderSide(); });
		},
		state: function() { return { folder: dir ? dir.name : null, state: dirState, at: at(), supported: !!window.showDirectoryPicker }; },
		warning: function() {
			if (dir && dirState === 'prompt') return '<div class="backup-warn">Backups to the folder “' + esc(dir.name) + '” are paused until you allow them again.<br><button id="resumeFolder">Resume folder backups</button></div>';
			if (!needed()) return '';
			var last = at();
			return '<div class="backup-warn">' + (last ? 'Not backed up since ' + esc(last.slice(0, 10)) + '.' : 'Your projects have never been backed up.')
				+ ' They live only in this browser, and clearing its data deletes them.<br><button id="backupAll">Back up all projects</button></div>';
		}
	};
})();
function backupPanel() {
	var b = Backup.state();
	return '<details class="u-mt5" open><summary><b>Backups</b></summary>'
		+ '<p class="hint">' + (b.at ? 'Last backup ' + esc(b.at.slice(0, 16).replace('T', ' ')) + '.' : 'Never backed up.') + ' Projects live in this browser only.</p>'
		+ (b.supported ? (b.folder
			? '<p class="hint">' + (b.state === 'granted' ? 'Saving every project to the folder “' + esc(b.folder) + '” as you work.' : 'Folder “' + esc(b.folder) + '” chosen, but paused.') + '</p>'
				+ '<div class="actions">' + (b.state !== 'granted' ? '<button id="resumeFolder">Resume</button>' : '') + '<button id="stopFolder">Stop folder backups</button></div>'
			: '<div class="actions"><button id="chooseFolder" title="Each project is written to this folder whenever it changes">Back up to a folder as I work…</button></div>') : '')
		+ '<div class="actions"><button id="backupAll">Download a backup of all projects</button></div>'
		+ '<p class="hint">Restore a backup with Import.</p></details>';
}
$(document).on('click', '#backupAll', function() { Backup.all(); });
$(document).on('click', '#chooseFolder', function() { Backup.chooseFolder(); });
$(document).on('click', '#resumeFolder', function() { Backup.resume(); });
$(document).on('click', '#stopFolder', function() { Backup.stop(); });

function collabPanel() {
	var cur = view || P.current || 'orient';
	var opts = T3ED.STAGES.map(function(s) {
		return '<option value="' + s + '"' + (s === cur ? ' selected' : '') + '>' + esc(info(s).label) + ' (' + P.phases[s].status + ')</option>';
	}).join('');
	var by = '';
	try { by = localStorage.getItem('thread3-collab-by') || ''; } catch (e) {}
	return '<details class="u-mt5"><summary><b>Share or merge</b></summary>'
		+ '<div class="form"><p class="u-my3 hint">Send one phase (its draft or approved work, with your note) to a co-editor or reviewer, or fold their phase or project into yours.</p>'
		+ '<label for="colStage">Phase</label><select id="colStage">' + opts + '</select>'
		+ '<label for="colBy">Your name or initials (optional)</label><input type="text" id="colBy" value="' + esc(by) + '" placeholder="e.g. KMP"/>'
		+ '<label for="colNote">Note or review comment (optional)</label><textarea id="colNote" style="min-height:48px;font-family:var(--t3-font)"></textarea>'
		+ '<div class="actions"><button id="expPhase">Export phase</button><button id="impCollab" title="Import a phase packet or merge another editor’s copy of this project">Import phase or merge…</button></div>'
		+ '<span class="hint" id="colMsg"></span>'
		+ '<input type="file" id="colFile" accept="application/json" style="display:none"/></div></details>';
}
$(document).on('click', '#expPhase', function() {
	var s = $('#colStage').val() || view || P.current || 'orient';
	var by = ($('#colBy').val() || '').trim();
	try { if (by) localStorage.setItem('thread3-collab-by', by); } catch (e) {}
	var pkt = T3ED.exportPhase(P, s, { by: by, note: ($('#colNote').val() || '').trim() });
	saveAs(JSON.stringify(pkt, null, 1), 'application/json',
		'thread3-phase-' + (P.item.title || P.id).replace(/[^\w\-]+/g, '_') + '-' + s + '.json');
});
$(document).on('click', '#impCollab', function() { $('#colFile').click(); });
$(document).on('change', '#colFile', function() {
	var f = this.files[0];
	this.value = '';
	if (!f) return;
	f.text().then(function(t) {
		var j = JSON.parse(t);
		if (j && j.thread3Phase === 1) {
			var r = T3ED.importPhase(P, j);
			return save().then(function() {
				view = r.stage; location.hash = r.stage; render();
				$('#colMsg').text('Imported ' + info(r.stage).label + (j.by ? ' from ' + j.by : '') + ' (' + r.status + ').');
				T3.toast('Phase ' + info(r.stage).label + ' imported.');
			});
		}
		if (j && j.phases && j.item) {
			var m = T3ED.mergeProject(P, j);
			return save().then(function() {
				render();
				var msg = m.taken.length ? 'Merged ' + m.taken.map(function(s) { return info(s).label; }).join(', ') + '.' : 'No newer phases to merge.';
				$('#colMsg').text(msg);
				T3.toast(msg);
			});
		}
		throw new Error('not a THREAD3 phase packet or project');
	}).catch(function(e) { T3.toast('Could not import: ' + e.message); });
});
