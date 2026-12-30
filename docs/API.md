# THREAD3 — API reference

THREAD3 is a static, server-free platform for digital editions: there is **no HTTP
server and no REST API**. `npm run serve` is only `python3 -m http.server`
for local preview (`package.json`). What THREAD3 exposes to other programs
is four surfaces, documented here:

1. a **static JSON API 1.0** inside published site/ZIP exports (§1);
2. a **read-only MCP server** over a local project, over stdio (§2);
3. **JavaScript globals** for browser pages and Node (§3);
4. a **command-line interface** for agents and editors (§4).

External services THREAD3 *consumes* (LLM endpoints, IIIF, GitHub, Wikidata,
the SQE API, Tesserae) are clients, not servers it runs; they are noted where
they appear. The aggregator files in `js/` are the authoritative export
lists; this document describes their contracts.

---

## 1. Static JSON API 1.0 (published sites)

When an edition is published as a website, `T3PUB.siteFiles(xml, opts)`
(`js/publish/site.js`) builds the file list, and `T3PUB.apiFiles(xml, opts,
reading, names)` adds a JSON API under `api/` — plain UTF-8 JSON, 2-space
indented, fetchable from any static host. The version is the string
`"THREAD3 static API 1.0"`, carried in `api/documents.json` (`format`) and
`api/manifest.json` (`conformsTo`). There is no server-side negotiation: a
frontend pins itself to that string.

| File | Always? | Contents |
| --- | --- | --- |
| `api/manifest.json` | yes | Dataset manifest (below) |
| `api/documents.json` | yes | Edition metadata + witnesses + counts |
| `api/units.json` | yes | One record per text unit |
| `api/units/<id>.json` | only when ≤ 2000 units | The same unit record, one file per unit |
| `api/references.json` | yes | The edition's reference systems (below) |
| `api/entities.json` | yes | The name index passed in as `opts.index`, verbatim |
| `api/factoids.json` | yes | Per-entity assertions (below) |
| `api/versions.json` | only when the TEI has variant `<app>`s | Slot store for the versions view (below) |

### `api/documents.json`

```json
{
  "title": "…",
  "format": "THREAD3 static API 1.0",
  "generatedBy": "THREAD3",
  "review": { "status": "partly reviewed", "parts": { "text": "approved", "translation": "unreviewed" } },
  "criticalWitness": "<id of the first witness, or null>",
  "witnesses": [ { "id": "…", "siglum": "…", "desc": "…", "source": "…" } ],
  "counts": { "units": 0, "witnesses": 0, "entities": 0, "perUnitFiles": true }
}
```

`witnesses` comes from `T3PUB.witnessesOf(xml)`: each TEI `<witness>` gives
`id` (`@xml:id`, falling back to `@n`), `siglum` (`<abbr>` text, else the id),
`desc` (remaining text), and `source` (`@source`). `criticalWitness` is the
first witness's id. `counts.entities` is the length of `opts.index`;
`perUnitFiles` reports whether the per-unit files were emitted.

`review` says what an editor has checked. `parts` has a key for each of `text`,
`transcription`, `translation`, `lemmas`, `names`, `variants`, `parallels` and
`commentary` that the edition has; each is `unreviewed` (a machine draft no
editor has approved), `approved`, or `unknown` (the TEI does not record it).
`status` for the whole is `unreviewed`, `partly reviewed`, `approved` or
`unknown`. `T3PUB.reviewOf(xml)` gives the same record.

### `api/units.json` and `api/units/<id>.json`

Built from the same search index as the offline search page
(`T3PUB.searchIndex(reading)`), so the API and the page cannot disagree.
Each record is:

```json
{ "id": "…", "n": "1:16b", "page": "p. 175",
  "references": { "lines": "175.1–4" },
  "text": "…", "translation": "…", "notes": ["…"],
  "lemmas": [ { "form": "…", "lemma": "…" } ],
  "senses": [ { "form": "…", "id": "33.69", "label": "…", "domains": [ { "id": "33", "label": "…" } ] } ],
  "names":  [ { "type": "persName", "name": "…", "ref": "#…" } ],
  "review": { "text": "approved", "translation": "unreviewed" } }
```

`id` is the unit's HTML `id` in the reading edition; `n` its verse label;
`page` the label of the preceding page row (`""` before the first);
`references` its reference in each further reference system, by system id;
`text`/`translation` the normalized and translated text; `notes` the
marginal notes of both; `senses` the meanings tagged on its words, each with its
domains, nearest first (`label` is empty where only codes may be published);
`lemmas` the distinct surface→lemma pairs in the
unit (`@lemma`, excluding `_`); `names` the distinct named entities
(`persName`/`placeName`/`orgName`). The per-unit file name is the unit id
with `encodeURIComponent` applied and `%` replaced by `_`. `review` has the
status of the text, translation, lemmas and names the record holds.
`names[].ref` is the entry the name points to, when it has one; `type` is
`persName`, `placeName`, `orgName` or, only with a `ref`, `name`.

### `api/references.json`

One record per reference system, the edition's own numbering first:

```json
[ { "id": "lines", "name": "Page and line", "levels": ["page", "line"],
    "references": [ { "ref": "175.5", "label": "p. 175, line 5", "units": ["vIsa.1.17"] } ] } ]
```

`units` are unit ids; it is empty for a line of the witness outside the edited text.

### `api/entities.json`

The publisher's name index (`opts.index`) written verbatim. The shape the
rest of the API relies on (see factoids) is an array of
`{ id, type, name, forms: [string], authority: [uri], pages: [string] }`.

### `api/factoids.json`

```json
{ "@context": { "schema": "https://schema.org/" },
  "edition": "…",
  "review": "unreviewed",
  "factoids": [ { "@id": "#<entity id>", "type": "…", "label": "…",
                  "assertions": [ { "predicate": "…", "value": "…" } ] } ] }
```

One factoid per index entry. Assertions, in order: `hasNameForm` = the name
and each distinct alternate form; `sameAs` = each `authority` entry starting
`http`; `occursOn` = each page in `pages`; `occursIn` = the id of each unit
whose `names` include this entity.

### `api/versions.json`

Present only when the TEI contains `<app>` variation units (and a DOMParser
is available); produced by `T3PUB.slotStore(xml, opts)`:

```json
{ "witnesses": ["Q", "B"],
  "segments": [ { "n": "1:17:",
                  "lemma":    { "text": "…", "wit": ["Q"] },
                  "variants": [ { "text": "…", "wit": ["B"], "type": "…" } ] } ] }
```

`n` is the unit's `@loc`/`@n`/source reference; `wit` lists witness ids
supporting that reading; `type` is the `<rdg>`'s `@type` (`""` if none).
Segments with no variants are omitted. A lemma or variant also has `source`
(the names of the scholars or editions it comes from) and `notes` when the
entry gives them; a segment has `notes` for those on the entry as a whole.

### `api/manifest.json`

```json
{ "@type": "Dataset", "name": "…", "conformsTo": "THREAD3 static API 1.0", "review": "unreviewed",
  "distribution": ["index.html", "edition.xml", "…", "api/documents.json", "…"] }
```

`distribution` lists every file in the published bundle (the API files plus
the `names` passed in). The order is load-bearing in the ZIP:
`index.html`/`edition.xml` first, `README.txt` last.

### Review status in the other files

`api/versions.json` and `api/factoids.json` carry `review` for the variants and
the names. `edition.ttl` and `ro-crate-metadata.json` have
`creativeWorkStatus`, `edition.usfm` and `translation.usfm` a `\rem` line, and
`CITATION.cff` an `abstract`, when some part is unreviewed. These have no
place for it, so read `api/documents.json` beside them: `api/entities.json`,
`api/references.json`, `vref*.tsv`, `cts-urns.tsv`, `references.tsv`,
`edition.stam.json`, `dts/*.json` and `evt/`.

### `llms.txt`

