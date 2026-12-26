# Making an edition with your own AI agent

THREAD3 can be driven by an AI coding agent on your own computer (Claude
Code, Codex, or another agent that runs shell commands), instead of the model
the web page calls. The agent reads the witness's images and drafts each stage;
THREAD3's command line runs the same checks as the web page; you, the editor,
approve. Nothing here needs an API key: the agent drafts with whatever model
your agent subscription gives it.

There are two ways to work:

- **Interactive.** The agent drafts one stage, then stops. You read the
  draft, approve it or send it back, and ask for the next stage.
- **Autopilot.** The agent drafts every stage in turn. THREAD3 checks each
  draft, sends it back to the agent with the problems it found, and approves it
  when it passes. It stops when the edition is finished or when it needs you.
  Every stage it approves is marked *unreviewed* until you approve it yourself.

You can switch between them at any time, and between either of them and the
web page: all three work on the same project file.

## 1. Set up

1. **Fork** the repository on GitHub (the Fork button on
   `github.com/kmpenner/THREAD3`), then clone your fork:
   ```bash
   git clone https://github.com/YOUR-NAME/THREAD3.git
   ```
   ```bash
   cd THREAD3
   ```
2. **Install.** You need Node 20 or later.
   ```bash
   npm install
   ```
3. **Check.** Every test should pass.
   ```bash
   npm test
   ```
4. **Open your agent in the folder** (for Claude Code: run `claude` in the
   `THREAD3` folder). The agent finds THREAD3's three skills by itself, in
   `.claude/skills/` (Claude Code) and `.agents/skills/` (Codex and others):
   - `t3-getting-started`: makes a project with you;
   - `t3-stage`: drafts one stage;
   - `t3-autopilot`: runs the whole edition.
