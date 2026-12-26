# ManyUI-rs.github.io

The website of [ManyUI-rs](https://github.com/ManyUI-rs): a static page (`index.html`, `style.css`, `assets/`) deployed by GitHub Actions (`.github/workflows/pages.yml`). No JavaScript, no external fonts, no trackers.

The wordmark and icons come from the [ManyUI-rs identity kit](https://github.com/ManyUI-rs/.github/tree/main/brand). The homepage uses `assets/interfaces.svg` and the share preview uses `assets/banner.png` (1200 × 630).

## Playground

`playground/` is the playground (MUI-067, steps 3, 4a, 4b and 4c of its order): a page where a person edits a `manyui-template/1` template and its values on the left, and sees the filled `manyui-document/1` document on the right. It is a demonstration, runs entirely in the browser, and is on no product's trust path. The page's JavaScript is the one exception to the homepage's "no JavaScript", and stays on its own page.

### Layout

- **Left: the source.** Two ARIA tabs, **Template** and **Values**, each a plain text area with line numbers (PG-34). Below them, the errors of the check, with their line and column; each is a button that puts the cursor there, or, for a Values error without a position, on its parameter's key. The Values tab offers starter values from the template's parameters. **Share** puts the template and the values in the URL's fragment.
- **The edited values (PG-03).** The page acts as the host of the text entries it draws, as a product does: each edit is checked against the document shown (`Document::check_entry_intent`), applied with `TextEdit::apply` to the parameters the entry's `value` and `caret` name in the template (TP-10b), and answered with exactly one new revision of the screen, applied, clipped or refused, as web's host contract asks. The edited values are an overlay over the Values, shown next to the Values tab (marked "edited") with **Reset**; the Values text is never rewritten. Only text entries are ever edited: a secret entry's characters (MUI-047) never reach the page, the overlay, the intents pane or a shared link (PG-13).
- **Right: the view.** Five tabs: **Web** (the vendored `web` component), **Web terminal** (the vendored `webterminal` component, which is `manyui-tui` in the page, see below), **Line mode** (the document as `manyui-cli` writes it, PG-23), **Raster** (the document as `manyui-raster` draws it on KMS and the desktop, see below) and **JSON** (the document as `manyui_json::encode` wrote it, indented). The Web tab has a width class control (compact, medium, expanded) and a light or dark theme. Line mode is a monospace text region, in logical order with the isolates `manyui-cli` emits for a terminal that orders text itself (the browser orders it, and may do so differently from a terminal), or in visual order, shown without reordering. When the source does not check, the last good drawing stays, marked out of date.
- **The Web terminal tab (step 4c).** The vendored `webterminal` package is fetched only when the tab is first opened (PG-32): its stylesheet, then `engine.js` and `terminal.js`, imported by URL from `vendor/webterminal/`, then its module, whose name is `WEBTERMINAL_PACKAGE` in `playground/ts/main.ts`, with a message while it loads and if it cannot be. It draws the document with `manyui-tui`'s document controller and console profile into console cells, the same cells as the TUI at that size, at a fixed grid: 80 × 24 by default, 80 × 25, 100 × 30 or 128 × 48 (PG-04), in the VGA palette (dark) or with the default colours swapped (light), following the page's scheme at load (PG-05). Characters the Linux console font lacks are replaced (`MissingGlyphs::Replace`, the TUI's default): `?`, and a placeholder such as `[Arabic, 12]` for a right-to-left run. A click gives the view the keys, decoded as the TUI decodes them: Tab and Shift+Tab move between zones, the arrows, Page Up and Down, Home and End move or scroll, Enter acts, Escape and Ctrl+C are the host's outcomes, noted in words, and Escape then Tab leaves the view. In a text entry, typed text, Backspace, Delete and the caret keys go out as `entry` events, through `playground_entry` and the edited values, as for the Web and Raster tabs (PG-03); a secret entry takes no key (PG-13). A refused document is shown with its code, and nothing partial is drawn.
- **The Raster tab (step 4b).** The raster module is fetched only when the tab is first opened, or when the fonts' notices are asked for (PG-32), with a message while it loads and if it cannot be. It draws into a `<canvas>` through `ImageData`, shown one frame pixel to one device pixel (its CSS width is the frame's divided by `devicePixelRatio`, set through the CSSOM, never a style attribute), never wider than the column. Controls: the common KMS sizes (1024 × 768, 1280 × 800, 1920 × 1080, 2560 × 1440, 3840 × 2160), each with the scale `Scale::for_display` gives it, and a custom size from 320 × 240 to 3840 × 2160 (PG-04); a light or dark scheme (PG-05); and characters without a glyph refused, the KMS preset and the default, or replaced with U+FFFD (PG-07). A refusal is shown with its code, a missing glyph with its script and offset, and the last good frame stays, marked out of date. A click gives the view the keys, as on KMS: Tab and Shift+Tab move between zones, the arrows, Page Up and Down, Home and End move or scroll, Enter acts, Escape is Back, `s` and `S` sort a table, and Escape then Tab leaves the view, so that the keyboard is never trapped; typed text goes to the focused text entry. Pointer presses are sent in frame pixels: the offset in the canvas times its frame pixels per CSS pixel, which is `devicePixelRatio` at its own size (PG-03); the wheel scrolls while the view has the focus. Its events go to the intents pane as the Web view's do, and an edit of a text entry through `playground_entry` and the edited values; OK's confirm and Back's cancel, which are no `manyui-intent/1` events, are noted in words. The canvas is labelled as an image pointing to the Web and Line mode views, and the frame's accessibility tree is mirrored below it as nested lists (PG-35). The footer shows the embedded fonts' OFL notices, read from the module's `FONT_NOTICES`, and the BSD notices of tiny-skia and arrayref (PG-33).
- **Below the view: the intents.** Each `manyui-intent/1` event, newest first, as JSON, with what the page did for an edit; nothing is executed.
- **Examples:** the gallery, one click to open an example in both editors.

**Share (PG-06, PG-15).** The fragment is `#share=` and the base64url of a deflate-raw stream (`CompressionStream`) of a small payload: a version byte, the template's length (four bytes, little-endian), the template, the values. The edited values are never shared. Opening a link bounds the fragment's length, feeds the decompressor 1 KiB at a time and stops it as soon as its output passes 5 + 2 × `MAX_TEMPLATE_BYTES` bytes, so that a small fragment never inflates to gigabytes, then bounds each text by `MAX_TEMPLATE_BYTES`. The source is then an unchecked draft until it passes the check, under "Shown from a shared link, not an example of this site"; a refused link loads nothing. Nothing is ever written to local storage.

The page redraws about 300 ms after typing stops. It has a meta content security policy (PG-10), `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'`, unchanged by the Raster and Web terminal tabs, no inline script or style, and fetches only its own files, by URLs relative to its module: the `.wasm` modules (web's and the page engine at start, the web terminal's package and the raster module on demand) and the gallery. It stores nothing: no local storage, no cookie.

| Path | What |
|---|---|
| `playground/index.html`, `playground/playground.css` | The page and its stylesheet. |
| `playground/ts/` | The page code, in TypeScript: `main.ts` (the page), `filler.ts` (the engine's loader), `raster.ts` (the raster module's loader and the Raster view), `webterminal.ts` (the Web terminal view, which loads the vendored package), `share.ts` (Share and its bounds), `editor.ts`, `tabs.ts`, `intents.ts`, `pretty.ts`. Built into `playground/js/`; never deployed as sources. |
| `engine/` | The page engine, a Rust crate (`manyui-playground`) with `manyui-core`, `manyui-json`, `manyui-template` and `manyui-cli` pinned to manyui-rs `e0798cd`, built into `playground/wasm/manyui_playground.wasm`. |
| `engine-raster/` | The raster module, a Rust crate (`manyui-playground-raster`) with `manyui-raster` pinned to `402cd52` (manyui-raster main, merged from `pin-e0798cd`; its `manyui-core` is the page engine's) and `manyui-core` and `manyui-json` at manyui-rs `e0798cd`, built without the `private` feature into `playground/wasm/manyui_playground_raster.wasm`. Its target directory is `engine/target/raster/` (`engine-raster/.cargo/config.toml`), which `.gitignore` already covers. |
| `playground/vendor/web/` | The `web` package `manyui-web-f82c81c0c28d` (web `f82c81c`), copied unchanged, with its `MANIFEST.md`, `LICENSE` and `instruments/`, the anywidget-instruments-industrial bundle (BSD 3-Clause) the Web view draws instruments with. |
| `playground/vendor/webterminal/` | The `webterminal` package `manyui-webterminal-358dcda27103` (webterminal `358dcda`, manyui-rs `e0798cd`), copied unchanged by the build machine with its `MANIFEST.md` and `LICENSE`, from webterminal's `scripts/package.sh`. Until then, a placeholder: its `README.md` says which package goes there, with the REUSE sidecars of the files to come. |
| `playground/gallery/` | The examples, copied from manyui-template's fixtures, and `index.json`. |
| `playground/MANIFEST.md` | The built files' SHA-256 and sizes and the revisions, written by the build. |
| `scripts/` | `build-playground.sh`, `build-ts.sh`, `gallery.py`, `verify-playground.py`. |
| `nix/` | The pinned toolchain, copied from web. |
| `tests/playground-check.mjs` | The browser check, for the build machine. |

### The page engine

`engine/` builds for `wasm32-unknown-unknown` and imports nothing. Its exports follow web's module: the page asks for a buffer with `playground_alloc(len)`, writes a UTF-8 JSON request into it, and calls `playground_fill(ptr, len)` or `playground_parameters(ptr, len)`, which consume the buffer and return the answer's length; the answer is read at `playground_answer()` until the next call. `playground_free(ptr, len)` gives back a buffer no call consumed. The other calls are `playground_parameters`, `playground_entry` and `playground_lines`.

- `playground_fill`: `{"template": "<TOML>", "values": "<TOML>", "overlay"?: {"<parameter>": "<text>" | n}, "revision"?: n}` answers `{"document": <manyui-document/1>}`, exactly `{"document":` followed by encode's output and `}`, or `{"error": {"source", "message", "line"?, "column"?, "parameter"?, "code"?, "widget"?, "item"?, "trait"?}}`. The values text is read first, so that its errors keep their position, then read again with the overlay over a copy of its table; overlay entries naming no parameter of the template are left out. `source` is `template`, `values`, `overlay`, `fill`, `document`, `intent`, `lines` or `request`; `message` is `TemplateError`'s `Display`, which names keys and parameters and never quotes a value (TP-11); `line` and `column`, from 1, come with a syntax error, and `parameter` with an error that names one.
- `playground_parameters`: `{"template": "<TOML>"}` answers `{"parameters": [{"name", "type", "member"?, "takes"}]}`, sorted by name, or `{"error": …}`.
- `playground_entry`: `{"template", "values", "overlay", "revision", "document"?, "intent"}`, with `revision` the new one, `document` the document shown (its text) and `intent` the web component's `manyui-intent/1` event, answers `{"widget", "overlay", "document_text", "parameter"?, "clipped"?, "refused"?}`: the overlay with the edit applied (unchanged when refused), and the document filled again at `revision`, its text in a string. `refused` is `{"code"}`: `stale-screen`, `stale-revision`, `unknown-widget`, `disabled`, `invalid-text`, `invalid-caret`, `not-a-parameter` (an entry given whole by a widget parameter) or `no-action`. `{"error": …}` when no document can be filled.
- `playground_lines`: `{"document": "<manyui-document/1>", "terminal_bidi"?: false}` answers `{"lines": "<text>"}`, drawn by `manyui-cli`'s `render_document_lines` with `Labels::english()`, in logical order with isolates by default, or `{"error": …}` with its refusal's `code`.

### The raster module

`engine-raster/` builds for `wasm32-unknown-unknown` and imports nothing, with the same conventions: `raster_alloc(len)` for a buffer, a UTF-8 JSON request in it, then `raster_draw(ptr, len)`, `raster_key(ptr, len)` or `raster_pointer(ptr, len)`, which consume the buffer and return the answer's length, read at `raster_answer()`; `raster_free(ptr, len)` gives back a buffer no call consumed. The frame on screen is at `raster_pixels()`, `raster_pixels_len()` bytes of RGBA (width × height × 4, converted from the renderer's XRGB8888), until the next call. The module keeps the renderer, its `ControllerGate` and the pointer's `Clicks` across calls, so that keys and presses act on the frame on screen, as on KMS; each frame is drawn and acknowledged as presented in the same call, since the page puts it on the canvas in the same task.

- `raster_draw`: `{"document": "<manyui-document/1>", "scheme"?: "light" | "dark", "missing"?: "replace" | "refuse", "width"?: n, "height"?: n}` (light, replace and 1024 × 768 when absent; the page always sends them, with refuse as its default) answers `{"frame": {"width", "height", "scale", "quarters", "scheme", "missing", "screen", "revision", "focused_entry", "access": {"focus", "nodes": [{"key", "role", "name", "value"?, "description"?, "bounds"?, "offscreen", "focused", "disabled", "selected"?, "expanded"?, "checked"?, "level"?, "position"?, "rows"?, "columns"?, "caret"?, "children"}]}}, "released"?}`, or `{"error": {"source", "message", "code"?, "script"?, "offset"?, …}}` with the pixels unchanged. A document of the same screen keeps the focus. `released` is the outcome of a key held while edits were in flight, given once the last one is answered. `source` is `raster` (the renderer or its gate: `missing-glyph` with `script` and `offset`, `too-small`, `on-screen-only`, `canvas-size`, …), `document` (`manyui-json`'s code and IDs) or `request`; no error holds document text (MUI-010).
- `raster_key`: `{"key": "<name>", "text"?}`, the names being `previous`, `next`, `previous_zone`, `next_zone`, `left`, `right`, `sort_next`, `sort_reverse`, `zoom_out`, `line_up`, `line_down`, `page_up`, `page_down`, `top`, `bottom`, `activate`, `cancel`, and, for the focused text entry, `insert` with `text`, `backspace` and `delete`. It answers `{"outcome": {"type", "intent"?}, "frame"}` with the frame drawn again: `type` is `intent` with the `manyui-intent/1` event a host would receive (a choice, an item intent, an edit of a text entry), `confirm`, `cancel`, `interrupt` or `continue`. `{"refused": {"code"}}` when the gate refuses the key (`not-on-screen` after a refused frame, `unseen-focus`).
- `raster_pointer`: `{"type": "down" | "up", "x", "y", "time_ms"}` in frame pixels, hit-tested on the targets of the frame on screen (`Targets::hit`) and turned into keys by `Clicks`, or `{"type": "wheel", "steps"}`; it answers as `raster_key`, or `{"outcome": {"type": "none"}}`.
- `raster_notices()`: `{"fonts": [{"family", "version", "directory", "licence"}]}`, from `FONT_NOTICES`.

A secret entry reaches the module as a count only and is no zone of the controller, so no key edits it; an edit naming anything but a text entry of the document is dropped before it is answered (PG-13).

### Build

The built files (`playground/js/`, `playground/wasm/`, `playground/MANIFEST.md`) are made on the build machine and committed; nothing is built on the development machine, and the deploy workflow builds nothing. On the build machine, in a checkout of the commit to build:

First the web terminal's package, from webterminal's branch (step 4c), in its own checkout and its own `nix/shell.nix`:

```sh
cargo test && cargo build --release --target wasm32-unknown-unknown && node --test tests/*.test.mjs
sh scripts/package.sh                           # target/package/manyui-webterminal-<revision>/
```

then, in this repository, copy that directory's files into `playground/vendor/webterminal/` (keeping its `README.md`), check that `WEBTERMINAL_PACKAGE` in `playground/ts/main.ts`, the `.wasm`'s `.license` sidecar and the revisions in `playground/index.html` name it, and commit them. Then:

```sh
nix-shell nix/shell.nix                         # the pinned toolchain (rustc 1.100, bun 1.4, tsc 7.0)
(cd engine && cargo generate-lockfile)          # once, when engine/Cargo.lock is missing: review and commit it
(cd engine-raster && cargo generate-lockfile)   # likewise for the raster module's lock
sh scripts/build-playground.sh                  # tests, builds twice, compares, writes playground/MANIFEST.md
python3 -I scripts/verify-playground.py         # every vendored and built file against its manifest
git add playground/js playground/wasm playground/MANIFEST.md
```

Then, on the same machine, the browser check, against the built page:

```sh
node tests/playground-check.mjs                 # in nix-shell: CHROME is set; exits 1 if a check fails
```

`build-playground.sh` runs both crates' native tests (`cargo test --locked`; the engine's fill every gallery example), builds each module twice from scratch and the page code twice (`build-ts.sh`, which type-checks with tsc first), compares each pair byte for byte, checks that each module imports nothing and has the expected exports, that no build path is left, that the raster module pins the page engine's manyui-rs revision with one `manyui-core` in its lock, that the vendored web terminal package was built with that revision too, that `main.ts` loads its module and the page shows its revision, and that each module stays under its brotli budget (512 KiB for the page engine, PG-32's 1.5 MiB for the raster module with its fonts, MUI-036's 512 KiB for the web terminal's), then writes the manifest with the budgets and every file's sizes. It refuses uncommitted changes and a bun or tsc other than the pinned ones. Build paths are remapped, and `engine/target/` (with the raster module's `engine/target/raster/`) is left in the checkout: never add it. Fetching the pinned crates needs `CARGO_NET_GIT_FETCH_WITH_CLI=true`, which the script sets.

