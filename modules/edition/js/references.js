/*
	Reference systems (P.refSchemes, js/edition/references.js) in Publish: what
	the edition already has, and the editor's own systems, each a table of the
	edition's numbers and theirs. Changing one reopens no phase: the milestones
	are written into the TEI when the edition is made.
*/
var References = (function() {
	function list() { return P.refSchemes || []; }
	function units() { return T3ED.refUnits(T3ED.edition(P) || ''); }
	function status(s, us) {
		var c = T3ED.refCheck(s, us), few = function(a) { return a.slice(0, 6).map(esc).join(', ') + (a.length > 6 ? ' and ' + (a.length - 6) + ' more' : ''); };
		return '<p class="hint">' + c.matched + ' of ' + us.length + ' passages have a reference.</p>'
			+ (c.unknown.length ? '<p class="warn">Not a passage of this edition: ' + few(c.unknown) + '</p>' : '')
			+ (c.uneven.length ? '<p class="warn">Needs one part for each level (' + esc((s.levels || []).join(', ')) + '): ' + few(c.uneven) + '</p>' : '')
			+ (c.matched && c.missing.length ? '<p class="hint">Without one: ' + few(c.missing) + '</p>' : '');
	}
	function one(s, i, us) {
		var id = 'ref' + i;
		return '<div class="ref-system" data-ref="' + i + '"><div class="form"><label for="' + id + 'n">Name</label><input type="text" id="' + id + 'n" data-ref-f="name" value="' + esc(s.name) + '" placeholder="e.g. Whiston"/>'
			+ '<label for="' + id + 'l">Levels, largest first</label><input type="text" id="' + id + 'l" data-ref-f="levels" value="' + esc((s.levels || []).join(', ')) + '" placeholder="e.g. chapter, section"/>'
			+ '<label for="' + id + 't">Table: this edition’s number, then the other reference, one passage to a line</label><textarea class="code" id="' + id + 't" data-ref-f="table" rows="6" placeholder="' + esc(us.slice(0, 2).map(function(u, k) { return u + ' = 1.' + (k + 1); }).join('\n')) + '">' + esc(s.table) + '</textarea></div>'
			+ '<div class="ref-status">' + status(s, us) + '</div><div class="actions"><button data-ref-fill="' + i + '" title="Adds a line for each passage the table lacks">List the passages</button><button data-ref-del="' + i + '">Remove</button></div></div>';
	}
	return {
		panelHTML: function(pub, open) {
			var us = units(), have = T3PUB.readSchemes(T3PUB.html(pub.xml, pubOpts(pub)));
			var allowed = T3ED.specAllowed('milestone', P);
			return '<details class="pub-refs"' + (open || list().length ? ' open' : '') + '><summary>Reference systems</summary>'
				+ '<p class="hint">Readers can find, cite and link a passage under each system. The page and line of the witness come from the transcription.</p>'
				+ (have.length ? '<ul id="refHave">' + have.map(function(s) { var u = s.units; return '<li><b>' + esc(s.name) + '</b>: ' + esc(u[0][1]) + (u.length > 1 ? ' to ' + esc(u[u.length - 1][1]) : '') + '</li>'; }).join('') + '</ul>' : '<p>The passages of this edition have no numbers yet, so none can be cited.</p>')
				+ (allowed ? '' : '<p class="warn">The approved schema leaves out &lt;milestone&gt;, so systems added here will not reach the edition. Allow it in Schema.</p>')
				+ list().map(function(s, i) { return one(s, i, us); }).join('') + (us.length ? '<p class="actions"><button id="refAdd">Add a reference system</button></p>' : '') + '</details>';
		},
		draw: function() { $('.pub-refs').replaceWith(References.panelHTML(T3ED.publication(P), true)); },
		add: function() { P.refSchemes = list().concat({ id: '', name: '', levels: ['chapter', 'section'], table: '' }); save(); References.draw(); $('.ref-system').last().find('input').first().trigger('focus'); },
		set: function(i, f, v) {
			var s = P.refSchemes[i];
			if (f === 'levels') s.levels = v.split(/[,;]/).map(function(x) { return x.trim(); }).filter(Boolean);
			else s[f] = f === 'name' ? v.trim() : v;
			// the id stands in links and in the TEI, so it stays when the name changes
			if (!s.id && s.name) s.id = T3ED.refSchemeId(s.name, list().map(function(x) { return x.id; }));
			return save();
		},
		fill: function(i) {
			var s = P.refSchemes[i], miss = T3ED.refCheck(s, units()).missing;
			s.table = (s.table.trim() + '\n' + miss.map(function(u) { return u + ' = '; }).join('\n')).trim() + '\n';
			save(); References.draw();
		},
		del: function(i) {
			if (list()[i].table.trim() && !confirm('Remove “' + (list()[i].name || 'this system') + '” and its table?')) return;
			P.refSchemes.splice(i, 1); if (!P.refSchemes.length) delete P.refSchemes;
			save(); References.draw();
		}
	};
})();
$(document).on('click', '#refAdd', function() { References.add(); });
$(document).on('change', '[data-ref-f]', function() {
	var i = +$(this).closest('.ref-system').data('ref');
	References.set(i, this.getAttribute('data-ref-f'), this.value);
	// the click that ends an edit may be on another field: keep the focus there
	setTimeout(function() { var f = document.activeElement && document.activeElement.id; References.draw(); if (f && document.getElementById(f)) document.getElementById(f).focus(); }, 0);
});
$(document).on('click', '[data-ref-fill]', function() { References.fill(+$(this).data('ref-fill')); });
$(document).on('click', '[data-ref-del]', function() { References.del(+$(this).data('ref-del')); });
