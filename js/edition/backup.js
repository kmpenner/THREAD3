/*
	edition/backup.js - additive, human-readable full-library backup & restore.
	Inspired by proclus381/folio's backup.js: exports library.json alongside
	readable projects/<slug>/thread3.json entries, and restoring is strictly
	additive (never removes or silently clobbers existing local projects).
*/
(function(E) {
	'use strict';

	var VERSION = 1;

	function slugOf(p) {
		var raw = ((p && p.item && (p.item.title || p.item.witness)) || (p && p.id) || 'project');
		return String(raw).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'project';
	}

	function buildBackupFiles(projects, settings, opts) {
		opts = opts || {};
		var list = Array.isArray(projects) ? projects : [];
		var files = [];
		var meta = [];
		var used = {};
		list.forEach(function(p) {
			if (!p) return;
			var base = slugOf(p);
			var slug = base;
			for (var k = 2; used[slug.toLowerCase()]; k++) slug = base + '-' + k;
			used[slug.toLowerCase()] = true;
			var path = 'projects/' + slug + '/thread3.json';
			files.push({ name: path, content: JSON.stringify(p, null, 2) });
			meta.push({
				id: p.id || slug,
				slug: slug,
				file: path,
				title: (p.item && p.item.title) || '',
				witness: (p.item && p.item.witness) || '',
				section: (p.item && p.item.section) || ''
			});
		});
		var manifest = {
			version: VERSION,
			created: opts.created || new Date().toISOString(),
			projects: meta,
			settings: settings && typeof settings === 'object' ? settings : {}
		};
		files.unshift({ name: 'library.json', content: JSON.stringify(manifest, null, 2) });
		return { manifest: manifest, files: files };
	}

	// Strictly additive merge: existing local projects are never removed or overwritten.
	function mergeBackup(existing, incoming) {
		var base = Array.isArray(existing) ? existing.slice() : [];
		var byId = {};
		base.forEach(function(p) { if (p && p.id) byId[p.id] = p; });
		var added = [], skipped = [];
		(Array.isArray(incoming) ? incoming : []).forEach(function(p) {
			if (!p) return;
			if (p.id && byId[p.id]) {
				skipped.push(p.id);
				return;
			}
			base.push(p);
			if (p.id) byId[p.id] = p;
			added.push(p.id || slugOf(p));
		});
		return { projects: base, added: added, skipped: skipped };
	}

	E.buildBackupFiles = buildBackupFiles;
	E.mergeBackup = mergeBackup;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
