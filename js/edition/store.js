/*
	edition/store.js - a project as a folder of readable files (format
	thread3Store 1), for a git repository people can read, diff and edit.
	Part of T3ED (thread3-edition.js).

	toFolder(project) -> { path: string | Uint8Array }
	fromFolder(files) -> project              (exact inverse of toFolder)
	folderChanges(project, files) -> what a person changed in the folder
	applyFolderEdits(project, changes, opts) -> the edits, as cycles awaiting approval

	The editable surface is phases/: <stage>.xml (WORK, wrapped in a TEI root)
	and <stage>.md (the phase's other blocks). Everything else is machine data
	(thread3.json), provenance (history/), or bytes (images/). IndexedDB stays
	the source of truth: a folder edit comes back only through folderChanges,
	reviewed, as a new cycle by its author that reopens the phase.

	Images whose url is already online (http...) are pointed to, not copied;
	only images held as data (uploads) are written under images/.
*/
(function(E) {
	var STAGES = E.STAGES;
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var checkXML = late('checkXML'), importPhase = late('importPhase'), reopen = late('reopen'), edition = late('edition');

	var FORMAT = 1;
	var TEI_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<TEI xmlns="http://www.tei-c.org/ns/1.0">\n<text><body>\n';
	var TEI_TAIL = '\n</body></text>\n</TEI>\n';
	var BLOCK_MARK = /^<!-- thread3:block (.+?) -->$/;

	/* ---- bytes and hashes (sync, browser and node alike) ----------------- */

	function utf8(s) {
		if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
		return new Uint8Array(Buffer.from(s, 'utf8'));
	}
	var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
	// SHA-256 of a string (as UTF-8) or bytes, as hex
	function sha256(data) {
		var b = typeof data === 'string' ? utf8(data) : data, n = b.length;
		var len = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(len);
		m.set(b); m[n] = 0x80;
		var bits = n * 8, dv = new DataView(m.buffer);
		dv.setUint32(len - 4, bits >>> 0); dv.setUint32(len - 8, Math.floor(bits / 4294967296));
		var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Uint32Array(64);
		for (var o = 0; o < len; o += 64) {
			for (var i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
			for (i = 16; i < 64; i++) {
				var a = w[i - 15], c = w[i - 2];
				var s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
				var s1 = ((c >>> 17) | (c << 15)) ^ ((c >>> 19) | (c << 13)) ^ (c >>> 10);
				w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
			}
			var A = h[0], B = h[1], C = h[2], D = h[3], Ee = h[4], F = h[5], G = h[6], H = h[7];
			for (i = 0; i < 64; i++) {
				var S1 = ((Ee >>> 6) | (Ee << 26)) ^ ((Ee >>> 11) | (Ee << 21)) ^ ((Ee >>> 25) | (Ee << 7));
				var t1 = (H + S1 + ((Ee & F) ^ (~Ee & G)) + K[i] + w[i]) | 0;
				var S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
				var t2 = (S0 + ((A & B) ^ (A & C) ^ (B & C))) | 0;
				H = G; G = F; F = Ee; Ee = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
			}
			h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0;
			h[4] = (h[4] + Ee) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
		}
		return h.map(function(x) { return ('0000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
	}

	// data:<type>;base64,<b64> -> {type, bytes}; null when it is not one, or would not re-encode to the same string
	function fromDataURI(u) {
		var m = /^data:([\w.+\/-]+);base64,([A-Za-z0-9+\/]*={0,2})$/.exec(u || '');
		if (!m) return null;
		var bin = atob(m[2]), bytes = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
		if (toDataURI(m[1], bytes) !== u) return null;
		return { type: m[1], bytes: bytes };
	}
	function toDataURI(type, bytes) {
		var s = '';
		for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
		return 'data:' + type + ';base64,' + btoa(s);
	}
	var EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/tiff': 'tif' };

	/* ---- readable forms -------------------------------------------------- */

	function clone(x) { return JSON.parse(JSON.stringify(x)); }
	// stable, diff-friendly JSON: two spaces, sorted keys, newline at the end
	function sortKeys(x) {
		if (Array.isArray(x)) return x.map(sortKeys);
		if (x && typeof x === 'object') { var o = {}; Object.keys(x).sort().forEach(function(k) { o[k] = sortKeys(x[k]); }); return o; }
		return x;
	}
	function json(x) { return JSON.stringify(sortKeys(x), null, 2) + '\n'; }

	// a WORK fragment as a TEI document, each <pb/>, <cb/>, <lb/> starting a line; unwrapXML undoes it exactly
	function wrapXML(work) {
		return TEI_HEAD + String(work).replace(/<(pb|cb|lb)\b/g, '\n<$1') + TEI_TAIL;
	}
	function unwrapXML(doc) {
		var s = String(doc).replace(/\r\n/g, '\n');
		var a = s.indexOf('<body>'), b = s.lastIndexOf('</body>');
		if (a < 0 || b < a) throw new Error('no <body> in the file');
		var inner = s.slice(a + 6, b);
		if (inner.charAt(0) === '\n') inner = inner.slice(1);
		if (inner.slice(-1) === '\n') inner = inner.slice(0, -1);
		return inner.replace(/\n<(pb|cb|lb)\b/g, '<$1');
	}

	// a phase's non-WORK blocks as one Markdown file; readBlocksMD undoes it exactly
	function blocksMD(stage, blocks, names) {
		return '<!-- THREAD3 ' + stage + ': edit the text under each marker; keep the markers. -->\n'
			+ names.map(function(k) { return '<!-- thread3:block ' + k + ' -->\n' + blocks[k] + '\n'; }).join('');
	}
	function readBlocksMD(md) {
		var out = {}, order = [], cur = null, buf = [];
		String(md).replace(/\r\n/g, '\n').split('\n').forEach(function(line, i) {
			var m = BLOCK_MARK.exec(line);
			if (m) { if (cur) out[cur] = buf.join('\n'); cur = m[1]; order.push(cur); buf = []; }
			else if (cur) buf.push(line);
		});
		if (cur) out[cur] = buf.join('\n');
		order.forEach(function(k) { if (out[k].slice(-1) === '\n') out[k] = out[k].slice(0, -1); });
		return { blocks: out, order: order };
	}

	var README = '# A THREAD3 edition project\n\n'
		+ 'Written by THREAD3 (https://kmpenner.github.io/THREAD3/). This folder is a readable copy of one project.\n\n'
		+ '## What you may edit\n\n'
		+ '- `phases/<phase>.xml`: the approved (or latest curated) work of that phase, as TEI. Keep it well-formed.\n'
		+ '- `phases/<phase>.md`: that phase\'s notes, requests, standards and other blocks. Keep the `<!-- thread3:block … -->` markers.\n\n'
		+ 'In THREAD3, **Check for changes** lists what you changed, shows the difference and the phase\'s checks, '
		+ 'and on acceptance records your edit as a new version of the phase, by you, waiting for approval. '
		+ 'Later phases that relied on it are then marked stale.\n\n'
		+ '## Do not edit\n\n'
		+ '- `thread3.json` (machine data and the record of what was written), `edition.xml` (generated),\n'
		+ '- `history/` (each draft\'s exact prompt and reply: provenance), `images/` (source images).\n\n'
		+ '## Working here\n\n'
		+ '- In THREAD3, Project tab → Project folder: write to a clone of this repo, publish straight to GitHub, or download and check a .zip.\n'
		+ '- From a terminal: `node cli/thread3.mjs check <this folder>` lists your edits and runs THREAD3\'s checks on them; '
		+ '`accept <folder> <phase> --by <name>` takes one in. `.thread3/` holds agent tasks; it need not be committed.\n'
		+ '- `node cli/thread3.mjs workflow <folder>` adds a GitHub Action that checks every push (well-formed `phases/*.xml`, '
		+ 'and a warning when `history/` or `thread3.json` changed).\n';

	// the optional GitHub Action for a project repo: plain tools only, no THREAD3 checkout
	var WORKFLOW = 'name: THREAD3 check\n'
		+ 'on: [push, pull_request]\n'
		+ 'jobs:\n'
		+ '  check:\n'
		+ '    runs-on: ubuntu-latest\n'
		+ '    steps:\n'
		+ '      - uses: actions/checkout@v4\n'
		+ '        with:\n'
		+ '          fetch-depth: 2\n'
		+ '      - name: Install xmllint and jq\n'
		+ '        run: sudo apt-get update -qq && sudo apt-get install -y -qq libxml2-utils jq\n'
		+ '      - name: phases/*.xml are well-formed\n'
		+ '        run: |\n'
		+ '          ok=1\n'
		+ '          for f in phases/*.xml; do [ -e "$f" ] || continue; xmllint --noout "$f" || { echo "::error file=$f::not well-formed XML"; ok=0; }; done\n'
		+ '          [ $ok = 1 ]\n'
		+ '      - name: JSON files parse\n'
		+ '        run: |\n'
		+ '          ok=1\n'
		+ '          for f in thread3.json phases/*.json; do [ -e "$f" ] || continue; jq empty "$f" || { echo "::error file=$f::not valid JSON"; ok=0; }; done\n'
		+ '          [ $ok = 1 ]\n'
		+ '      - name: Warn about edits THREAD3 will not take\n'
		+ '        if: github.event_name == \'push\'\n'
		+ '        run: |\n'
		+ '          git rev-parse -q --verify HEAD~1 >/dev/null || exit 0\n'
		+ '          if [ "$(git log -1 --format=%B | grep -c \'· THREAD3\')" = 1 ]; then exit 0; fi\n'
		+ '          for f in $(git diff --name-only HEAD~1 HEAD -- history thread3.json images); do echo "::warning file=$f::THREAD3 keeps its own copy of this file and will restore it"; done\n';
	function folderWorkflow() { return WORKFLOW; }
	// AGENTS.md for a project folder: what an agent (Claude Code, Codex ...) may do here
	var AGENTS = '# THREAD3 project folder: notes for an agent\n\n'
		+ 'This folder is a THREAD3 edition project. THREAD3 writes thread3.json, phases/, history/ and images/; '
		+ 'run its command line (node cli/thread3.mjs, from the THREAD3 checkout) rather than editing those files by hand.\n\n'
		+ '## The cycle, one stage at a time\n\n'
		+ '1. `prepare DIR STAGE` writes a task under .thread3/tasks/: prompt.md, the images, packet.json.\n'
		+ '2. You read the task and write reply.md (the === BLOCK === reply) and run.json (who did it, which model).\n'
		+ '3. `ingest DIR STAGE` checks the task is unchanged, records the draft and prints the automatic checks. '
		+ 'Redraft on errors.\n'
		+ '4. `approve` is the editor\'s, never yours. Stop after ingest and report what the checks said.\n\n'
		+ '## Autopilot\n\n'
		+ 'Only when the editor has said to run Autopilot: `autopilot DIR start`, then `autopilot DIR next` and do what it asks '
		+ '(draft, fill a material request from an allowed source, or decline), recording each step with `autopilot DIR ingest`. '
		+ 'The command line machine-approves; you never call approve. Stop when it says so, and never reopen a stage a person approved.\n\n'
		+ '## Do not\n\n'
		+ '- edit history/, thread3.json or images/ (THREAD3 restores them);\n'
		+ '- read wordlist.tsv while transcribing: it is for the editor, and a reading must come from the image;\n'
		+ '- edit phases/ except as a person\'s reviewed edit (`check DIR`, then the editor runs `accept DIR STAGE --by NAME`);\n'
		+ '- paste licensed texts (modern critical editions) into a reply.\n\n'
		+ 'This file was written by THREAD3. If you change it, `node cli/thread3.mjs update DIR` keeps your copy and writes AGENTS.md.new beside it.\n';
	function folderAgents() { return AGENTS; }

	/* ---- project -> folder ---------------------------------------------- */

	// the work that phases/<stage>.* shows: the approved blocks, else the latest cycle's curated (or drafted) blocks
	function shownBlocks(ph) {
		if (ph.status === 'approved' && ph.approved) return { from: 'approved', blocks: ph.approved };
		var c = (ph.cycles || [])[ph.cycles.length - 1];
		var b = c && (c.curated || c.blocks);
		return b && Object.keys(b).length ? { from: 'cycle ' + c.n, blocks: b } : null;
	}

	function toFolder(project, opts) {
		opts = opts || {};
		var files = {}, manifest = {}, sk = clone(project);
		function put(p, data, from) {
			files[p] = data;
			manifest[p] = { sha256: sha256(data), from: from || '' };
			if (typeof data !== 'string') manifest[p].bytes = data.length;
		}

		STAGES.forEach(function(s) {
			var ph = sk.phases[s];
			if (!ph) return;
			var src = project.phases[s];
			// history: every cycle, its prompt and reply as text, the rest as run.json
			var cycles = ph.cycles || [];
			ph.cycles = cycles.map(function(c, i) {
				var dir = 'history/' + s + '-' + (i + 1) + '/', run = clone(c), ref = { $dir: dir };
				if (typeof c.prompt === 'string') { put(dir + 'prompt.md', c.prompt, 'prompt'); delete run.prompt; ref.prompt = 1; }
				if (typeof c.response === 'string') { put(dir + 'reply.md', c.response, 'response'); delete run.response; ref.response = 1; }
				put(dir + 'run.json', json(run), 'cycle');
				return ref;
			});
			// the editable surface
			var shown = shownBlocks(src);
			if (!shown) return;
			var names = Object.keys(shown.blocks), keep = {};
			names.forEach(function(k) { if (typeof shown.blocks[k] !== 'string') keep[k] = shown.blocks[k]; });
			var rest = names.filter(function(k) { return k !== 'WORK' && !(k in keep); });
			if (typeof shown.blocks.WORK === 'string') put('phases/' + s + '.xml', wrapXML(shown.blocks.WORK), s + ' ' + shown.from + ' WORK');
			if (rest.length) put('phases/' + s + '.md', blocksMD(s, shown.blocks, rest), s + ' ' + shown.from);
			if (shown.from === 'approved') ph.approved = { $order: names, $files: true, $keep: keep };
		});

		// images held as data go to images/; online ones stay as their url
		(sk.materials || []).forEach(function(m) {
			(m.images || []).forEach(function(im) {
				['url', 'thumb'].forEach(function(f) {
					var d = fromDataURI(im[f]);
					if (!d) return;
					var base = (im.name || 'image').replace(/[\/\\]/g, '_'), ext = EXT[d.type];
					var name = ext && new RegExp('\\.' + ext + '$', 'i').test(base) ? base : base + '.' + (ext || 'bin');
					var p = 'images/' + m.id + '/' + (f === 'thumb' ? '.thumbs/' : '') + name;
					put(p, d.bytes, 'material ' + m.id + ' ' + f);
					im[f] = { $file: p, type: d.type };
				});
			});
		});

		// the word list, a large plain file that seldom changes
		var wl = sk.wordList && fromDataURI(sk.wordList.url);
		if (wl) { put('wordlist.tsv', wl.bytes, 'word list'); sk.wordList.url = { $file: 'wordlist.tsv', type: wl.type }; }

		// the editors, apart from the machine file so that two people's changes to them can be merged
		if (sk.team) { put('team.json', json(E.cleanTeam(sk.team)), 'team'); delete sk.team; }

		var ed = null;
		try { ed = edition(project); } catch (e) {}
		if (ed && /<include|<div|<text/.test(ed)) put('edition.xml', ed, 'generated');
		put('README.md', README, 'generated');

		files['thread3.json'] = json({
			thread3Store: FORMAT,
			written: opts.at || new Date().toISOString(),
			writer: opts.writer || 'THREAD3',
			projectId: project.id,
			title: (project.item && (project.item.title || [project.item.witness, project.item.section].filter(Boolean).join(', '))) || '',
			files: manifest,
			project: sk
		});
		return files;
	}

	/* ---- folder -> project ---------------------------------------------- */

	function text(files, p) {
		var v = files[p];
		if (v == null) throw new Error('missing file: ' + p);
		return typeof v === 'string' ? v : new TextDecoder().decode(v);
	}
	function bytes(files, p) {
		var v = files[p];
		if (v == null) throw new Error('missing file: ' + p);
		return typeof v === 'string' ? utf8(v) : v;
	}
	function readMeta(files) {
		var meta;
		try { meta = JSON.parse(text(files, 'thread3.json')); } catch (e) { throw new Error('not a THREAD3 project folder: ' + e.message); }
		if (!meta || typeof meta.thread3Store !== 'number') throw new Error('not a THREAD3 project folder (no thread3Store in thread3.json)');
		if (Math.floor(meta.thread3Store) > FORMAT)
			throw new Error('this folder was written in project format ' + meta.thread3Store + '; this THREAD3 reads format ' + FORMAT + ' or older. Update THREAD3.');
		return meta;
	}
	// a phase's blocks as the folder now has them
	function folderBlocks(files, s, order) {
		var b = {}, md = 'phases/' + s + '.md', xml = 'phases/' + s + '.xml';
		if (files[md] != null) { var r = readBlocksMD(text(files, md)); Object.assign(b, r.blocks); order = order || ['WORK'].concat(r.order); }
		if (files[xml] != null) b.WORK = unwrapXML(text(files, xml));
		var out = {};
		(order || Object.keys(b)).forEach(function(k) { if (k in b) out[k] = b[k]; });
		Object.keys(b).forEach(function(k) { if (!(k in out)) out[k] = b[k]; });
		return out;
	}

	function fromFolder(files) {
		var meta = readMeta(files), p = clone(meta.project);
		STAGES.forEach(function(s) {
			var ph = p.phases[s];
			if (!ph) return;
			ph.cycles = (ph.cycles || []).map(function(ref) {
				if (!ref || !ref.$dir) return ref;
				var c = JSON.parse(text(files, ref.$dir + 'run.json'));
				// key order as written: prompt and response go back where cycles keep them
				if (ref.prompt) c.prompt = text(files, ref.$dir + 'prompt.md');
				if (ref.response) c.response = text(files, ref.$dir + 'reply.md');
				return c;
			});
			if (ph.approved && ph.approved.$files) {
				var keep = ph.approved.$keep || {}, got = folderBlocks(files, s, ph.approved.$order), ap = {};
				ph.approved.$order.forEach(function(k) { if (k in keep) ap[k] = keep[k]; else if (k in got) ap[k] = got[k]; });
				ph.approved = ap;
			}
		});
		if (files['team.json'] != null) { try { p.team = E.cleanTeam(JSON.parse(text(files, 'team.json'))); } catch (e) { p.team = []; } }
		if (p.wordList && p.wordList.url && p.wordList.url.$file) p.wordList.url = toDataURI(p.wordList.url.type, bytes(files, p.wordList.url.$file));
		(p.materials || []).forEach(function(m) {
			(m.images || []).forEach(function(im) {
				['url', 'thumb'].forEach(function(f) {
					if (im[f] && im[f].$file) im[f] = toDataURI(im[f].type, bytes(files, im[f].$file));
				});
			});
		});
		return p;
	}

	/* ---- what a person changed ------------------------------------------ */

	/*
		Compares the folder with the record of what THREAD3 wrote (thread3.json
		files). Returns
		  edits:    [{stage, paths, blocks, base, before}]  phases/ files changed by hand,
		            with the phase's blocks as the folder now has them;
		  invalid:  [{path, error}]   edited XML that is not well-formed (never applied);
		  tampered: [path]            machine, history or image files that changed;
		  conflicts:[stage]           edited phases THREAD3 has also changed since writing.
		The project is the one open in THREAD3, to tell a conflict from an edit.
	*/
	function folderChanges(project, files) {
		var meta = readMeta(files), man = meta.files || {}, out = { edits: [], invalid: [], tampered: [], conflicts: [], written: meta.written };
		var changed = Object.keys(files).filter(function(p) {
			return p !== 'thread3.json' && (!man[p] || man[p].sha256 !== sha256(files[p]));
		}).concat(Object.keys(man).filter(function(p) { return files[p] == null; })).sort();
		var byStage = {};
		changed.forEach(function(p) {
			var m = /^phases\/(\w+)\.(xml|md)$/.exec(p);
			if (m && STAGES.indexOf(m[1]) >= 0) (byStage[m[1]] = byStage[m[1]] || []).push(p);
			else if (p === 'team.json' && files[p] != null) {
				// base: my own list, when it is still what was written; otherwise unknown, and nobody is removed
				var mine = project.team ? json(E.cleanTeam(project.team)) : null, theirs = null;
				try { theirs = JSON.parse(text(files, p)); if (!Array.isArray(theirs)) throw new Error('not a list of editors'); } catch (e) { out.invalid.push({ path: p, error: e.message }); }
				if (theirs) out.team = { theirs: E.cleanTeam(theirs), base: mine === null || (man[p] && man[p].sha256 === sha256(mine)) ? project.team || [] : null };
			}
			else if (!/^(README\.md|edition\.xml|corpus\.json)$/.test(p)) out.tampered.push(p);
		});
		Object.keys(byStage).sort(function(a, b) { return STAGES.indexOf(a) - STAGES.indexOf(b); }).forEach(function(s) {
			var paths = byStage[s], blocks, bad = false;
			paths.forEach(function(p) {
				if (files[p] == null) { out.invalid.push({ path: p, error: 'the file was deleted' }); bad = true; return; }
				if (/\.xml$/.test(p)) {
					var src = text(files, p), err = checkXML(src.replace(/^\s*<\?xml[^>]*\?>\s*/, ''), true);
					if (err) { out.invalid.push({ path: p, error: err }); bad = true; return; }
					try { unwrapXML(src); } catch (e) { out.invalid.push({ path: p, error: e.message }); bad = true; }
				}
			});
			if (bad) return;
			var ph = project.phases[s], shown = shownBlocks(ph), sk = meta.project.phases[s] || {};
			blocks = folderBlocks(files, s, sk.approved && sk.approved.$order);
			// what the folder was written from, as recorded, against the phase now
			var from = (man[paths[0]] && man[paths[0]].from) || '', wasCycles = (sk.cycles || []).length;
			var conflict = (ph.cycles || []).length !== wasCycles || (sk.approvedAt || null) !== (ph.approvedAt || null) || sk.status !== ph.status;
			if (conflict) out.conflicts.push(s);
			out.edits.push({ stage: s, paths: paths, blocks: blocks, before: shown ? shown.blocks : {}, from: from, conflict: conflict });
		});
		return out;
	}

	/*
		Records accepted edits: each becomes a new cycle by its author, made in
		the repo, and its phase reopens for approval (so later approved phases
		go stale). opts: { by, commit, stages: [only these], at }.
		Conflicting edits are left alone unless opts.force names their stage.
	*/
	function applyFolderEdits(project, changes, opts) {
		opts = opts || {};
		var done = [];
		(changes.edits || []).forEach(function(ed) {
			if (opts.stages && opts.stages.indexOf(ed.stage) < 0) return;
			if (ed.conflict && !(opts.force && opts.force.indexOf(ed.stage) >= 0)) return;
			var at = opts.at || new Date().toISOString();
			reopen(project, ed.stage);
			importPhase(project, {
				thread3Phase: 1, at: at, by: opts.by || '', stage: ed.stage, status: 'active', approved: null,
				note: 'Edited in the repo: ' + ed.paths.join(', ') + (opts.commit ? ' (' + opts.commit + ')' : ''),
				cycle: { guidance: '', started: at, blocks: clone(ed.blocks), curated: clone(ed.blocks), source: 'repo', paths: ed.paths.slice(), commit: opts.commit || '' }
			}, { mode: 'curate' });
			done.push(ed.stage);
		});
		return done;
	}

	/*
		The folder as one .zip (stored, no compression), and a .zip read back —
		stored or deflated, so GitHub's "Download ZIP" of the repo reads too.
		A single top folder (GitHub's "repo-main/") is stripped.
	*/
	var CRC = (function() { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
	function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
	var ZTEXT = /\.(xml|md|json|txt|csv)$/i;
	function folderZip(project, opts) {
		var files = toFolder(project, opts), chunks = [], central = [], off = 0, names = Object.keys(files).sort();
		function u16(v) { return [v & 255, (v >>> 8) & 255]; }
		function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
		names.forEach(function(k) {
			var name = new TextEncoder().encode(k), d = files[k], data = typeof d === 'string' ? new TextEncoder().encode(d) : d, crc = crc32(data);
			var common = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x5C21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
			var local = new Uint8Array([0x50, 0x4B, 0x03, 0x04].concat(common));
			chunks.push(local, name, data);
			central.push(new Uint8Array([0x50, 0x4B, 0x01, 0x02].concat(u16(20), common, u16(0), u16(0), u16(0), u32(0), u32(off))), name);
			off += local.length + name.length + data.length;
		});
		var cd = central.reduce(function(a, c) { return a + c.length; }, 0);
		var all = chunks.concat(central, [new Uint8Array([0x50, 0x4B, 0x05, 0x06].concat(u16(0), u16(0), u16(names.length), u16(names.length), u32(cd), u32(off), u16(0)))]);
		var out = new Uint8Array(all.reduce(function(a, c) { return a + c.length; }, 0)), at = 0;
		all.forEach(function(c) { out.set(c, at); at += c.length; });
		return out;
	}
	function inflate(data) {
		if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('this browser cannot read compressed zips'));
		var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
		w.write(data); w.close();
		return new Response(ds.readable).arrayBuffer().then(function(b) { return new Uint8Array(b); });
	}
	function unzipFolder(bytes) {
		var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
		var e = -1;
		for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054B50) { e = i; break; }
		if (e < 0) return Promise.reject(new Error('not a zip file'));
		var n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), entries = [], dec = new TextDecoder();
		for (var k = 0; k < n; k++) {
			if (v.getUint32(p, true) !== 0x02014B50) return Promise.reject(new Error('the zip is damaged'));
			var method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
			var name = dec.decode(b.subarray(p + 46, p + 46 + nl));
			var start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
			if (!/\/$/.test(name)) entries.push({ name: name, method: method, data: b.subarray(start, start + size) });
			p += 46 + nl + xl + cl;
		}
		var meta = entries.filter(function(x) { return /(^|\/)thread3\.json$/.test(x.name); }).sort(function(a, c) { return a.name.length - c.name.length; })[0];
		if (!meta) return Promise.reject(new Error('the zip holds no thread3.json: not a THREAD3 project folder'));
		var pre = meta.name.slice(0, meta.name.length - 'thread3.json'.length), out = {};
		return Promise.all(entries.filter(function(x) { return x.name.indexOf(pre) === 0; }).map(function(x) {
			var rel = x.name.slice(pre.length);
			if (rel.split('/').some(function(seg) { return seg[0] === '.' && seg !== '.thumbs'; })) return null;
			return (x.method === 0 ? Promise.resolve(x.data.slice()) : x.method === 8 ? inflate(x.data) : Promise.reject(new Error(rel + ': unsupported compression')))
				.then(function(d) { out[rel] = ZTEXT.test(rel) ? dec.decode(d) : d; });
		})).then(function() { return out; });
	}

	/* M0: image bytes kept apart from the project at rest. blobsOut walks a
	   project and swaps each large data: URI for {$blob: sha256, type}; it
	   returns {project, blobs: {sha: dataURI}} and leaves p untouched.
	   blobsIn(p, blobs) puts them back (a missing blob stays a ref and is
	   listed in .missing). Small data URIs stay inline. */
	var BLOB_MIN = 1024, shaCache = new Map();
	function blobsOut(p) {
		var blobs = {};
		function walk(v) {
			if (typeof v === 'string') {
				if (v.length >= BLOB_MIN && v.slice(0, 5) === 'data:') {
					var sha = shaCache.get(v);
					if (!sha) { if (shaCache.size > 2000) shaCache.clear(); sha = sha256(v); shaCache.set(v, sha); }
					blobs[sha] = v;
					return { $blob: sha, type: (/^data:([^;,]*)/.exec(v) || [])[1] || '' };
				}
				return v;
			}
			if (Array.isArray(v)) return v.map(walk);
			if (v && typeof v === 'object' && !(v instanceof Uint8Array)) {
				var o = {}; Object.keys(v).forEach(function(k) { o[k] = walk(v[k]); }); return o;
			}
			return v;
		}
		return { project: walk(p), blobs: blobs };
	}
	function isRef(v) { return v && typeof v === 'object' && typeof v.$blob === 'string' && Object.keys(v).every(function(k) { return k === '$blob' || k === 'type'; }); }
	function blobRefs(p) {
		var out = [];
		(function walk(v) {
			if (isRef(v)) out.push(v.$blob);
			else if (Array.isArray(v)) v.forEach(walk);
			else if (v && typeof v === 'object') Object.keys(v).forEach(function(k) { walk(v[k]); });
		})(p);
		return out.filter(function(x, i) { return out.indexOf(x) === i; });
	}
	function blobsIn(p, blobs) {
		var missing = [];
		function walk(v) {
			if (isRef(v)) { if (blobs[v.$blob] != null) return blobs[v.$blob]; missing.push(v.$blob); return v; }
			if (Array.isArray(v)) return v.map(walk);
			if (v && typeof v === 'object' && !(v instanceof Uint8Array)) { var o = {}; Object.keys(v).forEach(function(k) { o[k] = walk(v[k]); }); return o; }
			return v;
		}
		var out = walk(p);
		if (missing.length) Object.defineProperty(out, 'missing', { value: missing, enumerable: false });
		return out;
	}

	E.blobsOut = blobsOut; E.blobsIn = blobsIn; E.blobRefs = blobRefs;
	E.toFolder = toFolder; E.fromFolder = fromFolder; E.folderChanges = folderChanges; E.applyFolderEdits = applyFolderEdits;
	E.sha256 = sha256; E.toDataURI = toDataURI; E.fromDataURI = fromDataURI; E.wrapXML = wrapXML; E.unwrapXML = unwrapXML; E.STORE_FORMAT = FORMAT; E.folderWorkflow = folderWorkflow; E.folderAgents = folderAgents; E.folderZip = folderZip; E.unzipFolder = unzipFolder;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
