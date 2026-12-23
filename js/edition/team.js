/*
	edition/team.js - who works on the edition and what each is responsible
	for. Part of T3ED.

	project.team = [{ id, name, role, phases, github, orcid }]
	  role 'corpus': a corpus editor, responsible for this work as a whole;
	  role 'phase':  a phase editor, responsible for the phases listed.

	An assignment says who is responsible. It locks nothing here: THREAD3 has
	no accounts. On GitHub, codeowners() lets the repository ask the right
	editor to review a pull request.

	cleanTeam(list)              -> the well-formed members of any list
	assignedTo(project, stage)   -> the phase's editors, or the corpus editors if it has none of its own
	mergeTeam(base, mine, theirs)-> { team, changes: [{ name, what }], conflicts: [name] }, member by member;
	                                without a base nobody is removed; where both changed a member, theirs is taken
	codeowners(project)          -> the text of .github/CODEOWNERS ('' when nobody has a GitHub name)
	teamResp(project, header)    -> <respStmt>s for the TEI header, leaving out any it already has
*/
(function(E) {
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var xmlEsc = late('xmlEsc');
	var STAGES = E.STAGES, INFO = E.INFO;
	var ROLES = { corpus: 'Corpus editor', phase: 'Phase editor' };
	var OWNERS_HEAD = '# Written by THREAD3 from the project\'s editors (Project tab). Edit them there: this file is replaced on publishing.\n';

	function orcidOf(t) { var m = /(\d{4}-\d{4}-\d{4}-\d{3}[\dXx])\s*\/?$/.exec(String(t || '').trim()); return m ? m[1].toUpperCase() : ''; }
	function githubOf(t) {
		var h = String(t || '').trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^@|\/$/g, '');
		return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(h) ? h : '';
	}
	function cleanTeam(list) {
		var ids = {};
		return (Array.isArray(list) ? list : []).map(function(m) {
			if (!m || typeof m !== 'object') return null;
			var name = String(m.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
			if (!name) return null;
			var id = /^[\w-]{1,40}$/.test(m.id || '') ? m.id : 'ed-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30);
			if (ids[id]) return null;
			ids[id] = 1;
			var role = m.role === 'corpus' ? 'corpus' : 'phase';
			return { id: id, name: name, role: role, phases: role === 'corpus' ? [] : STAGES.filter(function(s) { return (m.phases || []).indexOf(s) >= 0; }), github: githubOf(m.github), orcid: orcidOf(m.orcid) };
		}).filter(Boolean);
	}
	function assignedTo(project, stage) {
		var t = project.team || [], own = t.filter(function(m) { return m.role === 'phase' && (m.phases || []).indexOf(stage) >= 0; });
		return own.length ? own : t.filter(function(m) { return m.role === 'corpus'; });
	}
	function memberDuty(m) {
		return ROLES[m.role] + (m.role === 'phase' ? ' (' + ((m.phases || []).map(function(s) { return INFO[s].label; }).join(', ') || 'no phases yet') + ')' : '');
	}

	function mergeTeam(base, mine, theirs) {
		mine = cleanTeam(mine); theirs = cleanTeam(theirs); base = base ? cleanTeam(base) : null;
		function get(l, id) { return (l || []).filter(function(m) { return m.id === id; })[0] || null; }
		function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
		var team = [], changes = [], conflicts = [];
		mine.concat(theirs.filter(function(t) { return !get(mine, t.id); })).forEach(function(x) {
			var m = get(mine, x.id), t = get(theirs, x.id), b = get(base, x.id), out;
			if (same(m, t)) out = m;
			else if (base && same(t, b)) out = m;
			else if (base && same(m, b)) out = t;
			else { out = t || m; if (m && t) conflicts.push(m.name); }
			if (out) team.push(out);
			if (!same(out, m)) changes.push({ name: (out || m).name, what: !m ? 'added as ' + memberDuty(out) : !out ? 'removed' : 'now ' + memberDuty(out) + (out.name !== m.name ? ', formerly ' + m.name : '') });
		});
		return { team: team, changes: changes, conflicts: conflicts };
	}

	function codeowners(project) {
		var t = (project.team || []).filter(function(m) { return githubOf(m.github); }), at = function(l) { return l.map(function(m) { return '@' + m.github; }).join(' '); };
		if (!t.length) return '';
		var lines = [], lead = t.filter(function(m) { return m.role === 'corpus'; });
		if (lead.length) lines.push('* ' + at(lead)); // the last line that matches a file wins, so phases follow
		STAGES.forEach(function(s) {
			var own = t.filter(function(m) { return m.role === 'phase' && m.phases.indexOf(s) >= 0; });
			if (own.length) lines.push('/phases/' + s + '.* ' + at(own));
		});
		return lines.length ? OWNERS_HEAD + lines.join('\n') + '\n' : '';
	}
	function isOurOwners(text) { return String(text || '').indexOf('# Written by THREAD3') === 0; }

	function teamResp(project, header) {
		var has = {};
		String(header || '').replace(/<respStmt\b[^>]*>([\s\S]*?)<\/respStmt>/g, function(m, b) { has[b.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()] = 1; return m; });
		return (project.team || []).filter(function(m) { return m.role === 'corpus' || (m.phases || []).length; }).map(function(m) {
			var duty = xmlEsc(memberDuty(m)), name = xmlEsc(m.name);
			if (has[(duty + ' ' + name).toLowerCase()]) return '';
			return '<respStmt><resp>' + duty + '</resp><name' + (orcidOf(m.orcid) ? ' ref="https://orcid.org/' + orcidOf(m.orcid) + '"' : '') + '>' + name + '</name></respStmt>';
		}).join('');
	}

	E.TEAM_ROLES = ROLES; E.cleanTeam = cleanTeam; E.assignedTo = assignedTo; E.memberDuty = memberDuty; E.mergeTeam = mergeTeam;
	E.codeowners = codeowners; E.isOurOwners = isOurOwners; E.teamResp = teamResp; E.githubName = githubOf; E.orcidOf = orcidOf;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
