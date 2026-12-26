<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# Changelog

All notable changes to the site are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- The Web view draws OK and Back (MUI-052), with web's `rtl-fixes`: the
  page mounts the component with `onOutcome`, so that Back, and OK on a
  screen without choices, are drawn, and shows their outcome in words in
  the intents pane, as the Raster view's. OK gives the intent of the first
  enabled choice, which the Web view marks current. The browser check
  covers both on the right-to-left example. It needs the web package built
  from `rtl-fixes` vendored first (`vendor/web/README.md`).

### Fixed

- Right-to-left documents in the playground (MUI-057). The Web view's
  scroller was left to right and opened at its left edge, so that the
  right-to-left example's frame, wider than the column at the Medium
  width class, opened cut at its start, the right edge: its title read
  "دادات". The scroller now takes the document's direction, opens at its
  inline start, and opens there again when the direction changes. Line
  mode's `pre` was always `dir="ltr"`: in logical order it now takes the
  document's direction, each line a paragraph, right to left for a
  right-to-left document; in visual order, whose lines are already
  ordered, it stays left to right and is aligned to the right for a
  right-to-left document. The hint says so. The Web terminal and Raster
  views keep the page's direction: their cells and pixels are already in
  visual order. The browser check covers both orders, both directions,
  and the frame's start at the Expanded width class.

### Changed

- The playground's manifest gives the raster module's own manyui-rs
  revision, read from `engine-raster/Cargo.toml`, where it printed the
  page engine's.
- The page engine is built at manyui-rs main `410082d` (from `e0798cd`),
  with the full-view documents (MUI-072) and Line mode mirrored for a
  right-to-left document (UT-20); the raster module at manyui-raster main
  `95d1919` (from `402cd52`), with the right-to-left layout and the stroke
  cache (MUI-055), its manyui-rs pin the page engine's. The gallery is
  copied from the page engine's revision again.
- The Web terminal view's package is `manyui-webterminal-56de7b6cc294`,
  built from webterminal `56de7b6` with manyui-core, manyui-json and
  manyui-tui at manyui-rs `410082d`, so that a right-to-left document is
  mirrored there as in `manyui-tui` (UT-20).
- The Web view's package is `manyui-web-06da67da6a47`, built from web
  main `06da67d`, the merge of rtl-fixes (OK and Back, CA-03, KG-08d),
  from `manyui-web-bfb52ab25476`.
- The Web view follows the page's scheme (PG-05) through the web
  component's own: it is mounted with `scheme`, the page's at load, and
  the Theme control calls `scheme()`, so that the component, its
  instruments included, draws in its light or dark palette. The frame's
  own dark tones are gone, and its background is the component's. The
  browser check checks the scheme at load and the Theme control's switch.
- The vendored web package is `manyui-web-bfb52ab25476` (web `bfb52ab`, the
  merge of instrument-updates after dark-scheme, manyui-core `ebb59d9`),
  which has the `scheme` option and `scheme()`, draws an instrument again
  when its traits change, so that the PackML stack light follows its state
  after an example switch, and makes a stack light wide enough for its
  labels, in place of `manyui-web-f82c81c0c28d`; `WEB_PACKAGE`
  and the revisions shown follow it. With the default `"inherit"`, the
  warning tone in dark now comes from the page's own override.
- The Web terminal tab's grid fits the view's column by default (PG-04):
  a new "Fit the column" choice, selected at load, gives as many columns
  as fit the column's width, from one cell measured in the terminal's
  font, and the rows that keep an 80 × 24 grid's shape, at least 24, and
  fits again when the column's width changes; the choice shows the grid
  it gives. At 80 × 24 the terminal was wider than its column of about
  650 px and scrolled sideways. 80 × 24, 80 × 25, 100 × 30 and 128 × 48
  stay choices. The browser check now checks the fitted grid, that at a
  1400 px window the terminal's column does not scroll sideways, and
  80 × 24 once chosen.

### Added