Every site carries an [`llms.txt`](https://llmstxt.org/) for a reader's own AI
assistant: what the edition holds and lacks, which parts no editor has
checked, how to cite it, its licence, and the files worth reading. It names
only files the site has. `T3PUB.llmsTxt(xml, opts, files)` writes it from
`T3PUB.coverage(xml, opts)`, the same record the MCP `coverage` tool returns
(§2). A corpus site has one that points to those of its works.

### `credit.json` and `index.md`

`credit.json` is the edition's credit line as data: `{ edition, editor,
source, license, licenseUrl, changes, quality, review, text }`. `quality` is
`unreviewed-machine-draft`, `partly-reviewed`, `curator-approved` or
`not-recorded`, and `review` has the status of each part. `editor` and
`license` are empty when the edition states none. `index.md` is the reading
text and translation as Markdown, passage by passage, with the same credit.

### Beside the API

The same bundle carries the edition as data, for frontends that want the
source rather than the API: `edition.xml` (assembled TEI), `edition.ttl`
(RDF Turtle dump of work, witnesses, entities, units — `T3PUB.turtle`),
`edition.stam.json`, `edition.usfm`/`translation.usfm`, `cts-urns.tsv`, `references.tsv`, `dts/`,
`vref.tsv`, `evt/` (EVT 3 viewer pack), `CITATION.cff`, and
`ro-crate-metadata.json`. See `docs/MANUAL.md` §7 (publishing).

---

## 2. MCP server (stdio, read-only)

```bash
node cli/thread3.mjs mcp <project-dir>
```

`cli/thread3.mjs` implements a Model Context Protocol server over stdio:
newline-delimited JSON-RPC 2.0 on stdin/stdout, protocol version
`2024-11-05`, server info `{ name: "thread3", version: "0.3.1" }`
(`cli/commands-run.mjs`). `<project-dir>` is a directory holding
`project.json`, or a project folder (`thread3.json` + `phases/`; §4).

Methods: `initialize`, `ping` (`→ {}`), `tools/list`, `tools/call`.
Notifications (requests without `id`) are ignored; a malformed JSON line is
skipped; any other method gets error `-32601` ("method not found").
Every `tools/call` result is wrapped as

```json
{ "content": [ { "type": "text", "text": "<payload as JSON>" } ],
  "structuredContent": { },
  "_meta": { "provenance": { "project": "…", "projectDir": "…", "at": "<ISO time>" } } }
