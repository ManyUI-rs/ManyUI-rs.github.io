# ManyUI-rs.github.io

The website of [ManyUI-rs](https://github.com/ManyUI-rs): a static page (`index.html`, `style.css`, `assets/`) deployed by GitHub Actions (`.github/workflows/pages.yml`). No JavaScript, no external fonts, no trackers.

The wordmark and icons come from the [ManyUI-rs identity kit](https://github.com/ManyUI-rs/.github/tree/main/brand). The homepage uses `assets/interfaces.svg` and the share preview uses `assets/banner.png` (1200 × 630).

## Playground

`playground/` is the playground (MUI-067, steps 3 and 4a of its order): a page where a person edits a `manyui-template/1` template and its values on the left, and sees the filled `manyui-document/1` document on the right. It is a demonstration, runs entirely in the browser, and is on no product's trust path. The page's JavaScript is the one exception to the homepage's "no JavaScript", and stays on its own page.

### Layout

- **Left: the source.** Two ARIA tabs, **Template** and **Values**, each a plain text area with line numbers (PG-34). Below them, the errors of the check, with their line and column; each is a button that puts the cursor there, or, for a Values error without a position, on its parameter's key. The Values tab offers starter values from the template's parameters. **Share** puts the template and the values in the URL's fragment.
- **The edited values (PG-03).** The page acts as the host of the text entries it draws, as a product does: each edit is checked against the document shown (`Document::check_entry_intent`), applied with `TextEdit::apply` to the parameters the entry's `value` and `caret` name in the template (TP-10b), and answered with exactly one new revision of the screen, applied, clipped or refused, as web's host contract asks. The edited values are an overlay over the Values, shown next to the Values tab (marked "edited") with **Reset**; the Values text is never rewritten. Only text entries are ever edited: a secret entry's characters (MUI-047) never reach the page, the overlay, the intents pane or a shared link (PG-13).
- **Right: the view.** Three tabs: **Web** (the vendored `web` component), **Line mode** (the document as `manyui-cli` writes it, PG-23) and **JSON** (the document as `manyui_json::encode` wrote it, indented). The Web tab has a width class control (compact, medium, expanded) and a light or dark theme. Line mode is a monospace text region, in logical order with the isolates `manyui-cli` emits for a terminal that orders text itself (the browser orders it, and may do so differently from a terminal), or in visual order, shown without reordering. When the source does not check, the last good drawing stays, marked out of date. The Web terminal and Raster tabs are steps 4b and 4c; `playground/ts/main.ts` keeps a table of views for them.
- **Below the view: the intents.** Each `manyui-intent/1` event, newest first, as JSON, with what the page did for an edit; nothing is executed.
- **Examples:** the gallery, one click to open an example in both editors.

**Share (PG-06, PG-15).** The fragment is `#share=` and the base64url of a deflate-raw stream (`CompressionStream`) of a small payload: a version byte, the template's length (four bytes, little-endian), the template, the values. The edited values are never shared. Opening a link bounds the fragment's length, feeds the decompressor 1 KiB at a time and stops it as soon as its output passes 5 + 2 × `MAX_TEMPLATE_BYTES` bytes, so that a small fragment never inflates to gigabytes, then bounds each text by `MAX_TEMPLATE_BYTES`. The source is then an unchecked draft until it passes the check, under "Shown from a shared link, not an example of this site"; a refused link loads nothing. Nothing is ever written to local storage.

The page redraws about 300 ms after typing stops. It has a meta content security policy (PG-10), `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'`, no inline script or style, and fetches only its own files, by URLs relative to its module: the two `.wasm` modules and the gallery. It stores nothing: no local storage, no cookie.

| Path | What |
|---|---|
| `playground/index.html`, `playground/playground.css` | The page and its stylesheet. |
| `playground/ts/` | The page code, in TypeScript: `main.ts` (the page), `filler.ts` (the engine's loader), `share.ts` (Share and its bounds), `editor.ts`, `tabs.ts`, `intents.ts`, `pretty.ts`. Built into `playground/js/`; never deployed as sources. |
| `engine/` | The page engine, a Rust crate (`manyui-playground`) with `manyui-core`, `manyui-json`, `manyui-template` and `manyui-cli` pinned to manyui-rs `e0798cd`, built into `playground/wasm/manyui_playground.wasm`. |
| `playground/vendor/web/` | The `web` package `manyui-web-f82c81c0c28d` (web `f82c81c`), copied unchanged, with its `MANIFEST.md`, `LICENSE` and `instruments/`, the anywidget-instruments-industrial bundle (BSD 3-Clause) the Web view draws instruments with. |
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

### Build

The built files (`playground/js/`, `playground/wasm/`, `playground/MANIFEST.md`) are made on the build machine and committed; nothing is built on the development machine, and the deploy workflow builds nothing. On the build machine, in a checkout of the commit to build:

```sh
nix-shell nix/shell.nix                         # the pinned toolchain (rustc 1.100, bun 1.4, tsc 7.0)
(cd engine && cargo generate-lockfile)          # once, when engine/Cargo.lock is missing: review and commit it
sh scripts/build-playground.sh                  # tests, builds twice, compares, writes playground/MANIFEST.md
python3 -I scripts/verify-playground.py         # every vendored and built file against its manifest
git add playground/js playground/wasm playground/MANIFEST.md
```

Then, on the same machine, the browser check, against the built page:

```sh
node tests/playground-check.mjs                 # in nix-shell: CHROME is set; exits 1 if a check fails
```

`build-playground.sh` runs the engine's native tests (`cargo test --locked`, which fill every gallery example), builds the engine twice from scratch and the page code twice (`build-ts.sh`, which type-checks with tsc first), compares each pair byte for byte, checks that the module imports nothing and has the expected exports, that no build path is left, and that the engine stays under its brotli budget, then writes the manifest. It refuses uncommitted changes and a bun or tsc other than the pinned ones. Build paths are remapped, and `engine/target/` is left in the checkout: never add it. Fetching the pinned crates needs `CARGO_NET_GIT_FETCH_WITH_CLI=true`, which the script sets.

The deploy workflow runs `verify-playground.py` and `gallery.py check-index`, then copies the page, its stylesheet, `js/`, `wasm/`, `gallery/`, `vendor/web/` and the manifest, never `ts/`, `engine/`, `scripts/` or `nix/`. Until the built files are committed, the check fails and the site is not deployed.

### The gallery

The examples are manyui-template's test fixtures (`crates/manyui-template/tests/fixtures/gallery`), filled in its CI, so that no example can stop working without a test failing (PG-21). They are copied unchanged from the revision `engine/Cargo.toml` pins, from a local clone of manyui-rs that holds it:

```sh
python3 -I scripts/gallery.py sync  --source ../manyui-rs   # copy, remove others, write index.json
python3 -I scripts/gallery.py check --source ../manyui-rs   # fail if a copy or the index differs
```

`index.json` lists one example per template, and one per variant of its values (`<name>.<variant>.values.toml`, such as the disk confirmation's CJK variant), each with the sentence of its `# description:` line. When the pin moves, sync the gallery in the same commit.

Licence: MIT; see [LICENSE](LICENSE).
