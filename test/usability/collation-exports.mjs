/*
 * test/usability/collation-exports.mjs - PAGE import, collation exports, rubrics, Flash deck, ITSEE import.
 * Blocks moved verbatim from usability.mjs (Phase A modularization);
 * each block is one async function run in order on the shared page.
 */
export const blocks = [
	{ name: 'Track 1.1', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// Track 1.1: a PAGE import's paratext and doubtful words, in Reread
	const lc = await page.evaluate(() => {
		const keep = { ph: JSON.stringify(P.phases), bm: JSON.stringify(blockMode), v: view };
		const pageXml = '<PcGts><Page imageFilename="x.jpg" imageWidth="1000" imageHeight="1500">'
			+ '<TextRegion id="h" type="header"><TextLine><Coords points="10,10 900,10 900,50 10,50"/><TextEquiv><Unicode>LIBER PRIMUS</Unicode></TextEquiv></TextLine></TextRegion>'
			+ '<TextRegion id="p" type="paragraph"><TextLine><Coords points="10,100 900,100 900,140 10,140"/><TextEquiv><Unicode>alpha beta</Unicode></TextEquiv>'
			+ '<Word><Coords points="10,100 110,100 110,140 10,140"/><TextEquiv conf="0.4"><Unicode>alpha</Unicode></TextEquiv></Word>'
			+ '<Word><Coords points="120,100 220,100 220,140 120,140"/><TextEquiv conf="0.99"><Unicode>beta</Unicode></TextEquiv></Word>'
			+ '</TextLine></TextRegion></Page></PcGts>';
		const parts = T3ED.readTEI(pageXml);
		// the running head goes to the transcription; the layout phase carries its zone
		const r = { paratext: /<fw type="header"[^>]*>LIBER PRIMUS<\/fw>/.test(parts.transcribe) && /zone xml:id="page-1-header-1"/.test(parts.layout) };
		P.phases.layout = { status: 'approved', cycles: [], approved: { WORK: parts.layout, STATUS: 'done' } };
		P.phases.transcribe = { status: 'approved', cycles: [], approved: { WORK: parts.transcribe, STATUS: 'done' } };
		P.phases.reread = { status: 'current', cycles: [] };
		const c = T3ED.startCycle(P, 'reread', '');
		T3ED.receiveDraft(P, 'reread', c, '=== WORK ===\n' + parts.transcribe + '\n=== STATUS ===\ndone\n');
		view = 'reread';
		blockMode.WORK = 'read'; render();
		const chip = $('#lowconf .wordchip').first();
		r.panel = $('#lowconf').length === 1 && $('#lowconf .wordchip').length === 1;
		r.worst = chip.length ? /alpha/.test(chip.text()) && /40%/.test(chip.text()) && /line 1/.test(chip.text()) : false;
		r.zone = chip.length ? /-w1$/.test(chip.attr('data-wordzone') || '') : false;
		r.mark = $('#main .preview .w.lowconf[data-wordzone]').length === 1;
		r.check = (c.checks || []).some(x => x.code === 'low_conf') && /low confidence/.test($('#approvalSheet').text());
		chip.trigger('click');   // no image in this state: the pan is a no-op, and must not throw
		blockMode.WORK = 'tei'; render();
		r.edited = $('#main .t3x-lowconf').length === 1 && /alpha/.test($('#main .t3x-lowconf').text());
		r.paratextShown = /LIBER PRIMUS/.test($('#main').text());
		P.phases = JSON.parse(keep.ph); blockMode = JSON.parse(keep.bm); view = keep.v; render();
		return r;
	});
	check('a PAGE import keeps paratext apart, and Reread lists and marks the doubtful words (worst first, clickable)',
		lc.paratext && lc.panel && lc.worst && lc.zone && lc.mark && lc.check && lc.edited && lc.paratextShown, JSON.stringify(lc));
	} },
	{ name: 'collation exports and statistics (open-cbgm, Stemmaweb CSV, witness agreement, heat map)', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// collation exports and statistics (open-cbgm, Stemmaweb CSV, witness agreement, heat map)
	const cx = await page.evaluate(async () => {
		const keep = { ph: JSON.stringify(P.phases), v: view, dl: window.download };
		const xml = '<listWit><witness xml:id="A1"/><witness xml:id="B1"/><witness xml:id="C1"/></listWit>'
			+ '<div type="collation"><ab n="Isa 1:16"><app n="Isa 1:16"><lem wit="#A1 #B1">λούσασθε</lem><rdg wit="#C1">λουσασθαι</rdg></app> καθαροὶ</ab>'
			+ '<ab n="Isa 1:17"><app n="Isa 1:17"><lem wit="#A1">μάθετε</lem><rdg wit="#B1"/><witDetail type="lac" wit="#C1"/></app></ab></div>';
		const r = {}, files = {};
		window.download = (name, text) => { files[name] = text; };
		try {
			P.phases.apparatus = { status: 'current', cycles: [] };
			const c = T3ED.startCycle(P, 'apparatus', '');
			T3ED.receiveDraft(P, 'apparatus', c, '=== WORK ===\n' + xml + '\n=== STATUS ===\ndone\n');
			view = 'apparatus'; render();
			r.fold = $('details.grpfold[data-grpfold="collExports"]').length === 1;
			$('#showAgreement').trigger('click');
			r.agreement = $('#collStatsOut table.agreement').length === 1 && /A1/.test($('#collStatsOut').text()) && /50/.test($('#collStatsOut').text());
			$('#showHeatmap').trigger('click');
			r.heat = $('#collStatsOut mark.heat').length === 2 && /Isa 1:17/.test($('#collStatsOut .heatref').last().text());
			$('#showFrequency').trigger('click'); $('#dlFrequencyCsv').trigger('click');
			r.freq = $('#collStatsOut table.freq').length === 1 && /^word,/.test(files['word-frequencies.csv'] || '') && /\nμάθετε,/.test(files['word-frequencies.csv'] || '');
			$('#dlOpenCbgm').trigger('click'); $('#dlAlignCsv').trigger('click'); $('#dlWitTokens').trigger('click');
			r.cbgm = /<rdg n="a" wit="A A1 B1">λούσασθε<\/rdg>/.test(files['collation-open-cbgm.xml'] || '');
			r.csv = /Isa 1:17,μάθετε,,#LACUNA#/.test(files['alignment.csv'] || '');
			r.tokens = /"original": "μάθετε"/.test(files['witness-tokens.json'] || '');
			$('#dlItsee').trigger('click');
			r.itsee = /<ab xml:id="[^"]*1\.16"/.test(files['collation-itsee.xml'] || '') && /<rdg n="b"[^>]*wit="C1"[^>]*>λουσασθαι<\/rdg>/.test(files['collation-itsee.xml'] || '');
			$('#dlTeiphy').trigger('click'); $('#dlLocalStemma').trigger('click');
			r.teiphy = /<rdg type="omission" wit="#B1"\/>/.test(files['collation-teiphy.xml'] || '') && /<witDetail type="lac" wit="#C1"\/>/.test(files['collation-teiphy.xml'] || '');
			r.dot = /^digraph "local-stemma"/.test(files['local-stemma.dot'] || '') && /\[label="omission"\]/.test(files['local-stemma.dot'] || '');
		} finally {
			window.download = keep.dl; P.phases = JSON.parse(keep.ph); view = keep.v; render();
		}
		return r;
	});
	check('the collation exports for open-cbgm, teiphy and Stemmaweb, the local-stemma dot, and shows witness agreement, word frequencies and a variation heat map',
		cx.fold && cx.agreement && cx.heat && cx.freq && cx.cbgm && cx.csv && cx.tokens && cx.itsee && cx.teiphy && cx.dot, JSON.stringify(cx));
	} },
	{ name: 'the rubric report (Phase 4)', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the rubric report (Phase 4): rubrics in the apparatus work, compared by location
	const rb = await page.evaluate(() => {
		const keep = { ph: JSON.stringify(P.phases), v: view, dl: window.download, bl: P.baseline }, files = {}, r = {};
		window.download = (name, text) => { files[name] = text; };
		try {
			P.baseline = null;
			const xml = '<listWit><witness xml:id="A1"/></listWit><div type="apparatus"><ab n="Isa 1:17"><hi rend="rubric">فصل أول</hi><app n="Isa 1:17"><lem wit="#A1">μάθετε</lem><rdg wit="#A1">μάθετε</rdg></app></ab></div>';
			P.phases.apparatus = { status: 'current', cycles: [] };
			const c = T3ED.startCycle(P, 'apparatus', '');
			T3ED.receiveDraft(P, 'apparatus', c, '=== WORK ===\n' + xml + '\n=== STATUS ===\ndone\n');
			view = 'apparatus'; render();
			r.btn = $('#dlRubrics').length === 1;
			$('#dlRubrics').trigger('click');
			r.table = /<table class="rubrics">/.test($('#collStatsOut').html() || '');
			r.text = /فصل أول/.test($('#collStatsOut').text());
			$('#dlRubricsCsv').trigger('click');
			r.csv = /^loc,this\r\nIsa 1:17,فصل أول\r\n$/.test(files['rubrics.csv'] || '');
		} finally {
			window.download = keep.dl; P.phases = JSON.parse(keep.ph); view = keep.v; P.baseline = keep.bl; render();
		}
		return r;
	});
	check('the Rubric report button (shown when rubrics are present) compares them by location and downloads CSV',
		rb.btn && rb.table && rb.text && rb.csv, JSON.stringify(rb));
	} },
	{ name: 'the annotated words go out as a Flash! Pro deck', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// the annotated words go out as a Flash! Pro deck
	const fp = await page.evaluate(() => {
		const keep = { ph: JSON.stringify(P.phases), v: view, dl: window.download }, files = {}, r = {};
		const xml = '<div type="edition" xml:lang="grc"><pb n="175"/><note place="margin-top"><w lemma="ἐφίστημι" pos="verb" msd="Tense=Aor|VerbForm=Inf|Voice=Act">ἐπιστῆσαί</w></note>'
			+ '<ab n="1:16"><w lemma="καθαρός" pos="adj" msd="Case=Nom|Number=Plur">καθαροὶ</w> <w lemma="γίγνομαι" pos="verb">γένεσθε</w></ab>'
			+ '<ab n="1:17"><w lemma="μανθάνω" pos="verb" msd="Mood=Imp|Number=Plur|Person=2|Tense=Aor|VerbForm=Fin|Voice=Act">μάθετε</w></ab></div>';
		window.download = (name, text, type) => { files[name] = { text, type }; };
		try {
			P.phases.annotate = { status: 'current', cycles: [] };
			const c = T3ED.startCycle(P, 'annotate', '');
			T3ED.receiveDraft(P, 'annotate', c, '=== WORK ===\n' + xml + '\n=== STATUS ===\ndone\n');
			view = 'annotate'; render();
			r.button = $('#dlFlashPro').length === 1;
			$('#dlFlashPro').trigger('click');
			const name = Object.keys(files).find(n => /\.flashpro\.json$/.test(n)) || '';
			const d = name ? JSON.parse(files[name].text) : {};
			r.name = name; r.type = name && files[name].type;
			r.cards = (d.cards || []).length;
			r.card = (d.cards || []).find(c => c.front === 'ἐπιστῆσαί') || null;
			r.deck = d.language === 'Greek' && /^thread3_/.test(d.id || '') && (d.bundles || []).some(b => b.name === '1:17');
		} finally {
			window.download = keep.dl; P.phases = JSON.parse(keep.ph); view = keep.v; render();
		}
		return r;
	});
	check('the annotated words download as a Flash! Pro deck (form, then lemma and parsing, by verse)',
		fp.button && fp.type === 'application/json' && fp.cards === 4 && fp.deck && fp.card && fp.card.back === 'ἐφίστημι · verb · aorist active infinitive',
		JSON.stringify(Object.assign({}, fp, { card: fp.card && fp.card.back })));
	} },
	{ name: 'a collation made in the ITSEE collation editor or Apatosaurus comes in as a draft of Collate', run: async (ctx) => {
		const { page, check, wait, dl, fs, path, ROOT, errors, vm, DOMParser, scripts, browser, server, PORT } = ctx;
	// a collation made in the ITSEE collation editor or Apatosaurus comes in as a draft of Collate
	const itPath = path.join(dl, 'apatosaurus.xml');
	fs.writeFileSync(itPath, '<TEI><teiHeader><listWit><witness n="A"/><witness n="B"/></listWit></teiHeader><text><body>'
		+ '<ab xml:id="Isa.1.16">λούσασθε καθαροὶ γένεσθε<app from="2" to="2"><rdg n="a" type="-" wit="A">λούσασθε</rdg><rdg n="b" type="orth" wit="B">λουσασθαι</rdg></app></ab></body></text></TEI>');
	const itKeep = await page.evaluate(() => { const k = { ph: JSON.stringify(P.phases.collate), v: view }; P.phases.collate = { status: 'current', cycles: [] }; view = 'collate'; render(); window.__itKeep = k; return !!$('#impItsee').length; });
	await (await page.$('#impItseeFile')).uploadFile(itPath);
	await page.waitForFunction(() => { const cs = P.phases.collate.cycles || []; const c = cs[cs.length - 1]; return c && c.blocks && /itsee-import/.test(c.blocks.WORK || ''); }, { timeout: 5000 }).catch(() => {});
	const itImp = await page.evaluate(() => {
		const cs = P.phases.collate.cycles || [], c = cs[cs.length - 1] || {}, w = (c.blocks || {}).WORK || '';
		const r = { draft: /itsee-import/.test(w), orth: /type="orthographic"/.test(w), model: c.model, status: P.phases.collate.status };
		P.phases.collate = JSON.parse(window.__itKeep.ph); view = window.__itKeep.v; render();
		return r;
	});
	check('an ITSEE / Apatosaurus collation imports as a Collate draft, not an approved phase',
		itKeep && itImp.draft && itImp.orth && itImp.status !== 'approved', JSON.stringify(itImp));
	} },
];
