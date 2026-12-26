#!/bin/sh
# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT
#
# Build the playground on the build machine (PG-30 to PG-32): the page
# engine's and the raster module's .wasm into playground/wasm/ and the
# page code into playground/js/, each built twice and compared byte for
# byte, then
# playground/MANIFEST.md with the source revisions, the toolchain, and each
# built file's SHA-256 and raw, gzip and brotli sizes.
#
#   nix-shell nix/shell.nix --run 'sh scripts/build-playground.sh'
#
# Run it from a checkout of a commit: it refuses uncommitted changes
# outside what it writes, and a bun or tsc other than the pinned ones.
# Build paths are remapped, so that the module names no directory or
# account of the machine that built it. The built files are then
# committed, and the deploy workflow publishes them as they are.
set -eu

# The pinned majors and minors (nix/pins.json gives bun 1.4.5 and
# TypeScript 7.0.2), as web's scripts/package.sh.
BUN_PIN=1.4
TSC_PIN=7.0
# The page engine's budget, compressed with brotli -q 11 (PG-32 sets
# 1.5 MiB for the raster module, the largest; this one is far smaller).
ENGINE_BUDGET=524288
# The raster module's budget, with its embedded fonts: PG-32's 1.5 MiB
# with brotli -q 11, so that it cannot grow silently. It was 1 MiB until
# step 4b measured 1,235,228 bytes, about 684 KB of them the six Noto
# fonts KMS draws with; the owner raised it rather than drop fonts.
RASTER_BUDGET=1572864
# The web terminal module's budget, with brotli -q 11: MUI-036's 512 KiB
# compressed for webterminal, which its package script checks with gzip.
WEBTERMINAL_BUDGET=524288

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

fail() {
    echo "build-playground.sh: $*" >&2
    exit 1
}

if [ -n "$(git status --porcelain --untracked-files=no -- . \
    ':(exclude)playground/MANIFEST.md' ':(exclude)playground/js' ':(exclude)playground/wasm')" ]; then
    fail "uncommitted changes; commit first"
fi
[ -f engine/Cargo.lock ] || fail "engine/Cargo.lock is missing: run (cd engine && cargo generate-lockfile) once, review it and commit it"
[ -f engine-raster/Cargo.lock ] || fail "engine-raster/Cargo.lock is missing: run (cd engine-raster && cargo generate-lockfile) once, review it and commit it"

for tool in bun tsc rustc cargo python3 gzip brotli; do
    command -v "$tool" > /dev/null || fail "$tool is not on PATH; run it in nix-shell nix/shell.nix"
done
bun_version=$(bun --version)
tsc_version=$(tsc --version | sed "s/^Version //")
case "$bun_version" in
    "$BUN_PIN".*) ;;
    *) fail "bun $bun_version, not the pinned $BUN_PIN.x; run it in nix-shell nix/shell.nix" ;;
esac
case "$tsc_version" in
    "$TSC_PIN".* | *" $TSC_PIN".*) ;;
    *) fail "tsc $tsc_version, not the pinned $TSC_PIN.x; run it in nix-shell nix/shell.nix" ;;
esac
nixpkgs=$(sed -n 's/.*"rev": *"\([0-9a-f]*\)".*/\1/p' nix/pins.json)

# The revisions: the site's commit, manyui-rs as engine/Cargo.toml pins it
# (the same for its three crates), the web package as its manifest gives
# it. The page shows them (PG-02): it must name the same ones.
site=$(git rev-parse HEAD)
manyui_rs=""
for crate in manyui-cli manyui-core manyui-json manyui-template; do
    rev=$(sed -n "s/^$crate = .*rev = \"\([0-9a-f]*\)\".*/\1/p" engine/Cargo.toml)
    [ -n "$rev" ] || fail "$crate is not pinned by revision in engine/Cargo.toml"
    [ -z "$manyui_rs" ] || [ "$rev" = "$manyui_rs" ] || fail "engine/Cargo.toml pins manyui-rs at two revisions"
    manyui_rs=$rev
