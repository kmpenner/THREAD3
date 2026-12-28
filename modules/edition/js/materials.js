/* Guided Edition: start screen and side panels. Plain global script; load order matters (see index.html). */
/* ===== start screen ===== */
var PRESETS = [
	{ label: 'Codex Marchalianus, Isaiah', title: 'Isaiah in Codex Marchalianus',
	  witness: 'Codex Marchalianus (Vatican City, Biblioteca Apostolica Vaticana, Vat. gr. 2125)', section: 'p. 175 (Isaiah 1:16b–24a)',
	  image: { url: 'https://digi.vatlib.it/iiifimage/MSS_Vat.gr.2125/Vat.gr.2125_0357_pa_0175.jp2/full/1500,/0/default.jpg', name: 'p175.jpg',
	           prov: 'BAV IIIF, canvas labelled “175” in https://digi.vatlib.it/iiif/MSS_Vat.gr.2125/manifest.json. Images © Biblioteca Apostolica Vaticana' } },
	{ label: 'Beowulf, Cotton Vitellius A XV', title: 'Beowulf, f. 132r',
	  witness: 'London, British Library, Cotton MS Vitellius A XV', section: 'f. 132r' }
];

function renderStart() {
	$('#main').html('<div class="start">'
		+ '<div class="t3-kicker">Guided edition</div><h1>Make an edition with a model at your side</h1>'
		+ '<p class="lede">THREAD3 takes one section of one witness from identification to a finished TEI edition in nineteen phases. '
		+ 'In every phase you steer, the language model drafts, and you curate — as many cycles as it takes. Nothing moves on until you approve it.</p>'
		+ '<div class="loop">'
		+ '<div class="s"><span class="who h">you</span><h3>1 · Guide</h3><p>Say what matters in this phase: conventions, traps, the sources to trust.</p></div>'
		+ '<div class="s"><span class="who m">LLM</span><h3>2 · Draft</h3><p>The model drafts the phase from the materials you supplied and the work you approved, and asks for what it lacks.</p></div>'
		+ '<div class="s"><span class="who h">you</span><h3>3 · Curate</h3><p>Correct the draft with automatic checks for invented text, unearned confidence and broken TEI. Send it back, or approve.</p></div>'
		+ '</div>'
		+ '<div class="flow">' + T3ED.STAGES.map(function(s, i) { return '<span>' + (i + 1) + ' ' + info(s).label + '</span>'; }).join('') + '</div>'
		+ '<p class="hint" id="noKeyNote">No model key? Every phase also works by copy and paste: THREAD3 gives you the prompt, you paste it into any chat model (free ones too) and paste the reply back. It costs nothing here; with a key, each draft costs a few cents or less, shown beside the button.</p>'
		+ '<div class="actions" style="margin-bottom:1.2rem"><button id="openSample">Open the sample edition</button> <span class="hint">Isaiah 1:16b–24a in Codex Marchalianus. No account or model key needed.</span></div>'
		+ '<div class="actions" style="margin-bottom:1.2rem"><button id="openCorpus">Open the corpus page</button> <span class="hint">Several works as one: the state of each edition, and one website that searches them all.</span></div>'
		+ '<div class="panel form" id="ghOpenPanel"><h2>Open a shared project</h2>'
		+ '<p class="hint">Work on an edition a colleague has published to GitHub. You get your own copy; what you publish back is offered to them for review.</p>'
		+ '<label for="ghOpenAddr">GitHub repository</label><input id="ghOpenAddr" class="gh-open" type="text" placeholder="owner/name or https://github.com/owner/name" autocomplete="off"/>'
		+ '<label for="ghOpenToken">Token (only for a private repository)</label><input id="ghOpenToken" class="gh-open" type="password" autocomplete="off"/>'
		+ '<div class="actions"><button id="ghOpen">Open from GitHub</button> <span class="hint" id="ghOpenMsg" role="status"></span></div></div>'
		+ '<div class="panel form" id="describe"><h2>Describe your project <span class="who h">you</span></h2>'
		+ '<p class="hint">Say in your own words what you want to make: the witness, the passage, what the edition is for. The model proposes the settings, the identification of the witness and the editorial standards; you check them before creating anything. Creating the project approves Orient, so the cycle begins at Plan.</p>'
		+ '<textarea id="descText" style="font-family:var(--t3-font);min-height:80px" placeholder="e.g. I want a translation of the first page of Beowulf from the manuscript, for students."></textarea>'
		+ '<div class="actions"><button class="primary" id="descSuggest">Suggest the settings <span class="who m">LLM</span></button></div>'
		+ '<div id="descManual" style="display:none"><p class="hint">No model is connected. Copy this prompt into any chatbot, then paste its reply.</p>'
		+ '<div class="pre" id="descPrompt"></div>'
		+ '<div class="actions"><button id="descCopy">Copy prompt</button><button class="pasteReply" data-target="#descReply">Paste reply</button></div>'
		+ '<textarea class="code" id="descReply" style="min-height:100px" placeholder="{ &quot;scope&quot;: … }"></textarea>'
		+ '<div class="actions"><button class="primary" id="descUse">Use this reply</button></div></div>'
		+ '<div id="descNote"></div></div>'
		+ '<div class="panel form" id="quick"><h2>Quick transcription <span class="who m">LLM</span></h2>'
		+ '<p class="hint">One page to text, no project needed: give the model a photograph or a link to one, edit what it reads beside the image, then download the text or TEI, or a Word document with the image and your transcription side by side. For a full edition, create a project instead — this is the short way to a first transcription.</p>'
		+ '<label for="qtUrls">Image link(s), one per line</label><textarea id="qtUrls" style="min-height:56px" placeholder="https://…/page1.jpg"></textarea>'
		+ '<label for="qtFiles">…or upload photo(s)</label><input type="file" id="qtFiles" accept="image/*" multiple/>'
		+ '<div class="actions"><button class="primary" id="qtRun">Transcribe page(s)</button><span class="hint" id="qtStatus" role="status"></span></div>'
		+ '<div id="qtResults"></div>'
		+ '<div class="actions" id="qtDownloads" hidden><button id="qtTxt">Download text (.txt)</button><button id="qtTei">Download TEI (.tei.xml)</button><button id="qtDocx">Download Word + image (.docx)</button><button id="qtHtml">Download page + text (HTML)</button></div></div>'
		+ '<details class="panel form" id="manualProject"><summary><h2 style="display:inline">Manual project settings</h2></summary>'
		+ '<label class="hint" style="display:block;margin:.4rem 0"><input type="checkbox" id="npNoAI"> Work without AI: no language model is offered in this project; you write every phase yourself (change it later under Project)</label>'
		+ '<label>What are you making? <span class="hint">(choose before creating; it sets which phases run)</span></label><div class="scopes">' + Object.keys(T3ED.SCOPES).map(function(k, i) {
			var sc = T3ED.SCOPES[k];
			return '<label><input type="radio" name="scope" value="' + k + '"' + (i === 0 ? ' checked' : '') + '> <b>' + esc(sc.label) + '</b><span>' + esc(sc.blurb) + '</span></label>';
		}).join('') + '</div>'
		+ '<details class="phasepick"><summary>Choose the phases yourself</summary><p class="hint">The choice above ticks these for you. Orient, Plan and Assemble always run; any phase left out can be reopened later.</p><div class="phaseboxes">'
		+ T3ED.OPTIONAL.map(function(s) { return '<label><input type="checkbox" name="phase" value="' + s + '" checked> ' + esc(info(s).label) + '</label>'; }).join('')
		+ '</div><p class="hint" id="skipHint"></p></details>'
		+ '<div class="newp">'
		+ '<div class="full"><label for="npWitness">Witness — the holding institution and its own identifier for the object</label><input type="text" id="npWitness" placeholder="e.g. London, British Library, Cotton MS Vitellius A XV"/></div>'
		+ '<div><label for="npSection">Section</label><input type="text" id="npSection" placeholder="e.g. f. 132r" aria-describedby="npSectionHint"/><p class="hint" id="npSectionHint" style="margin:.2rem 0 0">Count the leaves and faces in your images, not the file name: a letter on two leaves is ff. 1r–2r. You can correct it later with “change” beside the title.</p></div>'
		+ '<div><label for="npTitle">Project title (optional)</label><input type="text" id="npTitle"/></div>'
		+ '<div><label for="npSrc">Language of the text (optional)</label><input type="text" id="npSrc" placeholder="e.g. Greek"/></div>'
		+ '<div><label for="npLang">Translate into</label><input type="text" id="npLang" value="English"/></div>'
		+ '<div class="full"><label for="npStd">Editorial standards (optional; Plan sets them if left empty)</label><textarea id="npStd" style="font-family:var(--t3-font);min-height:60px" placeholder="e.g. Diplomatic transcription keeping the scribe’s spelling; abbreviations expanded in a normalised layer; a literal translation."></textarea></div>'
		+ '<div class="full"><label for="npNotes">Notes for the model (optional)</label><textarea id="npNotes" style="font-family:var(--t3-font);min-height:60px"></textarea></div>'
		+ '</div><div class="actions"><button class="primary" id="create">Create project and begin</button><button type="button" id="impProj" title="Import an exported THREAD3 project (.json)">Import project…</button><input type="file" id="impFile" accept="application/json" style="display:none"/><span class="hint" id="createScope"></span>'
		+ '<span class="hint">Projects are stored in this browser. Back them up from the Project tab, or to a folder.</span></div></details></div>');
}

