/*
	sample-from-projects.mjs - build the bundled sample dataset from guided
	edition projects.

	The sample data is not imported from anywhere: it is what THREAD3's own
	workflow produced. Each input is a project.json saved from the Guided
	Edition. The approved Normalize phase is split at its verse <ab>s, notes and
	marginalia are dropped, and each verse becomes a word-segmented TEI <ab>
	that the reading, transcription and collation tools understand.

	Images are referenced by their IIIF URL only. They stay with the library
	that holds them (here © Biblioteca Apostolica Vaticana) and are never copied
	into this repository.

	Usage:
	  node tools/sample-from-projects.mjs <out.json> <marchalianus/project.json> <vaticanus/project.json>
*/

import fs from 'node:fs';

const [out, ...inputs] = process.argv.slice(2);
if (!out || !inputs.length) {
	console.error('usage: node tools/sample-from-projects.mjs <out.json> <project.json> ...');
	process.exit(1);
}

const BAV = 1;
const CREATED = '2026-10-25 00:00:00.000000';

// what the projects do not say in a machine-readable form, stated once here
const WITNESSES = [
	{
		match: /Vat\.? gr\.? 2125/, DOCUMENTID: 20001, GANUMBER: 'Q', shelf: 'Vat. gr. 2125',
		name: 'Codex Marchalianus', date: 'VI', early: 500, late: 600, columns: 1,
		contents: 'Prophets (Rahlfs 12), with Hexaplaric notes', height: 290, width: 180,
		manifest: 'https://digi.vatlib.it/iiif/MSS_Vat.gr.2125/manifest.json',
		pages: [{ PAGEID: 175, label: '175', image: 'https://digi.vatlib.it/iiifimage/MSS_Vat.gr.2125/Vat.gr.2125_0357_pa_0175.jp2' }]
	},
	{
		match: /Vat\.? gr\.? 1209/, DOCUMENTID: 20002, GANUMBER: 'B', shelf: 'Vat. gr. 1209',
		name: 'Codex Vaticanus', date: 'IV', early: 300, late: 350, columns: 3,
		contents: 'Old and New Testaments (Rahlfs B; GA 03)', height: 270, width: 270,
		manifest: 'https://digi.vatlib.it/iiif/MSS_Vat.gr.1209/manifest.json',
		pages: [{ PAGEID: 1003, label: '1003', image: 'https://digi.vatlib.it/iiifimage/MSS_Vat.gr.1209/Vat.gr.1209_1007_pa_1003.jp2' }]
	}
];

const ISAIAH = { testament: 1, book: 23 };
const verseNum = (ch, v) => ISAIAH.testament * 1e9 + ISAIAH.book * 1e6 + ch * 1e3 + v;
const bkv = (ch, v) => `T1B${ISAIAH.book}K${ch}V${v}`;

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// the running text of one verse <ab>: marginalia out, expansions and
// regularisations in, editorial supplements kept and marked
function verseText(inner) {
	let s = inner
		.replace(/<note\b[\s\S]*?<\/note>/g, ' ')
		.replace(/<add\b[^>]*place="(?:margin|interlinear)[^"]*"[\s\S]*?<\/add>/g, ' ')
		.replace(/<metamark\b[\s\S]*?<\/metamark>/g, ' ')
		.replace(/<(milestone|pb|cb|lb|gap)\b[^>]*\/>/g, m => /<lb\b[^>]*break="no"/.test(m) ? '' : ' ')
		.replace(/<choice>[\s\S]*?<\/choice>/g, c => {
			const pick = c.match(/<(expan|reg|corr)\b[^>]*>([\s\S]*?)<\/\1>/);
			return pick ? pick[2] : c.replace(/<[^>]+>/g, '');
		})
		.replace(/<supplied\b[^>]*>([\s\S]*?)<\/supplied>/g, '\u0001$1\u0002')
		.replace(/<[^>]+>/g, '')
		.replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
		.replace(/&amp;/g, '&');
	return s.replace(/\s+/g, ' ').trim();
}

function teiVerse(ch, v, part, text) {
	const toks = text.match(/[^\s·,;.:]+|[·,;.:]/g) || [];
	const body = toks.map(t => /^[·,;.:]$/.test(t) ? `<pc>${t}</pc>`
		: '<w>' + esc(t).replace(/\u0001([^\u0002]*)\u0002?/g, '<supplied reason="lost">$1</supplied>').replace(/[\u0001\u0002]/g, '') + '</w>');
	const words = body.filter(b => b.startsWith('<w>')).length;
	const xml = `<ab n="${bkv(ch, v)}"${part ? ` part="${part}"` : ''}>` + body.join(' ').replace(/ <pc>/g, '<pc>') + '</ab>';
	return { xml, words };
}

const stores = {
	DOCUMENT: [], PAGE: [], SURROGATEIMAGE: [], TRANSCRIPTIONPAGE: [], TRANSCRIPTIONVERSE: [],
	BIBLICALCONTENT: [], FEATURE: [], INSTITUTION: [], SHELFINSTANCE: [], SHELFINSTANCEPAGES: [],
	DOCUMENTGROUP: [], DOCUMENTGROUPDOCUMENT: [], REGULARIZATIONRULE: [], FEATUREDEFINITION: []
};

