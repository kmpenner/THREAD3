#!/usr/bin/env node
/*
	cli/thread3.mjs - THREAD3 for an agent harness (Claude Code, Codex, ...).

	The browser app and this command line share one core: the scripts in js/
	are loaded here as the page loads them, and the project file is the same
	JSON the page exports and imports (Export this project / Import…). A project made here
	opens in the browser, and the other way round.

	The agent does one stage at a time, as the page's model does:

	  prepare  builds the stage's prompt from the skill (data/skill/SKILL.md)
	           and the approved work, and writes a task folder: prompt.md, the
	           images, and packet.json with the hash of each;
	  (agent)  reads the task and writes reply.md (the === BLOCK === reply the
	           page's model returns) and run.json (who did it, how);
	  ingest   checks that the task is unchanged, records the reply as a draft
	           and runs the same automatic checks the page shows the curator;
	  approve  is the editor's, never the agent's: what later stages see is
	           what the editor approved.

	A project directory is either the single project.json, or the readable
	project folder the browser writes for a repo (thread3.json, phases/,
	history/ ...; js/edition/store.js). In a folder, tasks go under
	.thread3/tasks/ (a dotfolder THREAD3 does not read back), and a command
	that would save refuses while phases/ holds edits nobody has reviewed:
	check lists them, accept takes one in as a new cycle by its author.

	Usage: node cli/thread3.mjs <command> <project-dir> [args]   (help: no args)
*/
import path from 'node:path';
import { opts } from './lib.mjs';
import { coreCommands } from './commands-core.mjs';
import { fetchCommands } from './commands-fetch.mjs';
import { folderCommands } from './commands-folder.mjs';
import { runCommands } from './commands-run.mjs';
import { modelsCommands } from './commands-models.mjs';
import { exscriptorCommands } from './commands-exscriptor.mjs';
import { checkCommands } from './commands-check.mjs';
import { krakenCommands } from './commands-kraken.mjs';
import { krakenTrainCommands } from './commands-kraken-train.mjs';
import { krakenMatchCommands } from './commands-kraken-match.mjs';
import { blindCheckCommands } from './commands-blind-check.mjs';
import { modelTrialCommands } from './commands-model-trial.mjs';
import { pdfPagesCommands } from './commands-pdfpages.mjs';

const commands = { ...coreCommands, ...fetchCommands, ...folderCommands, ...runCommands, ...modelsCommands, ...exscriptorCommands, ...checkCommands, ...krakenCommands, ...krakenTrainCommands, ...krakenMatchCommands, ...modelTrialCommands, ...blindCheckCommands, ...pdfPagesCommands };

