---
name: t3-getting-started
description: Set up THREAD3 for work with an agent and start an edition project from the command line. Use when someone new to THREAD3 wants to begin, or asks how the agent workflow fits with the browser app.
---

# Getting started with THREAD3 and an agent

Explain each step to the user in plain language before you run it.

1. **Install.** In the repository, run `npm install`. Node 20 or later.
2. **Check.** Run `npm test`. All tests should pass. If not, stop and show
   the user the failures.
3. **Make a project.** Ask the user for the witness (its name and shelfmark)
   and the section to edit. Then:
   `node cli/thread3.mjs new projects/NAME --witness "…" --section "…"`.
   Projects hold manuscript images and unpublished work: keep them out of
   git unless the user decides otherwise (`projects/` is ignored).
4. **Add materials.** Images of the pages and any texts the user may use:
   `node cli/thread3.mjs material projects/NAME --image p1.jpg --label "…" --provenance "where it comes from, and its licence"`.
   Only the user adds materials.
5. **Run the first stage** with the `t3-stage` skill: `projects/NAME orient`.
6. **Review.** The user reads the draft in `tasks/orient-1/reply.md`, or in
   the browser: in the Project panel, **Import…** and choose `project.json`. They approve
   (`node cli/thread3.mjs approve projects/NAME orient`) or send it back
   (`return … --feedback "…"`). Work done in the browser can be exported
   (**Export this project**) and saved over `project.json` to continue here.
7. Go on stage by stage, one stage per session. `status` shows where the
   project is.
