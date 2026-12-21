# hebrew-translit.min.js

One browser bundle (global `HEBTR`) of Charles Loder's MIT-licensed packages:

- [hebrew-transliteration](https://github.com/charlesLoder/hebrew-transliteration) 2.11.0: `HEBTR.transliterate(text, schema?)`, SBL academic style by default
- [havarotjs](https://github.com/charlesLoder/havarotjs) 0.25.4: `new HEBTR.Text(text).syllables`

Rebuilt with esbuild (`--bundle --format=iife --global-name=HEBTR --minify`) from an entry file that re-exports
`transliterate`, `sequence` and `Text`. Licences in this folder.
