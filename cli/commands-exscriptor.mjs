/*
	cli/commands-exscriptor.mjs - Exscriptor-inspired CLI commands:
	  - guard:  PreToolUse policy for agent harnesses (no hand edits to derived
	            files, no reading secrets/keys, paid calls only under a cap).
	  - replay: score target + sentinel pages against approved text to verify
	            a prompt or rule change without regressions.
*/
import { fs, path, T3ED, load, stageOf } from './lib.mjs';

const DERIVED_RE = /(?:^|[\\/])(?:dist|site|history|phases)[\\/]|(?:^|[\\/])(?:thread3|project)\.json$/i;
const SECRET_PATH_RE = /(?:^|[\\/])(?:\.env(?:\.[^\\/]*)?|id_(?:rsa|ed25519)|credentials\.json|secrets?\.(?:json|ya?ml|txt)|\.netrc)$/i;
const SECRET_CMD_RE = /\b(?:OPENROUTER_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY)\b|(?:^|\s)(?:cat|head|tail|less|grep|awk|sed)\s+[^\n]*\.env\b/i;
const PAID_CMD_RE = /\b(?:openrouter\.ai|generativelanguage\.googleapis\.com|api\.openai\.com|api\.anthropic\.com)\b|\bmodel-trial\b[^|;&\n]*\s--run\b/i;

export function evaluateGuard(event, opts = {}) {
	const tool = String(event.tool_name || event.tool || '');
	const inp = event.tool_input || event.input || {};
	const targetPath = String(inp.file_path || inp.path || event.path || '');
	const cmd = String(inp.command || event.cmd || '');
	const isWrite = /^(?:Write|Edit|MultiEdit|NotebookEdit|write_file|edit_file)$/i.test(tool);
	const isRead = /^(?:Read|read_file|Grep|grep_search)$/i.test(tool);

	if (isWrite && targetPath && DERIVED_RE.test(targetPath)) {
		return { allow: false, rule: 'derived_file', reason: `Hand-editing derived or managed file "${targetPath}" is blocked; use THREAD3 CLI commands (curate/accept/ingest) instead.` };
	}
	if ((isRead || isWrite) && targetPath && SECRET_PATH_RE.test(targetPath)) {
		return { allow: false, rule: 'secret_path', reason: `Accessing secret or credential file "${targetPath}" is blocked by guard policy.` };
	}
	if (cmd && SECRET_CMD_RE.test(cmd)) {
		return { allow: false, rule: 'secret_cmd', reason: 'Reading API keys or .env secrets from shell commands is blocked by guard policy.' };
	}
	if (cmd && PAID_CMD_RE.test(cmd)) {
		const cap = opts.cap != null ? Number(opts.cap) : (process.env.THREAD3_SPEND_CAP != null ? Number(process.env.THREAD3_SPEND_CAP) : null);
		const spent = Number(opts.spent || 0);
		if (cap == null || Number.isNaN(cap) || cap <= 0) {
			return { allow: false, rule: 'paid_no_cap', reason: 'Paid API call blocked: no spend cap granted (set --cap USD or THREAD3_SPEND_CAP).' };
		}
		if (spent >= cap) {
			return { allow: false, rule: 'paid_over_cap', reason: `Paid API call blocked: project spend ($${spent.toFixed(4)}) has reached cap ($${cap.toFixed(4)}).` };
		}
	}
	return { allow: true, rule: 'ok', reason: 'Allowed by THREAD3 guard policy.' };
}

function splitPages(xml) {
	const pages = {};
	let cur = 'all';
	String(xml || '').replace(/<note\b[\s\S]*?<\/note>/g, '').split(/(<pb\b[^>]*\/?>)/).forEach(part => {
		const pb = /^<pb\b([^>]*)\/?>$/.exec(part);
		if (pb) {
			const n = /\sn="([^"]*)"/.exec(pb[1]);
			cur = n ? n[1].trim() : String(Object.keys(pages).length + 1);
			if (!(cur in pages)) pages[cur] = '';
		} else {
			pages[cur] = (pages[cur] || '') + part;
		}
	});
	const clean = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
	const out = {};
	for (const [k, v] of Object.entries(pages)) {
		const t = clean(v);
		if (t) out[k] = t;
	}
	return out;
}

