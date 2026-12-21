import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { scripts, ROOT } from './scripts.mjs';
import { DOMParser } from '@xmldom/xmldom';

globalThis.window = globalThis;
for (const f of scripts(['thread3-edition', 'thread3-tools', 'thread3-publish'])) vm.runInThisContext(fs.readFileSync(f, 'utf8'));
const { T3ED, T3PUB } = globalThis;

const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sample/marchalianus-p175.json'), 'utf8'));
const OPTS = { DOMParser, settings: { title: 'Isaiah' } };
const withApps = T3ED.publication(sample).xml.replace('</body>',
	'<div type="apparatus"><app loc="Isa.1.16b"><lem wit="#A">ἀφέλετε</lem><rdg wit="#B">ἀφέλεσθε</rdg></app><app loc="Nowhere.0"><lem wit="#A">orphan</lem><rdg wit="#B">other</rdg></app></div></body>');

describe('Phase 11: reledmac LaTeX export', function() {
	it('emits reledmac footnotes, facing pages, and keeps unmatched units in an Apparatus section', function() {
		const tex = T3PUB.latex(withApps, OPTS);
		assert.match(tex, /\\usepackage\{reledmac\}/);
		assert.match(tex, /\\usepackage\{reledpar\}/);
		assert.match(tex, /\\begin\{pages\}/);
		assert.match(tex, /\\begin\{Leftside\}/);
		assert.match(tex, /\\begin\{Rightside\}/);
		assert.match(tex, /\\Pages/);
		assert.match(tex, /\\beginnumbering/);
		assert.match(tex, /\\edtext\{ἀφέλετε\}\{\\Afootnote\{/);
		assert.match(tex, /\\section\*\{Apparatus\}/);
		assert.match(tex, /Nowhere\.0/);
		// PDF/UA tagging is off when reledmac is used (tagpdf breaks its minipage patch), and says so
		assert.match(tex, /% PDF\/UA tagging is off for this edition/);
		assert.doesNotMatch(tex, /^\\DocumentMetadata\{/m);
	});

	it('a text-only edition keeps the plain export with PDF/UA tagging on', function() {
		const xml = '<TEI><teiHeader><fileDesc><titleStmt><title>Plain</title></titleStmt></fileDesc></teiHeader><text xml:lang="en"><body><div type="edition" subtype="normalized" xml:lang="en"><ab n="1:1">In the beginning</ab></div></body></text></TEI>';
		const tex = T3PUB.latex(xml, OPTS);
		assert.doesNotMatch(tex, /reledmac/);
		assert.match(tex, /^\\DocumentMetadata\{lang=en/m);
	});

	it('an RTL edition loads polyglossia for its language', function() {
		const xml = withApps.replaceAll('xml:lang="grc"', 'xml:lang="heb"');
		const tex = T3PUB.latex(xml, OPTS);
		assert.match(tex, /\\usepackage\{polyglossia\}/);
		assert.match(tex, /\\setotherlanguage\{hebrew\}/);
		assert.match(tex, /\\begin\{otherlanguage\}\{hebrew\}/);
	});

	it('the generated edition compiles with lualatex when reledmac is installed', async function(t) {
		let hasRedled = true;
		try { execFileSync('kpsewhich', ['reledmac.sty'], { stdio: 'pipe' }); } catch (e) { hasRedled = false; }
		if (!hasRedled) { t.skip('reledmac.sty not installed (tlmgr install reledmac reledpar)'); return; }
		const dir = fs.mkdtempSync(path.join(ROOT, 'scratch', 'latex-test-'));
		try {
			fs.writeFileSync(path.join(dir, 'ed.tex'), T3PUB.latex(withApps, OPTS));
			await promisify(execFile)('lualatex', ['-interaction=nonstopmode', '-halt-on-error', 'ed.tex'], { cwd: dir, timeout: 240000, encoding: 'utf8' });
			assert.ok(fs.existsSync(path.join(dir, 'ed.pdf')), 'PDF produced');
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
