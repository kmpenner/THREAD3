/* Editors and assignments (js/edition/team.js): kept, credited, merged member by member, and never lost when two people publish. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DOMParser } from '@xmldom/xmldom';

globalThis.DOMParser = class {
	parseFromString(src, type) {
		return new DOMParser({ onError: (level, msg) => { if (level !== 'warning') throw new Error(msg); } }).parseFromString(src, type);
	}
};
const T3ED = createRequire(import.meta.url)(path.resolve('js/thread3-edition.js'));
const KEN = { id: 'k', name: 'Ken', role: 'corpus', phases: [], github: 'ken-gh', orcid: '0000-0002-1825-0097' };
const ANA = { id: 'a', name: 'Ana & Co', role: 'phase', phases: ['transcribe', 'reread'], github: 'ana', orcid: '' };
const TED = { id: 't', name: 'Ted', role: 'phase', phases: ['translate'], github: '', orcid: '' };
const make = team => {
	const p = T3ED.newProject({ witness: 'W', section: 's', title: 'T' });
	if (team) p.team = JSON.parse(JSON.stringify(team));
	return p;
};

test('cleanTeam keeps only well-formed members', () => {
	const t = T3ED.cleanTeam([ANA, { ...TED, id: '"><img>', github: 'https://github.com/ted-x/', orcid: 'https://orcid.org/0000-0002-1825-0097' }, { name: '' }, null, 'x', { ...ANA, name: 'same id' }, { name: 'Z', role: 'boss', phases: ['nope', 'odd'], github: 'a b', orcid: '12' }]);
	assert.deepEqual(t.map(m => m.name), ['Ana & Co', 'Ted', 'Z']);
	assert.equal(t[1].id, 'ed-ted'); assert.equal(t[1].github, 'ted-x'); assert.equal(t[1].orcid, '0000-0002-1825-0097');
	assert.deepEqual([t[2].role, t[2].phases, t[2].github, t[2].orcid], ['phase', ['odd'], '', '']);
	assert.deepEqual(T3ED.cleanTeam('nonsense'), []);
});

test('a phase belongs to its phase editors, or else to the corpus editors', () => {
	const p = make([KEN, ANA]);
	assert.deepEqual(T3ED.assignedTo(p, 'transcribe').map(m => m.id), ['a']);
	assert.deepEqual(T3ED.assignedTo(p, 'translate').map(m => m.id), ['k']);
	assert.deepEqual(T3ED.assignedTo(make(), 'translate'), []);
});

test('mergeTeam takes each side\'s changes, and removes nobody without a base', () => {
	const ids = r => r.team.map(m => m.id).sort().join('');
	assert.equal(ids(T3ED.mergeTeam([KEN], [KEN, ANA], [KEN, TED])), 'akt');
	assert.equal(ids(T3ED.mergeTeam([KEN, ANA], [KEN, ANA], [KEN])), 'k', 'they removed Ana');
	assert.equal(ids(T3ED.mergeTeam([KEN, ANA], [KEN], [KEN, ANA])), 'k', 'I removed Ana');
	assert.equal(ids(T3ED.mergeTeam(null, [KEN, ANA], [KEN])), 'ak');
	const both = T3ED.mergeTeam([ANA], [{ ...ANA, phases: ['odd'] }], [{ ...ANA, phases: ['layout'] }]);
	assert.deepEqual(both.conflicts, ['Ana & Co']);
	assert.deepEqual(both.team[0].phases, ['layout']);
	assert.match(both.changes[0].what, /Layout/);
});

test('CODEOWNERS puts phases after the whole work, so the phase editor is asked', () => {
	const lines = T3ED.codeowners(make([ANA, KEN, TED])).trim().split('\n').slice(1);
	assert.deepEqual(lines, ['* @ken-gh', '/phases/transcribe.* @ana', '/phases/reread.* @ana']);
	assert.equal(T3ED.codeowners(make([TED])), '');
});

test('editors are credited once in the TEI header', () => {
	const p = make([KEN, ANA]);
	const WORK = '<TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader><fileDesc><titleStmt><title>T</title></titleStmt><publicationStmt><p>x</p></publicationStmt><sourceDesc><p>x</p></sourceDesc></fileDesc></teiHeader><text><body><p>x</p></body></text></TEI>';
	const set = w => Object.assign(p.phases.assemble, { status: 'approved', approved: { WORK: w } });
	set(WORK);
	const x = T3ED.edition(p);
	assert.match(x, /<title>T<\/title><respStmt><resp>Corpus editor<\/resp><name ref="https:\/\/orcid\.org\/0000-0002-1825-0097">Ken<\/name><\/respStmt><respStmt><resp>Phase editor \(Transcribe, Reread\)<\/resp><name>Ana &amp; Co<\/name><\/respStmt><\/titleStmt>/);
	new globalThis.DOMParser().parseFromString(x, 'text/xml');
	set(x.replace(/^<\?xml[^>]*\?>\s*/, ''));
	assert.equal(T3ED.edition(p).match(/<respStmt>/g).length, 2);
	delete p.team; set(WORK);
	assert.doesNotMatch(T3ED.edition(p), /respStmt/);
});

test('the team is its own file in the project folder, and an edit to it is offered', () => {
	const p = make([KEN, ANA]), files = T3ED.toFolder(p);
	assert.deepEqual(JSON.parse(files['team.json']), [KEN, ANA]);
	assert.equal(JSON.parse(files['thread3.json']).project.team, undefined);
	assert.deepEqual(T3ED.fromFolder(files).team, [KEN, ANA]);
	assert.equal(T3ED.toFolder(make())['team.json'], undefined);
	assert.equal(T3ED.folderChanges(p, files).team, undefined);
	files['team.json'] = JSON.stringify([KEN, TED]);
	const c = T3ED.folderChanges(p, files);
	assert.deepEqual(T3ED.mergeTeam(c.team.base, p.team, c.team.theirs).team, [KEN, TED]);
	assert.deepEqual(c.tampered, []);
	files['team.json'] = '{';
	assert.equal(T3ED.folderChanges(p, files).invalid[0].path, 'team.json');
});
