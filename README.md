# THREAD3

A manuscript workbench inspired by VMR CRE (the Virtual Manuscript Room collaborative research environment): a static, server-free site (IndexedDB storage, GitHub Pages hosting) whose centre is a **guided edition** in which human and language model share the work.

For the projects, standards, data and people THREAD3 has drawn on — from its NTVMR/VMR starting point onward — see [ACKNOWLEDGMENTS.md](ACKNOWLEDGMENTS.md).

## Guided edition: human and LLM, phase by phase

`modules/edition/` takes one section of one witness through seventeen phases, drawn from the editio-bench v2 and v3 benchmarks (Research/IDG): orient, plan, odd (schema), catalogue, layout, transcribe, reread, normalize, annotate, entities, collate, apparatus, translate, parallels, commentary, assemble, publish.

Every phase is a cycle:

1. **Guide** — the editor tells the model what matters here (conventions, traps, sources).
2. **Draft** — the LLM drafts the phase's output from the supplied materials and approved earlier work, and requests what it lacks.
3. **Curate** — the editor corrects the draft, helped by the benchmark's automatic checks (unearned confidence, words not in the witness, same-language "translation", unsourced parallels, dangling pointers, malformed TEI), then either sends it back with more guidance for another cycle or approves it.

Approval moves the project to the next phase, which again opens with guidance. The reread phase first makes a blind independent reading. Assemble splices the approved parts into one TEI document. The model is any OpenAI-compatible endpoint (OpenRouter by default; the key stays in the browser); with no key, each prompt can be copied into a chat model and the reply pasted back. Logic: `js/thread3-edition.js`; client: `js/thread3-llm.js`; skill: `data/skill/SKILL.md` (editio-bench v3).

### First run, scopes, deterministic tools, publishing, and collaboration

- **Sample edition and scopes:** The start screen offers a finished 15-phase sample edition (`data/sample/marchalianus-p175.json`, Isaiah 1:16b–24a in Codex Marchalianus) so new editors can inspect every prompt, draft, check, and correction before starting their own work, plus four scope presets (*Full edition*, *Critical text with apparatus*, *Text and translation*, *Diplomatic transcription*) that switch unneeded phases off at creation.
- **Deterministic baseline, witness import (`js/thread3-baseline.js`, `js/thread3-tools.js`):** Rather than relying on model memory for collation or regularisation, THREAD3 aligns witnesses deterministically with Needleman–Wunsch, learns regularisation rules into an editable ledger, checks annotations and authority links, and validates the assembled TEI against `tei_all.rng` (via `xmllint-wasm`). Editors can add comparison witnesses to their browser library by pasting verse-numbered text, or loading TEI `<ab n="…">`. Printed or handwritten pages read by an outside OCR/HTR tool come in as PAGE XML, ALTO or hOCR.
- **Visual curation (`js/thread3-teiedit.js`, `js/thread3-colledit.js`):** Curators edit TEI markup, variant units, witness support, and regularisations in visual workspaces alongside OpenSeadragon page images, with check warnings that jump straight to the offending passage in the source (`Alt+N` / `Alt+P`), line-by-line draft-vs-curated `Diff` mode (`Alt+D`), a pinned conventions & standards strip directly above the editor, and `<facsimile>` line-to-zone synchronization (clicking a line number pans/zooms the page image to that line).
- **Form editors for identification and phase briefs (`js/thread3-formedit.js`):** Orient's identification and Plan's phase briefs are JSON in the project, but curators edit them as forms: each identification claim with its confidence and verification flag, and each later phase's goal, inputs, conventions, traps, and checks. The JSON source stays one click away.
- **Cost & token tracking, streaming, publishing, and project reports (`js/thread3-publish.js`):** The phase rail tracks cumulative and per-phase token usage and cost, while the guide step estimates prompt size and cost before sending, and drafting streams token/block progress live. Completed editions export as `edition.xml`, as a self-contained reading-edition web page (`edition.html`, with a CSS-only multi-view toggle for *Normalized*, *Diplomatic*, or *Diplomatic + Normalized + Translation*), as Word (`.doc`) or LaTeX (`.tex`), as a W3C/IIIF Open Annotation List, or directly into the browser's local workbench database (`T3BASE.publishToWorkbench`) for Catalog, Workspace, and Collate. A phase-by-phase project report (`report.html` and `report.csv`) records drafts, models, time, cost, checks raised, and line-level edit distance between the model's draft and the approved work.
- **IIIF manifest import, review flags, backups, and collaboration without accounts:** Materials can be populated directly from any IIIF Presentation v2/v3 manifest (`T3ED.parseIIIFManifest`). Phases can be flagged as *Needs review* (`⚑`) with reviewer notes (`T3ED.markNeedsReview`). Projects live in IndexedDB (`thread3-editions`) with one-file full backups, 3-day unbacked-work reminders, and optional live autosave to a local directory via the File System Access API. Editors can export or import individual phase packets (`T3ED.exportPhase` / `T3ED.importPhase`) with reviewer attribution and notes, or merge two copies of a project phase by phase (`T3ED.mergeProject`).

