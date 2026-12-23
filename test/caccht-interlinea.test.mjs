import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { scripts } from './scripts.mjs';

globalThis.window = globalThis;
globalThis.DOMParser = class { parseFromString(s, t) { return new DOMParser({ onError: (l, m) => { if (l !== 'warning') throw new Error(m); } }).parseFromString(s, t); } };
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3TOOLS: T, T3PUB: P } = globalThis;

describe('CACCHT C1: witness agreement matrix and singular readings', () => {
	it('computes pairwise agreement, excludes lacunae/supplied-only/conjectures, and lists singular readings', () => {
		const xml = `<TEI><text><body>
			<listWit>
				<witness xml:id="R">Ross. 356</witness>
				<witness xml:id="G">Genizah T-S K21.95</witness>
				<witness xml:id="L">Greek LXX</witness>
			</listWit>
			<app n="1">
				<lem wit="#R #G">מחננים</lem>
				<rdg wit="#L">υמνουσιν</rdg>
			</app>
			<app n="2">
				<lem>conjecture</lem>
				<rdg wit="#R">אלהי</rdg>
				<rdg wit="#G"><supplied reason="lost">אלהי</supplied></rdg>
				<rdg wit="#L">κυριε</rdg>
			</app>
			<app n="3">
				<lem wit="#R #G #L">אברהם</lem>
			</app>
		</body></text></TEI>`;
		const res = T.agreement(xml);
		assert.deepStrictEqual(res.witnesses, ['R', 'G', 'L']);
		// R vs G: extant in units 1 and 3 (unit 2 G is supplied-only -> excluded); agree 2/2 = 100%
		assert.strictEqual(res.pairs['R|G'].extant, 2);
		assert.strictEqual(res.pairs['R|G'].agree, 2);
		assert.strictEqual(res.pairs['R|G'].pct, 100);
		// R vs L: extant in 1, 2, 3; agree in 3 only -> 1/3 = 33.3%
		assert.strictEqual(res.pairs['R|L'].extant, 3);
		assert.strictEqual(res.pairs['R|L'].agree, 1);
		assert.strictEqual(res.pairs['R|L'].pct, 33.3);
		// L has singular reading in unit 1 and unit 2
		assert.strictEqual(res.singular.L.length, 2);
		const md = T.agreementMarkdown(res);
		assert.match(md, /\| R \| 100% \| 100% \| 33\.3% \|/);
		assert.match(md, /### Singular readings/);
	});
});

describe('Interlinea #1-#2: structured credit record and .md twin', () => {
	it('emits credit.json and index.md with honest quality and changes fields', () => {
		const xml = '<TEI><text><body><ab n="PrMan.1">יהוה השליט עולמי</ab><ab n="PrMan.15">מחננים כל צבאות שמים</ab></body></text></TEI>';
		const cr = P.creditRecord(xml, { title: 'Prayer of Manasseh', editor: 'Ken Penner', license: 'CC BY 4.0' });
		assert.strictEqual(cr.edition, 'Prayer of Manasseh');
		assert.strictEqual(cr.quality, 'not-recorded');
		assert.strictEqual(cr.licenseUrl, 'https://creativecommons.org/licenses/by/4.0/');
		assert.ok(cr.changes.length > 10);

		const md = P.editionMarkdown(xml, { title: 'Prayer of Manasseh', editor: 'Ken Penner' });
		assert.match(md, /^# Prayer of Manasseh/);
		assert.match(md, /\*\*PrMan\.1\*\* יהוה השליט עולמי/);
		assert.match(md, /Quality: `not-recorded`/);
		const ed = '<TEI><teiHeader><revisionDesc><change n="transcribe" type="editor"/></revisionDesc></teiHeader><text><body><div type="edition"><ab n="1"><choice><abbr>ΚϹ</abbr><expan>κύριος</expan></choice></ab></div></body></text></TEI>';
		assert.strictEqual(P.creditRecord(ed, {}).quality, 'curator-approved');
		assert.match(P.editionMarkdown(ed, {}), /\*\*1\*\* κύριος\n/);
		// nothing is claimed that the edition does not state
		const bare = P.creditRecord(xml, {});
		assert.deepStrictEqual([bare.license, bare.licenseUrl, bare.editor], ['', '', '']);
		assert.match(bare.text, /Licence: none stated\./);

		const unrev = P.creditRecord('<TEI><teiHeader><revisionDesc status="unreviewed"/></teiHeader></TEI>', {});
		assert.strictEqual(unrev.quality, 'unreviewed-machine-draft');
	});
});
