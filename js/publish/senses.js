/*
	publish/senses.js - the meaning tagged on each word, on the reading page and
	in what is made from it. Part of T3PUB.

	senseModel(root)  -> { word: { id: [key] }, list: { key: { n, label, up: [key] } } } or null, from
	                     <spanGrp type="sense"> and the <category>s it points to (T3ED's senses.js writes them)
	senseData(model)  -> the <script type="application/json" id="t3sem"> a page carries: the list
	pageSenses(page)  -> that list, read back from the page
	senseOf(list, key) -> { id, label, domains: [{ id, label }] }, nearest domain first
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var all = late('all'), els = late('els'), attr = late('attr'), text = late('text'), wits = late('wits');

	function senseModel(root) {
		var cats = {}, m = { word: {}, list: {} }, any = false;
		all(root, 'category').forEach(function(c) { var id = attr(c, 'xml:id'); if (id) cats['$' + id] = c; });
		function add(id) {
			var c = cats['$' + id];
			if (!c || m.list[id]) return !!c;
			var up = [], p = c;
			while ((p = p.parentNode) && p.localName === 'category') if (attr(p, 'xml:id')) up.push(attr(p, 'xml:id'));
			m.list[id] = { n: attr(c, 'n') || id, label: text(els(c, 'catDesc')[0] || els(c, 'gloss')[0] || els(c, 'desc')[0]), up: up };
			up.forEach(add);
			return true;
		}
		all(root, 'spanGrp').forEach(function(g) {
			if (attr(g, 'type') !== 'sense') return;
			all(g, 'span').forEach(function(s) {
				var ks = wits(attr(s, 'ana')).split(' ').filter(function(k) { return k && add(k); });
				if (ks.length) wits(attr(s, 'target')).split(' ').filter(Boolean).forEach(function(id) { m.word[id] = ks; any = true; });
			});
		});
		return any ? m : null;
	}
	function senseData(m) { return m ? '<script type="application/json" id="t3sem">' + JSON.stringify(m.list).replace(/</g, '\\u003c') + '</scr' + 'ipt>\n' : ''; }
	function pageSenses(page) {
		var m = /<script type="application\/json" id="t3sem">([\s\S]*?)<\/script>/.exec(String(page || ''));
		return m ? JSON.parse(m[1]) : {};
	}
	function senseOf(list, k) {
		var e = Object.prototype.hasOwnProperty.call(list, k) && list[k];
		return e ? { id: e.n, label: e.label, domains: e.up.map(function(u) { return { id: list[u].n, label: list[u].label }; }) } : null;
	}
	// the attribute a word carries on the page being made (html() sets P.senses)
	function senseAttr(id) { var k = P.senses && id && P.senses.word[id]; return k ? ' data-sem="' + P.esc(k.join(' ')) + '"' : ''; }

	P.senseModel = senseModel; P.senseData = senseData; P.pageSenses = pageSenses; P.senseOf = senseOf; P.senseAttr = senseAttr;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
