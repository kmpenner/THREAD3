// a folded group that stays open once the editor opens it
function foldGroup(key, label, inner) {
	var open = false; try { open = localStorage.getItem('thread3-fold-' + key) === '1'; } catch (e) {}
	return '<details class="grpfold" data-grpfold="' + key + '"' + (open ? ' open' : '') + '><summary>' + label + '</summary>' + inner + '</details>';
}
document.addEventListener('toggle', function(e) { var d = e.target; if (!d.classList || !d.classList.contains('grpfold')) return; try { localStorage.setItem('thread3-fold-' + d.dataset.grpfold, d.open ? '1' : '0'); } catch (x) {} }, true);
/* Guided Edition: reading views, rail and main panel. Plain global script; load order matters (see index.html). */
/* ===== tiny markdown (standards, notes) ===== */
function md(t) {
	var html = '', list = false;
	String(t || '').split('\n').forEach(function(line) {
		var l = esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
		var m;
		if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (!list) { html += '<ul>'; list = true; } html += '<li>' + m[1] + '</li>'; return; }
		if (list) { html += '</ul>'; list = false; }
		if ((m = l.match(/^(#{1,4})\s+(.*)/))) html += '<h3>' + m[2] + '</h3>';
		else if (l.trim()) html += '<p>' + l + '</p>';
	});
	return '<div class="md">' + html + (list ? '</ul>' : '') + '</div>';
}

/* ===== TEI reading view ===== */
// the offset of the k-th start tag in a TEI source (comments, declarations and end tags are not elements)
function srcTagAt(xml, k) {
	var re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<\/[^>]*>|<([A-Za-z_][\w:.-]*)/g, m, i = 0;
	xml = String(xml).replace(/^\s*<\?xml[^>]*\?>/, function(d) { return d.replace(/[^\n]/g, ' '); });
	while ((m = re.exec(xml))) if (m[1]) { if (i === k) return { at: m.index, len: m[0].length }; i++; }
	return null;
}
function renderTEI(xml) {
	var doc;
	try { doc = new DOMParser().parseFromString('<root xmlns="http://www.tei-c.org/ns/1.0">' + xml.replace(/^\s*<\?xml[^>]*\?>/, '') + '</root>', 'application/xml'); }
	catch (e) { return null; }
	if (doc.getElementsByTagName('parsererror').length) return null;
	function attrs(el, names) { return names.map(function(n) { return el.getAttribute(n); }).filter(Boolean).join(' · '); }
	function kids(el) { var s = ''; for (var c = el.firstChild; c; c = c.nextSibling) s += node(c); return s; }
	// each element's place in document order, so a double-click in the reading view finds its start tag in the source (srcTagAt)
	var order = 0;
	function node(n) {
		if (n.nodeType !== 1) return node1(n);
		var k = order++, h = node1(n);
		return h.replace(/^<([a-z][a-z0-9]*)(?=[\s>])/, '<$1 data-src="' + k + '"');
	}
	function node1(n) {
		if (n.nodeType === 3) return esc(n.nodeValue);
		if (n.nodeType !== 1) return '';
		var t = n.localName, el = n;
		switch (t) {
		case 'teiHeader': return '<details class="grp"><summary class="el">TEI header</summary>' + kids(el) + '</details>';
		case 'lb': return (el.getAttribute('break') === 'no' ? '' : ' ') + '<br><span class="ln">' + esc(el.getAttribute('n') || '') + '</span>';
		case 'pb': case 'cb': case 'milestone': return '<span class="brk">' + t + ' ' + esc(el.getAttribute('n') || el.getAttribute('unit') || '') + '</span>';
		case 'gap': return '<span class="gap" title="' + esc(attrs(el, ['reason', 'quantity', 'unit', 'extent'])) + '">[…]</span>';
		case 'space': return '<span class="gap" title="space"> </span>';
		case 'supplied': return '<span class="supplied" title="supplied ' + esc(attrs(el, ['reason', 'source', 'resp'])) + '">[' + kids(el) + ']</span>';
		case 'unclear': return '<span class="unclear" title="unclear">' + kids(el) + '</span>';
		case 'del': return '<del>' + kids(el) + '</del>';
		case 'add': return '<span class="add" title="added ' + esc(attrs(el, ['place', 'hand'])) + '">' + kids(el) + '</span>';
		case 'choice':
			var a = null, b = null;
			for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) {
				if (/^(abbr|orig|sic)$/.test(c.localName)) a = c; else if (/^(expan|reg|corr)$/.test(c.localName)) b = c;
			}
			if (a && b) return '<span class="abbr" title="' + esc(b.localName + ': ' + b.textContent) + '">' + node(a) + '</span>';
			return kids(el);
		case 'abbr': case 'orig': case 'sic': case 'hi': case 'expan': case 'reg': case 'corr': case 'seg': case 'c': case 'g': case 'num': case 'foreign': case 'quote':
			var cor = t === 'seg' && el.getAttribute('corresp');
			return '<span title="' + esc(t) + '"' + (cor ? ' class="al" data-corresp="' + esc(cor) + '"' : '') + '>' + kids(el) + '</span>';
		case 'ex': return '(' + kids(el) + ')';
		case 'am': return '';
		case 'w':
			var tip = attrs(el, ['lemma', 'msd', 'pos', 'ana']), loww = el.getAttribute('cert') === 'low';
			var wid = el.getAttribute('xml:id'), wz = (el.getAttribute('facs') || '').replace(/^#/, '');
			var wtitle = [tip, loww ? 'read at low confidence' : '', wz ? 'click to see the word on the page image' : ''].filter(Boolean).join(' · ');
			return '<span class="w' + (wid ? ' al' : '') + (loww ? ' lowconf' : '') + '"' + (wid ? ' data-id="' + esc(wid) + '"' : '')
				+ (wz ? ' data-wordzone="' + esc(wz) + '"' : '') + (wtitle ? ' title="' + esc(wtitle) + '"' : '') + '>' + kids(el) + '</span>';
		case 'pc': return kids(el);
		case 'persName': case 'placeName': case 'orgName': case 'name': case 'date': case 'rs': case 'geogName':
			return '<span class="ent" title="' + esc(t + (el.getAttribute('type') ? ' (' + el.getAttribute('type') + ')' : '') + ' ' + (el.getAttribute('ref') || '')) + '">' + kids(el) + '</span>';
		case 'app':
			var lem = '', rdgs = [];
			for (var d = el.firstChild; d; d = d.nextSibling) if (d.nodeType === 1) {
				if (d.localName === 'lem') lem = kids(d) + ' <small>' + esc(d.getAttribute('wit') || '') + '</small>';
				else if (d.localName === 'rdg') rdgs.push(esc((d.textContent.trim() || 'om.') + ' ' + (d.getAttribute('wit') || '')));
			}
			var n = el.getAttribute('n') || el.getAttribute('loc') || '';
			return '<div class="blk">' + (n ? '<span class="el">' + esc(n) + '</span>' : '') + '<span class="app">' + lem + '</span>'
				+ '<span class="rdgs">] ' + rdgs.join(' | ') + '</span></div>';
		case 'note':
			return '<span class="note">' + (el.getAttribute('target') || el.getAttribute('n') ? '<span class="tgt">' + esc(el.getAttribute('target') || el.getAttribute('n')) + '</span>' : '') + kids(el) + '</span>';
		case 'ab':
			if (el.getAttribute('n')) return '<div class="unit"><div class="n">' + esc(el.getAttribute('n')) + '</div><div class="t">' + kids(el) + '</div></div>';
			return '<div class="blk">' + kids(el) + '</div>';
		case 'div':
			var lab = [el.getAttribute('type'), el.getAttribute('subtype'), el.getAttribute('n')].filter(Boolean).join(' ');
			if (el.getAttribute('n') && !el.getElementsByTagName('div').length && !el.getElementsByTagName('ab').length)
				return '<div class="unit"><div class="n">' + esc(el.getAttribute('n')) + '</div><div class="t">' + kids(el) + '</div></div>';
			var dl = el.getAttribute('xml:lang');
			return '<div class="grp"' + (dl ? ' lang="' + esc(dl) + '" dir="' + T3ED.textDir(dl) + '"' : '') + '>' + (lab ? '<div class="el">' + esc(lab) + '</div>' : '') + kids(el) + '</div>';
		case 'p': case 'head': case 'item': case 'l': case 'witness': case 'bibl': case 'person': case 'place': case 'msIdentifier': case 'summary': case 'origin': case 'provenance':
			return '<div class="blk"><span class="el">' + esc(t) + '</span>' + kids(el) + '</div>';
		default:
			// structural wrappers: show their name only when they carry text directly
			return kids(el);
		}
	}
	var divLang = doc.documentElement.getAttribute('xml:lang') || '';
	if (!divLang) {
		var ds = doc.getElementsByTagName('div');
		for (var i = 0; i < ds.length; i++) {
			divLang = ds[i].getAttribute('xml:lang') || '';
			if (divLang) break;
		}
	}
	if (!divLang && typeof P !== 'undefined' && P && P.item) divLang = P.item.language || '';
	var dir = divLang && T3ED.textDir(divLang) === 'rtl' ? ' dir="rtl"' : '';
	return '<div class="tei"' + dir + '>' + kids(doc.documentElement) + '</div>';
}

// a claim's value as text: lists joined, objects as "key: value", a JSON string unpacked
function claimText(v) {
	if (typeof v === 'string' && /^\s*[\[{]/.test(v)) { try { v = JSON.parse(v); } catch (e) {} }
	if (Array.isArray(v)) return v.map(claimText).join('; ');
	if (v && typeof v === 'object') return Object.keys(v).map(function(k) { return k.replace(/_/g, ' ') + ': ' + claimText(v[k]); }).join('; ');
	return v == null ? '' : String(v);
}
function renderIdentification(json) {
	var o;
	var r = T3ED.readBlock('IDENTIFICATION', json); o = r.value; if (!o) return null;
	var empty = [];
	var rows = Object.keys(o).map(function(k) {
		var v = o[k], val, conf = '', ver = '';
		var raw = v && typeof v === 'object' && !Array.isArray(v) && 'value' in v ? v.value : v;
		if (raw == null || raw === '' || raw === 'null' || (Array.isArray(raw) && !raw.length)) { empty.push(k.replace(/_/g, ' ')); return ''; }
		if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v) {
			val = claimText(v.value);
			conf = v.confidence ? '<span class="conf ' + esc(String(v.confidence).toLowerCase()) + '">' + esc(v.confidence) + '</span>' : '';
			ver = v.verify ? '<span class="verify">verify</span>' : '';
		} else val = claimText(v);
		return '<tr><td>' + esc(k.replace(/_/g, ' ')) + '</td><td>' + esc(val) + '</td><td class="u-nowrap">' + conf + ver + '</td></tr>';
	});
	if (empty.length) rows.push('<tr class="ident-empty"><td>not given</td><td class="hint" colspan="2">' + esc(empty.join(', ')) + '</td></tr>');
	return '<table class="ident">' + rows.join('') + '</table>';
}

function renderBriefs(json) {
	var o;
	try { o = T3ED.parseJSON(json, 'object'); } catch (e) { return null; }
	return '<div class="briefs">' + Object.keys(o).map(function(s) {
		var b = o[s] || {};
		return '<div class="b' + (b.applicable === false ? ' off' : '') + '"><h4>' + esc(info(s) ? info(s).label : s) + '</h4>'
			+ (b.applicable === false ? '<p><i>Not applicable: ' + esc(b.reason || '') + '</i></p>' : '<p>' + esc(b.goal || '') + '</p>')
			+ (b.traps && b.traps.length ? '<p class="hint">' + b.traps.length + ' trap' + (b.traps.length > 1 ? 's' : '') + ', ' + ((b.checks || []).length) + ' checks</p>' : '')
			+ '</div>';
	}).join('') + '</div>';
}

function renderBlock(name, text) {
	if (!text) return '<p class="hint">(empty)</p>';
	if (name === 'IDENTIFICATION') return renderIdentification(text);
	if (name === 'BRIEFS') return renderBriefs(text);
	if (name === 'WORK' || name === 'DECISIONS' && /^\s*</.test(text)) {
		var full = name === 'WORK' && view === 'assemble' ? T3ED.splice(text, P) : text;
		return renderTEI(full.replace(/<TEI[^>]*>/, '<TEI>'));
	}
	return md(text);
}

/* ===== staleness: derived from approval stamps (T3ED.staleFrom) ===== */
function phaseList(stages) {
	return stages.map(function(s) { return info(s) ? info(s).label : s; }).join(', ');
}
function staleBanner(s) {
	var from = T3ED.staleFrom(P, s);
	var mach = T3ED.isMachineApproved(P, s);
	if (!from.length) return !mach ? '' : '<div class="panel stale-banner" style="border-color:var(--t3-gold)">Autopilot approved this phase and no editor has checked it. '
		+ 'Read it: if it is right, approve it as it stands; otherwise reopen it to correct it. <button id="reapprove" class="t3-btn">Approve as it stands</button></div>';
	return '<div class="panel stale-banner" style="border-color:var(--t3-gold)">Approved before ' + esc(phaseList(from))
		+ (from.length > 1 ? ' were' : ' was') + ' changed, so this phase is out of date and does not count as done. '
		+ 'If the change does not affect it, re-approve it as it stands; otherwise reopen it to bring it up to date.'
		+ (mach ? ' Autopilot approved it and no editor has checked it, so read it first: re-approving it here marks it as reviewed.' : '')
		+ (P.phases[s].status === 'approved' ? ' <button id="reapprove" class="t3-btn">Re-approve as it stands</button>' : '') + '</div>';
}
/* ===== rail ===== */
function renderRail() {
	if (!P) {
		applyLook();
		$('#rail').html('<div class="proj">' + projectPicker() + '</div><p class="hint">No project open.</p>');
		return;
	}
	applyLook();
	var pr = T3ED.progress(P);
	var items = T3ED.STAGES.map(function(s) {
		var ph = P.phases[s];
		var mach = T3ED.isMachineApproved(P, s);
		var apNow = (typeof Autopilot !== 'undefined' && Autopilot.running && Autopilot.running()) ? Autopilot.current() : null;
		var cls = ph.status + (mach ? ' machine' : '') + (T3ED.isStale(P, s) ? ' stale' : '') + (ph.needsReview ? ' review' : '');
		var cyc = ph.cycles.filter(function(c) { return c.response; }).length;
		var why = ph.status === 'skipped' ? ' title="' + esc(ph.skipReason || 'Skipped') + '"' : '';
		// a skipped row gets its own scope link beside it (a link cannot nest inside the row's <a>)
		return '<li class="' + cls + '"' + why + '><a href="#' + s + '"' + (s === view ? ' aria-current="page"' : '') + '>'
			+ '<span class="dot"></span>' + esc(info(s).label)
			+ (apNow === s ? ' <span class="mach-flag" title="Autopilot is working on this phase now">Autopilot now</span>' : '')
			+ (mach ? ' <span class="mach-flag" title="Approved by Autopilot (' + esc(ph.approvedModel || 'a model') + '); no editor has checked it. Open the phase to approve it yourself or reopen it.">machine-approved: not reviewed</span>' : '')
			+ (T3ED.isStale(P, s) ? ' <span class="stale-flag">(out of date)</span>' : '')
			+ (ph.needsReview ? '<span class="rev-flag" title="Needs review: ' + esc(ph.needsReview) + '">⚑</span>' : '')
			+ (cyc ? '<span class="cyc" title="' + cyc + ' draft' + (cyc > 1 ? 's' : '') + ' from the model in this phase; ' + phaseSpend(s) + '">' + cyc + ' draft' + (cyc > 1 ? 's' : '') + '</span>' : '') + '</a>'
			+ (ph.status === 'skipped' && pr.inScope.indexOf(s) < 0 ? ' ' + scopeLink('Scope') : '') + '</li>';
	}).join('');
	// the rail toggle is a <button>, so it gets plain text only
	$('#rail').html('<button id="railToggle" class="rail-toggle" aria-expanded="false" aria-controls="railBody">'
		+ (T3ED.STAGES.indexOf(view) >= 0 ? esc(info(view).label) + ' <span class="hint">' + esc(phaseText(view).toLowerCase()) + ', ' + pr.done + ' done</span>' : esc(P.item.title || P.item.witness)) + '</button>'
		+ '<div class="rail-body" id="railBody"><div class="proj">' + projectPicker() + '</div>'
		+ (P.item.title && P.item.title !== P.item.witness ? '<div class="wit">' + esc(P.item.witness) + '</div>' : '')
		+ '<div class="wit">' + esc(P.item.section) + ' <button class="link" id="editSection" title="Correct the section this edition covers (for example, how many leaves)">change</button></div>'
		+ '<div class="hint">' + pr.done + ' of ' + pr.total + ' phases done · ' + scopeLink() + (function() { var o = T3ED.openClaims(P).length; return o ? ', <a href="#publish" title="Accepted or deferred along the way, not resolved">' + o + ' still to verify</a>' : ''; })() + (pr.stale && pr.stale.length ? ', ' + pr.stale.length + ' out of date: ' + pr.stale.map(function(x) { return '<a href="#' + x + '">' + esc(info(x).label) + '</a>'; }).join(', ')
			+ ' <button class="link" id="reapproveAll" title="Re-approve each out-of-date phase as it stands, in order; stops at the first that fails its checks. Phases no editor has checked stay marked “not reviewed”">re-approve all</button>' : '') + '</div>'
		+ '<div class="meter"><i style="width:' + (pr.done / pr.total * 100) + '%"></i></div>'
		+ '<ol class="phases">' + items + '</ol>' + spendLine() + lookHTML() + Backup.warning() + '</div>');
}

// the project's look: an accent colour and a text font, applied here and in the HTML export.
// The palette (light, dark, sepia, high contrast) stays the reader's choice in the top bar.
var LOOK_FONTS = [['', 'Default'], ['"Gentium Plus", "Gentium Book Plus", Georgia, serif', 'Gentium'], ['"Noto Serif", Georgia, serif', 'Noto Serif'],
	['"EB Garamond", Garamond, "Palatino Linotype", serif', 'Garamond'], ['"Estrangelo Edessa", "Noto Sans Syriac", serif', 'Syriac (Estrangelo)'], ['"Ezra SIL", "SBL Hebrew", "Noto Serif Hebrew", serif', 'Hebrew (Ezra SIL)']];
var lookKey = null;
function applyLook() {
	var lk = (P && P.look) || null, k = JSON.stringify(lk);
	if (k === lookKey || typeof T3THEME === 'undefined') return;
	lookKey = k; T3THEME.project(lk);
}
function lookHTML() {
	var lk = P.look || {};
	return '<details class="look"><summary class="hint">Project look</summary>'
		+ '<label class="hint">Accent <input type="color" id="lookAccent" value="' + esc(lk.accent || '#7a2e1f') + '"></label> '
		+ '<label class="hint">Text font <select id="lookFont">' + LOOK_FONTS.map(function(f) { return '<option value="' + esc(f[0]) + '"' + ((lk.font || '') === f[0] ? ' selected' : '') + '>' + esc(f[1]) + '</option>'; }).join('') + '</select></label> '
		+ (lk.accent || lk.font ? '<button class="link" id="lookReset">reset</button>' : '')
		+ '<p class="hint u-m0">Used here and in the HTML export. Light, dark and high contrast stay each reader’s choice.</p></details>';
}

// at the end, one list of what is still to verify: unchecked identification claims and every deferred warning
function verifyPanel() {
	var o = T3ED.openClaims(P);
	if (!o.length) return '';
	return '<div class="panel" id="verifyPanel"><h2>Still to verify (' + o.length + ')</h2><p class="u-mt0 hint">Accepted or deferred along the way, not resolved. Check these before you treat the edition as final.</p><ul class="checks">'
		+ o.map(function(x) { return '<li class="warn">' + (x.stage === 'identification' ? '' : '<a href="#' + esc(x.stage) + '">' + esc(info(x.stage).label) + '</a>: ') + esc(x.msg) + '</li>'; }).join('') + '</ul></div>';
}
function money(n) { return '$' + (n < 0.01 ? n.toFixed(4) : n.toFixed(2)); }
function kTok(n) { return n >= 1000 ? Math.round(n / 1000) + 'k' : String(n); }

function spendLine() {
	var sp = T3ED.spend(P);
	if (!sp.calls) return '';
	return '<p class="hint spend" title="As reported by the endpoint for each draft">Spent so far: '
		+ (sp.priced ? money(sp.cost) + ' · ' : '') + kTok(sp.tokens) + ' tokens in ' + sp.calls + ' draft' + (sp.calls > 1 ? 's' : '') + '</p>';
}

function projectPicker() {
	return '<select id="projPick" aria-label="Project" title="' + esc(P ? (P.item.title || P.item.witness) : 'New project') + '">'
		+ projects.map(function(p) {
			return '<option value="' + p.id + '" title="' + esc(p.item.title || p.item.witness) + '"' + (P && p.id === P.id ? ' selected' : '') + '>' + esc(p.item.title || p.item.witness) + '</option>';
		}).join('')
		+ '<option value="__new"' + (!P && !Corpus.isOn() ? ' selected' : '') + '>+ New project…</option>'
		+ '<option value="__corpus"' + (!P && Corpus.isOn() ? ' selected' : '') + '>Corpus: several works…</option>'
		+ (projects.some(function(p) { return p.sample; }) ? '' : '<option value="__sample">Sample edition (Isaiah, Marchalianus)</option>') + '</select>';
}

/* what a curator might say to the model in this phase: a checklist, and the reminder that "not visible" is an answer */
function guidancePlaceholder(s) {
	var by = {
		orient: 'Optional. For example: what the witness is and how many leaves or pages it has; which material holds the conventions to follow (e.g. R2); what to leave for later phases.',
		layout: 'Optional. For example: how many columns and lines each page has, and what is blank.',
		transcribe: 'Optional. For example: keep spacing and punctuation as written; how to mark deletions and insertions.',
		reread: 'Optional. For example: list every reading you change, and why.'
	};
	return (by[s] || 'Optional. What should the model attend to, avoid, or assume in this phase?')
		+ ' The model may answer "not visible" or "not in the materials": tell it to, rather than guess.';
}

/* ===== main ===== */
function cycleBar(m, n) {
	var steps = [['guide', 'Guide', 'h'], ['draft', 'Draft', 'm'], ['curate', 'Curate', 'h']];
	var at = { guide: 0, manual: 1, drafting: 1, curate: 2, approved: 3 }[m];
	// steps you may return to: Guide from Draft or Curate, and back to Curate from Guide if you left a draft there
	var c = P && view && lastCycle(view), back = m === 'guide' && c && c.response && c.redrafted && c.wentBack;
	return '<div class="cycle">' + steps.map(function(st, i) {
		var go = at < 3 && ((st[0] === 'guide' && at > 0) || (st[0] === 'curate' && back));
		var tip = { guide: 'You say what this phase should do', draft: 'The model writes a draft', curate: 'You check, edit and approve the draft' }[st[0]];
		return '<div class="step who-' + st[2] + (i === at ? ' on' : i < at ? ' done' : '') + (go ? ' go" role="button" tabindex="0" data-go="' + st[0] + '" title="' + (st[0] === 'guide' ? 'Back to Guide' : 'Back to the draft you left') : '') + '"' + (go ? '' : ' title="' + tip + '"') + '><b>' + (i + 1) + '</b>' + st[1]
			+ ' <span class="who ' + st[2] + '">' + (st[2] === 'h' ? 'you' : 'LLM') + '</span></div>';
	}).join('') + (n ? '<span class="n" title="Each cycle is one round: you guide, the model drafts, you curate. Redrafting starts the next cycle.">cycle ' + n + '</span>' : '') + '</div>';
}

function briefPanel(s) {
	var b = P.briefs[s];
	if (!b || T3ED.STAGES.indexOf(s) < 2) return '';
	function convArr(c) { if (typeof c === 'string' && /^\s*\[/.test(c)) { try { c = JSON.parse(c); } catch (e) {} } return Array.isArray(c) ? c : [String(c)]; }
	function list(x) { return Array.isArray(x) && x.length ? '<ul>' + x.map(function(i) { return '<li>' + esc(typeof i === 'string' ? i : JSON.stringify(i)) + '</li>'; }).join('') + '</ul>' : '<p class="hint">—</p>'; }
	return '<details class="panel brief-wrap"' + (mode(s) === 'guide' ? ' open' : '') + '><summary>The plan’s brief for this phase <span class="who m">LLM</span></summary>'
		+ '<div class="u-mt7 brief">'
		+ '<div class="full"><h4>Goal</h4><p>' + esc(b.goal || '') + '</p></div>'
		+ '<div><h4>Traps</h4>' + list(b.traps) + '</div><div><h4>Checks</h4>' + list(b.checks) + '</div>'
		+ '<div><h4>Inputs</h4><p>' + ((b.inputs || []).map(function(i) {
			var r = P.requests.filter(function(q) { return q.id === i; })[0];
			return esc(i) + (r ? ' <span class="st ' + esc(r.status) + '">(' + esc(r.status) + (r.material ? ' as ' + esc(r.material) : '') + ')</span>' : '');
		}).join(', ') || 'everything so far') + '</p></div>'
		+ '<div><h4>Output</h4><p>' + esc(b.output || '') + '</p></div>'
		+ (b.conventions ? '<div class="full"><h4>Conventions</h4>' + list(convArr(b.conventions)) + '</div>' : '')
		+ '</div><p class="u-mt6 hint">Edit briefs by reopening <a href="#plan">Plan</a>, or override them in your guidance below.</p></details>';
}

function historyPanel(s) {
	var cs = P.phases[s].cycles.filter(function(c) { return c.response; });
	var m = mode(s);
	var past = m === 'curate' ? cs.slice(0, -1) : m === 'approved' ? cs : cs;
	if (!past.length) return '';
	return '<details class="panel history"><summary>' + past.length + ' earlier draft' + (past.length > 1 ? 's' : '') + ' in this phase</summary>'
		+ past.map(function(c) {
			var kd = T3ED.cycleKind(c);
			return '<div class="c"><b>Cycle ' + esc(c.n) + '</b> <span class="kind kind-' + kd.kind + '" title="' + esc(kd.label) + '">' + esc(kd.kind.replace(/-/g, ' ')) + '</span> · ' + (c.self ? 'Written by ' + esc(c.by || 'the editor') : esc(c.model || 'pasted')) + (c.by && !c.self ? ' · ' + esc(c.by) : '') + (c.ms ? ' · ' + (c.ms / 1000).toFixed(0) + ' s' : '')
				+ (c.guidance ? '<br><span class="who h">you</span> ' + esc(c.guidance) : '')
				+ (c.feedback ? '<br><span class="who h">you</span> sent back: ' + esc(c.feedback) : '')
				+ (c.approved ? (c.autopilot ? '<br><span class="who m">Autopilot</span> machine-approved; no person has checked it' : '<br><span class="who h">you</span> approved' + (T3ED.curatedChanged(c) ? ' with edits' : '')) : '')
				+ '<div class="actions"><button type="button" class="cycCompare" data-n="' + esc(c.n) + '" title="Show what changed between this cycle and the current one">Compare with current</button>'
				+ '<button type="button" class="cycExport" data-n="' + esc(c.n) + '" title="Download this cycle’s blocks (curated where it was curated)">Export this cycle</button></div>'
				+ '</div>';
		}).join('') + '</details>';
}

// B1: an earlier cycle against the current one
function cycleWork(c) { var b = c && (Object.keys(c.curated || {}).length ? c.curated : c.blocks) || {}; return b; }
function cycleText(b) { return Object.keys(b).map(function(k) { return '=== ' + k + ' ===\n' + (typeof b[k] === 'string' ? b[k] : JSON.stringify(b[k], null, 1)); }).join('\n\n'); }
$(document).on('click', '.cycCompare', function() {
	var cs = P.phases[view].cycles, c = cs.filter(function(x) { return x.n === +$(this).data('n'); }, this)[0], cur = cs[cs.length - 1];
	if (!c || !cur) return;
	var d = T3ED.diffLines(cycleText(cycleWork(c)), cycleText(cycleWork(cur)));
	var keep = d.lines.map(function(l, i) { return l.op !== 'same' ? i : -1; }).filter(function(i) { return i >= 0; });
	var body = !d.changed ? '<p>No difference.</p>' : '<p>' + d.removed + ' line(s) only in cycle ' + c.n + ', ' + d.added + ' only in cycle ' + cur.n + '.</p><pre class="repo-diff" style="max-height:60vh">'
		+ d.lines.map(function(l, i) { return keep.some(function(k) { return Math.abs(k - i) <= 2; }) ? '<span class="' + l.op + '">' + (l.op === 'add' ? '+ ' : l.op === 'del' ? '− ' : '  ') + esc(l.text) + '</span>' : null; })
			.filter(function(x, i, a) { return x !== null || (i && a[i - 1] !== null); }).map(function(x) { return x === null ? '<span class="gap">⋯</span>' : x; }).join('\n') + '</pre>';
	T3.modal('Cycle ' + c.n + ' → cycle ' + cur.n, body);
});
$(document).on('click', '.cycExport', function() {
	var n = +$(this).data('n'), c = P.phases[view].cycles.filter(function(x) { return x.n === n; })[0];
	if (!c) return;
	var b = cycleWork(c), only = Object.keys(b).length === 1 && typeof b.WORK === 'string';
	saveAs(only ? b.WORK : cycleText(b), only ? 'application/xml' : 'text/plain', (P.item.title || 'edition').replace(/[^\w\-]+/g, '_') + '-' + view + '-cycle' + n + (only ? '.xml' : '.txt'));
});

// under the phase's name: who is responsible for it
function assignedHTML(s) {
	if (!(P.team || []).length) return '';
	var me = ''; try { me = (localStorage.getItem('thread3-collab-by') || '').trim().toLowerCase(); } catch (e) {}
	var who = T3ED.assignedTo(P, s).map(function(m) { return esc(m.name) + (me && m.name.toLowerCase() === me ? ' (you)' : ''); });
	return '<p class="hint assigned">' + (who.length ? 'Assigned to ' + who.join(', ') : 'Not assigned') + '</p>';
}
function renderMain() {
	if (!P && Corpus.isOn()) { $('#main').html(Corpus.html()); if (typeof syncEdChrome === 'function') syncEdChrome(); return; }
	if (!P) { renderStart(); if (typeof pickPhases === 'function') pickPhases(); if (typeof syncEdChrome === 'function') syncEdChrome(); return; }
	var s = view, m = mode(s), ph = P.phases[s], c = lastCycle(s);
	if (c && c.curated && c.curated.WORK && m !== 'approved') autoValidate(s);
	if (T3ED.PAGE_STAGES.indexOf(s) >= 0 && m !== 'approved') ensureInkLines();
	var head = '<div class="ph-head"><div><div class="t3-kicker">' + phaseOf(s) + '</div><h1>' + esc(info(s).label) + '</h1>' + assignedHTML(s)
		+ '<p>' + esc(info(s).blurb) + '</p><p class="hint u-m0" id="apNow">' + (typeof Autopilot !== 'undefined' && Autopilot.nowHTML ? Autopilot.nowHTML() : '') + '</p></div>'
		+ '<div class="ed-bar">'
		+ '<button type="button" id="toggleRail" title="Show or hide the phase list">Phases</button>'
		+ '<button type="button" id="toggleSide" title="Show or hide the side panel">Panel</button>'
		+ '<button type="button" id="toggleSimple" title="Show the technical controls too (export formats, model settings, repositories)">Advanced</button>'
		+ '<button type="button" id="toggleFocus" title="Focus mode: hide sidebars (Alt+F)">Focus</button>'
		+ '<button type="button" id="showShortcuts" title="Keyboard shortcuts (?)">?</button>'
		+ (m === 'approved' || m === 'skipped' ? '<button id="reopen">Reopen phase</button>' : '') + '</div></div>';
	var body = '';

	if (m === 'pending') {
		body = '<div class="panel"><p>This phase opens when <a href="#' + P.current + '">' + esc(info(P.current).label) + '</a> is approved. '
			+ 'Each phase builds only on work you have approved.</p></div>' + briefPanel(s);
		$('#main').html(head + cycleBar('guide', 0) + body);
		if (typeof syncEdChrome === 'function') syncEdChrome();
		return;
	}
	if (m === 'skipped') {
		var scopeNote = /scope/i.test(ph.skipReason || '') ? ' <span class="hint">To bring it back, tick it under Scope in the Project panel, or reopen the phase.</span>' : '';
		$('#main').html(head + '<div class="panel"><p><b>Skipped.</b> ' + esc(ph.skipReason || (ph.approved && ph.approved.NOTES) || '') + '</p>' + scopeNote + '</div>' + historyPanel(s));
		if (typeof syncEdChrome === 'function') syncEdChrome();
		return;
	}
	if (m === 'approved') {
		var a = ph.approved, ac = lastCycle(s);
		body = changePanel(ac) + staleBanner(view) + (s === 'assemble' || s === 'publish' ? verifyPanel() : '') + (s === 'assemble' ? Backup.warning() : '')
			+ T3ED.mainBlocks(s).filter(function(b) { return a[b]; }).map(function(b) {
				return '<div class="panel"><h2>' + esc(b.charAt(0) + b.slice(1).toLowerCase()) + ' <span class="who h">approved</span></h2>'
					+ '<div class="preview">' + (renderBlock(b, a[b]) || '<div class="pre">' + esc(a[b]) + '</div>') + '</div></div>';
			}).join('')
			+ (s === 'annotate' ? Interlinear.panelHTML() + Senses.panelHTML() : '')
			+ (s === 'assemble' ? '<div class="panel"><h2>The edition</h2><p>Your edition is complete.</p><div class="act-groups">'
				+ '<div class="act-grp"><span class="act-lbl">Reading &amp; print</span>'
				+ '<button class="primary" id="dlEdition">Download edition.xml</button>'
				+ '<button id="dlEditionHTML" title="A reading edition: text and translation facing, apparatus, parallels, commentary">Download as a web page</button>'
				+ '<button id="dlEditionDoc" title="Word-compatible document with facing text and translation, apparatus and commentary">Download Word (.doc)</button>'
				+ '<button id="printEdition" title="Opens the reading edition; use the print dialog’s “Save as PDF”">Print or save as PDF</button></div>'
				+ foldGroup('moreFormats', 'More formats', '<div class="act-grp"><span class="act-lbl">Books</span>'
				+ '<button id="dlEditionTex" title="LaTeX critical edition source (.tex)">Download LaTeX (.tex)</button>'
				+ '<button id="dlEditionEpub" title="EPUB 3 e-book of the reading edition (.epub)">Download EPUB (.epub)</button>' + '</div>'
				+ '<div class="act-grp"><span class="act-lbl">Interchange &amp; IIIF</span>'
				+ '<button id="dlIIIFAnno" title="W3C/IIIF Open Annotation List JSON for manuscript viewers">IIIF annotations</button>'
				+ '<button id="dlIIIF3" title="IIIF Presentation 3 manifest: the page image with the transcription as an annotation layer, for Mirador or Universal Viewer">IIIF manifest (v3)</button>'
				+ '<button id="dlPAGE" title="PAGE XML, one file per page with METS, with the line polygons and baselines kept on import: corrected text for eScriptorium or Transkribus as HTR ground truth">PAGE XML (zip)</button>'
				+ '<button id="dlALTO" title="ALTO v4, one file per page with METS">ALTO (zip)</button></div>')
				+ '</div></div>' : '')
			+ (s === 'catalogue' ? '<div class="panel"><h2>Quires</h2><p class="hint">A sketch of the gatherings from the collation formula and folio numbers.</p><div class="actions"><button id="quireView">Quire view</button></div><p class="hint"><a href="https://hebrewpalaeography.com/" target="_blank" rel="noopener">Compare with dated hands (HebrewPal)</a></p></div>' : '')
			+ (ph.imported ? '<div class="panel"><h2>Imported <span class="who h">' + esc(ph.imported.file) + '</span></h2><p class="hint">Imported ' + esc(ph.imported.date.slice(0, 10)) + '. The checks below were run on it as on a draft; reopen the phase to correct it.</p><div id="checks">' + checksHTML(ph.importChecks || []) + '</div></div>' : '')
			+ (a.WORK && s !== 'publish' && typeof phaseExportsHTML === 'function' ? phaseExportsHTML(s) : '')
			+ (a.WORK && (s === 'transcribe' || s === 'reread') && typeof Boxes !== 'undefined' && Boxes.panelHTML(s) ? '<div class="panel">' + Boxes.panelHTML(s) + '</div>' : '')
			+ (a.WORK && !aiOff() ? DraftCheck.panelHTML(s, null) + Signs.panelHTML(s) : '')
			+ (s === 'odd' ? '<div class="panel"><h2>The schema</h2><div class="actions"><button class="primary" id="dlODD">Download odd.xml</button></div></div>' : '')
			+ (s === 'publish' ? publishPanel() : '')
			+ (P.current ? '<div class="actions"><span class="sp"></span><a class="t3-btn primary" href="#' + P.current + '">Continue to ' + esc(info(P.current).label) + ' →</a></div>' : '')
			+ historyPanel(s);
		$('#main').html(sampleBanner() + head + cycleBar('approved', ph.cycles.length) + body);
		if (typeof syncEdChrome === 'function') syncEdChrome();
		return;
	}

	body += briefPanel(s) + toolsPanel(s);
	if (m === 'guide' && aiOff()) {
		body += '<div class="panel"><h2><span class="who h">you</span> Write this phase</h2>'
			+ '<p class="u-mt0 hint">This project works without AI. Open the phase and type the work; the checks, the diff and approval work as usual.</p>'
			+ (s === 'collate' ? '<p class="hint" id="baselineNote">' + (baselineNote() || 'Aligning with the witnesses THREAD3 holds…') + '</p>' : '')
			+ '<div class="actions">' + draftButtons() + '<span class="sp"></span>'
			+ (s !== 'orient' && s !== 'plan' && s !== 'assemble' ? '<button id="skipPhase">' + (oneWitnessCollate(s) ? 'Skip Collate and Apparatus' : 'Skip this phase') + '</button>' : '') + '</div>'
			+ '</div>'
			+ (s === 'collate' ? libraryPanel() : '');
	}
	else if (m === 'guide') {
		var prev = c && c.redrafted ? c : null;
		body += '<div class="panel"><h2><span class="who h">you</span> Guide the model' + (prev ? ' — cycle ' + (ph.cycles.length + 1) : '') + '</h2>'
			+ '<p class="u-mt0 hint">' + guideHint(s) + '</p>'
			+ (s === 'collate' ? '<p class="hint" id="baselineNote">' + (baselineNote() || 'Aligning with the witnesses THREAD3 holds…') + '</p>' : '')
			+ '<label for="guidance">Your guidance for the model (sent with the next draft)</label><textarea class="guide" id="guidance" placeholder="' + esc(guidancePlaceholder(s)) + '">' + esc(P.phases[s].draftGuidance || '') + '</textarea>'
			+ (T3ED.pages(P, s).length > 1 ? '<label class="hint" style="display:block;margin:.4rem 0"><input type="checkbox" id="byPage"' + (P.phases[s].byPage === false ? '' : ' checked') + '/> Draft page by page: ' + T3ED.pages(P, s).length + ' pages, one reply each, joined into one draft for you to curate</label>' : '')
			+ (s === 'annotate' ? Interlinear.guideHTML() : '')
			+ (s === 'transcribe' || s === 'reread' ? '<label class="hint" style="display:block;margin:.4rem 0"><input type="checkbox" id="useStrips"' + (P.strips === false ? '' : ' checked') + '/> Send each page’s columns at full resolution after the whole page. The model sees the marks better; each call costs more.</label>' + Signs.panelHTML(s) : '')
			+ briefConflictHTML(s)
			+ '<div class="actions">' + draftButtons() + '<span class="sp"></span>'
			+ (s !== 'orient' && s !== 'plan' && s !== 'assemble' ? '<button id="skipPhase">' + (oneWitnessCollate(s) ? 'Skip Collate and Apparatus' : 'Skip this phase') + '</button>' : '') + '</div>'
			+ (c && c.error ? '<p class="err">' + esc(c.error) + '</p>' : '')
			+ '<p class="hint" id="estimate"></p>'
			+ '<details class="u-mt8"><summary class="u-pointer hint">Preview the prompt</summary><div class="pre" id="promptPreview"></div></details>'
			+ '</div>'
			+ (s === 'collate' ? libraryPanel() : '');
	}
	else if (m === 'drafting') {
		if (busy[view]) {
			body += '<div class="panel drafting"><div class="spinner"></div><div class="u-grow"><b>' + esc(modelName(view)) + '</b> is drafting the ' + esc(info(s).label.toLowerCase()) + ' phase…'
			+ '<div class="hint" id="elapsed">' + (busy[s] && busy[s].stage2 ? busy[s].stage2 + ' · ' : '') + 'elapsed 0 s</div>'
			+ '<div class="pre" id="streamPreview" style="display:none;margin-top:.5rem;max-height:140px;font-size:.74rem"></div></div><button id="cancelDraft">Cancel</button></div>';
		} else {
			// Autopilot owns this phase (between its draft call and machine-approval/redraft): viewing only
			var apLock = (typeof Autopilot !== 'undefined' && Autopilot.lockFor) ? Autopilot.lockFor(view) : '';
			body += '<div class="panel"><p class="u-mt0"><b>Autopilot is working on this phase (' + esc(apLock || 'working') + ').</b> '
				+ 'Viewing only: Autopilot owns the phase from drafting through checking to machine-approval or redraft, so editing and Approve are disabled here until it lets go.</p>'
				+ '<div class="actions"><button type="button" class="apStopBtn">Stop Autopilot</button></div></div>';
		}
	}
	else if (m === 'manual') {
		body += '<div class="panel"><h2><span class="who m">LLM</span> Draft in another chat</h2>'
			+ '<p class="u-mt0 hint">' + (T3LLM.ready() ? '' : 'No model is connected. ') + 'Copy this prompt into any chat model (attach the listed images), then paste its whole reply below. '
			+ 'Or <a href="#" data-tab="model">connect a model</a> to draft directly.</p>'
			+ (c.manualStep === 'blind' ? '<p class="hint"><b>Step 1 of 2: a blind reading.</b> Send each prompt in a fresh chat with only its image(s): the model must not see the first transcription. Paste the replies, and THREAD3 then prepares the reread prompts, which carry this reading.</p>'
				: c.manualStep === 'adjudicate' ? '<p class="hint"><b>Step 2 of 2: the reread.</b> Each prompt carries the blind reading.</p>' : '')
			+ (c.manualPages ? '<p class="hint">Page by page: send each page’s prompt in a fresh chat with only that page’s image, and paste each reply in its box. THREAD3 joins them into one draft.</p>'
				+ c.manualPages.map(function(mp, i) {
					return '<h3>Page ' + (i + 1) + ' of ' + c.manualPages.length + ': ' + esc(mp.label) + '</h3>'
						+ '<div class="pre manualPagePrompt" data-i="' + i + '">' + esc(mp.prompt) + '</div>'
						+ '<div class="actions"><button class="copyPagePrompt" data-i="' + i + '">Copy page ' + (i + 1) + ' prompt</button><button class="pasteReply" data-target=".pastedPage[data-i=' + i + ']">Paste page ' + (i + 1) + ' reply</button></div>'
						+ '<textarea class="code pastedPage" data-i="' + i + '" style="min-height:140px" placeholder="Reply for page ' + (i + 1) + '"></textarea>';
				}).join('')
			: '<div class="pre" id="manualPrompt">' + esc(c.prompt || '') + '</div>'
			+ '<div class="actions"><button id="copyPrompt">Copy prompt</button><span class="hint">' + promptSize(c.prompt) + '</span><button class="pasteReply" data-target="#pasted" title="Fill the box below from the clipboard">Paste from clipboard</button></div>'
			+ replyFormatHTML(s)
			+ '<textarea class="code" id="pasted" style="min-height:180px" placeholder="=== WORK ===\n…\n=== STATUS ===\ndone"></textarea>')
			+ '<div class="actions"><button class="primary" id="usePasted">Use this reply</button><button id="cancelManual">Back</button></div></div>';
	}
	else if (m === 'curate') {
		body += curatePanel(s, c);
	}
	$('#main').html(head + cycleBar(m, ph.cycles.length) + body + historyPanel(s));
	if (m === 'guide') updatePromptPreview();
	if (typeof mountEditors === 'function') mountEditors();
	if (typeof enhanceCurate === 'function') enhanceCurate();
	if (typeof syncEdChrome === 'function') syncEdChrome();
}

function sampleBanner() {
	if (!P || !P.sample || P.sampleSeen) return '';
	return '<div class="banner"><div><b>This is the sample edition.</b> An editor approved Orient and Plan; the later phases are machine-approved and not reviewed, so read it as an example, not a checked edition. See each phase’s guidance, draft and checks '
		+ 'using the phase list on the left and the cycle history at the foot. To try a phase yourself, use “Reopen phase”. Your own work starts from “+ New project…”.</div>'
		+ '<span class="sp"></span><button id="closeSampleBanner">Got it</button></div>';
}

function guideHint(s) {
	var h = {
		orient: 'Tell the model what you already know: the witness, where the section is, the conventions you want, the edition you will follow.',
		plan: 'Steer the plan: which phases matter, which to switch off, which comparators to use, the traps you know about.',
		transcribe: 'Point out what to watch: hands, abbreviations, damaged lines, letters easily confused in this script.',
		reread: 'Before rereading, a blind second transcription is made from the images alone; the model then adjudicates every difference.',
		collate: 'Name the witnesses to compare and what counts as a variant. Witnesses whose text THREAD3 holds are aligned by algorithm first; the model classifies and explains, and its draft is checked against that alignment.',
		translate: 'Say how literal, which lexical choices to keep consistent, how to render names.',
		assemble: 'The model assembles every approved part into one TEI document; THREAD3 checks it is well-formed and every pointer resolves.'
	};
	return h[s] || 'Anything you want this phase to do differently from its brief.';
}

// before a paid draft: elements the brief or the phase needs that the approved schema forbids (T3ED.phaseSchema)
function briefConflictHTML(s) {
	var ps = T3ED.phaseSchema(P, s);
	if (!ps || !ps.conflicts.length) return '';
	return '<div class="block brief-conflict"><p class="u-m0 warn">The approved schema does not allow '
		+ ps.conflicts.map(function(r) { return '<code>' + esc(r.element) + '</code> (' + esc(r.module) + (r.named ? ', named in the brief' : ', usually needed here') + ')'; }).join(', ')
		+ '. The prompt tells the model to use allowed elements instead; if this phase really needs them, change the schema first.</p>'
		+ '<div class="actions"><button id="reopenSchema">Reopen Schema</button></div></div>';
}

function draftButtons() {
	var align = view === 'collate'
		? '<button id="draftAlign" title="Align this witness with the witnesses THREAD3 holds, by algorithm alone: no model, the same result every time">Align algorithmically</button>'
		: view === 'apparatus' && T3ED.approvedWork(P, 'collate')
		? '<button id="draftApparatus" title="Build the apparatus from the approved collation, by rule alone">Build from the collation</button>'
		: view === 'translate' && T3ED.projectGlosses(P)
		? '<button id="draftGlosses" title="A first draft from the glosses in Annotate, in their reading order and aligned word by word. No model is used">Start from the interlinear</button>'
		: '';
	var c = lastCycle(view), hasPrev = !!(c && c.redrafted);
	var mf = T3ED.modelFor ? T3ED.modelFor(P, view, '') : { cls: '', tier: '' }, ownModel = (P.models || {})[view] || '';
	if (aiOff()) return align + '<button class="primary" id="draftSelf" title="Open this phase for curation with ' + (c && c.curated && Object.keys(c.curated).length ? 'the last draft' : 'its blocks ready') + ', and type the work yourself">Write it yourself</button>';
	var self = '<button id="draftSelf" title="Skip the model: open this phase for curation with ' + (c && c.curated && Object.keys(c.curated).length ? 'the last draft' : 'its blocks ready') + ', and type the work yourself">Write it yourself</button>';
	return align + (T3LLM.ready()
		? '<button class="primary" id="draft">Draft with ' + esc(modelName(view).split('/').pop()) + '</button>'
			+ '<label class="phase-model" title="The model this phase drafts with. Leave blank to use the ' + esc(mf.tier || 'project') + ' tier model (' + esc(mf.model || T3LLM.settings().model) + ')' + (view === 'reread' ? '; the blind independent reading uses it too' : '') + ' — a ' + esc(mf.cls) + ' task.">Model <input id="phaseModel" name="t3-phase-model" autocomplete="off" data-lpignore="true" data-1p-ignore list="phaseModelList" placeholder="' + esc(mf.model || 'project model') + '" value="' + esc(ownModel) + '" style="width:13em"><span class="hint"> ' + esc((mf.cls || '') + ' · ' + (mf.tier || '')) + '</span><datalist id="phaseModelList">' + T3LLM.SUGGESTED.map(function(m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist></label>'
			+ (hasPrev ? '<button id="draftFresh" title="Draft again from the materials and your guidance, without sending the previous draft">Redraft from scratch</button>' : '')
			+ '<button id="draftManual" title="Copy the prompt to another chat model">Draft in another chat</button>'
		: '<button class="primary" id="draftManual">Prepare prompt</button><a href="#" data-tab="model">Connect a model to draft directly</a>') + self;
}

/*
	The deterministic collation baseline (thread3-baseline.js): rebuilt when
	the approved text or the materials change, kept on the project so the
	checks and the model's prompt can use it.
*/
function baselineKey() {
	var a = ['normalize', 'reread', 'transcribe'].map(function(s) { return P.phases[s].approved ? P.phases[s].approved.WORK || '' : ''; }).join('|');
	return a.length + ':' + (P.materials || []).map(function(m) { return m.id + (m.siglum || '') + (m.text || '').length; }).join(',')
		+ ':' + JSON.stringify(P.rules || []) + ':' + JSON.stringify((P.collationSettings || {}).ignore || []) + ':' + ((P.collationSettings || {}).algorithm || '') + ':' + ((P.collationSettings || {}).match || '');
}

/*
	Witnesses the editor adds for collation (T3BASE.witnessTEI): pasted or
	loaded text, one verse to a line, or TEI with <ab n>. Each becomes a
	project material with its siglum.
*/
function libraryPanel() {
	return '<details class="panel" id="libPanel"><summary><b>Add a witness</b> <span class="hint">— more witnesses, a fuller alignment</span></summary>'
		+ '<p class="hint">Paste a witness’s text with each verse starting on its own line with its reference (“1:16 λούσασθε …”, or “16 λούσασθε …” with the chapter given after the book), read a printed page by OCR, or load TEI with &lt;ab n="…"&gt; or &lt;div n="…"&gt; (such as the CLLG corpora). '
		+ 'It becomes one of this project’s materials, and Collate aligns it with this witness. Use only texts you may use.</p>'
		+ '<div class="libform"><label>Siglum<input id="libSig" placeholder="e.g. S"></label><label>Book<input id="libBook" value="' + esc(P.baseline && P.baseline.book || '') + '" placeholder="e.g. Isa, or Isa 1 for verse numbers alone"></label>'
		+ '<label>Shelfmark (optional)<input id="libShelf" placeholder="e.g. London, BL, Add. 43725"></label><label>Source and licence<input id="libSrc" placeholder="Where the text comes from"></label>'
		+ '<label class="full">Text<textarea id="libText" rows="6"></textarea></label></div>'
		+ '<div class="actions"><button class="primary" id="libAdd">Add witness</button><label class="t3-btn" title="Plain text with verse references, TEI with &lt;ab n&gt;, or collation units (JSON) from the Standalone Collation Editor or transcribEdit">Load a file…<input type="file" id="libFile" accept=".txt,.xml,.tei,.json" hidden></label><span class="hint" id="libMsg"></span></div>'
		+ '<p class="hint" style="margin-top:6px;font-size:11px;">Tip: For historical Greek printed editions with ligatures, high-accuracy Kraken/eScriptorium ATR models are available from Inria CLLG (Zenodo 10.5281/zenodo.21295924 & 10.5281/zenodo.24077352).</p>'
		+ '</details>';
}

// the size of a copy-paste prompt, so the student knows it all went across
function promptSize(t) {
	t = t || '';
	return t.length.toLocaleString() + ' characters, about ' + Math.round(t.length / 4000) + 'k tokens';
}
// the blocks a pasted reply must carry, with their headers and shapes (core.js BLOCK_SHAPES)
function replyFormatHTML(s) {
	var need = T3ED.mainBlocks(s).concat(['NOTES', 'STATUS']).filter(function(b, i, a) { return a.indexOf(b) === i; });
	return '<details class="hint reply-format"><summary>What the reply must contain</summary><p class="u-my3">Each block starts with its header on a line of its own. A block the reply leaves out can still be written in Curate.</p><ul>'
		+ need.map(function(b) { var sh = T3ED.BLOCK_SHAPES[b]; return '<li><code>=== ' + esc(b) + ' ===</code>' + (sh ? ': ' + esc(sh.describe) : b === 'STATUS' ? ': done, need_materials or not_applicable' : '') + '</li>'; }).join('')
		+ '</ul></details>';
}

// a one-witness Collate has nothing to compare, and so neither has Apparatus: one skip covers both
function oneWitnessCollate(s) {
	if (s !== 'collate') return false;
	var c = lastCycle('collate'), w = String((c && c.curated && c.curated.WORK) || '');
	return !!w && (w.match(/<witness\b/g) || []).length < 2 && !/<app\b/.test(w);
}
