# Changelog

## Unreleased

- `blind-check`, on the command line, measures how many mistakes are left in the approved
  text before you publish. It draws lines at random and writes a page of their images for a
  second reader, who is not given the text. You settle the lines that differ without being
  told which reading is the edition's. The website and the project report give the result,
  with the range to expect for the whole text and who read the lines.
- `kraken-match`, on the command line, saves retyping when a manuscript is already
  transcribed elsewhere. Kraken's rough reading finds where each page and line stands in
  that transcription, in any script, and the line takes its text from there. A text that does
  not fit is refused, and uncertain lines are listed with the reason. Nothing matched is
  taught to Kraken until the editor has compared every line with its image.
- Running heads and notes whose tags have no attributes were taken for lines of the text
  when pages were corrected or taught to Kraken. They are now left out.
- `model-trial`, on the command line, shows which model reads your manuscript best. The
  models you name, and your own Kraken, each read the pages you have corrected, once and
  without seeing your text. You get the wrong letters, the wrong accents and the cost of a
  page side by side, with the score of the text as it was before you corrected it. It shows
  the estimated cost first, and runs nothing paid without a limit you set. A page nobody has
  corrected is refused as an answer key, and so is a Kraken model on a page it was taught.
- Kraken can be taught the hand of a manuscript, a page at a time, on the command line.
  `iiif-pages` adds pages from a IIIF manifest, `kraken-sheet` writes a page on which the
  editor corrects each line under its image, and `kraken-train` makes a model from the
  corrected pages, here or on another computer. It is kept only if it reads lines it was
  not taught better than the model it began from. `kraken --add` then reads the next
  pages and leaves the others alone. `kraken --one-column` finds the text of a page with
  notes written all round it. Text areas and lines set in Line boxes are used for reading
  and training. An Ethiopic model is suggested for Ethiopic texts.
- A page read by a language model can teach Kraken too, once its lines are marked in Line
  boxes and an editor has corrected it. A page whose lines and boxes differ in number is
  refused, with the numbers, and the editor confirms that each line stands under its own
  image before the corrections can be used. A line changed after it was corrected is not taught.
- Lines cut as set in Line boxes were passed over by Kraken in training, because their
  places had decimals. They are now taught. PAGE files are written in whole numbers.
- A correction in a line that has markup keeps the markup, unless the change falls on a tag.
- Materials takes a PDF, such as a book downloaded from Google Books: look through it,
  give the pages, and they are added as page images with the file, the pages and the
  source recorded. The PDF itself is not kept. `pdf-pages` does the same on the command
  line. A Google Books address given as an image is explained, and THREAD3 says when
  several images are the same picture.
- `kraken` says when a line was found with only the foot of its letters, and
  `--lines own` uses Kraken's own line finder in place of the one THREAD3 picks.
- **Find lines** (Line boxes) follows each written line where it slopes or bends, and
  finds lines on uneven or stained parchment that it used to miss. The image is not
  changed: a line's crop is cut along it, so the crop is level and holds that line
  alone. Lines can be bent by hand, the main text can be marked with **Draw text
  area**, and the count is compared with the transcription. While the two differ,
  line crops are not sent to a model.
- Reread has **Settle readings**: a card for each place where the readings differ in
  their letters or that is marked unclear, with the page image, the readings
  proposed, a box for another, and "Can't tell". The choice goes into the text and
  is noted as the editor's.
- Transcribe and Reread can list the Syriac words that are in no text of a word
  list you supply, with similar known words. It is for the editor only: nothing is
  corrected, and the model is not told. `wordlist` does the same on the command line.
- A word with both a manuscript form and an edited form is no longer printed with
  the two run together in the index of words (on the site, in the TEI, Word and
  LaTeX) or in the Text-Fabric export. The index gives the edited form; the export
  gives the edited form as `text` and the manuscript's as `orig`.
- The same fault is gone from the CoNLL-U, AGLDT, hexapla, flashcard and Tesserae
  exports, every translation-alignment export and view, the insights page, a
  witness's text rebuilt from the apparatus, the word and name checks, and the
  words sent to a model with translation links. They give the edited form. The
  MiDRASH export and the line measurements give the manuscript's, as a
  transcription does.
- A dot below a Syriac letter is kept as the scribe's point. It was mistaken for
  the Leiden sign for a doubtful letter: Transcribe and Reread warned about it,
  and converting the sigla to TEI removed the dot and marked the letter unclear.
- Layout keeps every page of a book whose pages are laid out alike. When it was
  drafted one page at a time, a page whose record read much like earlier ones was
  taken for a second image of the same sheet and left out.
- A phase with no draft in it can no longer be approved. The command line allowed
  it, which marked the phase approved with nothing in it.

## 0.3.1 — 2026-12-23

- A machine-approved phase has an **Approve as it stands** button, and approving
  or re-approving it by hand now marks it as reviewed. "Re-approve all" does not.
- The automatic line count no longer loses most of a page when the scan has a
  white background. A large difference now asks for the editor's decision instead
  of blocking approval; it still stops Autopilot.
- **Write it yourself** shows in the simple view as well as the advanced one.

## 0.3.0 — 2026-12-23

THREAD3 is now presented as a platform: editors can share a project, readers can
work with a published edition, and several editions can form one corpus.

### Working together

- Share a project through a GitHub repository. A colleague's published phase is
  never overwritten.
- List the corpus and phase editors and their assignments, with credit in the TEI.
- Propose work from a fork without write access, and review such proposals.
- Readers can suggest corrections as GitHub issues; the editor decides.
- List, track, publish and search several works as one corpus.

### For readers of a published edition

- Choose the witnesses and base text of the apparatus.
- Interlinear and reverse interlinear views, with editable glosses and word order.
- Find, cite and link a passage under several reference systems.
- Keep private notes, and share the ones you choose.
- Search for phrases, leave words out, link to a search, download its results,
  and find all the tagged spellings of a name together.
- `llms.txt`, `credit.json` and `index.md` describe the edition to AI assistants
  and other programs.

### For editors

- Tag words with senses from any list, and gloss in several languages.
- Classify parallels as quotation, citation, allusion, echo and so on.
- Scholars' names and entry notes are printed in the apparatus.
- An apparatus that stands inside the text is imported as an apparatus.
- MiDRASH: import page readings, find witnesses, and draft a catalogue entry
  from KTIV. Aligning a copy with a reference text is unfinished.
- A loupe for page images, a button back to where you were, and use without a
  network after the first visit.

### Honest marking

- A published edition names the parts no editor has checked, on its pages and in
  its Word, LaTeX and data files.

### Fixed

- Hebrew dagesh and shin or sin dot stay next to their letter.
- The index of names no longer runs an abbreviation and its expansion together.

### For programs

- The read-only MCP server has two more tools, `coverage` and `search_text`.
- The DTS files follow the DTS 1.0 object shapes.

## 0.2.0 — 2026-12-21

First public release of THREAD3, a static-site TEI edition workbench: guided
human/LLM scholarly editing, transcription, collation and publication, with no
server. See README.md for what it does and docs/MANUAL.md for how to use it.

Changes since the last private build:

- Tesseract OCR removed; transcription drafts come from the model or from an
  imported searchable PDF, ALTO, PAGE or hOCR.
- Importing is one menu: Project → Import other formats… (TEI, layout formats,
  annotations, bibliographies and collation exchange formats).
