/*
	edition/transfer.js - assembly, progress and cost, review marks, gold
	export, and moving phases between projects. Part of T3ED
	(thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES;   // constants, from parts loaded earlier
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var advance = late('advance'), approved = late('approved'), approvedWork = late('approvedWork'), check = late('check'), foldLookalikes = late('foldLookalikes'), isStale = late('isStale'), parseJSON = late('parseJSON'), stampApproval = late('stampApproval'), status = late('status'), tokens = late('tokens');

	/* ---- assembly -------------------------------------------------------- */

	function splice(doc, project) {
		var seen = {};
		doc = doc.replace(/<include\s+stage=["'](\w+)["']\s*\/>/g, function(m, s) {
			if (seen[s]) return '<!-- ' + s + ' already included -->';
			seen[s] = true;
			var w = approvedWork(project, s);
			return w || '<!-- no approved output for ' + s + ' -->';
		});
		// a part written out in full gets the same word ids its include would have had
		return E.wordIds(doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
	}

	// which approved stage each line of the spliced document came from
	function spliceSources(doc, project) {
		var out = [], line = 1, seen = {}, re = /<include\s+stage=["'](\w+)["']\s*\/>/g, last = 0, m;
		var lead = (doc.match(/^\s*<\?xml[^>]*\?>\s*/) || [''])[0];
		doc = doc.slice(lead.length);
		var nl = function(t) { return (t.match(/\n/g) || []).length; };
		while ((m = re.exec(doc))) {
			line += nl(doc.slice(last, m.index));
			var s = m[1], w = !seen[m[1]] && approvedWork(project, s);
			seen[s] = true;
			if (w) { out.push({ stage: s, from: line, to: line + nl(w) }); line += nl(w); }
			last = m.index + m[0].length;
		}
		return out;
	}

	function progress(project) {
		// phases left out by the scope do not count either way
		var inScope = STAGES.filter(function(s) { return !/^Not in the scope/.test(project.phases[s].skipReason || ''); });
		var stale = inScope.filter(function(s) { return isStale(project, s); });
		var done = inScope.filter(function(s) {
			var st = project.phases[s].status;
			return (st === 'approved' || st === 'skipped') && stale.indexOf(s) < 0;
		}).length;
		return { done: done, total: inScope.length, inScope: inScope, stale: stale };
	}

	// What the model calls have cost so far, from the usage each endpoint reported.
	function spend(project) {
		var out = { cost: 0, tokens: 0, calls: 0, priced: 0, byPhase: {} };
		STAGES.forEach(function(s) {
			var ph = { cost: 0, tokens: 0, calls: 0 };
			(project.phases[s].cycles || []).forEach(function(c) {
				if (!c.usage) return;
				var u = c.usage, t = +u.total_tokens || ((+u.prompt_tokens || 0) + (+u.completion_tokens || 0));
				ph.calls++; ph.tokens += t;
				if (u.cost != null) { ph.cost += +u.cost; out.priced += t; }
			});
			out.byPhase[s] = ph;
			out.cost += ph.cost; out.tokens += ph.tokens; out.calls += ph.calls;
		});
		return out;
	}

	// A rough input size for a prompt: about three characters a token (Greek and
	// Coptic run denser than English), and a flat allowance per page image.
	function estimate(prompt) {
		var chars = (prompt.system || '').length, images = 0;
		(prompt.parts || []).forEach(function(p) {
			if (p.type === 'image_url') images++;
			else chars += (p.text || '').length;
		});
		return { tokens: Math.round(chars / 3) + images * 1500, images: images };
	}

	// Lines the editor changed between the draft and what they approved, as a
	// share of the draft: 0 when they took it as it was.
	function edited(a, b) {
		a = String(a || ''); b = String(b || '');
		if (a === b) return { changed: 0, of: a.split('\n').length, share: 0 };
		var x = a.split('\n').map(function(l) { return l.trim(); }), y = b.split('\n').map(function(l) { return l.trim(); });
		var prev = new Array(y.length + 1).fill(0), cur;
		for (var i = 1; i <= x.length; i++) {
			cur = [0];
			for (var j = 1; j <= y.length; j++) cur[j] = x[i - 1] === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
			prev = cur;
		}
		var same = prev[y.length], changed = Math.max(x.length, y.length) - same;
		return { changed: changed, of: x.length, share: changed / Math.max(x.length, y.length) };
	}

	/*
		How good a model's draft was (FromThePage's CER/WER): the edit distance
		between the draft's text and the text the editor approved, in characters
		and in words, over the approved length. Markup and notes are left out:
		this scores the reading, not the tagging. Long texts are scored line by
		line (aligned by position) to stay fast.
	*/
	function seqDist(a, b) {
		if (!a.length) return b.length; if (!b.length) return a.length;
		var prev = [], cur, i, j;
		for (j = 0; j <= b.length; j++) prev[j] = j;
		for (i = 1; i <= a.length; i++) {
			cur = [i];
			for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			prev = cur;
		}
		return prev[b.length];
	}
	function textOf(x) { return String(x || '').replace(/<teiHeader\b[\s\S]*?<\/teiHeader>/g, ' ').replace(/<note\b[\s\S]*?<\/note>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').normalize('NFC'); }
	function draftScore(draft, approvedText) {
		// look-alike letters (Latin/Cyrillic for Greek) are folded first: a model that
		// types a Latin o in a Greek word has not misread the word (script.js)
		var a = foldLookalikes(textOf(draft)), b = foldLookalikes(textOf(approvedText));
		if (!b.replace(/\s/g, '')) return null;
		var chars = function(t) { return Array.from(t.replace(/\s+/g, ' ').trim()); }, words = function(t) { return t.split(/\s+/).filter(Boolean); };
		var ca = chars(a), cb = chars(b), wa = words(a), wb = words(b), cd, wd;
		if (ca.length * cb.length <= 4e6) { cd = seqDist(ca, cb); wd = seqDist(wa, wb); }
		else {
			var la = a.split('\n').map(function(l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean), lb = b.split('\n').map(function(l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
			cd = 0; wd = 0;
			for (var i = 0; i < Math.max(la.length, lb.length); i++) { cd += seqDist(Array.from(la[i] || ''), Array.from(lb[i] || '')); wd += seqDist(words(la[i] || ''), words(lb[i] || '')); }
		}
		return { cer: cd / cb.length, wer: wd / Math.max(1, wb.length), chars: cb.length, words: wb.length };
	}

	// Mark a phase as needing review (FromThePage workflow) with optional notes or locus flags,
	// or clear the review flag once checked.
	function markNeedsReview(project, stage, note) {
		var ph = project.phases[stage];
		if (!ph) throw new Error('unknown stage: ' + stage);
		ph.needsReview = note != null && note !== false && String(note).trim() !== '' ? String(note).trim() : null;
		project.updated = new Date().toISOString();
		return ph.needsReview;
	}

	// Per-unit review (pdf-tei-editor style): status ('ok' | 'fix' | '') and optional note per unit key
	function setUnitReview(project, stage, unitKey, status, note, by) {
		var ph = project.phases && project.phases[stage];
		if (!ph || !unitKey) return null;
		ph.unitReviews = ph.unitReviews || {};
		if (!status) { delete ph.unitReviews[unitKey]; return null; }
		ph.unitReviews[unitKey] = { status: status, note: note || '', by: by || '', at: new Date().toISOString() };
		return ph.unitReviews[unitKey];
	}

	// Gold-standard JSONL dataset export (one JSON line per aligned unit across layers)
	function exportGoldJSONL(project) {
		var layers = {
			diplomatic: approvedWork(project, 'transcribe') || '',
			normalized: approvedWork(project, 'normalize') || '',
			annotated: approvedWork(project, 'annotate') || '',
			entities: approvedWork(project, 'entities') || '',
			translation: approvedWork(project, 'translate') || ''
		};
		var unitsByKey = {}, order = [];
		Object.keys(layers).forEach(function(layer) {
			String(layers[layer]).replace(/<(ab|p|l)\b([^>]*)>([\s\S]*?)<\/\1>/g, function(m, tag, a) {
				var nm = /\bn="([^"]*)"/.exec(a);
				var key = nm ? nm[1] : ('u' + (order.length + 1));
				if (!unitsByKey[key]) { unitsByKey[key] = { id: project.id, witness: project.item && project.item.witness || '', section: project.item && project.item.section || '', unit: key }; order.push(key); }
				unitsByKey[key][layer] = m;
				return m;
			});
		});
		if (!order.length) {
			return JSON.stringify({ id: project.id, witness: project.item && project.item.witness || '', section: project.item && project.item.section || '', layers: layers });
		}
		return order.map(function(k) { return JSON.stringify(unitsByKey[k]); }).join('\n');
	}

	/*
		Collaboration without accounts: a single phase can be exported as a
		small packet (its draft or approved blocks, guidance, feedback, and who
		worked on it) and imported into another copy of the project, or two
		copies of the same project edited by different collaborators can be
		merged phase by phase.
	*/
	function clone(x) { return JSON.parse(JSON.stringify(x)); }

	function exportPhase(project, stage, opts) {
		opts = opts || {};
		if (STAGES.indexOf(stage) < 0) throw new Error('unknown stage: ' + stage);
		var ph = project.phases[stage];
		var last = (ph.cycles || [])[ph.cycles.length - 1] || null;
		var pkt = {
			thread3Phase: 1,
			at: new Date().toISOString(),
			by: opts.by || '',
			note: opts.note || '',
			needsReview: ph.needsReview || false,
			projectId: project.id,
			item: { witness: project.item.witness, section: project.item.section, title: project.item.title || '' },
			stage: stage,
			status: ph.status,
			skipReason: ph.skipReason || '',
			approved: ph.approved ? clone(ph.approved) : null,
			cycle: last ? clone(last) : null
		};
		return pkt;
	}

	function applyApproved(project, stage, b) {
		if (!b) return;
		if (b.IDENTIFICATION) { var idr = late('readBlock')('IDENTIFICATION', b.IDENTIFICATION); if (!idr.unchanged) project.identification = idr.repaired != null ? idr.repaired : b.IDENTIFICATION; }
		if (b.STANDARDS && !/^unchanged\.?$/i.test(b.STANDARDS.trim())) project.standards = b.STANDARDS;
		if (b.BRIEFS) { try { project.briefs = parseJSON(b.BRIEFS, 'object'); } catch (e) {} }
		if (b['PLAN CHANGES']) {
			try {
				var pc = parseJSON(b['PLAN CHANGES'], 'object');
				Object.keys(pc).forEach(function(s) {
					if (STAGES.indexOf(s) <= STAGES.indexOf(stage)) return;
					project.briefs[s] = Object.assign({}, project.briefs[s] || {}, pc[s]);
				});
			} catch (e) {}
		}
		if (b.NOTES && b.NOTES.trim()) {
			project.notes = project.notes.filter(function(n) { return n.stage !== stage; });
			project.notes.push({ stage: stage, text: b.NOTES.trim() });
		}
		if (stage === 'normalize' && b.WORK && typeof T3TOOLS !== 'undefined')
			project.rules = (project.rules || []).concat(T3TOOLS.learnRules(b.WORK, project.rules));
	}

	function importPhase(project, pkt, opts) {
		opts = opts || {};
		if (!pkt || pkt.thread3Phase !== 1 || STAGES.indexOf(pkt.stage) < 0)
			throw new Error('not a THREAD3 phase packet');
		var stage = pkt.stage, ph = project.phases[stage];
		var mode = opts.mode || (pkt.status === 'approved' && pkt.approved ? 'approve' : 'curate');
		if (pkt.cycle) {
			var cyc = clone(pkt.cycle);
			cyc.n = ph.cycles.length + 1;
			if (pkt.by) cyc.by = pkt.by;
			if (pkt.note) cyc.feedback = (cyc.feedback ? cyc.feedback + '\n' : '') + (pkt.by ? '[' + pkt.by + '] ' : '') + pkt.note;
			cyc.checks = check(project, stage, cyc.curated || cyc.blocks || {});
			ph.cycles.push(cyc);
		} else if (pkt.note) {
			var last = ph.cycles[ph.cycles.length - 1];
			if (last) last.feedback = (last.feedback ? last.feedback + '\n' : '') + (pkt.by ? '[' + pkt.by + '] ' : '') + pkt.note;
			else ph.draftGuidance = (ph.draftGuidance ? ph.draftGuidance + '\n' : '') + (pkt.by ? '[' + pkt.by + '] ' : '') + pkt.note;
		}
		if (pkt.needsReview) ph.needsReview = pkt.needsReview;
		if (mode === 'approve' && pkt.approved) {
			E.keepImport(ph);
			ph.approved = clone(pkt.approved);
			ph.status = 'approved';
			applyApproved(project, stage, ph.approved);
			stampApproval(project, stage);
			advance(project);
		} else if (mode === 'curate' && ph.cycles.length) {
			ph.status = 'active';
			project.current = stage;
		}
		project.updated = new Date().toISOString();
		return { stage: stage, status: ph.status, current: project.current };
	}

	function mergeProject(target, incoming) {
		if (!incoming || !incoming.phases || !incoming.item) throw new Error('not a THREAD3 project');
		var taken = [], kept = [], materialsAdded = 0, rulesAdded = 0;
		(incoming.materials || []).forEach(function(m) {
			var have = (target.materials || []).some(function(x) {
				return x.id === m.id || (x.label === m.label && x.text === m.text && (x.images || []).length === (m.images || []).length);
			});
			if (!have) { target.materials.push(clone(m)); materialsAdded++; }
		});
		(incoming.requests || []).forEach(function(r) {
			var cur = (target.requests || []).filter(function(x) { return x.id === r.id || x.need === r.need; })[0];
			if (!cur) target.requests.push(clone(r));
			else if (cur.status === 'open' && r.status !== 'open') Object.assign(cur, clone(r));
		});
		(incoming.rules || []).forEach(function(r) {
			var have = (target.rules || []).some(function(x) { return x.find === r.find && x.replace === r.replace; });
			if (!have) { target.rules = target.rules || []; target.rules.push(clone(r)); rulesAdded++; }
		});
		if ((incoming.team || []).length) target.team = E.mergeTeam(null, target.team, incoming.team).team;
		(incoming.contributions || []).forEach(function(c) {
			if (c && !E.suggestionDone(target, c)) target.contributions = (target.contributions || []).concat([clone(c)]);
		});
		var rank = { pending: 0, skipped: 1, active: 2, approved: 3 };
		var earliestTaken = STAGES.length;
		STAGES.forEach(function(s, idx) {
			var a = target.phases[s], b = incoming.phases[s];
			if (!b) return;
			var aCycles = (a.cycles || []).length, bCycles = (b.cycles || []).length;
			var aWork = JSON.stringify(a.approved || (aCycles ? a.cycles[aCycles - 1].curated : null));
			var bWork = JSON.stringify(b.approved || (bCycles ? b.cycles[bCycles - 1].curated : null));
			if (aWork === bWork && (a.status === b.status || (!aCycles && !bCycles && a.status !== 'skipped' && b.status !== 'skipped'))) return;
			var take = false;
			if (rank[b.status] > rank[a.status]) take = true;
			else if (b.status === a.status && bCycles > aCycles) take = true;
			else if (b.status === 'approved' && a.status === 'approved') {
				var aAt = (a.cycles[aCycles - 1] && a.cycles[aCycles - 1].approved) || '';
				var bAt = (b.cycles[bCycles - 1] && b.cycles[bCycles - 1].approved) || '';
				if (bAt > aAt) take = true;
			}
			if (take) {
				target.phases[s] = clone(b);
				if (b.status === 'approved' && b.approved) applyApproved(target, s, b.approved);
				taken.push(s);
				if (idx < earliestTaken) earliestTaken = idx;
			} else if (bCycles) {
				kept.push(s);
			}
		});
		STAGES.forEach(function(s, idx) {
			if (idx > earliestTaken && target.phases[s].status === 'approved' && taken.indexOf(s) < 0)
				target.phases[s].stale = true;
		});
		advance(target);
		return { taken: taken, kept: kept, materialsAdded: materialsAdded, rulesAdded: rulesAdded };
	}

	E.splice = splice; E.spliceSources = spliceSources; E.progress = progress; E.spend = spend; E.estimate = estimate; E.edited = edited; E.draftScore = draftScore; E.markNeedsReview = markNeedsReview; E.setUnitReview = setUnitReview; E.exportGoldJSONL = exportGoldJSONL; E.clone = clone; E.exportPhase = exportPhase; E.applyApproved = applyApproved; E.importPhase = importPhase; E.mergeProject = mergeProject;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
