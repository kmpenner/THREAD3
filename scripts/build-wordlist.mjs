#!/usr/bin/env node
/*
	Build a word list for the unknown-word check from a folder of TEI files:
	one Syriac form (letters only) and its count to a line.

	  node scripts/build-wordlist.mjs FOLDER OUT.tsv --name NAME [--source URL] [--licence L] [--date YYYY-MM-DD]

	Words come from <body>, without notes, and without words a file marks as
	unclear, supplied or abbreviated.
*/
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T3ED = require('../js/thread3-edition.js');

const about = {}, at = [];
for (let i = 2; i < process.argv.length; i++) {
	const m = /^--(name|source|licence|date)$/.exec(process.argv[i]);
	if (m) about[m[1]] = process.argv[++i]; else at.push(process.argv[i]);
}
if (at.length !== 2 || !about.name) { console.error('usage: build-wordlist.mjs FOLDER OUT.tsv --name NAME [--source URL] [--licence L] [--date YYYY-MM-DD]'); process.exit(1); }
const count = Object.create(null);
let files = 0, words = 0;
for (const f of fs.readdirSync(at[0], { recursive: true }).filter(f => /\.xml$/i.test(f)).sort()) {
	const body = /<body\b[\s\S]*<\/body>/.exec(fs.readFileSync(path.join(at[0], f), 'utf8'));
	if (!body) continue;
	files++;
	for (const w of T3ED.textWords(body[0])) if (!w.marked) { count[w.word] = (count[w.word] || 0) + 1; words++; }
}
if (!words) { console.error('No Syriac words found.'); process.exit(1); }
fs.writeFileSync(at[1], T3ED.wordListText(count, about));
console.log(`${files} texts, ${words} words, ${Object.keys(count).length} forms -> ${at[1]}`);