function lev(a, b) {
	const m = a.length, n = b.length;
	if (!m) return n;
	if (!n) return m;
	let prev = Array.from({ length: n + 1 }, (_, j) => j);
	for (let i = 1; i <= m; i++) {
		const cur = [i];
		for (let j = 1; j <= n; j++) {
			cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
		}
		prev = cur;
	}
	return prev[n];
}

export function scoreReplay(goldXml, hypXml, opts = {}) {
	const gold = splitPages(goldXml), hyp = splitPages(hypXml);
	const targets = (opts.targets || []).filter(Boolean);
	const sentinels = (opts.sentinels || []).filter(Boolean);
	const maxSentinelCer = opts.maxSentinelCer != null ? Number(opts.maxSentinelCer) : 0.02;
	const scoreOne = pg => {
		const g = gold[pg] || '', h = hyp[pg] || '';
		const dist = lev(g, h);
		const cer = g.length ? dist / g.length : (h.length ? 1 : 0);
		return { page: pg, goldChars: g.length, hypChars: h.length, edits: dist, cer: Number(cer.toFixed(4)) };
	};
	const keys = Object.keys(gold);
	const targetList = targets.length ? targets : keys;
	const targetScores = targetList.map(scoreOne);
	const sentinelScores = sentinels.map(scoreOne);
	const sentinelFailed = sentinelScores.filter(s => s.cer > maxSentinelCer);
	return {
		targets: targetScores,
		sentinels: sentinelScores,
		gate: sentinelFailed.length ? 'fail' : 'pass',
		sentinelFailed: sentinelFailed.map(s => s.page)
	};
}

export const exscriptorCommands = {
	guard(dir, o) {
		let spent = 0;
		try {
			const p = load(dir);
			if (T3ED.spend) spent = Number(T3ED.spend(p).total || 0);
		} catch {}
		if (o.hook) {
			const raw = fs.readFileSync(0, 'utf8').trim();
			const ev = raw ? JSON.parse(raw) : {};
			const res = evaluateGuard(ev, { cap: o.cap, spent });
			if (!res.allow) { console.error(res.reason); process.exit(2); }
			return;
		}
		const res = evaluateGuard({ tool: o.tool || '', path: o.path || '', cmd: o.cmd || '' }, { cap: o.cap, spent });
		console.log(JSON.stringify(res));
		if (!res.allow) process.exit(2);
	},

	replay(dir, o) {
		const p = load(dir);
		const stage = stageOf(o.stage || 'transcribe');
		const ph = p.phases[stage];
		const gold = ph && ph.approved && ph.approved.WORK;
		if (!gold) throw new Error(`no approved ${stage} WORK to score against`);
		let hyp = '';
		if (o.hyp) hyp = fs.readFileSync(o.hyp, 'utf8');
		else {
			const cyc = ph.cycles[ph.cycles.length - 1];
			hyp = (cyc && (cyc.curated?.WORK || cyc.blocks?.WORK)) || '';
		}
		if (!hyp) throw new Error('no hypothesis text (pass --hyp FILE or have a draft cycle)');
		const splitList = s => s ? String(s).split(',').map(x => x.trim()).filter(Boolean) : [];
		const report = scoreReplay(gold, hyp, {
			targets: splitList(o.targets),
			sentinels: splitList(o.sentinels),
			maxSentinelCer: o['max-sentinel-cer']
		});
		if (o.out) fs.writeFileSync(o.out, JSON.stringify(report, null, 2));
		console.log(JSON.stringify(report, null, 2));
		if (report.gate === 'fail') process.exit(1);
	}
};
