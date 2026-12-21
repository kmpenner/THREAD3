/*
	edition/project.js - the project itself: creating and upgrading it, its
	scope and optional phases. Part of T3ED (thread3-edition.js); the rest of
	what was project.js is in inputs.js, cycle.js and transfer.js.
*/
(function(E) {
	var STAGES = E.STAGES;   // constants, from parts loaded earlier
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var advance = late('advance'), status = late('status');

	/*
		Projects made before a phase existed: give them the phase. A schema
		phase added after the project began is left out of its scope; a
		publish phase is simply waiting.
	*/
	function upgrade(project) {
		if (!project || !project.phases) return project;
		var changed = false;
		// Autopilot once marked the requests it supplied 'filled'; inputsFor and the prompt know only 'fulfilled'
		(project.requests || []).forEach(function(r) { if (r.status === 'filled') r.status = 'fulfilled'; });
		STAGES.forEach(function(s) {
			if (project.phases[s]) return;
			changed = true;
			project.phases[s] = s === 'odd' && STAGES.slice(STAGES.indexOf('odd') + 1).some(function(t) { return project.phases[t] && (project.phases[t].cycles || []).length; })
				? { status: 'skipped', cycles: [], skipReason: 'Not in the scope of this project: the Schema phase was added to THREAD3 after it began. Reopen it to write an ODD.' }
				// Review came after Assemble had already been approved here: the edition stays where it was; reopen Review to read it whole
				// Constitute came after the collation was already taken further here: the apparatus stands on the base witness, as before
				: s === 'constitute' && ['apparatus', 'translate', 'parallels', 'commentary', 'assemble'].some(function(t) { return project.phases[t] && (project.phases[t].cycles || []).length; })
				? { status: 'skipped', cycles: [], skipReason: 'Not in the scope of this project: the Constitute phase was added to THREAD3 after its collation was taken further. Reopen it to choose readings across the witnesses.' }
				: s === 'review' && project.phases.assemble && project.phases.assemble.status === 'approved'
				? { status: 'skipped', cycles: [], skipReason: 'Not in the scope of this project: the Review phase was added to THREAD3 after its edition was assembled. Reopen it to read the edition whole before publishing.' }
				: { status: 'pending', cycles: [] };
		});
		var cur = project.current, curPh = cur && project.phases[cur];
		var staleCur = cur
			? (!curPh || curPh.status === 'approved' || curPh.status === 'skipped')
			: STAGES.some(function(s) { var ph = project.phases[s]; return ph && ph.status !== 'approved' && ph.status !== 'skipped'; });
		if (changed || staleCur) advance(project);
		return project;
	}

	/* ---- projects -------------------------------------------------------- */

	function uid() {
		return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
	}

	/*
		What the editor means to make. A scope switches phases off at the
		start; any of them can be reopened later.
	*/
	var SCOPES = {
		full:        { label: 'Full edition', blurb: 'All nineteen phases: text, apparatus, annotation, translation and commentary.', off: [] },
		critical:    { label: 'Critical text with apparatus', blurb: 'Transcribe, normalize, collate and build an apparatus.',
		               off: ['annotate', 'entities', 'translate', 'parallels', 'commentary'] },
		translation: { label: 'Text and translation', blurb: 'A reading text with a facing translation.',
		               off: ['annotate', 'entities', 'collate', 'constitute', 'apparatus', 'parallels', 'commentary'] },
		diplomatic:  { label: 'Diplomatic transcription', blurb: 'Describe the witness and transcribe it letter by letter; nothing more.',
		               off: ['normalize', 'annotate', 'entities', 'collate', 'constitute', 'apparatus', 'translate', 'parallels', 'commentary'] }
	};

	// the scope a plain description asks for, or null when it names none
	function scopeFromText(t) {
		t = String(t || '').toLowerCase();
		if (/\bdiplomatic\b|\btranscri(be|ption) only\b|letter by letter/.test(t) && !/\btranslat|\bapparatus|\bcommentary/.test(t)) return 'diplomatic';
		if (/\bapparatus\b|\bcritical (text|edition)\b|\bcollat/.test(t)) return 'critical';
		if (/\btranslat/.test(t) && !/\bcommentary\b|\bannotat/.test(t)) return 'translation';
		if (/\bfull edition\b|\bcommentary\b/.test(t)) return 'full';
		return null;
	}

	// phases the editor may leave out; Orient, Plan and Assemble always run
	var OPTIONAL = ['odd', 'catalogue', 'layout', 'transcribe', 'reread', 'normalize', 'annotate', 'entities',
		'collate', 'constitute', 'apparatus', 'translate', 'parallels', 'commentary', 'review', 'publish'];

	function langKey(l) {
		l = String(l || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
		var alias = { english: 'en', en: 'en', 'en-us': 'en', 'en-gb': 'en', eng: 'en', french: 'fr', fran\u00e7ais: 'fr', fr: 'fr', fra: 'fr', fre: 'fr',
			german: 'de', deutsch: 'de', de: 'de', deu: 'de', ger: 'de', spanish: 'es', es: 'es', spa: 'es', italian: 'it', it: 'it', ita: 'it' };
		return alias[l] || l;
	}

	/*
		Phases that the facts given at creation suggest leaving out: a text
		already in the language it would be translated into needs no
		translation. (Whether there is another witness to collate is known
		only once the library is searched, in Collate.)
	*/
	function suggestSkips(item) {
		var out = [];
		if (item && item.language && langKey(item.language) === langKey(item.target_language || 'English'))
			out.push({ stage: 'translate', reason: 'the text is already in ' + item.language });
		return out;
	}

	function newProject(item) {
		var phases = {};
		STAGES.forEach(function(s) { phases[s] = { status: 'pending', cycles: [] }; });
		phases.orient.status = 'active';
		var scope = SCOPES[item.scope] ? item.scope : 'full';
		if (Array.isArray(item.off)) {
			// the editor's own choice of phases, with a reason for each one left out
			var why = item.offReasons || {};
			item.off.forEach(function(s) {
				if (!phases[s] || OPTIONAL.indexOf(s) < 0) return;
				phases[s] = { status: 'skipped', cycles: [], skipReason: 'Not in the scope chosen: ' + (why[s] || 'switched off when the project was created') + '.' };
			});
		} else SCOPES[scope].off.forEach(function(s) { phases[s] = { status: 'skipped', cycles: [], skipReason: 'Not in the scope chosen: ' + SCOPES[scope].label.toLowerCase() + '.' }; });
		return {
			scope: scope,
			id: uid(),
			created: new Date().toISOString(),
			updated: new Date().toISOString(),
			item: {
				title: item.title || '',
				witness: item.witness || '',
				section: item.section || '',
				target_language: item.target_language || 'English',
				language: item.language || '',
				notes: item.notes || '',
				docID: item.docID || ''
			},
			identification: '',
			standards: '',
			briefs: {},
			notes: [],
			materials: [],
			requests: [],
			phases: phases,
			current: 'orient'
		};
	}

	E.upgrade = upgrade; E.uid = uid; E.SCOPES = SCOPES; E.scopeFromText = scopeFromText; E.OPTIONAL = OPTIONAL; E.langKey = langKey; E.suggestSkips = suggestSkips; E.newProject = newProject;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
