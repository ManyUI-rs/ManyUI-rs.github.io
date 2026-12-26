<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The web component, vendored

This directory is the package `manyui-web-94bdf0e03108` of
[ManyUI-rs/web](https://github.com/ManyUI-rs/web), copied unchanged
(MUI-036):

- built from web main `94bdf0e031085821ceb45d19fa422716983f6728` (the
  merge of dark-scheme: light, dark and auto schemes, "inherit" by
  default), with manyui-core and manyui-json at
  `ebb59d91b0ab3d66ae9f3dfce0bd0bab42a13c24`, by web's
  `scripts/package.sh`;
- the same bytes as the directory `manyui-web-94bdf0e03108/` of web's
  `packages` branch (commit `5d98465`); its `MANIFEST.md` has the SHA-256
  `7003824b75955159728e1169a9e35108ed1131028abd1a4adb1db2da53932c7c`;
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
