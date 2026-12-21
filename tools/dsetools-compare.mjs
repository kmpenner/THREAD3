#!/usr/bin/env node
/*
	Compare THREAD3 with the nearest tools in DSETools 2.1 (Martignano,
	https://doi.org/10.5281/zenodo.24085262, CC BY-NC-SA 4.0). The catalogue
	is not redistributed here: download DSETools2.1-Software-Tools.csv into
	data/third-party/dsetools/ (or pass its path) and run
		node tools/dsetools-compare.mjs [path/to/Software-Tools.csv]
	Prints a Markdown table, plus the catalogue's tools that mention LLMs.
*/
import fs from 'node:fs';

const file = process.argv[2] || 'data/third-party/dsetools/Software-Tools.csv';

// RFC 4180 CSV: quoted fields may hold commas, quotes ("") and newlines.
export function parseCSV(text) {
	const rows = []; let row = [], f = '', q = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (q) {
			if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
			else if (c === '"') q = false;
			else f += c;
		} else if (c === '"') q = true;
		else if (c === ',') { row.push(f); f = ''; }
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && text[i + 1] === '\n') i++;
			row.push(f); rows.push(row); row = []; f = '';
		} else f += c;
	}
	if (f || row.length) { row.push(f); rows.push(row); }
	const head = rows.shift().map(h => h.replace(/^﻿/, ''));
	return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] || ''])));
}

const NEAR = {
	'Image and transcription': ['T-Pen', 'FromThePage', 'eScriptorium', 'Arkindex', 'OCR4all', 'MANU', 'SCRIPTORIVM'],
	'Collation': ['CollateX', 'Juxta', 'ChrysoCollate', 'HyperCollate', 'Aquilign'],
	'ITSEE (VMR lineage)': ['Online Transcription Editor (OTE)', 'Standalone Collation Editor', 'Apparatus Explorer'],
};

if (import.meta.url === `file://${process.argv[1]}`) {
	const tools = parseCSV(fs.readFileSync(file, 'utf8'));
	const by = Object.fromEntries(tools.map(t => [t.Name, t]));
	const cell = s => (s || '—').replace(/\|/g, '/').replace(/\s+/g, ' ').replace(/,/g, ', ');
	console.log(`DSETools 2.1: ${tools.length} tools\n`);
	console.log('| Group | Tool | Activities | Input | Output | Licence | Status |\n| --- | --- | --- | --- | --- | --- | --- |');
	for (const [g, names] of Object.entries(NEAR)) for (const n of names) {
		const t = by[n]; if (!t) { console.log(`| ${g} | ${n} | (not in catalogue) | | | | |`); continue; }
		console.log(`| ${g} | ${n} | ${cell(t['Research Activities'])} | ${cell(t['Input Format'])} | ${cell(t['Output Format'])} | ${cell(t.License)} | ${cell(t.Status)} |`);
	}
	const llm = tools.filter(t => /\b(LLM|large language model|GPT|generative AI|vision.language)\b/i.test(t.Description + ' ' + t['Research Activities']));
	console.log(`\nTools whose entry mentions LLMs/generative AI: ${llm.length ? llm.map(t => t.Name).join(', ') : 'none'}`);
}