done
# The raster module pins manyui-rs at the same revision, and manyui-raster
# at a revision whose own manyui-rs pin is that one: one manyui-core in its
# lock (PG-31).
for crate in manyui-core manyui-json; do
    rev=$(sed -n "s/^$crate = .*rev = \"\([0-9a-f]*\)\".*/\1/p" engine-raster/Cargo.toml)
    [ "$rev" = "$manyui_rs" ] || fail "engine-raster/Cargo.toml pins $crate at ${rev:-no revision}, not manyui-rs $manyui_rs"
done
manyui_raster=$(sed -n 's/^manyui-raster = .*rev = "\([0-9a-f]*\)".*/\1/p' engine-raster/Cargo.toml)
[ -n "$manyui_raster" ] || fail "manyui-raster is not pinned by revision in engine-raster/Cargo.toml"
[ "$(grep -c '^name = "manyui-core"$' engine-raster/Cargo.lock)" = 1 ] \
    || fail "engine-raster/Cargo.lock holds more than one manyui-core"
grep -q "manyui-raster/commit/$manyui_raster" playground/index.html \
    || fail "playground/index.html does not show manyui-raster $manyui_raster"
grep -q '"../wasm/manyui_playground_raster.wasm"' playground/ts/main.ts \
    || fail "main.ts does not load wasm/manyui_playground_raster.wasm"
web=$(sed -n 's/^| ManyUI-rs\/web | `\([0-9a-f]*\)` |$/\1/p' playground/vendor/web/MANIFEST.md)
[ -n "$web" ] || fail "playground/vendor/web/MANIFEST.md names no web revision"
grep -q "manyui-rs/commit/$manyui_rs" playground/index.html \
    || fail "playground/index.html does not show manyui-rs $manyui_rs"
# The gallery's revision (scripts/gallery.py): the pin, or a later commit
# that changes only fixtures and tests, which gallery.py check verifies.
gallery=$(sed -n 's/^GALLERY_REVISION = "\([0-9a-f]*\)"$/\1/p' scripts/gallery.py)
[ -n "$gallery" ] || gallery=$manyui_rs
grep -q "manyui-rs/commit/$gallery" playground/index.html \
    || fail "playground/index.html does not show the gallery's manyui-rs $gallery"
grep -q "web/commit/$web" playground/index.html \
    || fail "playground/index.html does not show web $web"
web_module=$(sed -n 's/^const WEB_PACKAGE = "\([^"]*\)";$/\1/p' playground/ts/main.ts)
[ -f "playground/vendor/web/$web_module" ] || fail "main.ts loads $web_module, which is not vendored"
# The web terminal package (step 4c): built by webterminal's
# scripts/package.sh with manyui-rs at the page engine's revision, so that
# a document decodes alike in every view, and copied in whole.
wt_manifest=playground/vendor/webterminal/MANIFEST.md
[ -f "$wt_manifest" ] \
    || fail "playground/vendor/webterminal/ holds no package: copy it in first (playground/vendor/webterminal/README.md)"
webterminal=$(sed -n 's/^| ManyUI-rs\/webterminal | `\([0-9a-f]*\)` |$/\1/p' "$wt_manifest")
[ -n "$webterminal" ] || fail "$wt_manifest names no webterminal revision"
wt_manyui_rs=$(sed -n 's/^| manyui-core, manyui-json, manyui-tui | `\([0-9a-f]*\)` |$/\1/p' "$wt_manifest")
[ "$wt_manyui_rs" = "$manyui_rs" ] \
    || fail "the web terminal package is built with manyui-rs ${wt_manyui_rs:-at no revision}, not $manyui_rs"
grep -q "webterminal/commit/$webterminal" playground/index.html \
    || fail "playground/index.html does not show webterminal $webterminal"
wt_module=$(sed -n 's/^const WEBTERMINAL_PACKAGE = "\([^"]*\)";$/\1/p' playground/ts/main.ts)
expected_wt="manyui_webterminal-$(printf %.12s "$webterminal")-core-$(printf %.12s "$manyui_rs").wasm"
[ "$wt_module" = "$expected_wt" ] \
    || fail "main.ts loads ${wt_module:-no web terminal module}, not the package's $expected_wt"
[ -f "playground/vendor/webterminal/$wt_module" ] || fail "main.ts loads $wt_module, which is not vendored"
[ -f "playground/vendor/webterminal/$wt_module.license" ] || fail "playground/vendor/webterminal/$wt_module has no .license sidecar"

