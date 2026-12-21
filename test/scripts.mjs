/*
	The browser scripts a vm-based test loads. 'thread3-edition' stands for
	its parts in js/edition/ (in the order thread3-edition.js names them)
	followed by thread3-edition.js itself; 'thread3-tools' likewise stands for
	its parts in js/tools/.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Tests write temporary folders here; a fresh clone has none.
fs.mkdirSync(path.join(ROOT, 'scratch'), { recursive: true });

function partsOf(file, dir) {
	const src = fs.readFileSync(path.join(ROOT, 'js', file + '.js'), 'utf8');
	const m = new RegExp("\\[([^\\]]*)\\]\\.forEach\\(function\\(f\\) \\{ require\\('\\./" + dir + "/'").exec(src);
	return m ? m[1].split(',').map(s => dir + '/' + s.trim().replace(/'/g, '').replace(/\.js$/, '')) : [];
}
export function editionParts() { return partsOf('thread3-edition', 'edition'); }
export function toolsParts() { return partsOf('thread3-tools', 'tools'); }
export function publishParts() { return partsOf('thread3-publish', 'publish'); }

export function scripts(names) {
	return names.flatMap(n => n === 'thread3-edition' ? ['lib/greek-lemma-mappings/alt-mapping'].concat(editionParts(), n) : n === 'thread3-tools' ? toolsParts().concat(n) : n === 'thread3-publish' ? ['lib/hebrew-translit/hebrew-translit.min'].concat(publishParts(), n) : [n])
		.map(n => path.join(ROOT, 'js', n + '.js'));
}
