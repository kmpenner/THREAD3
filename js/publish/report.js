/*
	publish/report.js - project run report (HTML summary and CSV table).
	Part of T3PUB (thread3-publish.js).
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc');

	function dur(ms) {
		if (ms == null) return '';
		var s = Math.round(ms / 1000);
		return s < 60 ? s + ' s' : s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h';
	}
	function money(n) { return n ? '$' + (n < 0.01 ? n.toFixed(4) : n.toFixed(2)) : ''; }
	function kTok(n) { return n ? (n >= 1000 ? Math.round(n / 1000) + 'k' : String(n)) : ''; }
	function clip(t, n) { t = String(t || ''); return t.length > n ? t.slice(0, n) + '…' : t; }

	function report(r, opts) {
		opts = opts || {};
		var ph = r.phases;
		var drafts = ph.reduce(function(n, p) { return n + p.drafts; }, 0);
		var back = ph.reduce(function(n, p) { return n + p.sentBack.length; }, 0);
		var modelMs = ph.reduce(function(n, p) { return n + p.modelMs; }, 0);
		var open = ph.reduce(function(n, p) { return n + p.finalProblems.length; }, 0);
		var models = [];
		ph.forEach(function(p) { p.models.forEach(function(m) { if (models.indexOf(m) < 0) models.push(m); }); });
		var status = function(p) {
			return p.status === 'skipped' ? 'skipped' + (p.skipReason ? ' <span class="type">(' + esc(clip(p.skipReason, 60)) + ')</span>' : '') : esc(p.status);
		};
		var pc = function(x) { return (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%'; };
		var firstScore = function(p) { var f = p.scores && p.scores[0]; return f ? pc(f.cer) + ' / ' + pc(f.wer) : ''; };
		var rows = ph.map(function(p) {
			var fc = p.finalChecks, e = p.edited;
			return '<tr><td><a href="#' + p.stage + '">' + esc(p.label) + '</a></td><td>' + status(p) + '</td><td class="n">' + (p.drafts || '') + '</td>'
				+ '<td class="n">' + (p.sentBack.length || '') + '</td>'
				+ '<td>' + (fc.error ? '<span class="bad">' + fc.error + ' error</span> ' : '') + (fc.warn ? '<span class="warnc">' + fc.warn + ' warning</span>' : '') + (!fc.error && !fc.warn && p.drafts ? '<span class="good">clean</span>' : '') + '</td>'
				+ '<td class="n">' + (e ? (e.changed ? e.changed + ' of ' + e.of + ' lines' : 'none') : '') + '</td>'
				+ '<td class="n">' + firstScore(p) + '</td>'
				+ '<td class="n">' + dur(p.modelMs || null) + '</td><td class="n">' + kTok(p.tokens) + '</td><td class="n">' + money(p.cost) + '</td></tr>';
		}).join('\n');
		var axes = (r.axisLabels || []).map(function(a) {
			var n = ph.reduce(function(t, p) { return t + ((p.axes || {})[a[0]] || 0); }, 0);
			return '<tr><td>' + esc(a[1]) + '</td><td class="n">' + n + '</td><td>' + ph.filter(function(p) { return (p.axes || {})[a[0]]; }).map(function(p) { return esc(p.label) + ' ' + p.axes[a[0]]; }).join(', ') + '</td></tr>';
		}).join('\n');
		var detail = ph.filter(function(p) { return p.drafts || p.guidance.length; }).map(function(p) {
			var raised = Object.keys(p.raised).map(function(k) { return esc(k) + ' ×' + p.raised[k]; }).join(', ');
			return '<section id="' + p.stage + '"><h3>' + esc(p.label) + '</h3><dl>'
				+ '<dt>Drafts</dt><dd>' + p.drafts + (p.models.length ? ' by ' + esc(p.models.join(', ')) : '') + (p.span ? ', over ' + dur(p.span) : '') + '</dd>'
				+ (p.guidance.length ? '<dt>Editor’s guidance</dt><dd>' + p.guidance.map(function(g) { return '<blockquote>' + esc(clip(g, 600)) + '</blockquote>'; }).join('') + '</dd>' : '')
				+ (raised ? '<dt>Checks raised, all drafts</dt><dd>' + raised + '</dd>' : '')
				+ (p.sentBack.length ? '<dt>Sent back</dt><dd>' + p.sentBack.map(function(f) { return '<blockquote>' + esc(clip(f, 400)) + '</blockquote>'; }).join('') + '</dd>' : '')
				+ (p.finalProblems.length ? '<dt>Still open when approved</dt><dd><ul>' + p.finalProblems.map(function(k) { return '<li><span class="' + (k.level === 'error' ? 'bad' : 'warnc') + '">' + esc(k.level) + '</span> ' + esc(clip(k.msg, 300)) + '</li>'; }).join('') + '</ul></dd>' : '')
				+ (p.edited ? '<dt>Editor’s changes to the last draft</dt><dd>' + (p.edited.changed ? p.edited.changed + ' of ' + p.edited.of + ' lines (' + Math.round(p.edited.share * 100) + '%)' : 'approved as drafted') + '</dd>' : '')
				+ (p.scores && p.scores.length ? '<dt>Each draft against the approved text</dt><dd>' + p.scores.map(function(x) { return 'cycle ' + x.n + ' (' + esc(x.model) + '): CER ' + pc(x.cer) + ', WER ' + pc(x.wer); }).join('<br>') + ' <span class="type">over ' + p.scores[0].chars + ' characters</span></dd>' : '')
				+ '</dl></section>';
		}).join('\n');
		var css = (P.CSS || '') + '\n' + [
			'table { border-collapse: collapse; width: 100%; font-size: .88rem; } th, td { border-bottom: 1px solid var(--rule); padding: .3rem .45rem; text-align: left; vertical-align: top; }',
			'th { font: 600 .75rem system-ui, sans-serif; color: var(--soft); text-transform: uppercase; letter-spacing: .03em; } td.n { text-align: right; white-space: nowrap; }',
			'.bad { color: #a01c1c; } .warnc { color: #a35a00; } .good { color: #2c6e3f; }',
			'.summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: .6rem; margin: 1rem 0; }',
			'.summary div { border: 1px solid var(--rule); border-radius: 6px; padding: .5rem .7rem; } .summary b { display: block; font-size: 1.3rem; }',
			'.summary span { font-size: .8rem; color: var(--soft); }',
			'dl { display: grid; grid-template-columns: 13rem 1fr; gap: .3rem 1rem; font-size: .92rem; } dt { color: var(--soft); } dd { margin: 0; }',
			'blockquote { margin: 0 0 .4rem; padding-left: .6rem; border-left: 2px solid var(--rule); font-size: .88rem; white-space: pre-wrap; }',
			'section { break-inside: avoid; }'
		].join('\n');
		var box = function(v, l) { return '<div><b>' + v + '</b><span>' + l + '</span></div>'; };
		return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
			+ '<title>Report: ' + esc(r.title) + '</title><style>' + css + '</style></head><body>\n'
			+ '<header><h1>Project report: ' + esc(r.title) + '</h1><div class="meta">'
			+ '<p>' + esc([r.witness, r.section].filter(Boolean).join(', ')) + '</p>'
			+ '<p>Scope: ' + esc(r.scope) + (r.created ? ' · begun ' + esc(r.created.slice(0, 10)) : '') + (r.updated ? ' · last changed ' + esc(r.updated.slice(0, 10)) : '') + '</p>'
			+ (models.length ? '<p>Model' + (models.length > 1 ? 's' : '') + ': ' + esc(models.join(', ')) + '</p>' : '')
			+ '</div></header>\n'
			+ '<div class="summary">' + box(r.done + ' / ' + r.total, 'phases done') + box(drafts, 'drafts') + box(back, 'sent back to the model')
			+ box(open, 'problems open at approval') + box(dur(modelMs) || '–', 'model time') + box(kTok(r.spend.tokens) || '–', 'tokens')
			+ (r.spend.priced ? box(money(r.spend.cost), 'cost reported') : '') + '</div>\n'
			+ ((r.randomCheck || []).length ? '<h2>Random check of the transcription</h2><p>' + r.randomCheck.map(esc).join(' ') + '</p>\n' : '')
			+ '<h2>Phases</h2><table><thead><tr><th>Phase</th><th>Status</th><th>Drafts</th><th>Sent back</th><th>Last checks</th><th>Edited</th><th title="Character and word error rate of the first model draft against the approved text">First draft CER / WER</th><th>Model time</th><th>Tokens</th><th>Cost</th></tr></thead><tbody>' + rows + '</tbody></table>\n'
			+ (axes ? '<h2>Checks by kind of safeguard</h2><p>Problems raised across all drafts, grouped by the five axes of Strutz (2026).</p><table><thead><tr><th>Axis</th><th>Raised</th><th>Phases</th></tr></thead><tbody>' + axes + '</tbody></table>\n' : '')
			+ '<h2>Phase by phase</h2>' + detail + '\n'
			+ '<footer>Report generated by THREAD3' + (opts.date ? ', ' + esc(opts.date) : '') + '. CER and WER are the character and word error rates of a model draft’s text (markup and notes left out) against the approved text. “Edited” counts lines of the work that differ between the model’s last draft and what was approved. Costs are as each endpoint reported them.</footer>\n'
			+ '</body></html>\n';
	}

	function csvCell(v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

	function reportCSV(r) {
		var head = ['phase', 'status', 'drafts', 'sent_back', 'final_errors', 'final_warnings', 'lines_edited', 'lines_in_draft', 'first_draft_cer', 'first_draft_wer', 'model_seconds', 'tokens', 'cost', 'models'];
		return [head.join(',')].concat(r.phases.map(function(p) {
			return [p.stage, p.status, p.drafts, p.sentBack.length, p.finalChecks.error || 0, p.finalChecks.warn || 0,
				p.edited ? p.edited.changed : '', p.edited ? p.edited.of : '', p.scores && p.scores[0] ? p.scores[0].cer.toFixed(4) : '', p.scores && p.scores[0] ? p.scores[0].wer.toFixed(4) : '', Math.round(p.modelMs / 1000), p.tokens, p.cost ? p.cost.toFixed(6) : '', p.models.join(' ')].map(csvCell).join(',');
		})).join('\n') + '\n';
	}

	P.report = report; P.reportCSV = reportCSV;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
