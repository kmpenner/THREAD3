/*
	modules/edition/js/loupe.js - true-resolution 2D canvas paleographic loupe.
	Inspired by proclus381/folio's loupe.js, without WebGL: crops directly from
	the <img> naturalWidth/naturalHeight so smudged strokes and ligatures stay
	sharp without zooming the whole folio.
*/
(function() {
	'use strict';

	var KEY = 't3.loupe';
	var enabled = false;
	var zoom = 2.5;
	var radius = 92;
	var canvas, ctx, activeImg = null, btn = null;

	try { enabled = localStorage.getItem(KEY) === '1'; } catch (e) {}

	function ensureCanvas() {
		if (canvas) return canvas;
		canvas = document.createElement('canvas');
		canvas.id = 't3-loupe';
		canvas.width = radius * 2;
		canvas.height = radius * 2;
		canvas.setAttribute('aria-hidden', 'true');
		canvas.style.cssText = [
			'position:fixed',
			'pointer-events:none',
			'z-index:9999',
			'display:none',
			'width:' + (radius * 2) + 'px',
			'height:' + (radius * 2) + 'px',
			'border-radius:50%',
			'border:2px solid var(--t3-gold, #b08d57)',
			'box-shadow:0 8px 28px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.4)',
			'background:#f7f4ec'
		].join(';');
		ctx = canvas.getContext('2d');
		document.body.appendChild(canvas);
		return canvas;
	}

	function isInspectableImg(el) {
		if (!el || el.tagName !== 'IMG') return false;
		if (!el.complete || !el.naturalWidth || !el.naturalHeight) return false;
		if (el.naturalWidth < 200 || el.naturalHeight < 120) return false;
		return true;
	}

	function draw(img, clientX, clientY) {
		ensureCanvas();
		var rect = img.getBoundingClientRect();
		if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
			canvas.style.display = 'none';
			return;
		}
		var rx = (clientX - rect.left) / rect.width;
		var ry = (clientY - rect.top) / rect.height;
		var natX = rx * img.naturalWidth;
		var natY = ry * img.naturalHeight;
		var srcW = (radius * 2) / zoom;
		var srcH = (radius * 2) / zoom;

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.save();
		ctx.beginPath();
		ctx.arc(radius, radius, radius - 1, 0, Math.PI * 2);
		ctx.clip();
		ctx.drawImage(
			img,
			natX - srcW / 2, natY - srcH / 2, srcW, srcH,
			0, 0, canvas.width, canvas.height
		);
		ctx.restore();

		var left = Math.max(8, Math.min(window.innerWidth - radius * 2 - 8, clientX - radius));
		var top = Math.max(8, Math.min(window.innerHeight - radius * 2 - 8, clientY - radius - 18));
		canvas.style.left = left + 'px';
		canvas.style.top = top + 'px';
		canvas.style.display = 'block';
	}

	function hide() {
		if (canvas) canvas.style.display = 'none';
		activeImg = null;
	}

	function setEnabled(on) {
		enabled = !!on;
		try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) {}
		if (btn) {
			btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
			btn.classList.toggle('is-on', enabled);
		}
		if (!enabled) hide();
	}

	function setZoom(z) {
		zoom = z;
		if (btn) btn.title = 'Paleographic loupe (' + zoom + '× — Shift+click to toggle zoom)';
	}

	function mountButton() {
		if (btn && document.body.contains(btn)) return btn;
		btn = document.createElement('button');
		btn.type = 'button';
		btn.id = 't3-loupe-btn';
		btn.textContent = 'Loupe';
		btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
		btn.title = 'Paleographic loupe (' + zoom + '× — Shift+click to toggle zoom)';
		btn.style.cssText = [
			'position:fixed',
			'right:14px',
			'bottom:14px',
			'z-index:9998',
			'padding:6px 12px',
			'border-radius:999px',
			'border:1px solid var(--t3-border, #ccc)',
			'background:var(--t3-surface, #fff)',
			'color:var(--t3-ink, #222)',
			'font:600 12px/1.2 system-ui, sans-serif',
			'cursor:pointer',
			'box-shadow:0 2px 10px rgba(0,0,0,0.12)'
		].join(';');
		btn.addEventListener('click', function(e) {
			if (e.shiftKey) {
				setZoom(zoom >= 3.5 ? 2 : zoom + 0.5);
				if (!enabled) setEnabled(true);
				return;
			}
			setEnabled(!enabled);
		});
		if (enabled) btn.classList.add('is-on');
		document.body.appendChild(btn);
		return btn;
	}

	function onMove(e) {
		if (!enabled) return;
		var pt = e.touches ? e.touches[0] : e;
		if (!pt) return;
		var target = document.elementFromPoint(pt.clientX, pt.clientY);
		if (isInspectableImg(target)) {
			activeImg = target;
			draw(target, pt.clientX, pt.clientY);
		} else {
			hide();
		}
	}

	document.addEventListener('mousemove', onMove, { passive: true });
	document.addEventListener('touchmove', onMove, { passive: true });
	document.addEventListener('mouseleave', hide);
	document.addEventListener('keydown', function(e) {
		if (e.key === 'Escape' && enabled) hide();
		if (e.key === 'Shift' && enabled && activeImg) setZoom(3.5);
	});
	document.addEventListener('keyup', function(e) {
		if (e.key === 'Shift') setZoom(2.5);
	});

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountButton);
	else mountButton();

	window.T3LOUPE = {
		isEnabled: function() { return enabled; },
		setEnabled: setEnabled,
		setZoom: setZoom,
		toggle: function() { setEnabled(!enabled); }
	};
})();
