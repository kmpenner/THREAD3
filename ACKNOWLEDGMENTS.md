# Acknowledgments

THREAD3 has no single ancestor. It began in August 2026 as a local, offline
rewrite of an existing system, became a platform for guided human–model editing,
and has since borrowed — deliberately and item by item — from dozens of
projects, standards and people. This page names them, roughly in the order
THREAD3 met them. Where a debt is specific (a vendored library, a ported
table, a check), the code and the documents named below say so at the point
of use; this page is the map, not the ledger.

THREAD3 is supported by the Social Sciences and Humanities Research Council of Canada through Insight Development Grant 430-2026-01662.

## The beginning: NTVMR and VMR CRE

THREAD3 started as a single-user, server-free rewrite of **NTVMR** (the New
Testament Virtual Manuscript Room) and **VMR CRE** (the Virtual Manuscript
Room collaborative research environment). The first, private version followed that
system's data model and its catalogue, page-viewer, transcription and collation
modules, with versification logic from CrossWire's **JSword**. Those library
modules are not part of the public release, which is the guided edition alone.
What remains from that beginning is the word alignment in `js/vmr-collate.js`
and the regularization-rule model, which follows the NA28 global rules that
system shipped.
Everything multi-user — accounts, roles, forums, LTI — was dropped on
purpose; the collaboration model that replaced it is files in git.

From the same VMR lineage, THREAD3 learned its formats and its neighbours:
ITSEE's **Online Transcription Editor** (wce-ote) and **Standalone Collation
Editor**, David Flood's **Criticus**, **transcribEdit** and **Apatosaurus**,
and INTF's manuscript room ecology. THREAD3's collation exports are shaped so
those tools can read them.

## The method: guided edition, editio-bench, and TEI scoring

The nineteen phases, the Guide–Draft–Curate cycle, and the automatic checks
that reject unearned confidence are drawn from the **editio-bench** v2/v3
benchmarks (the IDG project), whose skill file (`data/skill/SKILL.md`) is
still the single source for what each phase must produce. Checks are grouped
by the five axes of **Strutz's framework for scoring LLM-generated TEI**
(*Journal of the Digital Humanities*). The phase model — a model drafts, a
person approves, nothing downstream ever sees an unapproved draft — is the
bench's, and THREAD3's reason for existing.

## Collation and stemmatics

- **CACCHT** (Martijn Naaijer and Robert Rezetko): the pairwise witness
  agreement table that leaves out lacunae and supplied text.
- **Library of Digital Latin Texts** (Samuel J. Huskey): its editions showed
  what THREAD3's apparatus left out, namely the scholars behind a conjecture,
  the notes inside an entry, and an apparatus that stands inside the text.
- **CollateX** and Ronald Dekker's anchored/variant-graph alignment (and its
  MEDITE aligner): THREAD3's
  Dekker mode, its transposition handling, and its CollateX JSON export.
- **Juxta** (variation heat map; the “why did these match?” rule column) and
  the **Versioning Machine** (parallel-column witness display).
- **HyperCollate** (Huygens ING): ECM-style corrector layers — a corrected
  witness collated as its first hand plus its correctors as witnesses of
  their own.
- **Open-CBGM** (Joey McCollum) and Stemmaweb: the TEI/CSV shapes THREAD3
  exports for CBGM analysis. **teiphy** (McCollum) reads THREAD3's apparatus
  output as it stands.
- Elena Spadini's CollateX spelling-variation strategies (near-match, manual
  and automatic dictionaries, formal vs substantive variants), which became
  THREAD3's collation-only variant dictionary.
- Joey McCollum's **calclac** (lacuna-fit scoring by line-length statistics),
  adapted as a deterministic check; David Flood's **paleo-bench** scoring
  folds, adapted as the mixed-script look-alike check.
- Torsten Roeder's location-referenced apparatus model (apparatus-A:
  `<app loc="…">` entries held apart from the text): THREAD3 imports it into
  its Apparatus phase as a listApp. His example data is CC BY-NC-ND, so only
  synthetic fixtures were used in tests.

## Transcription, layout and HTR

