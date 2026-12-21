# THREAD3 Operator's Instruction Manual

This manual is for operators, instructors, digital-humanities lab managers, and developers who deploy, host, configure, test, and maintain a THREAD3 instance. For end-user scholarly editing workflows, see the [User Manual](MANUAL.md).

---

## 1. System Architecture Overview

THREAD3 is a **zero-backend, static web application** (HTML, CSS, vanilla ES5/ES6 JavaScript, and WebAssembly) with no server-side database or authentication service:

- **Hosting:** Any static HTTP/HTTPS server (GitHub Pages, Nginx, Apache, S3/CloudFront, or local `http.server`). Must be served over `http://` or `https://` — opening `index.html` via `file://` fails because `fetch()` blocks local file loads (e.g., `data/seed/demodata.json`, `data/skill/SKILL.md`, `xmllint-wasm`).
- **Persistence:** Browser **IndexedDB** (`thread3-editions` for Guided Edition projects; VMR stores managed by `js/vmr-db.js` and `js/vmr-api.js` for the local manuscript library). Optional local-folder autosave via the File System Access API.
- **Validation:** Run entirely client-side in the browser via vendored WebAssembly/JS libraries (`js/lib/xmllint/` for TEI P5 RELAX NG `tei_all.rng` and `js/lib/openseadragon/` for deep-zoom viewing). There is no in-browser OCR; import OCR/HTR output as PAGE XML, ALTO or hOCR.
- **LLM connectivity:** Direct browser-to-provider `fetch()` calls to any OpenAI-compatible `/chat/completions` and `/models` endpoint (`js/thread3-llm.js`).
- **CLI / Agent Harness:** `cli/thread3.mjs` loads the exact same `js/edition/*` core in Node.js (`vm` context + `@xmldom/xmldom`) to operate on exported `project.json` directories.

---

## 2. Deployment & Hosting

### Option A: GitHub Pages (default)
1. Push the `master` branch to GitHub.
2. Ensure `.nojekyll` is present at the repository root (prevents Jekyll from stripping underscore-prefixed or vendored assets).
3. In repository **Settings → Pages**, deploy from branch `master`, folder `/ (root)`.
4. Verify the live URL loads `index.html`, `modules/edition/index.html`, and `data/skill/SKILL.md` with HTTP 200.

### Option B: Self-Hosted Static Server (Nginx / Apache / Institutional Host)
1. Serve the repository root as the document root over **HTTPS** (HTTPS is required for clipboard APIs, OpenRouter OAuth/PKCE, password-manager credential storage, and File System Access autosave).
2. Configure MIME types so `.mjs` serves as `application/javascript` and `.wasm` serves as `application/wasm` (required for `xmllint-wasm` TEI validation).
3. Exclude `node_modules/`, `scratch/`, `projects/`, and `.git/` from public web exposure.

### Option C: Local Development / Classroom Server
```bash
git clone https://github.com/kmpenner/THREAD3.git
cd THREAD3
npm run serve        # runs: python3 -m http.server 8000
```
Open <http://localhost:8000/>. Click **Load demo data** on the landing page to seed IndexedDB from `data/seed/demodata.json`.

---

## 3. External Services, CORS, and IIIF Requirements

### IIIF & Image Servers
- **Display (OpenSeadragon):** Standard image URLs and IIIF Image API URLs load in `<img>` / OpenSeadragon without CORS.
- **Pixel-level features (mechanical ink line counting, image enhancement/deskewing, OCR):** Require the image server to send `Access-Control-Allow-Origin: *` (most major IIIF servers such as BAV, BnF Gallica, and British Library do). If a server blocks CORS, THREAD3 gracefully degrades: enhancement falls back to CSS greyscale/contrast in the viewer, and ink line counting is skipped.
- **IIIF Manifests:** Fetching a manifest URL from the browser requires CORS on the manifest host; if blocked, users can paste the manifest JSON directly into the IIIF loader.
- **Copyright & storage policy:** Never commit third-party manuscript image binaries into the repository. Reference them by IIIF/HTTPS URL only.

### LLM Providers & API Keys
- **Default endpoint:** OpenRouter (`https://openrouter.ai/api/v1`), which supports CORS from browser origins and PKCE OAuth sign-in.
- **Custom / self-hosted endpoints (e.g., Ollama, vLLM, llama.cpp, LiteLLM):** Must expose OpenAI-compatible `POST /v1/chat/completions` and `GET /v1/models` and return `Access-Control-Allow-Origin` headers permitting the THREAD3 origin.
- **Key handling:** Keys are never sent to THREAD3's host. By default keys live in `sessionStorage` (cleared when the tab closes); optional persistence uses the browser's Credential Management API or `localStorage`. For classroom deployments, instruct students to set a low spending cap on provider keys or use free-tier providers from the built-in provider picker.

---

## 4. Testing & Quality Assurance

### Prerequisites
```bash
npm install                        # installs dev-only test dependencies
npx puppeteer browsers install chrome   # or set PUPPETEER_EXECUTABLE_PATH
```
On Linux systems with system Chrome installed:
```bash
export PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome
```

