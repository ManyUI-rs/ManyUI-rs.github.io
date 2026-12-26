<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# Changelog

All notable changes to the site are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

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
