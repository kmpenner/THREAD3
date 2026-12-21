/* Guided Edition: storage and the shared state (P, view, busy) and small helpers. Plain global script; load order matters (see index.html). */
/* ===== storage: projects live in their own IndexedDB database ===== */
var Store = (function() {
	// projects hold {$blob: sha256, type} where an image's bytes were; the bytes
	// sit once in 'blobs', keyed by sha (T3ED.blobsOut / blobsIn).
	var dbp = null;
	function db() {
		if (dbp) return dbp;
		dbp = new Promise(function(res, rej) {
			var r = indexedDB.open('thread3-editions', 2);
			r.onupgradeneeded = function() {
				var d = r.result;
				if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
				if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
			};
			r.onsuccess = function() { r.result.onversionchange = function() { r.result.close(); }; res(r.result); };
			r.onerror = function() { rej(r.error); };
			r.onblocked = function() { if (typeof T3 !== 'undefined' && T3.toast) T3.toast('THREAD3 is open in another tab: close it so this one can update its storage.'); };
		});
		return dbp;
	}
	function tx(stores, mode, fn) {
		return db().then(function(d) {
			return new Promise(function(res, rej) {
				var t = d.transaction(stores, mode), out = fn(t);
				t.oncomplete = function() { res(out && out.result !== undefined ? out.result : out); };
				t.onerror = function() { rej(t.error); };
			});
		});
	}
	function toBlob(uri) {
		var m = /^data:([^;,]*)(;base64)?,/.exec(uri), body = uri.slice(m[0].length);
		if (!m[2]) return new Blob([decodeURIComponent(body)], { type: m[1] });
		var t = atob(body), b = new Uint8Array(t.length);
		for (var i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
		return new Blob([b], { type: m[1] });
	}
	function toURI(blob) {
		return new Promise(function(res, rej) { var r = new FileReader(); r.onload = function() { res(r.result); }; r.onerror = function() { rej(r.error); }; r.readAsDataURL(blob); });
	}
	var uriOf = {};   // sha -> data URI already read this session
	function fill(list) {
		var want = {};
		list.forEach(function(p) { T3ED.blobRefs(p).forEach(function(k) { if (!uriOf[k]) want[k] = 1; }); });
		var keys = Object.keys(want);
		var got = keys.length ? tx('blobs', 'readonly', function(t) {
			var s = t.objectStore('blobs'), r = {};
			keys.forEach(function(k) { var q = s.get(k); q.onsuccess = function() { if (q.result) r[k] = q.result; }; });
			return { get result() { return r; } };
		}) : Promise.resolve({});
		return got.then(function(r) {
			return Promise.all(Object.keys(r).map(function(k) { return toURI(r[k]).then(function(u) { uriOf[k] = u; }); }));
		}).then(function() { return list.map(function(p) { return T3ED.blobsIn(p, uriOf); }); });
	}
	function gc() {
		return tx(['projects', 'blobs'], 'readwrite', function(t) {
			var keep = {}, bs = t.objectStore('blobs');
			t.objectStore('projects').getAll().onsuccess = function(e) {
				e.target.result.forEach(function(p) { T3ED.blobRefs(p).forEach(function(k) { keep[k] = 1; }); });
				bs.getAllKeys().onsuccess = function(e2) { e2.target.result.forEach(function(k) { if (!keep[k]) { bs.delete(k); delete uriOf[k]; } }); };
			};
		});
	}
	return {
		all: function() { return tx('projects', 'readonly', function(t) { return t.objectStore('projects').getAll(); }).then(fill); },
		put: function(p) {
			p.updated = new Date().toISOString();
			var split = T3ED.blobsOut(p);
			return tx(['projects', 'blobs'], 'readwrite', function(t) {
				var bs = t.objectStore('blobs');
				Object.keys(split.blobs).forEach(function(k) {
					if (uriOf[k]) return;   // already stored (read or written this session)
					uriOf[k] = split.blobs[k];
					var q = bs.getKey(k);
					q.onsuccess = function() { if (q.result === undefined) bs.put(toBlob(split.blobs[k]), k); };
				});
				t.objectStore('projects').put(split.project);
			});
		},
		del: function(id) { return tx('projects', 'readwrite', function(t) { t.objectStore('projects').delete(id); }).then(gc); },
		gc: gc
	};
})();

/* ===== state ===== */
var SKILL = null;
var projects = [];
var P = null;            // the open project
var view = null;         // the phase on screen
var sideTab = 'materials';
var busy = {};           // stage -> AbortController while drafting
var blockMode = {};      // block name -> 'read' | 'xml'
var CUR = 'thread3-edition-current';

var esc = (typeof T3 !== 'undefined' && T3.esc) || function(s) {
	return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
};
function save() { if (P) return Store.put(P).then(function() { Backup.changed(P); Repo.changed(P); }); }
function info(s) { return T3ED.INFO[s]; }
// a phase's place among the phases in this project's scope, from the same list the rail counts (T3ED.progress)
function phaseNo(s) { return T3ED.progress(P).inScope.indexOf(s) + 1; }
// plain text, safe inside a <button>; phaseOf adds the link for the page head
function phaseText(s) {
	var pr = T3ED.progress(P), n = pr.inScope.indexOf(s) + 1;
	return n ? 'Phase ' + n + ' of ' + pr.total : 'Off in this scope';
}
function scopeLink(label) { return '<a href="#" data-tab="project">' + (label || 'Edit scope') + ' →</a>'; }
function phaseOf(s) {
	var n = T3ED.progress(P).inScope.indexOf(s) + 1;
	return n ? phaseText(s) : phaseText(s) + ' · ' + scopeLink();
}
// the editor chose to work without AI: no model is offered anywhere in this project
function aiOff() { return !!(P && P.noAI); }
function lastCycle(s) { var c = P.phases[s].cycles; return c[c.length - 1] || null; }

// guide | drafting | manual | curate | approved | skipped | pending
function mode(s) {
	var ph = P.phases[s];
	if (busy[s]) return 'drafting';
	if (typeof Autopilot !== 'undefined' && Autopilot.lockFor && Autopilot.lockFor(s)) return 'drafting';
	if (ph.status === 'approved') return 'approved';
	if (ph.status === 'skipped') return 'skipped';
	if (ph.status === 'pending') return 'pending';
	var c = lastCycle(s);
	if (!c || c.redrafted) return 'guide';
	if (c.manual && !c.response) return 'manual';
	if (!c.response) return 'guide';
	return 'curate';
}
