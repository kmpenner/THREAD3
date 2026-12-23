/*
	thread3-publish.js - publishing the assembled TEI edition as a reading web
	page, static website, LaTeX, Word (.doc/.docx), and project run report.

	The code lives in js/publish/:
	  core.js   XML/DOM helpers, verse/apparatus/commentary extractors, ODD renditions
	  references.js reference systems: chapter and verse beside page and line, find and cite by either
	  senses.js the meaning tagged on each word, for the page, the search and the API
	  notes.js  a reader's own notes: kept in the browser, shared one at a time
	  apparatus-entry.js what one <app> says (readings, witnesses, scholars, notes), read once for every output
	  html.js   self-contained reading edition HTML, IIIF line links, interlinear & word popup
	  report.js project provenance report (HTML and CSV)
	  word.js   Word (.doc HTML), LaTeX (.tex), and OOXML (.docx) with dynamic font & RTL
	  site.js   uncompressed ZIP/CRC32 archiver, CETEIcean TEI view, static site bundle, EPUB
	  site-pages.js generated reading-site pages (provenance, indexes, viewer, lexicon, insights, review queue)
	  names.js the spellings of a name, searched together
	  search-reader.js what the search page does in the reader's browser
	  coverage.js what an edition holds, lacks and who checked it: llms.txt and the assistant's search
	  site-search.js search index/page, transliteration, POS helpers
	  site-cts.js citation/RoCrate, CTS URNs, DTS files, USFM and STAM stores
	  site-api.js static JSON API stores, Turtle, EVT config

	Each part registers its functions on T3PUB_PARTS; this file gathers them into T3PUB.
	A page loads the parts first, then this file; under node, requiring this file loads them.
*/
if (typeof module !== 'undefined' && typeof require === 'function')
	['core.js', 'suggest.js', 'apparatus-entry.js', 'apparatus-pick.js', 'senses.js', 'interlinear.js', 'references.js', 'notes.js', 'html.js', 'report.js', 'word.js', 'site.js', 'site-pages.js', 'names.js', 'search-reader.js', 'coverage.js', 'site-search.js', 'site-cts.js', 'site-api.js', 'corpus.js', 'pdf.js'].forEach(function(f) { require('./publish/' + f); });
var T3PUB = (function(P) {
	return {
		// core.js
		renditions: P.renditions,
		styleRules: P.styleRules,
		styleSheet: P.styleSheet,
		lookCSS: P.lookCSS,
		designCSS: P.designCSS,
		DESIGN_STYLES: P.DESIGN_STYLES,
		DESIGN_SCRIPTS: P.DESIGN_SCRIPTS,
		DESIGN_PRESETS: P.DESIGN_PRESETS,
		PAGE_SIZES: P.PAGE_SIZES,
		designLayer: P.designLayer,
		lenPt: P.lenPt,
		PAGE_PT: P.PAGE_PT,
		oddDocument: P.oddDocument,
		parseRules: P.parseRules,
		INLINE: P.INLINE,
		BLOCK: P.BLOCK,
		displayGaps: P.displayGaps,
		displayGapsText: P.displayGapsText,
		displayRules: P.displayRules,
		displayRulesMarkdown: P.displayRulesMarkdown,
		MEDIA: P.MEDIA,
		// names.js
		nameTable: P.nameTable,
		// coverage.js
		coverage: P.coverage,
		llmsTxt: P.llmsTxt,
		reviewNote: P.reviewNote,
		reviewOf: P.reviewOf,
		searchPassages: P.searchPassages,
		// corpus.js
		corpusFiles: P.corpusFiles,
		// suggest.js
		suggestScript: P.suggestScript,
		// senses.js
		pageSenses: P.pageSenses,
		senseOf: P.senseOf,
		// references.js
		readSchemes: P.readSchemes,
		refFind: P.refFind,
		refSpan: P.refSpan,
		referencesTSV: P.referencesTSV,
		citationTree: P.citationTree,
		// notes.js
		notesScript: P.notesScript,
		notesPage: P.notesPage,
		notesFrom: P.notesFrom,
		// html.js
		html: P.html,
		imagesOf: P.imagesOf,
		pageImagesOf: P.pageImagesOf,
		hebrewTranslit: P.hebrewTranslit,
		readMsd: P.readMsd,
		// report.js
		report: P.report,
		// pdf.js
		searchablePDF: P.searchablePDF,
		reportCSV: P.reportCSV,
		// word.js
		word: P.word,
		latex: P.latex,
		docx: P.docx,
		// site.js
		site: P.site,
		siteFiles: P.siteFiles,
		creditRecord: P.creditRecord,
		editionMarkdown: P.editionMarkdown,
		epub: P.epub,
		teiView: P.teiView,
		zip: P.zip,
		crc32: P.crc32,
		// site-pages.js
		unitsPage: P.unitsPage,
		viewerPage: P.viewerPage,
		madePage: P.madePage,
		namesPage: P.namesPage,
		indexLocorum: P.indexLocorum,
		indexVerborum: P.indexVerborum,
		indexesPage: P.indexesPage,
		versionsPage: P.versionsPage,
		lexiconPage: P.lexiconPage,
		insightsPage: P.insightsPage,
		reviewQueuePage: P.reviewQueuePage,
		// site-search.js
		posOf: P.posOf,
		translit: P.translit,
		searchIndex: P.searchIndex,
		searchPage: P.searchPage,
		searchFold: P.searchFold,
		// site-cts.js
		roCrate: P.roCrate,
		ctsUrns: P.ctsUrns,
		dtsFiles: P.dtsFiles,
		vref: P.vref,
		usfm: P.usfm,
		stamStore: P.stamStore,
		usfmRef: P.usfmRef,
		usfmBook: P.usfmBook,
		editionBook: P.editionBook,
		ctsBase: P.ctsBase,
		citationCff: P.citationCff,
		spdx: P.spdx,
		citePeople: P.citePeople,
		// site-api.js
		witnessesOf: P.witnessesOf,
		apiFiles: P.apiFiles,
		factoidStore: P.factoidStore,
		turtle: P.turtle,
		evtConfig: P.evtConfig,
		slotStore: P.slotStore,
	};
})(typeof globalThis !== 'undefined' ? (globalThis.T3PUB_PARTS = globalThis.T3PUB_PARTS || {}) : (window.T3PUB_PARTS = window.T3PUB_PARTS || {}));

if (typeof module !== 'undefined') module.exports = T3PUB;
