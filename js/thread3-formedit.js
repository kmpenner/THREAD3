/*
 * thread3-formedit.js - structured curation for the two JSON-heavy phases.
 *
 * Orient's identification and Plan's phase briefs remain JSON in the project
 * and in the LLM's response, but the human should not have to curate JSON by
 * hand. These editors bind ordinary form controls to that JSON directly.
 */
var T3IDENT = (function() {
	function esc(s) {
		return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
			.replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}
	function parse(json) {
		var value = JSON.parse(json || '{}');
		if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Identification must be a JSON object.');
		return value;
	}
	function display(value) {
		return typeof value === 'string' ? value : JSON.stringify(value);
	}
	function mount(host, opts) {
		opts = opts || {};
		var data = parse(opts.json);
		host.innerHTML = '';
		host.innerHTML = '<div class="id-editor" data-editor="identification">'
			+ '<style>.id-rows:not(.show-empty) .id-empty{display:none}</style><div class="id-unfilled"></div><div class="id-rows"></div>'
			+ '<div class="id-footer"><button type="button" data-action="add-field">+ Add identification field</button>'
			+ '<span class="hint">Confidence: <b>high</b> read or stated plainly in a material; <b>medium</b> inferred from good evidence; <b>low</b> a guess. Tick <b>still to verify</b> when the claim must be checked against the witness or a catalogue before it is relied on; untick it once you have checked it.</span></div>'
			+ '<p class="err" hidden></p></div>';
		var rows = host.querySelector('.id-rows');

		function rowHTML(key, value) {
			var identified = value && typeof value === 'object' && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, 'value');
			var unknown = Array.isArray(value);
			var body = identified ? value.value : value;
			if (body === 'null') body = '';
			var text = unknown ? value.join('\n') : display(body);
			return '<div class="id-row' + (unknown ? ' id-unknowns' : '') + (String(text).trim() ? '' : ' id-empty') + '" data-key="' + esc(key) + '">'
				+ '<label class="id-name">Field<input class="id-key" value="' + esc(key.replace(/_/g, ' ')) + '" aria-label="Field name"></label>'
				+ '<label class="id-val">Claim<textarea class="id-value" rows="2" placeholder="not known" aria-label="Value">' + esc(text) + '</textarea></label>'
				+ (identified
					? '<label class="id-conf">Confidence<select class="id-confidence">'
						+ ['', 'high', 'medium', 'low'].map(function(c) { return '<option value="' + c + '"' + (value.confidence === c ? ' selected' : '') + '>' + (c || '—') + '</option>'; }).join('')
						+ '</select></label><label class="id-check" title="Ticked: this claim has not been checked yet. Untick it once you have checked it against the witness or a catalogue."><input type="checkbox" class="id-verify"' + (value.verify ? ' checked' : '') + ' aria-label="' + esc(key.replace(/_/g, ' ')) + ': still to verify"> verify?</label>'
					: '')
				+ '<button type="button" class="id-remove" data-action="remove" title="Remove this field" aria-label="Remove field">×</button></div>';
		}
		function render() {
			rows.innerHTML = Object.keys(data).map(function(k) { return rowHTML(k, data[k]); }).join('');
			Array.prototype.forEach.call(rows.children, function(row) { row._source = data[row.dataset.key]; });
			// fields the model left empty are hidden behind a toggle, so the claims it did make come first
			var n = rows.querySelectorAll('.id-empty').length, u = host.querySelector('.id-unfilled');
			u.innerHTML = n ? '<button type="button" data-action="toggle-empty" aria-expanded="' + rows.classList.contains('show-empty') + '">' + (rows.classList.contains('show-empty') ? 'Hide' : 'Show') + ' ' + n + ' unfilled field' + (n > 1 ? 's' : '') + '</button>' : '';
		}
		function read() {
			var out = {};
			Array.prototype.forEach.call(rows.children, function(row) {
				var oldKey = row.dataset.key;
				var key = row.querySelector('.id-key').value.trim().replace(/\s+/g, '_') || oldKey;
				var source = row._source;
				var text = row.querySelector('.id-value').value;
				if (Array.isArray(source)) out[key] = text.split('\n').map(function(s) { return s.trim(); }).filter(Boolean);
				else if (source && typeof source === 'object' && Object.prototype.hasOwnProperty.call(source, 'value')) {
					var copy = Object.assign({}, source), oldValue = source.value;
					if (typeof oldValue !== 'string') {
						try { copy.value = JSON.parse(text); }
						catch (e) { throw new Error(key + ': its original value is structured JSON; keep valid JSON here.'); }
					}
					else copy.value = text;
					var confidence = row.querySelector('.id-confidence');
					var verify = row.querySelector('.id-verify');
					if (confidence) copy.confidence = confidence.value;
					if (verify) copy.verify = verify.checked;
					out[key] = copy;
				}
				else out[key] = typeof source === 'string' ? text : source === undefined ? text : JSON.parse(text);
				row.dataset.key = key;
			});
			return out;
		}
		function emit() {
			try {
				data = read();
				host.querySelector('.err').hidden = true;
				if (opts.onChange) opts.onChange(JSON.stringify(data, null, 2));
			}
			catch (e) {
				var err = host.querySelector('.err'); err.textContent = e.message; err.hidden = false;
			}
		}
		host.addEventListener('input', function(e) { if (e.target.matches('.id-key,.id-value')) emit(); });
		host.addEventListener('change', function(e) { if (e.target.matches('.id-confidence,.id-verify')) emit(); });
		host.addEventListener('click', function(e) {
			var button = e.target.closest('[data-action]'); if (!button) return;
			if (button.dataset.action === 'toggle-empty') { rows.classList.toggle('show-empty'); data = read(); render(); return; }
			if (button.dataset.action === 'remove') {
				button.closest('.id-row').remove(); emit(); return;
			}
			if (button.dataset.action === 'add-field') {
				data = read();
				var n = Object.keys(data).length + 1, key = 'new_field_' + n;
				while (Object.prototype.hasOwnProperty.call(data, key)) key += '_';
				data[key] = { value: '', confidence: 'medium', verify: true };
				rows.classList.add('show-empty'); render(); emit();
				var last = rows.lastElementChild; if (last) last.querySelector('.id-value').focus();
			}
		});
		render();
		return {
			get: function() { return JSON.stringify(read(), null, 2); },
			set: function(json) { data = parse(json); render(); }
		};
	}
	return { mount: mount };
})();

