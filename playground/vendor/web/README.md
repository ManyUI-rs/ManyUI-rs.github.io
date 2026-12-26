<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The web component, vendored

This directory is the package `manyui-web-bfb52ab25476` of
[ManyUI-rs/web](https://github.com/ManyUI-rs/web), copied unchanged
(MUI-036):

- built from web main `bfb52ab254764790745b701a559acc3368c14c56` (the
  merge of instrument-updates: an instrument drawn again when its traits
  change, and a stack light wide enough for its labels), with manyui-core and manyui-json at
  `ebb59d91b0ab3d66ae9f3dfce0bd0bab42a13c24`, by web's
  `scripts/package.sh`;
- the same bytes as the directory `manyui-web-bfb52ab25476/` of web's
  `packages` branch (commit `24e0f27`); its `MANIFEST.md` has the SHA-256
  `56a37c4d7df7ed45bab99dabca3a45c97ef9be96c6119327e47c4fb943cbc5df`;
- every file checked against its `MANIFEST.md` by
  `python3 -I scripts/verify-playground.py`, which the deploy workflow
  runs too.

Only `engine.js`, `component.js`, `instruments.js`, `manyui-web.css`,
the `.wasm` and `instruments/`'s `index.js`, `index.css` and
`contract.json` are loaded by the playground; `app.js` and the declarations are kept so that
the directory stays the package its manifest describes.

To update it, copy another package's directory here whole, change
`WEB_PACKAGE` in `playground/ts/main.ts` and the revisions shown in
`playground/index.html`, and run the check.

The `.license` files are REUSE sidecars for the files that cannot hold a
comment, or that must stay byte for byte as built. Licence: MIT; see
[LICENSE](LICENSE). `instruments/` is anywidget-instruments-industrial
and anywidget-instruments, under the BSD 3-Clause License
([instruments/LICENSE](instruments/LICENSE),
[instruments/LICENSE.anywidget-instruments](instruments/LICENSE.anywidget-instruments),
[instruments/NOTICE](instruments/NOTICE)), not part of ManyUI-rs.
