<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The playground's built files

Built by scripts/build-playground.sh (PG-31), each built twice and compared. MIT; see ../LICENSE.

| Source | Revision |
|---|---|
| ManyUI-rs/manyui-rs.github.io | `acd5aa5589a0230a280ed8f1131869525c172fec` |
| manyui-cli, manyui-core, manyui-json, manyui-template (page engine) | `410082d792d380fa9970acaf5a9871ddd04496d2` |
| manyui-core, manyui-json (raster module) | `410082d792d380fa9970acaf5a9871ddd04496d2` |
| ManyUI-rs/manyui-raster (raster module, without its `private` feature) | `95d1919b3df03da682014245d3a2363217b87335` |
| ManyUI-rs/web (vendor/web, unchanged) | `06da67da6a47d38c8b18f4072aaf8a8178107e44` |
| ManyUI-rs/webterminal (vendor/webterminal, unchanged), with manyui-core, manyui-json, manyui-tui at `410082d792d380fa9970acaf5a9871ddd04496d2` | `56de7b6cc294c7e989f9a1d31f014f60e41622d9` |
| rustc | `rustc 1.100.1 (20ddd0171 2026-11-25) (built from a source tarball)` |
| bun | `1.4.5` |
| tsc | `7.0.2` |
| nixpkgs (nix/pins.json) | `c6886d43ba48ee635b6fdd0959ce725b4d72efd2` |

Budgets, with brotli -q 11 (PG-32): the page engine at most 524288 bytes, now 215667; the raster module, with its embedded fonts, loaded when the Raster tab is first opened, at most 1572864 bytes, now 1238751; the web terminal module (vendor/webterminal/manyui_webterminal-56de7b6cc294-core-410082d792d3.wasm), loaded when the Web terminal tab is first opened, at most 524288 bytes, now 175785 (771923 raw, 232220 with gzip -9). The web and web terminal packages' own sizes and SHA-256 sums are in vendor/web/MANIFEST.md and vendor/webterminal/MANIFEST.md.

| File | SHA-256 | Bytes | gzip -9 | brotli -q 11 |
|---|---|---|---|---|
| `js/editor.js` | `63e617867878f1bd6e672222730aa0925d5fc9c25976d8303371a37135164214` | 2882 | 1053 | 906 |
| `js/filler.js` | `daa5b461edeaebd27d9c8072f09f024729cafdc7b958802587f86f2f86afd076` | 3989 | 1248 | 1062 |
| `js/intents.js` | `049f2eb631b3fb9871c05b7bcd65f4ceecd994aae76cc9cabc9c9364e476c3f1` | 2647 | 937 | 788 |
| `js/main.js` | `2ed08f093265d17faf6959207e99922cad8e848be9de4119c03c87b4cd6896db` | 23874 | 6530 | 5683 |
| `js/pretty.js` | `04409f429bf8bf9006e752ad89540782c8dd477c912ec6b30189101f96dcd363` | 1534 | 588 | 508 |
| `js/raster.js` | `925c1f331aa361a25daa0cb613ba8b73420f13ce11f4bd34c033e5ce1cfb9b88` | 16716 | 4912 | 4265 |
| `js/share.js` | `7de067a7574d6fc5189c3a606672184d0afc1908da16e7a1fc824e54580d2216` | 4466 | 1582 | 1403 |
| `js/simulation.js` | `ae99ed2a469288ede9431d5614131b52a7187dd224df305e1552e595578300b4` | 16201 | 4853 | 4292 |
| `js/tabs.js` | `4d0f2d8061aadb4a84cd3c0311bf8474863686679b8528f8d0352198236d9999` | 2064 | 819 | 698 |
| `js/webterminal.js` | `2e01fa53f67b96f7d3d0279c9a5a00c0d759c7aada9ef3151848a18456fe3537` | 7193 | 2400 | 2031 |
| `wasm/manyui_playground.wasm` | `5c423f390f3eb707795c6f9b90a65d550188cf90cf65703ec8c53ae0d43c419f` | 952924 | 284928 | 215667 |
| `wasm/manyui_playground_raster.wasm` | `bd84ad0debc920d1b6b0dd38b1201955d6843475d9d0944fdc46c0fe077ccbd6` | 4863575 | 1787075 | 1238751 |