- A simulated host in the playground (MUI-067, simulated hosts): an
  example opts in by `"simulation"` in its entry of `gallery/index.json`,
  which `gallery.py` writes from its `SIMULATIONS`. The new
  `playground/ts/simulation.ts` holds `packml`, a deterministic PackML
  state machine (ISA-TR88.00.02, 17 states, 9 commands, Production,
  Maintenance and Manual modes) standing for the PLC behind the new PackML
  example: command intents from any view are checked against the
  machine's state and applied or refused, with a note in the intents
  pane; acting states end with state complete after 1 s, and Execute
  advances the speed, counts and availability every second. Each change
  goes through the edited values and fills one new revision; state
  changes are announced once; editing the source, Reset, another example
  or a shared link stops its timers, and **Run the simulated PLC** starts
  it again. Nothing is sent anywhere, and the example is a supervisory
  mock-up with no emergency stop, never a safety function.
- The gallery's PackML example and its Execute, Held and Aborted
  variants, copied from manyui-rs `53ff57d`, a commit that changes only
  fixtures and tests since the engine's pin `e0798cd`. Its order is
  meant to open the Raster view unscrolled at 1024 × 768 (to be seen on
  the build machine): the state and the stack light, then the speed
  setpoint, the first text entry, which the Raster view focuses first
  and scrolls into view, then the gauge, the commands, the unit mode and
  the counts. The unit mode's choices are actions, "Switch to
  Production", "Switch to Maintenance" and "Switch to Manual", with
  their IDs unchanged, so that the Raster view's list draws its cursor,
  a filled radio mark, on a command and never on a mode under "Current
  mode". `gallery.py` copies from `GALLERY_REVISION`, which may be such
  a later commit: `sync` and `check` fail unless the pin is its ancestor
  and the files the page engine builds from are unchanged, so that a new
  example needs no new pin for the engine, the raster module and the web
  terminal package. `build-playground.sh` checks that the page shows
  that revision.
- Browser checks of the simulated PLC: its state table, the commands the
  Web view disables in each state and no emergency stop, the unit mode's
  switches in Aborted naming their mode and Switch to Maintenance
  changing it, a second Start refused with the screen unchanged, Start
  through Starting to Execute with the counts advancing, Hold and
  Unhold, Abort, Clear and Reset, one announcement per state change,
  editing the Values stopping it and Run starting it again, Reset and
  another example stopping its timers, and no policy violation.
- The page engine's overlay takes booleans, structured values (an
  instrument's traits) and the absent marker as well as texts and
  integers, each put in as the same TOML and read as the Values are
  (TP-15), so that a simulated host writes through it; `null` and a value
  of another type are refused by the parameter's name.
- The playground's step 4c (MUI-067): the Web terminal tab, the document
  drawn by the `webterminal` component, `manyui-tui` in the page, so the
  TUI's cells, from the package `manyui-webterminal-a041f166c4a1`
  (webterminal `a041f16`, manyui-rs `e0798cd`) vendored in
  `playground/vendor/webterminal/`, fetched only when the tab is first
  opened (PG-32). A fixed grid of 80 × 24, 80 × 25, 100 × 30 or 128 × 48
  cells (PG-04) and a dark or light scheme following the page's (PG-05);
  keys decoded as the TUI decodes them, Escape then Tab leaving the view;
  edits of text entries hosted through the edited values as for the Web
  and Raster tabs (PG-03), choices and item intents in the intents pane,
  Escape and Ctrl+C noted as the host's outcomes; a secret entry takes no
  key (PG-13). Until the build machine copies the package in, the
  directory is a placeholder whose README says which package goes there.
- `verify-playground.py` checks `vendor/webterminal/` against its
  package's manifest, and says that it skips a placeholder only with
  `--allow-unbuilt`; `build-playground.sh` checks that the package is
  built with the page engine's manyui-rs revision, that `main.ts` loads
  its module and the page shows its revision, and keeps its module under
  MUI-036's 512 KiB with brotli; the deploy copies `vendor/webterminal/`;
  the page lists its revision, its manifest and its licences (ratatui and
  the crates it brings, MIT or MIT or Apache-2.0, foldhash under Zlib,
  ryu under Apache-2.0 or BSL-1.0, memchr under the Unlicense or MIT).
- Browser checks of the Web terminal tab: the package fetched only when
  the tab opens, the document's text drawn at 80 × 24, Tab and the arrows
  moving the focus, typing through the edited values, Enter on a choice
  giving its intent, the scheme and a grid size, a secret's characters
  reaching no pane, and no policy violation.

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
