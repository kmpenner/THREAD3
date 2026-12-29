/*
	cli/commands-models.mjs - `thread3 models`: show how each phase's model is
	resolved (stage -> task class -> tier -> model -> family), with bench cost
	estimates; write a preset from data/model-routing.json into project.tiers;
	--check flags vision/effort problems, and with --live models OpenRouter has retired. Part of the CLI split (Phase A);
	model-routing plan R4.
*/
import { fs, path, ROOT, T3ED, load, save } from './lib.mjs';

function routing() {
	return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'model-routing.json'), 'utf8'));
}
function benchCost(data, model, stage) {
	const tasks = (data.stageTasks || {})[stage] || [], costs = (data.taskCosts || {})[model] || {};
	let sum = 0, found = false;
	for (const t of tasks) {
		if (t === '*s') {
			const vs = Object.entries(costs).filter(function(x) { return x[0].endsWith('-s'); }).map(function(x) { return x[1]; });
			if (vs.length) { sum += vs.reduce(function(a, b) { return a + b; }, 0) / vs.length; found = true; }
		} else if (costs[t] != null) { sum += costs[t]; found = true; }
	}
	return found ? sum : null;
}
const EFFORT_RANK = { none: 0, minimal: 1, low: 2, medium: 3, high: 4 };

export const modelsCommands = {
	async models(dir, o) {
		const data = routing();
		const registry = {};
		for (const preset of Object.values(data.presets)) for (const e of Object.values(preset)) registry[e.model] = e;
		const hasProject = dir && fs.existsSync(dir);
		const project = hasProject ? load(dir) : null;
		if (o.check) {
			const problems = [];
			for (const [pname, preset] of Object.entries(data.presets)) for (const [tier, e] of Object.entries(preset))
				if ((tier === 'vision' || tier === 'visionTop') && !e.vision) problems.push(pname + '.' + tier + ': ' + e.model + ' has no vision but sits on a vision tier');
			if (o.live) {
				const res = await fetch('https://openrouter.ai/api/v1/models');
				if (!res.ok) throw new Error('OpenRouter: HTTP ' + res.status);
				const live = new Map((await res.json()).data.map(function(m) { return [m.id, m]; }));
				for (const [pname, preset] of Object.entries(data.presets).concat(project ? [['project', Object.fromEntries(Object.entries(project.tiers || {}).map(function(t) { return [t[0], { model: t[1] }]; }))]] : [])) for (const [tier, e] of Object.entries(preset)) {
					const m = live.get(e.model);
					if (!m) problems.push(pname + '.' + tier + ': ' + e.model + ' is not served by OpenRouter now');
					else if ((tier === 'vision' || tier === 'visionTop') && !((m.architecture || {}).input_modalities || []).includes('image')) problems.push(pname + '.' + tier + ': ' + e.model + ' does not read images');
				}
			}
			if (project) {
				for (const [tier, model] of Object.entries(project.tiers || {})) {
					const e = registry[model];
					if (!e) continue;
					if ((tier === 'vision' || tier === 'visionTop') && !e.vision) problems.push(tier + ' ' + model + ': no vision support on a vision tier');
					if (project.effort != null && (EFFORT_RANK[e.minEffort] ?? 0) > (EFFORT_RANK[project.effort] ?? 0))
						problems.push(tier + ' ' + model + ' needs effort >= ' + e.minEffort + ', project effort is ' + project.effort);
				}
				if (project.effort == null) console.log('note: project sets no effort; minEffort not checked');
			}
			if (problems.length) { problems.forEach(function(p) { console.log('FLAG: ' + p); }); process.exitCode = 1; }
			else console.log('models --check: no problems found');
			return;
		}
		let tiers = (project && project.tiers) || {};
		if (o.preset) {
			const preset = data.presets[o.preset];
			if (!preset) throw new Error('unknown preset ' + o.preset + ' (economy|balanced|best)');
			tiers = {};
			for (const [t, e] of Object.entries(preset)) tiers[t] = e.model;
		}
		if (o.write) {
			if (!project) throw new Error('--write needs a project directory');
			if (!o.preset) throw new Error('--write needs --preset economy|balanced|best');
			project.tiers = tiers;
			save(dir, project);
			console.log('wrote preset ' + o.preset + ' into ' + dir + ' (project.tiers)');
		}
		const view = project ? Object.assign({}, project, { tiers: tiers }) : { tiers: tiers, materials: [], models: {} };
		console.log('stage        class      tier     model                                     family     source  est. $ (bench v2.1 median)');
		for (const s of T3ED.STAGES) {
			const r = T3ED.modelFor(view, s, '');
			const c = r.model ? benchCost(data, r.model, s) : null;
			console.log(s.padEnd(12) + ' ' + r.cls.padEnd(10) + ' ' + r.tier.padEnd(8) + ' ' + (r.model || '(project model)').padEnd(40) + ' ' + (r.model ? T3ED.family(r.model) : '').padEnd(10) + ' ' + r.source.padEnd(7) + ' ' + (c == null ? '—' : c.toFixed(4)));
		}
		console.log('bench ' + data.bench + ', provisional (Gate 1 open); estimates are median answer costs per bench task. Presets only fill ids: nothing here runs a paid model.');
	}
};