# The vendored package and the gallery's index, before building.
python3 -I scripts/verify-playground.py --allow-unbuilt
python3 -I scripts/gallery.py check-index

work=$(mktemp -d)
trap 'command rm -rf "$work"' EXIT

cargo_home=${CARGO_HOME:-$HOME/.cargo}
export RUSTFLAGS="--remap-path-prefix=$cargo_home=/cargo --remap-path-prefix=$root=/src"
export CARGO_NET_GIT_FETCH_WITH_CLI=true

# The engines' native tests, the gallery's examples among them. The
# raster module builds into engine/target/raster (engine-raster/.cargo).
(cd engine && cargo test --locked)
(cd engine-raster && cargo test --locked)

# Each module, built twice from scratch for the target: the second build
# must give the same bytes (PG-31). Then no build path may be left in it,
# and it must import nothing and export the page's calls (PG-10).
#   module <crate directory> <target directory> <file name> <copy name> <export>…
module() {
    crate=$1 target=$2 file=$3 copy=$4
    shift 4
    built="$target/wasm32-unknown-unknown/release/$file"
    for pass in first second; do
        command rm -rf "$target/wasm32-unknown-unknown"
        (cd "$crate" && cargo build --locked --release --target wasm32-unknown-unknown)
        command cp -f "$built" "$work/$copy.$pass.wasm"
    done
    cmp -s "$work/$copy.first.wasm" "$work/$copy.second.wasm" || fail "two builds of $file differ"
    for path in "$root" "$cargo_home" "${HOME:-}"; do
        [ -n "$path" ] && [ "$path" != / ] || continue
        if grep -a -q -F -e "$path" "$work/$copy.first.wasm"; then
            fail "a build path is left in $file"
        fi
    done
    python3 -I - "$work/$copy.first.wasm" "$file" "$@" <<'EOF'
import sys

data = open(sys.argv[1], "rb").read()
module = sys.argv[2]
if data[:8] != b"\0asm\1\0\0\0":
    sys.exit("build-playground.sh: %s is not a WebAssembly module" % module)


def leb(at):
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 0x7F) << shift
        shift += 7
        if byte < 0x80:
            return value, at


def name(at):
    length, at = leb(at)
    return data[at : at + length].decode(), at + length


at, exports = 8, set()
while at < len(data):
    section = data[at]
    size, at = leb(at + 1)
    end = at + size
    if section == 2:
        count, _ = leb(at)
        if count:
            sys.exit("build-playground.sh: %s imports %d items" % (module, count))
    if section == 7:
        count, at = leb(at)
        for _ in range(count):
            export, at = name(at)
            at += 1
            _, at = leb(at)
            exports.add(export)
    at = end
needed = set(sys.argv[3:])
if not needed <= exports:
    sys.exit("build-playground.sh: %s lacks %s" % (module, ", ".join(sorted(needed - exports))))
EOF
}

# The page engine (engine/target) and the raster module, which builds into
# engine/target/raster (engine-raster/.cargo/config.toml).
module engine engine/target manyui_playground.wasm engine \
    memory playground_alloc playground_free playground_fill playground_parameters \
    playground_entry playground_lines playground_answer
module engine-raster engine/target/raster manyui_playground_raster.wasm raster \
    memory raster_alloc raster_free raster_draw raster_key raster_pointer raster_notices \
    raster_answer raster_pixels raster_pixels_len

# The page code, built twice.
sh scripts/build-ts.sh "$work/js"
sh scripts/build-ts.sh "$work/js-again"
diff -r "$work/js" "$work/js-again" > /dev/null || fail "two builds of the page code differ"

command rm -rf playground/js playground/wasm
mkdir -p playground/js playground/wasm
command cp -f "$work/engine.first.wasm" playground/wasm/manyui_playground.wasm
command cp -f "$work/raster.first.wasm" playground/wasm/manyui_playground_raster.wasm
# The .wasm files' REUSE sidecars, committed source files, written again.
for file in manyui_playground.wasm manyui_playground_raster.wasm; do
    printf '%s\n' "SPDX-FileCopyrightText: 2026 ManyUI-rs contributors" "SPDX-License-Identifier: MIT" \
        > "playground/wasm/$file.license"
