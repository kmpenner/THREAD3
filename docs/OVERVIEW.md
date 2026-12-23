# THREAD3: an overview for reviewers and new users

This page says what THREAD3 is for, what is not yet available, how it handles data and
AI-drafted text, and how to try it in a short session. The [User Manual](MANUAL.md)
has the detail.

THREAD3 is a free, open platform for making digital editions of ancient texts, from cataloguing and images through transcription, collation, linguistic annotation and translation to publication. Automated drafting and human curation work together at every phase, a project uses only the phases it needs, and each phase's output is reusable TEI data.

## At a glance

| | |
| --- | --- |
| **Purpose** | Making a TEI P5 edition of one section of one written witness (manuscript, papyrus, inscription or print), from identifying the witness to publishing the edition |
| **Intended users** | Scholarly editors, alone or sharing a project through GitHub; teachers and students of editing |
| **Author** | Ken M. Penner |
| **Version** | 0.3.1, 23 December 2026 ([changelog](../CHANGELOG.md)) |
| **Stage** | Early. The features described here work, but interfaces and file details may still change |
| **Use it** | <https://kmpenner.github.io/THREAD3/>, free and with no account |
| **Source** | <https://github.com/kmpenner/THREAD3>, MIT licence; third-party files keep their own licences ([LICENSE](../LICENSE)) |
| **Persistent identifier** | None yet. Cite the version and repository as in [CITATION.cff](../CITATION.cff) |
| **Platform** | A current desktop browser. The automated tests run in Chrome only; saving to a local folder and to the password manager needs Chrome or Edge |
| **Interface language** | English |
| **Background** | Inspired by the VMR CRE; see [ACKNOWLEDGMENTS.md](../ACKNOWLEDGMENTS.md) |

## What it does

An edition passes through nineteen phases, such as Transcribe, Normalize,
Apparatus and Publish. Each phase has three steps:

1. **Guide:** the editor says what matters in this phase.
2. **Draft:** a language model drafts it from the materials supplied and the earlier approved work.
3. **Curate:** automatic checks test the draft, and the editor corrects it, sends it back or approves it.

