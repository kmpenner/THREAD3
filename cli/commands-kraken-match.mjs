/*
	cli/commands-kraken-match.mjs - for a manuscript that is already transcribed elsewhere: Kraken's rough reading finds
	where each page and line stands in that transcription, and the lines take their text from it. Nobody has checked them
	yet: kraken-sheet asks the editor to, and kraken-train passes over the page until that is done. The rules are in
	js/edition/known-text.js.
*/
import { fs, path, T3ED, load, save } from './lib.mjs';
import { textOf } from './commands-check.mjs';
import { putText } from './commands-kraken.mjs';

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, flat = s => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();
const ENDS = /begins or ends/;
// a file, or every text file of a folder in the order of the numbers in their names
function source(from) {
	if (!fs.statSync(from).isDirectory()) return T3ED.knownText(fs.readFileSync(from, 'utf8'));
	const files = fs.readdirSync(from).filter(f => /\.(xml|txt)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
	if (!files.length) throw new Error(`there is no .xml or .txt file in ${from}`);
	return files.map(f => T3ED.knownText(fs.readFileSync(path.join(from, f), 'utf8'))).join(' ');
}
// the record of a match that is still what the text of the page says, and that nobody has checked
export function unchecked(p, g) {
	const m = (p.linesMatched || {})[g.image];
	return m && !(p.linesChecked || {})[g.image] && g.lines.some(l => m.texts[l.id] !== undefined && m.texts[l.id] === flat(l.text)) ? m : null;
}

export const krakenMatchCommands = {
	async 'kraken-match'(dir, o) {
		if (typeof o.text !== 'string') throw new Error('give --text, a file or folder with the transcription of this manuscript (TEI or plain text)');
		if (!o.diplomatic && !o.show) throw new Error("is this transcription diplomatic: what this scribe wrote, in this scribe's spelling? If so, add --diplomatic. The text of an edition, or of another manuscript, must not be put under these lines. --show compares the two and changes nothing");
		const p = load(dir), work = textOf(p, 'transcribe');
		if (!work) throw new Error('there is no reading to match: read the pages first with kraken');
		const known = source(o.text), all = T3ED.tiePages(p, work, textOf(p, 'layout')), done = p.linesChecked || {}, want = typeof o.pages === 'string' ? o.pages.split(',').map(s => s.trim()).filter(Boolean) : null;
		const is = (g, w) => g.image === w || g.image.replace(/\.\w+$/, '') === w, lost = (want || []).filter(w => !all.pages.some(g => is(g, w)));
		if (lost.length) throw new Error(`not among the pages whose lines have a place on the image: ${lost.join(', ')}. There are ${all.pages.map(g => g.image).join(', ') || 'none'}`);
		const pages = all.pages.filter(g => !want || want.some(w => is(g, w)));
		if (!pages.length) throw new Error('no line of this text has a known place on an image');
		let xml = all.work, last = null, some = false;
		const matched = { ...p.linesMatched }, notes = [];
		for (const g of pages) {
			if (done[g.image]) { console.log(`${g.image}: left as it is, because you have corrected it.`); continue; }
			const before = (p.linesMatched || {})[g.image], reading = l => before && before.texts[l.id] === flat(l.text) && before.was[l.id] !== undefined ? before.was[l.id] : l.text;
			const r = T3ED.matchKnown(g.lines.map(l => ({ id: l.id, text: reading(l) })), known, { marks: !o['no-marks'] });
			if (!r.fits) { console.log(`${g.image}: NOT MATCHED. The reading is no more like this text than chance would make it, so nothing was changed.`); continue; }
			some = true;
			if (last && r.from < last.from) console.log(`${g.image}: this page stands before ${last.image} in the known text. Is that right?`);
			last = { from: r.from, image: g.image };
			// what is weak keeps Kraken's reading, with the known text beside it on the correction page
			const use = r.lines.filter(l => l.text && (!l.why || ENDS.test(l.why))), weak = r.lines.filter(l => l.why), said = r.lines.filter(l => l.why && !ENDS.test(l.why));
			console.log(`${g.image}: ${use.length} of ${many(g.lines.length, 'line')} matched, ${(100 * r.like).toFixed(0)}% of the letters read alike.${weak.length ? ` ${many(weak.length, 'line')} to look at closely:` : ''}`);
			const no = new Map(g.lines.map((l, i) => [l.id, i + 1]));
			for (const l of said) console.log(`  line ${no.get(l.id)}: kept as read, ${l.why}`);
			const ends = weak.filter(l => ENDS.test(l.why)).map(l => no.get(l.id));
			if (ends.length) console.log(`  line${ends.length > 1 ? 's' : ''} ${ends.join(', ')}: a letter or two at the beginning or end may belong to the next line`);
			if (o.show) { for (const l of r.lines) console.log(`  ${String(no.get(l.id)).padStart(3)}${l.why ? '?' : ' '} ${l.text || '(none)'}`); continue; }
			const t = T3ED.takeLines(xml, use.map(l => ({ id: l.id, read: g.lines[no.get(l.id) - 1].text, corrected: l.text, unsure: true }))), held = new Set(t.held.map(h => h.id));
			for (const h of t.held) console.log(`  line ${no.get(h.id)}: not changed, ${h.why}`);
			xml = t.xml;
			// nobody has looked at these words yet, and the text says so
			for (const l of use) if (!held.has(l.id)) xml = xml.replace(new RegExp(`(<lb\\b[^>]*\\bfacs="#${l.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>)([^<]*)`), (_, lb, s) => lb + s.replace(/\S+/g, w => `<w cert="low">${w}</w>`));
			const put = use.filter(l => !held.has(l.id));
			matched[g.image] = { at: new Date().toISOString(), from: path.basename(path.resolve(o.text)), like: +r.like.toFixed(3), texts: Object.fromEntries(put.map(l => [l.id, flat(l.text)])), was: Object.fromEntries(g.lines.map(l => [l.id, flat(reading(l))])),
				readBy: before && before.readBy || (p.phases.transcribe.cycles.slice().reverse().find(c => c.model && !/^(the editor|a known text)$/.test(c.model)) || {}).model || p.lineReading && p.lineReading.by || '',
				weak: Object.fromEntries([...weak.map(l => [l.id, { why: l.why, text: l.text || '' }]), ...t.held.map(h => [h.id, { why: h.why, text: h.text }])]) };
			notes.push(`${g.image}: ${put.length} of ${many(g.lines.length, 'line')} took their text from ${path.basename(path.resolve(o.text))}, matched by a rough reading and not checked against the image.`);
		}
		if (o.show) { if (some) console.log('Nothing was changed. To put the lines in the text, leave out --show and add --diplomatic.'); }
		else if (notes.length) {
			p.linesMatched = matched;
			putText(p, 'transcribe', T3ED.untie(xml), notes.join('\n'), 'a known text');
			save(dir, p);
			console.log(`The lines are in the text as a draft, matched and not checked. Kraken is not taught from them until you have looked at each page: kraken-sheet ${dir}`);
		}
		if (!some && pages.some(g => !done[g.image])) process.exitCode = 2;
	}
};