const HELP = `node cli/thread3.mjs <command> <project-dir> [args]
  dss DIR --tf TFDIR --scroll ACRONYM [--fragment F[,F]] [--label L]
      add a Dead Sea Scroll from a local ETCBC/dss Text-Fabric folder as a text material
  dss DIR --tf TFDIR --passage "Isa 1:16-20" [--scroll ACRONYM]
      add every scroll that preserves the passage, verse by verse, as comparison witnesses
  sqe DIR --scroll NAME [--fragment "col. 1"] [--label L]
      add a Dead Sea Scroll from Scripta Qumranica Electronica's public API as a text material
  tf DIR [--out FOLDER] [--license L]
      write the edition's words as a Text-Fabric dataset (default DIR/tf)
  new DIR --witness W --section S [--title T] [--scope full|...] [--language English]
  material DIR [--text FILE] [--image FILE ...] [--label L] [--provenance P] [--preprocess P] [--request Q1] [--same-page R1]
  pdf-pages DIR --file BOOK.pdf --pages 30-33[,40] [--printed 17] [--source URL] [--dpi 300] [--label L] [--provenance P]
      add pages of a PDF (a book from Google Books, say) as page images, with your own pdftoppm; --pages counts the
      PDF's pages, --printed gives the number printed on the first of them
  iiif DIR --toml FILE [--out FILE] [--base-url U] [--width N --height N]
      write a IIIF Presentation 3 manifest from a one-file-per-document TOML declaration
  table DIR --file FILE.csv|tsv [--label L] [--delimiter D] [--head false]
      add a tabular file as a TEI <table> material
  oai DIR (--url ENDPOINT [--set S] [--prefix oai_dc] [--pages N] | --file RESPONSE.xml)
      harvest OAI-PMH records as a text material (a <listBibl>)
  ner DIR --file mentions.json
      cluster external NER mentions (GLiNER etc.) as Entities candidates, stored on the project
  attributes DIR --file suggestions.json [--accept NAME:ATTRIBUTE=VALUE]
      person-attribute suggestions by consensus/dissent, stored on the project
  bench DIR [--gold FILE] --hyp LABEL=FILE [--hyp LABEL=FILE ...] [--preprocess P] [--out report.json]
      CER/WER of transcription hypotheses against the gold (approved Transcribe by default)
  rescore DIR [--stage transcribe] [--out report.json]
      re-score every stored cycle of a stage (default transcribe) against its approved text; no model calls
  mcp DIR
      MCP server (stdio, read-only) over this project: get_capabilities, list_phases, read_phase, run_checks, export_phase, search_entities, coverage, search_text
  wordlist DIR [--file FILE.tsv] [--name N] [--source S] [--licence L] [--pairs 'ܫܢ ܕܪ'] [--show [STAGE]] [--remove]
      (editor) a list of known Syriac words; --show lists the words of the draft that are not in it. Not for the drafting agent
  signs DIR [--file FILE.md] [--propose [STAGE]] [--remove] [--glyphs [FILE|list|none]]
      (editor) how to write each letter form and abbreviation mark of this hand, sent with every page of Transcribe
      and Reread; --propose prints a first list from the pages read so far, and any sign they write in two ways;
      --glyphs sets the signs the TEI header describes (FILE: "character | name | description" to a line; list: from the
      sign list), or prints them
  prepare DIR STAGE [--guidance TEXT]      write tasks/STAGE-N/ for the agent
  ingest DIR STAGE                         record tasks/STAGE-N/reply.md as the draft
  import DIR --file FILE [--language Latin]
      take in TEI, or a PAGE, ALTO or hOCR file from Kraken, eScriptorium or Transkribus; --language is the text's own
  kraken DIR [--language Latin] [--model NAME|FILE] [--lines NAME|FILE|own] [--material R1] [--replace] [--no-check] [--python FILE] [--workers N]
         [--add] [--one-column] [--ignore-boxes]
      read the page images with your own Kraken (7 or later), take the text in, and prepare linecheck;
      models: ppocr, biblia, catmus, greekNFC, or a file. Without --model, the one that suits the language.
      --add reads only the pages not read yet; --one-column is for a page with notes written all round its main text.
      Text areas and lines set in Line boxes in the browser are used, unless --ignore-boxes
  iiif-pages DIR --manifest URL|FILE (--list | --pages 95-97,101r) [--width N] [--label L]
      add pages of a IIIF manifest as page images at full size, by the manifest's own page labels
  kraken-match DIR --text FILE|FOLDER (--diplomatic | --show) [--pages p7,p8] [--no-marks]
      for a manuscript already transcribed elsewhere: find each line's place in that text by Kraken's rough reading, and
      put its text there, to be checked with kraken-sheet. A text that does not fit is refused; --show changes nothing
  kraken-sheet DIR [--page NAME] [--out FILE.html] | --take FILE.json
      (editor) a page to correct the reading by hand, each line under its image; --take puts the corrections in the text
  kraken-train DIR [DIR ...] --name NAME [--from MODEL] [--test NAME,...] [--on HOST] [--pause-service S] [--minutes 60]
      teach a Kraken model from the pages corrected with kraken-sheet, and keep it only if it reads lines it was not
      taught better than the model it began from; --on trains on another computer over SSH
  model-trial DIR (--model ID | --kraken NAME) ... [--pages p7,p8] [--run --cap USD] [--tokens 16000] [--effort E]
         [--endpoint URL] [--missing TEXT] | --use ID
      (editor) which model reads your own pages best: each reads the pages you corrected with kraken-sheet, blind and once.
      Without --run it only shows the models and the estimated cost. The key is OPENROUTER_API_KEY in your shell, or
      THREAD3_API_KEY with --endpoint; --use sets the model of Transcribe
  blind-check DIR [--draw [60] [--no-marks] [--drop WHY] | --read FILE.json | --settle FILE.json] [--out FILE.html]
      (editor) how many mistakes are left in the approved text: lines drawn at random are read from the image by a second
      reader who is not given the text, and you settle the differences. The website and the report give the result.
      With no option: write the page that is wanted next, or show the result
  linecheck DIR [STAGE] [--ingest]         check an imported draft line by line: one task a page, with each line cut level
      beside its text; --ingest makes the corrected text a new draft for the editor
  approve DIR STAGE                        (editor) approve the draft
  curate DIR STAGE BLOCK --file FILE       (editor) correct one block of the draft
  reopen DIR STAGE [--why TEXT]            (editor) reopen an approved stage; --why goes to its next draft
  return DIR STAGE --feedback TEXT         (editor) send the draft back
  status DIR
  opm DIR [OUT]                            the approved edition as a project for opm (Open Processing Model): EPUB, Word, Typst PDF, static site
  pdf DIR [--out FILE.pdf|FILE.html] [--medium print|screen]   the reading edition from the approved stages
  autopilot DIR start [--from STAGE] [--redrafts N] [--harness H --model M]
  autopilot DIR next                       the next action: pilot, draft (task folders), fill (requests), or stop
  autopilot DIR ingest [--decline Qn=WHY]  record the action's result and decide (approve, redraft, or stop)
  autopilot DIR status | stop              the mode and the run; stop switches to interactive
  material ... --found-by agent            a material the agent found for a request (Autopilot)
  new DIR --folder ...                     make the project as a readable project folder (for a repo)
  folder DIR [OUT]                         write a project.json project as a project folder
  check DIR                                (folder) list edits to phases/ with their checks
  accept DIR STAGE --by NAME [--force]     (editor) take an edit in as a cycle by NAME
  workflow DIR                             write .github/workflows/thread3-check.yml
  links DIR                                ask Wikidata whether each item the Entities draft links to exists
  dts DIR ENDPOINT REF [--collection ID] [--out FILE]
      fetch a passage by reference from a DTS 1.0 server (TEI to stdout, or --out FILE)
  msdesc DIR --file FILE.tei.xml [--label L] [--provenance P]
      add every <msDesc> record in a TEI file (Digital Bodleian, Beta maṣāḥǝft, vHMML …) as a text material
  midrash DIR index --from <dir|url>
      cache the MiDRASH viewer's static JSON (library, works, refs) in DIR (Gate 0: keep local)
  midrash DIR works --query TITLE [--cache DIR] [--add SHELF,…]
      find a work's known copies in the cached MiDRASH indexes as a Plan material; --add makes ticked copies witness materials
  midrash DIR page SHELF FOLIO [--file saved.json] [--api]
      a MiDRASH machine reading as a TEI page material (network only with --api, after Gate 0)
  midrash DIR geniza --file DUMP.txt --id NLI99
      one Geniza fragment from the MiDRASH dump as a TEI page material
  rules DIR                                each element the approved edition uses and how it is displayed
  models DIR [--preset economy|balanced|best] [--write] [--check [--live]]
      show stage -> class -> tier -> model -> family with bench cost estimates; --write stores a preset in project.tiers; --check flags vision/effort problems, and with --live models OpenRouter no longer serves
  guard DIR [--hook | --tool T --path P --cmd C] [--cap USD]
      PreToolUse policy for agent harnesses: blocks hand edits to derived files, secret reads, and uncapped paid calls
  replay DIR [--stage transcribe] [--targets p1,p2] [--sentinels p3,p4] [--hyp FILE] [--out report.json]
      score target and sentinel pages against approved text; exits 1 if any sentinel regresses
  update DIR                               bring AGENTS.md, CLAUDE.md and the workflow up to date (an edited one gets FILE.new)`;


const [cmd, dir, ...rest] = process.argv.slice(2);
if (!commands[cmd] || !dir) { console.log(HELP); process.exit(cmd ? 1 : 0); }
try { await commands[cmd](path.resolve(dir), opts(rest)); }
catch (e) { console.error(`thread3: ${e.message}`); process.exit(1); }
