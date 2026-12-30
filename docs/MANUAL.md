# THREAD3 User Manual

THREAD3 is a static, browser-based platform for scholarly editing, inspired by VMR CRE (the Virtual Manuscript Room collaborative research environment), hosted at <https://kmpenner.github.io/THREAD3/>. It is built around the **Guided Edition**, which takes one section of one written witness — a manuscript page, papyrus, inscription, or print — through nineteen structured phases to a finished TEI P5 digital edition. In every phase, a language model drafts and you decide.

No THREAD3 server holds your work. Projects and settings live in your browser's storage. Prompts, materials and page images go to the model endpoint you choose, along with your API key. Some buttons contact other services; the [overview](OVERVIEW.md#data-privacy-and-outside-services) lists them.

For what THREAD3 is for, what it does not do and how to evaluate it, see the [overview](OVERVIEW.md).

For deployment, hosting, testing, and system administration, see the [Operator's Instruction Manual](OPERATORS_MANUAL.md).

---

## 1. Before You Start

### Connecting a language model
Open the **Model** tab in the right-hand panel. Before a project is open, the model settings are shown there on their own.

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

The sample is Isaiah 1:16b–24a on p. 175 of Codex Marchalianus. You need no account and no model key. The page images load from the Vatican Library's server, so you do need to be online.

**It is mostly unreviewed machine work.** An editor approved Orient and Plan. The other thirteen phases with work in them were approved automatically and are marked "machine-approved: not reviewed". Use the sample to see how THREAD3 works, not as a checked edition.

1. **Open it.** On the start screen, choose **Open the sample edition**, or pick **Sample edition (Isaiah, Marchalianus)** in the project menu at the top of any page. This makes your own copy, so nothing you do can damage the original.
2. **Look at the phase list on the left.** It shows each phase's state. Collate and Apparatus have no draft because there is only one witness. Constitute and Review are outside this edition's scope.
3. **Open Orient, then Plan.** Orient identifies the witness and states how sure each claim is. Plan holds the brief that guides each later phase.
4. **Open Transcribe.** Compare the transcription with the page image. Read the checks, then open the cycle history at the foot of the page to see the model, the guidance and the draft.
5. **Open Normalize and Translate.** These show the regularised text, and the translation linked to it.
6. **Open the tabs on the right.** **Materials** lists the ten sources the model was given. **Requests** shows what it asked for.
7. **Open Publish.** Download the web page or the Word file, or choose **Preview website**. Then open **Assemble**, choose **Download edition.xml**, and find `<revisionDesc>` in its header, which records how each phase was made.
8. **Try a change (optional).** Choose **Reopen phase** on any phase and edit it. Later phases that depend on it are marked stale.

To leave the sample, choose **+ New project…** in the project menu.

### A first small edition

Use one clear page and the **Diplomatic transcription** scope, which has the fewest phases.

1. Choose **+ New project…**. Open **Manual project settings**, fill in the witness and section, choose **Diplomatic transcription**, and click **Create project and begin**.
2. In the **Materials** tab, add the page image from a IIIF manifest, an image address or a file.
3. Work through each phase by one of these routes:
   - **With a model key:** set up the **Model** tab ([§1](#1-before-you-start)), add guidance if you wish, and click **Draft**.
   - **Without a key:** copy the prompt into any chat model that can read images, attach the page image there, and paste the reply back ([§1](#working-without-an-api-key-copy-paste-mode)).
   - **Without AI:** tick **Work without AI** and write each phase yourself ([below](#working-without-ai)).
4. In Curate, check the draft against the image, correct it, and deal with the issues listed under **Before you approve**. Then click **Approve and continue**.
5. In Publish, download the edition. Export the project as well, because it exists only in your browser.

---

## 3. Creating a Project

The start screen appears when no project is open, or when you choose **+ New project…**. It offers three ways to begin.

### Describe your project
Describe what you want to edit in plain prose and click **Suggest the settings**. The model proposes the scope, phases, witness, section, title, languages and notes, and lists what it is not sure of. With no model connected, THREAD3 gives you a prompt to copy into a chat model and a box for the reply.

Check every field before you click **Create project and begin**. Creating a project this way approves Orient, so the cycle begins at Plan. If the settings fail a check, the project opens at Orient instead.

### Quick transcription
Use this to turn a page into text without making a project. Paste image links or upload photos, click **Transcribe page(s)**, and correct the result beside the image. Save it as plain text, TEI, a Word file with the image, or a web page with image and text. It does not go through the guided phases, so proofread it against the image.

### Manual project settings
Open this folded panel to fill in the settings yourself:

1. **Work without AI** (optional): see [below](#working-without-ai).
2. **Scope preset**, under *What are you making?*:
   - **Full edition:** all 19 phases.
   - **Critical text with apparatus:** switches off Annotate, Entities, Translate, Parallels, and Commentary.
   - **Text and translation:** switches off Annotate, Entities, Collate, Constitute, Apparatus, Parallels, and Commentary.
   - **Diplomatic transcription:** switches off Normalize, Annotate, Entities, Collate, Constitute, Apparatus, Translate, Parallels, and Commentary.
   - Expand **Choose the phases yourself** to toggle individual optional phases (Orient, Plan, and Assemble always run). If the text's language matches the target translation language, Translate is unticked automatically. The scope stays editable after creation: the **Project** tab's **Scope** list toggles any phase not yet approved off (with the reason recorded) or back on, and a skipped phase can always be reopened. Excluding a phase is also possible by setting its brief's `applicable` to false at Plan (or in a later `PLAN CHANGES`), and by **Skip this phase** on the phase itself.
3. **Witness:** Name the object as precisely as possible (e.g., *Codex Marchalianus (Vatican City, Biblioteca Apostolica Vaticana, Vat. gr. 2125)*).
4. **Section:** Specify the passage or folios to edit (e.g., *p. 175 (Isaiah 1:16b–24a)*). See [§9](#9-how-much-to-take-at-once--cost-guidelines) on sizing.
5. **Title, language, translation language, editorial standards and notes for the model** (optional).
6. Click **Create project and begin**.

To open a project saved earlier, use **Import project…** in the same panel.

### Working without AI
Tick **Work without AI** when you create the project, or later in the **Project** tab. THREAD3 then hides the Model tab and opens each phase for you to write. The checks, visual editors and exports still work.

You can also do this for a single phase: **Write it yourself** skips the model and opens that phase with its blocks ready. In a phase you have reopened, it opens the last draft, so you can correct it by hand.

### Adding materials
Open the **Materials** tab in the right-hand panel and click **Add material…**:
- **IIIF manifest:** Paste a IIIF Presentation v2 or v3 manifest URL (or JSON), click **Load**, and tick the canvases you want. Label, provenance, and metadata are populated automatically.
- **Image URLs or local files:** Paste one URL per line or upload images from disk.
- **A book from Google Books, or any PDF:** Google does not let its page pictures be linked to, so download the PDF from the book's page. Choose it under **Upload files**, look through it for your section, and give the pages of the PDF. If you also give the number printed on the first of them, the images are named by printed page. Put the book's address under **Where it comes from**. Take one PDF at a time, and only the section you are editing. The PDF stays on your computer: only the pages you take are kept, as images. Look first for a copy with a IIIF manifest, at the Internet Archive for example, because that needs no PDF.
  - On the command line, with `pdftoppm` (part of Poppler): `pdf-pages DIR --file BOOK.pdf --pages 30-33 --printed 17 --source "https://books.google.com/books?id=…"`.
- **Text or files:** Paste text (e.g., a printed edition, catalogue entry, or prior transcription) or attach text files.
- **OCR/HTR output:** THREAD3 has no OCR of its own. Read pages with Kraken, eScriptorium, Transkribus or Tesseract and import the PAGE XML, ALTO or hOCR. A line the program found in two or three pieces is rejoined along its slope; the import notes how many, so check those.
  - If you have [Kraken](https://kraken.re) 7 or later on your computer, the command line can do it in one step: `kraken DIR --language Latin` finds the lines, reads them, takes the text in, and prepares the line-by-line check. It works out the columns, and lists what it did not read: folio numbers, marginal notes, a library's footer. Look at that list, because a marginal note may belong in your edition.
  - When you approve another text in Transcribe, THREAD3 keeps the imported one, and Reread lists the lines where they differ: where the new text smooths what the import kept, and where it reads smoothly through a place the import was unsure of. This holds for any PAGE, ALTO or hOCR import.
  - THREAD3 suggests a model for Hebrew, Latin, Greek and Ethiopic, and `--model` takes any other. For a printed Greek edition, use `--model greekPrint`; it goes with a line finder made for the same books, which is used if you have it. On some pages that finder outlines only the foot of a line, which is then read as gibberish; THREAD3 says so, and `--lines own` uses Kraken's own line finder instead. On a page with a printed apparatus, that finder also lets THREAD3 keep the apparatus, the running head, the page number and the verse numbers in the margin out of the text. They stand at the head of the page in zones of their own. With Kraken's own line finder they stay in the text. `--lines` names any other line finder. The models are not part of THREAD3; each has its own licence, and you should credit the one you use. The notes of Layout and Transcribe name it.
  - For a page with one column of text and notes written all round it, add `--one-column`. The text is read, and what stands above and below it is kept apart as notes. THREAD3 says how many lines of main text it found: compare that with the page. Notes in the side margins are not read.
  - **Your own text areas and lines come first.** If you have marked the page in **Line boxes** (Layout) and saved it, `kraken` reads there and nowhere else. Lines you set are read as you set them. Where you only drew a text area, it finds the lines inside it, so one box round the main text is enough to keep the notes out. You do not need `--one-column` then. Boxes that came from **Ask the model** count only once you have moved something. `--ignore-boxes` leaves them all aside.
  - **Teach Kraken the hand of your manuscript, a page at a time.** Each page you correct makes the reading of the next one better. This is on the command line, and needs your own Kraken:
    1. `iiif-pages DIR --manifest URL --pages 95-97` adds pages from the library, by the labels in its manifest (`--list` shows them).
    2. `kraken DIR --language Greek` reads them. Later, `kraken DIR --add --model NAME` reads only the pages you have added since, and leaves the rest of the text as it is.
    3. `kraken-sheet DIR` writes a page to open in your browser, with each line of the image above what was read. Correct what you see on the image, not what an edition has; tick **unsure** where you cannot tell, and empty a line that is not part of the text, such as a note taken for one. Download the corrections, and put them in the text with `kraken-sheet DIR --take FILE.json`. The corrected text is a draft, which you approve.
    4. `kraken-train DIR --name NAME` makes a new model from the pages you corrected. Lines with lost, doubtful, supplied or altered letters are left out, and so are the lines you marked unsure. Some lines are held back and never taught. The new model is kept only if it reads those better than the one it began from, and THREAD3 gives both error rates, letters and accents apart. With one or two pages, the held-back lines come from the same pages, which flatters the new model a little; from the third page on, a whole page is held back, or the one you name with `--test`.
    - Start each time from the same first model (`--from`), with all the pages you have corrected, rather than from the last model you made.
    - If a line was found badly, set it right in **Line boxes** in the browser. The correction page and the training then cut the lines as you set them, provided the page has exactly as many boxes as lines of text; otherwise THREAD3 says so and uses Kraken's.
    - Marginal notes, running heads and apparatus that stand in zones of their own are never taught.
    - **A page read by a language model can teach Kraken too**, once you have checked it. Its lines have no place on the image, so mark them in **Line boxes** first, and save. Each column must have exactly as many boxes as lines of text; if not, `kraken-sheet` says which numbers differ, and does not use the page. The same number does not prove that each box goes with its line, so the correction page asks you to look, and gives you the corrections only when you have ticked that every line stands under its own image. Then go on from step 3. If you move the boxes afterwards, make the correction page again.
    - If you change a line after correcting its page, that line is no longer taught. Make the correction page again to check it.
    - Training needs a graphics card to be quick. `--on HOST` trains on another computer that you reach with SSH and that has Kraken; the images of the corrected pages are copied there and removed afterwards. `--pause-service NAME` stops a user service there that is filling the card, and starts it again at the end. `--minutes` sets the longest time.
    - The model is kept with a record of the pages it was made from. It carries the licence of the model it began from.
  - **If your manuscript is already transcribed elsewhere**, you need not type its pages again to teach Kraken. This is on the command line. Read the pages with `kraken` first; a rough reading is enough. Then `kraken-match DIR --text FILE --diplomatic` finds where each page and each line stands in that transcription, and puts its text there. `FILE` is TEI or plain text, or a folder of such files, and may hold far more than your pages.
    - Use only a **diplomatic** transcription of this same manuscript: what this scribe wrote, in this scribe's spelling. `--diplomatic` is your word for that. The text of an edition would teach Kraken letters that are not on the page.
    - `--show` prints the lines and changes nothing. `--pages p7,p8` takes only those pages. `--no-marks` leaves out the accents, when the transcription has accents that the manuscript does not.
    - A text that does not fit the page is refused. Where a line is not certain, THREAD3 says why. Lines with lost, doubtful or corrected letters, and lines that hardly resemble the reading, keep Kraken's reading. If the transcription has the line breaks of the manuscript, they are used, and far fewer lines are left uncertain.
    - **Matched is not checked.** Every word is marked uncertain in Curate, and Kraken is not taught from the page yet. `kraken-sheet DIR` shows each line under its image, with the known text to choose where a line was left out, and gives you the corrections only when you have ticked that you compared every line. Accents above all may stand in the transcription and not on the page. Then go on to `kraken-train`.
    - Pages you have already corrected are left alone.
  - **Find out how many mistakes are left in your text**, before you publish it. This is on the command line, and needs ImageMagick and an approved Transcribe (or Reread) whose lines have places on the images.
    1. `blind-check DIR --draw 60` draws 60 lines at random and writes a page of their images, with nothing of your text in it. Send that page to a second reader, best someone who has not worked on the text. They type what they see, in a browser, and send you the file they download. Add `--no-marks` if accents should not be checked.
    2. `blind-check DIR --read FILE.json` compares the readings with your text, and writes a page of the lines that differ. You see the image and both readings, without being told which is yours, and choose. You can also type a third reading, or say that the image does not settle it.
    3. `blind-check DIR --settle FILE.json` gives the result: how many of the lines had a mistake, the range to expect for the whole text, and the letters and accents wrong. It lists the mistakes for you to correct.
    - The result appears on the website under **How this edition was made**, and in the project report, with the reader's name. If you correct the mistakes, the figure stays as it was found and says that they were corrected.
    - Sixty lines give only a rough figure: with 3 mistaken lines in 60, the whole text may have them in 2% to 14% of its lines. Draw more lines for a narrower range. Lines that nobody could judge are counted as possible mistakes.
    - You cannot draw again until the lines suit you. `--drop "WHY"` gives a draw up, and the reason is published.
    - A mistake that both readers make is not found. A language model may be the reader, but the result then says so.
  - **Find out which model reads your manuscript best**, before you pay for all of it. This is on the command line. Correct two or three typical pages with `kraken-sheet` first (steps 1 to 3 above); they are the answer key. Then name what to compare: `model-trial DIR --model ID --model ID --kraken NAME`. Leave out the models or Kraken if you want only one kind. `--pages p7,p8` chooses among the corrected pages.
    - Nothing is run yet. THREAD3 lists the models, the pages and the estimated cost. To run it, add `--run --cap 2`, with the most you allow in dollars; a trial that could cost more is refused. The key is read from `OPENROUTER_API_KEY` in your shell. The page images are sent to the models you name.
    - Every model gets the same prompt and the page image, and is not shown your text. Each page is read once. The replies are kept, so running the trial again costs nothing for the pages already read.
    - You see the wrong letters and the wrong accents apart, the letters added, and the cost of a page. Capitals, the forms of sigma (σ, ς, ϲ), punctuation, word division and line ends are not compared, and neither are lines you marked unsure or that have lost or doubtful letters. One row gives the score of the text as it was before you corrected it. Kraken is shown where the lines stand, which the other models must find for themselves.
    - Read the result with care. Two or three pages cannot separate models that are close, and THREAD3 says when that is so. It judges by lines, and other pages may differ more than lines do. An answer key that began as one model's reading favours that model. A Kraken model is refused on a page it was taught. `--missing "the second hand"` records what your pages do not show.
    - `model-trial DIR --use ID` sets the model of Transcribe.

The model cites materials by ID (`R1`, `R2`, …). It is told to mark anything not grounded in supplied materials as recalled from memory, and the checks flag some cases where it does not.

### Answering the model's requests
A draft can ask for something it lacks, such as a sharper image or a printed edition. The **Requests** tab lists these, and its badge counts those still open or deferred. Supply the material, or decline and say why; the model is told the reason.

### Importing existing work (TEI, PAGE XML, ALTO, hOCR)
In **Project → Import other formats…** (open it, then drop a file or click to browse), you can import TEI files from Transkribus, FromThePage, eScriptorium, oXygen, or elsewhere, as well as PAGE XML, ALTO, and hOCR layout/transcription files:

| Recognised structure | Maps to phase |
| --- | --- |
| `<schemaSpec>` | Schema |
| `<msDesc>` | Catalogue |
| `<facsimile>` / PAGE XML / ALTO / hOCR | Layout / Transcribe |
| `<div type="edition" subtype="diplomatic">` or `<lb>`/`<pb>` body | Transcribe |
| `<div type="edition" subtype="normalized">` or prose body | Normalize |
| `<listApp>`, `<div type="apparatus">`, or `<app>` inside the text | Apparatus |
| `<div type="translation">` | Translate |
| `<div type="commentary">` | Commentary |
| Full `<TEI>` document (unticked by default) | Assemble |

Ticked parts become approved phases, are checked automatically, and are flagged `⚑` if checks find issues. Existing drafts are unticked by default so nothing is overwritten accidentally. Any approved phase can also be exported with **Export this phase as TEI**.

**If the apparatus stands inside the text** (`<app><lem>…</lem><rdg>…</rdg></app>` among the words, as in many critical editions), THREAD3 separates the two. The text keeps each lemma, and the whole entry, with its readings, notes and sources, moves to the Apparatus phase under the number of its passage. Three things to check afterwards:

- An entry with no lemma, such as a transposition or a bare note, leaves nothing in the text. If the file has no lemmas at all, the text takes the first reading of each entry, and the note on the Apparatus phase says how many.
- If line numbers start again in each poem or chapter, the poem's number is put in front (`2.15`), so that entries for different poems are not mixed.
- Links between entries (`@exclude`, `@require`) are kept in the TEI but not yet used on the page.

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
- **Pages the model hardly read:** In Transcribe and Reread, THREAD3 warns when at least half the lines of a page are wholly doubtful, unread, or broken off with “…”. Small, cheap models often do this on handwriting they cannot read; a stronger model usually can.
- **Mechanical ink line counts:** In Layout, Transcribe, and Reread, THREAD3 counts lines of writing from the image pixels (projection profile, requiring CORS-enabled images) and compares them against the model's `<lb/>` count. The count is approximate, and it includes notes written above and below the text. A large difference asks for your decision before you approve, and stops Autopilot. If the count is wrong, tick the box to go on, or click **Ignore this count** under the page in Materials.
- **Recalled-text detection:** Flags transcriptions that match a supplied printed text too closely letter-for-letter.
- **Settle readings:** In Reread, each place where the readings differ in their letters, or that is marked unclear, has a card: the page image at that place, the readings proposed, a box for another, and **Can't tell**, which marks it unclear. THREAD3 does not say whose reading is whose until you choose. Your choice goes into the text and is noted in DECISIONS as yours; **Undo** takes it back.
  - To show the image, THREAD3 needs four clicks for each page (or column): press **Mark the lines**, then click the start and end of the first line and of the last. The other lines are worked out between them, so it suits evenly spaced lines, sloping ones included. The frame is approximate; scroll the picture to see more. Line boxes are used instead if there are exactly as many as the text has lines.
  - **Enlarge and compare** shows the word much larger, up to three words like it on other lines, and examples of the letters in question. They come from words not marked unclear, but they are readings too, and can be wrong.
  - **Ask for a closer look** sends the same enlarged crops to your Reread model, one call for each press. It counts the strokes, gives its reading and the reason, and says how sure it is. Its reading becomes one more choice; nothing in the text changes until you choose. It may give a reading nobody had proposed. It can be wrong, above all between letters that this hand writes alike.
  - Put letters that are lost, but that you are sure of, in square brackets in the box: `corpu[s]`. They go into the text as `<supplied>`.
  - Differences in points, punctuation and abbreviation marks are not listed. Two readings can agree and both be wrong, so still read the page.
  - If Autopilot approved Reread, reopen it to settle its readings.
- **Check an imported text line by line:** In Transcribe or Reread, for a text that came in with its layout (from Kraken, eScriptorium or Transkribus). The model sees each line of the image, cut level, beside its text, and corrects only what was misread. The result is a new draft that lists every changed line beside its image, each with a button to put the old reading back. You approve it as usual. Errors the model misses are not listed. It costs one call a page.
  - From the command line: `import DIR --file FILE --language Latin`, then `linecheck DIR`, and `linecheck DIR --ingest` when the agent has replied.
- **Line boxes:** In Layout, Transcribe and Reread, open **Line boxes** to mark each written line on the image.
  - **Find lines** proposes them from the ink and follows each line where it slopes or bends. The image itself is not turned; each line's crop is cut along the line, so it comes out level.
  - If it takes in marginal notes or the edge of the page, press **Draw text area**, drag a box round the main text (one for each column), and press **Find lines** again.
  - Drag a line to move it, its square handles to resize it, and its round handles to bend it.
  - **Split line:** press it, then click a line where it should be cut. If one half lies in another column, it goes to that column.
  - **Join lines:** press it, then click the two lines that belong together. They can be halves side by side, or two strips of one line. Press Esc to leave either tool.
  - **Undo** and **Redo** (Ctrl+Z, Ctrl+Shift+Z) cover every change to the boxes of the page you have open, **Find lines** and **Clear** included.
  - **−** and **+** zoom the page, up to six times; so does turning the wheel with Ctrl held. Scroll to move about.
  - THREAD3 compares the number of lines with the transcription. While they differ, no crop is used, since it could show the wrong line. A matching count does not prove that every line is right, so look at them. Small, damaged fragments may need lines drawn by hand.
- **Sign list:** Pages are read one at a time, so one page may write *corpꝰ* and the next *corp'*. After the first page or two, open **Sign list** in Transcribe or Reread and say how to write each letter form and abbreviation mark, one to a line.
  - **Propose from the pages read so far** lists the signs in the text with examples, and any sign the pages write in two ways. It copies what the draft wrote, errors included, so correct the list against the image before you press **Save the sign list**.
  - **Signs described in the TEI**, under the list, gives each sign a character, a name and a description. The text keeps the plain character; the TEI you download or publish marks each sign inside an abbreviation with `<g>` and describes it once in the header (`<charDecl>`). What a sign means in a word is said in Normalize, with `<expan>`. **Fill from the list above** makes the rows; signs with no row are left as plain characters. Each sign needs its own character: if one character stands for two signs, the TEI cannot tell them apart.
  - The list goes with every later draft of Transcribe and Reread. Pages already read are not changed; redraft them if they follow other rules.
  - From the command line: `signs DIR --propose`, then `signs DIR --file FILE`.
- **Columns at full resolution:** After each whole page, Transcribe and Reread also send its columns, cut out and enlarged where the scan is small. The lines are numbered if you set line boxes, or if the lines found from the ink are as many as Layout counted. To send only the whole page, which costs less, clear **Send each page's columns at full resolution** before you draft. On the command line this needs [ImageMagick](https://imagemagick.org/).
- **Unknown words (Syriac):** In Transcribe and Reread, open **Add a word list** under **Unknown words** and choose a file of known Syriac words. THREAD3 then lists each word of the draft that the list does not have, and any known word that differs by one similar letter. Compare them with the image, correct the text yourself, and tick **Checked against the image**. Change the pairs of similar letters to suit the scribe.
  - It cannot find a misreading that makes another real word, so no unknown words does not mean no errors.
  - It never changes the text or blocks approval, and the model is never told about it, since it might then prefer common words to what is written.
  - To make a list from TEI files: `node scripts/build-wordlist.mjs FOLDER OUT.tsv --name NAME --source URL --licence LICENCE`. The [Digital Syriac Corpus](https://github.com/srophe/syriac-corpus) (CC BY 4.0) gives about 141,000 forms.
  - From the command line: `wordlist DIR --file FILE`, then `wordlist DIR --show`. These are for the editor, not for an agent that drafts.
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
- **Approving Autopilot's work:** A phase marked "machine-approved: not reviewed" shows **Approve as it stands** (**Re-approve as it stands** if it is out of date). Read the phase first: the button records it as checked by an editor. If something is wrong, choose **Reopen phase**, then **Write it yourself**. In the advanced view, the **re-approve all** link in the phase list brings phases up to date but leaves the "not reviewed" marks.

---

## 5. The Nineteen Phases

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
| 9 | **Annotate** | Structural, grammatical, or interpretive markup | Avoid over-interpretation; add glosses for the [interlinear](#interlinear-and-reverse-interlinear); exportable as CoNLL-U or AGLDT treebank (Arethusa). |
| 10 | **Entities** | `<persName>`, `<placeName>`, `<date>`, authority links | Verify each Wikidata/authority URI resolves to the right entity. |
| 11 | **Collate** | Deterministic Needleman–Wunsch alignment + variant classification | Confirm no reading is attributed to a witness that lacks it; skip Collate+Apparatus if single-witness. |
| 12 | **Constitute** | The chosen reading at each variation unit, with the reason | Each choice against the evidence given for it; every emendation marked as one. |
| 13 | **Apparatus** | Critical `<listApp>` | Lemmata, witness sigla, and variant types (orthographic, substantive, transposition). |
| 14 | **Translate** | Unit-aligned translation | Check proportion warnings (added/dropped text) and word-level alignments. |
| 15 | **Parallels** | Text-reuse and parallel passages | Review candidates found in your materials and other projects; check unverified flags; confirm the kind of each parallel. |
| 16 | **Commentary** | Scholarly notes on readings, language, and translation | Verify sources, `<quote>` lemmata, and `@target` anchors. |
| 17 | **Assemble** | Complete TEI P5 document (`<include stage="…"/>` spliced) | Dangling pointers and full `tei_all.rng` RELAX NG validation. |
| 18 | **Review** | Findings from reading the assembled edition whole | Fix each finding in the phase it names, or accept it with a reason. |
| 19 | **Publish** | `<front>` matter (introduction, sigla) & publication settings | Claims in the introduction, licence, reading views, and target export formats. |

---

### Kinds of parallel

Each parallel is classified by how the two texts are related, whichever came first:

| Kind | The one text… |
|---|---|
| **Quotation** | reproduces the words of the other, marked as a quotation or not |
| **Citation** | names or points to the other explicitly, with or without its words |
| **Allusion** | refers to the other on purpose, without quoting or naming it |
| **Echo** | recalls the other faintly; the author may not have intended it |
| **Verbal parallel** | shares wording, with no claim that either depends on the other |
| **Other version** | is the same passage in another version, translation or witness |

The model proposes a kind for each parallel. Under **Tools** in the Parallels phase, open **Kind of parallel** to correct or choose them; a check lists any left unclassified. The published edition labels each parallel, lets readers show one kind at a time, and gives the kind in the index of passages. In the TEI, a kind is written `<note type="parallel" subtype="allusion">`. If your project's schema has a closed list of note types without `parallel`, a check says so: reopen Schema and add it.

## 6. Witnesses and Interoperability

### Adding comparison witnesses (Collate)
Collation draws only on your project's materials (never a hidden corpus). In Collate, click **Add a witness**, enter a siglum, and either:
- Paste verse-numbered text (`Isa 1:16 …`, `1:16 …`, or bare `16 …`);
- Load TEI XML with `<ab n="…">` or `<div n="…">` (e.g., CLLG/CTS corpora); or
- Import OCR/HTR output (PAGE XML, ALTO, hOCR) from an outside tool such as Kraken or Tesseract.

### Interoperability formats
- **Translate:** Word popups link lemmas to Logeion/LSJ; export alignments as **NAACL**, **TMX**, **Alpheios JSON**, **translation-pairs TSV**, **Hexapla**, or **Scripture Burrito** JSON with source and target token tables; score alignments against a gold standard.
- **Transcribe and Reread:** Export a **searchable facsimile PDF**. First use **Line boxes** to place the transcription on the image.
- **Annotate:** Export **CoNLL-U** and **AGLDT treebank XML** (for Arethusa).
- **Parallels:** Export normalized text as **Tesserae `.tess`**. For Greek, Latin and English, **Query Tesserae v6 API** in the Parallels phase sends the approved normalized text to Tesserae through a proxy; it asks you to confirm the proxy address first.
- **Commentary:** Import/export **W3C Web Annotation JSON-LD** (Recogito, CATMA, Digital Mappa), import **Hypothes.is** API JSON (with automatic quote-to-`<w xml:id>` anchoring), and convert **Zotero CSL JSON** to TEI `<listBibl>`.
- **Collate:** Export **CollateX JSON**.
- **IIIF:** Import IIIF Presentation v2/v3 manifests; export **W3C/IIIF Open Annotation Lists** and **IIIF Presentation 3 manifests**.

---

## 7. Outputs, Reports, and Collaboration

### Edition exports
From **Assemble** or **Publish** (Assemble has the `edition.xml` button and, under **More formats**, EPUB):
- **`edition.xml`** — validated TEI P5 XML (and **`odd.xml`** from the approved Schema phase).
- **Website (`.zip`)** — self-contained static site (`index.html`, `tei.html` CETEIcean view, `edition.xml`, `odd.xml`, `README`), ready for GitHub Pages or any web host. It also carries `versions.html` (variation units comparatively and as pure per-version texts), a static JSON API under `api/` (`documents`, `units`, `entities`, `factoids`, `references`, `versions`, `manifest`; specified in [`API.md`](API.md) §1), `edition.ttl` (an RDF dump), and `evt/` (a generated EVT 3 configuration pack).
- **Web page (`edition.html`)** — single-file reading edition with CSS-only view switching (*Normalized*, *Diplomatic*, *Diplomatic + Normalized + Translation*), interlinear alignment, word popups, apparatus, and commentary. Its toolbar's **Presentation** select (*Form* / *Structure* / *Content*) hides apparatus rows, marginal notes and page furniture as you go further from the encoded form.
- **PDF** — opens the reading edition in print view for *Save as PDF*.
- **Word (`.docx` / `.doc`)** and **LaTeX (`.tex`, XeLaTeX)** — formatted for publication or typesetting.

### Reports and collaboration without accounts
In the **Project** tab:
- **Download report (`report.html` / `report.csv`)** — full audit trail: models, cycles, token counts, costs, checks raised, reviewer notes, and measured edit rates per phase.
- **Export / Import project (`.json`)** — full project backup and transfer.
- **Share a phase / Merge project** — export a single phase packet with reviewer attribution and notes, or merge two copies of a project phase by phase.

### Working together through GitHub

Several editors can share one project through a GitHub repository. Each works on their own copy in their own browser, and reviews what the others publish.

**To share a project**

1. On GitHub, make a repository with a README, and a fine-grained token for it with *Contents: read and write*.
2. In THREAD3, open the **Project** tab, then **Share through GitHub or a folder**, enter the repository and token, and click **Connect**, then **Publish to GitHub**. One repository branch holds one project.
3. Give your colleagues write access on GitHub, then click **Copy link for a colleague** and send them the link.

**To join a project**

1. Open the link, or enter the repository under **Open a shared project** on the start screen, and click **Open from GitHub**. A public repository needs no token to open. If you already have the project, your own copy opens and is not overwritten.
2. To publish your work back, add your own token in the **Project** tab. If you do not have write access to the repository, [propose your changes](#contributing-without-write-access) instead.

**To review a colleague's work**

1. Click **Check GitHub for changes**. Each phase that changed is shown as a comparison with yours, with its author and the results of THREAD3's checks.
2. **Accept** makes it a new cycle credited to its author and reopens the phase for your approval. **Reject** keeps yours, and your next publish replaces theirs; their version stays in the repository's history.

Publishing never overwrites a phase that a colleague has changed and you have not yet reviewed: THREAD3 keeps their version and tells you.

**Limits.** Only the work in the phases and the list of editors are compared. Materials, images, project settings and the record of cycles are not merged, and the last person to publish sets them, so agree who changes those. Two people cannot type in one text at the same time. Everything in a public repository is public, including prompts, notes and images. Open links only from people you know.

### Contributing without write access

Anyone with a GitHub account can offer larger work, such as a transcribed page or a translation, to a project in a **public** repository. For a single correction, [suggest it](#suggestions-from-readers) from the published edition instead.

**To propose changes**

1. Open the project from GitHub, do your work, and approve the phases you want to offer.
2. In the **Project** tab, open **Share through GitHub or a folder**, then **Propose changes without write access**.
3. Follow the link to **fork** the repository, which gives you your own copy on GitHub. Make a fine-grained token for **your fork only**, with *Contents: read and write*. Enter the fork and the token.
4. Click **Propose these changes…**, tick the phases, say what you did and from which images or sources, and click **Send to my fork**.
5. Click **Open the pull request on GitHub**, check the page and click **Create pull request**. The editors see nothing until you do.

To revise the proposal, change your work and send it again: an open pull request is updated. Once it is closed or merged, the next one starts afresh. If a phase has changed on GitHub since you opened the project, click **Check GitHub for changes** and deal with that first.

**To review a proposal**

1. Click **Check for proposals**, then **Review**. Each phase the proposal changes is shown as a comparison with yours, with THREAD3's checks. Phases it leaves alone are not touched, even if yours have moved on since.
2. **Accept** makes it a new cycle in the contributor's name and reopens the phase for your approval. **Reject** keeps yours.
3. Approve the phase and publish. Then close the pull request on GitHub; THREAD3 does not post, merge or close anything there.

People whose work you accept are credited in the edition and its TEI header. The name comes from the contributor, so check it.

**Limits.** Only the work in the phases is sent. Materials, images and settings the contributor added are not, so ask them to say where an image can be found. If your own token cannot read pull requests, THREAD3 reads a public repository without it; for a private one, add *Pull requests: read*.

### Editors and assignments

Under **Editors** in the **Project** tab, list who works on the edition and what each is responsible for:

- A **corpus editor** answers for the work as a whole.
- A **phase editor** answers for the phases you tick, such as Transcribe or Translate.

Each phase then shows whom it is assigned to. A phase with no editor of its own falls to the corpus editors. Assignments are credited in the published edition and its TEI header, with an ORCID if you give one. They record responsibility and do not lock anything: anyone with the project can still work on any phase.

When you publish to GitHub:

- **Check GitHub for changes** offers a colleague's changes to the list. **Accept** merges them with yours, person by person. If you both changed the same person, THREAD3 says so and takes their version. **Keep my list** replaces theirs when you next publish.
- If editors have GitHub names, THREAD3 writes a `CODEOWNERS` file, so that GitHub asks the right editor to review a pull request. GitHub requires those editors to have write access. A `CODEOWNERS` file you made yourself is left alone.

### Suggestions from readers

Readers of a published edition can propose corrections, and you decide what to use. This needs the project connected to a **public** GitHub repository with issues turned on.

**To invite suggestions**

1. In the **Project** tab, open **Suggestions from readers** and tick **Invite suggestions in the published edition**.
2. Publish the edition again and put the new page or website online.

Each verse or line then has a ✎ button, and the toolbar has **Tell the editor something**. The form asks for the place, the current reading, the proposed reading and the reason. It also takes information about a witness, or what a page image contains. **Continue on GitHub** opens a filled-in issue, which the reader submits with a free GitHub account. What they submit is public.

**To review suggestions**

1. Click **Check for suggestions**. You can change the proposed reading and choose which phase to correct.
2. **Accept** makes the correction, credits the reader in the edition and its TEI header, and reopens the phase for your approval. Later approved phases will need another look. **Add to materials** keeps information as a material marked as not verified. **Decline** changes nothing.
3. Reply to the reader and close the issue on GitHub. THREAD3 does not post there for you.

THREAD3 makes a correction only when it can tell exactly which words are meant and no markup has to change. Otherwise it says why. Make the change yourself in the phase, then click **I made this change** to credit the reader.

### Interlinear and reverse interlinear

The published web page has two word-by-word views:

- **Interlinear** follows the text. Under each word stand its gloss, lemma and parsing.
- **Reverse interlinear** follows the translation. Under each phrase stand the words it renders, and words with no rendering are listed at the end of the verse.

Both appear without extra work once Annotate is approved and the translation is aligned to it; the glosses then come from the translation. To write your own:

1. Open **Annotate** and find the **Interlinear** panel. It is there while you curate and after you approve, and changing it does not reopen the phase.
2. Type a short gloss for each word, or choose **Fill empty glosses from the translation**.
3. Where the translation reads the words in another order, change a word's **Place**. The line under the verse shows how the glosses now read.

In a verse you have glossed, your glosses replace those taken from the translation. Where you changed the order, both views number the words. To correct a lemma or its parsing, reopen Annotate and edit the annotated text.

To have the model draft the glosses, tick **Also draft an interlinear** before drafting Annotate. If you draft Annotate again without that, the glosses of unchanged words are kept.

The interlinear can also come first. In **Translate**, **Start from the interlinear** makes a first draft from your glosses in their reading order, already aligned word by word, for you to turn into a translation. A model that drafts Translate is given your glosses too.

In `edition.xml` the glosses are `<spanGrp type="gloss">` elements in a `<standOff>`; the order of the `<span>`s is the reading order. THREAD3 does not read them back when it imports that file, so keep the project file as well. Word, LaTeX and PDF exports do not include the interlinear.

**Glosses in more than one language.** In the Interlinear panel, type a language code in **Also gloss in**. Each word gets one more box, and the interlinear shows every gloss in turn. If the edition has an aligned translation in that language, **Fill** takes the glosses from it. The first language alone sets the reading order.

### Senses and semantic domains

You can tag each word with its meaning in its context, chosen from a list you supply. Readers can then search the edition by meaning as well as by form. No list comes with THREAD3.

**To load a list**

1. Open **Annotate** and find the **Senses** panel. Like the interlinear, it can be used after the phase is approved without reopening it.
2. Give the list's name, and its source and terms of use.
3. Paste the list or open a file, then choose **Use this list**.

The list can be a table (tab, comma or semicolon between columns), JSON, or a TEI `<taxonomy>`. In a table, a heading row says what the columns are, in any order:

| Heading | Holds |
|---|---|
| `sense` | The meaning. The only column you need. |
| `code` | The list's own number for it, such as `33.69`. If the list also has `33`, that entry becomes its domain. |
| `domain`, `subdomain` | The wider meaning it belongs to, by code or by name. |
| `lemma` | The word or words that have this sense, with commas between. The same code may also be repeated on a line for each lemma. |
| `definition` | A longer explanation, shown to you and to the model. |

With no heading row, the columns are taken as code, sense, domain, lemma, or as sense, domain, lemma if the first column has no numbers.

**The list's terms.** Tick **The list's terms allow its wording to be published** only if they do. Otherwise the edition carries the codes without their wording, and an entry with no code of its own is left out. The whole list is saved in the project file, so sharing the project, on GitHub for example, shares the list too.

**To tag words**

- **By hand:** click **Choose** on a word. The senses the list gives for its lemma come first, or search by code or meaning. A word can have two senses. **Propose for … more of this lemma** puts the same sense on the lemma's untagged words, for you to check.
- **With a model:** click **Propose senses**, or **Copy prompt** and paste the reply. The model may choose only from your list and never changes a sense you have set. If the list is too long to send, it chooses among the wider headings and the senses listed for each lemma.

**Proposals are not published until you check them.** They have a dashed border. Click **Right** on each that is, or change it. **Next to check** goes to the next.

**In the published edition,** clicking a word shows its sense and domain, and the website's search finds them typed or ticked under **Sense** and **Semantic domain**. In `edition.xml` the senses used are `<category>` elements in a `<taxonomy>` in the header, and each tagged word has a `<span ana="…">` in the `<standOff>`. `api/units.json` lists them too. THREAD3 does not read the tags back when it imports `edition.xml`, though it can load the `<taxonomy>` as a list. Word, LaTeX and PDF exports leave them out.

### Scholars and notes in the apparatus

Each reading is printed with its witnesses, then the scholars or editions it comes from, then any note on it:

> urbs *U*] ubrs *M* urbis *S T V* (non male) urbem Klotz (cf. 6.3)

- **Scholars and editions.** Name them in `@source` on the `<lem>` or `<rdg>`, pointing at a `<bibl>`, `<person>` or `<witness>` elsewhere in the file: `<rdg source="#Klotz">urbem</rdg>`. The page prints the short name you give there as `<abbr type="siglum">`, else the author's surname and the date, else the pointer itself. `@resp` is used the same way for a reading that has no witness and no source.
- **Who they are.** Below the apparatus, **Scholars and editions cited in the apparatus** gives each one in full, except those already in the bibliography.
- **Notes.** A `<note>` inside the entry is printed after the reading its `@target` names, or after the reading before it. A note that holds only a pointer is not printed.
- **Deletions.** Words in `<surplus>` or `<secl>` are printed in {braces}, so that a proposal to delete a word is not mistaken for the word itself.

The website, print, Word, LaTeX, the variation-units page and `api/versions.json` all carry the names and notes.

### Readers choose the apparatus

When a published edition cites two or more witnesses, its web page has **Choose witnesses and base text** above the apparatus. Readers can:

- **Leave witnesses out.** Their readings go, and so do entries with no variation left. A conjecture that names no witness stays.
- **Compare with another witness.** That witness's reading becomes the lemma of each entry, and the edition's own text is listed among the variants, marked *ed.* if no witness has it. Where the witness is lacking or not cited, the entry says so and keeps the edition's lemma. The reading text above the apparatus does not change.
- **Name a group.** Tick the witnesses, give a name and choose **Make group**. The name replaces their sigla wherever all of them are included and share a reading.

A line above the apparatus says what was chosen, and it prints with the page, so use **Print / PDF** on the page to get the chosen apparatus on paper or as PDF. The choice is remembered in that reader's browser. **Back to the editor’s apparatus** undoes it. The **PDF**, Word and LaTeX files you make in THREAD3 always have your full apparatus.

To offer groups of your own, nest a `<listWit>` with a `<head>` inside the apparatus's `<listWit>`, for example `<listWit><head>f13</head><witness xml:id="m13">…</witness>…</listWit>`.

### Several reference systems

A passage can have more than one reference: chapter and verse, the page and line of the manuscript, the sections of an older edition. A published edition can offer several at once. Two need no work from you:

- **The edition's own numbering**, the numbers of its verses, lines or sections.
- **The page and line of the witness** (folio and column too, where the transcription marks them), read from the transcription. It appears when the text has page or line breaks and the numbered passages occur in the transcription. A line number missing from the transcription is counted from the one before it.

**To add another system**

1. In **Publish**, open **Reference systems** and choose **Add a reference system**.
2. Give its name, such as *Whiston*, and its levels with the largest first, such as *chapter, section*.
3. Fill in the table, one passage to a line: this edition's number, then the other reference, as in `Isa.1.17 = 1.4`. **List the passages** writes the first half of each line for you. A table copied from two spreadsheet columns also works.

THREAD3 says which lines name no passage of the edition and which passages still have no reference. The change is saved as you make it and reopens no phase. A new division can begin only where one of the edition's passages begins. For one that begins inside a passage, put milestones in the edited text yourself, such as `<milestone unit="section" ed="whiston" n="4"/>`; the published edition reads them in the same way.

**What readers can do**

- **Go to a passage.** Above the text, choose a **Reference system** and type a reference: `p. 175, line 5`, `175.5`, `Isa 1:17`, or a run such as `175.5-8`. The passage is marked, with its reference under every system.
- **Renumber the text.** The numbers beside the text follow the system chosen. Click one to see that passage's other references.
- **Link and cite.** Each reference shown is a link that opens the page at that passage. **Copy citation** copies the title, all the references and the link.
- **Search.** A reference typed on the search page of the website leads to its passage, and results show their references.

A passage is marked as a whole: a manuscript line that ends one verse and begins the next marks both. Print, PDF, Word and LaTeX files use the edition's own numbering only.

In `edition.xml` your systems are `<milestone>` elements whose `ed` names the system, each declared in a `<refsDecl>`, so they need a schema that allows `<milestone>`. The website also carries `references.tsv`, a table of every passage under every system, and a citation tree for each system in its DTS files (`dts/`).

### Notes readers keep

Readers of a published edition can write their own notes on it. This needs no setting, server or account, and it works in the web page and the website.

**To write a note,** select words in the text, transcription or translation and click **Add a note**. For a note on a whole passage, open **My notes** in the toolbar and choose **Add a note** there. The words are highlighted and the passage shows a button that opens its notes.

**Notes are private.** They are kept in the reader's browser, on that device, and THREAD3 sends them nowhere. Readers should know that:

- Clearing the browser's data deletes them. **Download my notes** saves a copy, and **Open a notes file** brings it back, on this or another device.
- Anyone who uses the same browser profile can read them. So can other pages at the same web address: all the sites under one `name.github.io` share it.
- They belong to the page's address. If the edition moves, download the notes first and open the file at the new address.

**To share one note,** choose **Share…** beside it. The reader can change the text first, and then has three choices:

- **To the editor, on GitHub** opens a filled-in issue, which the reader submits. It appears if you [invite suggestions](#suggestions-from-readers), and **Check for suggestions** lists it as information you can add to the materials.
- **On Hypothes.is** copies the note and opens the page in Hypothes.is, where the reader selects the words, pastes the note and chooses who may see it. The page must be on the public web.
- **Copy the text** puts it on the clipboard.

**When you publish a new version** at the same address, each note finds its words again. If they have changed, the note stays with its passage and says so. If the passage is gone, the note stays in the list.

A downloaded notes file is W3C Web Annotation JSON. If a reader sends you one, you can import it into Commentary.

### Searching the published edition

The website's search page needs no server and ignores accents, breathings and vowel points. It covers the text, translation, marginal notes and lemmas.

| Type | To find |
| --- | --- |
| `λογος` | the word as the menu says: containing it, starting or ending with it, or the whole word |
| `λογ*` | any ending: `*` stands for any letters |
| `"in the beginning"` | these whole words in this order, within one passage |
| `-λογος` | passages without this whole word or any form of this lemma; `-"a phrase"` works too |

- **Narrow it.** Open **Narrow by grammar, names or meaning** and tick boxes. Several grammar boxes find a passage with one word that has them all.
- **Find a name in all its spellings.** Each person, place or group has one box under **Narrow by grammar, names or meaning**, whatever the text calls it there. A reader who types one spelling is offered the others when they would find more passages. The page lists the spellings the text uses and lights them up in the results. The index of names links each name to its passages.
- **Cite a search.** **Copy a link to this search** gives an address that holds the words, the menus and the boxes ticked, so that a reader can repeat it. If a later version of the edition lacks something the link asks for, the page says so.
- **Take the results away.** **Download these passages (CSV)** saves every passage found, not only the 300 shown, with a link to each and a note of what no editor has checked.
- **When nothing is found,** the page counts each word on its own and says what would find something: leaving out a word or a filter, ignoring the order of a phrase, or matching parts of words.
- **When too much is found,** it says how many of the passages have the whole word and not only part of it.

Spellings belong together only when you have tagged them with the same `ref` in Entities; THREAD3 never joins names because they look alike. Give an entry its other names, and readers can type those too: `<persName type="variant">` inside its `<person>`. If no editor has checked Entities, the search page says so.

A corpus website searches the same way across all its works. It treats a name in two works as one person only when both entries have the same authority address, such as a Wikidata or GND link. Otherwise each work's name has its own box.

### Readers' AI assistants

A reader may put questions about your edition to an AI assistant. THREAD3 adds no chatbot to the website. It gives the assistant what it needs to answer accurately:

- **On the website.** `llms.txt`, linked at the foot of the edition as **For AI assistants**, says what the edition holds, what it lacks, which parts no editor has checked, how to cite it, and which files to read. It asks the assistant to quote from those files, give references, and say when something is not there. An assistant is free to ignore it. Many read it only when the reader gives them its address.
- **On your computer.** `node cli/thread3.mjs mcp DIR` connects an assistant to a project, read-only. **coverage** gives the same account of the edition, and **search_text** finds passages as the search page does, each with its reference and whether an editor has checked it. Given a name, it finds every spelling tagged as that person, place or group. Both need an approved Assemble phase.

Both are made from the edition itself, so check the published TEI if they say something wrong. A part counts as approved only when an editor, not Autopilot, approved every phase that made it. Gaps come from the markup: a missing passage nobody marked is not reported.

### Several works as one corpus

A project holds one edition. The corpus page brings several together. Choose **Corpus: several works…** in the project list, or **Open the corpus page** on the start screen.

- **Works.** Add projects from this browser, or a work from GitHub by its repository. The table shows the state of every phase in each edition; rest the pointer on a mark to see who is responsible. Works on GitHub are read without opening them, as last published.
- **Website.** **Download the corpus website** makes one .zip to unpack on any web host. Its first page lists the works, its search covers all of them at once (or one you choose), and each edition is included in full. A work with no assembled edition is listed as in preparation. Where you have a work in this browser, your copy is used, not the one on GitHub.
- **Share the list.** **Save to GitHub** keeps the list as `corpus.json` in a repository, and **Open from GitHub** reads it back. It holds the list only: publish each work from its own Project tab. If a colleague has changed the list since you opened it, THREAD3 refuses to overwrite it.

This browser keeps one corpus at a time. Opening another replaces the list after asking, and never touches your projects. The website is a copy: download it again when an edition changes.

### Autopilot: a whole edition with no editor
In the **Project** tab, **Autopilot** (hidden when *Work without AI* is on or no model key is set) runs every phase you have not approved, in order, with the model set in the model panel. Set a spending cap (default US$5), the redrafts allowed per phase (default 3) and the phase to start from, then **Start**; **Stop** ends the run after the current call. While it runs, the page follows the phase Autopilot is working on (the rail marks it "Autopilot now"); opening another phase stops following, and a **Follow** button in the page head resumes it. A phase Autopilot owns — from drafting through checking to machine-approval or redraft — is view-only until it lets go, and drafting by hand is refused while a run is in progress. When the run ends, the page stays on the last phase it worked on.
- Each phase is drafted and checked. A draft with errors is redrafted with the errors as guidance; every redraft is logged with the problem that caused it. Still errors after the last redraft: the run stops and leaves the phase as a draft for you.
- Autopilot also stops, without approving, when the blind reading and the transcription share almost no text: one of them is invented, and only you can say which.
- Materials requests: Autopilot takes the folios or pages a request names from a IIIF manifest the project already has, if that server allows cross-site requests. It declines the rest ("No curator available"); the report says whether a source was blocked. Materials it adds are labelled *found by Autopilot*.
- A phase that passes is **machine-approved**: amber on the rail, "machine-approved: not reviewed". Phases you approved are never redone.
- The publication is **unreviewed** until you approve every phase yourself: the TEI carries `revisionDesc status="unreviewed"` and names the model, the web pages and preview carry a banner, and the banner names the parts no editor has checked. The same words go into the Word, LaTeX and EPUB downloads and the website's `README.txt`, a short mark into the foot of each page of the reading text, and the status of each part into the [data files](API.md#1-static-json-api-10-published-sites), and GitHub publishing goes to an `autopilot/<date>` branch, never your default branch.
- To take over a phase, open it and **Approve** (it becomes your approval) or **Reopen** it.
- **Report (JSON)** and **Redraft log (JSON Lines)** download the last run for review or benchmarking.

---

## 8. Working with a CLI Agent (`cli/thread3.mjs`)

Instead of calling a model from the browser, an external agent (such as Claude Code) can draft phases from the command line against an exported `project.json` folder:

```bash
node cli/thread3.mjs new DIR --witness "W" --section "S" [--title T] [--scope full]
node cli/thread3.mjs material DIR [--text FILE] [--image FILE ...] [--label L] [--provenance P] [--preprocess P] [--request Q1]
node cli/thread3.mjs pdf-pages DIR --file BOOK.pdf --pages 30-33 [--printed 17] [--source URL]   # pages of a PDF as images
node cli/thread3.mjs iiif DIR --toml FILE [--out FILE]   # IIIF manifest from a TOML declaration
node cli/thread3.mjs table DIR --file FILE.csv           # a CSV/TSV as a TEI <table> material
node cli/thread3.mjs oai DIR (--url ENDPOINT | --file RESPONSE.xml)  # OAI-PMH harvest as a <listBibl> material
node cli/thread3.mjs ner DIR --file mentions.json        # cluster external NER mentions for Entities
node cli/thread3.mjs attributes DIR --file suggestions.json [--accept NAME:ATTR=VALUE]
node cli/thread3.mjs mcp DIR                             # read-only MCP server (stdio) over the project
node cli/thread3.mjs prepare DIR STAGE [--guidance "..."]   # writes DIR/tasks/STAGE-N/
# Agent reads task folder and writes reply.md + run.json
node cli/thread3.mjs ingest DIR STAGE                       # verifies hashes, records draft & checks
node cli/thread3.mjs import DIR --file FILE [--language L]    # TEI, PAGE, ALTO or hOCR
node cli/thread3.mjs kraken DIR --language L [--model M]     # read the images with your own Kraken, ready for linecheck
node cli/thread3.mjs iiif-pages DIR --manifest URL --pages 95-97 # pages of a IIIF manifest as images
node cli/thread3.mjs kraken-match DIR --text FILE --diplomatic # take the lines from a transcription that exists
node cli/thread3.mjs kraken-sheet DIR [--take FILE.json]     # editor corrects the reading by hand
node cli/thread3.mjs kraken-train DIR --name N [--from M]    # teach Kraken the hand from the corrected pages
node cli/thread3.mjs model-trial DIR --model ID [--run --cap USD] # which model reads your corrected pages best
node cli/thread3.mjs blind-check DIR --draw 60               # lines drawn at random for a second reader: how many mistakes are left
node cli/thread3.mjs linecheck DIR [STAGE] [--ingest]        # check an imported text line by line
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
