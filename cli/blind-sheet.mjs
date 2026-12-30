/*
	cli/blind-sheet.mjs - the two pages of blind-check: one on which a second reader types what the line images show, with
	nothing of the text in it, and one on which the editor settles the lines read differently, without being told which
	reading is the edition's. Each is one HTML file that needs no server and sends nothing.
*/
import { MARKS, mark } from './kraken-sheet.mjs';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// runs in the page
function page(mark) {
	const D = JSON.parse(document.getElementById('data').textContent), $ = i => document.getElementById(i), K = 'thread3-blind-' + D.project + '-' + D.seed + '-' + D.step;
	let kept = {}, last = null;
	try { kept = JSON.parse(localStorage[K] || '{}'); } catch (e) { /* nothing kept */ }
	const picked = i => (document.querySelector(`[name=p${i}]:checked`) || {}).value || '';
	const state = () => D.lines.map((l, i) => D.step === 'read' ? { key: l.key, text: $('t' + i).value.normalize('NFC').trim(), unread: $('u' + i).checked } : { key: l.key, pick: picked(i), text: $('t' + i).value.normalize('NFC').trim() });
	const ok = l => D.step === 'read' ? l.unread || l.text : l.pick && (l.pick !== 'other' || l.text);
	const who = () => D.step === 'read' ? { name: $('name').value.trim(), kind: $('kind').value } : null;
	const show = () => {
		const s = state(), n = s.filter(ok).length, w = who(), all = n === s.length && (!w || w.name && w.kind);
		$('save').disabled = !all;
		$('said').textContent = `${n} of ${s.length} lines done` + (n === s.length && !all ? '. Say who read them, at the top' : '');
		try { localStorage[K] = JSON.stringify({ s, w }); } catch (e) { $('said').textContent += '. This browser does not keep them: finish before you close the page'; }
	};
	const old = new Map((kept.s || []).map(l => [l.key, l]));
	D.lines.forEach((l, i) => {
		const k = old.get(l.key), t = $('t' + i);
		if (k) { t.value = k.text; if (D.step === 'read') $('u' + i).checked = k.unread; else if (k.pick) document.querySelector(`[name=p${i}][value=${k.pick}]`).checked = true; }
		t.onfocus = () => { last = t; };
		t.oninput = () => { if (D.step !== 'read' && t.value) document.querySelector(`[name=p${i}][value=other]`).checked = true; show(); };
	});
	if (kept.w && $('name')) { $('name').value = kept.w.name; $('kind').value = kept.w.kind; }
	document.querySelectorAll('input:not([type=text]),select').forEach(e => { e.onchange = show; });
	if ($('name')) $('name').oninput = show;
	document.querySelectorAll('[data-mark]').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => { if (last) { mark(last, b.dataset.mark); last.oninput(); } }; });
	$('save').onclick = () => {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([JSON.stringify({ thread3: 'blind ' + D.step, project: D.project, seed: D.seed, reader: who() || undefined, lines: state() }, null, 1)], { type: 'application/json' }));
		a.download = `blind-${D.step}-${D.seed}.json`; a.click();
	};
	show();
}

export function blindHTML(d) {
	const greek = d.marks && /greek|^(grc|gre|el)\b/i.test(d.language), dir = d.rtl ? ' dir="rtl"' : '', read = d.step === 'read';
	const data = JSON.stringify({ project: d.project, seed: d.seed, step: d.step, lines: d.lines.map(l => ({ key: l.key })) }).replace(/</g, '\\u003c');
	const box = i => `<input type="text" id="t${i}"${dir} aria-label="Line ${i + 1}" spellcheck="false" autocomplete="off" autocapitalize="off">`;
	const pick = (i, v, s) => `<label class="pick"><input type="radio" name="p${i}" value="${v}"> ${s}</label>`;
	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(d.title)}</title><style>
body{font:16px/1.4 system-ui,sans-serif;max-width:1000px;margin:0 auto;padding:0 16px 60px;background:#fbfaf7;color:#222}
header{position:sticky;top:0;background:#fbfaf7;padding:10px 0;border-bottom:1px solid #ccc}h1{font-size:20px;margin:0 0 4px}p{margin:6px 0}
section{margin:26px 0}img{max-width:100%;display:block;margin-bottom:6px}.t,input[type=text]{font:26px "Gentium Plus","SBL Greek","SBL Hebrew","Abyssinica SIL","Noto Serif Ethiopic","Noto Sans Syriac","Noto Serif",serif}
input[type=text]{width:100%;box-sizing:border-box;padding:3px 8px;border:1px solid #888;border-radius:4px;background:#fff;color:#111}#name{font:inherit;width:16em}
.pick{display:block;padding:4px 0}button,select{font:inherit;padding:4px 10px}.no{color:#555}</style></head>
<body><h1>${esc(d.title)}</h1>
${read ? `<p>These ${d.lines.length} lines were drawn at random. Type what you see on each image, in the manuscript's own spelling. Do not look the text up, in an edition or anywhere else, and do not repair the scribe's mistakes. Letters are what count${d.marks ? ', and accents and marks that you can see' : '; accents are not checked, so leave them out'}. Capitals, punctuation and word division are not compared. If parts of other lines show above or below, leave them out.</p>
<p>For a letter you cannot read, type <b>?</b>. If you can read nothing of a line, tick <b>cannot read</b>.</p>
<p><label>Who is reading: <input type="text" id="name"></label> <label>Have you worked on this text? <select id="kind"><option value="">Choose</option><option value="other">No, I have not worked on it</option><option value="own">Yes, I have worked on it</option><option value="model">A language model did the reading</option></select></label></p>
<p class="no">Your name appears on the published edition as the reader of this check.</p>`
		: `<p>On these ${d.lines.length} lines the edition and the second reader differ. For each, choose the reading that matches the image. You are not told which is the edition's, and their order changes from line to line. Capitals, punctuation and word division do not count${d.marks ? '' : ', and neither do accents'}.</p>`}
<header>${greek ? `<p>On the letter before the cursor: ${MARKS.map(([n, c]) => `<button type="button" data-mark="${c}" title="Add or remove ${n}">${n}</button>`).join(' ')}</p>\n` : ''}<p><button type="button" id="save"><b>Download the ${read ? 'readings' : 'decisions'}</b></button> <span id="said" role="status"></span></p></header>
${d.lines.map((l, i) => `<section><p class="no">${i + 1}. ${esc(l.where)}</p><img alt="Line ${i + 1} on the image" src="${l.crop}">${read ? `${box(i)}<label class="pick"><input type="checkbox" id="u${i}"> cannot read</label>`
		: pick(i, 'a', `<span class="t"${dir}>${esc(l.a)}</span>`) + pick(i, 'b', `<span class="t"${dir}>${esc(l.b)}</span>`) + pick(i, 'other', 'Neither. The line says:') + box(i) + pick(i, 'open', 'The image does not settle it')}</section>`).join('\n')}
<script type="application/json" id="data">${data}</script>
<script>(${page.toString()})(${mark.toString()});</script></body></html>
`;
}