### Test Commands
| Command | What it tests |
| --- | --- |
| `npm test` | All Node.js unit & integration tests (`test/*.test.mjs`): IndexedDB/VMR API, versification, TEI parsing/checks, ODD schema checks, RELAX NG `tei_all.rng` validation, collation baseline, interoperability exports, and prompt building. |
| `npm run test:browser` | End-to-end headless Chrome suites: `test/browser.mjs` (all workbench modules), `test/usability.mjs` (Guided Edition workflows, backups, IIIF, model refresh, TEI import/export), and `test/mobile.mjs` (phone viewport & touch targets). |
| `npm run test:all` | Runs both `npm test` and `npm run test:browser`. |

Run `npm run test:all` before every merge to `master` and after updating any script in `js/` or `modules/`.

---

## 5. Maintaining Sample Data & Skills

### Sample Data (`data/seed/demodata.json` and `data/sample/marchalianus-p175.json`)
- `data/seed/demodata.json` powers the local library modules (Library search, Collation, Page viewer, Records). Rebuild it from saved edition projects using:
  ```bash
  node tools/sample-from-projects.mjs
  ```
- `data/sample/marchalianus-p175.json` is the read-only finished sample edition opened from the Edition start screen.

### Editing Skill (`data/skill/SKILL.md`)
- `data/skill/SKILL.md` is the single source of truth for all 17 stage prompts and common rules (`T3ED.parseSkill`).
- Any edits to stage headings or block requirements must be verified against `test/edition.test.mjs` and `test/briefschema.test.mjs`.

### Script Load Order
- `modules/edition/index.html` loads `js/edition/*.js` parts in a specific order before `js/thread3-edition.js`.
- `test/scripts.mjs` mirrors that list for Node tests and `cli/thread3.mjs`. A unit test in `test/edition.test.mjs` enforces that `modules/edition/index.html` and `test/scripts.mjs` stay in sync.

---

## 6. Operating the CLI / Agent Harness (`cli/thread3.mjs`)

For automated or agent-assisted editing pipelines (e.g., Claude Code or batch evaluation):

1. Store working projects under `projects/` (gitignored by default so unpublished material is never committed).
2. Create or import a project directory containing `project.json`:
   ```bash
   node cli/thread3.mjs status projects/my-edition
   ```
3. Prepare a stage task packet (generates `tasks/<stage>-<n>/prompt.md`, images, and `packet.json` with SHA-256 hashes):
   ```bash
   node cli/thread3.mjs prepare projects/my-edition transcribe --guidance "Preserve line breaks"
   ```
4. After the agent writes `reply.md` and `run.json`, ingest and verify integrity:
   ```bash
   node cli/thread3.mjs ingest projects/my-edition transcribe
   ```
   `ingest` rejects any task whose prompt or images were altered after `prepare`.
5. Human review and approval (never automated):
   ```bash
   node cli/thread3.mjs approve projects/my-edition transcribe
   # or:
   node cli/thread3.mjs return projects/my-edition transcribe --feedback "Line 4: check abbreviation"
   ```

---

## 7. Backup, Recovery, and Storage Management

- **Browser storage limits:** IndexedDB quotas vary by browser (typically several hundred MB to several GB). Uploaded local images are downscaled to max 2400 px JPEG (`0.88` quality) before storage to conserve quota.
- **Classroom / lab best practices:**
  - Instruct users to export **Back up all projects** at the end of every session (or enable local-folder autosave).
  - Never rely on shared lab computers' browser profiles for long-term storage.
- **Upgrading older projects:** `T3ED.upgrade(project)` runs automatically on load/import and migrates projects created on earlier versions of THREAD3 (adding newly introduced phases such as `odd` or `publish` safely).

---

## 8. Operational Troubleshooting

| Issue | Likely cause | Resolution |
| --- | --- | --- |
| `Failed to fetch dynamically imported module … xmllint/index-browser.mjs` | Broken relative path or server not serving `.mjs` / `.wasm` with correct MIME types. | Verify relative path from `modules/edition/js/checks.js` (`../../../js/lib/xmllint/index-browser.mjs`) and check server MIME config for `.mjs` and `.wasm`. |
| `fetch()` errors on `index.html` | Page opened via `file://` instead of HTTP(S). | Serve via `npm run serve` or a static web server. |
| Model dropdown empty or CORS error on LLM call | Custom endpoint missing CORS headers or invalid `/models` route. | Enable `Access-Control-Allow-Origin` on the endpoint, or enter the model ID manually in the input field. |
| Puppeteer browser tests fail to launch | Chrome binary not found in default Puppeteer cache. | Run `npx puppeteer browsers install chrome` or export `PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome`. |
| Ink line-count or image enhancement fails silently | Image host does not send CORS headers (`Access-Control-Allow-Origin`). | Expected fallback for non-CORS hosts; use IIIF servers with CORS enabled or upload local images. |
| `ingest` rejects agent reply | `prompt.md` or task images were modified after `prepare`. | Re-run `prepare` and ensure the agent writes only `reply.md` and `run.json`. |
