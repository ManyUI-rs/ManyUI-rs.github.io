<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The web terminal component, vendored

This directory is for the package `manyui-webterminal-a041f166c4a1` of
[ManyUI-rs/webterminal](https://github.com/ManyUI-rs/webterminal),
copied unchanged (MUI-036), for the playground's Web terminal tab:

- built from webterminal `a041f166c4a1c481288a316b9acb58929d3a44e8`,
  the head of its branch `bump-e0798cd`, with manyui-core, manyui-json
  and manyui-tui at manyui-rs `e0798cd3a236f9cae20b713a65850faeabaac010`,
  the page engine's and the raster module's revision, so that a document
  decodes alike in every view;
- by webterminal's `scripts/package.sh`, in its `nix/shell.nix`, which
  writes it to `target/package/manyui-webterminal-a041f166c4a1/`;
- every file checked against its `MANIFEST.md` by
  `python3 -I scripts/verify-playground.py`, which the deploy workflow
  runs too.

**Until the package is copied here, this directory is a placeholder**:
it holds only this README and the REUSE sidecars of the files to come.
`scripts/verify-playground.py --allow-unbuilt` says so and goes on;
without `--allow-unbuilt`, as the deploy workflow runs it, it fails, and
`scripts/build-playground.sh` refuses to build, so that the site never
serves a Web terminal tab without its package.

The package holds `manyui_webterminal-a041f166c4a1-core-e0798cd3a236.wasm`,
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
