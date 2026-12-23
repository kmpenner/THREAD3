/*
	publish/suggest.js - "Suggest a correction" on the published reading page.
	Part of T3PUB.

	suggestScript(repo, title) -> the <script> a page carries, or '' when repo
	is not owner/name. It adds a button to each verse or line, and a form that
	opens a filled-in GitHub issue in a new tab. The reader submits it there,
	so the page needs no server, no token and no account of ours. The issue's
	headings are the ones T3ED.readSuggestion reads back. The buttons are made
	by the script, so they never reach the search index or the site's API.
*/
(function(P) {
	// runs in the published page, alone: nothing outside this function is in scope there
	function reader(c) {
		var d = document, LAYERS = [['col-norm', 'Text'], ['col-dipl', 'Transcription'], ['col-trans', 'Translation']], cur = null, picked = '';
		function el(tag, props, kids) { var e = d.createElement(tag); Object.keys(props || {}).forEach(function(k) { if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]); }); (kids || []).forEach(function(k) { e.append(k); }); return e; }
		function plain(v) {
			var x = v.cloneNode(true);
			x.querySelectorAll('.vn,.facs,.t3-id,.mnote,.ln,.fnref,.sug').forEach(function(n) { n.remove(); });
			return x.textContent.replace(/\s+/g, ' ').trim();
		}
		d.head.append(el('style', { textContent: '.sug{font:.75rem/1 system-ui,sans-serif;margin-left:.4rem;padding:.2rem .35rem;border:1px solid #94a3b8;border-radius:4px;background:none;color:inherit;opacity:.65;cursor:pointer;user-select:none}.sug:hover,.sug:focus{opacity:1}'
			+ '#sugForm{max-width:34rem;width:calc(100% - 2rem);box-sizing:border-box;border:1px solid #94a3b8;border-radius:8px;font:.95rem/1.45 system-ui,sans-serif;max-height:90vh;overflow:auto}#sugForm h2{margin:.2rem 0 .5rem;font-size:1.2rem}#sugForm label{display:block;margin:.6rem 0}#sugForm [hidden]{display:none}#sugForm textarea,#sugForm input,#sugForm select{display:block;width:100%;box-sizing:border-box;font:inherit;padding:.35rem;margin-top:.15rem}#sugForm textarea{min-height:4.2rem}#sugForm button{font:inherit;padding:.4rem .8rem;margin-right:.5rem}#sugMsg{color:#b91c1c}@media print{.sug,#sugOpen{display:none!important}}' }));

		var kind = el('select', { id: 'sugKind' }, c.kinds.map(function(k) { return el('option', { value: k, textContent: k }); }));
		var place = el('input', { id: 'sugPlace' }), layer = el('select', { id: 'sugLayer' });
		var now = el('textarea', { id: 'sugNow' }), next = el('textarea', { id: 'sugNew' }), info = el('textarea', { id: 'sugInfo' }), why = el('textarea', { id: 'sugWhy' }), name = el('input', { id: 'sugName', autocomplete: 'name' });
		var msg = el('p', { id: 'sugMsg', role: 'alert' });
		function field(t, input) { return el('label', {}, [t, input]); }
		var fLayer = field('Which text', layer), fNow = field('Current reading (cut it down to the words concerned if you like)', now), fNew = field('Your reading', next), fInfo = field('What you know', info);
		var send = el('button', { type: 'submit', textContent: 'Continue on GitHub' }), cancel = el('button', { type: 'button', textContent: 'Cancel' });
		var form = el('form', { method: 'dialog', noValidate: true }, [el('h2', { textContent: 'Suggest a correction' }), field('What is this about?', kind), field('Place (verse, line or page)', place), fLayer, fNow, fNew, fInfo, field('Why, or your source', why), field('Name to credit (optional)', name),
			el('p', { textContent: 'This opens a filled-in form on GitHub for you to submit. You need a free GitHub account, and what you submit is public. The editor decides whether to use it.' }), msg, send, cancel]);
		var box = el('dialog', { id: 'sugForm', 'aria-label': 'Suggest a correction' }, [form]);
		d.body.append(box);

		function shape() { var k = kind.value === c.kinds[0]; fLayer.hidden = !k || !layer.options.length; fNow.hidden = fNew.hidden = !k; fInfo.hidden = k; }
		function fill() { var t = cur && cur.texts[layer.value] || ''; now.value = t; next.value = t; }
		function open(row) {
			cur = row; msg.textContent = ''; info.value = why.value = '';
			layer.replaceChildren.apply(layer, row ? Object.keys(row.texts).map(function(k) { return el('option', { value: k, textContent: k }); }) : []);
			kind.value = c.kinds[row ? 0 : 1]; place.value = row ? row.place : '';
			fill();
			// words selected in the row are the ones meant
			if (row && picked) Object.keys(row.texts).some(function(k) { if (row.texts[k].indexOf(picked) < 0) return false; layer.value = k; now.value = next.value = picked; return true; });
			shape(); box.showModal(); (row ? next : info).focus();
		}
		kind.onchange = shape; layer.onchange = fill; cancel.onclick = function() { box.close(); };
		form.onsubmit = function(e) {
			e.preventDefault();
			var fix = kind.value === c.kinds[0], V = function(x) { return x.value.trim(); };
			if (fix && (!V(now) || !V(next))) { msg.textContent = 'Give both the current reading and yours.'; return; }
			if (fix && V(now) === V(next)) { msg.textContent = 'Your reading is the same as the current one.'; return; }
			if (!fix && !V(info)) { msg.textContent = 'Say what you know.'; return; }
			var parts = [['Kind', kind.value], ['Place', V(place)]].concat(fix ? [['Text', layer.value], ['Current reading', V(now)], ['Proposed reading', V(next)]] : [['Information', V(info)]],
				[['Reason', V(why)], ['Credit as', V(name)], ['Edition', c.title + (/^https?:$/.test(location.protocol) ? '\n' + location.href.split('#')[0] : '')]]);
			var body = parts.map(function(p) { return '### ' + p[0] + '\n\n' + (p[1].replace(/^\s*#+\s*/gm, '') || '_No response_'); }).join('\n\n');
			var u = 'https://github.com/' + c.repo + '/issues/new?title=' + encodeURIComponent('Suggestion: ' + (V(place) || kind.value).slice(0, 80)) + '&body=' + encodeURIComponent(body);
			if (u.length > 7500) { msg.textContent = 'That is too long for one suggestion. Cut the readings down to the words concerned.'; return; }
			el('a', { href: u, target: '_blank', rel: 'noopener' }).click();
			box.close();
		};
		d.addEventListener('mousedown', function(e) { if (e.target.closest && e.target.closest('.sug')) picked = String(getSelection()).replace(/\s+/g, ' ').trim(); });

		d.querySelectorAll('.facing .col-norm').forEach(function(v) {
			var texts = {}, vn = v.querySelector('.vn');
			[v, v.previousElementSibling, v.nextElementSibling].forEach(function(x) {
				if (x) LAYERS.forEach(function(l) { if (x.classList.contains(l[0]) && !x.classList.contains('dipl-block') && !texts[l[1]] && (x === v || l[0] === (x === v.previousElementSibling ? 'col-dipl' : 'col-trans')) && plain(x)) texts[l[1]] = plain(x); });
			});
			if (!Object.keys(texts).length) return;
			var row = { place: vn ? vn.textContent.trim() : v.id, texts: texts };
			[v, v.previousElementSibling].forEach(function(x, i) {
				// the transcription is sometimes the only column showing
				if (!x || (i && (!x.classList.contains('col-dipl') || x.classList.contains('dipl-block') || !plain(x)))) return;
				var b = el('button', { type: 'button', className: 'sug', textContent: '✎', title: 'Suggest a correction', 'aria-label': 'Suggest a correction' + (row.place ? ' to ' + row.place : '') });
				b.onclick = function() { open(row); if (i && texts.Transcription && !picked) { layer.value = 'Transcription'; fill(); } picked = ''; };
				x.insertBefore(b, [].filter.call(x.children, function(k) { return k.classList.contains('mnote'); })[0] || null);
			});
		});
		var bar = d.querySelector('.t3-tools');
		if (bar) { var g = el('button', { type: 'button', id: 'sugOpen', textContent: 'Tell the editor something' }); g.onclick = function() { open(null); }; bar.append(g); }
	}

	var KINDS = ['A correction to the text', 'Information about a manuscript or witness', 'What a page image contains'];
	function suggestScript(repo, title) {
		if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) return '';
		var c = JSON.stringify({ repo: repo, title: String(title || 'Edition').slice(0, 200), kinds: KINDS }).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
		return '<script>(' + reader.toString() + ')(' + c + ');</scr' + 'ipt>\n';
	}
	P.suggestScript = suggestScript; P.SUGGEST_KINDS = KINDS;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
