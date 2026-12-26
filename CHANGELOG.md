<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# Changelog

All notable changes to the site are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- The Web view draws instruments with anywidget-instruments' own front end
  (MUI-056): the web package `manyui-web-f82c81c0c28d` (web `f82c81c`)
  replaces `manyui-web-1c7fbb7294a7`, with its `instruments/`, the
  anywidget-instruments-industrial bundle at `aea871f` (BSD 3-Clause),
  which the page passes as the component's `instruments` option. The
  Instruments example now shows a real tank, gauge and LED; on any failure
  an instrument keeps its text equivalent, and the page announces why.
  `verify-playground.py` reads the package's new manifest layout (size
  before SHA-256) and checks its subdirectories too.
- The playground's step 4b (MUI-067): the Raster tab, the document drawn
  by manyui-raster into a canvas, in a module of its own fetched only
  when the tab is first opened (PG-32); the KMS sizes with their scale
  and a custom size (PG-04), the light and dark schemes (PG-05), and
  characters without a glyph refused, the KMS preset and the default, or
  replaced (PG-07); keys and pointer presses through the gate, as on KMS,
  with text entry edits hosted through the edited values (PG-03); the
  frame's accessibility tree mirrored below the canvas (PG-35); the
  embedded fonts' OFL notices and the BSD notices of tiny-skia and
  arrayref in the footer (PG-33).
- The raster module, `engine-raster/`: manyui-raster at `402cd52`
  (merged into manyui-raster main from `pin-e0798cd`), manyui-core and manyui-json at manyui-rs
  `e0798cd`, without the `private` feature (PG-14), compiled to
  WebAssembly, with its native tests; its exports `raster_draw`,
  `raster_key`, `raster_pointer`, `raster_notices`, `raster_pixels` and
  `raster_pixels_len`.
- The build compares two builds of the raster module, checks its exports
  and holds it to PG-32's 1.5 MiB with brotli (raised from 1 MiB: the module measured 1.18 MiB, most of it the embedded fonts); the manifest gives both
  modules' budgets and the manyui-raster revision, and
  `verify-playground.py` requires both modules. The browser check covers
  the Raster tab.
- The playground's step 4a (MUI-067): the page acts as the host of the
  text entries it draws, with the edited values in an overlay next to
  the Values tab and Reset (PG-03, PG-13); Share, with the template and
  the values in the URL's fragment, bounded when opened (PG-06, PG-15);
  the Line mode tab, drawn by manyui-cli (PG-23); a Values error puts
  the caret on its parameter's key.
- The page engine's `playground_entry` and `playground_lines` exports,
  and the overlay in `playground_fill`; manyui-cli at manyui-rs
  `e0798cd`.
- A browser check for the build machine, `tests/playground-check.mjs`;
  node and Chromium in `nix/shell.nix`.
- The playground (MUI-067, step 3), at `playground/`: a template and its
  values in the Template and Values tabs, the filled document in the Web
  and JSON tabs, the intents pane, and the gallery of examples. The Web
  terminal, Line mode and Raster tabs, applying text entry edits, and
  Share come in the next step.
- The page engine, `engine/`: manyui-template, manyui-json and
  manyui-core at manyui-rs `e0798cd`, compiled to WebAssembly.
- The web component, package `manyui-web-1c7fbb7294a7` (web `1c7fbb7`),
  vendored unchanged in `playground/vendor/web/`.
- The gallery, copied from manyui-template's fixtures at manyui-rs
  `e0798cd` by `scripts/gallery.py`.
- The playground's build (`scripts/build-playground.sh`, `nix/`) and its
  checks in the deploy workflow; a link to the playground from the
  homepage.
