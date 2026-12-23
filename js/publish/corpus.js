/*
	publish/corpus.js - several editions as one website. Part of T3PUB.

	corpusFiles(corpus, editions) -> [{ name, data }]
	  corpus:   T3ED.cleanCorpus's shape
	  editions: { project id: { xml, opts } } for the works that have an edition;
	            a work without one is listed as in preparation
	index.html lists the works, search.html searches all of them at once, and
	works/<slug>/ holds each edition's own site (siteFiles). Nothing needs a server.
*/
(function(P) {
	function late(n) { return function() { return P[n].apply(null, arguments); }; }
	var esc = late('esc'), siteFiles = late('siteFiles'), searchIndex = late('searchIndex'), searchHTML = late('searchHTML');

	function corpusFiles(corpus, editions) {
		var files = [], idx = [], made = {}, langs = [], named = [], namesOpen = false;
		corpus.works.forEach(function(w) {
			var ed = editions[w.id];
			if (!ed) return;
			var dir = 'works/' + w.slug + '/', site = siteFiles(ed.xml, ed.opts), page = site[0].data, review = P.reviewNote(ed.xml);
			var lang = (/<div class="v col-norm"[^>]*\blang="([^"]*)"/.exec(page) || [])[1] || '', units = P.withRefs(searchIndex(page), page);
			if (lang && langs.indexOf(lang) < 0) langs.push(lang);
			named.push({ units: units, xml: ed.xml, work: w.title });
			namesOpen = namesOpen || P.namesOpen(page);
			units.forEach(function(u) { idx.push(Object.assign(u, { work: w.title, href: dir + 'index.html', lang: lang })); });
			made[w.id] = { href: dir + 'index.html', units: units.length, review: review };
			var nav = '<nav class="t3-corpus" style="font:14px system-ui,sans-serif;margin-bottom:.8rem"><a href="../../index.html">' + esc(corpus.title) + '</a> · <a href="../../search.html">Search all works</a></nav>';
			site.forEach(function(f) {
				files.push({ name: dir + f.name, data: f.name === 'index.html' || f.name === 'search.html' ? f.data.replace(/<body[^>]*>/, function(b) { return b + nav; }) : f.data });
			});
		});
		var search = idx.length ? searchHTML(idx, { title: corpus.title, lang: '', greek: langs.some(function(l) { return /^(grc|el)\b/i.test(l); }), home: 'All works', names: P.nameTable(named), namesOpen: namesOpen }) : null;
		var list = corpus.works.map(function(w) {
			var m = made[w.id], about = [w.witness, w.section, w.language].filter(Boolean).map(esc).join(' · ');
			return '<li><h2>' + (m ? '<a href="' + esc(m.href) + '">' + esc(w.title) + '</a>' : esc(w.title)) + '</h2>' + (about ? '<p class="ab">' + about + '</p>' : '')
				+ '<p class="st">' + (m ? m.units + (m.units === 1 ? ' passage' : ' passages') + (m.review ? ' · <b>' + esc(m.review.replace(/:.*/, '')) + '</b>' + esc(m.review.replace(/^[^:]*/, '')) : '') : 'In preparation') + '</p></li>';
		}).join('\n');
		var index = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(corpus.title) + '</title>'
			+ '<style>body{font:17px/1.55 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1f2937;background:#fff}ul{list-style:none;padding:0}li{border-top:1px solid #ddd;padding:.8rem 0}li h2{font-size:1.2rem;margin:0}.ab,.st{margin:.2rem 0}.st{font:14px system-ui,sans-serif;color:#555}input,button{font:inherit;padding:.3rem .5rem}#q{width:22rem;max-width:100%;box-sizing:border-box}a{color:#7a2e1f}footer{font:13px system-ui,sans-serif;color:#555;border-top:1px solid #ddd;margin-top:1rem;padding-top:.6rem}</style></head><body>\n'
			+ '<h1>' + esc(corpus.title) + '</h1>\n' + corpus.description.split(/\n\s*\n/).filter(Boolean).map(function(p) { return '<p>' + esc(p) + '</p>'; }).join('\n')
			+ (search ? '\n<form action="search.html" role="search"><label for="q">Search all works</label><br><input id="q" name="q" type="search"> <button>Search</button></form>' : '')
			+ '\n<ul>\n' + list + '\n</ul>\n<footer>' + corpus.works.length + (corpus.works.length === 1 ? ' work' : ' works') + '. Made with THREAD3. <a href="corpus.json">The list as data</a>.</footer>\n</body></html>\n';
		var data = Object.assign({}, corpus, { works: corpus.works.map(function(w) { return made[w.id] ? Object.assign({}, w, { edition: 'works/' + w.slug + '/edition.xml', page: made[w.id].href }) : w; }) });
		return [{ name: 'index.html', data: index }].concat(search ? [{ name: 'search.html', data: search }] : [], [{ name: 'corpus.json', data: JSON.stringify(data, null, 1) + '\n' }, { name: 'llms.txt', data: P.corpusLlms(corpus, made) }], files,
			[{ name: 'README.txt', data: corpus.title + '\n\nA static website made by THREAD3. Upload this folder to any web host. index.html lists the works' + (search ? ', search.html searches all of them' : '') + ', corpus.json is the list as data, llms.txt introduces the works to a reader\'s AI assistant, and works/ holds each edition with its own README.txt and licences.\n' }]);
	}
	P.corpusFiles = corpusFiles;
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));
