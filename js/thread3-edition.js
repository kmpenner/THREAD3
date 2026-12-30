/*
	thread3-edition.js - the edition workflow: human and LLM taking turns.

	An edition is made in fixed phases (orient, plan, catalogue, layout,
	transcribe, reread, normalize, annotate, entities, collate, apparatus,
	translate, parallels, commentary, assemble). Every phase runs the same
	cycle:

	  1. guide   - the human tells the model what matters in this phase;
	  2. draft   - the model drafts the phase's output;
	  3. curate  - the human corrects the draft, guided by automatic checks,
	               and either sends it back with further guidance (another
	               cycle) or approves it.

	Approval is the only way forward: what the next phase sees is what the
	human approved, never the raw draft.

	The phases and their instructions are those of the scholarly-edition skill
	of editio-bench v3 (data/skill/SKILL.md), parsed at run time so the skill
	stays the single source. Where the benchmark's "helper" fetches materials
	for the model, here the human does, and the checks the benchmark runner
	uses to reject a draft (words not in the witness, unearned confidence,
	dangling pointers ...) become warnings shown to the curator.

	No DOM, no storage, no network: the page supplies those. Runs in the
	browser and under node (tests pass a DOMParser in).

	The code lives in js/edition/, one file per concern:
	  core.js     stages, the skill, reply blocks, XML and text helpers
	  pages.js    page-by-page work, correction rates, page sampling
	  tei-odd.js     ODD modules/rules, schema narrowing, placement rules, renditions
	  tei.js         core string-based XML helpers
	  tei-assemble.js assembling the edition, provenance, indexes, publication, report
	  tei-io.js      reading/writing TEI: format bridges, import/export, phase documents, search
	  leiden.js      Leiden sigla ([ ] 〚 〛 ( ) < > { } underdots) to EpiDoc TEI
	  layout.js      PAGE/ALTO/hOCR layout import, IIIF manifests and zones
  lines.js       column and line boxes (find, TEI zones, crops for reading)
	  strips.js      a page cut into its columns, for a model to read at full size
	  line-follow.js  lines followed across the page, sloping or bent
	  alignment.js   word alignment, Alpheios, Ugarit, NAACL, TSV and TMX
	  interlinear.js a gloss and a reading order for each word
	  senses.js the sense of each word, from a list the project supplies
	  references.js  several reference systems for one text, as TEI milestones
	  annotations.js Web Annotation JSON-LD, Hypothes.is, CSL-JSON and Tesserae
	  script.js      letter checks (look-alikes, Greek NFC, sigma) and lacuna fit
	  unknown-words.js words that are in no text of a supplied word list
	  signs.js       how this edition writes each sign of the scribe, for every page's prompt
	  glyphs.js      the same signs described once in the TEI header (charDecl), and marked with <g>
	  settle.js      the doubtful places of a Reread, settled by the editor
	  closer.js      a closer look at one of them: the word enlarged, beside others like it
	  draft-check.js an imported draft checked line by line against the image
	  kraken.js      Kraken's models, the order of the lines it finds, its reading as PAGE
	  kraken-train.js  training lines from corrected pages, and what goes with teaching Kraken a hand
	  model-trial.js  which model reads the editor's own pages best
	  known-text.js   a transcription that exists already, given to the lines of the pages
	  blind-check.js  lines drawn at random and read again without the text: how many mistakes are left
	  checks.js      the automatic checks
	  checks-review.js siglum, Constitute and Review checks (called by checks.js)
	  checks-lines.js  approval sheet, line, ink and recall checks
	  spec.js        TEI P5 from its own source (data/schema/tei-spec.js), narrowed by the ODD
	  prompt.js      the prompts
	  project.js     the project: creating, upgrading, scope
	  inputs.js      what a phase is given: approved work, materials
	  cycle.js       the guide - draft - curate - approve cycle
	  transfer.js    assembly, cost, review marks, export and import
	  drafter.js     a draft as jobs (pages, blind readings) and their replies joined
	Each part registers its functions on a shared object (T3ED_PARTS) and
	calls the others' through it, so the code reads as before. This file
	gathers them into T3ED. A page loads the parts first, then this file;
	under node, requiring this file loads them. A new function another part
	or the page needs is registered by its part and, if public, named below.
*/