A language model is optional. An editor can write any phase by hand, import
existing work, or turn on **Work without AI** for the whole project. Phases that
an edition does not need can be switched off. The manual lists
[all nineteen phases](MANUAL.md#5-the-nineteen-phases).

The result can be downloaded as TEI XML, a web page, a complete static website,
Word, LaTeX or PDF (through the browser's print dialog). The web page has
[interlinear and reverse interlinear views](MANUAL.md#interlinear-and-reverse-interlinear), its words can be
[tagged and searched by meaning](MANUAL.md#senses-and-semantic-domains) from a list you supply, and its readers
can [choose the witnesses and base text of its apparatus](MANUAL.md#readers-choose-the-apparatus) and find, cite and
link a passage under [several reference systems](MANUAL.md#several-reference-systems), such as chapter and verse or page and line.
Readers can also [keep private notes on it and share the ones they choose](MANUAL.md#notes-readers-keep).

## Not yet available

The platform is still being built. These parts of its design are missing or incomplete:

- **Accounts and simultaneous editing.** Editors share a project through a GitHub repository, taking turns and reviewing each other's phases ([how](MANUAL.md#working-together-through-github)). People without write access can [propose work from a fork](MANUAL.md#contributing-without-write-access). A project lists its corpus and phase editors and their assignments, but THREAD3 has no user accounts and does not enforce them; access is controlled on GitHub. Two people cannot type in one text at once. Readers can [suggest corrections](MANUAL.md#suggestions-from-readers) to a published edition, but need a GitHub account to do so.
- **Corpus tools are basic.** Several editions can be [listed, tracked, published and searched as one corpus](MANUAL.md#several-works-as-one-corpus). Each project still covers one section of one main witness, with comparison witnesses for collation.
- **It has no OCR or handwriting recognition engine.** A vision-capable language model can draft a transcription, or output from Transkribus, eScriptorium, Kraken or Tesseract can be imported.
- **It does not establish a critical text automatically.** Constitute proposes readings with reasons, and the editor decides.
- **Linguistic work is mainly morphological.** Syntactic relations can be recorded and exchanged, but there is no treebank editor or search by grammatical construction. Words can be tagged with senses, but no list of senses is supplied.
- **It has no palaeographical search**, such as finding every image of a given letter.
- **It is not a hosted service with a live API.** Published sites carry static JSON files, and there are command-line and JavaScript interfaces ([API.md](API.md)).

## How AI involvement is recorded

- The original draft, the editor's guidance and the approved version are kept in the project for every cycle. **Diff** compares the draft with the current text.
- The TEI header's `<revisionDesc>` records how each approved phase was made: written by the editor, drafted by a model, drafted and then edited, pasted, or machine-approved. It names the model and gives the share of the draft the editor changed.
- A phase that Autopilot approved is marked "machine-approved: not reviewed". Until an editor approves it, the TEI has `status="unreviewed"`, the web edition carries a banner, and publishing to GitHub goes to a separate branch.
- The project report lists models, time, cost where known, checks raised and the amount of editing in each phase.

The checks find certain kinds of error, such as invalid TEI, missing lines, or
claims without a source. They do not show that a reading or translation is right.
A model can still produce a plausible mistake, so an edition needs an editor's
review against the images.

## Data, privacy and outside services

There is no THREAD3 server holding projects. A project is stored in the browser,
and clearing the site's data deletes it, so download a backup. The browser also keeps
a copy of THREAD3 itself (about 10 MB), so that it opens without a network.

Data leaves the browser when a feature needs an outside service:

- **Language model:** prompts, materials and page images go to the model endpoint you choose, under that provider's terms.
- **Images:** pages and manifests load from the library's own servers.
- **Lookups:** looking up names or importing scroll transcriptions contacts services such as lobid.org, VIAF, GeoNames, Wikidata and the Scripta Qumranica Electronica API.
- **Tesserae:** **Query Tesserae v6 API** sends the approved text through a proxy run by THREAD3's author. The proxy address can be changed.
- **GitHub:** publishing sends the edition to the repository you name, using your own token.

## Standards and exchange formats

- **Text:** TEI P5, validated in the browser against `tei_all`, with an ODD for each project.
- **Images and layout:** IIIF Presentation 2 and 3, PAGE XML, ALTO and hOCR.
- **Collation and language:** CollateX JSON, CoNLL-U and AGLDT.
- **Translation alignment:** TMX, NAACL, Alpheios and Scripture Burrito.
- **Annotation and bibliography:** W3C Web Annotation and Zotero CSL JSON.

See [Witnesses and Interoperability](MANUAL.md#6-witnesses-and-interoperability).

## Sustainability

A published edition is a set of static files that does not depend on THREAD3 or
on a language model. The platform is static too: anyone can
[run a copy](../README.md#running-it) from the repository. It is maintained by one
person, and no long-term support is promised.

THREAD3 is supported by the Social Sciences and Humanities Research Council of Canada through Insight Development Grant 430-2026-01662.

## Trying it in a short session

**Look through the sample (no key needed).** Follow the
[sample tour](MANUAL.md#2-first-run-explore-the-sample-edition). The sample shows
the workflow and the outputs. Most of it is unreviewed machine work, so do not
read it as an example of finished scholarship.

**Make something small.** The manual's
[first small edition](MANUAL.md#a-first-small-edition) uses one page and three
routes: with a model key, by copying prompts into any chat model, or with no AI.

**Useful things to test:**

- Introduce an error in a transcription and see whether the checks report it.
- Compare a model's draft with your corrections in **Diff**.
- Open the exported TEI in another editor, and read its `<revisionDesc>`.
- Export the project, then import it in another browser.

**Read the code and tests.** `js/edition/` holds the phases and checks,
`js/publish/` the outputs and `test/` the tests. The README explains
[how to run them](../README.md#tests).

Problems and questions can be reported as
[GitHub issues](https://github.com/kmpenner/THREAD3/issues).
