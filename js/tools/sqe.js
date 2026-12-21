/*
	tools/sqe.js - a Dead Sea Scroll from Scripta Qumranica Electronica
	(SQE; Brown-deVost, Kottsieper, Kratz, Steudel): the public read API's
	full text of an edition as TEI. Part of T3TOOLS (thread3-tools.js).
	DOM-free; fetching is the caller's (browser or CLI).

	  SQE_API         the production API
	  sqeEditionsURL  the list of editions; sqeFind picks one by name
	  sqeTextURL      an edition's full text
	  sqeWitness      that full text (JSON) -> { xml, lines, signs, name, licence }

	The texts are © Kratz et al., CC BY-SA 4.0 (each edition's licence
	field says so); THREAD3 records it with the material.
*/
(function(X) {
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	var SQE_API = 'https://sqe-api.deadseascrolls.org.il';
	function sqeEditionsURL() { return SQE_API + '/v1/editions'; }
	function sqeTextURL(id) { return SQE_API + '/v1/editions/' + encodeURIComponent(id) + '/full-text'; }
	// { editions: [[{ id, name, isPublic, ... }]] } -> the public edition with that name (case and spaces ignored)
	function sqeFind(list, name) {
		var key = function(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }, want = key(name), all = [];
		((list && list.editions) || []).forEach(function(g) { [].concat(g).forEach(function(e) { if (e && e.isPublic !== false) all.push(e); }); });
		var hit = all.filter(function(e) { return key(e.name) === want; })[0];
		return hit ? { id: hit.id, name: hit.name, near: [] } : { id: null, name: name, near: all.filter(function(e) { return key(e.name).indexOf(want.replace(/^\d*q/, '')) >= 0; }).slice(0, 12).map(function(e) { return e.name; }) };
	}

	function attrs(si) {
		var o = {};
		(si.attributes || []).forEach(function(a) { (o[a.attributeString] = o[a.attributeString] || []).push(a.attributeValueString); });
		return o;
	}
	function has(o, k, v) { return (o[k] || []).indexOf(v) >= 0; }

	/*
		Each line an <ab n="fragment:line"><lb n="line"/>, signs as TEI:
		  is_reconstructed          <supplied reason="lost">
		  editorial_flag SHOULD_BE_ADDED  <supplied reason="omitted">
		  readability INCOMPLETE_*   <unclear> (cert high when …BUT_CLEAR)
		  relative_position ABOVE_LINE  <add place="above">  (BELOW_LINE: below)
		  correction ERASED …        <del>
		  sign_type VACAT            <space/>;  DAMAGE  <gap reason="lost" extent="unknown"/>
		  sign_type SPACE            a space;   BREAK   nothing
		Where a sign has several interpretations, the first is followed and
		the others counted (variants).
	*/
	function sqeWitness(full, opts) {
		opts = opts || {};
		if (!full || !full.textFragments) throw new Error('Not an SQE full text (no textFragments).');
		var frags = opts.fragments ? [].concat(opts.fragments).map(String) : null, abs = [], nSigns = 0, variants = 0;
		full.textFragments.forEach(function(tf) {
			var fname = String(tf.textFragmentName || tf.textFragmentId).trim();
			if (frags && frags.indexOf(fname) < 0 && frags.indexOf(fname.replace(/^(?:frg\.|col\.)\s*/i, '')) < 0) return;
			(tf.lines || []).forEach(function(l) {
				var lab = String(l.lineName == null ? '' : l.lineName).trim();
				var body = signs(l.signs || []);
				if (!body.text.replace(/<[^>]*>/g, '').trim() && !/<(gap|space)\b/.test(body.text)) return;
				nSigns += body.n; variants += body.variants;
				abs.push('<ab n="' + esc(fname + ':' + lab) + '"><lb n="' + esc(lab) + '"/>' + body.text + '</ab>');
			});
		});
		if (!abs.length) throw new Error('No lines in ' + (full.editionName || 'this edition') + (frags ? ' for fragment(s) ' + frags.join(', ') : '') + '.');
		var name = full.editionName || '';
		return { xml: '<div type="edition" xml:lang="hbo" n="' + esc(name) + '">\n' + abs.join('\n') + '\n</div>', lines: abs.length, signs: nSigns, variants: variants, name: name, licence: String(full.licence || '').replace(/\s+/g, ' ').trim() };
	}
	function signs(list) {
		var out = '', open = [], sp = false, n = 0, variants = 0;
		function same(a, b) { return a[0] === b[0] && a[1] === b[1]; }
		function closeTo(k) { while (open.length > k) out += '</' + open.pop()[0] + '>'; }
		function space() { if (sp && out) out += ' '; sp = false; }
		list.forEach(function(s) {
			var all = s.signInterpretations || [], si = all[0];
			if (!si) return;
			if (all.length > 1) variants++;
			var a = attrs(si), type = (a.sign_type || ['LETTER'])[0];
			if (type === 'BREAK') return;
			if (type === 'SPACE') { sp = true; return; }
			if (type === 'VACAT' || type === 'DAMAGE') { closeTo(0); space(); out += type === 'VACAT' ? '<space/>' : '<gap reason="lost" extent="unknown"/>'; return; }
			var ch = si.character || '';
			if (!ch) return;
			n++;
			var w = [];
			if (a.correction && a.correction.some(function(v) { return /ERAS|REMOV|STRUCK|DELET/.test(v); })) w.push(['del', ' rend="' + esc(a.correction[0].toLowerCase()) + '"']);
			if (has(a, 'relative_position', 'ABOVE_LINE')) w.push(['add', ' place="above"']);
			else if (has(a, 'relative_position', 'BELOW_LINE')) w.push(['add', ' place="below"']);
			if (has(a, 'is_reconstructed', 'TRUE')) w.push(['supplied', ' reason="lost"']);
			else if (has(a, 'editorial_flag', 'SHOULD_BE_ADDED')) w.push(['supplied', ' reason="omitted"']);
			if (a.readability) w.push(['unclear', has(a, 'readability', 'INCOMPLETE_BUT_CLEAR') ? ' cert="high"' : '']);
			var k = 0;
			while (k < open.length && k < w.length && same(open[k], w[k])) k++;
			closeTo(k); space();
			for (; k < w.length; k++) { out += '<' + w[k][0] + w[k][1] + '>'; open.push(w[k]); }
			out += esc(ch);
		});
		closeTo(0);
		return { text: out, n: n, variants: variants };
	}

	X.SQE_API = SQE_API; X.sqeEditionsURL = sqeEditionsURL; X.sqeTextURL = sqeTextURL; X.sqeFind = sqeFind; X.sqeWitness = sqeWitness;
})(typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {}));
