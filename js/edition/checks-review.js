/*
	edition/checks-review.js - siglum authority, Constitute and Review checks,
	called by check() in checks.js. Split from checks.js in the Phase B
	modularization, verbatim moves. Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, INFO = E.INFO;   // constants, from parts loaded earlier
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approvedWork = late('approvedWork'), parseXML = late('parseXML'), status = late('status'), secondReaderModel = late('secondReaderModel'), phaseModel = late('phaseModel');

	function shelfKey(t) { return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); }
	function fieldValue(f) { return f && typeof f === 'object' ? f.value : f; }
	function siglumCheck(id, add) {
		var lists = E.authorities, shelf = shelfKey(fieldValue(id.witness_shelfmark)), given = fieldValue(id.witness_siglum);
		if (!shelf || !given || !lists.length) return;
		var tokens = String(given).split(/[\s,;()\/]+/).filter(Boolean);
		for (var i = 0; i < lists.length; i++) {
			var hit = (lists[i].manuscripts || []).filter(function(m) {
				var k = shelfKey(m.shelfmark);
				return k && (k.indexOf(shelf) >= 0 || shelf.indexOf(k) >= 0);
			})[0];
			if (!hit) continue;
			var ok = [hit.siglum].concat(hit.alt || []);
			if (tokens.some(function(t) { return ok.indexOf(t) >= 0; }))
				add('ok', 'siglum', 'Siglum ' + hit.siglum + ' agrees with ' + (lists[i].name || 'the sigla list') + ' for ' + hit.shelfmark + '.');
			else add('warn', 'siglum', 'witness_siglum “' + given + '” does not match ' + (lists[i].name || 'the sigla list') + ', which gives '
				+ ok.join(' / ') + ' for ' + hit.shelfmark + '. Correct it, or say why this edition uses another.', [{ label: 'siglum', find: String(given) }]);
			return;
		}
	}

	/*
		Review (between Assemble and Publish): one <note type="finding"> per
		problem, @n naming the phase it belongs to, @subtype its weight
		(error | warn). A finding is settled by a child
		<note type="resolution" subtype="fixed|accepted"> saying how; an
		accepted one must say why. Review cannot be approved while a
		finding is open.
	*/
	/*
		Constitute (between Collate and Apparatus): one <app n> per
		variation unit of the collation, its <lem> the reading chosen, a
		<note type="reason"> saying why; a <lem> no witness carries is an
		emendation and must say so (type="conjecture") and whose it is.
	*/
	function constituteChecks(project, work, add) {
		if (!/<div\b[^>]*type="constitution"/.test(work)) { add('error', 'constitution_shape', 'WORK should be a <div type="constitution"> with one <app n="..."> per variation unit of the collation.'); return; }
		var apps = [], re = /<app\b([^>]*)>([\s\S]*?)<\/app>/g, m;
		while ((m = re.exec(work))) apps.push({ n: (/\bn="([^"]*)"/.exec(m[1]) || [])[1] || '', body: m[2] });
		var coll = String(E.approvedWork(project, 'collate') || ''), units = [], cr = /<app\b[^>]*\bn="([^"]*)"/g;
		while ((m = cr.exec(coll))) if (units.indexOf(m[1]) < 0) units.push(m[1]);
		var have = apps.map(function(a) { return a.n; });
		var missing = units.filter(function(u) { return have.indexOf(u) < 0; });
		if (missing.length) add('error', 'constitute_unit_missing', missing.length + ' variation unit(s) of the collation have no decision: ' + missing.slice(0, 10).join(', ') + (missing.length > 10 ? ' …' : '') + '. Add an <app n="…"> for each, choosing a reading.');
		var noLem = apps.filter(function(a) { return (a.body.match(/<lem\b/g) || []).length !== 1; });
		if (noLem.length) add('error', 'constitute_lemma', noLem.length + ' unit(s) without exactly one <lem> (' + noLem.slice(0, 6).map(function(a) { return a.n || '?'; }).join(', ') + '): each unit prints one reading.',
			noLem.slice(0, 12).map(function(a) { return { label: a.n || '?', find: 'n="' + a.n + '"' }; }));
		var noWhy = apps.filter(function(a) { return !/<note\b[^>]*type="reason"[^>]*>\s*\S/.test(a.body); });
		if (noWhy.length) add('warn', 'constitute_no_reason', noWhy.length + ' unit(s) with no <note type="reason"> (' + noWhy.slice(0, 6).map(function(a) { return a.n || '?'; }).join(', ') + '): say why the reading was chosen.',
			noWhy.slice(0, 12).map(function(a) { return { label: a.n || '?', find: 'n="' + a.n + '"' }; }));
		var bare = [], unsigned = [];
		apps.forEach(function(a) {
			var lem = /<lem\b([^>]*)>/.exec(a.body) || /<lem\b([^>]*)\/>/.exec(a.body);
			if (!lem) return;
			var conj = /\btype="(conjecture|emendation)"/.test(lem[1]);
			if (!/\bwit="[^"]*\S/.test(lem[1]) && !conj) bare.push(a.n || '?');
			if (conj && !/\bresp="[^"]*\S/.test(lem[1]) && !/\bsource="[^"]*\S/.test(lem[1])) unsigned.push(a.n || '?');
		});
		if (bare.length) add('error', 'unmarked_conjecture', bare.length + ' chosen reading(s) that no witness carries are not marked as emendations (' + bare.slice(0, 8).join(', ') + '): give the <lem> its wit, or type="conjecture" with resp.',
			bare.slice(0, 12).map(function(n) { return { label: n, find: 'n="' + n + '"' }; }));
		if (unsigned.length) add('warn', 'conjecture_unsigned', unsigned.length + ' emendation(s) without resp or source (' + unsigned.slice(0, 8).join(', ') + '): say whose each is.');
		// a stemma's nodes are the collation's witnesses or declared lost exemplars, and its arcs join nodes it has
		var gr = /<graph\b[^>]*type="stemma"[^>]*>([\s\S]*?)<\/graph>/.exec(work);
		if (gr) {
			var nodes = [], nr = /<node\b([^>]*)>/g, wits = [], wr = /<witness\b[^>]*xml:id="([^"]+)"/g;
			while ((m = nr.exec(gr[1]))) nodes.push({ id: (/xml:id="([^"]+)"/.exec(m[1]) || [])[1] || '', lost: /\btype="(hyparchetype|archetype|lost)"/.test(m[1]) });
			while ((m = wr.exec(coll))) wits.push(m[1]);
			var ids = nodes.map(function(x) { return x.id; }), bad = [];
			nodes.forEach(function(x) { if (!x.lost && wits.length && wits.indexOf(x.id) < 0) bad.push(x.id + ' is not a witness of the collation'); });
			gr[1].replace(/<arc\b[^>]*\bfrom="#?([^"]+)"[^>]*\bto="#?([^"]+)"/g, function(a, f, t) { [f, t].forEach(function(e) { if (ids.indexOf(e) < 0) bad.push('arc to ' + e + ', which is no node'); }); return a; });
			if (bad.length) add('warn', 'stemma_nodes', 'Stemma: ' + bad.slice(0, 6).join('; ') + '. Each node is a witness of the collation (by its siglum) or a lost exemplar typed hyparchetype or archetype.');
		}
		if (!missing.length && !noLem.length && !bare.length) add('ok', 'constitution', apps.length + ' unit(s) decided' + (units.length ? ', every unit of the collation covered' : '') + '.');
	}

	var RESOLUTIONS = ['fixed', 'accepted'];
	function reviewFindings(work) {
		var out = [];
		var doc = E.parseXML(work).doc;
		if (!doc) return null;	// not well-formed: the XML check says so
		var notes = doc.getElementsByTagName('note');
		for (var i = 0; i < notes.length; i++) {
			var n = notes[i];
			if (n.getAttribute('type') !== 'finding') continue;
			var res = null, kids = n.childNodes, text = '';
			for (var k = 0; k < kids.length; k++) {
				var c = kids[k];
				if (c.nodeType === 1 && c.localName === 'note' && c.getAttribute('type') === 'resolution') res = { how: c.getAttribute('subtype') || '', why: (c.textContent || '').trim() };
				else text += c.textContent || '';
			}
			out.push({ stage: n.getAttribute('n') || '', level: n.getAttribute('subtype') || '', target: n.getAttribute('target') || '', text: text.replace(/\s+/g, ' ').trim(), resolution: res });
		}
		return out;
	}
	function reviewChecks(project, work, add) {
		if (!/<div\b[^>]*type="review"/.test(work)) { add('error', 'review_shape', 'WORK should be a <div type="review"> holding one <note type="finding"> per problem (or none, if the edition is sound).'); return; }
		var f = reviewFindings(work);
		if (!f) return;
		var badStage = f.filter(function(x) { return STAGES.indexOf(x.stage) < 0; });
		if (badStage.length) add('warn', 'review_stage', badStage.length + ' finding(s) name no phase in @n (' + badStage.slice(0, 4).map(function(x) { return '“' + x.text.slice(0, 50) + '”'; }).join('; ') + '): name the phase each belongs to, so it can be reopened there.',
			badStage.slice(0, 12).map(function(x) { return { label: x.text.slice(0, 30), find: x.text.slice(0, 30) }; }));
		var open = f.filter(function(x) { return !x.resolution || RESOLUTIONS.indexOf(x.resolution.how) < 0; });
		if (open.length) {
			var phases = open.map(function(x) { return x.stage; }).filter(function(s, i, a) { return s && a.indexOf(s) === i; });
			add('error', 'review_open', open.length + ' finding(s) still open' + (phases.length ? ' (in ' + phases.join(', ') + ')' : '') + '. For each, reopen its phase and fix it there, then add <note type="resolution" subtype="fixed"/>; or accept it as it stands with <note type="resolution" subtype="accepted">and the reason</note>.',
				open.slice(0, 12).map(function(x) { return { label: (x.stage || '?') + ': ' + x.text.slice(0, 30), find: x.text.slice(0, 30) }; }));
		}
		var bare = f.filter(function(x) { return x.resolution && x.resolution.how === 'accepted' && !x.resolution.why; });
		if (bare.length) add('warn', 'review_accept_reason', bare.length + ' finding(s) accepted without a reason: say why each can stand.');
		// a finding marked fixed whose phase was not reopened and approved since this review began fixed nothing
		var since = (project.phases.review && project.phases.review.cycles || [])[0];
		since = since && since.started || '';
		var unfixed = f.filter(function(x) { var ph = project.phases[x.stage]; return x.resolution && x.resolution.how === 'fixed' && since && ph && String(ph.approvedAt || '') < since; });
		if (unfixed.length) add('warn', 'review_fixed_unchanged', unfixed.length + ' finding(s) marked fixed in a phase not approved again since the review began (' + unfixed.map(function(x) { return x.stage; }).filter(function(s, i, a) { return a.indexOf(s) === i; }).join(', ') + '): reopen and redraft it, or mark the finding accepted.');
		if (!open.length) add('ok', 'review', f.length ? 'Every finding (' + f.length + ') is fixed or accepted.' : 'The review found nothing to change.');
		var asm = project.phases.assemble;
		if (!asm || asm.status !== 'approved') add('error', 'no_edition', 'Approve Assemble first: there is no edition to review.');
		var asmModel = (asm && asm.approved && asm.approved.model) || phaseModel(project, 'assemble');
		var sr2 = secondReaderModel(project, 'review', asmModel);
		if (sr2.sameFamily) add('warn', 'same_family_reader', 'This review drafts with ' + sr2.model + ' (' + sr2.family + '), the same family as the assembled edition\u2019s drafter (' + asmModel + '): a second opinion from the same maker is not independent. Set a model for Review from another family, or a project.tiers.second.');
	}

	E.reviewFindings = reviewFindings; E.siglumCheck = siglumCheck; E.constituteChecks = constituteChecks; E.reviewChecks = reviewChecks;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
