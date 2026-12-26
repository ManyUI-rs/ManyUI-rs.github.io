<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The playground's built files

Built by scripts/build-playground.sh (PG-31), each built twice and compared. MIT; see ../LICENSE.

| Source | Revision |
|---|---|
| ManyUI-rs/manyui-rs.github.io | `bfd328c3342271c1d201c679e9364607e79ea97b` |
| manyui-cli, manyui-core, manyui-json, manyui-template (page engine) | `e0798cd3a236f9cae20b713a65850faeabaac010` |
| ManyUI-rs/web (vendor/web, unchanged) | `1c7fbb7294a706cf32f2f0a3898e16a772bb8185` |
| rustc | `rustc 1.100.1 (20ddd0171 2026-11-25) (built from a source tarball)` |
| bun | `1.4.5` |
| tsc | `7.0.2` |
| nixpkgs (nix/pins.json) | `c6886d43ba48ee635b6fdd0959ce725b4d72efd2` |

Budget: the page engine at most 524288 bytes with brotli -q 11 (PG-32). The web package's own sizes are in vendor/web/MANIFEST.md.

| File | SHA-256 | Bytes | gzip -9 | brotli -q 11 |
|---|---|---|---|---|
| `js/editor.js` | `63e617867878f1bd6e672222730aa0925d5fc9c25976d8303371a37135164214` | 2882 | 1053 | 906 |
| `js/filler.js` | `daa5b461edeaebd27d9c8072f09f024729cafdc7b958802587f86f2f86afd076` | 3989 | 1248 | 1062 |
| `js/intents.js` | `dc074bf78a106454c7366592b3f44119525e5d26eaaed7bf425465ac51d2bc94` | 2292 | 913 | 765 |
| `js/main.js` | `12fb668ff450205f22cf5dad679dafc9ed277f510b0fa1937b7188c09740be97` | 18490 | 5231 | 4551 |
| `js/pretty.js` | `04409f429bf8bf9006e752ad89540782c8dd477c912ec6b30189101f96dcd363` | 1534 | 588 | 508 |
| `js/share.js` | `7de067a7574d6fc5189c3a606672184d0afc1908da16e7a1fc824e54580d2216` | 4466 | 1582 | 1403 |
| `js/tabs.js` | `4d0f2d8061aadb4a84cd3c0311bf8474863686679b8528f8d0352198236d9999` | 2064 | 819 | 698 |
| `wasm/manyui_playground.wasm` | `16bff98116fc414511ca524363fed35aceb6bedcfaf4c2cb556eff492f67269f` | 945456 | 282855 | 213617 |
