#!/bin/sh
# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT
#
# Build the playground's page code (PG-30): the TypeScript sources in
# playground/ts/ to ES modules with Bun, one per source, into
# playground/js/, or into the directory given, as web's scripts/build-ts.sh
# builds its own; tsc type-checks them (strict) and emits nothing.
#
#   sh scripts/build-ts.sh [outdir]
#
# bun and tsc come from the environment (nix/shell.nix pins them), never
# from a package.json: nothing is installed into the repository. The output
# is the same bytes for the same bun: no timestamp, no source map, no
# absolute path.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

out=${1:-playground/js}
entries="main editor filler intents pretty raster share simulation tabs webterminal"

for tool in bun tsc; do
    if ! command -v "$tool" > /dev/null; then
        echo "build-ts.sh: $tool is not on PATH (nix-shell nix/shell.nix provides it)" >&2
        exit 1
    fi
done
echo "bun $(bun --version)"
echo "tsc $(tsc --version)"

# The sources are exactly the entries: a new module is added here, so that
# the manifest and the deploy list it.
actual=$(cd playground/ts && find . -type f | sed 's|^\./||' | LC_ALL=C sort)
expected=$(for entry in $entries; do echo "$entry.ts"; done | LC_ALL=C sort)
if [ "$actual" != "$expected" ]; then
    echo "build-ts.sh: playground/ts holds:" >&2
    printf '%s\n' "$actual" >&2
    exit 1
fi

# Type check first: strict, against the vendored component's declarations.
tsc -p tsconfig.json

command rm -rf "$out"
mkdir -p "$out"

# The modules, transpiled and not bundled: --no-bundle strips the types and
# keeps every import as written ("./filler.js", "../vendor/web/engine.js"),
# so the modules load unbundled in the browser, next to the vendored
# package. --root keeps the names flat (playground/js/main.js); no source
# map, so that nothing names the build directory; no minifying, so that a
# reader can see what the site serves.
set --
for entry in $entries; do
    set -- "$@" "playground/ts/$entry.ts"
done
bun build "$@" --no-bundle --root playground/ts --outdir "$out" \
    --target browser --format esm --sourcemap=none

# Exactly the expected files.
expected=$(for entry in $entries; do echo "$entry.js"; done | LC_ALL=C sort)
actual=$(cd "$out" && find . -type f | sed 's|^\./||' | LC_ALL=C sort)
if [ "$expected" != "$actual" ]; then
    echo "build-ts.sh: $out holds:" >&2
    printf '%s\n' "$actual" >&2
    exit 1
fi

# Bun keeps each source's /*! */ licence header (REUSE).
for entry in $entries; do
    if ! grep -q "SPDX-License-Identifier: MIT" "$out/$entry.js"; then
        echo "build-ts.sh: $out/$entry.js lost its licence header" >&2
        exit 1
    fi
done

# No build path in the output.
for path in "$root" "${HOME:-}"; do
    [ -n "$path" ] && [ "$path" != / ] || continue
    if grep -r -l -F -e "$path" "$out" > /dev/null; then
        echo "build-ts.sh: a build path is left in $out" >&2
        exit 1
    fi
done

# Loadable under script-src 'self' 'wasm-unsafe-eval' (PG-10): no eval, no
# Function constructor, and no import from another origin.
if grep -n -E '(^|[^A-Za-z0-9_$.])eval[[:space:]]*\(|new[[:space:]]+Function[[:space:]]*\(' "$out"/*.js; then
    echo "build-ts.sh: eval or new Function in the modules" >&2
    exit 1
fi
if grep -n -E 'from[[:space:]]*"(https?:)?//|import\([[:space:]]*"(https?:)?//' "$out"/*.js; then
    echo "build-ts.sh: an import from another origin" >&2
    exit 1
fi

echo "$out"
