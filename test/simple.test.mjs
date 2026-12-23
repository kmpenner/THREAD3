// Student mode: the edition opens with technical controls folded away
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../modules/edition/edition.css', import.meta.url), 'utf8');
const ev = fs.readFileSync(new URL('../modules/edition/js/events.js', import.meta.url), 'utf8');

test('simple mode hides specialist controls but never the main path', () => {
	// the endpoint sits in #endpointBox, shown only for "Other" (see the provider cards)
	for (const id of ['endpointBox', 'secondOpinion', 'dlAgldt', 'queryTessApi', 'copyDiag'])
		assert.match(css, new RegExp('body\\.simple #' + id + '[,\\s{]'), id);
	for (const id of ['draft', 'approve', 'guidance', 'create', 'manualProject', 'draftManual', 'draftSelf', 'usePasted', 'dlEdition', 'orSignIn', 'toggleSimple',
		// sharing a project is part of the main path: a colleague who follows a link starts in Simple view
		'repoPanel', 'ghRepo', 'ghToken', 'ghSave', 'ghPublish', 'ghCheck', 'ghLink', 'ghOpen'])
		assert.doesNotMatch(css, new RegExp('body\\.simple #' + id + '[,\\s]'), id);
});

test('simple mode is the default unless Advanced was chosen', () => {
	assert.match(ev, /getItem\('t3-advanced'\) === '1'/);
	assert.match(ev, /classList\.toggle\('simple', !adv\)/);
});
