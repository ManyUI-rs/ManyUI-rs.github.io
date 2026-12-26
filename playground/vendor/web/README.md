<!--
SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
SPDX-License-Identifier: MIT
-->

# The web component, vendored

This directory is the package `manyui-web-1c7fbb7294a7` of
[ManyUI-rs/web](https://github.com/ManyUI-rs/web), copied unchanged
(MUI-036):

- built from web main `1c7fbb7294a706cf32f2f0a3898e16a772bb8185` (the
  merge of fix/resize-loop), with manyui-core and manyui-json at
  `ebb59d91b0ab3d66ae9f3dfce0bd0bab42a13c24`, by web's
  `scripts/package.sh`;
- the same bytes as the directory `manyui-web-1c7fbb7294a7/` of web's
  `packages` branch (commit `7800812`);
- every file checked against its `MANIFEST.md` by
  `python3 -I scripts/verify-playground.py`, which the deploy workflow
  runs too.

Only `engine.js`, `component.js`, `manyui-web.css` and the `.wasm` are
loaded by the playground; `app.js` and the declarations are kept so that
the directory stays the package its manifest describes.

To update it, copy another package's directory here whole, change
`WEB_PACKAGE` in `playground/ts/main.ts` and the revisions shown in
`playground/index.html`, and run the check.

The `.license` files are REUSE sidecars for the files that cannot hold a
comment, or that must stay byte for byte as built. Licence: MIT; see
[LICENSE](LICENSE).