```

and `initialize`/`tools/list` carry the same `_meta.provenance`.
Tool failures are returned as payloads (`{ "error": "…", "tool": "<name>" }`),
never thrown. If the project cannot be loaded, every tool except
`get_capabilities` returns `no project could be loaded: …`, and the
provenance gains a `loadError` field.

The 19 stage ids are `orient plan odd catalogue layout transcribe reread
normalize annotate entities collate constitute apparatus translate parallels
commentary assemble review publish` (`T3ED.STAGES`).

| Tool | Arguments | Result |
| --- | --- | --- |
| `get_capabilities` | — | `{ server: "thread3", version: "0.3.1", project: { id, title } \| null, stages: [{ id, status }], tools: [the eight names], limits: { network: false, writes: false, approval: "edits need the editor; this server only reads approved and drafted work" } }`. Works even with no project loaded (`stages: []`, `project: null`). A stage with no phase record reports `status: "unknown"`. |
| `list_phases` | — | `{ phases: [{ id, status }] }` — the `stages` array above. |
| `read_phase` | `{ stage }` | `{ stage, status, approved, work }`. `work` is the phase's approved `WORK` block, or its approved blocks joined as `=== KEY ===\n…`, else the latest cycle's curated text in the same form, else `""`. Unknown stage → error `unknown stage …`. |
| `run_checks` | `{ stage }` | `{ stage, checks }` where `checks` is `T3ED.check(project, stage, { WORK: work })` (§3.1). Error `no work to check in …` when the phase has no work. |
| `export_phase` | `{ stage }` | `{ stage, format: "text", work }`. Error `no approved work to export for …` when there is no work. Note `work` follows `read_phase`: with nothing approved it is the latest curated draft, not an error. |
| `search_entities` | `{ query? }` | `{ query, matches }`. `matches` are `T3TOOLS.entities(...)` records `{ tag, type, ref, text }` from the approved Entities work (or its latest draft), filtered to those whose `text` contains `query`, case-insensitively; an empty/absent query matches all. |
| `coverage` | — | What the assembled edition holds and lacks: `{ title, editors, date, license, url, cite, status, passages, first, last, language, witnesses: [{ id, siglum, description }], parts: [{ part, holds, status }], gaps: ["…"] }`. `status` for the whole is `unreviewed`, `partly reviewed`, `approved` or `unknown`; for a part, `unreviewed`, `approved` or `unknown`. A part is `approved` only when an editor approved the latest version of every recorded phase that made it. |
| `search_text` | `{ query?, name?, passage?, match?, any?, limit?, offset? }` | Passages of the assembled edition, by the rules of the website's search page: `"a phrase"`, `-word`, `*`. `passage` is a reference or range, to read or to search within; give it, `query` or `name`. `name` is a person, place or group by any spelling or its id, and finds all its spellings. `match` is `contains` (default), `starts`, `ends` or `exact`; `limit` is 20 by default, 100 at most. → `{ query, passage, match, total, offset, passages: [{ ref, link, text, place?, translation?, notes? }], next?, names?: [{ id, name, type, spellings: [{ form, passages }], authority }], alone?, note?, status: { text, translation, names? }, cite }`. `link` is relative to the published site. When nothing matches, `alone` counts each term by itself. |

`coverage` and `search_text` return an error until Assemble is approved.

The server never writes and never touches the network; approval remains the
editor's through the page or the `approve` CLI command.

---

## 3. JavaScript API

Loading differs by environment:

- **Browser:** pages load the part files, then the aggregator
  (`js/thread3-edition.js` gathers `js/edition/*` into `T3ED`, and likewise
  `T3TOOLS`, `T3PUB`). Load order among parts does not matter; cross-part
  calls resolve at call time.
- **Node:** `require('./js/thread3-edition.js')` (likewise `thread3-tools`,
  `thread3-publish`, `thread3-baseline`, `thread3-reading`, `thread3-lines`)
  loads the parts itself and sets `module.exports`. The CLI
  (`cli/thread3.mjs`) loads `vmr-collate`, `thread3-baseline`,
  `thread3-tools` and `thread3-edition` into a `vm` context with an
  `@xmldom/xmldom` `DOMParser`.

`package.json` is `"private": true` with no `main`/`exports`: THREAD3 is not
an npm package. Require by relative path, or copy the `js/` tree. Adding a
public function means registering it in its part **and** in the aggregator's
returned object, or pages and tests cannot see it.

### 3.1 `T3ED` — the guided-edition engine (`js/thread3-edition.js`)

No DOM, no storage, no network: the page supplies those; under Node, pass a
`DOMParser` (the tests use `@xmldom/xmldom`). The phases and their
instructions are parsed at run time from `data/skill/SKILL.md`
(`T3ED.parseSkill`), which stays the single source. Constants: `STAGES` (the
17 ids in §2), `FRAME` (stages whose output is not edition text: orient,
plan, odd, assemble, publish), `INFO` (per-stage label/blurb), `SCOPES`
(scope presets), `BLOCK_SHAPES`, `PUBLISH_FORMATS`, `PAGE_STAGES`.

The core lifecycle (project is a plain JSON object throughout):

| Function | Contract |
| --- | --- |
| `newProject(item)` | Create a project. `item`: `{ title, witness, section, scope, target_language, notes }` (the CLI `new` flags). |
| `setupOrient(project, …)` | Seed Orient identification/standards on a new project. |
| `googleBook(address)` / `repeatedImages(images)` | The book a Google Books address names, `{ id, url, image }` or null (`image`: a page picture, which cannot be linked to); the names under which one picture appears more than once, `[[name, …], …]`. |
| `pdfPlan({ file, pages, count, printed, source, provenance, sha256, how })` | What pages of a PDF are called and where they come from: `{ pages, names, label, provenance }`. Throws if the pages asked for make no sense. |
| `addMaterial(project, mat)` | Append a material `{ kind, label, provenance, text, images, request, … }`; returns it with its assigned `id`. |
| `parseSkill(md)` | Parse `data/skill/SKILL.md` into the stage/skill structure the prompts are built from. |
| `inputsFor(project, stage)` | What a phase is given: approved earlier work + materials. |
| `buildPrompt(project, stage, skill, opts)` | The draft prompt for a stage (`opts` may select a page). `buildIndependentPrompt` is the blind-reread variant; `promptToText` renders a prompt object as text; `describePrompt` summarises one. `scriptProfile(project)` returns the script-specific spelling guidance (keyed by the text's `rootLang`) injected into Transcribe and Reread prompts only. |
| `startCycle(project, stage, guidance)` | Begin a guide→draft→curate cycle with the editor's guidance. |
| `receiveDraft(project, stage, cyc, response, meta)` | Record a model reply (`=== BLOCK ===` format) as the cycle's draft; `meta` carries model/usage attribution. |
| `approve(project, stage)` | Approve the curated draft — approval is the only way forward; later phases see approved work, never raw drafts. Also `skip(project, stage, reason)`, `reopen(project, stage, why)`, `reapprove(project, stage, { reviewed })` (keeps the work; `reviewed: true` turns a machine approval into the editor’s), `advance(project)`, `nextDue(project)`, `isStale`/`staleFrom`/`downstream`. |
| `approved(project, stage)` / `approvedWork(project, stage)` | Whether a stage is approved / its approved `WORK` text. `approvedWork` returns `""` unless the cycle's status is `approved`. |
| `check(project, stage, blocks)` | The automatic curator checks. Returns `[{ level, code, msg, at?, fix? }]`; `at` is ≤12 jump-to places `[{ label, find }]` in `WORK`, `fix` an optional one-click correction. `checkXML(fragment, wholeDocument)` checks well-formedness/structure alone. |
| `edition(project)` | Assemble the approved phases into one TEI document (string). |
| `readTEI(xml, opts)` / `importTEI(project, xml, opts)` / `exportTEI(project, stage)` | Read TEI (or a bridged format) into a `{ stage: WORK }` map; import it as approved phases; export one phase as TEI (`phaseTEI`). Many importers are registered (`IMPORTERS`, `registerImporter`): PAGE/ALTO/hOCR layout, Alpheios, Ugarit, Web Annotation/Hypothes.is, CSL-JSON, ITSEE/CollateX-family, Text-Fabric (§3.2), and more — see Appendix A. |
| `exportPhase(project, stage, opts)` / `importPhase(project, pkt, opts)` / `mergeProject(target, incoming)` | Phase packets for collaboration without accounts, and phase-by-phase merge of two project copies. |
| `toFolder(project, opts)` / `fromFolder(files)` | The readable project-folder form (`thread3.json`, `phases/`, `history/`, …; format `STORE_FORMAT`) and back; `folderChanges`, `applyFolderEdits`, `folderZip`/`unzipFolder`, `blobsOut`/`blobsIn`. |
| `ghPublish(…)` / `ghFiles(…)` / `ghMessage(…)` / `gitSha(…)` | Publish a project folder to GitHub from the browser. |
| `ghOpen(gh)` / `ghChanges(project, r, seen)` / `ghAddress(text)` | Open a published project from GitHub (no token for a public repo); find the phases a colleague has changed since this browser last saw them; read a repository address. |
| `runAutopilot(…)` and the `autopilot*` family | Machine drafting: `autopilotStart(project, { from, redrafts, by, why })` opens a run, `autopilotNext` gives the next pilot/draft/fill/stop step, `autopilotApplyPilot/Draft/Fill` ingest results, `autopilotStatus`, `autopilotRules` (incl. `humanApproved`), `machineApprove`, `isMachineApproved`, `isUnreviewed`, `markUnreviewed`. Machine approval keeps `status: 'approved'` with `approvedBy: 'autopilot'` marks. |
| `upgrade(project)` | Migrate older projects on load/import (newer phases, reconciled `current`). |
| `parseIIIFManifest(…)`, `iiifManifest3(…)`, `parseIIIFToml(…)`/`iiifManifestFromToml(…)`, `facsimileZones(…)` | IIIF Presentation v2/v3 import, manifest generation, and page-zone handling. |
| `oddSchema(…)`, `schemaErrors(…)`, `specCheck(…)`, `oddCheck(…)`, `runSchematron(…)` | The project's ODD schema: generate it, validate against it, and run embedded Schematron-style rules. |

Appendix A lists every exported name (477). Signatures not given there
follow the same plain-object style: functions take the project (and usually
the stage) and return strings, records, or updated project state; the Node
tests in `test/*.test.mjs` are the executable examples.

### 3.2 `T3TOOLS` — deterministic phase tools (`js/thread3-tools.js`)

No model, no DOM; runs in browser and Node. Each tool either drafts what a
rule can draft or checks a model's draft. Per-phase dispatch:
`checks(project, stage, blocks, add)` runs the stage's checks,
`prompt(project, stage, opts)` builds the tool's prompt note,
`note(project, stage, work)` summarises findings, and
`prepare(project, stage, ctx)` prepares the tool's context.

Key entry points by concern:

- **Text/rules:** `fold(s)` (matching fold: ſ→s, sigma/Coptic unification),
  `lev(a, b)`, `tokens(text)`, `applyRulesWord(word, rules)` /
  `applyRulesText(text, rules)`, `learnRules(work, existing)`,
  `scoreRules(…)`, `inconsistencies(…)`, `decisions(…)`,
  `parseVariantDict(text)` / `variantForm(word, dict)` / `classifyVariant(…)`.
- **Reread:** `compareReadings(first, second)`, `linesOf(work)`,
  `independentOf(…)`; `smoothingRate(cmp)` (share of differing lines that are
  kind-B smoothing), `voteCorrections(words, checks)` (2-of-3 ballot over
  per-word corrections), `wordZoneId(rawLine, wordIndex)` (a word's facsimile
  zone id, carried as `wz` on reread/HTR check jumps). Look-alike letters in
  Greek words are folded before comparison (`T3ED.foldLookalikes`, also used by
  `draftScore`), so they classify as smoothing, not as reading differences.
- **Collate/apparatus:** `checkApparatus(work)`,
  `apparatusFromCollation(coll)`, `reconstructWitness(…)`, `correctors(…)`,
  `parseApps(…)`, exports `ptaCollationExport`, `openCbgmExport`,
  `itseeExport`/`readITSEE`, `alignmentCSV`, `witnessTokens`,
  `wordFrequency`, `witnessAgreement`, `variationHeatmap`,
  `collationUnits`/`readCollationUnits`/`isCollationUnits`.
- **Validation:** `validateTEI(validateXML, rng, doc)`, `validateWith(…)`,
  `schemaFor(…)`, `rulesCheck(…)`, `plainErrors(…)`, `workLines(…)`.
- **Annotate/entities/catalogue:** `entities(work)` →
  `[{ tag, type, ref, text }]`; `lexiconFrom(…)`, `checkAnnotation(…)`,
  `scoreAnnotation(…)`, `conllu(…)`, `agldt(…)`/`agldtPostag(…)`,
  `parsing(…)`; `gazetteerFrom(works)`, `checkEntities(work, gazetteer)`,
  `checkCatalogue(work, manifests)`, `wikidataLabels(uris)` (asks Wikidata),
  `authorityCandidates(…)`/`authorityPick(…)`/`addAuthority(…)`/`authorityTEI(…)`,
  `phoneticKey(…)`/`clusterMentions(…)`/`attributeSuggestions(…)`/`applyAttributes(…)`.
- **External corpora:** `parseTF`/`tfExport`/`readOtype`, `dssWitness(…)`,
  `dssScrolls(…)`, `dssPassage(features, passage)` (local ETCBC/dss copy),
  `SQE_API`, `sqeEditionsURL`/`sqeTextURL`/`sqeFind`/`sqeWitness` (Scripta
  Qumranica Electronica), `parseRef(…)`.
- **Kinds of parallel:** `PARALLEL_TYPES` (`[{ id, label, help }]`), `parallelNotes(work)`
  → `[{ i, target, kind, given, text }]`, `setParallelType(work, i, kind)` → the
  phase's TEI with note `i` marked `type="parallel" subtype="…"`. These three are on `T3ED`.
- **Editors:** `project.team` is `[{ id, name, role, phases, github, orcid }]`, role `corpus` or
  `phase`. `assignedTo(project, stage)`, `memberDuty(member)`, `cleanTeam(list)`,
  `mergeTeam(base, mine, theirs)` → `{ team, changes, conflicts }`, `codeowners(project)`,
  `teamResp(project, header)`, `TEAM_ROLES`, `githubName(text)`, `orcidOf(text)`, all on `T3ED`.
- **Fork and pull request:** `ghProposable(project, gh, seen)` lists the phases that differ from the
  repository, as `[{ stage, paths, approved, machine, behind }]`. `ghPropose(project, gh, fork,
  { stages, title, note, author, seen, branch })` commits those phases' files to a branch of the
  contributor's fork (`{ repo, token }`) and returns `{ branch, commit, written, url, pull }`, where
  `url` opens GitHub's filled-in pull-request page. `ghProposals(gh)` lists open pull requests,
  `ghProposalReview(project, gh, proposal)` returns `{ files, changes, authors, others, partial }`
  for the phases one of them changes, and `creditProposal(project, proposal, stage)` records
  accepted work in `project.contributions` with `proposal: true`.
- **Interlinear:** Annotate's `GLOSSES` block holds one `<spanGrp type="gloss" n="verse" xml:lang>`
  per verse, with one `<span target="#word-id">gloss</span>` per word; the order of the spans is the
  reading order. `interlinearUnits(work, glosses)` returns `[{ n, moved, words: [{ id, word, lemma,
  msd, gloss, more, place }] }]` (`more` holds the glosses in further languages, by language code;
  each has its own `<spanGrp>` after the main one), `glossesXML(units, lang)` writes the block back, `moveWord(unit, id,
  place)` and `fillGlosses(units, transXml, lang?)` change the units, `setGlosses(project, xml)` and
  `projectGlosses(project)` store and read the block, and `glossTranslation(units, lang)` makes an
  aligned `<div type="translation">` from it. `edition(project)` puts the groups in a `<standOff>`
  before `<text>`.
- **Senses:** `project.senseList` is `{ name, source, publish, entries: [{ id, label, def?, parent?,
  lemmas?, auto? }] }`; `senseList(text)` makes `{ entries, problems }` from a table, JSON or a TEI
  taxonomy. Annotate's `SENSES` block holds one `<spanGrp type="sense" n="verse">` per verse with a
  `<span target="#word" ana="#sem-33.69"/>` per word; `cert="low"` marks a proposal nobody has
  checked, which `edition()` leaves out. `senseUnits(work, senses, list)` returns the units of
  `interlinearUnits`, each word with `senses` (entry ids) and `draft`; `sensesXML(units)` writes the
  block, and `projectSenses` and `setSenses` read and store it. `senseFind(list, query, lemma)` and
  `senseEntry(list, id)` look entries up. `senseBatch(units, max)` picks verses with untagged words,
  `sensePrompt(project, units)` returns `{ text, cut, empty }`, and `readSenses(units, list, reply)`
  puts the reply in as proposals and returns `{ set, unknown }`. `T3PUB.pageSenses(page)` reads the
  list a reading page carries, and `senseOf(list, key)` gives one entry with its domains.
- **Unknown words:** `project.wordList` is `{ name, source, licence, date, words, sha, pairs, url }`,
  where `url` holds the list as a data URI and `pairs` the letters a hand makes alike;
  `project.wordChecks` holds the places the editor has checked. `readWordList(text)` parses a list,
  `wordListText({ word: count }, about)` writes one, and `setWordList(project, text, about)` stores
  it (`wordlist.tsv` in a project folder). `textWords(xml)` returns the Syriac words of a
  transcription as `[{ word, raw, page, line, key, start, end, marked }]`, and
  `unknownWords(project, xml)` returns `{ total, marked, unknown }`, each unknown word with
  `similar` and `checked`. The check `unknown_word` gives only the count. `checksForModel(checks)`
  leaves it out, and must be used wherever checks are shown to a model.
- **Sign list:** `project.signList` is `{ text, date }`: how the edition writes each letter form and
  abbreviation mark, in plain text. `setSignList(project, text)` stores it (empty text removes it),
  `signNote(project)` returns the section that Transcribe, Reread and the independent reading are sent, or
  `''`, and `proposeSignList(work)` returns `{ text, choices, signs }` from a transcription: a first list, the
  signs its pages write in two ways, and the counts and examples of each sign.
- **Glyphs:** `project.glyphs` is `{ list: [{ char, name, desc }], date }`: the signs the TEI describes. The
  stored text keeps the plain character. `addGlyphs(xml, project)`, which `edition` and `phaseTEI` call,
  puts `<g ref="#g-NAME">` round each listed character inside `<abbr>` and `<am>` and writes the `<charDecl>`
  (`markGlyphs` does the first alone; `plainGlyphs(xml, list)` undoes it). `setGlyphs(project, list)` stores
  the table and throws on a row it cannot use; `glyphsFromSigns(text)` drafts one from the sign list;
  `glyphLines` and `readGlyphLines` are its text form; `readGlyphs(xml)` reads a document's `<charDecl>`, as
  an import does. `glyphsLacking(project)` names the elements the approved Schema leaves out: with any
  missing, the TEI keeps the plain characters. `glyphKey(project)` goes into saved check and validation keys.
- **Column pieces:** `stripTargets(project, prompt)` lists the page images of a prompt to cut into columns,
  each `{ at, key, id, file, cols, lines, boxes }`; `planStrips(boxes, { lines, trusted, rtl })` says where to
  cut, as `[{ col, cols, part, parts, box, scale, numbers: [{ n, y }] }]`; and
  `insertStrips(prompt, { key: [{ plan, url }] })` puts the pieces after their pages. `project.strips = false`
  turns them off.
- **Settling readings:** `settlePlaces(project, work, first, blind)` returns `{ places, skipped }`: the
  places of a Reread where the present text, the transcription and the blind reading differ in their
  letters, or that are marked unclear, each with its `readings`. `settle(project, blocks, place, choice)`
  puts the editor's reading into `blocks.WORK` and a line into `blocks.DECISIONS`, records it in
  `project.settled`, and returns `''` or why it could not; `choice` null marks the place unclear.
  `unsettle(project, blocks, key)` takes it back. `settleText(work, place, choice)` gives the edited
  text alone; letters in square brackets (`corpu[s]`) go into `<supplied>`. `settleSpot(project, work, page, line, at)` says where on which image a place is, from
  `project.linePoints` or matching line boxes, or null.
- **An imported draft checked line by line:** `checkPages(project, work)` returns `{ pages, unplaced }`, each page
  with its image `key` and its `lines` (`{ i, page, n, box, text, marked }`); `unplaced` are the lines with no known
  place on an image. `checkSheets(lines, w, h)` plans the numbered sheets of lines, which `T3ENH.sheets(src, lines)`
  draws in the browser. `draftCheckPrompt(project, page, urls)` asks a model for the lines it would change;
  `readDraftCheck(text, lines)` reads the reply, and throws if it is not a list of lines or `NONE`.
  `correctLines(work, page, replies)` returns `{ xml, changes, held }`: unchanged words keep their markup, and a line
  that seems to belong to its neighbour, or crosses other markup, is held back.
  `recordDraftCheck(project, stage, results, meta)` makes a new draft of it (never an approved one), with the list in
  `cycle.draftCheck`, or returns null if nothing changed; `undoDraftChange(cycle, k)` puts one line back.
- **Around Kraken** (which runs outside THREAD3): `KRAKEN_MODELS` and `krakenModel(language)` name the models THREAD3
  suggests. `arrangeLines(lines, w, h, { rtl })` puts the lines Kraken finds (`{ b: baseline, p: outline }`, in pixels)
  into columns in reading order, cuts a line that ran across two columns, and lists what lies outside the text.
  Where the finder gives each line a type (`t`), `apart` holds the apparatus, margins, running head and foot of the page.
  `krakenPAGE(pages)` writes its reading, with each letter's confidence, as PAGE XML for `importTEI`.
- **Teaching Kraken a hand:** `pickCanvases(canvases, spec)` chooses pages of `parseIIIFManifest` by label.
  `boxRows(record, w, h, { rtl, lines })` gives the lines of a page from `project.lineBoxes[key]`, `{ columns, lines, areas }`:
  as the editor set them, or found among `lines` inside a text area the editor drew. It returns null when there is nothing
  set, or when `record.asked` says the boxes are a model's as it gave them. `placeByBoxes(page, record)` puts the lines of
  a page of `pageLines` where the boxes are, or returns null when the two do not match one to one.
  `columnRows(lines, w, h, { rtl, area })` finds the lines of one main column with notes around it, or returns null, and
  `mainBlock(rows)` says which of them, once read, are the main text (`[first, last]`). `addPages(work, more)` puts new
  pages after those of a text. `pageLines(work, layout)` lists each page's lines with their text, markup and place;
  `takeLines(work, lines)` puts corrected lines (`{ id, read, corrected, unsure }`) in and returns `{ xml, changes, held }`.
  `tiePages(project, work, layout)` returns `{ work, pages, untied }`: the pages of `pageLines`, and with them (`tied`) those
  whose lines have no place of their own but match `project.lineBoxes` column by column. Those lines get ids in the returned
  `work` only; give that to `takeLines`, and take the ids out again with `untie(work)`. `untied` says why a page could not be
  placed: `[{ image, key, keys, page, lines, why }]`. `lastPage(work)` is the highest page number in a text.
  `trainingLines(page, { skip })` returns `{ lines, left }`, only lines whose every letter is visible on the page;
  `holdOut(pages, test)` divides them into `{ train, dev, test, how }`; `readingErrors(read, truth)` counts letters and
  accents apart; and `pageXMLOf(surface, date)` writes one page as PAGE XML.
- **A transcription that exists already:** `knownText(source)` takes the text of a TEI file, or of a plain one, as it stands on
  the page; U+E000 stands where letters are lost, doubtful, supplied or corrected, and U+E001 where the source begins a line.
  `matchKnown(lines, known, { marks })` lays roughly read lines (`{ id, text }`) along it, in any script, and returns
  `{ lines: [{ id, text, like, why, from, to }], from, to, like, gain, chance, fits }`. `text` is null for a line with no place in it, `why`
  says what a person must look at, and `fits` is false when the reading is no more like the text than chance would make it.
  Matches are kept in `project.linesMatched`, by page.
- **A random check of the approved text:** `blindLines(project)` gives the lines that can be drawn, `{ stage, lines, left }`, and
  `blindDraw(lines, n, seed)` draws from them, always the same for one seed. `blindCompare(text, read, marks)` counts letters and
  accents wrong; `blindSwap(seed, key)` says whether the edition's reading stands second when the editor settles a line;
  `blindRest(lines, drawn)` marks what the other lines say, to show later that they have changed; and `blindRange(k, n)` is the
  95% range (Wilson) for k wrong of n. `blindReport(project)` gives the last finished check in numbers, or null, and
  `blindSays(report)` in sentences, which are also `report(project).randomCheck`. Checks are kept in `project.blindChecks`, with
  the draws that were given up.
- **A trial of models on the editor's own pages:** `trialReading(reply)` takes the text of the page out of a model's reply.
  `trialScore(read, lines)` compares a whole page with its corrected lines (`{ text, counted }`) and returns
  `{ letters, wrong, added, marks, marksWrong, byLine }`; capitals, forms of sigma, punctuation, spaces and line ends are not compared, and a
  line that is not `counted` counts for nobody. `trialCost(price, { input, output, images })` gives dollars, or null when no
  price is known. `trialSurer(a, b)` says how often, when the same lines are drawn again at random, the first `byLine` has
  fewer wrong letters than the second (0.5 is a toss-up). Trials are kept in `project.modelTrials`.
- **A closer look at one place:** `settleCrops(project, work, place)` returns `[{ kind, key, label, box }]`, the
  parts of the images to cut (`line`, `word`, `alike`, `letter`; `box` in shares of the image);
  `settleAlike(work, place, max)` the clear words most like the readings, and `settleDiffer(place)` the letters
  they differ in. `T3ENH.cut(src, boxes)` cuts them, enlarged. Where a line's course is known, `box` has a fifth
  member, `[[x, dy], ...]`, and the crop comes out level. `lookPrompt(project, place, crops)` asks a model,
  with a `url` on each crop; `readLook(text)` returns `{ reading, why, strokes, sure }` or null; and
  `setLook(project, place, look)` keeps it in `project.looks`, so that `settlePlaces` offers it as a reading.
- **Line boxes:** `findBoxes(gray, w, h, n, areas)` proposes `{ width, height, columns: [{ box, lines }] }`
  from a grey image, in `n` columns or inside the boxes `areas`. A line is `[x0, y0, x1, y1]`, with a fifth
  member `{ mid: [[x, y], ...], half }` when it was followed: its middle from left to right, and its reach
  above and below. In TEI that is the zone's `points`. `followLines(gray, w, h, box)` finds the lines of one
  block and `textBlocks(gray, w, h, n)` the blocks. `lineYAt`, `linePolygon`, `polygonLine`, `moveLine`,
  `resizeLine`, `bendLine` and `lineOrder` work on one line; `splitLine(line, x)` gives its two parts, or null too near an
  end, and `joinLines(a, b)` makes one line of two; `cropSlices(line)` gives the upright slices
  that make its crop level. `lineCounts(project, key, work)` returns `{ text, found, same }`, or null.
- **Reference systems:** `project.refSchemes` is `[{ id, name, levels, table }]`, where each line of
  `table` is `passage = reference`. `refTable(text)` parses it, `refUnits(xml)` lists the passage
  numbers of the edited text, `refCheck(scheme, units)` returns `{ matched, unknown, uneven,
  missing }`, and `refSchemeId(name, taken)` makes an id. `edition(project)` calls
  `addReferences(xml, project)`, which writes `<milestone unit ed n>` elements (`unit="absent"`
  where a passage has no reference) and a `<refsDecl xml:id="refs-ID" n="name">`. On the
  publishing side, `T3PUB.readSchemes(reading)` returns the systems a reading page carries,
  `[{ id, name, levels, units: [[ref, label, [unit ids]]] }]`; the first is always `text`, the
  edition's own numbering, and `lines` or `pages` is the witness's. `refFind(units, query)` gives
  the indexes a typed reference means, `refSpan(refs)` shortens a run (`175.1–4`),
  `referencesTSV(schemes)` writes the table, and `citationTree(scheme, first)` returns a DTS
  `{ tree, members }`. A page opens at a passage from `#ref=ID:reference`, as in `#ref=lines:175.5`.
- **Reader notes:** `notesScript(repo, title)` returns the script that lets readers keep notes in
  their browser's `localStorage`, under `t3-notes:` and the page's path; `html()` includes it except
  in print, with `repo` from `suggestTo`. `notesPage(notes, source, title)` returns the
  file a reader downloads, a W3C Web Annotation `AnnotationPage` with a `TextQuoteSelector` and a
  `FragmentSelector` for each note, and `notesFrom(json)` reads it back, leaving out anything
  incomplete. A note is `{ id, row, layer, place, quote, prefix, suffix, text, made, changed, shared? }`.
- **DTS files:** `dtsFiles(reading, opts)` writes a static snapshot in the shapes of DTS 1.0, with
  one citation tree for each reference system: `navigation.json` for the default tree and
  `navigation.ID.json` for each other. It answers no queries: a request for one passage, or for
  part of a tree, needs a DTS server.
- **Corpus:** a list of works, `{ thread3Corpus: 1, title, description, works: [{ id, slug, title,
  witness, section, language, repo, branch }] }`, kept as `corpus.json`. `cleanCorpus(x)` returns a
  well-formed one or null; `corpusAdd(corpus, project, gh)` adds or updates a work;
  `corpusStatus(project)` gives `{ done, total, phases: [{ stage, state, who }] }`;
  `ghCorpus(gh)` and `ghCorpusSave(corpus, gh, sha)` read and save the list on GitHub, refusing to
  overwrite one not yet seen; `ghWorkStatus(work, gh)` reads a work's state without opening it.
  `T3PUB.corpusFiles(corpus, { id: { xml, opts } })` builds the website.
- **Readers' suggestions:** `project.suggestTo` (`owner/name`) puts the form on the published page
  (`T3PUB.suggestScript(repo, title)`). `ghSuggestions(gh)` reads the open GitHub issues it makes,
  each through `readSuggestion(issue)`; `suggestionStages(project, s)` lists the phases holding the
  text meant; `suggestionEdit(project, s, stage, proposed)` returns `{ work, words }` or `{ why }`;
  `acceptSuggestion(project, s, { stage, proposed, byHand })`, `declineSuggestion(project, s)` and
  `suggestionDone(project, s)` keep `project.contributions`, which `suggestionResp(project)` credits.
- **Translate/parallels/tables:** `alignTranslation(src, tr)`,
  `reuse(source, corpus, opts)`, `gatherReuse(…)`, `mentions(…)`,
  `parseTesseraeResults(…)`/`queryTesserae(…)`, `stopFor(…)`/`profileFor(…)`,
  `parseCSV(text)`/`csvToTable(…)`, `parseOAIPMH(xml)`.

Appendix B lists all 142 exports.

### 3.3 `T3PUB` — publishing (`js/thread3-publish.js`)

- `html(xml, opts)` → self-contained reading-edition HTML (string);
  `word(xml, opts)` → Word `.doc` (HTML string); `latex(xml, opts)` →
  LaTeX (string); `docx(xml, opts)` → OOXML `.docx` (`Uint8Array`);
  `epub(xml, opts)` → EPUB 3 ZIP bytes.
- `siteFiles(xml, opts)` → `[{ name, data }]` for the whole static site
  (§1; order: `index.html`, `edition.xml` first, `README.txt` last);
  `site(xml, opts)` → the ZIP (`zip(files)`, uncompressed archive;
  `crc32` exposed).
- `report(r, opts)` / `reportCSV(r)` → the phase-by-phase project report as
  HTML / CSV (drafts, models, time, cost, checks, draft-vs-approved distance).
- Site data builders: `apiFiles`/`factoidStore` (§1), `turtle(xml, opts)`,
  `evtConfig(xml, opts)`, `slotStore(xml, opts)`, `roCrate(files, xml, opts)`,
  `ctsUrns(reading, opts)`, `vref(reading, kind, book)`, `usfm(xml, reading,
  book, opts)`, `stamStore(reading, opts)`, `citationCff(xml, opts)`,
  `searchIndex(page)` / `searchPage(page, opts)`, `witnessesOf(xml)`,
  `viewerPage`/`madePage`/`namesPage`/`unitsPage`/`versionsPage`,
  `readMsd(msd)` / `posOf(msd)` / `translit(text)`.
- Design/style: `renditions(odd)`, `styleRules`/`styleSheet`,
  `designCSS(design)`, `DESIGN_PRESETS`, `PAGE_SIZES`, `oddDocument(odd)`,
  `displayGaps`/`displayRules` (coverage checks), `lookCSS`.

Appendix C lists all 93 exports.

### 3.4 `T3BASE` — deterministic collation baseline (`js/thread3-baseline.js`)

Aligns a witness's approved text with every other witness the project holds,
via `VMRCOLLATE`, with no model. Exports:

- `readWitness(text, v11n, book)` — parse pasted verse-numbered text or TEI
  `<ab n="…">` into a witness.
- `witnessTEI(witness)` → `{ verses, xml }` — the material form of an added
  witness (the page then adds it with `T3ED.addMaterial`).
- `unitKey(n)`, `unitWords(…)`, `unitsOf(xml)`, `skeleton(…)`.
- `build(self, others, opts)` → the baseline record (`opts`: `rules`,
  `ignore`, `algorithm`, `match`, `variantDict`). `compare(draftXML, base)`
  checks a model collation against it; `response(base, opts)` renders the
  baseline as a draft reply.
- `gather(project, v11n)` → `Promise<{ self, others, book, skipped } | null>`
  (null when no approved normalize/reread/transcribe text exists);
  `compute(project, v11n)` → `Promise<base | null>`, the gathered baseline
  stamped with `at`, `book`, `otherScript`.

Note: older docs mention `T3BASE.publishToWorkbench`; the current exports
have no such function — adding a witness to the browser library is
`witnessTEI` + `T3ED.addMaterial` (`modules/edition/js/publish.js`).

### 3.5 `VMRCOLLATE` — word alignment (`js/vmr-collate.js`)

Needleman–Wunsch alignment (optionally `{ algorithm: 'dekker' }` anchored).
Exports: `tokenize(words, opts)`, `align(a, b, equals)`,
`collate(witnesses, opts)` → alignment table, `variants(…)`,
`anchoredAlign(…)`, `parallelColumns(…)`, `transpositions(…)`,
`matchRule(…)`, `stripMarks(…)`, `normalizeToken(…)`,
`buildRegularizer(…)`, `witnessText(…)`, `collatexInput(witnesses, opts)`
(CollateX JSON).

### 3.6 `T3LLM` — LLM client (`js/thread3-llm.js`)

A client for any OpenAI-compatible chat-completions endpoint — OpenRouter by
default (`https://openrouter.ai/api/v1`), or a local server. The key is the
user's own, sent only to the configured endpoint; kept in `sessionStorage`
by default, `localStorage` only on request, or via OpenRouter PKCE sign-in /
the browser credential vault. Exports:

- `settings()` → `{ endpoint, key, model, effort, maxTokens }` (current
  values; defaults defined in the file); `save(settings)`, `forget()`,
  `remembered()`, `ready()` (whether a usable key/endpoint is configured).
- `complete(prompt, opts)` → `Promise<{ text, model, usage, finish, ms }>`
  (streams when `opts.onProgress` is given; retries once at a lower output
  cap or with inlined images when the endpoint demands it).
- `listModels(opts)` → `Promise` of the endpoint's model list
  (`GET <endpoint>/models`).
- `keyInfo(opts)` → `Promise<{ label, limit, remaining, usage, isFreeTier } | null>`
  (OpenRouter key usage; `null` elsewhere or without a key).
- `signIn()` / `finishSignIn(url)` (OpenRouter PKCE), `canVault()`,
  `keyFor()`, `vaultStore(…)`, `vaultLoad(…)`.
- Presets and routing data: `PROVIDERS`, `providerFor(id)`, `SUGGESTED`,
  `FRONTIER`/`frontierFor(providerId)`, `BENCH`, `nextFrontier(model,
  providerId)`, `tokenCap(message)`, `quotaWait(…)`, `partText(…)`.

### 3.7 Page/UI globals (internal helpers)

These are loaded by the module pages and are not a stable programmatic API;
they are documented so page code can be understood. Entry points:

| Global | File | Entry points |
| --- | --- | --- |
| `T3` | `js/thread3-shell.js` | `{ root, esc, toast, confirm, alert, prompt, formDialog, modal, loadDemo, updateCount, icons }`; also `window.T3THEME` (site/user/project theme). `loadDemo` is left from an earlier version: its data file is not in this repository, so it does not load anything. |
| `T3TEI` | `js/thread3-teiedit.js` | `mount(el, { xml, tools, onChange, signs?, allowed?, spec? })` → `{ get(), set(xml), root, apply(…), insert(text) }`; `toolsFor(stage)`, `signsHTML(…)`, `TOOLS`, `SETS`. |
| `T3XML`, `T3COLL`, `T3REG` | `js/thread3-colledit.js` | `T3XML`: XML string helpers (`parse`, `serialize`, `el`, `all`, `text`, `html`, dialogs). `T3COLL.mount(el, { xml, onChange })` (variant-unit editor), `T3REG.mount(el, { xml, onChange })` (regularisation editor); each returns `{ get, set, mount, … }`. |
| `T3IDENT`, `T3BRIEFS` | `js/thread3-formedit.js` | `mount(host, opts)` form editors for Orient identification JSON and Plan briefs; the mounted editor exposes `get()`/`set(…)`. |
| `T3READ` | `js/thread3-reading.js` | `layout(xml, { DOMParser, settings })` → `{ head, shelf, footer, pages: [{ n, lines: [{ n, html }], notes: [{ mark, html }] }] }`; `html(xml, opts)`; `docx(xml, opts)` → `Uint8Array`; `fold`, `align`. |
| `T3LINES` | `js/thread3-lines.js` | `count({ width, height, data })` → `{ lines, spacing, top, bottom, peaks, confidence }` (RGBA bytes); `measure(url, { maxHeight })` → same, browser-only. |
| `T3ENH` | `js/thread3-enhance.js` | `enhance({ width, height, data }, { low, high })`; `skew(img, { range, step })` → degrees; `url(url, { maxHeight, deskew })` → `Promise<{ dataURL, angle }>` (browser-only); `sheets(src, lines)` → `Promise<[url]>`, the lines cut level and numbered (browser-only); `strips(url, target)` → `Promise<[{ plan, url }]>`, a page's columns cut out for the model (browser-only). |
| `T3ALIGN` | `js/thread3-alignedit.js` | `units(xml)` → `[{ at, end, kind, text, ids }]`; `canLink`/`link`, `canUnlink`/`unlink` (string-based, as `T3ED.alignment`). |

---

## 4. Command-line interface (`cli/thread3.mjs`)

```bash
node cli/thread3.mjs <command> <project-dir> [args]
```

With no arguments it prints the built-in help (`HELP`, `cli/thread3.mjs:827`)
and exits 0; an unknown command or missing directory prints the same help
and exits 1. Errors are reported as `thread3: <message>` on stderr, exit 1.
Options are `--flag value`; a repeated flag (`--image`, `--hyp`) accumulates
into an array.

A project directory is either a single exported project — `DIR/project.json`,
identical to the browser's **Export this project** format — or a readable
project folder (`DIR/thread3.json` + `phases/` + `history/`, the
`T3ED.toFolder` form), which is what a git repo should hold. In a folder,
task folders go under `.thread3/tasks/` (plain directories use `tasks/`), and
a command that would save refuses while `phases/` holds edits nobody has
reviewed: `check` lists them, `accept` takes one in as a new cycle by its
author.

The agent workflow mirrors the page's cycle. `prepare` builds the stage
prompt from `data/skill/SKILL.md` and the approved work and writes a task
folder (`prompt.md`, images, `packet.json` with their hashes); the agent
writes `reply.md` (the `=== BLOCK ===` reply) and `run.json` (who did it,
how); `ingest` verifies the task is unchanged, records the draft and runs
the same checks the page shows. **Approval is the editor's, never the
agent's** — that rule is enforced in the workflow, and the skill files say
so. See `docs/AGENT_GUIDE.md` for the full narrative.

### Commands

Create and supply materials:

| Command | Syntax | Effect |
| --- | --- | --- |
| `new` | `new DIR --witness W --section S [--title T] [--scope full\|…] [--language English] [--notes …]` | Create a project in `DIR`; refuses if `DIR` already holds one. `--folder` writes the project-folder form (and managed `AGENTS.md`/`CLAUDE.md`). |
| `material` | `material DIR [--text FILE] [--image FILE …] [--label L] [--provenance P] [--preprocess P] [--request Q1] [--same-page R1] [--found-by agent]` | Add a text/image material. `--same-page R1` adds another image of an existing page (e.g. a sharper scan) rather than a new page. `--found-by agent` records an Autopilot-found material answering a request. |
| `pdf-pages` | `pdf-pages DIR --file BOOK.pdf --pages 30-33[,40] [--printed 17] [--source URL] [--dpi 300] [--label L] [--provenance P]` | Add pages of a PDF as page images, made with the user's own `pdftoppm`. `--pages` counts the PDF's pages; `--printed` is the number printed on the first of them. |
| `dss` | `dss DIR --tf TFDIR --scroll ACRONYM [--fragment F[,F]] [--label L]` | Add a Dead Sea Scroll from a local ETCBC/dss Text-Fabric folder as a text material. |
| `dss` | `dss DIR --tf TFDIR --passage "Isa 1:16-20" [--scroll ACRONYM]` | Add every scroll preserving the passage, verse by verse, as comparison witnesses. |
| `sqe` | `sqe DIR --scroll NAME [--fragment "col. 1"] [--label L]` | Add a Dead Sea Scroll from Scripta Qumranica Electronica's public API as a text material. |
| `iiif` | `iiif DIR --toml FILE [--out FILE] [--base-url U] [--width N --height N]` | Write a IIIF Presentation 3 manifest from a one-file-per-document TOML declaration. |
| `table` | `table DIR --file FILE.csv\|tsv [--label L] [--delimiter D] [--head false]` | Add a tabular file as a TEI `<table>` material. |
| `oai` | `oai DIR (--url ENDPOINT [--set S] [--prefix oai_dc] [--pages N] \| --file RESPONSE.xml)` | Harvest OAI-PMH records as a text material (a `<listBibl>`). |

Analysis and candidate generation:

| Command | Syntax | Effect |
| --- | --- | --- |
| `ner` | `ner DIR --file mentions.json` | Cluster external NER mentions (GLiNER etc.) as Entities candidates, stored on the project. |
| `attributes` | `attributes DIR --file suggestions.json [--accept NAME:ATTRIBUTE=VALUE]` | Person-attribute suggestions by consensus/dissent, stored on the project. |
| `bench` | `bench DIR [--gold FILE] --hyp LABEL=FILE [--hyp LABEL=FILE …] [--preprocess P] [--out report.json]` | CER/WER of transcription hypotheses against the gold (the approved Transcribe by default). |
| `links` | `links DIR` | Ask Wikidata whether each item the Entities draft links to exists. |
| `rules` | `rules DIR` | Print each element the approved edition uses and how it is displayed. |

The editorial cycle (editor commands are marked; the agent drafts, the
editor approves):

| Command | Syntax | Effect |
| --- | --- | --- |
| `prepare` | `prepare DIR STAGE [--guidance TEXT]` | Write the task folder `tasks/STAGE-N/` (`.thread3/tasks/` in a folder) for the agent. Refuses a stage that is already approved. |
| `ingest` | `ingest DIR STAGE` | Record `tasks/STAGE-N/reply.md` as the draft; hash-checks the task and runs the page's checks, printing the report. |
| `curate` | `curate DIR STAGE BLOCK --file FILE` | (editor) Correct one block of the draft. |
| `approve` | `approve DIR STAGE` | (editor) Approve the draft. |
| `return` | `return DIR STAGE --feedback TEXT` | (editor) Send the draft back with feedback for a redraft. |
| `reopen` | `reopen DIR STAGE [--why TEXT]` | (editor) Reopen an approved stage; `--why` goes to its next draft. |
| `accept` | `accept DIR STAGE --by NAME [--force]` | (editor, folder form) Take an edit found in `phases/` in as a new cycle by NAME. |
| `status` | `status DIR` | Show project/phase progress. |

Autopilot (machine drafting under the same approval rules):

| Command | Syntax | Effect |
| --- | --- | --- |
| `autopilot` | `autopilot DIR start [--from STAGE] [--redrafts N] [--harness H --model M]` | Start a run. `--from` keeps an already-approvable stage (reopen with `--why` first to force a redraft). |
| `autopilot` | `autopilot DIR next` | The next action: pilot page, draft task folders, fill requests, or stop. |
| `autopilot` | `autopilot DIR ingest [--decline Qn=WHY]` | Record the action's result and decide (approve, redraft, or stop). |
| `autopilot` | `autopilot DIR status \| stop` | Show the run; `stop` switches back to interactive. |

Project folders, publishing, and interchange:

| Command | Syntax | Effect |
| --- | --- | --- |
| `folder` | `folder DIR [OUT]` | Write a `project.json` project as a project folder. |
| `check` | `check DIR` | (folder) List edits to `phases/` that nobody has reviewed, with their checks. |
| `workflow` | `workflow DIR` | Write `.github/workflows/thread3-check.yml` (managed; see `update`). |
| `update` | `update DIR` | Bring the managed files (`AGENTS.md`, `CLAUDE.md`, workflow) up to date; a file the user edited gets `FILE.new` beside it instead of being overwritten. |
| `opm` | `opm DIR [OUT]` | Write the approved edition as an opm (Open Processing Model) project: EPUB, Word, Typst PDF, static site. |
| `pdf` | `pdf DIR [--out FILE.pdf\|FILE.html] [--medium print\|screen]` | The reading edition from the approved stages (PDF via Chrome/Chromium). |
| `tf` | `tf DIR [--out FOLDER] [--license L]` | Write the edition's words as a Text-Fabric dataset (default `DIR/tf`). `text` is the edition's form of a word; `orig` is the manuscript's, where the two differ. |
| `mcp` | `mcp DIR` | The read-only MCP server of §2. |

---

## 5. What is not exposed

- No HTTP/REST server, accounts, or server-side storage. Projects live in
  the browser's IndexedDB (`thread3-editions`), in exported `project.json`
  files, or in project folders; the demo server is `python3 -m http.server`
  serving static files.
- No npm package: `package.json` is private with no `main`/`exports`.
  Programmatic reuse is by loading the `js/` files (§3) or by driving the
  CLI (§4).
- Approval cannot be performed by an agent through any surface except the
  editor commands (§4); the MCP server (§2) is read-only by construction.

## Appendix A. `T3ED` exports in full (497)

From the object returned by `js/thread3-edition.js`. Signatures for the
lifecycle functions are in §3.1; the rest are grouped by the part files in
`js/edition/` (core, pages, tei, schematron, spec, leiden, layout,
alignment, annotations, script, checks, checks-lines, integrity, prompt,
project, inputs, cycle, transfer, drafter, store, github, preview,
autopilot, autopilot-step).

spend, estimate, edited, draftScore, diffLines, report, parseIIIFManifest, markNeedsReview,
setUnitReview, exportGoldJSONL, parseIIIFToml, iiifManifestFromToml, facsimileZones, readingOrder,
iiifAnnotationList, iiifManifest3, draftPages, blindFirst, planDraft, draftPrompt, readyJobs,
finishDraft, jobPromptText, exportPhase, importPhase, mergeProject, toFolder, fromFolder,
folderChanges, applyFolderEdits, sha256, wrapXML, unwrapXML, STORE_FORMAT, folderWorkflow,
folderAgents, blobsOut, blobsIn, blobRefs, folderZip, unzipFolder, ghPublish, ghFiles, ghMessage,
gitSha, ghOpen, ghChanges, ghAddress, STAGES, INFO, mainBlocks, parseSkill, parseBlocks, parseJSON, BLOCK_SHAPES, briefElements,
renditions, oddModels, RENDITION_SELECTOR, phaseSchema, phaseSchemaText, conductNote,
textInElementOnly, wrapBareText, leidenToTEI, leidenShorthand, SIGNS, signPalette,
misplacedElements, NOT_INSIDE, tagOrder, contentRulesText, CONTENT_RULES, blockShape, checksKey,
sameRequest, freshChecks, readBlock, shapeNote, status, checkXML, wordsNotInWitness, similarity,
specReady, specElement, specAllowed, childrenAllowed, specAttributes, specCheck, specText, check,
scriptMix, foldLookalikes, greekUnicode, greekSigma, hebrewPointing, literalTags, lemmaSpelling, ccatToMsd,
measuredLines, lacunaFit, nameIndex, nameIndexCSV, nameIndexTEI, pageStatus, flagPage, findTags,
provenance, cycleKind, KIND_LABEL, revisionDesc, AXES, checkAxis, axisCounts, ackKey,
integrityChecks, staleMaterials, staleCitations, untracedQuotes, labelEchoes, layerLoss,
bracketTokens, bracketGaps, hyphenSplits, copiedShare, longS, authorities, newProject, setupOrient,
addMaterial, googleBook, pdfPlan, repeatedImages, inputsFor, approvedIds, scriptProfile, buildPrompt, buildIndependentPrompt, promptToText,
describePrompt, parseSuggestion, startCycle, receiveDraft, selfDraft, curatedChanged, approve, importedWork,
chatResidue, approvalSheet, repeatedRun, skip, reopen, staleFrom, nextDue, reapprove, isStale,
downstream, advance, approved, approvedWork, SCOPES, scopeFromText, blockChanges, unverifiedClaims,
openClaims, splice, spliceSources, edition, progress, blocksToText, upgrade, publication, oddSchema,
schemaErrors, opmProject, previewDoc, previewHeader, previewViews, prettyXML, redraftGuidance,
autopilotExcerpt, autopilotOverviewOnly, isLayoutRecord, parseLayoutRecord, layoutRecordToTEI,
repairAttributes, escapeNoteMarkup, singleWitness, phaseModel, EFFORT, effortOf, setPhaseModel,
reviveTextSkips, layoutColumns, lenientJSON, isOverview, autopilotLogEntry, autopilotOutcome,
autopilotSummary, autopilotJSONL, machineApprove, isMachineApproved, isUnreviewed, markUnreviewed,
runAutopilot, autopilotReport, autopilotFound, pilotGate, pilotPage, AUTOPILOT_DECLINE,
autopilotRules, autopilotStart, autopilotSwitch, autopilotNext, autopilotApplyPilot,
autopilotApplyDraft, autopilotApplyFill, autopilotStatus, autopilotPilotPage, OPTIONAL,
suggestSkips, ocrLangs, readTEI, locAppToInline, layoutTEI, lowConfidence, LOW_CONF, layoutFormat,
layoutExport, quires, quireHTML, textDir, translations, alignment, alignedSource, alpheiosExport,
translationPairsExport, readAlpheios, readUgarit, projectEntities, alignmentLinks, naaclExport,
alignmentHub, alignmentScore, equivalences, tmxExport, tessExport, importTEI, exportTEI, phaseTEI,
PHASE_TEI_VERSION, syncWordAttrs, searchTEI, isWebAnnotations, readWebAnnotations,
commentaryAnnotations, isHypothesis, anchorQuotes, readHypothesis, isCSL, cslToBibl, IMPORT_STAGES,
IMPORTERS, registerImporter, isGrammateus, readGrammateus, grammateusExport, oddRules, oddCheck, xmlTree, xpath, xpathParse, oddConstraints,
runSchematron, EPIDOC_CONSTRAINTS, oddSummary, oddModuleProblems, fixOddModules, TEI_MODULES,
MODULE_OF, NEEDS, linesByPage, changeRate, changeByPage, sampleAdvice, inkPage, inkCounts, recalled,
FRAME, PUBLISH_FORMATS, PAGE_STAGES, pages, mergeWork, bilingualLexicon, alignmentInsights, reviewQueue, alignmentMatrix, exportAlignmentsTSV, readAlignmentsTSV, alignmentCoverage,
mergePageReplies, plainError, distinctPages,
graftWords, graftLikeness, transcriptionLines, locatedFromBoxes, graftRecord, runawayRepeat,
TASK_CLASS, CLASS_TIER, reasoningOf, indexLocorum, indexVerborum, indexDivs,
followLines, textBlocks, linePolygon, polygonLine, lineYAt, moveLine, resizeLine, bendLine, lineOrder, splitLine, joinLines, cropSlices,
findColumns, findLines, findBoxes, boxesSurface, readBoxesSurface, lineBoxesFacsimile,
lineCount, boxesFor, cropFor, lineCheckPrompt, glyphRefs, glyphMatchPrompt, marksFor, addMark, clearMarks, buildBackupFiles, mergeBackup,
modelBoxesPrompt, parseModelBoxes, linkQuestions, applyLinkDecisions, normalizeClean, hebrewMarkOrder,
midrashMarks, htrUnchangedShare, reviewFindings, parseDecisions, unlandedDecisions, pageJoinDuplicates,
croppedEdgeFragments, modelFor, taskClass, tierLadder, nextTierModel, family,
familyInfo, secondReaderModel, ladderStart,
PARALLEL_TYPES, parallelNotes, setParallelType,
TEAM_ROLES, cleanTeam, assignedTo, memberDuty, mergeTeam, codeowners, teamResp, githubName,
orcidOf, readSuggestion, ghSuggestions, suggestionStages, suggestionEdit, acceptSuggestion,
declineSuggestion, suggestionDone, suggestionResp,
cleanCorpus, corpusAdd, corpusStatus, ghCorpus, ghCorpusSave, ghWorkStatus,
interlinearUnits, glossesXML, projectGlosses, setGlosses, moveWord, fillGlosses, glossTranslation,
senseList, senseKey, senseUnits, sensesXML, projectSenses, setSenses, senseFind, senseEntry,
senseBatch, sensePrompt, readSenses,
WORD_PAIRS, textWords, readWordList, wordListText, setWordList, wordPairs, unknownWords, checksForModel,
signNote, setSignList, proposeSignList, glyphsLacking, setGlyphs, glyphsFromSigns, glyphLines, readGlyphLines, markGlyphs, addGlyphs, readGlyphs, plainGlyphs, glyphKey, planStrips, stripTargets, insertStrips,
lineCounts, settlePlaces, settleText, settle, unsettle, settleSpot, settleExamples, imageOfPage, linePointsKey,
settleAlike, settleDiffer, settleCrops, lookPrompt, readLook, setLook,
checkPages, checkSheets, draftCheckPrompt, readDraftCheck, correctLines, recordDraftCheck, undoDraftChange,
KRAKEN_MODELS, krakenModel, arrangeLines, krakenPAGE,
pickCanvases, columnRows, mainBlock, boxRows, placeByBoxes, addPages, lastPage, pageLines, tiePages, untie, trainingLines, takeLines, readingErrors, holdOut, pageXMLOf,
trialReading, trialScore, trialCost, trialSurer,
knownText, matchKnown,
blindLines, blindDraw, blindCompare, blindSwap, blindRest, blindRange, blindReport, blindSays,
refSchemeId, refTable, refUnits, refCheck, addReferences,
ghProposable, ghPropose, ghProposals, ghProposalReview, creditProposal

## Appendix B. `T3TOOLS` exports in full (142)

From `js/thread3-tools.js` (parts in `js/tools/`).

fold, lev, applyRulesWord, applyRulesText, decisions, learnRules, scoreRules, inconsistencies,
parseVariantDict, variantDictWord, variantForm, classifyVariant, checkApparatus,
apparatusFromCollation, ptaCollationExport, reconstructWitness, correctors, parseApps,
openCbgmExport, TRANSITION_TYPES, classifyTransition, teiphyExport, localStemmaDOT, collateRubrics,
alignmentCSV, witnessTokens, wordFrequency, witnessAgreement, agreement, agreementMarkdown, variationHeatmap,
itseeExport, readITSEE, collationUnits, readCollationUnits, isCollationUnits, hexaplaExport, parseTF, findReferences, linkReferences, dtsFetch, dssWitness,
dssScrolls, tfExport, readOtype, dssPassage, SQE_API, sqeEditionsURL, sqeTextURL, sqeFind,
sqeWitness, parseRef, rulesCheck, plainErrors, validateTEI, schemaFor, validateWith, workLines,
docKey, tokens, lexiconFrom, seedAnnotateBaseline, readConllu, morphTableFromWorks, verifyMorphology, checkAnnotation, scoreAnnotation, conllu, agldt, readAgldt, agldtPostag,
flashProDeck, parsing, entities, gazetteerFrom, checkEntities, checkCatalogue, readMsDesc, wikidataLabels,
authorityCandidates, authorityPickPrompt, authorityPick, addAuthority, authorityTEI, phoneticKey,
clusterMentions, attributeSuggestions, applyAttributes, parseCSV, csvToTable, parseOAIPMH,
alignTranslation, STOPS, stopFor, PROFILES, profileFor, reuse, gatherReuse, mentions,
parseTesseraeResults, formatTesseraeMaterial, queryTesserae, linesOf, compareReadings, smoothingRate,
voteCorrections, wordZoneId,
independentOf, htrTextOf, htrDisagreements, midrashToTEI, teiToMidrash, ktivMsDesc, ktivDateOf, MIDRASH_SCRIPT_EN,
MIDRASH_VIEWER, MIDRASH_INDEX_FILES, midrashFold, midrashKey, midrashWorks, midrashCopiesTable,
midrashWitness, libraryList, MIDRASH_API, bboxToBox, midrashPage, midrashGeniza, midrashGenizaPage,
midrashLines, trigramOverlap, lis, refAlign, ladderStart, lineKey, lineCheckRows, sideOf,
lineCheckNote, checks, prompt, note, prepare, pct

## Appendix C. `T3PUB` exports in full (93)

From `js/thread3-publish.js` (parts in `js/publish/`).

renditions, styleRules, styleSheet, lookCSS, designCSS, DESIGN_STYLES, DESIGN_SCRIPTS,
DESIGN_PRESETS, PAGE_SIZES, designLayer, lenPt, PAGE_PT, oddDocument, parseRules, INLINE, BLOCK,
displayGaps, displayGapsText, displayRules, displayRulesMarkdown, MEDIA, html, imagesOf,
pageImagesOf, word, latex, docx, site, siteFiles, creditRecord, editionMarkdown, roCrate, ctsUrns, dtsFiles, vref, usfm, stamStore, usfmRef,
hebrewTranslit, usfmBook, editionBook, unitsPage, ctsBase, posOf, translit, readMsd, viewerPage,
madePage, namesPage, nameTable, coverage, llmsTxt, reviewNote, reviewOf, searchPassages, searchIndex, searchPage, searchFold, citationCff, spdx, citePeople, epub,
teiView, zip, crc32, report, reportCSV, witnessesOf, apiFiles, factoidStore, turtle, evtConfig,
slotStore, versionsPage, lexiconPage, insightsPage, reviewQueuePage, searchablePDF, suggestScript,
pageSenses, senseOf, readSchemes, refFind, refSpan, referencesTSV, citationTree, notesScript, notesPage, notesFrom,
indexLocorum, indexVerborum, indexesPage, corpusFiles
