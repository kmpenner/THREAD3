---
name: t3-stage
description: Do one stage (orient, plan, transcribe, collate, ...) of a THREAD3 scholarly edition with your own tools, in place of the browser app's model. Reads a task that `prepare` made; writes reply.md and run.json for `ingest`. Use when asked to draft, redo or continue a stage of a THREAD3 project.
---

# One stage of a THREAD3 edition

THREAD3 makes an edition in fixed stages. In each one a model drafts and the
human editor corrects and approves. Here you are the model. The command line
(`cli/thread3.mjs`) does everything else, with the same code and the same
checks as the browser app.

The arguments are a project folder and a stage, e.g. `projects/isa-q orient`.
Do one stage per session: what you learn from one stage's materials must
reach the next only through what the editor approves.

## Steps

1. Check where the project is: `node cli/thread3.mjs status DIR`.
2. If the stage has no prepared task, or its last draft was returned, run
   `node cli/thread3.mjs prepare DIR STAGE`. Pass `--guidance` only with the
   editor's own words.
3. Read `DIR/tasks/STAGE-N/prompt.md` in full. It is your instructions: the
   common rules, your brief, the approved earlier work, the materials, and the
   task for this stage, all from `data/skill/SKILL.md`. Look at every image it
   names (`images/…`) yourself. Zoom or crop where the ink is hard to read;
   put any crops and scripts under `work/` in the task folder.
   **Model.** `prepare` prints the stage's effort tier (low, medium or high);
   `packet.json` has it as `effort`, and under `models` the model the editor
   mapped that tier to for each harness in `.thread3/models.json`. If your
   harness has an entry and can run a subagent on another model, do steps 3-4
   in a subagent on that model; otherwise draft yourself. Never pick a model
   the editor did not map: a mapped model is one they agreed to pay for.
4. Write `reply.md` in the task folder: the reply the prompt asks for, as
   `=== BLOCK ===` sections (`=== WORK ===`, `=== NOTES ===`,
   `=== REQUESTS ===`, `=== STATUS ===`, …).
5. Write `run.json`: `{"harness": "...", "model": "...", "notes": "..."}`,
   naming the model that actually drafted (the subagent's, if you used one).
   Say in `notes` what tools you used and anything you could not do.
6. Run `node cli/thread3.mjs ingest DIR STAGE` and show the editor what it
   reports. Fix nothing after ingest: a new draft is a new cycle.

### A stage drafted in several jobs

When the section runs to several pages, `prepare` makes one job per page
(`tasks/STAGE-N/p1/`, `p2/`, …), the same calls the web page would make. For
Reread with images, each page is first read blind (`p1-blind/`), and that
page's job, which adjudicates the blind reading, is written only after the
blind reply is in. Then:

- Do steps 3–5 in each job folder that `prepare` or `ingest` lists as ready.
  The ready jobs are independent: give each to its own subagent where the
  harness has them, with only that folder, so no job sees another's reply.
  A blind reading must see nothing but its own prompt and images.
- Run `ingest DIR STAGE` after each round. It records the replies, writes
  the jobs that were waiting, and lists what is left. When every job is in,
  it joins the pages into one draft and reports the checks.

### Starting Transcribe from Kraken

Only when the editor asks for it, and has Kraken 7 or later on this computer.

1. `node cli/thread3.mjs kraken DIR --language Latin` reads the page images,
   takes the text in as Layout and Transcribe, and prepares the line check.
   If it says Kraken or a model is missing, show the editor the command it
   gives; do not install or download anything yourself unless they say so.
2. Tell the editor what it lists as not read: a marginal note may matter.
3. In each `tasks/linecheck-transcribe-N/page-*/` folder, do steps 3–5 above,
   but write `reply.md` in the form that prompt asks for: only the lines that
   need a change, or NONE.
4. Run `linecheck DIR transcribe --ingest`, and show the editor the changes.
   The result is a draft; approving it is the editor's.

## Rules

- Write only `reply.md`, `run.json`, and files under `work/`. Do not change
  `prompt.md`, `packet.json`, the images, `project.json`, the code, or this
  skill. `ingest` rejects a task whose files were changed.
- Never run `approve`, `return` or `material`. Those are the editor's.
  Approval is the only way forward.
- Evidence over memory. The prompt's rules apply in full: what you know from
  training is marked as unverified, never presented as read from the witness
  or a material. If you need a material, ask for it in `=== REQUESTS ===`.
  You may find a candidate (a scan, an edition) and say where in NOTES, but
  only the editor adds it to the project.
- At transcribe and reread, read the ink, not the text you expect. Do not
  regularise spelling, supply missing letters or "correct" the scribe; those
  belong to normalize, and only as the standards allow.
- Do not use replies or drafts from other projects, or from other cycles of
  this one except the previous draft the prompt gives you.