`verify-playground.py` also checks that the manifest lists both modules, each with its REUSE sidecar, and checks `vendor/webterminal/` against its package's manifest as `vendor/web/`; while it is a placeholder, it fails, unless `--allow-unbuilt` (which the build passes before building), where it says that it skips it. The deploy workflow runs `verify-playground.py` and `gallery.py check-index`, then copies the page, its stylesheet, `js/`, `wasm/`, `gallery/`, `vendor/web/`, `vendor/webterminal/` and the manifest, never `ts/`, `engine/`, `engine-raster/`, `scripts/` or `nix/`. Until the built files are committed, the check fails and the site is not deployed.

### The gallery

The examples are manyui-template's test fixtures (`crates/manyui-template/tests/fixtures/gallery`), filled in its CI, so that no example can stop working without a test failing (PG-21). They are copied unchanged from the revision `engine/Cargo.toml` pins, from a local clone of manyui-rs that holds it:

```sh
python3 -I scripts/gallery.py sync  --source ../manyui-rs   # copy, remove others, write index.json
python3 -I scripts/gallery.py check --source ../manyui-rs   # fail if a copy or the index differs
```

`index.json` lists one example per template, and one per variant of its values (`<name>.<variant>.values.toml`, such as the disk confirmation's CJK variant), each with the sentence of its `# description:` line. When the pin moves, sync the gallery in the same commit.

Licence: MIT; see [LICENSE](LICENSE).
