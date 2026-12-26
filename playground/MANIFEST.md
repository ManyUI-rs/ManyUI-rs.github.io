<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The playground's built files

Built by scripts/build-playground.sh (PG-31), each built twice and compared. MIT; see ../LICENSE.

| Source | Revision |
|---|---|
| ManyUI-rs/manyui-rs.github.io | `855905ba3862b10545ddd02a0f18ad205ac4f5ab` |
| manyui-cli, manyui-core, manyui-json, manyui-template (page engine) | `e0798cd3a236f9cae20b713a65850faeabaac010` |
| manyui-core, manyui-json (raster module) | `e0798cd3a236f9cae20b713a65850faeabaac010` |
| ManyUI-rs/manyui-raster (raster module, without its `private` feature) | `402cd52d9c6d6080ed40c0f25979d1c970828d9d` |
| ManyUI-rs/web (vendor/web, unchanged) | `94bdf0e031085821ceb45d19fa422716983f6728` |
| ManyUI-rs/webterminal (vendor/webterminal, unchanged), with manyui-core, manyui-json, manyui-tui at `e0798cd3a236f9cae20b713a65850faeabaac010` | `a041f166c4a1c481288a316b9acb58929d3a44e8` |
| rustc | `rustc 1.100.1 (20ddd0171 2026-11-25) (built from a source tarball)` |
| bun | `1.4.5` |
| tsc | `7.0.2` |
| nixpkgs (nix/pins.json) | `c6886d43ba48ee635b6fdd0959ce725b4d72efd2` |

Budgets, with brotli -q 11 (PG-32): the page engine at most 524288 bytes, now 214663; the raster module, with its embedded fonts, loaded when the Raster tab is first opened, at most 1572864 bytes, now 1235529; the web terminal module (vendor/webterminal/manyui_webterminal-a041f166c4a1-core-e0798cd3a236.wasm), loaded when the Web terminal tab is first opened, at most 524288 bytes, now 174034 (764065 raw, 229812 with gzip -9). The web and web terminal packages' own sizes and SHA-256 sums are in vendor/web/MANIFEST.md and vendor/webterminal/MANIFEST.md.

| File | SHA-256 | Bytes | gzip -9 | brotli -q 11 |
|---|---|---|---|---|
| `js/editor.js` | `63e617867878f1bd6e672222730aa0925d5fc9c25976d8303371a37135164214` | 2882 | 1053 | 906 |
| `js/filler.js` | `daa5b461edeaebd27d9c8072f09f024729cafdc7b958802587f86f2f86afd076` | 3989 | 1248 | 1062 |
| `js/intents.js` | `049f2eb631b3fb9871c05b7bcd65f4ceecd994aae76cc9cabc9c9364e476c3f1` | 2647 | 937 | 788 |
| `js/main.js` | `c99cb4a71e429277413ad24b0d3095ee8955ce3928af74de5e0ffe684400bccb` | 22917 | 6260 | 5444 |
| `js/pretty.js` | `04409f429bf8bf9006e752ad89540782c8dd477c912ec6b30189101f96dcd363` | 1534 | 588 | 508 |
| `js/raster.js` | `925c1f331aa361a25daa0cb613ba8b73420f13ce11f4bd34c033e5ce1cfb9b88` | 16716 | 4912 | 4265 |
| `js/share.js` | `7de067a7574d6fc5189c3a606672184d0afc1908da16e7a1fc824e54580d2216` | 4466 | 1582 | 1403 |
| `js/simulation.js` | `ae99ed2a469288ede9431d5614131b52a7187dd224df305e1552e595578300b4` | 16201 | 4853 | 4292 |
| `js/tabs.js` | `4d0f2d8061aadb4a84cd3c0311bf8474863686679b8528f8d0352198236d9999` | 2064 | 819 | 698 |
| `js/webterminal.js` | `2e01fa53f67b96f7d3d0279c9a5a00c0d759c7aada9ef3151848a18456fe3537` | 7193 | 2400 | 2031 |
| `wasm/manyui_playground.wasm` | `71a3b3f3cde4db09363c52af2f4f8aff555bcc33b153249292f30d87438c470b` | 948521 | 283905 | 214663 |
| `wasm/manyui_playground_raster.wasm` | `3c0dec6a3f7c14a6a9648a20b39c7f5aaec3413ec79a210a0133b205d50b4156` | 4854298 | 1783550 | 1235529 |
