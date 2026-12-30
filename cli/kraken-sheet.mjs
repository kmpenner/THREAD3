/*
	cli/kraken-sheet.mjs - the page kraken-sheet writes: one HTML file holding a page image and the lines read from it, each
	under its own piece of the image, to be corrected by hand. It needs no server and sends nothing; the corrections are
	kept in the browser and downloaded as JSON.
*/
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const MARKS = [['acute', '\u0301'], ['grave', '\u0300'], ['circumflex', '\u0342'], ['smooth', '\u0313'], ['rough', '\u0314'], ['diaeresis', '\u0308'], ['overline', '\u0305']];

// runs in the page: add the mark to the letter before the cursor, or take it away
export function mark(t, c) {
	const N = s => s.normalize('NFC'), at = t.selectionStart, m = t.value.slice(0, at).match(/\P{M}\p{M}*$/u), order = '\u0313\u0314\u0308\u0301\u0300\u0342\u0305';
	if (!m) return;
	const a = [...m[0].normalize('NFD')], had = a.slice(1), next = (had.includes(c) ? had.filter(x => x !== c) : had.concat(c)).sort((x, y) => order.indexOf(x) - order.indexOf(y));
	const head = t.value.slice(0, m.index) + N(a[0] + next.join(''));
	t.value = head + t.value.slice(at); t.focus(); t.setSelectionRange(head.length, head.length);
}

// runs in the page
function page(mark) {
	const D = JSON.parse(document.getElementById('data').textContent), $ = i => document.getElementById(i), K = 'thread3-lines-' + D.project + '-' + D.page + '-' + D.lines.length, N = s => s.normalize('NFC');
	let kept = {}, last = null;
	try { kept = JSON.parse(localStorage[K] || '{}'); } catch (e) { /* nothing kept */ }
	const state = () => D.lines.map((l, i) => ({ id: l.id, read: l.read, corrected: N($('t' + i).value), unsure: $('u' + i).checked }));
	const show = () => {
		const s = state(), n = s.filter(l => l.corrected !== N(l.read)).length;
		s.forEach((l, i) => $('t' + i).classList.toggle('changed', l.corrected !== N(l.read)));
		$('said').textContent = n + ' of ' + s.length + ' lines changed';
		try { localStorage[K] = JSON.stringify(Object.fromEntries(s.map(l => [l.id, [l.read, l.corrected, l.unsure]]))); } catch (e) { $('said').textContent += '. This browser does not keep them: download before you close the page'; }
	};
	D.lines.forEach((l, i) => {
		const k = kept[l.id], t = $('t' + i), same = k && k[0] === l.read;
		t.value = same ? k[1] : l.read; $('u' + i).checked = !!(same && k[2]);
		t.oninput = show; t.onfocus = () => { last = t; }; $('u' + i).onchange = show; $('r' + i).onclick = () => { t.value = l.read; show(); };
		if ($('k' + i)) $('k' + i).onclick = () => { t.value = l.known; show(); };
	});
	document.querySelectorAll('[data-mark]').forEach(b => {
		b.onmousedown = e => e.preventDefault();
		b.onclick = () => { if (last) { mark(last, b.dataset.mark); show(); } };
	});
	// lines matched to the boxes by their number alone, or to a known text by a rough reading: the editor says that they
	// stand under their own images
	const same = $('same');
	if (same) { same.checked = false; $('save').disabled = true; same.onchange = () => { $('save').disabled = !same.checked; }; }
	$('save').onclick = () => {
		show();
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([JSON.stringify({ thread3: 'corrected lines', project: D.project, page: D.page, matched: same ? same.checked : undefined, boxes: D.boxes, lines: state() }, null, 1)], { type: 'application/json' }));
		a.download = 'corrected-' + D.page.replace(/\.\w+$/, '') + '.json'; a.click();
	};
	const im = $('whole');
	const draw = () => D.lines.forEach((l, i) => {
		const q = l.points.split(' ').map(p => p.split(',').map(Number)), xs = q.map(p => p[0]), ys = q.map(p => p[1]), c = $('c' + i), sx = im.naturalWidth / (D.width || im.naturalWidth), sy = im.naturalHeight / (D.height || im.naturalHeight);
		// room on both sides, for a large initial that hangs in the margin
		const h = Math.max(...ys) - Math.min(...ys), x0 = Math.max(0, Math.min(...xs) - h * 1.5), x1 = Math.min(D.width || 1e9, Math.max(...xs) + h * .6), y0 = Math.max(0, Math.min(...ys) - h * .1), y1 = Math.max(...ys) + h * .1, k = Math.min(3, 1400 / ((x1 - x0) * sx));
		c.width = Math.round((x1 - x0) * sx * k); c.height = Math.round((y1 - y0) * sy * k);
		c.getContext('2d').drawImage(im, x0 * sx, y0 * sy, (x1 - x0) * sx, (y1 - y0) * sy, 0, 0, c.width, c.height);
	});
	if (im.complete && im.naturalWidth) draw(); else im.onload = draw;
	show();
}

