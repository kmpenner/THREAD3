# THREAD3 User Manual

THREAD3 is a static, browser-based scholarly manuscript workbench inspired by VMR CRE (the Virtual Manuscript Room collaborative research environment), hosted at <https://kmpenner.github.io/THREAD3/>. Its centre is the **Guided Edition**, which takes one section of one written witness — a manuscript page, papyrus, inscription, or print — through seventeen structured phases to a finished TEI P5 digital edition. In every phase, a language model drafts and you decide.

Nothing is uploaded to a THREAD3 server, because there is none. Projects, library records, and settings live in your browser's IndexedDB storage. Manuscript images are referenced by URL and never copied to a server. Your API key is sent only to the model endpoint you choose.

For deployment, hosting, testing, and system administration, see the [Operator's Instruction Manual](OPERATORS_MANUAL.md).

---

## 1. Before You Start

### Connecting a language model
Open **Edition**, then select the **Model** tab in the right-hand panel:

- **Provider picker & Endpoint:** Choose a preset from the provider picker (including free-tier providers with direct links to obtain an API key) or enter any OpenAI-compatible API endpoint. OpenRouter (`https://openrouter.ai/api/v1`) provides access to most models with a single key.
- **API key:**
  - With OpenRouter, click **Sign in with OpenRouter** to obtain a scoped key without copying and pasting; you can revoke it anytime on openrouter.ai.
  - A manually pasted key is kept for the current browser tab only and forgotten when the tab closes.
  - To retain a key safely, use **Save key to password manager** (Chrome/Edge encrypt it with your OS keyring) and later **Use saved key**. Alternatively, tick **Remember on this device** (stored unencrypted in browser storage). **Forget key** removes it.
  - Set a spending cap on your key at your provider to limit exposure.
- **Model:** Click **Refresh models** (or set the endpoint and key) to populate the model dropdown dynamically from the endpoint; if the model you have typed is not in the endpoint's list, Refresh models says so. **Save** (and picking a frontier model, or setting a per-phase model) sends one tiny test completion so a dead key or misspelled model id fails there rather than at the first real draft — the result shows as a ✓/✗ badge by the model name, and **Test connection** repeats it on demand. Models must support image input (vision) for the page phases (Layout, Transcribe, Reread, Normalize); **Test script reading…** checks that separately against one of your page images.
- **Reasoning effort:** Optional (`low`, `medium`, `high`, or model default).

### Working without an API key (copy-paste mode)
Leave the API key empty. Every phase displays its full prompt:
1. Click **Copy prompt** (the prompt size is shown alongside it).
2. Paste it into any chat interface (ChatGPT, Claude, Gemini, etc.) in another tab.
3. Copy the model's reply and click **Paste reply** in THREAD3 (if the browser blocks clipboard reads, the cursor moves to the reply box for `Ctrl+V` / `⌘V`), then confirm with **Use this reply**.

### Images and materials
You need page images reachable by URL (such as a library's IIIF server — BAV, BnF, British Library, etc.) or image files uploaded from your computer.

### Backups and autosave
Because projects live in browser storage, clearing site data deletes them:
- Click **Back up all projects** in the phase rail (one JSON file for all projects) or **Project → Export this project** for a single project.
- THREAD3 reminds you if you have unbacked work older than 3 days.
- In supported browsers (Chrome/Edge), you can enable **live autosave to a local folder** in the **Project** tab via the File System Access API.

---

## 2. First Run: Explore the Sample Edition

On the Edition start screen, click **Open the finished sample**. It loads a completed edition of Isaiah 1:16b–24a on p. 175 of Codex Marchalianus (`data/sample/marchalianus-p175.json`). Click through the phases in the left rail to inspect prompts, drafts, automatic checks, curation edits, and published outputs. Click **Close sample** to return to the start screen.

---

## 3. Creating a Project

On the Edition start screen:

1. **Describe your project (optional):** Describe what you want to edit in plain prose and click **Suggest the settings**. The model proposes the scope, phases, witness, section, title, languages, and notes, listing any uncertainties. Nothing is created until you review the form and click **Create project and begin**.
2. **Witness:** Name the object as precisely as possible (e.g., *Codex Marchalianus (Vatican City, Biblioteca Apostolica Vaticana, Vat. gr. 2125)*).
3. **Section:** Specify the passage or folios to edit (e.g., *p. 175 (Isaiah 1:16b–24a)*). See [§9](#9-how-much-to-take-at-once) on sizing.
4. **Title, language, translation language, and notes** (optional).
5. **Scope preset:**
   - **Full edition:** all 19 phases.
   - **Critical text with apparatus:** switches off Annotate, Entities, Translate, Parallels, and Commentary.
   - **Text and translation:** switches off Annotate, Entities, Collate, Apparatus, Parallels, and Commentary.
   - **Diplomatic transcription:** switches off Normalize, Annotate, Entities, Collate, Apparatus, Translate, Parallels, and Commentary.
   - Expand **Choose the phases yourself** to toggle individual optional phases (Orient, Plan, and Assemble always run). If the text's language matches the target translation language, Translate is unticked automatically. The scope stays editable after creation: the **Project** tab's **Scope** list toggles any phase not yet approved off (with the reason recorded) or back on, and a skipped phase can always be reopened. Excluding a phase is also possible by setting its brief's `applicable` to false at Plan (or in a later `PLAN CHANGES`), and by **Skip this phase** on the phase itself.
6. Click **Create project and begin**.

### Adding materials
Open the **Materials** tab in the right-hand panel and click **Add material…**:
- **IIIF manifest:** Paste a IIIF Presentation v2 or v3 manifest URL (or JSON), click **Load**, and tick the canvases you want. Label, provenance, and metadata are populated automatically.
- **Image URLs or local files:** Paste one URL per line or upload images from disk.
- **Text or files:** Paste text (e.g., a printed edition, catalogue entry, or prior transcription) or attach text files.
- **OCR/HTR output:** THREAD3 has no OCR of its own. Read pages with Kraken, eScriptorium, Transkribus or Tesseract and import the PAGE XML, ALTO or hOCR.

The model cites materials by ID (`R1`, `R2`, …). Anything not grounded in supplied materials must be marked as recalled from memory.

### Importing existing work (TEI, PAGE XML, ALTO, hOCR)
In **Project → Import other formats…** (open it, then drop a file or click to browse), you can import TEI files from Transkribus, FromThePage, eScriptorium, oXygen, or elsewhere, as well as PAGE XML, ALTO, and hOCR layout/transcription files:

| Recognised structure | Maps to phase |
| --- | --- |
| `<schemaSpec>` | Schema |
| `<msDesc>` | Catalogue |
| `<facsimile>` / PAGE XML / ALTO / hOCR | Layout / Transcribe |
| `<div type="edition" subtype="diplomatic">` or `<lb>`/`<pb>` body | Transcribe |
| `<div type="edition" subtype="normalized">` or prose body | Normalize |
| `<listApp>` or `<div type="apparatus">` | Apparatus |
| `<div type="translation">` | Translate |
| `<div type="commentary">` | Commentary |
| Full `<TEI>` document (unticked by default) | Assemble |

Ticked parts become approved phases, are checked automatically, and are flagged `⚑` if checks find issues. Existing drafts are unticked by default so nothing is overwritten accidentally. Any approved phase can also be exported with **Export this phase as TEI**.

---

## 4. The Phase Cycle: Guide, Draft, Curate

Every phase follows three steps shown in the phase bar. You can click **Guide** from Draft (cancels the call) or from Curate (keeps the draft so you can return to **Curate** without redrafting).

### 1. Guide (you)
- Review **The plan's brief for this phase** (goal, inputs, conventions, traps, checks).
- Add guidance in plain language (e.g., *"Mark every nomen sacrum; treat the marginal gloss as a second hand"*).
- For multi-page sections in Layout, Transcribe, and Reread, tick **Draft page by page** to send one image per prompt and merge the replies automatically.
- Check the live **token and cost estimate**, then click **Draft** (or **Draft in another chat**, to paste the prompt into any chat model yourself).

### 2. Draft (model)
- Output streams live block by block; you can cancel at any time.
- If the model hits its output limit, THREAD3 automatically requests continuations (up to 3 times). If still incomplete, a **truncated** error is raised.
- If the provider rate-limits or is busy, THREAD3 retries automatically with exponential backoff (2, 4, 8, 16, 32 seconds).

### 3. Curate (you)
The draft arrives in structured blocks (`WORK`, `NOTES`, and phase-specific blocks such as `IDENTIFICATION`, `BRIEFS`, `DECISIONS`, `PLAN CHANGES`, `REQUESTS`).

#### Automatic checks and the Approval Sheet
Checks appear above the blocks (`✓` ok, `⚠` warning, `✕` error):
- Click any check link (or press `Alt+N` / `Alt+P`) to jump directly to the passage in Source.
- **Quick fixes:** Where applicable, checks offer one-click actions (e.g., **Wrap in `<p>`** for loose text in element-only elements, **Reopen Schema** when a brief or draft uses a forbidden element, **Supply…** on open material requests, or side-by-side **Line-count** resolution choices).
- **Mechanical ink line counts:** In Layout, Transcribe, and Reread, THREAD3 counts lines of writing from the image pixels (projection profile, requiring CORS-enabled images) and compares them against the model's `<lb/>` count. If a page has heavy damage or drawings, click **Set aside** under its image in Materials.
- **Recalled-text detection:** Flags transcriptions that match a supplied printed text too closely letter-for-letter.
- **Background TEI validation:** Validates `WORK` against TEI P5 (`tei_all.rng`) as you edit.
- **Approval gate:** Before **Approve and continue** is enabled, open issues (errors, unverified claims, open requests, or unresolved reread disagreements) must be resolved or explicitly acknowledged/deferred in the approval sheet.

#### Visual editors and views
Switch modes from each block's header:
- **Editor (visual TEI):** Displays markup inline with a phase-specific toolbar (`<lb>`, `<cb>`, `<pb>`, `<unclear>`, `<supplied>`, `<gap>`, `<abbr>`, `<choice>`, `<add>`, `<del>`, `<persName>`, `<placeName>`, etc.). In Layout, Transcribe, Reread, and Normalize, an **OpenSeadragon** deep-zoom viewer sits beside the editor; clicking a line number pans to its `<facsimile>` zone.
  - **Enhance** applies greyscale, contrast stretch, and deskewing in the viewer. **Send enhanced image to model** is off by default (cleaner images of well-known pages can tempt models to recite printed editions).
- **Identification** (Orient) and **Phase briefs** (Plan): Structured form editors instead of raw JSON.
- **Collation** (Collate, Apparatus): Variant-unit table for moving witness support, regularizing, merging, and splitting units.
- **Regularization** (Normalize): Groups every regularization, expansion, and correction by form for bulk review.
- **Translation alignment** (Translate): Click-to-link word/phrase alignment between source text and translation, with coverage checks and highlight synchronization.
- **Read:** Rendered reading preview.
- **Source / Edit:** Raw XML or text (`Alt+E`).
- **Diff:** Line-by-line comparison of your edits against the model's original draft (`Alt+D`).

A **pinned conventions strip** above `WORK` keeps your approved editorial standards visible while curating.

#### Preview before you approve
**Preview** (beside **Approve and continue**) shows the edition as a reader would see it, one page at a time. It is built from your draft and the work already approved in other phases.
- Tick **Image**, **Diplomatic** and **Full text** in any combination. The views sit side by side when the window is wide and stack when it is narrow. A greyed-out toggle names the phase that will supply that view.
- **Before / After** switches the text views between the approved state and your draft. The image is not affected.
- The preview updates only when you press **Refresh**, never while you type. Drag the pane's lower edge to resize it.
- **Pop out** moves the preview into its own window, which you can move and resize. Closing that window puts the preview back below the sheet.
- Until Assemble is approved, the header is a minimal one built from the identification, Catalogue and Apparatus, and a note lists what later phases will add.
- Student view opens the preview automatically. You can approve a phase without opening it.

#### Completing, redrafting, or reopening a phase
- **Approve and continue →** locks in your curated blocks, records your measured edit rate (model error rate), and advances to the next phase.
- **Redraft** sends the model its previous draft, your edits, any newly supplied materials, and anything you wrote under **Ask the model for changes** (folded until you open it). WORK, NOTES and PLAN CHANGES are folded too; open one to read or edit it. **Before you approve** stays open while anything there needs fixing or ticking.
- **Flag for review (`⚑`)** marks a phase for a collaborator; the flag travels with exported phase packets.
- **Reopening & staleness:** Reopening an earlier approved phase marks downstream phases **stale** so you know what depends on the changed output. Stale phases gate final approval until reviewed or re-approved.

---

## 5. The Seventeen Phases

| # | Phase | Output | What to check while curating |
| --- | --- | --- | --- |
| 1 | **Orient** | Identification (work, witness, date, script, language) & editorial standards | Filled in by the project setup and approved when the project is created (it waits in Orient only if the setup fails a check); reopen it to revise. Every later phase follows its standards. |
| 2 | **Plan** | Per-phase briefs (goal, inputs, conventions, traps, checks) | Conventions and traps specific to your witness; switch off inapplicable phases. |
| 3 | **Schema** | TEI ODD customization (`<schemaSpec>`) | Required modules, elements, and closed attribute value lists. |
| 4 | **Catalogue** | TEI `<msDesc>` | Shelfmark (checked against IIIF manifest), dimensions, hands, provenance, authority links (VIAF/Wikidata/GeoNames). |
| 5 | **Layout** | `<facsimile>` zones, columns, `<measure unit="lines">` | Line counts against the image and mechanical ink profile. |
| 6 | **Transcribe** | Diplomatic transcription (`<lb>`, `<pb>`, abbreviations, hands) | Letters against the image; unclear vs. supplied; line-count agreement with Layout. |
| 7 | **Reread** | Blind second reading adjudicated against Transcribe | Every disputed line must be resolved in `DECISIONS` and `WORK`. |
| 8 | **Normalize** | Regularizations, expansions, word division, accents | Every change explicitly encoded (`<choice>`), not silently altered. |
| 9 | **Annotate** | Structural, grammatical, or interpretive markup | Avoid over-interpretation; exportable as CoNLL-U or AGLDT treebank (Arethusa). |
| 10 | **Entities** | `<persName>`, `<placeName>`, `<date>`, authority links | Verify each Wikidata/authority URI resolves to the right entity. |
| 11 | **Collate** | Deterministic Needleman–Wunsch alignment + variant classification | Confirm no reading is attributed to a witness that lacks it; skip Collate+Apparatus if single-witness. |
| 12 | **Apparatus** | Critical `<listApp>` | Lemmata, witness sigla, and variant types (orthographic, substantive, transposition). |
| 13 | **Translate** | Unit-aligned translation | Check proportion warnings (added/dropped text) and word-level alignments. |
| 14 | **Parallels** | Text-reuse and parallel passages | Review candidates found in your materials and other projects; check unverified flags. |
| 15 | **Commentary** | Scholarly notes on readings, language, and translation | Verify sources, `<quote>` lemmata, and `@target` anchors. |
| 16 | **Assemble** | Complete TEI P5 document (`<include stage="…"/>` spliced) | Dangling pointers and full `tei_all.rng` RELAX NG validation. |
| 17 | **Publish** | `<front>` matter (introduction, sigla) & publication settings | Claims in the introduction, licence, reading views, and target export formats. |

---

## 6. Witnesses, Interoperability, and the Library

### Adding comparison witnesses (Collate)
Collation draws only on your project's materials (never a hidden corpus). In Collate, click **Add a witness**, enter a siglum, and either:
- Paste verse-numbered text (`Isa 1:16 …`, `1:16 …`, or bare `16 …`);
- Load TEI XML with `<ab n="…">` or `<div n="…">` (e.g., CLLG/CTS corpora); or
- Import OCR/HTR output (PAGE XML, ALTO, hOCR) from an outside tool such as Kraken or Tesseract.

### Interoperability formats
- **Translate:** Word popups link lemmas to Logeion/LSJ; export alignments as **NAACL**, **TMX**, **Alpheios JSON**, or **translation-pairs TSV**; score alignments against a gold standard.
- **Annotate:** Export **CoNLL-U** and **AGLDT treebank XML** (for Arethusa).
- **Parallels:** Export normalized text as **Tesserae `.tess`**.
- **Commentary:** Import/export **W3C Web Annotation JSON-LD** (Recogito, CATMA, Digital Mappa), import **Hypothes.is** API JSON (with automatic quote-to-`<w xml:id>` anchoring), and convert **Zotero CSL JSON** to TEI `<listBibl>`.
- **Collate:** Export **CollateX JSON**.
- **IIIF:** Import IIIF Presentation v2/v3 manifests; export **W3C/IIIF Open Annotation Lists** and **IIIF Presentation 3 manifests**.

### Site navigation
The top navigation bar provides:
- **Edition** (`modules/edition/`) — the 17-phase Guided Edition workspace.
- **Library search** (`modules/catalog/`) — faceted search across manuscripts in your browser's local library (including published editions and demo data).
- **Collation** (`modules/collate/`) — standalone word-alignment, variant, and agreement-matrix tool.
- **Library tools** (`modules/library/`) — links to **Records** (`modules/documentdetails/`, plus Features, Indexing, Shelf instances, Institutions), **Library transcription** (`modules/transcriptedit/`), and **Page viewer** (`modules/workspace/`).

---

## 7. Outputs, Reports, and Collaboration

### Edition exports
From **Assemble** or **Publish**:
- **`edition.xml`** — validated TEI P5 XML (and **`odd.xml`** from the approved Schema phase).
- **Website (`.zip`)** — self-contained static site (`index.html`, `tei.html` CETEIcean view, `edition.xml`, `odd.xml`, `README`), ready for GitHub Pages or any web host. It also carries `versions.html` (variation units comparatively and as pure per-version texts), a static JSON API under `api/` (`documents`, `units`, `entities`, `factoids`, `versions`, `manifest`; specified in [`API.md`](API.md) §1), `edition.ttl` (an RDF dump), and `evt/` (a generated EVT 3 configuration pack).
- **Web page (`edition.html`)** — single-file reading edition with CSS-only view switching (*Normalized*, *Diplomatic*, *Diplomatic + Normalized + Translation*), interlinear alignment, word popups, apparatus, and commentary. Its toolbar's **Presentation** select (*Form* / *Structure* / *Content*) hides apparatus rows, marginal notes and page furniture as you go further from the encoded form.
- **PDF** — opens the reading edition in print view for *Save as PDF*.
- **Word (`.docx` / `.doc`)** and **LaTeX (`.tex`, XeLaTeX)** — formatted for publication or typesetting.
- **Publish to workbench** — writes the finished edition into your browser's local library for Library search, Page viewer, and Collation.

### Reports and collaboration without accounts
In the **Project** tab:
- **Download report (`report.html` / `report.csv`)** — full audit trail: models, cycles, token counts, costs, checks raised, reviewer notes, and measured edit rates per phase.
- **Export / Import project (`.json`)** — full project backup and transfer.
- **Share a phase / Merge project** — export a single phase packet with reviewer attribution and notes, or merge two copies of a project phase by phase.

### Autopilot: a whole edition with no editor
In the **Project** tab, **Autopilot** (hidden when *Work without AI* is on or no model key is set) runs every phase you have not approved, in order, with the model set in the model panel. Set a spending cap (default US$5), the redrafts allowed per phase (default 3) and the phase to start from, then **Start**; **Stop** ends the run after the current call. While it runs, the page follows the phase Autopilot is working on (the rail marks it "Autopilot now"); opening another phase stops following, and a **Follow** button in the page head resumes it. A phase Autopilot owns — from drafting through checking to machine-approval or redraft — is view-only until it lets go, and drafting by hand is refused while a run is in progress. When the run ends, the page stays on the last phase it worked on.
- Each phase is drafted and checked. A draft with errors is redrafted with the errors as guidance; every redraft is logged with the problem that caused it. Still errors after the last redraft: the run stops and leaves the phase as a draft for you.
- Materials requests: Autopilot takes the folios or pages a request names from a IIIF manifest the project already has, if that server allows cross-site requests. It declines the rest ("No curator available"); the report says whether a source was blocked. Materials it adds are labelled *found by Autopilot*.
- A phase that passes is **machine-approved**: amber on the rail, "machine-approved: not reviewed". Phases you approved are never redone.
- The publication is **unreviewed** until you approve every phase yourself: the TEI carries `revisionDesc status="unreviewed"` and names the model, the web pages and preview carry a banner, and GitHub publishing goes to an `autopilot/<date>` branch, never your default branch.
- To take over a phase, open it and **Approve** (it becomes your approval) or **Reopen** it.
- **Report (JSON)** and **Redraft log (JSON Lines)** download the last run for review or benchmarking.

---

## 8. Working with a CLI Agent (`cli/thread3.mjs`)

Instead of calling a model from the browser, an external agent (such as Claude Code) can draft phases from the command line against an exported `project.json` folder:

```bash
node cli/thread3.mjs new DIR --witness "W" --section "S" [--title T] [--scope full]
node cli/thread3.mjs material DIR [--text FILE] [--image FILE ...] [--label L] [--provenance P] [--preprocess P] [--request Q1]
node cli/thread3.mjs iiif DIR --toml FILE [--out FILE]   # IIIF manifest from a TOML declaration
node cli/thread3.mjs table DIR --file FILE.csv           # a CSV/TSV as a TEI <table> material
node cli/thread3.mjs oai DIR (--url ENDPOINT | --file RESPONSE.xml)  # OAI-PMH harvest as a <listBibl> material
node cli/thread3.mjs ner DIR --file mentions.json        # cluster external NER mentions for Entities
node cli/thread3.mjs attributes DIR --file suggestions.json [--accept NAME:ATTR=VALUE]
node cli/thread3.mjs mcp DIR                             # read-only MCP server (stdio) over the project
node cli/thread3.mjs prepare DIR STAGE [--guidance "..."]   # writes DIR/tasks/STAGE-N/
# Agent reads task folder and writes reply.md + run.json
node cli/thread3.mjs ingest DIR STAGE                       # verifies hashes, records draft & checks
node cli/thread3.mjs curate DIR STAGE BLOCK --file FILE     # editor edits a block
node cli/thread3.mjs approve DIR STAGE                      # editor approves (agent never approves)
node cli/thread3.mjs return DIR STAGE --feedback "..."      # editor requests redraft
node cli/thread3.mjs reopen DIR STAGE                       # editor reopens an approved phase
node cli/thread3.mjs status DIR                             # show project progress
```

`project.json` is identical to the browser's **Export this project** / **Import…** format, so projects move freely between CLI and browser. The complete command reference — Autopilot, project folders, publishing, and the MCP server — is in [`API.md`](API.md) §2 and §4.

---

## 9. How Much to Take at Once & Cost Guidelines

- **Images per prompt:** At most **12 images** per single prompt. Use **Draft page by page** in Layout, Transcribe, and Reread to remove this limit and keep model attention sharp.
- **Output length:** Most models cap single replies around ~32,000 tokens. Markup-heavy phases (Normalize, Annotate, Entities) expand text several-fold.
- **Rule of thumb:** 1–4 pages per project for close diplomatic transcription; up to ~10 pages for shorter texts focused on normalization and translation.
- **Typical cost:** A fast vision model (e.g., Gemini Flash) runs ~$1–$2 for 1–9 pages across all 19 phases; redrafts cost roughly the same as initial drafts. The rail tracks **Spent so far** live.

---

## 10. Interface Controls, Mobile Use, and Keyboard Shortcuts

- **Focus mode** (`Focus` button in the edition toolbar) hides the phase rail and right-hand panel for distraction-free curation.
- **Mobile phones:** On narrow screens, the phase rail collapses into a compact toggleable drawer and all controls scale to touch-friendly targets (≥32 px).
- **Keyboard shortcuts** (press **`?`** or click **`?`** in the toolbar to view the shortcuts dialog):

| Keys | Action |
| --- | --- |
| `Alt+N` / `Alt+P` | Next / previous check location in Source |
| `Alt+D` | Toggle Diff view |
| `Alt+E` | Toggle Source / Edit view |
| `[` / `]` | Previous / next phase |
| `?` | Open keyboard shortcuts help |

---

## 11. Troubleshooting

| Symptom | Cause and remedy |
| --- | --- |
| *"The model call failed…"* / HTTP 429 | Wrong endpoint/key/model, or free-tier rate limit/quota exhausted. Check the **Model** tab, wait for retry, or switch to another model/provider. |
| *"WORK is not well-formed XML"* | Fix the tag mismatch in **Source**, or redraft quoting the XML error. |
| *"Truncated"* error | Output exceeded model token limit even after continuations. Narrow the section or enable **Draft page by page**. |
| Approve button disabled | Open errors, unverified claims, open requests, or stale upstream phases remain. Open the approval sheet to resolve or acknowledge them. |
| No image beside the editor | Add page images in **Materials** (check that image URLs load without CORS/404 errors). |
| Projects disappeared | Browser storage was cleared. Restore from your last **Back up all projects** JSON file. |
| Library search is empty | Open the home **Overview** page and click **Load demo data** (or publish an edition to the workbench). |