stores.INSTITUTION.push({
	INSTITUTIONID: BAV, NAME: 'Biblioteca Apostolica Vaticana', ADDRESS1: 'Cortile del Belvedere', ADDRESS2: '',
	PLACE: 'Vatican City', COUNTRY: 'VA', POSTCODE: '00120', INSTITUTIONURL: 'https://www.vaticanlibrary.va',
	LOGOURL1: '', CONTACTNAME: '', CONTACTEMAIL: '', CONTACTPHONE: '', CONTACTFAX: ''
});
stores.DOCUMENTGROUP.push({ DOCUMENTGROUPID: 1, USERID: 'editor', NAME: 'Isaiah 1 sample', DESCRIPTION: 'Two Vatican witnesses edited with the Guided Edition', GROUPID: 'THREAD3' });

let featureID = 1, shelfID = 1;
const feature = (DOCUMENTID, FEATURECODE, STRINGVAL1, extra) =>
	stores.FEATURE.push(Object.assign({ FEATUREID: featureID++, FEATURECODE, DOCUMENTID, USERID: 'editor', CREATEDATE: CREATED, STRINGVAL1, PROSE: '' }, extra));

for (const file of inputs) {
	const proj = JSON.parse(fs.readFileSync(file, 'utf8'));
	const w = WITNESSES.find(x => x.match.test(proj.item.witness));
	if (!w) throw new Error(`${file}: no witness description matches "${proj.item.witness}"`);
	const id = w.DOCUMENTID;
	const norm = proj.phases.normalize && proj.phases.normalize.approved && proj.phases.normalize.approved.WORK;
	if (!norm) throw new Error(`${file}: the Normalize phase has not been approved`);

	stores.DOCUMENT.push({
		DOCUMENTID: id, GANUMBER: w.GANUMBER, ORIGINYEARDESCRIPTION: w.date, ORIGINYEAREARLY: w.early, ORIGINYEARLATE: w.late,
		LEAVESDESCRIPTION: '', CONTENTOVERVIEW: w.contents, LANGUAGE: 'grc', COLUMNS: w.columns,
		LINECOUNTDESCRIPTION: '', HEIGHT: w.height, WIDTH: w.width
	});
	stores.SHELFINSTANCE.push({ SHELFID: shelfID, INSTITUTIONID: BAV, SHELFNUMBER: w.shelf, FORMERGANUMBER: '', CONTENTOVERVIEW: w.name, LEAVESDESCRIPTION: '', LEAVES: 0, ORIGINYEARDESCRIPTION: w.date });
	stores.DOCUMENTGROUPDOCUMENT.push({ DOCUMENTGROUPID: 1, DOCUMENTID: id });
	feature(id, 'AlternativeMSName', w.name);
	feature(id, 'CanvasMaterial', 'Parchment');

	const page = w.pages[0];
	const sort = String(page.PAGEID).padStart(5, '0');
	stores.PAGE.push({ DOCUMENTID: id, PAGEID: page.PAGEID, SORTORDER: sort, FOLIONUMBER: page.label });
	stores.SHELFINSTANCEPAGES.push({ DOCUMENTID: id, PAGEID: page.PAGEID, SHELFID: shelfID, SORTORDER: sort });
	stores.SURROGATEIMAGE.push({
		DOCUMENTID: id, PAGEID: page.PAGEID, INSTITUTIONID: BAV, SURROGATEID: '1',
		SURROGATEURI: page.image + '/full/1500,/0/default.jpg', WEBFRIENDLYURL: page.image + '/full/1500,/0/default.jpg',
		THUMBNAILURI: page.image + '/full/200,/0/default.jpg', DISTRIBUTIONLICENSEID: 0, CREATEDATE: CREATED,
		USERID: 'editor', PROTECTLEVEL: 0, NOTES: 'IIIF image, © Biblioteca Apostolica Vaticana; manifest ' + w.manifest
	});
	shelfID++;

	let words = 0, lines = 0;
	for (const m of norm.matchAll(/<ab\b[^>]*\bn="(?:[A-Za-z]+\.? )?(\d+):(\d+)([a-z]?)(?:[–-]\d+[a-z]?)?"[^>]*>([\s\S]*?)<\/ab>/g)) {
		const ch = +m[1], v = +m[2], half = m[3];
		const text = verseText(m[4]);
		if (!text) continue;
		const part = half === 'b' ? 'F' : (half === 'a' ? 'I' : '');
		const t = teiVerse(ch, v, part, text);
		const VERSE = verseNum(ch, v);
		if (stores.TRANSCRIPTIONVERSE.some(r => r.DOCUMENTID === id && r.VERSE === VERSE)) continue;
		stores.TRANSCRIPTIONVERSE.push({ DOCUMENTID: id, VERSE, TRANSCRIPTION: t.xml, USERID: '' });
		stores.BIBLICALCONTENT.push({ DOCUMENTID: id, PAGEID: page.PAGEID, VERSE, USERID: 'editor', CREATEDATE: CREATED });
		words += t.words; lines++;
	}
	if (!lines) throw new Error(`${file}: no verse <ab n="ch:v"> found in the Normalize WORK`);
	stores.TRANSCRIPTIONPAGE.push({ DOCUMENTID: id, PAGEID: page.PAGEID, TRANSCRIPTION: 'repo:yes', USERID: '', LINECOUNT: 0, WORDCOUNT: words });
	console.log(`${w.GANUMBER} (${id}): ${lines} verses, ${words} words`);
}

// the controlled vocabulary for features, kept from the existing file so the
// record editors keep their menus
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
if (prev && prev.stores && prev.stores.FEATUREDEFINITION) stores.FEATUREDEFINITION = prev.stores.FEATUREDEFINITION;

fs.writeFileSync(out, JSON.stringify({ _format: 'thread3-export', _version: 1, _source: 'THREAD3 Guided Edition sample projects (Isaiah 1:16–26)', stores }, null, '\t') + '\n');
console.log('wrote', out);