- **Transkribus** and the READ-COOP PAGE XML it emits; **eScriptorium** (and
  Kraken, by Benjamin Kiessling, the HTR engine beneath it, which the command
  line runs when the user has installed it) and
  the PRImA/SegmOnto region types (MainZone, MarginTextZone, DropCapitalLine…)
  that decide what is paratext and never enters collation; **ALTO** and
  **hOCR** as the other layout dialects THREAD3 imports.
- **FromThePage**: per-page status and flags (carried into IIIF manifests and
  THREAD3's page-status grid), quality sampling of drafts, CER/WER scoring of
  model output, and AI-tagged draft versions (THREAD3's cycle kinds).
- The Bern Data Science Lab workflow (Peter Dängeli, Sebastian Flick): unified
  IIIF manifests (the i3f TOML declaration THREAD3 now builds), Transkribus
  upload/ATR/export pipelines gated by Schematron, and static generation as a
  publication strategy.
- Tim Westphal's TELOTA experiments (BBAW): Chandra table OCR, GLiNER
  candidate indexes, person-register enrichment, and the MCP response
  contracts THREAD3's own MCP server follows.
- **ocrgraft** (IamSmokeY, Apache-2.0): the idea of giving a position-less
  model transcription the boxes of a cheap locator by fuzzy line alignment,
  word cuts inside the line, and reports of unplaced and unread lines; its
  runaway-repeat guard on model output; and its searchable PDF with an
  invisible text layer. THREAD3 re-implements these in JavaScript
  (`js/edition/graft.js`, `js/publish/pdf.js`); no code is copied.
- **CrispFolio** (CrispStrobe, MIT): the idea of flagging words that no known text
  has. THREAD3's check is its own code (`js/edition/unknown-words.js`).

## Publishing and viewing editions

- **EVT** (Edition Visualization Technology, Roberto Rosselli Del Turco and
  collaborators; Chiara Martignano's client-only model and EVT 2/3 work):
  diplomatic/interpretative/critical levels, multiple apparatuses, generated
  entity lists and bibliography. THREAD3's ZIP carries a generated EVT 3 pack.
- **CETEIcean** (Hugh Cayless and Raffaele Viglianti, TEIC): vendored, and
  THREAD3's `tei.html` view. Cayless's AppCrit/“Online Critical Editions”
  experiments are the other half of that debt.
- **TEI Publisher** and the e-editiones community: the server-side road
  THREAD3 deliberately does not take, and the reference its static exports
  are kept compatible with.
- **EditionCrafter** (Making & Knowing), Minimal Computing's **Ed** and
  **Wax**, Project Endings' **staticSearch**: the static-site lineage —
  prebuilt indexes, self-contained reading pages — that THREAD3's published
  ZIP follows, most recently in its offline faceted search and static JSON API.
- **gntreader**: word-popup morphology in plain words, occurrence lists and
  highlight-all — adopted into THREAD3's reading edition and search page.
- Peter Dängeli's Humboldt version-alignment prototype (slot data, comparative
  vs pure-version views), Reto Baumgartner's mini-edition renditions, and
  Tim Westphal's Ginza (Ginzā Rabbā) static edition: the three models behind
  THREAD3's `versions.html`, its Presentation axis, and its per-unit API files.
- **archivquellen.ch** (Zurich): search results that explain themselves, text
  written for assistants rather than a chatbot, machine-made parts marked, and
  the spellings of a name searched together.
- **Interlinea** (Aeterna Institute): the credit record and plain Markdown copy
  of each published edition.
- **folio** (proclus381): the magnifying loupe, the button back to where you
  were, and use without a network. No code was taken from it.

## Standards and interchange communities

THREAD3 is a client of these, and would be much smaller without them: the
**TEI Consortium** (P5, the ODD-to-schema machinery, `tei_all.rng`, EpiDoc's
Schematron conversion and constraint patterns); the **IIIF** community
(Presentation 2/3, annotation lists, image services); the **W3C Web
Annotation** model; **DTS/CTS** (and their predecessors CITE/CEX); the
**Text-Fabric** ecosystem (ETCBC; Dirk Roorda and collaborators) whose
datasets THREAD3 reads and writes; **STAM** stand-off annotation (Maarten van
Gompel); **Scripture Burrito** alignment and the Clear Bible alignment format
(Jonathan Robie, Ryder Wishart and collaborators); **USFM/usfm3** (James
Cuenod), the vref verse-per-line format, TMX and NAACL link formats; the
**Alpheios** alignment-editor JSON (one origin text, target texts keyed by
id, alignment groups of token ids); Elena Spadini's
**RDF-OpenStemmata** shape for the plain Turtle dump; and the
FAIR packaging standards it emits — **RO-Crate**, **CITATION.cff**, and
schema.org/Wikidata identifiers for people and places.

The tool-by-tool survey behind much of this is the DHSI-East 2022 keynote
*A Toolkit for Humanities Research and Editing Ancient Documents*; the wider
map is the DSETools 2.1 catalogue (doi:10.5281/zenodo.24085262).

## Data, corpora and reference resources

- **Biblioteca Apostolica Vaticana**: the sample edition's page images
  (Codex Marchalianus, Vat. gr. 2125) are © Biblioteca Apostolica Vaticana, linked from its IIIF server and never
  copied into this repo.
- **MorphGNT** (James K. Tauber): the lemma-spelling mapping bundled as
  `js/lib/greek-lemma-mappings/` (CC BY-SA 4.0), and the Greek
  normalisation/accentuation rules behind THREAD3's Unicode checks.
- **MiDRASH** (Daniel Stoekl Ben Ezra, Luigi Bambaci, Vered Raziel Kretzmer and
  Moshe Lavee): *MiDRASH conventions for the transcription of Medieval Hebrew
  manuscripts* (2025, doi:10.5281/zenodo.17931140, CC BY 4.0), bundled
  unmodified as `data/third-party/midrash/conventions.csv` and the basis of
  THREAD3's crosswalk between those conventions and TEI
  (`js/tools/midrash.js`).
- **Charles Loder**: havarotjs and hebrew-transliteration (MIT), vendored as
  `js/lib/hebrew-translit/` for the Hebrew reading layer.
- **ETCBC/dss** (Martin G. Abegg Jr.'s transcriptions, via Text-Fabric) and
  **Scripta Qumranica Electronica** (Reinhard Kratz, Ingo Kottsieper and Esther
  Steudel): read at the user's side by the CLI; their data is never shipped in
  THREAD3.
- The **CATSS/CCAT** code documentation, from which THREAD3's CCAT-to-`@msd`
  converter was written (no CCAT data is shipped).
- **Symmachus** (Timothy A. Lee): its tagged witness transcriptions,
  morphological tag codes and alignment options shaped several Annotate and
  reading-edition decisions, including Hebrew final forms in search.
- **Digital Syriac Corpus** (CC BY 4.0): the texts from which
  `scripts/build-wordlist.mjs` can make a Syriac word list. The list is not part of
  THREAD3.

People whose published work THREAD3 has built on directly — often by porting
an algorithm, adopting a check, or vendoring a table — include James Cuenod,
David Flood, Joey McCollum, James Tauber, Charles Loder, Martijn Naaijer,
Bronson Brown-deVost, and the TELOTA, ITSEE, INTF and Bern DSL teams.

## Software bundled or built upon

Vendored in `js/lib/`, with their licences beside them: **CETEIcean**
(Cayless & Viglianti, BSD-2-Clause), **OpenSeadragon** (BSD-3-Clause),
**jQuery** and
**jQuery UI**, **xmllint-wasm** (libxml2 port, MIT), **PDF.js** (Mozilla, Apache-2.0), the Hebrew transliteration
packages above, and the lemma mapping above; fonts from `js/lib/fonts/`
(Gentium Plus and Noto Naskh Arabic under the SIL Open Font License 1.1,
with licence and copyright texts kept beside them in that directory) are
bundled for the reading edition. Three fonts whose licences do not grant
redistribution in a general software distribution (Bukyvede, Antinoou,
Estre) were removed from the repo rather than kept.
Test-only dependencies (`@xmldom/xmldom`, `fake-indexeddb`, `puppeteer`) are development tools, not shipped code. The side-by-side
viewer template in published ZIPs began as THREAD3's own RELS 398 course
template.

## Development

THREAD3 is built by Ken M. Penner, working with AI coding agents (Claude
Code, Codex and others) whose commits are credited in the git history, and
with the beyond-the-browser help of the manuscripts' home libraries for image
access. Errors in the acknowledgments — like errors in the code — are the
maintainer's.

*This page is a living list. When a feature is borrowed, its source belongs
here and at the point of use.*