## The site

The Guided Edition covers all seventeen phases in its own workspace. Beside it are two views onto the whole library, and a **Library tools** page for the library's own records:

| Tool | Module |
| --- | --- |
| Edition | `modules/edition/` (the seventeen phases) |
| Library search | `modules/catalog/` (search the library, including imported witnesses and published editions) |
| Collation | `modules/collate/` (word alignment, variants, agreement matrix; the Collate phase's baseline) |
| Library tools | `modules/library/` (links to the three pages below) |
| Library tools › Records | `modules/documentdetails/`, with tabs for features, page indexing, shelf holdings and institutions (`modules/institution/`) |
| Library tools › Library transcription | `modules/transcriptedit/` (a library manuscript's TEI, saved per verse) |
| Library tools › Page viewer | `modules/workspace/` (page images beside the transcription) |

Storage is IndexedDB (`js/vmr-db.js`); `js/vmr-api.js` answers the tools' service calls locally, so the site needs no server.

For THREAD3's programmable surfaces —
the static JSON API in published sites, the read-only MCP server, the
JavaScript globals (`T3ED`/`T3TOOLS`/`T3PUB`/…), and the CLI — see
[`docs/API.md`](docs/API.md).

## Sample data

`data/seed/demodata.json` is THREAD3's own output: Isaiah 1 in two Vatican
witnesses, Codex Marchalianus (Q, Vat. gr. 2125, p. 175: 1:16b–24a) and Codex
Vaticanus (B, Vat. gr. 1209, p. 1003: 1:7b–28a), each taken through the guided
edition with an LLM. B's 1:7b–15 and 1:27–28a, outside the edited section, were
transcribed by hand from the image so that the page's transcription is whole.
`tools/sample-from-projects.mjs` rebuilds it from the saved projects. Page images
are linked from the library's IIIF server, never copied; they are © Biblioteca
Apostolica Vaticana.

## Running it

### 1. Get the files (no Git experience needed)

**Option A — Download as a ZIP (easiest):**
1. On this GitHub page, click the green **Code** button near the top right.
2. Click **Download ZIP**.
3. Unzip the downloaded folder somewhere easy to find (for example, your Desktop or Documents folder).

**Option B — Clone with Git:**
1. Install [Git](https://git-scm.com/downloads) if you don't have it yet.
2. Open your terminal (**Terminal** on Mac/Linux, or **Command Prompt** / **PowerShell** on Windows).
3. Move to the folder where you want to put the project (for example, `cd Desktop`), then run:
   ```bash
   git clone https://github.com/kmpenner/THREAD3.git
   cd THREAD3
   ```

### 2. Start the local web server

THREAD3 is a static site, but it must be served over `http://` rather than opened as a file — loading the demo data uses `fetch()`, which browsers block for local `file://` pages.

In your terminal, inside the `THREAD3` folder, run:

```bash
python3 -m http.server 8000
```

*(If you have Node.js installed, `npm run serve` does the same thing.)*

Then open <http://localhost:8000/> in your browser and click **Load demo data** to populate the database with the sample data.

### With your own AI agent

To make an edition with Claude Code, Codex or another coding agent drafting the stages, interactively or on Autopilot, see [docs/AGENT_GUIDE.md](docs/AGENT_GUIDE.md).

## Tests

```
npm install          # dev-only test dependencies
npm test             # storage, API, search and versification layers (node)
npm run test:browser # drives the module pages in headless Chrome
npm run test:all     # both
```

`npm test` runs against the bundled sample data rather than fixtures, which is
what catches store definitions whose keys would merge or drop records.

`npm run test:browser` needs a browser downloaded once:

```
npx puppeteer browsers install chrome
```

It loads the demo data and drives each module page the way a user would. This
matters more than it sounds: the node tests never execute a line of the module
UIs, and the first browser run found two bugs they could not have caught - a
module that rendered completely blank, and a missing image asset.
