/*
	thread3-tools.js - the deterministic tools, one or more for each phase.

	The benchmark's lesson is that a model's priors can overwrite the ink. Much
	of what an edition needs is mechanical, though, and a rule gives the same
	answer every time and can say why. These tools follow the course pattern of
	manual, then deterministic, then AI: each one either drafts what a rule can
	draft, or checks the model's draft against what the rule finds, and the
	human editor decides.

	  reread      reading differences between the two transcriptions (CER),
	              sorted into the four kinds of discrepancy
	  normalize   a rule ledger: rules learnt from the editor's regularisations,
	              scored for precision and recall, and checked for consistency
	  collate     the ledger feeds the aligner (thread3-baseline.js), with a
	              discounted list of variant types the editor will not record
	  apparatus   witness-consistency checks; an apparatus built from the
	              approved collation, orthographic readings grouped
	  annotate    a lexicon learnt from approved annotations, coverage and
	              consistency checks, agreement scores, CoNLL-U export
	  entities    a gazetteer learnt from approved entities, capitalised names
	              left untagged, authority links checked for form (and, on
	              request, against Wikidata)
	  translate   length-based (Gale-Church) alignment of translation units
	  parallels   Tesserae-style text-reuse search across the texts THREAD3 holds
	  assemble    Schematron-style rules; RELAX NG validation against TEI P5 is
	              run on request (it takes some seconds) by the page

	No model, no DOM. Runs in the browser and under node.

	The code lives in js/tools/, one file per phase (core.js holds the shared
	text helpers, phases.js what each phase shows). Each part registers its
	functions on T3TOOLS_PARTS and calls the others through it. A page loads
	the parts first, then this file; under node, requiring this file loads them.
*/

if (typeof module !== 'undefined' && typeof require === 'function')
	['core.js', 'normalize.js', 'apparatus.js', 'interchange.js', 'textfabric.js', 'sqe.js', 'midrash.js', 'assemble.js', 'annotate.js', 'entities.js', 'translate.js', 'catalogue.js', 'parallels.js', 'reread.js', 'phases.js'].forEach(function(f) { require('./tools/' + f); });
