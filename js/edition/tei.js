/*
	edition/tei.js - core string-based XML helpers.
	Split from tei.js in the Phase B modularization: blocks moved verbatim;
	cross-part calls go through late(). Part of T3ED (thread3-edition.js).
*/
(function(E) {
	var STAGES = E.STAGES, INFO = E.INFO;   // constants, from parts loaded earlier
	function late(n) { return function() { return E[n].apply(null, arguments); }; }
	var parseJSON = late('parseJSON'), check = late('check'),
		approved = late('approved'), approvedWork = late('approvedWork'), advance = late('advance'),
		splice = late('splice'), progress = late('progress'), spend = late('spend'), edited = late('edited'),
		markNeedsReview = late('markNeedsReview'), layoutFormat = late('layoutFormat'), layoutTEI = late('layoutTEI'),
		translations = late('translations'), isAlpheios = late('isAlpheios'), readAlpheios = late('readAlpheios'),
		isUgarit = late('isUgarit'), readUgarit = late('readUgarit'), isWebAnnotations = late('isWebAnnotations'),
		readWebAnnotations = late('readWebAnnotations'), isHypothesis = late('isHypothesis'),
		readHypothesis = late('readHypothesis'), anchorQuotes = late('anchorQuotes');

	/*
		Shared XML and text helpers used by tei, layout, alignment, and annotations.
	*/
	function findElement(xml, tag, test) {
		var re = new RegExp('<' + tag + '(?=[\\s/>])([^>]*?)(/?)>', 'g'), m;
		while ((m = re.exec(xml))) {
			if (test && !test(m[1])) continue;
			if (m[2]) return m[0];
			var depth = 1, any = new RegExp('<(/?)' + tag + '(?=[\\s/>])[^>]*?(/?)>', 'g');
			any.lastIndex = re.lastIndex;
			var n;
			while ((n = any.exec(xml))) {
				if (n[2]) continue;
				depth += n[1] ? -1 : 1;
				if (!depth) return xml.slice(m.index, any.lastIndex);
			}
			return null;
		}
		return null;
	}

	function attr(attrs, name) {
		var m = new RegExp('\\b' + name + '\\s*=\\s*["\']([^"\']*)["\']').exec(attrs || '');
		return m ? m[1] : null;
	}

	function inner(el) { return el.replace(/^<[^>]*>/, '').replace(/<\/[^>]*>$/, ''); }

	function unent(t) {
		return String(t || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
			.replace(/&#x([0-9a-f]+);/gi, function(m, h) { return String.fromCodePoint(parseInt(h, 16)); })
			.replace(/&#(\d+);/g, function(m, d) { return String.fromCodePoint(+d); }).replace(/&amp;/g, '&');
	}

	// every element <tag> (any namespace prefix), whole
	function elements(xml, tag) {
		var out = [], re = new RegExp('<((?:\\w+:)?' + tag + ')(?=[\\s/>])[^>]*?(/?)>', 'g'), m;
		while ((m = re.exec(xml))) {
			if (m[2]) { out.push(m[0]); continue; }
			var close = xml.indexOf('</' + m[1] + '>', re.lastIndex);
			if (close < 0) break;
			// nested same-name elements (hOCR spans) are found by depth
			var depth = 1, any = new RegExp('<(/?)' + m[1] + '(?=[\\s/>])[^>]*?(/?)>', 'g'), n, end = -1;
			any.lastIndex = re.lastIndex;
			while ((n = any.exec(xml))) { if (n[2]) continue; depth += n[1] ? -1 : 1; if (!depth) { end = any.lastIndex; break; } }
			if (end < 0) break;
			out.push(xml.slice(m.index, end));
			if (tag !== 'span' && tag !== 'div' && tag !== 'p') re.lastIndex = end;
		}
		return out;
	}

	function xmlEsc(t) { return String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

	function plainText(x) { return String(x || '').replace(/<note\b[\s\S]*?<\/note>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }

	/*
		One form of a word, its markup still inside (as oneForm in tools/core.js). Read once, never run
		together: of a <choice> the edition's form (expan, reg, corr) or, with
		ms, the manuscript's (abbr, orig, sic); of an <app> its lemma; no
		<note>; and struck-out letters only in the manuscript's form.
	*/
	function oneForm(inner, ms) {
		var s = String(inner || '').replace(/<note\b[^>]*?(?:\/>|>[\s\S]*?<\/note>)/g, ''), was;
		var part = function(b, names) {
			for (var i = 0; i < names.length; i++) {
				var m = new RegExp('<' + names[i] + '\\b[^>]*?(?:/>|>([\\s\\S]*?)</' + names[i] + '>)').exec(b);
				if (m) return m[1] || '';
			}
			return b;
		};
		var ed = ['expan', 'reg', 'corr'], wit = ['abbr', 'orig', 'sic'], order = ms ? wit.concat(ed) : ed.concat(wit);
		do {	// innermost first, as one may stand inside another
			was = s;
			s = s.replace(/<(choice|app)\b[^>]*>((?:(?!<(?:choice|app)\b)[\s\S])*?)<\/\1>/g, function(m, el, b) { return part(b, el === 'app' ? ['lem', 'rdg'] : order); });
		} while (s !== was);
		return ms ? s : s.replace(/<del\b[^>]*?(?:\/>|>[\s\S]*?<\/del>)/g, '');
	}

	// tags inside a word dropped without splitting it (κ<ex>ύριο</ex>ς), and a line break marked break="no"
	function joinInline(s) { return String(s || '').replace(/<\/?(?:ex|am|expan|abbr|reg|orig|sic|corr|hi|unclear|supplied|surplus|damage|add|del|c|g)\b[^>]*>|<(?:lb|cb|pb)\b[^>]*\bbreak="no"[^>]*>/g, ''); }

	/*
		TEI from elsewhere. A file made on another platform (Transkribus,
		FromThePage, eScriptorium, oXygen...) is read for the parts THREAD3
		knows: each becomes the approved WORK of its phase, checked like a
		draft, and the text phases before it that it makes redundant are
		marked as covered.
	*/

	E.findElement = findElement;
	E.attr = attr;
	E.inner = inner;
	E.unent = unent;
	E.elements = elements;
	E.xmlEsc = xmlEsc;
	E.plainText = plainText; E.oneForm = oneForm; E.joinInline = joinInline;
})(typeof globalThis !== 'undefined' ? (globalThis.T3ED_PARTS = globalThis.T3ED_PARTS || {}) : (window.T3ED_PARTS = window.T3ED_PARTS || {}));
