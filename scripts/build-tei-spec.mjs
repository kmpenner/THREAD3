/*
	scripts/build-tei-spec.mjs - compile TEI P5's own specification
	(p5subset.xml, the source tei_all.rng is generated from) into the spec
	index THREAD3's forms, editor, checks and prompts read.

	  node scripts/build-tei-spec.mjs [path/to/p5subset.xml]

	Without a path it downloads the pinned release (TEI_VERSION below) into
	scratch/tei/. Writes:
	  data/schema/tei-spec.js       English: one global, T3SPEC_DATA
	  data/schema/tei-spec-i18n.js  glosses and descriptions in the other
	                                languages the spec carries: T3SPEC_I18N

	Per element: module, gloss, desc, whether text may appear, the elements it
	may hold (classes and macros expanded; shared lists stored once), the
	element children its content requires, attributes (own and from classes)
	with datatype, required flag and value list (each distinct definition
	stored once, in atts), and one short example.
	Update the pin together with data/schema/tei_all.rng.
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const TEI_VERSION = '4.12.0';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEI = 'http://www.tei-c.org/ns/1.0', EG = 'http://www.tei-c.org/ns/Examples', RNG = 'http://relaxng.org/ns/structure/1.0';

async function source() {
	if (process.argv[2]) return fs.readFileSync(process.argv[2], 'utf8');
	const file = path.join(ROOT, 'scratch/tei/p5subset-' + TEI_VERSION + '.xml');
	if (!fs.existsSync(file)) {
		const url = 'https://www.tei-c.org/Vault/P5/' + TEI_VERSION + '/xml/tei/odd/p5subset.xml';
		const r = await fetch(url);
		if (!r.ok) throw new Error('Could not download ' + url + ': ' + r.status);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, await r.text());
	}
	return fs.readFileSync(file, 'utf8');
}

const kids = (n, name, ns = TEI) => Array.from(n.childNodes || []).filter(c => c.nodeType === 1 && c.localName === name && c.namespaceURI === ns);
const kid = (n, name, ns) => kids(n, name, ns)[0];
const elems = n => Array.from(n.childNodes || []).filter(c => c.nodeType === 1);
const text = n => n ? n.textContent.replace(/\s+/g, ' ').trim() : '';

// gloss/desc by language; the current one where a language has several versions
function byLang(spec, name) {
	const out = {};
	kids(spec, name).forEach(g => {
		const l = g.getAttribute('xml:lang') || 'en';
		if (!out[l] || (g.getAttribute('versionDate') || '') > out[l].v) out[l] = { t: text(g), v: g.getAttribute('versionDate') || '' };
	});
	const r = {}; Object.keys(out).forEach(l => { if (out[l].t) r[l] = out[l].t; }); return r;
}

function main(xml) {
	const doc = new DOMParser().parseFromString(xml, 'text/xml');
	const all = name => Array.from(doc.getElementsByTagNameNS(TEI, name));
	const elSpecs = {}, classSpecs = {}, macroSpecs = {}, dataSpecs = {};
	all('elementSpec').forEach(s => { elSpecs[s.getAttribute('ident')] = s; });
	all('classSpec').forEach(s => { classSpecs[s.getAttribute('ident')] = s; });
	all('macroSpec').forEach(s => { macroSpecs[s.getAttribute('ident')] = s; });
	all('dataSpec').forEach(s => { dataSpecs[s.getAttribute('ident')] = s; });

	const memberOf = s => { const c = kid(s, 'classes'); return c ? kids(c, 'memberOf').map(m => m.getAttribute('key')) : []; };
	// the elements in each model class, through sub-classes
	const modelMembers = {};
	Object.keys(classSpecs).forEach(k => { if (classSpecs[k].getAttribute('type') === 'model') modelMembers[k] = { el: [], cls: [] }; });
	Object.keys(elSpecs).forEach(e => memberOf(elSpecs[e]).forEach(c => modelMembers[c] && modelMembers[c].el.push(e)));
	Object.keys(classSpecs).forEach(k => memberOf(classSpecs[k]).forEach(c => modelMembers[c] && modelMembers[c].cls.push(k)));
	const classEls = (k, seen = new Set()) => {
		if (seen.has(k) || !modelMembers[k]) return [];
		seen.add(k);
		return modelMembers[k].el.concat(...modelMembers[k].cls.map(c => classEls(c, seen)));
	};

	// a content model, walked: the elements it allows, whether text may occur,
	// and (top level only) the elements it requires
	function walk(node, acc, seen, top) {
		elems(node).forEach(n => {
			const ln = n.localName, min = n.getAttribute('minOccurs');
			if (n.namespaceURI === RNG) {
				if (ln === 'text') acc.text = true;
				else if (ln === 'ref') { const m = n.getAttribute('name'); if (elSpecs[m]) acc.el.add(m); else if (modelMembers[m]) classEls(m).forEach(e => acc.el.add(e)); else if (macroSpecs[m]) macro(m, acc, seen); }
				else if (ln === 'element') { const nm = kid(n, 'name', RNG); if (nm) acc.el.add(text(nm)); walk(n, acc, seen, false); }
				else if (ln === 'anyName') acc.any = true;
				else walk(n, acc, seen, false);
				return;
			}
			if (ln === 'textNode') acc.text = true;
			else if (ln === 'empty') {}
			else if (ln === 'anyElement') acc.any = true;
			else if (ln === 'elementRef') { acc.el.add(n.getAttribute('key')); if (top && min !== '0') acc.req.push(n.getAttribute('key')); }
			else if (ln === 'classRef') classEls(n.getAttribute('key')).forEach(e => acc.el.add(e));
			else if (ln === 'macroRef') macro(n.getAttribute('key'), acc, seen);
			else if (ln === 'dataRef' || ln === 'valList') acc.data = true;
			else if (ln === 'sequence') walk(n, acc, seen, top && min !== '0');
			else walk(n, acc, seen, false);   // alternate, interleave, content
		});
	}
	function macro(k, acc, seen) {
		if (seen.has(k) || !macroSpecs[k]) return;
		seen.add(k);
		const c = kid(macroSpecs[k], 'content'); if (c) walk(c, acc, seen, false);
	}

	// attribute definitions: a spec's own, then its attribute classes'
	function attDefs(spec) {
		const l = kid(spec, 'attList'); if (!l) return [];
		const out = [];
		(function rec(n) { elems(n).forEach(c => { if (c.localName === 'attDef') out.push(c); else if (c.localName === 'attList') rec(c); }); })(l);
		return out;
	}
	function attInfo(d) {
		const a = { };
		if (d.getAttribute('usage') === 'req') a.req = 1;
		const dt = kid(d, 'datatype'), dr = dt && (kid(dt, 'dataRef') || elems(dt)[0]);
		if (dr) a.dt = (dr.getAttribute('key') || dr.getAttribute('name') || dr.localName).replace(/^teidata\./, '');
		const g = byLang(d, 'gloss').en || byLang(d, 'desc').en; if (g) a.g = g.length > 160 ? g.slice(0, 157) + '…' : g;
		const vl = kid(d, 'valList');
		if (vl) {
			a.vt = vl.getAttribute('type') || 'open';
			a.v = kids(vl, 'valItem').map(v => { const vg = byLang(v, 'gloss').en || byLang(v, 'desc').en; return vg ? [v.getAttribute('ident'), vg.length > 100 ? vg.slice(0, 97) + '…' : vg] : [v.getAttribute('ident')]; });
		}
		return a;
	}
	const classAtts = {};
	function attsOfClass(k, seen = new Set()) {
		if (classAtts[k]) return classAtts[k];
		if (seen.has(k) || !classSpecs[k] || classSpecs[k].getAttribute('type') !== 'atts') return {};
		seen.add(k);
		let out = {};
		memberOf(classSpecs[k]).forEach(c => { out = Object.assign(out, attsOfClass(c, seen)); });
		attDefs(classSpecs[k]).forEach(d => { const id = d.getAttribute('ident'); if (d.getAttribute('mode') === 'delete') delete out[id]; else out[id] = attInfo(d); });
		return (classAtts[k] = out);
	}

	const sets = [], setIndex = new Map(), atts = [], attIndex = new Map(), i18n = {};
	const spec = { version: TEI_VERSION, built: new Date().toISOString().slice(0, 10), sets, atts, el: {} };
	Object.keys(elSpecs).sort().forEach(e => {
		const s = elSpecs[e], acc = { el: new Set(), req: [], text: false, any: false };
		const c = kid(s, 'content'); if (c) walk(c, acc, new Set(), true);
		const g = byLang(s, 'gloss'), d = byLang(s, 'desc');
		const r = { m: s.getAttribute('module') };
		if (g.en) r.g = g.en;
		if (d.en) r.d = d.en.length > 400 ? d.en.slice(0, 397) + '…' : d.en;
		Object.keys(Object.assign({}, g, d)).forEach(l => { if (l !== 'en') { i18n[l] = i18n[l] || {}; i18n[l][e] = [g[l] || '', d[l] || '']; } });
		if (acc.text) r.t = 1;
		if (acc.any) r.any = 1;
		const kidsList = Array.from(acc.el).filter(x => elSpecs[x]).sort();
		if (kidsList.length) {
			const key = kidsList.join(' ');
			if (!setIndex.has(key)) { setIndex.set(key, sets.length); sets.push(kidsList); }
			r.c = setIndex.get(key);
		}
		if (acc.req.length) r.req = acc.req;
		let atts = {};
		memberOf(s).forEach(k => { atts = Object.assign(atts, attsOfClass(k)); });
		attDefs(s).forEach(dd => {
			const id = dd.getAttribute('ident'), mode = dd.getAttribute('mode');
			if (mode === 'delete') delete atts[id];
			else if (mode === 'change' && atts[id]) atts[id] = Object.assign({}, atts[id], attInfo(dd));
			else atts[id] = attInfo(dd);
		});
		if (Object.keys(atts).length) {
			r.a = {};
			Object.keys(atts).sort().forEach(n => {
				const key = JSON.stringify(atts[n]);
				if (!attIndex.has(key)) { attIndex.set(key, spec.atts.length); spec.atts.push(atts[n]); }
				r.a[n] = attIndex.get(key);
			});
		}
		r.cls = memberOf(s).filter(k => classSpecs[k] && classSpecs[k].getAttribute('type') === 'model');
		if (!r.cls.length) delete r.cls;
		const eg = Array.from(s.getElementsByTagNameNS(EG, 'egXML'))[0];
		if (eg) {
			const x = elems(eg).map(n => new XMLSerializer().serializeToString(n)).join('\n')
				.replace(/ xmlns(:\w+)?="[^"]*"/g, '').replace(/\n\s*\n/g, '\n').trim();
			if (x && x.length <= 320) r.eg = x;
		}
		spec.el[e] = r;
	});
	return { spec, i18n };
}

const { spec, i18n } = main(await source());
const out = path.join(ROOT, 'data/schema');
const head = '/* Generated by scripts/build-tei-spec.mjs from TEI P5 ' + TEI_VERSION + ' (p5subset.xml). Do not edit. */\n';
fs.writeFileSync(path.join(out, 'tei-spec.js'), head + 'var T3SPEC_DATA = ' + JSON.stringify(spec) + ';\nif (typeof module !== "undefined") module.exports = T3SPEC_DATA;\n');
fs.writeFileSync(path.join(out, 'tei-spec-i18n.js'), head + 'var T3SPEC_I18N = ' + JSON.stringify(i18n) + ';\nif (typeof module !== "undefined") module.exports = T3SPEC_I18N;\n');
console.log(Object.keys(spec.el).length + ' elements, ' + spec.sets.length + ' content sets, languages: ' + Object.keys(i18n).join(' '));
