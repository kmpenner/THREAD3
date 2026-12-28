# PDF.js 6.5.438

Mozilla's PDF.js, from the npm package `pdfjs-dist` 6.5.438 (sha1 `e7f8986ec4ea04057b5d9d2f0e5b63ea94d2303f`),
unmodified: the `legacy` build, the image decoders, the standard fonts and the character maps. Left out: the
script sandbox, the viewer, source maps and the unminified builds. Apache License 2.0 (`LICENSE`); the decoders,
fonts and character maps keep the licences beside them.

Used by `modules/edition/js/pdf-pages.js`, which loads it only when a PDF is chosen.
To update, copy the same files from a newer package and change this page.
