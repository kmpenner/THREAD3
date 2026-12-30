---
name: t3-autopilot
description: 'Run a THREAD3 edition on Autopilot with your own tools: draft each stage, fill material requests from allowed sources, redraft on failed checks, and let the CLI machine-approve, stopping when it says so. Use when the editor says "go on autopilot", "run Autopilot", or asks you to carry a THREAD3 project through several stages without them.'
---

# Autopilot for a THREAD3 edition

The page's Autopilot drafts, checks, redrafts and machine-approves every
stage with no editor. This skill does the same with you as the model. The
command line decides; you only draft, find material, and report. The rules
are the page's own code, so both Autopilots approve and stop alike.

Do each draft as the `t3-stage` skill says (read the prompt in full, look at
every image, write `reply.md` and `run.json`). Read that skill first. This
one adds the loop around it.

## The two modes

The project records its mode in `project.autopilot.mode`, with who switched
it and why. A new session or another harness sees the same state.

- **interactive:** the `t3-stage` skill. You do one stage and wait for the
  editor. You never approve.
- **autopilot:** the loop below. Only the CLI approves, and a stage it
  approves is marked unreviewed for the editor.

The editor starts Autopilot, or tells you to: run
`node cli/thread3.mjs autopilot DIR start [--from STAGE] --harness H --model M`.
Do not start it on your own initiative.

The CLI switches back to interactive by itself when:
- a stage still fails its checks after the redraft limit. Errors count, and so
  do four warnings: a pointer that matches no xml:id, an element the
  approved schema forbids, an attribute it requires that is missing, and a
  schema that lacks what later stages need
- the pilot page fails the gate
- a phase has only overview images
- approval fails

A stage left stale by an earlier change (a redrafted schema, say) is
re-checked first. If its approved text still passes, it is kept with its
approval and `status` says "kept (still passes its checks…)". Only a stage
that fails is redrafted, starting from its approved text, which the
guidance gives in full: change only what the failed checks ask. Do not redraft the editor's own text when it is
kept. A stage Autopilot approved earlier that is current and still passes is
kept the same way, not drafted again.

An editor-approved stage that is current is never redrafted, even when it now
fails a check. The finish message names it ("Stages the editor approved that
now fail a check…") and `status` shows "now fails: CODES". Tell the editor;
fixing it needs their `reopen`.

When the editor reopened a stage with `reopen DIR STAGE --why TEXT`, the first
draft's guidance starts "The editor reopened this stage:". Do what it says. If
the stage had approved text, the guidance gives it in full: start from it and
change only what the reason and any failed checks ask.

In Assemble, a part that breaks the edition's schema can't be fixed through
`<include>`. Write that part out in full with the fix, and say in NOTES that
the approved stage still has the fault, for the editor.
Every other part stays an `<include stage="…"/>`: a part written out in
full goes stale when its stage is redrafted, and fails `stale_part`.

Then `next` prints `STOP (interactive): why`. Report that reason and the
listed errors to the editor, and wait. Do not restart Autopilot to get past
a stop.

## The loop

1. `node cli/thread3.mjs autopilot DIR next`. The last line is
   `ACTION {...}`, telling you what to do:
   - **pilot:** one page of Transcribe or Reread, before the whole stage. The
     task is in `tasks/STAGE-pilot/`. Draft it as carefully as any page: the
     gate fails a reading whose lines are mostly `<unclear>` or `<gap>`.
   - **draft:** a cycle prepared in `tasks/STAGE-N/`, as one task or as jobs
     (see "A stage drafted in several jobs" in `t3-stage`). A redraft prints
     its guidance, which the prompt already contains. Fix what it names and
     change nothing else.
   - **fill:** the draft asked for material. See "Requests" below.
   - The reading edition: `node cli/thread3.mjs pdf DIR --out FILE.pdf`
     renders Publish's `<front>`; then, page by page, the image beside the
     diplomatic text, followed by that page's normalized text (commentary
     notes as footnotes) beside the translation; then the back matter. Commentary notes become footnotes
     only when they target Normalize word ids; Assemble needs a bibliography
     (`no_bibliography`) and Commentary at least one `<note>` (`com_no_notes`).
   - **stop:** report and wait (see above). `Autopilot finished` means every
     stage is approved.
2. Do the action.
3. `node cli/thread3.mjs autopilot DIR ingest`. For a drafted stage with
   several jobs, run it after each round, as `t3-stage` says. When the draft
   is complete, the CLI checks it, validates it against TEI P5 where the
   page would, and approves, redrafts or stops.
4. Go back to step 1.

`autopilot DIR status` shows the mode, the step it waits for, and each
stage's outcome. Asking `next` again before ingesting gives the same action
and the same task folder.

A harness command that keeps an agent working until a goal is met, where
the harness has one, is a good way to run this loop. The stop rules hold
whatever the harness does, because they live in the CLI and the project.

## Requests

For a `fill` action, look for each requested material:

- in open sources: IIIF manifests and open repositories (e-codices,
  Gallica, BAV, HAB, Internet Archive, Wikisource), open catalogues, and
  anything with an open licence