5. **Optional: your own sources.** If you have access to sources the agent
   may use when it looks for material (a library's scans, your own photos),
   list them in plain words in `.thread3/sources.md`. Git ignores that file,
   so your list stays private even in a public fork.

Your projects live in `projects/`, which git also ignores: manuscript images
and unpublished work do not go to GitHub unless you decide to put them there.

## 2. Start a project

Tell the agent: *"Get me started on a THREAD3 edition."* It will ask for the
witness (name and shelfmark) and the section to edit, and run for you:

```bash
node cli/thread3.mjs new projects/NAME --witness "British Library, Zweig MS 169" --section "Front page"
```

Then add the page images and anything else the agent may use. **Only you add
materials** (Autopilot may add materials it finds, marked as found by the
agent, for you to check). Give each its source and licence:

```bash
node cli/thread3.mjs material projects/NAME --image page1.jpg --label "f. 1r" --provenance "BL digitised manuscript, public domain"
```

A second image of a page you already added (a sharper scan, a UV image) is
not a new page: say which material it belongs with, and each stage reads both
images of that page together:

```bash
node cli/thread3.mjs material projects/NAME --image page1-max.jpg --same-page R1 --label "f. 1r, full size" --provenance "…"
```

## 3. Work interactively

The stages run in this order: orient, plan, odd (the edition's schema),
catalogue, layout, transcribe, reread, normalize, annotate, entities, collate,
apparatus, translate, parallels, commentary, assemble, publish. Plan decides
which ones your edition needs; the others are skipped.

For each stage:

1. Ask the agent: *"Do the orient stage of projects/NAME"* (it uses the
   `t3-stage` skill). It prepares a task, reads the instructions and the
   images, writes its draft, and runs the checks. It tells you what they
   found.
2. Read the draft. It is in `projects/NAME/tasks/STAGE-N/reply.md`. To see it
   in the web page instead, run `npm run serve`, open
   <http://localhost:8000/modules/edition/>, and in the Project panel use
   **Import…** to choose `projects/NAME/project.json`.
3. Decide. These commands are yours; the agent never runs them:
   - approve:
     ```bash
     node cli/thread3.mjs approve projects/NAME orient
     ```
   - send it back with what to change (the agent then drafts again):
     ```bash
     node cli/thread3.mjs return projects/NAME orient --feedback "The date is in the heading, not the closing."
     ```
   - correct it yourself, one block at a time:
     ```bash
     node cli/thread3.mjs curate projects/NAME orient WORK --file my-fix.xml
     ```
4. Go on to the next stage. Each stage sees only what you approved in the
   earlier ones, so a stage you approve carelessly misleads all the later
   ones. Start a fresh agent session for each stage if you can: the agent
   should learn about the witness only from what you approved.

To see where the project stands at any time:

```bash
node cli/thread3.mjs status projects/NAME
```

To change a stage you already approved, reopen it and say why. The reason
goes to the agent's next draft:

```bash
node cli/thread3.mjs reopen projects/NAME transcribe --why "Line 4 reads 'cause', not 'causé': the hand writes no accent."
```

Later stages that depend on it become *stale*. Each is checked again; if it
still passes, it is kept; if not, it needs redrafting.

## 4. Work on Autopilot

Tell the agent: *"Run projects/NAME on Autopilot."* It uses the
`t3-autopilot` skill and starts the run with your agent and model named, so the
project records who drafted what:

```bash
node cli/thread3.mjs autopilot projects/NAME start --harness claude-code --model MODEL-NAME
```

(`--from STAGE` starts at a later stage; `--redrafts N` sets how many tries
a stage gets before Autopilot gives up, three by default.)

The agent then loops on its own: it asks THREAD3 for the next action, drafts
the stage, hands the draft back, and THREAD3 checks it and decides:

- **Passes** → machine-approved (marked unreviewed), on to the next stage.
- **Fails** → back to the agent with exactly what failed, to fix and resubmit.
- **Needs material** (a better scan, a published edition) → the agent looks
  for it in open sources and in your `.thread3/sources.md`, adds what it
  finds (marked as found by the agent), or explains why it could not.
- **Stuck** → Autopilot stops, switches back to interactive, and the agent
  tells you why. It stops when a stage still fails after its redrafts, when
  the first page's transcription is mostly unreadable, when a stage has only
  overview images, or when approval fails. Do not just restart it: fix
  what it names (a better image, a reopened stage with a reason), then start
  again `--from` that stage.

Autopilot never overrides you. A stage you approved yourself is never
redrafted; if a later change makes it fail a check, Autopilot names it and
leaves the fix to you (`reopen … --why`).

To check on a run, or stop it:

```bash
node cli/thread3.mjs autopilot projects/NAME status
```

```bash
node cli/thread3.mjs autopilot projects/NAME stop
```

**When it finishes, review it.** Read each stage marked unreviewed, in order,
and approve it, return it or reopen it, exactly as in interactive work. An
edition is yours only after you have approved every stage. Things checks
cannot catch, so read for them yourself:

- an accent, letter or word the transcription added that the hand does not
  have (Reread, the second blind reading against the image, is the safeguard;
  don't skip it: Autopilot's finish message warns when it was skipped);
- a translation or a commentary claim that is fluent but wrong;
- anything marked "from memory, unverified".

## 5. Read and publish the edition

Once Assemble (and, for the introduction, Publish) is approved, make the
reading edition, as HTML and PDF, from the approved stages:

```bash
node cli/thread3.mjs pdf projects/NAME --out projects/NAME/edition.pdf
```

The PDF needs Chrome or Chromium installed (set `CHROME` to its path if it is
not found). It gives the introduction; then page by page the image beside the
diplomatic transcription with numbered lines, followed by the edited text with
notes as footnotes beside the translation; then the parallels, commentary and
bibliography. The full TEI document is the Assemble stage's output; the web
page can also export it and publish it as a site.

## Good to know

- **Who may do what.** The agent writes drafts, and on Autopilot it may add
  materials it found. Approving, returning, correcting, reopening and adding
  your own materials are yours. The skills tell the agent so, and the
  project records who did each thing.
- **The word list.** If you give the project a list of known Syriac words
  (`wordlist DIR --file FILE`), look at the result yourself with
  `wordlist DIR --show`. Do not ask the agent to, and do not let it read the
  list: its readings should come from the image.
- **Cost.** The agent drafts with your agent subscription's model. THREAD3
  itself calls no paid service from the command line.
- **A model for each stage.** Each stage has an effort tier: *high* where
  reading the witness or the scholarship decides the edition (orient,
  transcribe, reread, translate, commentary), *low* where the work is
  mechanical (catalogue, layout, apparatus, assemble, publish), *medium*
  for the rest. To draft each tier with a different model, copy
  `.thread3/models.example.json` to `.thread3/models.json` (git ignores it)
  and name your harness's model for each tier. The agent then drafts each
  stage in a subagent on that model, where its harness allows, and
  `run.json` records the model that drafted. With no file, every stage uses
  the session's model. A project can change a stage's tier in its
  `effort` field, e.g. `"effort": {"parallels": "high"}`.
- **Moving between agent and page.** In the web page, **Export this
  project** and save the file over `projects/NAME/project.json` to continue
  with the agent; **Import…** goes the other way.
- **Updating your fork.** Fetch improvements from the original repository
  now and then (GitHub's *Sync fork* button); your projects are untouched,
  since they are not in git. Run `npm test` after updating.
- **Command reference.** Run `node cli/thread3.mjs` with no arguments.