if (typeof module !== 'undefined' && typeof require === 'function')
	['core.js', 'pages.js', 'tei-odd.js', 'tei.js', 'tei-assemble.js', 'tei-io.js', 'schematron.js', 'spec.js', 'leiden.js', 'layout.js', 'line-follow.js', 'lines.js', 'strips.js', 'graft.js', 'alignment.js', 'interlinear.js', 'senses.js', 'references.js', 'annotations.js', 'parallel-types.js', 'script.js', 'unknown-words.js', 'signs.js', 'glyphs.js', 'settle.js', 'closer.js', 'draft-check.js', 'kraken.js', 'kraken-train.js', 'model-trial.js', 'known-text.js', 'blind-check.js', 'checks-review.js', 'checks.js', 'checks-lines.js', 'integrity.js', 'prompt.js', 'project.js', 'inputs.js', 'cycle.js', 'team.js', 'transfer.js', 'drafter.js', 'store.js', 'backup.js', 'github.js', 'suggestions.js', 'proposals.js', 'corpus.js', 'preview.js', 'autopilot.js', 'autopilot-step.js'].forEach(function(f) { require('./edition/' + f); });
var T3ED = (function(E) {
	return {
		// core.js
		STAGES: E.STAGES,
		TASK_CLASS: E.TASK_CLASS,
		CLASS_TIER: E.CLASS_TIER,
		INFO: E.INFO,
		mainBlocks: E.mainBlocks,
		parseSkill: E.parseSkill,
		parseBlocks: E.parseBlocks,
		parseJSON: E.parseJSON,
		BLOCK_SHAPES: E.BLOCK_SHAPES,
		tagOrder: E.tagOrder,
		blockShape: E.blockShape,
		readBlock: E.readBlock,
		shapeNote: E.shapeNote,
		status: E.status,
		checkXML: E.checkXML,
		wordsNotInWitness: E.wordsNotInWitness,
		similarity: E.similarity,
		EFFORT: E.EFFORT,
		effortOf: E.effortOf, reasoningOf: E.reasoningOf,
		FRAME: E.FRAME,
		plainError: E.plainError,
		// pages.js
		diffLines: E.diffLines,
		pageStatus: E.pageStatus,
		flagPage: E.flagPage,
		isLayoutRecord: E.isLayoutRecord,
		parseLayoutRecord: E.parseLayoutRecord,
		layoutRecordToTEI: E.layoutRecordToTEI,
		layoutColumns: E.layoutColumns,
		lenientJSON: E.lenientJSON,
		isOverview: E.isOverview,
		changeRate: E.changeRate,
		changeByPage: E.changeByPage,
		sampleAdvice: E.sampleAdvice,
		PAGE_STAGES: E.PAGE_STAGES,
		pages: E.pages,
		mergeWork: E.mergeWork,
		mergePageReplies: E.mergePageReplies,
		distinctPages: E.distinctPages,
		// tei-odd.js
		briefElements: E.briefElements,
		renditions: E.renditions,
		oddModels: E.oddModels,
		RENDITION_SELECTOR: E.RENDITION_SELECTOR,
		phaseSchema: E.phaseSchema,
		phaseSchemaText: E.phaseSchemaText,
		textInElementOnly: E.textInElementOnly,
		wrapBareText: E.wrapBareText,
		misplacedElements: E.misplacedElements,
		NOT_INSIDE: E.NOT_INSIDE,
		contentRulesText: E.contentRulesText,
		CONTENT_RULES: E.CONTENT_RULES,
		oddRules: E.oddRules,
		oddCheck: E.oddCheck,
		oddSummary: E.oddSummary,
		oddModuleProblems: E.oddModuleProblems,
		fixOddModules: E.fixOddModules,
		TEI_MODULES: E.TEI_MODULES,
		MODULE_OF: E.MODULE_OF,
		NEEDS: E.NEEDS,
		PUBLISH_FORMATS: E.PUBLISH_FORMATS,
		// tei-assemble.js
		report: E.report,
		indexLocorum: E.indexLocorum,
		indexVerborum: E.indexVerborum,
		indexDivs: E.indexDivs,
		nameIndex: E.nameIndex,
		nameIndexCSV: E.nameIndexCSV,
		nameIndexTEI: E.nameIndexTEI,
		provenance: E.provenance,
		cycleKind: E.cycleKind,
		KIND_LABEL: E.KIND_LABEL,
		revisionDesc: E.revisionDesc,
		edition: E.edition,
		publication: E.publication,
		opmProject: E.opmProject,
		syncWordAttrs: E.syncWordAttrs,
		// tei-io.js
		findTags: E.findTags,
		readTEI: E.readTEI,
		locAppToInline: E.locAppToInline,
		importTEI: E.importTEI,
		exportTEI: E.exportTEI,
		phaseTEI: E.phaseTEI,
		PHASE_TEI_VERSION: E.PHASE_TEI_VERSION,
		searchTEI: E.searchTEI,
		IMPORT_STAGES: E.IMPORT_STAGES,
		IMPORTERS: E.IMPORTERS,
		registerImporter: E.registerImporter,
		isGrammateus: E.isGrammateus,
		readGrammateus: E.readGrammateus,
		grammateusExport: E.grammateusExport,
		// schematron.js
		xmlTree: E.xmlTree,
		xpath: E.xpath,
		xpathParse: E.xpathParse,
		oddConstraints: E.oddConstraints,
		runSchematron: E.runSchematron,
		EPIDOC_CONSTRAINTS: E.EPIDOC_CONSTRAINTS,
		// spec.js
		specReady: E.specReady,
		specElement: E.specElement,
		specAllowed: E.specAllowed,
		childrenAllowed: E.childrenAllowed,
		specAttributes: E.specAttributes,
		specCheck: E.specCheck,
		specText: E.specText,
		oddSchema: E.oddSchema,
		schemaErrors: E.schemaErrors,
		repairAttributes: E.repairAttributes,
		escapeNoteMarkup: E.escapeNoteMarkup,
		// leiden.js
		leidenToTEI: E.leidenToTEI,
		leidenShorthand: E.leidenShorthand,
		SIGNS: E.SIGNS,
		signPalette: E.signPalette,
		// layout.js
		parseIIIFManifest: E.parseIIIFManifest,
		parseIIIFToml: E.parseIIIFToml,
		iiifManifestFromToml: E.iiifManifestFromToml,
		facsimileZones: E.facsimileZones,
		readingOrder: E.readingOrder,
		iiifAnnotationList: E.iiifAnnotationList,
		iiifManifest3: E.iiifManifest3,
		layoutTEI: E.layoutTEI,
		// line-follow.js
		followLines: E.followLines, textBlocks: E.textBlocks, linePolygon: E.linePolygon, polygonLine: E.polygonLine, lineYAt: E.lineYAt,
		moveLine: E.moveLine, resizeLine: E.resizeLine, bendLine: E.bendLine, lineOrder: E.lineOrder, splitLine: E.splitLine, joinLines: E.joinLines, cropSlices: E.cropSlices,
		// lines.js
		findColumns: E.findColumns, findLines: E.findLines, findBoxes: E.findBoxes, boxesSurface: E.boxesSurface, readBoxesSurface: E.readBoxesSurface, lineBoxesFacsimile: E.lineBoxesFacsimile, lineCount: E.lineCount, boxesFor: E.boxesFor, cropFor: E.cropFor, lineCheckPrompt: E.lineCheckPrompt, glyphRefs: E.glyphRefs, glyphMatchPrompt: E.glyphMatchPrompt, marksFor: E.marksFor, addMark: E.addMark, clearMarks: E.clearMarks, modelBoxesPrompt: E.modelBoxesPrompt, parseModelBoxes: E.parseModelBoxes,
		buildBackupFiles: E.buildBackupFiles, mergeBackup: E.mergeBackup,
		// strips.js
		planStrips: E.planStrips, stripTargets: E.stripTargets, insertStrips: E.insertStrips,
		// graft.js
		graftWords: E.graftWords, graftLikeness: E.graftLikeness, transcriptionLines: E.transcriptionLines, locatedFromBoxes: E.locatedFromBoxes, graftRecord: E.graftRecord, runawayRepeat: E.runawayRepeat,
		lowConfidence: E.lowConfidence,
		LOW_CONF: E.LOW_CONF,
		layoutFormat: E.layoutFormat,
		layoutExport: E.layoutExport,
		quires: E.quires,
		quireHTML: E.quireHTML,
		// interlinear.js
		interlinearUnits: E.interlinearUnits,
		glossesXML: E.glossesXML,
		projectGlosses: E.projectGlosses,
		setGlosses: E.setGlosses,
		moveWord: E.moveWord,
		fillGlosses: E.fillGlosses,
		glossTranslation: E.glossTranslation,
		// senses.js
		senseList: E.senseList,
		senseKey: E.senseKey,
		senseUnits: E.senseUnits,
		sensesXML: E.sensesXML,
		projectSenses: E.projectSenses,
		setSenses: E.setSenses,
		senseFind: E.senseFind,
		senseEntry: E.senseEntry,
		senseBatch: E.senseBatch,
		sensePrompt: E.sensePrompt,
		readSenses: E.readSenses,
		// signs.js
		signNote: E.signNote, setSignList: E.setSignList, proposeSignList: E.proposeSignList,
		// glyphs.js
		glyphsLacking: E.glyphsLacking, setGlyphs: E.setGlyphs, glyphsFromSigns: E.glyphsFromSigns, glyphLines: E.glyphLines, readGlyphLines: E.readGlyphLines, markGlyphs: E.markGlyphs,
		addGlyphs: E.addGlyphs, readGlyphs: E.readGlyphs, plainGlyphs: E.plainGlyphs, glyphKey: E.glyphKey,
		// unknown-words.js
		WORD_PAIRS: E.WORD_PAIRS,
		textWords: E.textWords,
		readWordList: E.readWordList,
		wordListText: E.wordListText,
		setWordList: E.setWordList,
		wordPairs: E.wordPairs,
		unknownWords: E.unknownWords,
		checksForModel: E.checksForModel,
		// settle.js
		lineCounts: E.lineCounts,
		settlePlaces: E.settlePlaces,
		settleText: E.settleText,
		settle: E.settle,
		unsettle: E.unsettle,
		settleSpot: E.settleSpot,
		settleExamples: E.settleExamples,
		imageOfPage: E.imageOfPage,
		linePointsKey: E.linePointsKey,
		// closer.js
		settleAlike: E.settleAlike,
		settleDiffer: E.settleDiffer,
		settleCrops: E.settleCrops,
		lookPrompt: E.lookPrompt,
		readLook: E.readLook,
		setLook: E.setLook,
		// draft-check.js
		checkPages: E.checkPages,
		checkSheets: E.checkSheets,
		draftCheckPrompt: E.draftCheckPrompt,
		readDraftCheck: E.readDraftCheck,
		correctLines: E.correctLines,
		recordDraftCheck: E.recordDraftCheck,
		undoDraftChange: E.undoDraftChange,
		// kraken.js
		KRAKEN_MODELS: E.KRAKEN_MODELS,
		krakenModel: E.krakenModel,
		arrangeLines: E.arrangeLines,
		krakenPAGE: E.krakenPAGE,
		// kraken-train.js
		pickCanvases: E.pickCanvases,
		columnRows: E.columnRows,
		mainBlock: E.mainBlock,
		boxRows: E.boxRows,
		placeByBoxes: E.placeByBoxes,
		addPages: E.addPages,
		lastPage: E.lastPage,
		pageLines: E.pageLines,
		tiePages: E.tiePages,
		untie: E.untie,
		trainingLines: E.trainingLines,
		takeLines: E.takeLines,
		readingErrors: E.readingErrors,
		holdOut: E.holdOut,
		// model-trial.js
		trialReading: E.trialReading,
		trialScore: E.trialScore,
		trialCost: E.trialCost,
		trialSurer: E.trialSurer,
		// known-text.js
		knownText: E.knownText,
		matchKnown: E.matchKnown,
		// blind-check.js
		blindLines: E.blindLines,
		blindDraw: E.blindDraw,
		blindCompare: E.blindCompare,
		blindSwap: E.blindSwap,
		blindRest: E.blindRest,
		blindRange: E.blindRange,
		blindReport: E.blindReport,
		blindSays: E.blindSays,
		pageXMLOf: E.pageXMLOf,
		// references.js
		refSchemeId: E.refSchemeId,
		refTable: E.refTable,
		refUnits: E.refUnits,
		refCheck: E.refCheck,
		addReferences: E.addReferences,
		// alignment.js
		textDir: E.textDir,
		translations: E.translations,
		alignment: E.alignment,
		alignedSource: E.alignedSource,
		alpheiosExport: E.alpheiosExport,
		translationPairsExport: E.translationPairsExport,
		readAlpheios: E.readAlpheios,
		readUgarit: E.readUgarit,
		projectEntities: E.projectEntities,
		alignmentLinks: E.alignmentLinks,
		linkQuestions: E.linkQuestions,
		applyLinkDecisions: E.applyLinkDecisions,
		naaclExport: E.naaclExport,
		alignmentHub: E.alignmentHub,
		alignmentScore: E.alignmentScore,
		equivalences: E.equivalences,
		tmxExport: E.tmxExport,
		bilingualLexicon: E.bilingualLexicon,
		alignmentInsights: E.alignmentInsights,
		reviewQueue: E.reviewQueue,
		alignmentMatrix: E.alignmentMatrix,
		exportAlignmentsTSV: E.exportAlignmentsTSV,
		readAlignmentsTSV: E.readAlignmentsTSV,
		alignmentCoverage: E.alignmentCoverage,
		// corpus.js
		cleanCorpus: E.cleanCorpus,
		corpusAdd: E.corpusAdd,
		corpusStatus: E.corpusStatus,
		ghCorpus: E.ghCorpus,
		ghCorpusSave: E.ghCorpusSave,
		ghWorkStatus: E.ghWorkStatus,
		// proposals.js
		ghProposable: E.ghProposable,
		ghPropose: E.ghPropose,
		ghProposals: E.ghProposals,
		ghProposalReview: E.ghProposalReview,
		creditProposal: E.creditProposal,
		// suggestions.js
		readSuggestion: E.readSuggestion,
		ghSuggestions: E.ghSuggestions,
		suggestionStages: E.suggestionStages,
		suggestionEdit: E.suggestionEdit,
		acceptSuggestion: E.acceptSuggestion,
		declineSuggestion: E.declineSuggestion,
		suggestionDone: E.suggestionDone,
		suggestionResp: E.suggestionResp,
		// team.js
		TEAM_ROLES: E.TEAM_ROLES,
		cleanTeam: E.cleanTeam,
		assignedTo: E.assignedTo,
		memberDuty: E.memberDuty,
		mergeTeam: E.mergeTeam,
		codeowners: E.codeowners,
		teamResp: E.teamResp,
		githubName: E.githubName,
		orcidOf: E.orcidOf,
		// parallel-types.js
		PARALLEL_TYPES: E.PARALLEL_TYPES,
		parallelNotes: E.parallelNotes,
		setParallelType: E.setParallelType,
		// annotations.js
		tessExport: E.tessExport,
		isWebAnnotations: E.isWebAnnotations,
		readWebAnnotations: E.readWebAnnotations,
		commentaryAnnotations: E.commentaryAnnotations,
		isHypothesis: E.isHypothesis,
		anchorQuotes: E.anchorQuotes,
		readHypothesis: E.readHypothesis,
		isCSL: E.isCSL,
		cslToBibl: E.cslToBibl,
		// script.js
		scriptMix: E.scriptMix,
		foldLookalikes: E.foldLookalikes,
		normalizeClean: E.normalizeClean,
		hebrewMarkOrder: E.hebrewMarkOrder,
		greekUnicode: E.greekUnicode,
		greekSigma: E.greekSigma,
		hebrewPointing: E.hebrewPointing,
		literalTags: E.literalTags, midrashMarks: E.midrashMarks, htrUnchangedShare: E.htrUnchangedShare,
		lemmaSpelling: E.lemmaSpelling,
		ccatToMsd: E.ccatToMsd,
		measuredLines: E.measuredLines,
		lacunaFit: E.lacunaFit,
		// checks-review.js
		reviewFindings: E.reviewFindings,
		// checks.js
		check: E.check,
		AXES: E.AXES,
		checkAxis: E.checkAxis,
		axisCounts: E.axisCounts,
		authorities: E.authorities,
		// checks-lines.js
		ackKey: E.ackKey,
		chatResidue: E.chatResidue,
		approvalSheet: E.approvalSheet,
		repeatedRun: E.repeatedRun,
		linesByPage: E.linesByPage,
		inkPage: E.inkPage,
		inkCounts: E.inkCounts,
		recalled: E.recalled,
		parseDecisions: E.parseDecisions,
		unlandedDecisions: E.unlandedDecisions,
		pageJoinDuplicates: E.pageJoinDuplicates,
		croppedEdgeFragments: E.croppedEdgeFragments,
		// integrity.js
		integrityChecks: E.integrityChecks,
		staleMaterials: E.staleMaterials,
		staleCitations: E.staleCitations,
		untracedQuotes: E.untracedQuotes,
		labelEchoes: E.labelEchoes,
		layerLoss: E.layerLoss,
		bracketTokens: E.bracketTokens,
		bracketGaps: E.bracketGaps,
		hyphenSplits: E.hyphenSplits,
		copiedShare: E.copiedShare,
		longS: E.longS,
		// prompt.js
		conductNote: E.conductNote,
		approvedIds: E.approvedIds,
		buildPrompt: E.buildPrompt,
		buildIndependentPrompt: E.buildIndependentPrompt,
		scriptProfile: E.scriptProfile,
		promptToText: E.promptToText,
		describePrompt: E.describePrompt,
		parseSuggestion: E.parseSuggestion,
		blocksToText: E.blocksToText,
		// project.js
		newProject: E.newProject,
		SCOPES: E.SCOPES,
		scopeFromText: E.scopeFromText,
		upgrade: E.upgrade,
		OPTIONAL: E.OPTIONAL,
		suggestSkips: E.suggestSkips,
		// inputs.js
		setupOrient: E.setupOrient,
		addMaterial: E.addMaterial,
		googleBook: E.googleBook,
		pdfPlan: E.pdfPlan,
		repeatedImages: E.repeatedImages,
		inputsFor: E.inputsFor,
		approved: E.approved,
		approvedWork: E.approvedWork,
		// cycle.js
		checksKey: E.checksKey,
		sameRequest: E.sameRequest,
		freshChecks: E.freshChecks,
		startCycle: E.startCycle,
		receiveDraft: E.receiveDraft,
		selfDraft: E.selfDraft,
		curatedChanged: E.curatedChanged,
		approve: E.approve,
		importedWork: E.importedWork,
		skip: E.skip,
		reopen: E.reopen,
		staleFrom: E.staleFrom,
		nextDue: E.nextDue,
		reapprove: E.reapprove,
		isStale: E.isStale,
		downstream: E.downstream,
		advance: E.advance,
		blockChanges: E.blockChanges,
		unverifiedClaims: E.unverifiedClaims,
		openClaims: E.openClaims,
		singleWitness: E.singleWitness,
		phaseModel: E.phaseModel,
		modelFor: E.modelFor,
		taskClass: E.taskClass,
		tierLadder: E.tierLadder,
		nextTierModel: E.nextTierModel,
		family: E.family,
		familyInfo: E.familyInfo,
		secondReaderModel: E.secondReaderModel,
		setPhaseModel: E.setPhaseModel,
		reviveTextSkips: E.reviveTextSkips,
		// transfer.js
		spend: E.spend,
		estimate: E.estimate,
		edited: E.edited,
		draftScore: E.draftScore,
		markNeedsReview: E.markNeedsReview,
		setUnitReview: E.setUnitReview,
		exportGoldJSONL: E.exportGoldJSONL,
		exportPhase: E.exportPhase,
		importPhase: E.importPhase,
		mergeProject: E.mergeProject,
		splice: E.splice,
		spliceSources: E.spliceSources,
		progress: E.progress,
		// drafter.js
		draftPages: E.draftPages,
		blindFirst: E.blindFirst,
		planDraft: E.planDraft,
		draftPrompt: E.draftPrompt,
		readyJobs: E.readyJobs,
		finishDraft: E.finishDraft,
		jobPromptText: E.jobPromptText,
		// store.js
		toFolder: E.toFolder,
		fromFolder: E.fromFolder,
		folderChanges: E.folderChanges,
		applyFolderEdits: E.applyFolderEdits,
		sha256: E.sha256,
		wrapXML: E.wrapXML,
		unwrapXML: E.unwrapXML,
		STORE_FORMAT: E.STORE_FORMAT,
		folderWorkflow: E.folderWorkflow,
		folderAgents: E.folderAgents,
		blobsOut: E.blobsOut,
		blobsIn: E.blobsIn,
		blobRefs: E.blobRefs,
		folderZip: E.folderZip,
		unzipFolder: E.unzipFolder,
		// github.js
		ghPublish: E.ghPublish,
		ghFiles: E.ghFiles,
		ghMessage: E.ghMessage,
		gitSha: E.gitSha,
		ghOpen: E.ghOpen,
		ghChanges: E.ghChanges,
		ghAddress: E.ghAddress,
		// preview.js
		previewDoc: E.previewDoc,
		previewHeader: E.previewHeader,
		previewViews: E.previewViews,
		prettyXML: E.prettyXML,
		// autopilot.js
		redraftGuidance: E.redraftGuidance,
		autopilotExcerpt: E.autopilotExcerpt,
		autopilotOverviewOnly: E.autopilotOverviewOnly,
		autopilotLogEntry: E.autopilotLogEntry,
		autopilotOutcome: E.autopilotOutcome,
		autopilotSummary: E.autopilotSummary,
		autopilotJSONL: E.autopilotJSONL,
		machineApprove: E.machineApprove,
		isMachineApproved: E.isMachineApproved,
		isUnreviewed: E.isUnreviewed,
		markUnreviewed: E.markUnreviewed,
		runAutopilot: E.runAutopilot,
		autopilotReport: E.autopilotReport,
		autopilotFound: E.autopilotFound,
		pilotGate: E.pilotGate,
		pilotPage: E.pilotPage,
		ladderStart: E.ladderStart,
		AUTOPILOT_DECLINE: E.AUTOPILOT_DECLINE,
		autopilotRules: E.autopilotRules,
		// autopilot-step.js
		autopilotStart: E.autopilotStart,
		autopilotSwitch: E.autopilotSwitch,
		autopilotNext: E.autopilotNext,
		autopilotApplyPilot: E.autopilotApplyPilot,
		autopilotApplyDraft: E.autopilotApplyDraft,
		autopilotApplyFill: E.autopilotApplyFill,
		autopilotStatus: E.autopilotStatus,
		autopilotPilotPage: E.autopilotPilotPage,
	};
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));

if (typeof module !== 'undefined' && module.exports) module.exports = T3ED;