done
command cp -f "$work/js/"*.js playground/js/

engine_br=$(brotli -c -q 11 playground/wasm/manyui_playground.wasm | wc -c | tr -d ' ')
[ "$engine_br" -le "$ENGINE_BUDGET" ] \
    || fail "the page engine is $engine_br bytes with brotli, over its budget of $ENGINE_BUDGET"
raster_br=$(brotli -c -q 11 playground/wasm/manyui_playground_raster.wasm | wc -c | tr -d ' ')
[ "$raster_br" -le "$RASTER_BUDGET" ] \
    || fail "the raster module is $raster_br bytes with brotli, over PG-32's budget of $RASTER_BUDGET"
wt_path="playground/vendor/webterminal/$wt_module"
wt_raw=$(wc -c < "$wt_path" | tr -d ' ')
wt_gz=$(gzip -9n < "$wt_path" | wc -c | tr -d ' ')
wt_br=$(brotli -c -q 11 "$wt_path" | wc -c | tr -d ' ')
[ "$wt_br" -le "$WEBTERMINAL_BUDGET" ] \
    || fail "the web terminal module is $wt_br bytes with brotli, over its budget of $WEBTERMINAL_BUDGET"

{
    echo "<!--"
    echo "SPDX-FileCopyrightText: 2026 ManyUI-rs contributors"
    echo "SPDX-License-Identifier: MIT"
    echo "-->"
    echo
    echo "# The playground's built files"
    echo
    echo "Built by scripts/build-playground.sh (PG-31), each built twice and compared. MIT; see ../LICENSE."
    echo
    echo "| Source | Revision |"
    echo "|---|---|"
    echo "| ManyUI-rs/manyui-rs.github.io | \`$site\` |"
    echo "| manyui-cli, manyui-core, manyui-json, manyui-template (page engine) | \`$manyui_rs\` |"
    raster_manyui_rs=$(sed -n 's/^manyui-core = .*rev = "\([0-9a-f]*\)".*/\1/p' engine-raster/Cargo.toml)
    echo "| manyui-core, manyui-json (raster module) | \`$raster_manyui_rs\` |"
    echo "| ManyUI-rs/manyui-raster (raster module, without its \`private\` feature) | \`$manyui_raster\` |"
    echo "| ManyUI-rs/web (vendor/web, unchanged) | \`$web\` |"
    echo "| ManyUI-rs/webterminal (vendor/webterminal, unchanged), with manyui-core, manyui-json, manyui-tui at \`$wt_manyui_rs\` | \`$webterminal\` |"
    echo "| rustc | \`$(rustc --version)\` |"
    echo "| bun | \`$bun_version\` |"
    echo "| tsc | \`$tsc_version\` |"
    echo "| nixpkgs (nix/pins.json) | \`$nixpkgs\` |"
    echo
    echo "Budgets, with brotli -q 11 (PG-32): the page engine at most $ENGINE_BUDGET bytes, now $engine_br; the raster module, with its embedded fonts, loaded when the Raster tab is first opened, at most $RASTER_BUDGET bytes, now $raster_br; the web terminal module (vendor/webterminal/$wt_module), loaded when the Web terminal tab is first opened, at most $WEBTERMINAL_BUDGET bytes, now $wt_br ($wt_raw raw, $wt_gz with gzip -9). The web and web terminal packages' own sizes and SHA-256 sums are in vendor/web/MANIFEST.md and vendor/webterminal/MANIFEST.md."
    echo
    echo "| File | SHA-256 | Bytes | gzip -9 | brotli -q 11 |"
    echo "|---|---|---|---|---|"
    for file in $(cd playground && find js wasm -type f ! -name '*.license' | LC_ALL=C sort); do
        path="playground/$file"
        sum=$(sha256sum "$path" | cut -d' ' -f1)
        raw=$(wc -c < "$path" | tr -d ' ')
        gz=$(gzip -9n < "$path" | wc -c | tr -d ' ')
        br=$(brotli -c -q 11 "$path" | wc -c | tr -d ' ')
        echo "| \`$file\` | \`$sum\` | $raw | $gz | $br |"
    done
} > playground/MANIFEST.md

python3 -I scripts/verify-playground.py
echo "playground/MANIFEST.md"
