/*
	publish/apparatus-pick.js - readers choose the apparatus on the published
	reading page. Part of T3PUB.

	apparatusScript(root, div) -> the <script> a page carries, or '' when fewer
	than two witnesses are cited. It adds a panel above the apparatus to choose
	witnesses, name groups of them and pick a base text, and rewrites the
	entries to match. What is on the page is what prints. Without the script,
	or before the reader chooses anything, the editor's apparatus stands.
	Groups the editor made (a <listWit> with a <head> inside another) are offered.
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var all = late('all'), els = late('els'), attr = late('attr'), text = late('text'), para = late('para'), wits = late('wits'), unitOf = late('unitOf');

	// runs in the published page, alone: nothing outside this function is in scope there
	function reader(c) {
		var d = document, box = d.querySelector('.app'); if (!box) return;
		var original = box.innerHTML, KEY = 't3-app:' + location.pathname, keeps = /^(https?|file):$/.test(location.protocol);
		var st = { off: [], base: '', groups: [] };
		function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
		function el(tag, props, kids) { var e = d.createElement(tag); Object.keys(props || {}).forEach(function(k) { if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]); }); (kids || []).forEach(function(k) { e.append(k); }); return e; }
		function known(s) { return c.sigla.indexOf(s) >= 0; }
		function on(s) { return st.off.indexOf(s) < 0; }
		function groups() { return st.groups.concat(c.groups); }
		try {
			var old = keeps && JSON.parse(localStorage.getItem(KEY));
			if (old) st = { off: old.off.filter(known), base: known(old.base) ? old.base : '', groups: old.groups.filter(function(g) { return g.name && g.of.length > 1 && g.of.every(known); }) };
		} catch (e) { /* no storage, or not ours */ }

		// a group's name stands for its members only where all of them are chosen and share the reading
		function names(ws) {
			var left = ws.slice(), out = [];
			groups().forEach(function(g) {
				if (!g.of.every(function(s) { return left.indexOf(s) >= 0; })) return;
				out.push(g.name); left = left.filter(function(s) { return g.of.indexOf(s) < 0; });
			});
			return out.concat(left).join(' ');
		}
		function wit(t) { return t ? ' <span class="wit">' + esc(t) + '</span>' : ''; }
		function entry(a) {
			var lem = a.r.filter(function(r) { return r.lem; })[0], head = lem, flag = '';
			if (st.base) {
				var own = a.r.filter(function(r) { return r.w.indexOf(st.base) >= 0; })[0];
				if (own) head = own;
				else if (a.lac.indexOf(st.base) >= 0) flag = st.base + ' is lacking here';
				else if (!lem || lem.w.length || lem.own) flag = st.base + ' is not cited here';
				// else a negative apparatus: a witness it does not name reads the lemma
			}
			var rest = a.r.map(function(r) { return { r: r, w: r.w.filter(on) }; }).filter(function(x) { return x.r !== head && (x.w.length || !x.r.w.length); });
			if (head ? !rest.length : rest.length < 2) return '';
			return (head ? '<span class="lem">' + (head.h || '<i>om.</i>') + '</span>' + wit(names(head.w.filter(on))) + ']' : '')
				+ (flag ? ' <span class="type">(' + esc(flag) + ')</span>' : '')
				+ rest.map(function(x) { return ' ' + (x.r.h || '<i>om.</i>') + wit(x.w.length ? names(x.w) : x.r.lem ? 'ed.' : '') + (x.r.t ? ' <span class="type">(' + esc(x.r.t) + ')</span>' : ''); }).join('');
		}
		function draw() {
			var changed = st.off.length || st.base || groups().length, shown = 0;
			if (!changed) box.innerHTML = original;
			else {
				var by = {}, order = [];
				c.apps.forEach(function(a) { var h = entry(a); if (!h) return; shown++; if (!by['$' + a.n]) { by['$' + a.n] = []; order.push(a.n); } by['$' + a.n].push(h); });
				box.innerHTML = order.map(function(n) { return '<p><span class="vn">' + esc(n) + '</span>' + by['$' + n].join(' <b>|</b> ') + '</p>'; }).join('\n') || '<p>No variation among the witnesses chosen.</p>';
			}
			var said = [];
			if (st.off.length) said.push('Left out: ' + st.off.join(', ') + '.');
			if (st.base) said.push('Base text: ' + st.base + '. “ed.” is the text of this edition.');
			groups().forEach(function(g) { said.push(g.name + ' = ' + g.of.join(' ') + '.'); });
			if (st.off.length || st.base || st.groups.length) said.unshift('Apparatus as chosen by the reader, ' + shown + ' of ' + c.apps.length + (c.apps.length === 1 ? ' entry.' : ' entries.'));
			note.textContent = said.join(' '); note.hidden = !said.length;
			try { if (keeps) { if (st.off.length || st.base || st.groups.length) localStorage.setItem(KEY, JSON.stringify(st)); else localStorage.removeItem(KEY); } } catch (e) { /* not kept */ }
		}
		function setOn(list, yes) { st.off = st.off.filter(function(s) { return list.indexOf(s) < 0; }); if (!yes) st.off = c.sigla.filter(function(s) { return st.off.indexOf(s) >= 0 || (list.indexOf(s) >= 0 && s !== st.base); }); }

		var note = el('p', { id: 'appNote', role: 'status' }), boxes = el('div', { className: 'ap-row' }), gs = el('div', { className: 'ap-row' }), msg = el('p', { id: 'appMsg', role: 'alert' });
		var base = el('select', { id: 'appBase' }, [el('option', { value: '', textContent: 'the text of this edition' })].concat(c.sigla.map(function(s) { return el('option', { value: s, textContent: s }); })));
		var name = el('input', { id: 'appGroup', type: 'text', maxLength: 40, autocomplete: 'off' });
		function sync() {
			base.value = st.base;
			boxes.querySelectorAll('input').forEach(function(i) { i.checked = on(i.value); i.disabled = i.value === st.base; });
			gs.replaceChildren.apply(gs, groups().map(function(g) {
				var mine = st.groups.indexOf(g) >= 0, any = g.of.some(on);
				return el('span', {}, [g.name + ' (' + g.of.join(' ') + ') ', el('button', { type: 'button', textContent: any ? 'Leave out' : 'Include', onclick: function() { setOn(g.of, !any); sync(); } })].concat(mine ? [' ', el('button', { type: 'button', textContent: 'Remove group', onclick: function() { st.groups = st.groups.filter(function(x) { return x !== g; }); sync(); } })] : []));
			}));
			draw();
		}
		c.sigla.forEach(function(s) { boxes.append(el('label', { title: c.about[s] || '' }, [el('input', { type: 'checkbox', value: s, onchange: function() { setOn([s], this.checked); sync(); } }), ' ' + s])); });
		base.onchange = function() { st.base = base.value; if (st.base) setOn([st.base], true); sync(); };
		function make() {
			var n = name.value.trim().replace(/\s+/g, ' '), of = c.sigla.filter(on);
			msg.textContent = !n ? 'Give the group a name.' : of.length < 2 ? 'Tick at least two witnesses.' : known(n) || n === 'ed.' || groups().some(function(g) { return g.name === n; }) ? 'That name is taken.' : '';
			if (msg.textContent) return;
			st.groups.push({ name: n, of: of }); st.off = []; name.value = ''; sync();
		}
		name.onkeydown = function(e) { if (e.key === 'Enter') { e.preventDefault(); make(); } };
		d.head.append(el('style', { textContent: '#appPick{font:.85rem/1.5 system-ui,sans-serif;border:1px solid #94a3b8;border-radius:6px;padding:.4rem .7rem;margin:.5rem 0}#appPick summary{cursor:pointer}#appPick p{margin:.4rem 0}.ap-row{display:flex;flex-wrap:wrap;gap:.3rem 1rem;margin:.4rem 0}#appPick button,#appPick select,#appPick input{font:inherit;max-width:100%}#appNote{font:.8rem/1.4 system-ui,sans-serif}#appMsg:empty{display:none}@media print{#appPick{display:none}}' }));
		box.before(el('details', { id: 'appPick' }, [el('summary', { textContent: 'Choose witnesses and base text' }),
			el('p', { textContent: 'Changes the apparatus here and when you print. The text above stays as edited.' }), boxes,
			el('p', {}, [el('button', { type: 'button', textContent: 'All', onclick: function() { setOn(c.sigla, true); sync(); } }), ' ', el('button', { type: 'button', textContent: 'None', onclick: function() { setOn(c.sigla, false); sync(); } })]),
			el('p', {}, [el('label', {}, ['Compare with ', base])]), gs,
			el('p', {}, [el('label', {}, ['Name the ticked witnesses as a group ', name]), ' ', el('button', { type: 'button', id: 'appMake', textContent: 'Make group', onclick: make })]), msg,
			el('p', {}, [el('button', { type: 'button', id: 'appReset', textContent: 'Back to the editor’s apparatus', onclick: function() { st = { off: [], base: '', groups: [] }; msg.textContent = ''; sync(); } })])]), note);
		sync();
	}

	function apparatusScript(root, div) {
		if (!div) return '';
		var split = function(t) { return wits(t).split(' ').filter(Boolean); }, cited = [], about = {}, groups = [];
		var apps = all(div, 'app').map(function(a) {
			var r = els(a, 'lem').slice(0, 1).concat(all(a, 'rdg').filter(function(x) { return attr(x, 'type') !== 'lac'; })).map(function(x) {
				var o = { h: para(x), w: split(attr(x, 'wit')) }, t = x.localName === 'rdg' ? attr(x, 'type') || attr(x.parentNode, 'type') : '';
				if (x.localName === 'lem') { o.lem = 1; if (/conj|emend/i.test(attr(x, 'type')) || (!o.w.length && attr(x, 'resp'))) o.own = 1; } // the editor's own, in no witness
				if (t && (x.parentNode.localName === 'rdgGrp' || attr(x, 'type'))) o.t = t;
				o.w.forEach(function(s) { if (cited.indexOf(s) < 0) cited.push(s); });
				return o;
			});
			var lac = [];
			all(a, 'witDetail').concat(all(a, 'rdg')).forEach(function(x) { if (attr(x, 'type') === 'lac') lac = lac.concat(split(attr(x, 'wit'))); });
			return { n: attr(a, 'loc') || attr(a, 'n') || unitOf(attr(a, 'from')), r: r, lac: lac };
		});
		var id = function(w) { return attr(w, 'xml:id') || attr(w, 'id'); }, listed = [];
		all(root, 'witness').forEach(function(w) { var s = id(w); if (!s || listed.indexOf(s) >= 0) return; listed.push(s); about[s] = text(w); });
		// a negative apparatus names only the witnesses that differ, so those it lists but never cites count too
		var negative = apps.some(function(a) { return a.r.some(function(r) { return r.lem && !r.w.length && !r.own; }); });
		var sigla = listed.filter(function(s) { return negative || cited.indexOf(s) >= 0; }).concat(cited.filter(function(s) { return listed.indexOf(s) < 0; }));
		if (sigla.length < 2) return '';
		all(root, 'listWit').forEach(function(l) {
			var h = els(l, 'head')[0], of = all(l, 'witness').map(id).filter(function(s, i, x) { return sigla.indexOf(s) >= 0 && x.indexOf(s) === i; });
			if (h && text(h) && l.parentNode && l.parentNode.localName === 'listWit' && of.length > 1 && !groups.some(function(g) { return g.name === text(h); })) groups.push({ name: text(h), of: of });
		});
		return '<script>(' + reader.toString() + ')(' + JSON.stringify({ sigla: sigla, about: about, groups: groups, apps: apps }).replace(/</g, '\\u003c') + ');</script>\n';
	}

	P.apparatusScript = apparatusScript;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
