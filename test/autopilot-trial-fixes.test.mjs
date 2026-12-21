/*
	Fixes from an agent Autopilot trial on a French printed text.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { DOMParser as XDOMParser } from '@xmldom/xmldom';
import { scripts, ROOT } from './scripts.mjs';
globalThis.DOMParser = class { parseFromString(s, t) { return new XDOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
for (const f of scripts(['thread3-edition', 'thread3-tools'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const E = T3ED, T = T3TOOLS;
const sample = () => { const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/marchalianus-p175-v1.json'), 'utf8')); return E.upgrade(P) || P; };

test('a stage’s prompt carries notes only from the stages before it', () => {
	const P = sample();
	P.notes = [{ stage: 'orient', text: 'ORIENT-NOTE' }, { stage: 'commentary', text: 'COMMENTARY-NOTE' }];
	const p = E.promptToText(E.buildPrompt(P, 'transcribe', { common: '', stages: { transcribe: 'go' } }));
	assert.match(p, /ORIENT-NOTE/);
	assert.doesNotMatch(p, /COMMENTARY-NOTE/);
});

test('annotation in msd, as the prompt asks, counts as annotated', () => {
	const an = T.checkAnnotation('<ab n="1"><w lemma="le" msd="DET">le</w></ab>', {});
	assert.equal(an.missing.length, 0);
});

test('the names in entity lists are not taken for words missing from the witness', () => {
	const P = sample();
	const work = E.approvedWork(P, 'entities').replace(/<\/listPerson>/, '<person xml:id="zz"><persName>Wholly Invented Name</persName></person></listPerson>');
	const cs = E.check(P, 'entities', { STATUS: 'done', WORK: work });
	assert.ok(!(cs.find(c => c.code === 'words_not_in_witness' && c.level === 'warn') || { msg: '' }).msg.includes('invented'));
});

test('a part written out in full in Assemble gets the word ids its include would have', () => {
	const P = sample();
	const ann = E.approvedWork(P, 'annotate');
	const bare = ann.replace(/\sxml:id="w-[^"]*"/g, '');
	assert.equal(E.splice('<TEI>' + bare + '</TEI>', P), E.splice('<TEI><include stage="annotate"/></TEI>', P));
});

test('the schema check asks for quote when Commentary is in scope', () => {
	assert.ok(/quote/.test(fs.readFileSync(path.join(ROOT, 'js/edition/tei-odd.js'), 'utf8').match(/commentary: '([^']*)'/)[1]));
});

test('Autopilot redrafts over a dangling pointer or an element the schema forbids, as over an error', () => {
	const R = E.autopilotRules;
	assert.equal(R.errorsOf([{ level: 'warn', code: 'dangling', msg: '#x' }]).length, 1);
	assert.equal(R.errorsOf([{ level: 'warn', code: 'odd_elements', msg: '<quote>' }]).length, 1);
	assert.equal(R.errorsOf([{ level: 'warn', code: 'odd_missing', msg: 'quote' }]).length, 1);
	assert.equal(R.errorsOf([{ level: 'warn', code: 'odd_required', msg: 'div@type' }]).length, 1);
	assert.equal(R.errorsOf([{ level: 'warn', code: 'unverified', msg: '' }]).length, 0);
});

test('the bundled sample has no pointer that goes nowhere', () => {
	const P = sample();
	for (const s of E.STAGES) {
		const c = P.phases[s] && P.phases[s].cycles && P.phases[s].cycles.at(-1);
		if (!c) continue;
		const d = E.check(P, s, c.curated).find(x => x.code === 'dangling' && x.level !== 'ok');
		assert.ok(!d, s + ': ' + (d && d.msg));
	}
});

test('the editor’s reason for reopening a stage goes to its first draft', () => {
	const P = sample();
	E.reopen(P, 'translate', 'Render “Nation” as “Nation”, not “people”.');
	assert.match(E.autopilotRules.reopenGuidance(P, 'translate'), /^The editor reopened this stage: Render/);
	E.reopen(P, 'translate');
	const g = E.autopilotRules.reopenGuidance(P, 'translate');
	assert.doesNotMatch(g, /The editor reopened/);
	assert.match(g, /# The approved version/);
});

test('a stage left stale whose approved text still passes is kept, not redrafted', () => {
	const P = sample();
	const R = E.autopilotRules, s = E.STAGES.find(x => P.phases[x].status === 'approved' && P.phases[x].approved && x !== 'orient' && R.errorsOf(E.check(P, x, P.phases[x].approved)).length === 0 && E.STAGES.indexOf(x) > E.STAGES.indexOf('odd'));
	assert.ok(s, 'the sample has a clean approved stage after odd');
	const before = P.phases[s].approvedAt;
	P.phases.odd.approvedAt = 'redrafted'; // as if the schema were redrafted and approved again
	if (!P.phases[s].basis || !('odd' in P.phases[s].basis)) { delete P.phases[s].basis; P.phases[s].stale = true; }
	assert.ok(E.isStale(P, s));
	assert.equal(R.keepStale(P, s), true);
	assert.equal(E.isStale(P, s), false);
	assert.equal(P.phases[s].approvedAt, before, 'the approval stamp is unchanged, so nothing after it goes stale');
	assert.equal(P.phases[s].rechecked.by, 'autopilot');
});

test('a stale stage that fails its re-check is redrafted from its approved text', () => {
	const P = sample(), s = 'transcribe';
	P.phases[s].approved = Object.assign({}, P.phases[s].approved, { WORK: P.phases[s].approved.WORK.replace('</note>', '') });
	delete P.phases[s].basis; P.phases[s].stale = true;
	assert.equal(E.autopilotRules.keepStale(P, s), false);
	const g = E.autopilotRules.reopenGuidance(P, s);
	assert.match(g, /Start from that approved version/);
	assert.match(g, /in the approved version/);
	assert.match(g, /# The approved version[\s\S]*<lb\b/);
});

test('an editor-approved stage that now fails a check is kept but named', () => {
	const P = sample(), R = E.autopilotRules, ph = P.phases.normalize;
	assert.deepEqual(R.editorFaults(P, 'normalize'), []);
	ph.approved = Object.assign({}, ph.approved, { WORK: ph.approved.WORK.replace('</note>', '') });
	const f = R.editorFaults(P, 'normalize');
	assert.ok(f.length);
	assert.match(R.faultsWhy({ phases: [{ stage: 'transcribe', kept: true, faults: f }] }), /transcribe \(.+\)\. Reopen them/);
	assert.equal(R.faultsWhy({ phases: [{ stage: 'transcribe', kept: true }] }), '');
});

test('a stage Autopilot approved that is current and passes is kept, not drafted afresh', () => {
	const P = sample(), ph = P.phases.normalize;
	ph.approvedBy = 'autopilot';
	assert.equal(E.isStale(P, 'normalize'), false);
	assert.equal(E.autopilotRules.keepStale(P, 'normalize'), true);
	delete ph.approvedBy;
	assert.equal(E.autopilotRules.keepStale(P, 'normalize'), false);
});

test('a stage reopened after its approved cycle still starts from its approved text', () => {
	const P = sample();
	assert.ok(P.phases.commentary.cycles.some(c => c.drafted || c.draft || c.response));
	E.reopen(P, 'commentary', 'split into lemma notes');
	assert.match(E.autopilotRules.reopenGuidance(P, 'commentary'), /# The approved version/);
});

test('a reopened stage with no draft yet starts from its approved text', () => {
	const P = sample();
	P.phases.normalize.cycles = [];
	E.reopen(P, 'normalize', 'remove the wrapper');
	const g = E.autopilotRules.reopenGuidance(P, 'normalize');
	assert.match(g, /remove the wrapper/);
	assert.match(g, /# The approved version/);
});

test('the sample edition has no editor-approved stage that fails a check', () => {
	const P = sample();
	for (const s of Object.keys(P.phases)) assert.deepEqual(E.autopilotRules.editorFaults(P, s), [], s);
});

test('an external apparatus is not held to the whole Normalize layer', () => {
	const P = sample(), cs = E.check(P, 'collate', P.phases.collate.approved);
	assert.ok(!cs.some(c => c.code === 'layer_drift'));
	// a collation that carries the base text still is
	const inline = '<div type="collation">' + E.approvedWork(P, 'normalize').replace(/<choice>[\s\S]*?<\/choice>/, '') + '<app><lem>x</lem></app></div>';
	assert.ok(E.check(P, 'collate', { STATUS: 'done', WORK: inline }).some(c => c.code === 'layer_drift'));
});

test('a tei_all run still to come is not reported as a fault', () => {
	const P = sample();
	delete P.validation;
	assert.ok(E.check(P, 'assemble', P.phases.assemble.approved).some(c => c.code === 'tei_pending'));
	assert.deepEqual(E.autopilotRules.editorFaults(P, 'assemble'), []);
});

test('a Normalize layer mostly absent from the transcription is an error, not the witness’s text', () => {
	const P = sample();
	const english = '<div type="edition" subtype="normalized"><ab>' + 'In the beginning was the word and the word was with God and the word was God and this is plainly a translation into English'.split(' ').map(w => '<w>' + w + '</w>').join(' ') + '</ab></div>';
	const cs = E.check(P, 'normalize', { STATUS: 'done', WORK: english });
	assert.ok(cs.some(c => c.code === 'not_witness_text' && c.level === 'error'));
	assert.ok(!E.check(P, 'normalize', P.phases.normalize.approved).some(c => c.code === 'not_witness_text'));
});

test('an Assemble that writes a redrafted layer out in full is stale, and its guidance starts from the approved text', () => {
	const P = sample();
	P.phases.normalize.approved.WORK = '<div type="edition" subtype="normalized"><p><s xml:id="t1">à l’Assemblée Nationale</s></p></div>';
	const written = '<div type="edition" subtype="normalized"><p><s xml:id="t1">To the National Assembly</s></p></div>';
	const cs = E.check(P, 'assemble', { STATUS: 'done', WORK: P.phases.assemble.approved.WORK + written });
	assert.ok(cs.some(c => c.code === 'stale_part' && /Normalize \(t1\)/.test(c.msg)));
	// the same part written out unchanged, or included, passes
	assert.ok(!E.check(P, 'assemble', { STATUS: 'done', WORK: P.phases.assemble.approved.WORK + P.phases.normalize.approved.WORK }).some(c => c.code === 'stale_part'));
	P.phases.assemble.approved.WORK += written;
	const g = E.autopilotRules.reopenGuidance(P, 'assemble');
	assert.match(g, /no longer passes/);
	assert.match(g, /stale_part/);
	assert.match(g, /# The approved version/);
});

test('cli pdf writes the reading edition, and a skipped stage is not reported as unapproved', async () => {
	const { execFileSync } = await import('node:child_process');
	const os = await import('node:os');
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 't3pdf-'));
	try {
		const P = sample();
		P.phases.reread.status = 'skipped';
		fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(P));
		const out = execFileSync('node', [path.join(ROOT, 'cli/thread3.mjs'), 'pdf', dir, '--out', path.join(dir, 'ed.html')], { encoding: 'utf8' });
		assert.match(out, /HTML: .*ed\.html/);
		assert.doesNotMatch(out, /reread/);
		assert.match(fs.readFileSync(path.join(dir, 'ed.html'), 'utf8'), /<html/i);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Autopilot keeps a skipped stage as skipped, not as approved', () => {
	const P = sample();
	P.phases.reread.status = 'skipped';
	assert.ok(E.autopilotRules.humanApproved(P, 'reread'));
});

test('Assemble without a bibliography fails no_bibliography; the sample passes', () => {
	const P = sample();
	const a = Object.assign({}, P.phases.assemble.approved);
	assert.ok(!E.check(P, 'assemble', a).some(k => k.code === 'no_bibliography'));
	a.WORK = a.WORK.replace(/<listBibl\b[\s\S]*?<\/listBibl>/g, '').replace(/<div\b[^>]*type="bibliography"[\s\S]*?<\/div>/g, '');
	assert.ok(E.check(P, 'assemble', a).some(k => k.code === 'no_bibliography' && k.level === 'error'));
});

test('Publish front matter needs an introduction that states the method and the model disclosure', () => {
	const P = sample();
	const bare = E.check(P, 'publish', { WORK: '<front><div type="preface"><p>Hello.</p></div></front>', SETTINGS: '{"formats":["html"]}' });
	assert.ok(bare.some(k => k.code === 'no_introduction'));
	const thin = E.check(P, 'publish', { WORK: '<front><div type="introduction"><p>A letter.</p></div></front>', SETTINGS: '{"formats":["html"]}' });
	assert.ok(thin.some(k => k.code === 'introduction_thin'));
	const full = E.check(P, 'publish', { WORK: '<front><div type="introduction"><p>The transcription method: a language model drafted each stage and the editor checked it.</p></div></front>', SETTINGS: '{"formats":["html"]}' });
	assert.ok(!full.some(k => /introduction/.test(k.code)));
});

test('print layout: front matter, an image-and-diplomatic plate per page, footnotes under the unit, then back matter', () => {
	for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader>'
		+ '<facsimile><surface xml:id="f1"/></facsimile><text><front><div type="introduction"><head>Introduction</head><p>Intro.</p></div></front><body>'
		+ '<div type="edition" subtype="diplomatic"><pb facs="#f1"/><p><s xml:id="d1">Le roy dit</s></p></div>'
		+ '<div type="edition" subtype="normalized"><p><s xml:id="s1"><w xml:id="s1w1">Le</w> <w xml:id="s1w2">roi</w> dit</s></p></div>'
		+ '<div type="translation" xml:lang="en"><p><s corresp="#s1">The king says</s></p></div>'
		+ '<div type="commentary"><note target="#s1w2">Modern spelling of roy.</note><p>General remarks.</p></div></body>'
		+ '<back><listBibl><bibl>Catalogue record.</bibl></listBibl></back></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser: globalThis.DOMParser, medium: 'print', pageImages: [{ url: 'data:image/png;base64,AAAA' }] });
	const at = s => h.indexOf(s);
	assert.ok(at('Intro.') > 0 && at('Intro.') < at('class="plate'));
	assert.match(h, /class="plate[ "][\s\S]*<img src="data:image\/png;base64,AAAA"[\s\S]*Le roy dit/);
	assert.match(h, /<p class="fn"><sup>1<\/sup> <b>roi<\/b>\] Modern spelling of roy\.<\/p>/);
	assert.ok(at('class="fn"') < at('<h2>Commentary'));
	assert.ok(at('<h2>Commentary') < at('<h2>Bibliography'));
	const web = T3PUB.html(xml, { DOMParser: globalThis.DOMParser, medium: 'web' });
	assert.doesNotMatch(web, /class="plate|class="fn"/);
});

test('a quote of a tokenized elision is traced to the transcription', () => {
	const P = sample();
	const dipl = '<p><w>rien</w> <w>ne</w> <w>m\'</w><w>empechera</w></p>';
	P.phases.transcribe.approved = { WORK: dipl }; P.phases.transcribe.status = 'approved';
	delete P.phases.reread.approved; P.phases.reread.status = 'skipped';
	const r = E.check(P, 'commentary', { WORK: '<div type="commentary"><note target="#x"><quote>rien ne m\'empechera</quote> n.</note></div>' });
	assert.ok(!r.some(k => k.code === 'quote_untraced' && k.level === 'warn'));
});

test('print layout: each page\'s plate comes just before that page\'s text and translation', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="diplomatic"><pb n="1"/><p><s>Dipl un</s></p><pb n="2"/><p><s>Dipl deux</s></p></div>'
		+ '<div type="edition" subtype="normalized"><pb n="1"/><p><s xml:id="s1">Norm un</s></p><pb n="2"/><p><s xml:id="s2">Norm deux</s></p></div>'
		+ '<div type="translation" xml:lang="en"><p><s corresp="#s1">Trans one</s></p><p><s corresp="#s2">Trans two</s></p></div>'
		+ '</body></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser: globalThis.DOMParser, medium: 'print', pageImages: [{ url: 'data:image/png;base64,AAAA' }, { url: 'data:image/png;base64,BBBB' }] });
	const at = s => h.indexOf(s);
	assert.ok(at('Dipl un') < at('Norm un') && at('Norm un') < at('Trans one'));
	assert.ok(at('Trans one') < at('Dipl deux') && at('Dipl deux') < at('Norm deux') && at('Norm deux') < at('Trans two'));
});

test('print layout: the plate shows the diplomatic text plain, without entity underlines', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="diplomatic"><pb n="1"/><p><s><persName ref="#p1">Roy</persName> dit</s></p></div>'
		+ '<div type="edition" subtype="normalized"><pb n="1"/><p><s xml:id="s1">Roi dit</s></p></div></body></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser: globalThis.DOMParser, medium: 'print', pageImages: [{ url: 'data:image/png;base64,AAAA' }] });
	assert.match(h, /\.plate-dipl \*\{border:0!important/);
});

test('print layout: the plate breaks the diplomatic text at each <lb> and numbers the line in the margin', () => {
	const xml = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt></fileDesc></teiHeader><text><body>'
		+ '<div type="edition" subtype="diplomatic"><pb n="1"/><p><s><lb n="1"/>Roy dit <lb n="2"/>et fait</s></p></div>'
		+ '<div type="edition" subtype="normalized"><pb n="1"/><p><s xml:id="s1">Roi dit et fait</s></p></div></body></text></TEI>';
	const h = T3PUB.html(xml, { DOMParser: globalThis.DOMParser, medium: 'print', pageImages: [{ url: 'data:image/png;base64,AAAA' }] });
	const plate = h.slice(h.indexOf('class="plate-dipl"'), h.indexOf('</section>', h.indexOf('class="plate-dipl"')));
	assert.match(plate, /<span class="ln">1<\/span>[\s\S]*<br><span class="ln">2<\/span>/);
	assert.doesNotMatch(plate, /\[2\]/);
});

test('a copied layer whose words or line breaks drift from the transcription fails with word_drift', () => {
	const P = sample();
	const ann = E.approvedWork(P, 'annotate');
	// the transcription with ids on its words, as a real one had
	for (const st of ['reread', 'transcribe']) if (E.approvedWork(P, st)) { P.phases[st].approved = Object.assign({}, P.phases[st].approved, { WORK: ann }); break; }
	const m = /<w\b[^>]*xml:id="([^"]+)"[^>]*>([^<]+)<\/w>/.exec(ann);
	const okCodes = E.check(P, 'annotate', { STATUS: 'done', WORK: ann }).filter(c => c.code === 'word_drift');
	assert.equal(okCodes.length, 0);
	const bad = ann.replace(m[0], m[0].replace('>' + m[2] + '<', '>' + m[2] + 'x<'));
	assert.ok(E.check(P, 'annotate', { STATUS: 'done', WORK: bad }).some(c => c.code === 'word_drift' && c.level === 'error'));
	// a layer that carries line breaks must carry the transcription's; one with none is not held to them
	const somelb = ann.replace(m[0], '<lb n="zz"/>' + m[0]);
	assert.ok(E.check(P, 'annotate', { STATUS: 'done', WORK: somelb }).some(c => c.code === 'word_drift' && /line breaks/.test(c.msg)));
});

test('a reopen reason is given to the reopened draft only, not once the stage is approved again', () => {
	const P = sample();
	const ph = P.phases.commentary;
	ph.reopenWhy = 'SPENT-REASON';
	assert.doesNotMatch(E.autopilotRules.reopenGuidance(P, 'commentary'), /SPENT-REASON/);
	ph.status = 'active';
	assert.match(E.autopilotRules.reopenGuidance(P, 'commentary'), /SPENT-REASON/);
});

test('a reopened stage gets its approved text even when a draft was returned before that approval', () => {
	const P = sample();
	const ph = P.phases.commentary;
	ph.status = 'active'; ph.reopenWhy = 'R';
	ph.cycles = [{ n: 1, drafted: '2026-01-01', draft: { STATUS: 'done' } }, { n: 2, drafted: '2026-01-02', draft: ph.approved, approved: '2026-01-03' }];
	assert.match(E.autopilotRules.reopenGuidance(P, 'commentary'), /# The approved version/);
	ph.cycles.push({ n: 3, drafted: '2026-01-04', draft: ph.approved });
	assert.doesNotMatch(E.autopilotRules.reopenGuidance(P, 'commentary'), /# The approved version/);
});

test('a stale stage whose quote is no longer in the transcription is redrafted, not kept', () => {
	const P = sample();
	const ph = P.phases.commentary;
	ph.approved = Object.assign({}, ph.approved, { WORK: String(ph.approved.WORK).replace(/<\/note>/, ' <quote>ζζζ ξξξ</quote></note>') });
	ph.basis = Object.assign({}, ph.basis || {}, { transcribe: 'an-older-approval' });
	ph.approvedBy = 'autopilot';
	assert.ok(E.isStale(P, 'commentary'));
	assert.equal(E.autopilotRules.keepStale(P, 'commentary'), false);
	assert.match(E.autopilotRules.reopenGuidance(P, 'commentary'), /quote_untraced[\s\S]*# The approved version/);
});

test('Entities that drops Annotate\'s lemmas or punctuation fails with markup_lost', () => {
	const P = sample();
	const ent = E.approvedWork(P, 'entities');
	assert.ok(!E.check(P, 'entities', { STATUS: 'done', WORK: ent }).some(c => c.code === 'markup_lost'));
	const renamed = ent.replace(/xml:id="([^"]+)"/, 'xml:id="zz-$1"');
	if (/<w\b[^>]*xml:id="zz-/.test(renamed)) assert.ok(E.check(P, 'entities', { STATUS: 'done', WORK: renamed }).some(c => c.code === 'markup_lost' && /word id/.test(c.msg)));
	const bare = ent.replace(/\slemma="[^"]*"/g, '');
	assert.ok(E.check(P, 'entities', { STATUS: 'done', WORK: bare }).some(c => c.code === 'markup_lost' && c.level === 'error'));
});

test('a layer that drops every regularisation of the one before it fails with layer_drift', () => {
	const P = sample();
	const ann = E.approvedWork(P, 'annotate');
	const noChoice = ann.replace(/<choice>[\s\S]*?<\/choice>/g, m => m.replace(/<\/?(choice|orig|abbr|sic)>|<(reg|expan|corr)>[\s\S]*?<\/\2>/g, ''));
	assert.ok(/<choice>/.test(ann) && !/<choice>/.test(noChoice));
	assert.ok(E.check(P, 'annotate', { STATUS: 'done', WORK: noChoice }).some(c => c.code === 'layer_drift' && /<choice>/.test(c.msg)));
});

test('Normalize must mark each changed word with <choice>, accents included, where the transcription divides words', () => {
	const P = sample();
	const fr = '<div type="edition" subtype="diplomatic"><p><s><w>J\'ai</w> <w>charge</w> <w>le</w> <w>Ministre</w> <w>des</w> <w>affaires</w> <w>etrangeres</w></s></p></div>';
	for (const st of ['reread', 'transcribe']) if (P.phases[st] && P.phases[st].approved) P.phases[st].approved = Object.assign({}, P.phases[st].approved, { WORK: fr });
	const norm = w => ({ STATUS: 'done', WORK: '<div type="edition" subtype="normalized" xml:lang="fr"><p><s>' + w + '</s></p></div>' });
	const silent = E.check(P, 'normalize', norm('J\'ai chargé le Ministre des affaires <choice><orig>etrangeres</orig><reg>étrangères</reg></choice>'));
	assert.ok(silent.some(c => c.code === 'unmarked_change' && /chargé/.test(c.msg) && !/étrangères/.test(c.msg)));
	const marked = E.check(P, 'normalize', norm('J\'ai <choice><orig>charge</orig><reg>chargé</reg></choice> le Ministre des affaires <choice><orig>etrangeres</orig><reg>étrangères</reg></choice>'));
	assert.ok(!marked.some(c => c.code === 'unmarked_change' || c.code === 'orig_untraced'));
	const wrongOrig = E.check(P, 'normalize', norm('J\'ai <choice><orig>chargé</orig><reg>chargé</reg></choice> le Ministre des affaires etrangeres'));
	assert.ok(wrongOrig.some(c => c.code === 'orig_untraced' && /chargé/.test(c.msg)));
});

test('the finish message warns when Reread was skipped after an approved Transcribe', () => {
	const P = sample();
	const run = { phases: [] };
	assert.doesNotMatch(E.autopilotRules.faultsWhy(run, P), /Reread was skipped/);
	P.phases.reread.status = 'skipped';
	assert.match(E.autopilotRules.faultsWhy(run, P), /Reread was skipped/);
});

test('each stage has an effort tier; a project may override one', async () => {
	const { execFileSync } = await import('node:child_process');
	const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
	const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 't3tier-')), 'pj');
	execFileSync('node', ['cli/thread3.mjs', 'new', d, '--witness', 'W', '--section', 'S']);
	const out = execFileSync('node', ['cli/thread3.mjs', 'prepare', d, 'orient'], { encoding: 'utf8' });
	assert.match(out, /Effort: high/);
	const pk = JSON.parse(fs.readFileSync(path.join(d, 'tasks/orient-1/packet.json'), 'utf8'));
	assert.equal(pk.effort, 'high');
	assert.equal(typeof pk.models, 'object');
	assert.equal(pk._p, undefined);
});

test('Normalize: tags inside a word join it, so an <abbr> traced to the transcription passes (Armenicus trial)', () => {
	const P = sample();
	const src = '<ab><lb n="1"/><hi rend="initial">H</hi>ic liber <abbr><am>ꝯ</am>pilat<am>⁹</am></abbr> fuit ex diu\n<lb n="2" break="no"/>ſis uoluminibus</ab>';
	for (const s of ['transcribe', 'reread']) { P.phases[s] = P.phases[s] || {}; P.phases[s].status = 'approved'; P.phases[s].cycles = [{ n: 1, status: 'approved', response: '=== WORK ===\n' + src }]; P.phases[s].approved = { WORK: src }; }
	const work = '<ab><lb n="1"/><hi rend="initial">H</hi>ic liber <choice><abbr><am>ꝯ</am>pilat<am>⁹</am></abbr><expan>compilatus</expan></choice> fuit ex <choice><orig>diu<lb n="2" break="no"/>ſis</orig><reg>diversis</reg></choice> uoluminibus</ab>';
	const out = []; E.integrityChecks(P, 'normalize', { WORK: work }, (level, code, msg) => out.push(code + ':' + msg));
	assert.ok(!out.some(x => x.startsWith('orig_untraced')), out.join());
	assert.ok(!out.some(x => x.startsWith('unmarked_change')), out.join());
});

test('an image marked as the same page is no page of its own, and goes with that page\'s job (Armenicus trial)', () => {
	const P = E.newProject ? E.newProject({}) : sample();
	const img = n => ({ name: n, url: 'data:image/jpeg;base64,AA==' });
	P.materials = [{ id: 'R1', kind: 'images', images: [img('low.jpg')] }, { id: 'R2', kind: 'images', images: [img('max.jpg')], sameSheetAs: 'R1' }];
	const pg = E.pages(P, 'transcribe');
	assert.equal(pg.length, 1);
	const txt = E.promptToText(E.buildPrompt(P, 'transcribe', { common: '', stages: { transcribe: 'go' } }, { page: pg[0] }));
	assert.match(txt, /R2\/max\.jpg/);
});

test('an image the approved Layout calls "not a page" is not drafted, nor chosen as pilot (Marchalianus Autopilot run)', () => {
	const P = E.newProject ? E.newProject({}) : sample();
	const img = n => ({ name: n, url: 'data:image/jpeg;base64,AA==' });
	P.materials = [{ id: 'R3', kind: 'images', images: [img('full.jpg')] }, { id: 'R4', kind: 'images', images: [img('m-top.jpg'), img('m-bottom.jpg')] }];
	assert.equal(E.pages(P, 'transcribe').length, 3);
	P.phases.layout = { status: 'approved', cycles: [{ n: 1, approved: true, record: 'page: 175\ncolumns: 1\nlines: 29\n\nimage: R4/m-top.jpg\nnot a page: margin crop\n\nimage: R4/m-bottom.jpg\nnot a page: margin crop' }] };
	const pg = E.pages(P, 'transcribe');
	assert.deepEqual(pg.map(p => p.file), ['full.jpg']);
	assert.equal(E.pilotPage(P, 'transcribe'), null);
	assert.equal(E.pages(P, 'layout').length, 3);
});

test('a Reread left stale by a new Transcribe is redrafted, not kept', () => {
	const P = sample(), ph = P.phases.reread;
	if (!ph || ph.status !== 'approved' || !ph.approved) return;
	P.phases.transcribe.approvedAt = 'redrafted';
	delete ph.basis; ph.stale = true;
	assert.ok(E.isStale(P, 'reread'));
	assert.equal(E.autopilotRules.keepStale(P, 'reread'), false);
});

test('a Reread already kept against a new Transcribe is still redrafted', () => {
	const P = sample(), ph = P.phases.reread;
	P.phases.transcribe.approvedAt = '2026-12-04T10:00:00Z'; ph.approvedAt = '2026-12-01T10:00:00Z'; ph.basis = { transcribe: P.phases.transcribe.approvedAt }; ph.approvedBy = 'autopilot';
	assert.equal(E.isStale(P, 'reread'), false);
	assert.equal(E.autopilotRules.keepStale(P, 'reread'), false);
});

test('Reread DECISIONS: column ids are discussed, stray words are not line ids', () => {
	const X = globalThis.T3TOOLS_PARTS;
	const d = X.discussed('line a.1: keep.\na.2: keep.\nThe lines ending in -m.\nline end. fine');
	assert.ok(d['a.1'] && d['a.2']);
	assert.ok(!d.end && !d['end.'] && !d.ending);
});

test('a margin note\'s lines are not counted as the column\'s lines', () => {
	const n = E.linesByPage('<pb n="1"/><lb/>a<lb/>b<note place="margin"><lb/>x<lb/>y</note>');
	assert.equal(n['1'], 2);
});

test('Normalize traces a margin note\'s words like the column\'s (Armenicus trial)', () => {
	const P = sample();
	const src = '<ab><lb n="1"/>Hic liber<note place="margin"><lb/>debem<am>\'</am> balneare</note></ab>';
	for (const s of ['transcribe', 'reread']) { P.phases[s] = P.phases[s] || {}; P.phases[s].status = 'approved'; P.phases[s].cycles = [{ n: 1, status: 'approved', response: '=== WORK ===\n' + src }]; P.phases[s].approved = { WORK: src }; }
	const run = work => { const out = []; E.integrityChecks(P, 'normalize', { WORK: work }, (l, code, msg) => out.push(code + ':' + msg)); return out; };
	let out = run('<ab><lb n="1"/>Hic liber<note place="margin"><lb/><choice><orig>debem<am>\'</am></orig><reg>debemus</reg></choice> balneare</note></ab>');
	assert.ok(!out.some(x => x.startsWith('orig_untraced')), out.join());
	out = run('<ab><lb n="1"/>Hic liber<note place="margin"><lb/>debemus balneare</note></ab>');
	assert.ok(out.some(x => x.startsWith('unmarked_change')), out.join());
});

test('Commentary may quote the normalised text; Commentary may name other languages (Armenicus trial)', () => {
	const P = sample();
	const src = '<ab><lb n="1"/>magr̄ dauid hermenus</ab>', norm = '<ab><lb n="1"/><choice><abbr>magr̄</abbr><expan>magister</expan></choice> <choice><orig>dauid</orig><reg>David</reg></choice> hermenus</ab>';
	for (const s of ['transcribe', 'reread']) { P.phases[s].status = 'approved'; P.phases[s].approved = { WORK: src }; P.phases[s].cycles = [{ n: 1, status: 'approved', response: '=== WORK ===\n' + src }]; }
	P.phases.normalize.status = 'approved'; P.phases.normalize.approved = { WORK: norm }; P.phases.normalize.cycles = [{ n: 1, status: 'approved', response: '=== WORK ===\n' + norm }];
	const out = []; E.integrityChecks(P, 'commentary', { WORK: '<div><note><quote>magister David hermenus</quote> translated from Arabic</note></div>' }, (l, code, msg) => out.push(l + ':' + code));
	assert.ok(!out.includes('warn:quote_untraced'), out.join());
	const cs = E.check(P, 'commentary', '=== WORK ===\n<div><note>translated from the Arabic and Armenian</note></div>');
	assert.ok(!cs.some(c => c.code === 'language_conflict' && c.level !== 'ok'));
});

test('Normalize compares words in one Unicode form (Armenicus trial)', () => {
	const P = sample();
	const src = '<ab><lb n="1"/>ċtissime</ab>';
	for (const s of ['transcribe', 'reread']) { P.phases[s].status = 'approved'; P.phases[s].approved = { WORK: src }; P.phases[s].cycles = [{ n: 1, status: 'approved', response: '=== WORK ===\n' + src }]; }
	const out = []; E.integrityChecks(P, 'normalize', { WORK: '<ab><lb n="1"/><choice><orig>ċtissime</orig><reg>certissime</reg></choice></ab>' }, (l, code, msg) => out.push(code));
	assert.ok(!out.includes('orig_untraced'), out.join());
});
