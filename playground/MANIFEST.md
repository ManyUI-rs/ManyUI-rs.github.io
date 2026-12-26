<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The playground's built files

Built by scripts/build-playground.sh (PG-31), each built twice and compared. MIT; see ../LICENSE.

| Source | Revision |
|---|---|
| ManyUI-rs/manyui-rs.github.io | `75b08723bd6daf67b64859aa0d99ba824e5906be` |
| manyui-core, manyui-json, manyui-template (page engine) | `e0798cd3a236f9cae20b713a65850faeabaac010` |
| ManyUI-rs/web (vendor/web, unchanged) | `1c7fbb7294a706cf32f2f0a3898e16a772bb8185` |
| rustc | `rustc 1.100.1 (20ddd0171 2026-11-25) (built from a source tarball)` |
| bun | `1.4.5` |
| tsc | `7.0.2` |
| nixpkgs (nix/pins.json) | `c6886d43ba48ee635b6fdd0959ce725b4d72efd2` |

Budget: the page engine at most 524288 bytes with brotli -q 11 (PG-32). The web package's own sizes are in vendor/web/MANIFEST.md.

| File | SHA-256 | Bytes | gzip -9 | brotli -q 11 |
|---|---|---|---|---|
| `js/editor.js` | `8f7eba3044d926da0232ce43cd057151509c5a933fa9c95b086417f1e7810a15` | 2129 | 810 | 685 |
| `js/filler.js` | `37e3fcf0dcc95adb5ab685d40f586413721159d7ad479b9f8f463105276464ee` | 2852 | 1062 | 896 |
| `js/intents.js` | `4f0a3dafb86ed9e83cdc8864ece10a34565f60b2b20285ec5e6fb36413968448` | 2326 | 938 | 790 |
| `js/main.js` | `f64cdccde6173792ce033016417d2f1b5edbb8b8227b7bfd287dc4f0e66a77b2` | 11998 | 3649 | 3163 |
| `js/pretty.js` | `04409f429bf8bf9006e752ad89540782c8dd477c912ec6b30189101f96dcd363` | 1534 | 588 | 508 |
| `js/tabs.js` | `4d0f2d8061aadb4a84cd3c0311bf8474863686679b8528f8d0352198236d9999` | 2064 | 819 | 698 |
| `wasm/manyui_playground.wasm` | `55e11b2f15a1e900bbe0fb38f503a78898b892beb8709b3b06084ebab00c4047` | 713702 | 212386 | 164446 |
