/*
	modules/edition/js/finder.js - minimal jump-back button and floating match bar.
	Inspired by proclus381/folio's #finder and rb-back navigation stack.
*/
(function() {
	'use strict';

	var stack = [];
	var matches = [];
	var idx = -1;
	var bar = null, backBtn = null, labelEl = null;

	function captureLocus(label) {
		var ta = document.activeElement && document.activeElement.tagName === 'TEXTAREA' ? document.activeElement : null;
		return {
			label: label || 'previous locus',
			scrollY: window.scrollY || 0,
			target: ta,
			start: ta ? ta.selectionStart : null,
			end: ta ? ta.selectionEnd : null
		};
	}

	function pushJump(label) {
		stack.push(captureLocus(label));
		if (stack.length > 20) stack.shift();
		renderBack();
	}

	function goBack() {
		var prev = stack.pop();
		if (!prev) return;
		if (prev.target && document.body.contains(prev.target) && prev.start != null) {
			prev.target.focus();
			try { prev.target.setSelectionRange(prev.start, prev.end); } catch (e) {}
		}
		window.scrollTo({ top: prev.scrollY, behavior: 'smooth' });
		renderBack();
	}

	function ensureBar() {
		if (bar) return bar;
		bar = document.createElement('div');
		bar.id = 't3-finder';
		bar.setAttribute('role', 'group');
		bar.setAttribute('aria-label', 'Jump and match navigation');
		bar.style.cssText = [
			'position:fixed',
			'left:50%',
			'bottom:14px',
			'transform:translateX(-50%)',
			'z-index:9997',
			'display:none',
			'align-items:center',
			'gap:6px',
			'padding:6px 10px',
			'border-radius:999px',
			'border:1px solid var(--t3-border, #ccc)',
			'background:var(--t3-surface, #fff)',
			'color:var(--t3-ink, #222)',
			'font:500 12px/1.2 system-ui, sans-serif',
			'box-shadow:0 4px 16px rgba(0,0,0,0.16)'
		].join(';');

		backBtn = document.createElement('button');
		backBtn.type = 'button';
		backBtn.textContent = '← Back';
		backBtn.style.cssText = 'border:none;background:none;color:inherit;font-weight:600;cursor:pointer;padding:2px 6px;';
		backBtn.addEventListener('click', goBack);

		var prevBtn = document.createElement('button');
		prevBtn.type = 'button';
		prevBtn.textContent = '‹';
		prevBtn.title = 'Previous match (Shift+Enter)';
		prevBtn.style.cssText = 'border:none;background:none;color:inherit;font-size:15px;cursor:pointer;padding:0 5px;';
		prevBtn.addEventListener('click', function() { step(-1); });

		labelEl = document.createElement('span');
		labelEl.id = 't3-finder-label';
		labelEl.style.cssText = 'min-width:48px;text-align:center;';

		var nextBtn = document.createElement('button');
		nextBtn.type = 'button';
		nextBtn.textContent = '›';
		nextBtn.title = 'Next match (Enter)';
		nextBtn.style.cssText = 'border:none;background:none;color:inherit;font-size:15px;cursor:pointer;padding:0 5px;';
		nextBtn.addEventListener('click', function() { step(1); });

		var closeBtn = document.createElement('button');
		closeBtn.type = 'button';
		closeBtn.textContent = '×';
		closeBtn.title = 'Close (Esc)';
		closeBtn.style.cssText = 'border:none;background:none;color:inherit;font-size:14px;cursor:pointer;padding:0 5px;';
		closeBtn.addEventListener('click', clear);

		bar.appendChild(backBtn);
		bar.appendChild(prevBtn);
		bar.appendChild(labelEl);
		bar.appendChild(nextBtn);
		bar.appendChild(closeBtn);
		document.body.appendChild(bar);
		return bar;
	}

	function renderBack() {
		ensureBar();
		var hasBack = stack.length > 0;
		var hasMatches = matches.length > 0;
		backBtn.style.display = hasBack ? 'inline-block' : 'none';
		if (hasBack) {
			var top = stack[stack.length - 1];
			backBtn.textContent = '← Back';
			backBtn.title = 'Return to ' + (top.label || 'previous locus');
		}
		labelEl.textContent = hasMatches ? (idx + 1) + ' / ' + matches.length : '';
		bar.style.display = (hasBack || hasMatches) ? 'flex' : 'none';
	}

	function setMatches(list, initialIndex) {
		matches = Array.isArray(list) ? list : [];
		idx = matches.length ? Math.max(0, Math.min(matches.length - 1, initialIndex || 0)) : -1;
		renderBack();
	}

	function step(delta) {
		if (!matches.length) return null;
		idx = (idx + delta + matches.length) % matches.length;
		var m = matches[idx];
		if (m && typeof m.scrollIntoView === 'function') m.scrollIntoView({ behavior: 'smooth', block: 'center' });
		else if (m && typeof m.focus === 'function') m.focus();
		renderBack();
		return m;
	}

	function clear() {
		matches = [];
		idx = -1;
		stack = [];
		renderBack();
	}

	// Automatically record previous locus when clicking a check "at" jump link
	document.addEventListener('click', function(e) {
		var a = e.target && e.target.closest ? e.target.closest('.at a, .chk-at, [data-find]') : null;
		if (a) pushJump('check list');
	}, true);

	document.addEventListener('keydown', function(e) {
		if (!bar || bar.style.display === 'none') return;
		if (e.key === 'Escape') clear();
	});

	window.T3FINDER = {
		pushJump: pushJump,
		goBack: goBack,
		setMatches: setMatches,
		step: step,
		clear: clear,
		depth: function() { return stack.length; }
	};
})();
