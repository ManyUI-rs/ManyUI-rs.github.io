# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT

# The playground's toolchain, pinned (PG-31), as web's nix/shell.nix pins
# its own, at the same nixpkgs revision (nix/pins.json, copied from web):
# rustc, cargo and lld for the page engine's .wasm, rustfmt and clippy for
# the gates, git for cargo's git fetches, bun and TypeScript (tsc) for the
# page code, python3 for the checks, gzip and brotli for the sizes in
# playground/MANIFEST.md, node and Chromium for the browser check
# (tests/playground-check.mjs). No flake: nixpkgs is fetched at the one revision
# of pins.json (bun 1.4.5, typescript 7.0.2, rustc 1.100.1).
#
#   nix-shell nix/shell.nix --run 'sh scripts/build-playground.sh'
#
# bun and tsc are build tools only: nothing of them is in the built files,
# which stay MIT (MUI-054).
{
  system ? builtins.currentSystem,
}:

let
  pins = builtins.fromJSON (builtins.readFile ./pins.json);
  pkgs =
    import
      (builtins.fetchTarball {
        inherit (pins.nixpkgs) url sha256;
      })
      {
        inherit system;
        config = { };
        overlays = [ ];
      };
in
pkgs.mkShell {
  packages = [
    pkgs.rustc
    pkgs.cargo
    pkgs.rustfmt
    pkgs.clippy
    pkgs.git
    pkgs.lld
    pkgs.bun
    pkgs.typescript
    pkgs.python3
    pkgs.gzip
    pkgs.brotli
    pkgs.nodejs
    pkgs.chromium
  ];
  # The .wasm is linked with lld's wasm-ld; the browser check finds
  # Chromium here.
  CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER = "wasm-ld";
  CHROME = "${pkgs.chromium}/bin/chromium";
}