var T3TOOLS = (function(X) {
	return {
		// core.js
		fold: X.fold,
		lev: X.lev,
		pct: X.pct,
		// normalize.js
		applyRulesWord: X.applyRulesWord,
		applyRulesText: X.applyRulesText,
		decisions: X.decisions,
		learnRules: X.learnRules,
		scoreRules: X.scoreRules,
		inconsistencies: X.inconsistencies,
		parseVariantDict: X.parseVariantDict,
		variantDictWord: X.variantDictWord,
		variantForm: X.variantForm,
		classifyVariant: X.classifyVariant,
		// apparatus.js
		checkApparatus: X.checkApparatus,
		apparatusFromCollation: X.apparatusFromCollation,
		ptaCollationExport: X.ptaCollationExport,
		reconstructWitness: X.reconstructWitness,
		correctors: X.correctors,
		parseApps: X.parseApps,
		openCbgmExport: X.openCbgmExport,
		TRANSITION_TYPES: X.TRANSITION_TYPES,
		classifyTransition: X.classifyTransition,
		teiphyExport: X.teiphyExport,
		localStemmaDOT: X.localStemmaDOT,
		collateRubrics: X.collateRubrics,
		alignmentCSV: X.alignmentCSV,
		witnessTokens: X.witnessTokens,
		wordFrequency: X.wordFrequency,
		witnessAgreement: X.witnessAgreement,
		agreement: X.agreement,
		agreementMarkdown: X.agreementMarkdown,
		variationHeatmap: X.variationHeatmap,
		// interchange.js
		itseeExport: X.itseeExport,
		readITSEE: X.readITSEE,
		collationUnits: X.collationUnits,
		readCollationUnits: X.readCollationUnits,
		isCollationUnits: X.isCollationUnits,
		hexaplaExport: X.hexaplaExport,
		// textfabric.js
		parseTF: X.parseTF,
		findReferences: X.findReferences,
		linkReferences: X.linkReferences,
		dtsFetch: X.dtsFetch,
		dssWitness: X.dssWitness,
		dssScrolls: X.dssScrolls,
		tfExport: X.tfExport,
		readOtype: X.readOtype,
		dssPassage: X.dssPassage,
		parseRef: X.parseRef,
		// sqe.js
		SQE_API: X.SQE_API,
		sqeEditionsURL: X.sqeEditionsURL,
		sqeTextURL: X.sqeTextURL,
		sqeFind: X.sqeFind,
		sqeWitness: X.sqeWitness,
		// midrash.js
		midrashToTEI: X.midrashToTEI,
		teiToMidrash: X.teiToMidrash,
		ktivMsDesc: X.ktivMsDesc,
		ktivDateOf: X.ktivDateOf,
		MIDRASH_SCRIPT_EN: X.MIDRASH_SCRIPT_EN,
		MIDRASH_VIEWER: X.MIDRASH_VIEWER,
		MIDRASH_INDEX_FILES: X.MIDRASH_INDEX_FILES,
		midrashFold: X.midrashFold,
		midrashKey: X.midrashKey,
		midrashWorks: X.midrashWorks,
		midrashCopiesTable: X.midrashCopiesTable,
		midrashWitness: X.midrashWitness,
		libraryList: X.libraryList,
		MIDRASH_API: X.MIDRASH_API,
		bboxToBox: X.bboxToBox,
		midrashPage: X.midrashPage,
		midrashGeniza: X.midrashGeniza,
		midrashGenizaPage: X.midrashGenizaPage,
		midrashLines: X.midrashLines,
		trigramOverlap: X.trigramOverlap,
		lis: X.lis,
		refAlign: X.refAlign,
		ladderStart: X.ladderStart,
		// assemble.js
		rulesCheck: X.rulesCheck,
		validateTEI: X.validateTEI,
		schemaFor: X.schemaFor,
		validateWith: X.validateWith,
		workLines: X.workLines,
		docKey: X.docKey,
		// annotate.js
		tokens: X.tokens,
		lexiconFrom: X.lexiconFrom,
		seedAnnotateBaseline: X.seedAnnotateBaseline,
		readConllu: X.readConllu,
		morphTableFromWorks: X.morphTableFromWorks,
		verifyMorphology: X.verifyMorphology,
		checkAnnotation: X.checkAnnotation,
		scoreAnnotation: X.scoreAnnotation,
		conllu: X.conllu,
		agldt: X.agldt,
		readAgldt: X.readAgldt,
		agldtPostag: X.agldtPostag,
		flashProDeck: X.flashProDeck,
		parsing: X.parsing,
		// entities.js
		entities: X.entities,
		gazetteerFrom: X.gazetteerFrom,
		checkEntities: X.checkEntities,
		wikidataLabels: X.wikidataLabels,
		authorityCandidates: X.authorityCandidates,
		authorityPickPrompt: X.authorityPickPrompt,
		authorityPick: X.authorityPick,
		addAuthority: X.addAuthority,
		authorityTEI: X.authorityTEI,
		phoneticKey: X.phoneticKey,
		clusterMentions: X.clusterMentions,
		attributeSuggestions: X.attributeSuggestions,
		applyAttributes: X.applyAttributes,
		// translate.js
		alignTranslation: X.alignTranslation,
		// catalogue.js
		checkCatalogue: X.checkCatalogue,
		readMsDesc: X.readMsDesc,
		parseCSV: X.parseCSV,
		csvToTable: X.csvToTable,
		parseOAIPMH: X.parseOAIPMH,
		// parallels.js
		STOPS: X.STOPS,
		stopFor: X.stopFor,
		PROFILES: X.PROFILES,
		profileFor: X.profileFor,
		reuse: X.reuse,
		gatherReuse: X.gatherReuse,
		mentions: X.mentions,
		parseTesseraeResults: X.parseTesseraeResults,
		formatTesseraeMaterial: X.formatTesseraeMaterial,
		queryTesserae: X.queryTesserae,
		// reread.js
		linesOf: X.linesOf,
		compareReadings: X.compareReadings,
		smoothingRate: X.smoothingRate,
		voteCorrections: X.voteCorrections,
		wordZoneId: X.wordZoneId,
		independentOf: X.independentOf,
		htrTextOf: X.htrTextOf,
		htrDisagreements: X.htrDisagreements,
		lineKey: X.lineKey,
		lineCheckRows: X.lineCheckRows,
		sideOf: X.sideOf,
		lineCheckNote: X.lineCheckNote,
		// phases.js
		plainErrors: X.plainErrors,
		checks: X.checks,
		prompt: X.prompt,
		note: X.note,
		prepare: X.prepare,
	};
})(typeof globalThis !== 'undefined' ? (globalThis.T3TOOLS_PARTS = globalThis.T3TOOLS_PARTS || {}) : (window.T3TOOLS_PARTS = window.T3TOOLS_PARTS || {}));

if (typeof module !== 'undefined') module.exports = T3TOOLS;