- in the sources listed in `.thread3/sources.md`, if that file exists. It is
  this user's own list, in plain words; use only what it allows.

Add each material you find:

`node cli/thread3.mjs material DIR --request Qn --provenance "<URL or path>" --found-by agent --text FILE` (or `--image FILE ...`)

Then ingest, declining what you could not find, with a reason:

`node cli/thread3.mjs autopilot DIR ingest --decline Q2="no open scan found at BAV or e-codices"`

## Fetching IIIF scans & multi-witness projects

- **DigiVatLib IIIF:** Use `canvas.images[0].resource.service["@id"] + "/full/full/0/default.jpg"`, not `resource["@id"]`. Always run `file *.jpg` after downloading to catch HTML error stubs.
- **Comparison-witness images:** In `layout`, mark images belonging to a secondary/comparison witness with `not a page: comparison witness (...)` so `transcribe` and `reread` draft only the primary witness.
- **Folder-mode redrafts:** If `ingest` on a redraft cycle fails with `phases/ has edits not yet reviewed (<stage>)`, remove the stale unapproved `phases/<stage>.md` and `phases/<stage>.xml` and re-run `ingest`.

A material you add is marked as found by the agent, so the editor can check
it. If anything was added, the stage is redrafted once with it.

## Rules

- Everything in `t3-stage`'s rules holds. You write only `reply.md`,
  `run.json`, files under `work/`, and materials with `--found-by agent`.
- Never run `approve`, `return`, `curate`, `reopen` or `accept`. They are the
  editor's, in either mode.
- Never call a paid API model. You draft with your own harness and model, and
  `run.json` names them.
- Do not edit `project.json` or the task folders to get past a check or a
  stop.
- Subagents: ready jobs are independent. Give each to its own subagent with
  only its folder. A blind reading sees nothing but its own prompt and
  images.
- When you stop, tell the editor which stages were machine-approved. Those
  are unreviewed until the editor approves them.
- When Autopilot finishes and the editor wants to read the edition, run
  `node cli/thread3.mjs pdf DIR` (HTML and PDF beside the project; `--out
  FILE.html` for HTML only). Look at the first page before you hand it over:
  the left column must be the witness's own language.
  Look at the first text page too: the plate beside the diplomatic text
  must be that page's image, not a contact sheet or a margin crop (a
  Marchalianus run showed R2's contact sheet, 2026-12).
- In Assemble, leave out `<include stage="layout"/>` when Layout's output is
  a `<div>`, not a `<facsimile>`: tei_all rejects it in the header (verified 2026-12).

## Image-only PDF & printed critical-edition recipe

- **Zero-API-key VLM fallback:** when no API key is configured, render PDF
  pages to 150 DPI PNGs (`pdftoppm -png -r 150 -f <start> -l <end> <pdf> <prefix>`)
  and delegate batches to a Gemini Helium subagent calling `read_file` with
  `ImageOptions.MediaResolution="high"`. Proven on polytonic Greek (*Liber Monas*,
  39 pp.) and vocalized Hebrew (*Sefer Eliyahu*, 12 pp.).
- **Mandatory PDF-to-printed-page offset check:** verify the printed page
  number on the first rendered PNG *before* batching. OCR `.txt` markers
  (e.g. Google Books `Digitized by`) often skip blank or front-matter pages.
- **Printed critical-edition separation:** keep **main text** (including dual
  recensions such as A & B), **page-foot critical apparatus**, **marginal
  column/line references and symbols**, and **modern reader pencil notes**
  distinct in the transcription so `collate` and apparatus checks never mix them.
  Look at the first text page too: the plate beside the diplomatic text
  must be that page's image, not a contact sheet or a margin crop (a
  Marchalianus run showed R2's contact sheet, 2026-12).
- In Assemble, leave out `<include stage="layout"/>` when Layout's output is
  a `<div>`, not a `<facsimile>`: tei_all rejects it in the header (verified 2026-12).

## Image-only PDF & printed critical-edition recipe

- **Zero-API-key VLM fallback:** when no API key is configured, render PDF
  pages to 150 DPI PNGs (`pdftoppm -png -r 150 -f <start> -l <end> <pdf> <prefix>`)
  and delegate batches to a Gemini Helium subagent calling `read_file` with
  `ImageOptions.MediaResolution="high"`. Proven on polytonic Greek (*Liber Monas*,
  39 pp.) and vocalized Hebrew (*Sefer Eliyahu*, 12 pp.).
- **Mandatory PDF-to-printed-page offset check:** verify the printed page
  number on the first rendered PNG *before* batching. OCR `.txt` markers
  (e.g. Google Books `Digitized by`) often skip blank or front-matter pages.
- **Printed critical-edition separation:** keep **main text** (including dual
  recensions such as A & B), **page-foot critical apparatus**, **marginal
  column/line references and symbols**, and **modern reader pencil notes**
  distinct in the transcription so `collate` and apparatus checks never mix them.
