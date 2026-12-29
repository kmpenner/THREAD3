/*
	edition/inputs.js - what a phase is given: approved work, materials and
	the requests they fulfil, and the Orient setup. Part of T3ED
	(thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, FRAME = E.FRAME, PAGE_STAGES = E.PAGE_STAGES;   // constants, from parts loaded earlier
	// from the other parts, looked up when called, so the parts may load in any order
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var approve = late('approve'), receiveDraft = late('receiveDraft'), startCycle = late('startCycle');

	function approved(project, stage) {
		var ph = project.phases[stage];
		return ph && ph.status === 'approved' && ph.approved ? ph.approved : null;
	}

	function approvedWork(project, stage) {
		var a = approved(project, stage);
		var w = a ? a.WORK || '' : '';
		return stage === 'annotate' || stage === 'entities' ? wordIds(w) : w;
	}

	/*
		Every annotated word gets an xml:id from its verse and its place in
		it ("w-1-16b-3"), so that the translation can be aligned to it word
		by word. The ids are worked out afresh each time, not stored: the
		same words in the same verse always get the same ids, in annotate
		and in entities alike. Ids the editor or model gave are kept.
	*/
	function wordIds(xml) {
		if (!xml || !/<w\b/.test(xml)) return xml;
		var verse = '', n = 0, used = {};
		xml.replace(/xml:id="([^"]+)"/g, function(m, id) { used[id] = 1; });
		return xml.replace(/<(ab|l|milestone|w)\b([^>]*?)(\/?)>/g, function(m, tag, attrs, close) {
			if (tag !== 'w') {
				var v = (attrs.match(/\sn="([^"]*)"/) || [])[1];
				if (v && (tag !== 'milestone' || /unit="verse"/.test(attrs))) { verse = v; n = 0; }
				return m;
			}
			n++;
			if (/\sxml:id="/.test(attrs)) return m;
			var id = 'w-' + (verse || '0').replace(/[^A-Za-z0-9]+/g, '-') + '-' + n;
			while (used[id]) id += 'x';
			used[id] = 1;
			return '<w xml:id="' + id + '"' + attrs + close + '>';
		});
	}

	function nextMaterialId(project) {
		var n = 0;
		project.materials.forEach(function(m) { var k = +String(m.id).slice(1); if (k > n) n = k; });
		return 'R' + (n + 1);
	}

	function addMaterial(project, mat) {
		var m = {
			id: nextMaterialId(project),
			kind: mat.kind || 'text',
			label: mat.label || '',
			provenance: mat.provenance || '',
			text: mat.text || '',
			images: mat.images || [],      // [{name, url}] - url may be a data: URL
			request: mat.request || null,
			added: new Date().toISOString()
		};
		if (mat.foundBy) m.foundBy = mat.foundBy;
		if (mat.machineReading) m.machineReading = mat.machineReading;   // { model, lines: [plain lines], pageId? } from a MiDRASH/HTR import
		if (mat.manifest) m.manifest = mat.manifest;
		if (mat.sameSheetAs) m.sameSheetAs = mat.sameSheetAs;   // another image of that material's sheet: not drafted as a page of its own   // { url, label, metadata: [{label, value}] } from a IIIF manifest
		project.materials.push(m);
		if (m.request) {
			project.requests.forEach(function(r) { if (r.id === m.request) { r.status = 'fulfilled'; r.material = m.id; } });
		}
		return m;
	}

	/*
		A Google Books address: { id, url, image }, or null. image is true for
		the address of a page picture. Google signs those, and answers any other
		with a picture saying "image not available", so none can be linked to.
	*/
	function googleBook(address) {
		var u;
		try { u = new URL(String(address || '').trim()); } catch (e) { return null; }
		if (!/^https?:$/.test(u.protocol)) return null;
		var api = /^books\.googleusercontent\.com$/i.test(u.hostname), shop = /^play\.google\.com$/i.test(u.hostname);
		if (!api && !shop && !/^(books|www)\.google\.(com|[a-z]{2}|com?\.[a-z]{2})$/i.test(u.hostname)) return null;
		if (!/^\/books(\/|$)/.test(u.pathname)) return null;
		var m = /^\/books\/edition\/[^/]+\/([\w-]+)/.exec(u.pathname), id = u.searchParams.get('id') || (m && m[1]) || '';
		if (!/^[\w-]{6,}$/.test(id)) return null;
		return { id: id, url: 'https://books.google.com/books?id=' + id, image: /^\/books\/(content|publisher\/content)/.test(u.pathname) };
	}

	// "30-33,40" -> [30, 31, 32, 33, 40]
	function pageList(s) {
		var out = [], bad = new Error('Pages “' + s + '”: give the PDF’s own pages as 30, 30-33 or 30-33,40');
		String(s).split(',').forEach(function(part) {
			var m = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part), a = m && +m[1], b = m && +(m[2] || m[1]);
			if (!m || !a || b < a) throw bad;
			if (b - a >= 1000) throw new Error('Pages “' + s + '”: too many pages at once');
			for (var n = a; n <= b; n++) if (out.indexOf(n) < 0) out.push(n);
		});
		return out;
	}
	function spellPages(a) {
		var runs = [];
		a.forEach(function(n) { var r = runs[runs.length - 1]; if (r && r[1] === n - 1) r[1] = n; else runs.push([n, n]); });
		return runs.map(function(r) { return r[0] === r[1] ? r[0] : r.join('–'); }).join(', ');
	}
	/*
		What pages of a PDF are called and where they come from, the same on the
		page and in the CLI: { pages, names, label, provenance }. o: { file,
		pages: "30-33", count (pages in the PDF), printed (the number printed on
		the first page listed), source (an address), provenance, sha256, how }.
	*/
	function pdfPlan(o) {
		var want = pageList(o.pages), first = o.printed ? +o.printed : 0;
		var over = o.count ? want.filter(function(n) { return n > o.count; }) : [];
		if (over.length) throw new Error(o.file + ' has ' + o.count + ' pages, so there is no page ' + over[0]);
		if (o.printed && (!/^\d+$/.test(o.printed) || !first)) throw new Error('The printed page number has to be a number, 1 or more');
		var printed = first ? want.map(function(n) { return first + n - want[0]; }) : null;
		if (printed && printed.some(function(n) { return n < 1; })) throw new Error('The printed number belongs to the first page listed; a page before it would have none');
		var s = want.length === 1 ? '' : 's', book = o.source ? googleBook(o.source) : null;
		return {
			pages: want,
			names: want.map(function(n, i) { return printed ? 'p' + printed[i] + '.jpg' : 'pdf-' + n + '.jpg'; }),
			label: printed ? (s ? 'pp. ' : 'p. ') + spellPages(printed) : 'PDF page' + s + ' ' + spellPages(want) + ' of ' + o.file,
			provenance: [
				o.provenance ? String(o.provenance).replace(/\.?\s*$/, '.') : '',
				book ? 'Google Books ' + book.id + ', ' + book.url + ' .' : o.source ? o.source + ' .' : '',
				'PDF page' + s + ' ' + spellPages(want) + (printed ? ' (printed page' + s + ' ' + spellPages(printed) + ')' : '') + ' of ' + o.file + (o.sha256 ? ', sha256 ' + o.sha256 : '') + ', ' + o.how + '.',
				book ? 'A “Digitized by Google” mark on a page is not part of the book.' : ''
			].filter(Boolean).join(' ')
		};
	}

	/*
		The same picture under more than one name: [[name, name...], ...]. Either
		a page added twice, or a site's "not available" picture standing in for
		several pages. Two blank pages of a PDF can also be identical.
	*/
	function repeatedImages(images) {
		var by = new Map();
		(images || []).forEach(function(im) {
			if (!im || !im.url) return;
			if (by.has(im.url)) by.get(im.url).push(im.name); else by.set(im.url, [im.name]);
		});
		return Array.from(by.values()).filter(function(n) { return n.length > 1; });
	}

	// earlier phases (and materials) a phase is given: its brief's inputs if it names any, else all
	function inputsFor(project, stage) {
		var brief = project.briefs[stage] || {};
		var named = Array.isArray(brief.inputs) ? brief.inputs.map(String) : [];
		var idx = STAGES.indexOf(stage);
		var earlier = STAGES.slice(2, idx).filter(function(s) { return FRAME.indexOf(s) < 0 && approved(project, s); });
		if (stage === 'publish') earlier = ['catalogue', 'commentary'].filter(function(s) { return approved(project, s); });
		// Review reads the assembled edition, given whole in the prompt: the parts again would double it
		if (stage === 'review') earlier = [];
		var stages = earlier, mats = project.materials.map(function(m) { return { id: m.id, files: null }; });
		var namedStages = named.filter(function(n) { return STAGES.indexOf(n) >= 0; });
		var namedMats = named.filter(function(n) { return /^R\d+/.test(n); });
		if (namedStages.length) stages = earlier.filter(function(s) { return namedStages.indexOf(s) >= 0; });
		if (namedMats.length) {
			var by = {};
			namedMats.forEach(function(n) {
				var id = n.split('/')[0], file = n.indexOf('/') > 0 ? n.slice(n.indexOf('/') + 1) : null;
				by[id] = by[id] || { id: id, files: [] };
				if (file) by[id].files.push(file); else by[id].files = null;
			});
			// materials fulfilled for requests asked at or before this stage are also included
			(project.requests || []).forEach(function(r) {
				if (r.status === 'fulfilled' && r.material) {
					var relevant = false;
					if (r.for_stages && r.for_stages.length) relevant = r.for_stages.indexOf(stage) >= 0;
					else if (r.stage && STAGES.indexOf(r.stage) >= 0 && STAGES.indexOf(r.stage) <= idx) relevant = true;
					if (relevant && !by[r.material]) by[r.material] = { id: r.material, files: null };
				}
			});
			// for page-level image stages, all available image materials must be accessible
			if (PAGE_STAGES.indexOf(stage) >= 0) {
				(project.materials || []).forEach(function(m) {
					if (m.images && m.images.length && !by[m.id]) by[m.id] = { id: m.id, files: null };
				});
			}
			mats = Object.keys(by).map(function(k) { return by[k]; })
				.filter(function(x) { return project.materials.some(function(m) { return m.id === x.id; }); });
		}
		// the edited stages depend on their predecessor even if a brief forgot it
		var needs = { reread: ['transcribe'], normalize: ['reread', 'transcribe'], annotate: ['normalize'],
			entities: ['annotate'], constitute: ['collate', 'normalize'], apparatus: ['collate', 'constitute'], translate: ['normalize'] }[stage] || [];
		needs.forEach(function(s) { if (approved(project, s) && stages.indexOf(s) < 0) stages.push(s); });
		// the translation is aligned word by word to the annotated text, when there is one
		if (stage === 'translate') {
			var tagged = ['entities', 'annotate'].filter(function(s) { return approved(project, s); })[0];
			if (tagged && stages.indexOf(tagged) < 0) stages.push(tagged);
		}
		// after Reread the reread text replaces the transcription: sending both doubles the prompt
		if (idx > STAGES.indexOf('reread') && approved(project, 'reread'))
			stages = stages.filter(function(s) { return s !== 'transcribe'; });
		// after Reread the page images are no longer read, only the text: keep just the files a brief names
		if (idx > STAGES.indexOf('reread'))
			mats = mats.map(function(x) {
				var m = project.materials.filter(function(y) { return y.id === x.id; })[0];
				return m && m.images && m.images.length && !x.files ? { id: x.id, files: [] } : x;
			});
		stages.sort(function(a, b) { return STAGES.indexOf(a) - STAGES.indexOf(b); });
		return { stages: stages, materials: mats };
	}

	// two images of one sheet: say so, so the model reads the sharper one rather than taking the first as all there is (Armenicus trial, 2026-12)
	function sameSheetText(project, m) {
		var others = project.materials.filter(function(x) { return x.id !== m.id && ((m.sameSheetAs && (x.id === m.sameSheetAs || x.sameSheetAs === m.sameSheetAs)) || x.sameSheetAs === m.id); }).map(function(x) { return x.id; });
		return others.length ? '\nThe same page is also shown in ' + others.join(', ') + ': read each word from whichever image shows it more clearly.' : '';
	}
	function materialParts(project, refs, maxImages, page, stage) {
		var parts = [], images = 0;
		refs.forEach(function(ref) {
			var m = project.materials.filter(function(x) { return x.id === ref.id; })[0];
			if (!m) return;
			var head = '--- Material ' + m.id + ': ' + (m.label || m.kind) + (m.provenance ? ' (source: ' + m.provenance + ')' : '') + ' ---';
			if (m.machineReading) head += '\n# Machine reading (MiDRASH, ' + (m.machineReading.model || 'HTR') + ')\nCorrect it line by line against the image; do not retype the page from scratch, and keep each line\'s facs. A line unchanged from the machine reading is still your responsibility: settle it against the image before you keep it.';
			parts.push({ type: 'text', text: head + manifestText(m) + (m.text ? '\n' + m.text : '') + (m.images && m.images.length ? sameSheetText(project, m) + '\nThese images are the best the editor has, at the size the source supplies. Do not request higher resolution or enlarged crops; where the writing cannot be read, say so with the markup the schema allows.' : '') });
			(m.images || []).forEach(function(im) {
				if (ref.files && ref.files.indexOf(im.name) < 0) return;
				// a page's job also gets the other images of its sheet (a sharper scan added later, a UV image)
				if (page && !(page.id === m.id && page.file === im.name) && m.sameSheetAs !== page.id) return;
				if (images >= maxImages) {
					parts.push({ type: 'text', text: '[' + m.id + '/' + im.name + ' not attached: image limit reached]' });
					return;
				}
				images++;
				parts.push({ type: 'text', text: '[' + m.id + '/' + im.name + ']' });
				parts.push({ type: 'image_url', image_url: { url: im.url } });
				// Transcribe and Reread also get each written line cut from the page, when the editor chose that in Layout.
				// Opt-in: crops helped a clear Latin hand (CER 0.028 → 0.020) but hurt faint Greek majuscule (0.04 → 0.08).
				var lb = (stage === 'transcribe' || stage === 'reread') && E.boxesFor && E.boxesFor(project, m.id, im.name);
				var counts = lb && E.lineCounts(project, m.id + '/' + im.name);
				if (lb && lb.sendCrops && lb.crops && lb.crops.length && !(counts && !counts.same)) {
					parts.push({ type: 'text', text: 'Line crops of ' + m.id + '/' + im.name + ' follow, one per written line, cut from the boxes the editor set in Layout. Read each line from its crop (use the whole page for context), and number <lb n> as the crops are numbered; within a column, line N of the crop is <lb n="N"/>.' });
					lb.crops.forEach(function(c) {
						parts.push({ type: 'text', text: '[line ' + c.n + (lb.columns.length > 1 ? ' of column ' + c.col : '') + ']' });
						parts.push({ type: 'image_url', image_url: { url: c.url } });
					});
				}
			});
		});
		return parts;
	}

	// the holding institution's own record, as its IIIF manifest gives it: the model should not have to guess the repository
	function manifestText(m) {
		var md = m.manifest && m.manifest.metadata || [];
		if (!md.length) return '';
		return '\nThe holding institution\'s record (IIIF manifest ' + (m.manifest.url || '') + '):\n' + md.map(function(x) { return '- ' + x.label + ': ' + x.value; }).join('\n');
	}

	function itemText(item) {
		var lines = ['Witness: ' + item.witness, 'Section: ' + item.section, 'Target language for translation: ' + (item.target_language || 'English')];
		if (item.description) lines.push('What the editor wants from this edition: ' + item.description);
		if (item.notes) lines.push('Notes from the editor: ' + item.notes);
		return lines.join('\n');
	}

	function cleanBrief(b) {
		return b && Object.keys(b).length ? JSON.stringify(b, null, 2) : '(no brief)';
	}

	/*
		Orient from the setup form: what the editor (or the model, from their
		description) gave when creating the project is Orient's draft. It is
		approved at once when it passes the checks, so work begins at Plan;
		otherwise it waits in Orient for the editor to curate. Returns the
		phase work goes to next.
	*/
	function setupOrient(project, given) {
		given = given || {};
		var it = project.item, id = given.identification;
		if (!id) {
			id = {};
			if (it.witness) id.witness = { value: it.witness, confidence: 'medium', verify: true };
			if (it.section) id.section = { value: it.section, confidence: 'medium', verify: true };
			if (it.language) id.language = { value: it.language, confidence: 'medium', verify: true };
			id.unknowns = { value: [], confidence: '', verify: false };
		}
		var blocks = { STATUS: 'done',
			IDENTIFICATION: typeof id === 'string' ? id : JSON.stringify(id, null, 2),
			STANDARDS: (given.standards || '').trim() || 'Not set when the project was created; Plan sets them.' };
		if (given.requests && given.requests.length) blocks.REQUESTS = JSON.stringify(given.requests, null, 2);
		blocks.NOTES = 'From the project setup' + (given.model ? ', proposed by ' + given.model + ' from the editor’s description and checked by the editor in the form.' : ', entered by the editor.');
		var cyc = startCycle(project, 'orient', 'project setup');
		receiveDraft(project, 'orient', cyc, late('blocksToText')(blocks), { model: given.model || 'project setup' });
		try { return approve(project, 'orient'); } catch (e) { return 'orient'; }
	}

	E.approved = approved; E.approvedWork = approvedWork; E.nextMaterialId = nextMaterialId; E.addMaterial = addMaterial; E.googleBook = googleBook; E.pdfPlan = pdfPlan; E.repeatedImages = repeatedImages; E.inputsFor = inputsFor; E.materialParts = materialParts; E.itemText = itemText; E.cleanBrief = cleanBrief; E.setupOrient = setupOrient; E.wordIds = wordIds;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
