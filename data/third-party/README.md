# Third-party reference data

Each set keeps its own licence. Only the MiDRASH conventions are committed; the
rest is kept on disk for tools in `tools/` (see `.gitignore`).

- `midrash/conventions.csv`: MiDRASH conventions for the transcription of
  Medieval Hebrew manuscripts (Zenodo, CC BY 4.0), committed unmodified. See
  `midrash/ATTRIBUTION.md`.

- `dsetools/Software-Tools.csv`, `dsetools/rec.json`: DSETools 2.1 catalogue
  (Zenodo, CC BY-NC-SA), downloaded 2026-12-01, not committed. Read by
  `tools/dsetools-compare.mjs`. Re-download from the DSETools Zenodo record if
  missing.