export function sheetHTML(d) {
	const greek = /greek|^(grc|gre|el)\b/i.test(d.language), dir = d.rtl ? ' dir="rtl"' : '';
	const data = JSON.stringify({ project: d.project, page: d.page, width: d.width, height: d.height, boxes: d.boxes, lines: d.lines }).replace(/</g, '\\u003c');
	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(d.title)}</title><style>
body{font:16px/1.4 system-ui,sans-serif;max-width:1000px;margin:0 auto;padding:0 16px 60px;background:#fbfaf7;color:#222}
header{position:sticky;top:0;background:#fbfaf7;padding:10px 0;border-bottom:1px solid #ccc}h1{font-size:20px;margin:0 0 4px}p{margin:4px 0}
section{margin:22px 0}canvas{max-width:100%;display:block}.row{display:flex;gap:10px;align-items:center;margin-top:4px;flex-wrap:wrap}.row>label:first-child{width:24px;color:#555}
input[type=text]{flex:1;min-width:200px;font:26px "Gentium Plus","SBL Greek","SBL Hebrew","Abyssinica SIL","Noto Serif Ethiopic","Noto Sans Syriac","Noto Serif",serif;padding:3px 8px;border:1px solid #888;border-radius:4px;background:#fff;color:#111}
input.changed{border-color:#b45309;background:#fff7ed}.unsure{white-space:nowrap}button{font:inherit;padding:4px 10px}#whole{display:none}.check{border-left:4px solid #b45309;background:#fff7ed;padding:6px 10px}</style></head>
<body><header><h1>${esc(d.title)}</h1>
<p>Correct each line to match the image: only what you can see on the page, in the manuscript's own spelling, even where an edition differs. Tick <b>unsure</b> where you cannot tell, and empty a line that is not part of the text. Your changes are kept in this browser.</p>
${d.boxes ? `<p class="check"><b>First, compare the first and last lines with their images.</b> The lines were matched to the line boxes by number only, so all of them can be one or two lines off. If they are, correct nothing here: set the boxes right in Line boxes, save, and make this page again.<br><label><input type="checkbox" id="same"> Every line stands under its own image</label></p>\n` : ''}${d.from ? `<p class="check"><b>These lines come from ${esc(d.from)}, not from a reading of this image.</b> A machine matched them to the page. The scribe may have written something else, and accents may stand in the text that are not on the page: go by the image.${d.boxes ? '' : `<br><label><input type="checkbox" id="same"> I have compared every line with its image</label>`}</p>\n` : ''}${greek ? `<p>On the letter before the cursor: ${MARKS.map(([n, c]) => `<button type="button" data-mark="${c}" title="Add or remove ${n}">${n}</button>`).join(' ')}</p>\n` : ''}<p><button type="button" id="save"><b>Download corrections</b></button> <span id="said" role="status"></span></p></header>
<img id="whole" alt="" src="${d.image}">
${d.lines.map((l, i) => `<section><canvas id="c${i}" role="img" aria-label="Line ${i + 1}"></canvas><div class="row"><label for="t${i}">${i + 1}</label><input type="text" id="t${i}"${dir} spellcheck="false" autocomplete="off" autocapitalize="off"><label class="unsure"><input type="checkbox" id="u${i}"> unsure</label><button type="button" id="r${i}" aria-label="Undo the changes to line ${i + 1}">Undo</button></div>${l.why ? `<p class="check">Look closely: ${esc(l.why)}.${l.known && l.known !== l.read ? ` The known text may have: <span${dir}>${esc(l.known)}</span> <button type="button" id="k${i}">Use this</button>` : ''}</p>` : ''}</section>`).join('\n')}
<script type="application/json" id="data">${data}</script>
<script>(${page.toString()})(${mark.toString()});</script></body></html>
`;
}
