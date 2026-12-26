<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# Changelog

All notable changes to the site are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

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