var T3BRIEFS = (function() {
	function esc(s) {
		return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
			.replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}
	function parse(json) {
		var value = JSON.parse(json || '{}');
		if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Briefs must be a JSON object.');
		return value;
	}
	function lines(value) { return Array.isArray(value) ? value.join('\n') : String(value || ''); }
	function mount(host, opts) {
		opts = opts || {};
		var data = parse(opts.json), stages = opts.stages || Object.keys(data), info = opts.info || {};
		stages = stages.filter(function(s) { return Object.prototype.hasOwnProperty.call(data, s); })
			.concat(Object.keys(data).filter(function(s) { return stages.indexOf(s) < 0; }));
		host.innerHTML = '<div class="brief-editor" data-editor="briefs">'
			+ '<p class="hint">Every instruction here goes to the model verbatim. Keep goals, evidence and checks concrete.</p>'
			+ stages.map(function(stage, i) {
				var b = data[stage] || {}, off = b.applicable === false;
				var label = info[stage] ? info[stage].label : stage;
				return '<details class="brief-card' + (off ? ' off' : '') + '" data-stage="' + esc(stage) + '"' + (i === 0 ? ' open' : '') + '>'
					+ '<summary><span class="brief-number">' + String(stages.indexOf(stage) + 1).padStart(2, '0') + '</span>'
					+ '<span class="brief-title">' + esc(label) + '</span><span class="brief-summary">' + esc(b.goal || b.reason || '') + '</span>'
					+ (off ? '<span class="brief-off">not applicable</span>' : '') + '</summary>'
					+ '<div class="brief-form">'
					+ '<label class="brief-enabled"><input type="checkbox" class="brief-applicable"' + (off ? '' : ' checked') + '> This phase applies</label>'
					+ '<label>Reason when not applicable<input class="brief-reason" value="' + esc(b.reason || '') + '"></label>'
					+ '<label class="brief-wide">Goal<textarea class="brief-goal" rows="2">' + esc(b.goal || '') + '</textarea></label>'
					+ '<label>Inputs<textarea class="brief-inputs" rows="2" placeholder="R1, transcribe, …">' + esc(lines(b.inputs)) + '</textarea></label>'
					+ '<label>Expected output<textarea class="brief-output" rows="2">' + esc(b.output || '') + '</textarea></label>'
					+ '<label class="brief-wide">Conventions<textarea class="brief-conventions" rows="3">' + esc(lines(convList(b.conventions))) + '</textarea></label>'
					+ '<label>Traps — one per line<textarea class="brief-traps" rows="3">' + esc(lines(b.traps)) + '</textarea></label>'
					+ '<label>Checks — one per line<textarea class="brief-checks" rows="3">' + esc(lines(b.checks)) + '</textarea></label>'
					+ '</div></details>';
			}).join('') + '</div>';

		// conventions come as a string, an array, or an array written out as JSON: one per line, whichever
		function convList(c) {
			if (typeof c === 'string' && /^\s*\[/.test(c)) { try { c = JSON.parse(c); } catch (e) {} }
			return Array.isArray(c) ? c.map(function(x) { return typeof x === 'string' ? x : JSON.stringify(x); }) : c ? [String(c)] : [];
		}
		function list(text) { return text.split('\n').map(function(s) { return s.trim(); }).filter(Boolean); }
		function read() {
			var out = {};
			host.querySelectorAll('[data-stage]').forEach(function(card) {
				var stage = card.dataset.stage, old = data[stage] || {};
				var b = Object.assign({}, old);
				b.applicable = card.querySelector('.brief-applicable').checked;
				b.reason = card.querySelector('.brief-reason').value;
				b.goal = card.querySelector('.brief-goal').value;
				b.inputs = list(card.querySelector('.brief-inputs').value);
				b.output = card.querySelector('.brief-output').value;
				var cv = list(card.querySelector('.brief-conventions').value);
				b.conventions = cv.length > 1 ? cv : cv.join('');
				b.traps = list(card.querySelector('.brief-traps').value);
				b.checks = list(card.querySelector('.brief-checks').value);
				out[stage] = b;
			});
			return out;
		}
		function emit() { data = read(); if (opts.onChange) opts.onChange(JSON.stringify(data, null, 2)); }
		host.addEventListener('input', function(e) { if (e.target.matches('input,textarea')) emit(); });
		host.addEventListener('change', function(e) {
			if (!e.target.classList.contains('brief-applicable')) return;
			var card = e.target.closest('[data-stage]');
			card.classList.toggle('off', !e.target.checked);
			var badge = card.querySelector('.brief-off');
			if (!e.target.checked && !badge) card.querySelector('summary').insertAdjacentHTML('beforeend', '<span class="brief-off">not applicable</span>');
			if (e.target.checked && badge) badge.remove();
			emit();
		});
		return {
			get: function() { return JSON.stringify(read(), null, 2); },
			set: function(json) { data = parse(json); }
		};
	}
	return { mount: mount };
})();
