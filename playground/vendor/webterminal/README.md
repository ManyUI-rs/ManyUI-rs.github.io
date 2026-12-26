<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The web terminal component, vendored

This directory is the package `manyui-webterminal-56de7b6cc294` of
[ManyUI-rs/webterminal](https://github.com/ManyUI-rs/webterminal),
copied unchanged (MUI-036), for the playground's Web terminal tab:

- built from webterminal `56de7b6cc294c7e989f9a1d31f014f60e41622d9`,
  merged into its main from the branch `bump-410082d`, with manyui-core, manyui-json
  and manyui-tui at manyui-rs `410082d792d380fa9970acaf5a9871ddd04496d2`,
  the page engine's and the raster module's revision, so that a document
  decodes alike in every view;
- by webterminal's `scripts/package.sh`, in its `nix/shell.nix`, which
  writes it to `target/package/manyui-webterminal-56de7b6cc294/`;
- every file checked against its `MANIFEST.md` by
  `python3 -I scripts/verify-playground.py`, which the deploy workflow
  runs too.

If this directory ever holds only this README and the REUSE sidecars
(a placeholder, before a package is copied in),
`scripts/verify-playground.py --allow-unbuilt` says so and goes on;
without `--allow-unbuilt`, as the deploy workflow runs it, it fails, and
`scripts/build-playground.sh` refuses to build, so that the site never
serves a Web terminal tab without its package.

The package holds `manyui_webterminal-56de7b6cc294-core-410082d792d3.wasm`,
`engine.js`, `engine.d.ts`, `terminal.js`, `terminal.d.ts`,
`manyui-webterminal.css`, `LICENSE` and `MANIFEST.md`. The playground
loads the stylesheet, `engine.js`, `terminal.js` and the `.wasm`, only
when the Web terminal tab is first opened (PG-32); the declarations are
kept so that the directory stays the package its manifest describes.

To vendor it, or another package later: copy the package's directory
here whole (keeping this README), give the `.wasm` its `.license`
sidecar if its name changed, set `WEBTERMINAL_PACKAGE` in
`playground/ts/main.ts` to the `.wasm`'s name and the revisions shown in
`playground/index.html` (the Revisions list and this README), and run the
check.

The `.license` files are REUSE sidecars for the files that cannot hold a
comment, or that must stay byte for byte as built. Licence: MIT; see
`LICENSE` once vendored.
