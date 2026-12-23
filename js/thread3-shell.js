/*
	thread3-shell.js - the frame every THREAD3 page shares.

	One script tag (after vmr-db.js) gives a page:
	  - the shared stylesheet, css/thread3.css;
	  - the top bar: brand, navigation between the modules, a live count of the
	    manuscripts in this browser, and a light/dark switch;
	  - first-visit seeding: a browser whose database has never held anything
	    is given the demo dataset, so someone following a link to the public
	    site sees a working tool rather than empty pickers.

	Seeding happens once per browser (a localStorage flag), never over existing
	data, and never again after the user has emptied the database themselves.

	Nothing here touches a module's own markup or scripts: the bar is
	prepended to <body>, and the stylesheet's base rules have zero specificity.
	Pages that want the legacy-markup restyle add class "t3-legacy" to <body>.
*/

var T3 = (function() {

	var script = document.currentScript;
	var root = script ? script.src.replace(/js\/thread3-shell\.js(\?.*)?$/, '') : '../../';

	var THEME_KEY = 't3-theme';
	var SEEDED_KEY = 't3-autoseeded';

	// --- theme, applied before first paint to avoid a flash ---------------
	/*
		Three levels, each narrower than the last:
		- site: SITE_THEME below, or a page's <meta name="t3-theme" content="sepia">;
		- user: the choice in the bar's picker, kept per device in localStorage;
		- project: an edition may set its accent colour and text font
		  (T3THEME.project), but never the palette, so it cannot override a
		  reader's dark or high-contrast choice; under high contrast it is ignored.
		'auto' follows the operating system's light/dark setting.
	*/
	var SITE_THEME = 'auto';
	var THEMES = [['auto', 'Match system'], ['light', 'Light'], ['dark', 'Dark'], ['sepia', 'Sepia'], ['contrast', 'High contrast']];
	var known = function(t) { return THEMES.some(function(x) { return x[0] === t; }); };
	var meta = document.querySelector('meta[name="t3-theme"]');
	var siteTheme = meta && known(meta.content) ? meta.content : SITE_THEME;
	var stored = null;
	try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
	if (!known(stored)) stored = null;
	var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
	var projectLook = null;
	function choice() { return stored || siteTheme; }
	function resolve(t) { return t === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : t; }
	var LOOK_VARS = ['--t3-accent', '--t3-link', '--t3-accent-soft', '--t3-serif'];
	function applyTheme() {
		var root = document.documentElement, t = resolve(choice());
		root.setAttribute('data-theme', t);
		LOOK_VARS.forEach(function(v) { root.style.removeProperty(v); });
		var lk = projectLook;
		if (lk && t !== 'contrast') {
			if (lk.accent && /^#[0-9a-f]{6}$/i.test(lk.accent)) {
				// on a dark palette the accent is lifted toward white so it still reads
				var a = t === 'dark' ? 'color-mix(in srgb, ' + lk.accent + ' 60%, #fff)' : lk.accent;
				root.style.setProperty('--t3-accent', a);
				root.style.setProperty('--t3-link', a);
				root.style.setProperty('--t3-accent-soft', 'color-mix(in srgb, ' + a + ' 16%, var(--t3-surface))');
			}
			if (lk.font) root.style.setProperty('--t3-serif', String(lk.font).replace(/[;{}<]/g, ''));
		}
		document.dispatchEvent(new CustomEvent('t3-theme', { detail: { theme: t, choice: choice() } }));
	}
	applyTheme();
	if (mq && mq.addEventListener) mq.addEventListener('change', function() { if (choice() === 'auto') applyTheme(); });
	window.T3THEME = {
		themes: THEMES.map(function(x) { return { id: x[0], label: x[1] }; }),
		site: function() { return siteTheme; },
		choice: choice,
		current: function() { return resolve(choice()); },
		// set the user's choice; null or 'auto' with no site default goes back to following the site
		set: function(t) {
			stored = known(t) ? t : null;
			try { stored ? localStorage.setItem(THEME_KEY, stored) : localStorage.removeItem(THEME_KEY); } catch (e) {}
			applyTheme();
		},
		// a project's look: { accent: '#rrggbb', font: 'css font list' }, or null to clear
		project: function(look) { projectLook = look && (look.accent || look.font) ? { accent: look.accent || '', font: look.font || '' } : null; applyTheme(); }
	};

	var link = document.createElement('link');
	link.rel = 'stylesheet';
	link.href = root + 'css/thread3.css';
	document.head.appendChild(link);

	// --- icons (inline so the site needs no icon font) ---------------------
	function icon(paths) {
		return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
			+ 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
	}
	var ICONS = {
		edition: icon('<path d="M12 3l2.2 4.6 5 .7-3.6 3.5.9 5L12 14.5 7.5 16.8l.9-5L4.8 8.3l5-.7z"/><path d="M5 21h14"/>'),
		home: icon('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),
		workspace: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>'),
		collate: icon('<path d="M4 6h16M4 12h10M4 18h13"/><circle cx="18" cy="12" r="2"/>'),
		catalog: icon('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>'),
		edit: icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>'),
		details: icon('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'),
		institution: icon('<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>'),
		sun: icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
		moon: icon('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>')
	};

	// the mark: a quire of leaves bound by a thread
	var LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true">'
		+ '<rect x="5" y="4" width="22" height="24" rx="3" fill="var(--t3-accent)"/>'
		+ '<rect x="8" y="7" width="16" height="18" rx="1.5" fill="var(--t3-surface)"/>'
		+ '<path d="M11 11h10M11 14.5h10M11 18h7" stroke="var(--t3-ink-faint)" stroke-width="1.4" stroke-linecap="round"/>'
		+ '<path d="M16 2c-2 6 2 10 0 16s2 10 0 12" stroke="var(--t3-gold)" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
		+ '</svg>';

	// the Edition is the whole site; the library pages are reached from within it
	var NAV = [
		{ id: 'edition',     href: 'modules/edition/index.html',          label: 'Edition',      icon: 'edition' },
	];

	function currentModule() {
		var m = location.pathname.match(/modules\/([^\/]+)\//);
		return m ? m[1] : 'home';
	}

	function buildBar() {
		var here = currentModule();
		var nav = NAV.map(function(n) {
			if (n.group) return '<span class="t3-navgroup">' + n.group + '</span>';
			var on = n.id === here || (n.also && n.also.indexOf(here) >= 0);
			return '<a href="' + root + n.href + '"' + (on ? ' aria-current="page"' : '') + ' title="' + (n.title || n.label) + '">'
				+ ICONS[n.icon] + '<span>' + n.label + '</span></a>';
		}).join('');

		var bar = document.createElement('header');
		bar.className = 't3-bar';
		bar.innerHTML =
			'<a class="t3-brand" href="' + root + 'modules/edition/index.html">' + LOGO
				+ '<span>THREAD<span style="color:var(--t3-accent)">3</span></span>'
				+ '<small>digital editions platform</small></a>'
			+ '<nav class="t3-nav" aria-label="Modules">' + nav + '</nav>'
			+ '<div class="t3-tools">'
				+ '<span class="t3-pill empty" id="t3-count"><i></i><span>…</span></span>'
				+ '<label class="t3-theme-pick" title="Theme (this device)"><span aria-hidden="true"></span><select id="t3-theme" aria-label="Theme">'
					+ THEMES.map(function(x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></label>'
			+ '</div>';
		document.body.insertBefore(bar, document.body.firstChild);
		// pull the bar flush to the edges whatever padding the page's own body has
		if (!document.body.classList.contains('t3-legacy')) {
			var cs = getComputedStyle(document.body);
			bar.style.margin = '-' + cs.paddingTop + ' -' + cs.paddingRight + ' ' + cs.paddingTop + ' -' + cs.paddingLeft;
		}

		var pick = bar.querySelector('#t3-theme'), glyph = bar.querySelector('.t3-theme-pick span');
		function paintThemePick() {
			pick.value = choice();
			glyph.innerHTML = T3THEME.current() === 'dark' ? ICONS.moon : ICONS.sun;
		}
		pick.addEventListener('change', function() { T3THEME.set(pick.value === siteTheme ? null : pick.value); });
		document.addEventListener('t3-theme', paintThemePick);
		paintThemePick();
	}

	/*
		The per-manuscript record pages (details, features, page indexing,
		shelf holdings) each take ?docID=. A tab strip ties them together and
		carries the manuscript across, with a picker to switch manuscripts.
	*/
	var RECORD_TABS = [
		{ id: 'documentdetails', label: 'Details' },
		{ id: 'features', label: 'Features' },
		{ id: 'indexing', label: 'Page indexing' },
		{ id: 'shelfinstance', label: 'Shelf holdings' },
		{ id: 'institution', label: 'Institutions' }
	];

	function buildRecordTabs() {
		var here = currentModule();
		if (!RECORD_TABS.some(function(t) { return t.id === here; })) return;
		var params = new URLSearchParams(location.search);
		var docID = params.get('docID') || '20001';
		var tabs = document.createElement('div');
		tabs.className = 't3-tabs';
		tabs.innerHTML = '<span class="ms" id="t3-ms">&nbsp;</span>'
			+ RECORD_TABS.map(function(t) {
				return '<a href="' + root + 'modules/' + t.id + '/index.html?docID=' + encodeURIComponent(docID) + '"'
					+ (t.id === here ? ' aria-current="page"' : '') + '>' + t.label + '</a>';
			}).join('')
			+ '<a href="' + root + 'modules/workspace/index.html?docID=' + encodeURIComponent(docID) + '">Open in page viewer &rarr;</a>'
			+ '<select id="t3-ms-pick" aria-label="Switch manuscript"></select>';
		var bar = document.querySelector('.t3-bar');
		bar.parentNode.insertBefore(tabs, bar.nextSibling);
		if (typeof VMRDB === 'undefined') return;
		VMRDB.getAll('DOCUMENT').then(function(docs) {
			docs.sort(function(a, b) { return a.DOCUMENTID - b.DOCUMENTID; });
			if (!params.get('docID') && docs.length && !docs.some(function(d) { return String(d.DOCUMENTID) === String(docID); })) {
				docID = String(docs[0].DOCUMENTID);
				var links = tabs.querySelectorAll('a');
				RECORD_TABS.forEach(function(t, i) { if (links[i]) links[i].href = root + 'modules/' + t.id + '/index.html?docID=' + encodeURIComponent(docID); });
				if (links[RECORD_TABS.length]) links[RECORD_TABS.length].href = root + 'modules/workspace/index.html?docID=' + encodeURIComponent(docID);
			}
			var pick = tabs.querySelector('#t3-ms-pick');
			docs.forEach(function(d) {
				var o = document.createElement('option');
				o.value = d.DOCUMENTID;
				o.textContent = (d.GANUMBER || d.DOCUMENTID) + '  (' + d.DOCUMENTID + ')';
				if (String(d.DOCUMENTID) === String(docID)) {
					o.selected = true;
					tabs.querySelector('#t3-ms').innerHTML = '';
					tabs.querySelector('#t3-ms').append(d.GANUMBER || d.DOCUMENTID);
					var sm = document.createElement('small');
					sm.textContent = 'Doc ' + d.DOCUMENTID;
					tabs.querySelector('#t3-ms').append(sm);
				}
				pick.appendChild(o);
			});
			pick.addEventListener('change', function() {
				params.set('docID', pick.value);
				params.delete('pageID');
				location.search = params.toString();
			});
		}).catch(function() {});
	}

	function updateCount() {
		if (typeof VMRDB === 'undefined') return Promise.resolve();
		return VMRDB.count('DOCUMENT').then(function(n) {
			var pill = document.getElementById('t3-count');
			if (!pill) return;
			pill.classList.toggle('empty', !n);
			pill.querySelector('span').textContent = n
				? n + ' manuscript' + (n === 1 ? '' : 's') + ' in this browser'
				: 'no data loaded';
		}).catch(function() {});
	}

	function toast(msg, ms) {
		var t = document.createElement('div');
		t.className = 't3-toast';
		t.textContent = msg;
		document.body.appendChild(t);
		requestAnimationFrame(function() { t.classList.add('show'); });
		setTimeout(function() {
			t.classList.remove('show');
			setTimeout(function() { t.remove(); }, 300);
		}, ms || 2600);
	}

	function openDialog(title, bodyEl, buildButtons) {
		return new Promise(function(resolve) {
			var dlg = document.createElement('dialog');
			dlg.className = 't3-dialog';
			if (title) {
				var h = document.createElement('h3');
				h.textContent = title;
				dlg.appendChild(h);
			}
			dlg.appendChild(bodyEl);
			var acts = document.createElement('div');
			acts.className = 't3-dialog-acts';
			dlg.appendChild(acts);
			var done = false;
			function finish(val) {
				if (done) return;
				done = true;
				try { if (dlg.open) dlg.close(); } catch (e) {}
				dlg.remove();
				resolve(val);
			}
			buildButtons(acts, finish, dlg);
			dlg.addEventListener('cancel', function(e) { e.preventDefault(); finish(null); });
			dlg.addEventListener('click', function(e) { if (e.target === dlg) finish(null); });
			document.body.appendChild(dlg);
			if (dlg.showModal) dlg.showModal();
			else dlg.setAttribute('open', '');
		});
	}

	function confirmDialog(msg, opts) {
		opts = opts || {};
		var p = document.createElement('p');
		p.className = 't3-dialog-msg';
		p.textContent = msg;
		return openDialog(opts.title || 'Confirm', p, function(acts, finish) {
			var cancel = document.createElement('button');
			cancel.type = 'button';
			cancel.textContent = opts.cancelLabel || 'Cancel';
			cancel.addEventListener('click', function() { finish(false); });
			var ok = document.createElement('button');
			ok.type = 'button';
			ok.className = opts.danger ? 'danger' : 'primary';
			ok.textContent = opts.okLabel || 'OK';
			ok.addEventListener('click', function() { finish(true); });
			acts.appendChild(cancel);
			acts.appendChild(ok);
			requestAnimationFrame(function() { (opts.danger ? cancel : ok).focus(); });
		}).then(function(v) { return !!v; });
	}

	function alertDialog(msg, opts) {
		opts = opts || {};
		var p = document.createElement('p');
		p.className = 't3-dialog-msg';
		p.textContent = msg;
		return openDialog(opts.title || 'Notice', p, function(acts, finish) {
			var ok = document.createElement('button');
			ok.type = 'button';
			ok.className = 'primary';
			ok.textContent = opts.okLabel || 'OK';
			ok.addEventListener('click', function() { finish(); });
			acts.appendChild(ok);
			requestAnimationFrame(function() { ok.focus(); });
		});
	}

	function formDialog(title, fields, opts) {
		opts = opts || {};
		var form = document.createElement('form');
		form.className = 't3-dialog-form';
		if (opts.msg) {
			var p = document.createElement('p');
			p.className = 't3-dialog-msg';
			p.textContent = opts.msg;
			form.appendChild(p);
		}
		var inputs = {};
		fields.forEach(function(f, idx) {
			var lab = document.createElement('label');
			lab.textContent = f.label || f.name;
			var inp = document.createElement('input');
			inp.type = f.type || 'text';
			inp.name = f.name;
			inp.value = f.value != null ? String(f.value) : '';
			if (f.placeholder) inp.placeholder = f.placeholder;
			if (Array.isArray(f.list) && f.list.length) {
				var dlId = 't3-dl-' + Date.now() + '-' + idx;
				var dl = document.createElement('datalist');
				dl.id = dlId;
				f.list.forEach(function(opt) {
					var o = document.createElement('option');
					o.value = opt;
					dl.appendChild(o);
				});
				inp.setAttribute('list', dlId);
				lab.appendChild(dl);
			}
			lab.appendChild(inp);
			form.appendChild(lab);
			inputs[f.name] = inp;
		});
		return openDialog(title || '', form, function(acts, finish) {
			function submit() {
				var out = {};
				fields.forEach(function(f) { out[f.name] = inputs[f.name].value; });
				finish(out);
			}
			form.addEventListener('submit', function(e) { e.preventDefault(); submit(); });
			var cancel = document.createElement('button');
			cancel.type = 'button';
			cancel.textContent = opts.cancelLabel || 'Cancel';
			cancel.addEventListener('click', function() { finish(null); });
			var ok = document.createElement('button');
			ok.type = 'button';
			ok.className = 'primary';
			ok.textContent = opts.okLabel || 'Apply';
			ok.addEventListener('click', submit);
			acts.appendChild(cancel);
			acts.appendChild(ok);
			requestAnimationFrame(function() {
				var first = fields[0] && inputs[fields[0].name];
				if (first) { first.focus(); first.select(); }
			});
		});
	}

	function promptDialog(msg, opts) {
		opts = opts || {};
		return formDialog(opts.title || '', [{
			name: 'value', label: msg, value: opts.defaultValue || '',
			placeholder: opts.placeholder || '', list: opts.list
		}], { okLabel: opts.okLabel || 'OK', cancelLabel: opts.cancelLabel || 'Cancel' })
			.then(function(r) { return r ? r.value : null; });
	}

	function modal(title, bodyHTML, opts) {
		opts = opts || {};
		var wrap = document.createElement('div');
		wrap.innerHTML = bodyHTML || '';
		return openDialog(title || '', wrap, function(acts, finish) {
			var close = document.createElement('button');
			close.type = 'button';
			close.className = 'primary';
			close.textContent = opts.closeLabel || 'Close';
			close.addEventListener('click', function() { finish(); });
			acts.appendChild(close);
			requestAnimationFrame(function() { close.focus(); });
		});
	}

	function loadDemo() {
		return fetch(root + 'data/seed/demodata.json')
			.then(function(r) {
				if (!r.ok) throw new Error('HTTP ' + r.status);
				return r.json();
			})
			.then(function(dump) { return VMRDB.importAll(dump); })
			.then(function(n) {
				try { localStorage.setItem(SEEDED_KEY, '1'); } catch (e) {}
				return n;
			});
	}

	/*
		Seed a never-used browser. Module pages query the database as they
		start, before seeding could finish, so they reload once it has; the
		landing page listens for the event instead.
	*/
	function autoSeed() {
		if (typeof VMRDB === 'undefined' || location.protocol === 'file:') return;
		var seeded = null;
		try { seeded = localStorage.getItem(SEEDED_KEY); } catch (e) {}
		if (seeded) return;
		VMRDB.count('DOCUMENT').then(function(n) {
			if (n) {
				try { localStorage.setItem(SEEDED_KEY, '1'); } catch (e) {}
				return;
			}
			return loadDemo().then(function() {
				if (currentModule() !== 'home') { location.reload(); return; }
				updateCount();
				toast('Demo manuscripts loaded — everything stays in this browser.');
				document.dispatchEvent(new CustomEvent('t3:seeded'));
			});
		}).catch(function() {});
	}

	function esc(s) {
		return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function start() {
		document.body.classList.add('t3');
		buildBar();
		buildRecordTabs();
		updateCount();
		autoSeed();
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
	else start();

	return { root: root, esc: esc, toast: toast, confirm: confirmDialog, alert: alertDialog, prompt: promptDialog, formDialog: formDialog, modal: modal, loadDemo: loadDemo, updateCount: updateCount, icons: ICONS };
})();