/* ===== side panel ===== */
function renderSide() {
	if (!P) { $('#side').html(modelPanel()); setTimeout(function() { if (typeof fetchKeyLimit === 'function') fetchKeyLimit(); }, 0); return; }
	var open = P.requests.filter(function(r) { return r.status === 'open'; }).length;
	// a request left open when its phase was approved has been deferred, not forgotten
	var defList = P.requests.filter(function(r) { return r.status === 'open' && P.phases[r.stage] && /approved|skipped/.test(P.phases[r.stage].status); }), deferred = defList.length;
	var tips = { materials: 'Images and texts the model may use as evidence', requests: 'What the model has asked you to supply or decline', project: 'Identification, standards, backup, import and export', model: 'The language model, its endpoint and key' };
	var tabs = [['materials', 'Materials'], ['requests', 'Requests' + (open ? '<span class="badge' + (open - deferred ? '' : ' quiet') + '" title="' + (open - deferred) + ' open, ' + deferred + ' deferred past an approved phase' + (deferred ? ': ' + esc(defList.map(function(r) { return r.id + ' (' + info(r.stage).label + '): ' + r.need; }).join('; ')) : '') + '">' + (deferred ? (open - deferred ? (open - deferred) + ' open, ' : '') + deferred + ' for later' : open) + '</span>' : '')], ['project', 'Project']].concat(aiOff() ? [] : [['model', 'Model']]);
	if (aiOff() && sideTab === 'model') sideTab = 'project';
	if (aiOff()) { tips.materials = 'Images and texts you work from'; tips.requests = 'Requests a model made before AI was switched off'; }
	var html = '<div class="tabs">' + tabs.map(function(t) { return '<button data-side="' + t[0] + '" title="' + tips[t[0]] + '" class="' + (sideTab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>';
	if (sideTab === 'materials') html += materialsPanel();
	else if (sideTab === 'requests') html += P.requests.length ? P.requests.slice().reverse().map(reqHTML).join('') : '<p class="hint">The model has not asked for anything yet. Its requests appear here, for you to supply or decline.</p>';
	else if (sideTab === 'project') html += projectPanel();
	else {
		html += modelPanel();
		setTimeout(function() { if (typeof fetchModelList === 'function') fetchModelList(false); if (typeof fetchKeyLimit === 'function') fetchKeyLimit(); }, 0);
	}
	$('#side').html(html);
}

var matForm = null;   // {request} while the add form is open
// the holding institution's record from the IIIF manifest: the model sees it too (T3ED materialParts)
function manifestHTML(m) {
	var md = (m.manifest && m.manifest.metadata || []).filter(function(x) { return !/^https?:/.test(x.value); });
	return md.length ? '<div class="prov">' + md.map(function(x) { return esc(x.label) + ': <b>' + esc(x.value) + '</b>'; }).join(' · ') + '</div>' : '';
}
/*
	A small image for the card: IIIF serves one at any size; an uploaded or
	embedded image (a data: URL of 2 MB) is shrunk once and kept with it.
*/
function thumbSrc(i) {
	if (i.thumb) return i.thumb;
	var u = String(i.url || '');
	if (/\/full\/(full|max|\d*,\d*)\/0\/(default|native|color)\.(jpg|png)$/.test(u)) return u.replace(/\/full\/(full|max|\d*,\d*)\//, '/full/!200,200/');
	if (/^data:image\//.test(u) && u.length > 200000) makeThumb(i);
	return u;
}
// a data: image as a short blob: URL, so a link to it does not put megabytes of base64 into the page's HTML
var viewURLs = new Map();
function viewURL(u) {
	u = String(u || '');
	if (u.length < 4096 || !/^data:/.test(u)) return u;
	var v = viewURLs.get(u);
	if (v) return v;
	var m = /^data:([^;,]*)(;base64)?,/.exec(u);
	if (!m) return u;
	var body = u.slice(m[0].length), bytes;
	if (m[2]) { var t = atob(body); bytes = new Uint8Array(t.length); for (var k = 0; k < t.length; k++) bytes[k] = t.charCodeAt(k); }
	else bytes = decodeURIComponent(body);
	if (viewURLs.size > 200) { viewURLs.forEach(function(x) { URL.revokeObjectURL(x); }); viewURLs.clear(); }
	v = URL.createObjectURL(new Blob([bytes], { type: m[1] }));
	viewURLs.set(u, v);
	return v;
}
var thumbing = {};
function makeThumb(i) {
	if (thumbing[i.name]) return;
	thumbing[i.name] = 1;
	var img = new Image();
	img.onload = function() {
		var k = 200 / Math.max(img.width, img.height), cv = document.createElement('canvas');
		cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
		cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
		i.thumb = cv.toDataURL('image/jpeg', 0.8);
		save();
	};
	img.src = i.url;
}
// lines of ink by rule, one line per material rather than one per image
function inkSummary(m) {
	var es = m.images.map(function(i) { return [i, P.inkLines && P.inkLines[m.id + '/' + i.name]]; }).filter(function(x) { return x[1]; });
	if (!es.length) return '';
	return '<details class="hint"><summary title="Counted from the dark rows in each image by an automatic rule, not from the transcription; given to the model as a cross-check">Lines of ink by rule: '
		+ es.map(function(x) { var e = x[1]; return e.error ? '?' : e.rejected ? '<s>' + e.lines + '</s>' : e.lines; }).join(', ') + '</summary>'
		+ es.map(function(x) { return inkBadge(m, x[0]); }).join('') + '</details>';
}
function materialsPanel() {
	var html = '<p class="u-mt0 hint">What the model may use as evidence. It cites them by id (R1, R2 …) in its drafts; anything else it must mark “from memory”.</p>'
		+ (P.materials.length ? '' : '<p class="hint">Attach at least an image of each page of the section (a high-resolution scan is best). Useful too: an existing transcription or edition, the catalogue record, and your house conventions as text.</p>');
	html += P.materials.map(function(m) {
		return '<div class="mat"><div class="top"><b>' + esc(m.id) + '</b><span>' + esc(m.label || m.kind) + '</span>' + (m.foundBy ? '<span class="mach-flag" title="Added by Autopilot: check it">found by Autopilot</span>' : '') + '<button class="x" data-delmat="' + esc(m.id) + '" title="Remove">✕</button></div>'
			+ (m.provenance ? '<div class="prov">' + esc(m.provenance) + '</div>' : '')
			+ manifestHTML(m)
			+ (m.images.length ? '<div class="thumbs">' + m.images.slice(0, 8).map(function(i) { return '<a href="' + esc(viewURL(i.url)) + '" target="_blank" title="' + esc(i.name) + '"><img loading="lazy" src="' + esc(thumbSrc(i)) + '" alt="' + esc(i.name) + '" onerror="this.style.visibility=\'hidden\'"></a>'; }).join('') + (m.images.length > 8 ? '<span class="hint">+' + (m.images.length - 8) + '</span>' : '') + '</div>' : '')
			+ inkSummary(m)
			+ (m.text ? '<div class="snip">' + esc(m.text.slice(0, 220)) + '</div>' : '')
			+ '</div>';
	}).join('') || '<p class="hint">No materials yet.</p>';
	if (!matForm) return html + '<div class="actions"><button id="addMat">Add material…</button></div>';
	var req = matForm.request ? P.requests.filter(function(r) { return r.id === matForm.request; })[0] : null;
	return html + '<div class="panel form" style="padding:.8rem"><h2 class="u-fs1">Add material' + (req ? ' for ' + esc(req.id) : '') + '</h2>'
		+ (req ? '<p class="u-m0 hint">' + esc(req.need) + '</p>' : '')
		+ (!req && P.requests.some(function(r) { return r.status === 'open'; }) ? '<label for="mReq">Answers a request? (optional)</label><select id="mReq"><option value="">No</option>' + P.requests.filter(function(r) { return r.status === 'open'; }).map(function(r) { return '<option value="' + esc(r.id) + '">' + esc(r.id + ': ' + r.need.slice(0, 60)) + '</option>'; }).join('') + '</select>' : '')
		+ '<label for="mLabel">Label</label><input type="text" id="mLabel" value="' + esc(req ? req.need.slice(0, 80) : '') + '"/>'
		+ '<label for="mProv">Where it comes from (URL, edition, page). A link alone is enough to supply a request.</label><input type="text" id="mProv"/>'
		+ (P.materials.some(function(m) { return m.images && m.images.length; }) ? '<label for="mSame">Another image of a sheet already added? (it is then not drafted twice)</label><select id="mSame"><option value="">No, a different sheet</option>' + P.materials.filter(function(m) { return m.images && m.images.length; }).map(function(m) { return '<option value="' + esc(m.id) + '">Same sheet as ' + esc(m.id + ': ' + (m.label || '').slice(0, 50)) + '</option>'; }).join('') + '</select>' : '')
		+ '<label for="mText">Text (paste)</label><textarea id="mText"></textarea>'
		+ '<label for="mUrls">Image URLs, one per line</label><textarea id="mUrls" style="min-height:50px"></textarea>'
		+ '<details style="margin:.4rem 0"' + (req && /catalog|record|metadata|manifest|shelfmark|identifier/i.test(req.need) ? ' open' : '') + '><summary class="u-pointer hint">Or load canvases and metadata (title, date, identifiers) from a IIIF manifest…</summary>'
		+ '<div class="u-row"><input type="text" id="iiifInput" placeholder="https://…/manifest.json or paste manifest JSON"/><button type="button" id="iiifFetch">Load</button></div>'
		+ '<div id="iiifCanvases" class="hint" style="margin-top:.3rem;max-height:260px;overflow:auto"></div></details>'
		+ '<details style="margin:.4rem 0"><summary class="u-pointer hint">Or load a Dead Sea Scroll from Scripta Qumranica Electronica (SQE)…</summary>'
		+ '<div class="u-row"><input type="text" id="sqeName" placeholder="4Q175" aria-label="Scroll name in SQE" size="10"/><input type="text" id="sqeFrag" placeholder="fragment (optional), e.g. col. 1" aria-label="Fragment names, comma-separated" size="22"/><button type="button" id="sqeFetch">Load</button></div>'
		+ '<div id="sqeMsg" class="hint" role="status">The transcription comes in as TEI, line by line, with reconstructions, uncertain letters, erasures and interlinear additions marked; review it, then Add. SQE texts are CC BY-SA 4.0.</div></details>'
		+ '<label for="mFiles">Upload files (images, a PDF, or text such as .md, .txt, .xml, .json); choose several at once</label><input type="file" id="mFiles" title="Images up to any size (downscaled to 2400 px); text files as UTF-8; pages of one PDF" accept="image/*,.pdf,application/pdf,.md,.txt,.xml,.tei,.json,.csv,.tsv,.html,text/*" multiple/><div class="hint" id="mFileList"></div><div id="mPdf"></div>'
		+ '<div class="actions"><button class="primary" id="saveMat">Add</button><button id="cancelMat">Cancel</button><span class="hint" id="matMsg" role="status">Add takes a file, pasted text or an image URL.</span></div></div>';
}

function scopeHTML() {
	return '<details class="u-mt5" id="scopeBox"><summary><b>Scope — phases included</b></summary>'
		+ '<p class="hint">Orient, Plan and Assemble always run. Untick a phase to switch it off (the reason is recorded); tick a switched-off phase to bring it back. A phase already approved cannot be changed here — reopen it first. Switching a phase on or off changes what later phases rest on, so approved later phases may go out of date.</p>'
		+ T3ED.OPTIONAL.map(function(s) {
			var ph = P.phases[s];
			if (!ph) return '';
			var approved = ph.status === 'approved';
			return '<label style="display:block;margin:.15rem 0" title="' + esc(ph.skipReason || '') + '"><input type="checkbox" class="scopePhase" value="' + esc(s) + '"' + (ph.status !== 'skipped' ? ' checked' : '') + (approved ? ' disabled' : '') + '> ' + esc(info(s) ? info(s).label : s) + (approved ? ' <span class="hint">(approved — reopen to change)</span>' : '') + '</label>';
		}).join('')
		+ '</details>';
}

// the editors: who is responsible for the work as a whole, and who for which phase
var teamEdit = null; // id of the member in the form, or null
function teamPanel() {
	var t = P.team || [], m = t.filter(function(x) { return x.id === teamEdit; })[0] || { name: '', role: t.length ? 'phase' : 'corpus', phases: [], github: '', orcid: '' };
	var none = t.length ? T3ED.STAGES.filter(function(s) { return P.phases[s].status !== 'skipped' && !T3ED.assignedTo(P, s).length; }) : [];
	return '<details class="u-mt5" id="teamPanel"' + (teamEdit ? ' open' : '') + '><summary><b>Editors</b>' + (t.length ? ' (' + t.length + ')' : '') + '</summary>'
		+ '<p class="hint">Who is responsible for what. A corpus editor answers for the whole work, a phase editor for the phases ticked. Assignments are credited in the published edition; they do not lock anything.</p>'
		+ t.map(function(x) {
			return '<div class="team-m"><div><b>' + esc(x.name) + '</b><br><span class="hint">' + esc(T3ED.memberDuty(x)) + (x.github ? ' · @' + esc(x.github) : '') + (x.orcid ? ' · ORCID ' + esc(x.orcid) : '') + '</span></div>'
				+ '<div class="actions"><button data-team-edit="' + esc(x.id) + '" aria-label="' + esc('Edit ' + x.name) + '">Edit</button><button data-team-del="' + esc(x.id) + '" aria-label="' + esc('Remove ' + x.name) + '">Remove</button></div></div>';
		}).join('')
		+ (none.length ? '<p class="hint">Not assigned: ' + none.map(function(s) { return esc(info(s).label); }).join(', ') + '.</p>' : '')
		+ '<div class="form team-form"><b>' + (teamEdit ? 'Edit ' + esc(m.name) : 'Add an editor') + '</b>'
		+ '<label for="teamName">Name</label><input type="text" id="teamName" value="' + esc(m.name) + '"/>'
		+ '<label for="teamRole">Role</label><select id="teamRole">' + Object.keys(T3ED.TEAM_ROLES).map(function(r) { return '<option value="' + r + '"' + (r === m.role ? ' selected' : '') + '>' + esc(T3ED.TEAM_ROLES[r]) + '</option>'; }).join('') + '</select>'
		+ '<fieldset id="teamPhases"' + (m.role === 'corpus' ? ' hidden' : '') + '><legend>Phases</legend>' + T3ED.STAGES.map(function(s) { return '<label><input type="checkbox" value="' + s + '"' + (m.phases.indexOf(s) >= 0 ? ' checked' : '') + '/> ' + esc(info(s).label) + '</label>'; }).join('') + '</fieldset>'
		+ '<label for="teamGh">GitHub name (optional)</label><input type="text" id="teamGh" value="' + esc(m.github) + '" autocomplete="off"/>'
		+ '<label for="teamOrcid">ORCID (optional)</label><input type="text" id="teamOrcid" value="' + esc(m.orcid) + '" placeholder="0000-0000-0000-0000" autocomplete="off"/>'
		+ '<div class="actions"><button id="teamSave">' + (teamEdit ? 'Save' : 'Add') + '</button>' + (teamEdit ? '<button id="teamCancel">Cancel</button>' : '') + '</div><span class="hint" id="teamMsg" role="alert"></span></div></details>';
}
function teamDone() { teamEdit = null; save(); renderMain(); renderSide(); $('#teamPanel').prop('open', true); }
$(document).on('change', '#teamRole', function() { $('#teamPhases').prop('hidden', this.value === 'corpus'); });
$(document).on('click', '[data-team-edit]', function() { teamEdit = $(this).data('team-edit'); renderSide(); $('#teamName').trigger('focus'); });
$(document).on('click', '#teamCancel', function() { teamEdit = null; renderSide(); $('#teamPanel').prop('open', true); });
$(document).on('click', '[data-team-del]', function() {
	var id = $(this).data('team-del'), m = (P.team || []).filter(function(x) { return x.id === id; })[0];
	if (!m) return;
	T3.confirm('Remove ' + m.name + ' from the editors? Work already credited to them in the phases stays.', { title: 'Remove editor', okLabel: 'Remove' }).then(function(ok) {
		if (ok) { P.team = P.team.filter(function(x) { return x.id !== id; }); teamDone(); }
	});
});
$(document).on('click', '#teamSave', function() {
	var gh = $('#teamGh').val().trim(), orcid = $('#teamOrcid').val().trim(), name = $('#teamName').val().trim(), role = $('#teamRole').val();
	var phases = $('#teamPhases input:checked').map(function() { return this.value; }).get();
	var bad = !name ? 'Give a name.' : role === 'phase' && !phases.length ? 'Tick at least one phase.' : gh && !T3ED.githubName(gh) ? 'That is not a GitHub name.' : orcid && !T3ED.orcidOf(orcid) ? 'An ORCID has four groups of four, such as 0000-0002-1825-0097.' : '';
	if (bad) { $('#teamMsg').text(bad); return; }
	var m = { id: teamEdit || 'ed-' + Math.random().toString(36).slice(2, 10), name: name, role: role, phases: phases, github: gh, orcid: orcid };
	P.team = T3ED.cleanTeam(teamEdit ? (P.team || []).map(function(x) { return x.id === teamEdit ? m : x; }) : (P.team || []).concat([m]));
	teamDone();
});

function projectPanel() {
	var ident = P.identification ? renderIdentification(P.identification) : null;
	return '<dl class="kv"><dt>Witness</dt><dd>' + esc(P.item.witness) + '</dd><dt>Section</dt><dd>' + esc(P.item.section) + '</dd>'
		+ (P.item.notes ? '<dt>Notes</dt><dd>' + esc(P.item.notes) + '</dd>' : '') + '</dl>'
		+ '<label class="block" style="display:block;margin-top:.8rem" title="Hides every model panel and button in this project; Write it yourself becomes the way to draft. Turn it off again at any time."><input type="checkbox" id="noAI"' + (P.noAI ? ' checked' : '') + '> <b>Work without AI</b> <span class="hint">— no language model is offered in this project</span></label>'
		+ Autopilot.panel()
		+ scopeHTML()
		+ '<details style="margin-top:.8rem"' + (ident ? '' : '') + '><summary><b>Identification</b></summary>' + (ident || '<p class="hint">Set at Orient.</p>') + '</details>'
		+ '<details class="u-mt5"><summary><b>Editorial standards</b></summary>' + (P.standards ? md(P.standards) : '<p class="hint">Written at Orient.</p>') + '</details>'
		+ '<details class="u-mt5"><summary><b>Notes passed forward</b> (' + P.notes.length + ')</summary>' + P.notes.map(function(n) { return '<p><b>' + esc(n.stage) + ':</b></p>' + md(n.text); }).join('') + '</details>'
		+ teamPanel()
		+ backupPanel()
		+ Repo.panel()
		+ Suggest.panel()
		+ collabPanel()
		+ '<div class="u-mt10 actions"><button id="expProj">Export this project</button><button id="impProj">Import…</button>'
		+ (T3ED.edition(P) ? '<button class="primary" id="dlEdition">edition.xml</button>' : '') + '</div>'
		+ '<div class="actions"><button id="dlReport" title="Drafts, checks, changes, time and cost, phase by phase">Download report</button><button id="dlReportCSV">Report as CSV</button><button id="dlGoldJSONL" title="Export aligned units across layers as gold-standard JSONL for evaluation or ML">Gold JSONL</button><button id="dlIIIFAnno" title="Export W3C/IIIF Open Annotation List">IIIF annotations</button></div>'
		+ '<input type="file" id="impFile" accept="application/json" style="display:none"/><input type="file" id="impTEIFile" accept=".xml,.tei,.hocr,.json,.html,.htm,application/xml,text/xml,text/html" style="display:none"/>'
		+ '<details class="u-mt5" id="impOther"><summary class="u-pointer" title="A TEI file made elsewhere (Transkribus, FromThePage, eScriptorium, oXygen…), or an OCR/HTR layout file (PAGE XML, ALTO, hOCR — its paratext becomes fw/note/add, its word boxes and confidences become zones and cert=&quot;low&quot;), or an Alpheios (JSON), Ugarit (XML), Web Annotation JSON-LD (Recogito, CATMA) or Hypothes.is (API JSON) file: its parts become approved phases, checked like drafts"><b>Import other formats…</b> <span class="hint">TEI, PAGE/ALTO/hOCR, annotations, CSL-JSON</span></summary>'
		+ '<p class="hint u-m0">One file at a time; THREAD3 recognises the format. A TEI file made elsewhere (Transkribus, FromThePage, eScriptorium, oXygen…); OCR/HTR layout (PAGE XML, ALTO, hOCR: paratext becomes fw/note/add, word boxes and confidences become zones and cert=&quot;low&quot;); Alpheios (JSON), Ugarit (XML), Web Annotation JSON-LD (Recogito, CATMA), Hypothes.is (API JSON) or CSL-JSON (Zotero). Its parts become approved phases, checked like drafts. A collation from the ITSEE editor or Apatosaurus is imported at Collate.</p>'
		+ '<div id="teiDropZone" class="dropzone" tabindex="0" role="button">Drop a file here, or click to browse</div></details>'
		+ '<div id="teiImport"></div>'
		+ '<div class="actions"><button id="delProj" style="color:var(--t3-accent)">Delete project</button></div>';
}

// what to do on the provider's key page, in one line
function keySteps(p) {
	if (!p) return '';
	if (!p.keyUrl) return p.keyNote || 'No key needed.';
	return 'Opens ' + p.keyUrl.replace(/^https:\/\//, '').replace(/\/.*/, '') + ' in a new tab. Sign in, create a key, copy it, and paste it here.'
		+ (p.id === 'openrouter' ? ' Or use Sign in with OpenRouter above, which needs no copying.' : '');
}

function scriptProbeBadge(model) {
	try {
		var m = JSON.parse(localStorage.getItem('t3-script-probes') || '{}');
		var k = (P && P.id ? P.id + '|' : '') + String(model || '').trim();
		var v = m[k] || m[String(model || '').trim()];
		if (v === 'ok') return ' <span class="hint" style="color:var(--t3-ok,#1b7f4b)">✓ reads script</span>';
		if (v === 'fail') return ' <span class="hint" style="color:var(--t3-err,#b42318)">✗ cannot read script</span>';
	} catch (e) {}
	return '';
}
// the last tiny-completion check of this endpoint+model (events-side.js runModelCheck)
function modelCheckBadge(endpoint, model) {
	try {
		var m = JSON.parse(localStorage.getItem('t3-model-checks') || '{}');
		var v = m[String(endpoint || '') + '|' + String(model || '').trim()];
		if (!v) return '';
		var when = v.at ? ' ' + new Date(v.at).toLocaleDateString() : '';
		if (v.ok) return ' <span class="hint" style="color:var(--t3-ok,#1b7f4b)" title="A tiny test completion answered on this endpoint">✓ model answers' + when + '</span>';
		return ' <span class="hint" style="color:var(--t3-err,#b42318)" title="' + esc(v.msg || '') + '">✗ model check failed' + when + '</span>';
	} catch (e) {}
	return '';
}
// the benchmarked models no cheaper one matches, for this provider; nothing for a provider never benchmarked
function frontierLine(model, prov) {
	var f = prov && T3LLM.frontierFor ? T3LLM.frontierFor(prov.id) : [];
	if (!f.length) return '';
	var next = T3LLM.nextFrontier(model, prov.id), B = T3LLM.BENCH;
	return '<div class="u-mt15 hint" style="font-size:.76rem">Benchmark frontier on ' + esc(prov.name.replace(/ \(.*/, '')) + ': '
		+ f.map(function(m) {
			return '<a href="#" class="frontierPick" data-model="' + esc(m.id) + '" title="' + esc('score ' + m.score + ', $' + m.cost + ' for the suite' + (m.effort ? ', ' + m.effort + ' effort' : '')) + '"'
				+ (m.id === model ? ' style="font-weight:700"' : '') + '>' + esc(m.id.split('/').pop()) + '</a>';
		}).join(' → ')
		+ (next ? ' <button type="button" id="modelStepUp" data-model="' + esc(next) + '" class="link" style="margin-left:.3rem" title="Switch to the next model up in the benchmark frontier">Next step up →</button>' : '')
		+ ' <span title="Each model shown scores higher than every cheaper model benchmarked">(' + esc(B.suite) + ', ' + esc(B.date) + ')</span></div>';
}
function modelStatusText() {
	var s = T3LLM.settings(), prov = T3LLM.providerFor(s.endpoint), name = prov ? prov.name.replace(/ \(.*/, '') : (s.endpoint || 'no endpoint');
	if (T3LLM.ready()) return 'Connected: ' + name + ' · ' + s.model + ' — drafts go straight to the model; each draft shows its cost and tokens.';
	return (T3LLM.keyFor && T3LLM.keyFor(s.endpoint)) ? 'A key is saved for ' + name + ', but no model is chosen yet.' : 'No key for ' + name + ' in this browser yet — drafts will use copy-and-paste prompts until you sign in or paste one below.';
}
function modelPanel() {
	var s = T3LLM.settings(), or = /openrouter\.ai/.test(s.endpoint), prov = T3LLM.providerFor(s.endpoint);
	return '<form class="form" id="modelForm" autocomplete="on"><h2 style="font-size:1rem;margin:0 0 .3rem">Language model</h2>'
		+ '<p class="u-m0 hint">Any OpenAI-compatible endpoint. The key is sent only to the endpoint below and, unless you tick “Remember”, is forgotten when this tab closes. '
		+ 'Without one, THREAD3 gives you each prompt to paste into a chat model yourself.</p>'
		+ '<p class="hint" id="modelStatus" role="status"><b>' + esc(modelStatusText()) + '</b></p>'
		+ '<div class="u-mt15 hint"><b>1. Choose a provider</b></div>'
		+ '<div class="provCards" id="provCards" role="group" aria-label="Provider">' + T3LLM.PROVIDERS.map(function(p) { return '<button type="button" class="provCard' + (prov && prov.id === p.id ? ' on' : '') + '" data-prov="' + p.id + '">' + esc(p.name.replace(/ \(.*/, '')) + '</button>'; }).join('')
			+ '<button type="button" class="provCard' + (prov ? '' : ' on') + '" data-prov="">Other</button></div>'
		+ '<label for="sProvider" hidden>Provider</label><select id="sProvider" hidden>' + T3LLM.PROVIDERS.map(function(p) { return '<option value="' + p.id + '"' + (prov && prov.id === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('')
			+ '<option value=""' + (prov ? '' : ' selected') + '>Other (type an endpoint)</option></select>'
		+ '<p class="u-m0 hint">Each provider keeps its own key here: switching provider fills in the key saved for it, and a key is never sent to another provider.</p>'
		+ ((or || T3LLM.canVault()) ? '<div class="actions">' + (or ? '<button type="button" id="orSignIn" title="Approve THREAD3 on openrouter.ai; it returns a key made for this app, which you can revoke there">Sign in with OpenRouter</button> <span class="hint">Sign-in creates a key for this app and fills it in below — or paste a key of your own instead.</span>' : '')
			+ (T3LLM.canVault() ? '<button type="button" id="vaultLoad" title="Fill this provider’s key from the browser’s password manager">Use saved key</button>' : '') + '</div>' : '')
		+ '<div class="u-mt15 hint" id="providerNote">' + esc(prov ? prov.note : 'Any OpenAI-compatible endpoint that allows calls from a web page.') + '</div>'
		+ '<div id="endpointBox"><label for="sEndpoint">Endpoint (only for Other, or to override)</label><input type="url" id="sEndpoint" value="' + esc(s.endpoint) + '" placeholder="https://api.example.com/v1"/>'
		+ '<div class="hint" style="font-size:.76rem">The base address usually ends in <code>v1</code>, for example <code>https://api.example.com/v1</code>. Do not add <code>/chat/completions</code>; THREAD3 adds the path itself.</div></div>'
		+ '<input type="text" name="username" autocomplete="username" id="sKeyUser" value="' + esc('THREAD3 key: ' + (String(s.endpoint).replace(/^https?:\/\//, '').split('/')[0])) + '" readonly hidden/>'
		+ '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:.5rem"><label for="sKey"><b>2. Paste your API key</b></label>'
			+ '<a id="getKey" class="hint" target="_blank" rel="noopener" href="' + esc(prov && prov.keyUrl || '') + '"' + (prov && prov.keyUrl ? '' : ' hidden') + '>Get a free key from ' + esc(prov ? prov.name.replace(/ \(.*/, '') : '') + '</a></div>'
			+ '<div class="u-fs76 hint" id="keySteps">' + esc(keySteps(prov)) + '</div>'
			+ '<input type="password" id="sKey" name="password" value="' + esc(s.key) + '" placeholder="' + esc(prov ? prov.keyHint : '') + '" autocomplete="current-password"/>'
			+ '<div class="hint" id="keyLimitStatus" style="margin-top:.15rem;font-size:.76rem"></div>'
		+ '<div class="actions"><button type="button" id="testModel" title="Send a one-line test message to the model above and report whether it answers (a reasoning model needs a generous output limit for even this)">Test connection</button><span class="hint" id="modelTest" role="status"></span></div>'
		+ '<label class="hint"><input type="checkbox" id="sRemember"' + (s.remember ? ' checked' : '') + '/> Remember on this device (stored unencrypted in this browser; prefer the password manager)</label>'
		+ '<div class="u-spread">'
		+ '<label class="u-m0" for="sModel"><b>3. Choose a model</b> (must read images for transcription)<span id="modelProbeBadge">' + scriptProbeBadge(s.model) + '</span><span id="modelCheckBadge">' + modelCheckBadge(s.endpoint, s.model) + '</span></label>'
		+ '<button type="button" id="refreshModels" class="hint" style="background:none;border:none;cursor:pointer;padding:0;text-decoration:underline" title="Fetch available models from endpoint">Refresh models</button>'
		+ '</div>'
		+ '<input type="text" id="sModel" list="modelList" value="' + esc(s.model) + '"/>'
		+ '<datalist id="modelList">' + T3LLM.SUGGESTED.map(function(m) { return '<option value="' + m + '">'; }).join('') + '</datalist>'
		+ '<div class="hint" id="modelListStatus" style="margin-top:.15rem;font-size:.76rem"></div>'
		+ '<div id="frontierLine">' + frontierLine(s.model, prov) + '</div>'
		+ '<div class="u-mt15"><button type="button" id="probeScript" title="Transcribe 5 lines from one manuscript image to check whether this model can read the script">Test script reading…</button><input type="file" id="probeFile" accept="image/*" hidden/><div id="probeResult" class="hint" style="margin-top:.3rem"></div></div>'
		+ '<label for="sEffort">Reasoning effort</label><select id="sEffort">' + ['', 'low', 'medium', 'high'].map(function(e) { return '<option value="' + e + '"' + (s.effort === e ? ' selected' : '') + '>' + (e || 'model default') + '</option>'; }).join('') + '</select>'
		+ '<label for="sMaxTokens">Max output tokens</label><select id="sMaxTokens">' + [16000, 32000, 64000, 128000].map(function(n) { return '<option value="' + n + '"' + (+s.maxTokens === n ? ' selected' : '') + '>' + (n / 1000) + 'k</option>'; }).join('') + '</select>'
		+ '<label for="sDecisionModel">Decision model (OpenRouter only; used by Check links)</label><input type="text" id="sDecisionModel" value="' + esc(s.decisionModel || '') + '" placeholder="google/gemini-decision-2"/>'
		+ '<div class="actions"><button type="submit" class="primary" id="saveModel">Save</button>'
		+ (T3LLM.canVault() ? '<button type="button" id="vaultStore" title="Save the key in the browser’s password manager, which encrypts it with your system keyring">Save key to password manager</button>' : '')
		+ (s.key ? '<button type="button" id="forgetKey" title="Forget this provider’s key; other providers’ keys stay">Forget key</button>' : '')
		+ '<span class="hint" id="modelSaved"></span></div></form>';
}
