// C2: index of names and places from the Entities phase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scripts } from './scripts.mjs';
for (const f of scripts(['thread3-edition'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));

test('nameIndex gathers entities, spellings and pages', () => {
	const p = T3ED.newProject({ witness: 'W' });
	p.phases.entities.status = 'approved';
	p.phases.entities.approved = { WORK: '<div><pb n="162r"/><persName ref="#yosef"><w>Yosef</w></persName> went to <placeName ref="#egypt"><w>Gbs</w></placeName>'
		+ '<pb n="162v"/><persName ref="#yosef"><w>Yosēf</w></persName></div>'
		+ '<listPerson><person xml:id="yosef"><persName>Joseph</persName><idno type="wikidata">http://www.wikidata.org/entity/Q128267</idno></person></listPerson>'
		+ '<listPlace><place xml:id="egypt"><placeName>Egypt</placeName></place></listPlace>' };
	const x = T3ED.nameIndex(p);
	const j = x.find(e => e.id === 'yosef');
	assert.equal(j.name, 'Joseph'); assert.deepEqual(j.forms, ['Yosef', 'Yosēf']); assert.deepEqual(j.pages, ['162r', '162v']);
	assert.deepEqual(j.authority, ['http://www.wikidata.org/entity/Q128267']);
	assert.equal(x.find(e => e.id === 'egypt').type, 'place');
	const csv = T3ED.nameIndexCSV(p);
	assert.match(csv, /^id,type,name,authority,forms,pages\n/);
	assert.match(csv, /yosef,person,Joseph,http:\/\/www.wikidata.org\/entity\/Q128267,Yosef; Yosēf,162r; 162v/);
	const tei = T3ED.nameIndexTEI(p);
	assert.match(tei, /<listPerson><person xml:id="yosef"><persName>Joseph<\/persName><persName type="variant">Yosef<\/persName>/);
	assert.match(tei, /<listPlace><place xml:id="egypt">/);
});

test('site() adds names.html from opts.index', () => {
	for (const f of scripts(['thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
	const idx = [{ id: 'yosef', type: 'person', name: 'Joseph', authority: ['http://www.wikidata.org/entity/Q128267'], forms: ['Joseph', 'Yosef'], pages: ['162r'] }];
	const page = T3PUB.namesPage(idx, {});
	assert.match(page, /<h2>People<\/h2>/);
	assert.match(page, /<b>Joseph<\/b> <a href="http:\/\/www.wikidata.org\/entity\/Q128267">↗<\/a> <i>\(Yosef\)<\/i>: 162r/);
	assert.equal(T3PUB.namesPage([], {}), null);
});
