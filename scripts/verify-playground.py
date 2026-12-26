# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT
"""Check the playground's shipped files against their manifests (PG-31).

    python3 -I scripts/verify-playground.py [--allow-unbuilt]

- playground/vendor/web/: the web package, copied unchanged; every file its
  MANIFEST.md lists has that SHA-256, and the directory holds nothing else
  but MANIFEST.md, README.md and REUSE `.license` sidecars.
- playground/MANIFEST.md, written by scripts/build-playground.sh: every
  built file it lists has that SHA-256, playground/js/ and
  playground/wasm/ hold nothing it does not list but REUSE `.license`
  sidecars, and it lists both modules the page loads: the page engine and
  the raster module (PG-32). Until the build machine has built the
  playground, the manifest says so and lists nothing, or lists the files
  of an earlier build without a module added since: that fails, unless
  --allow-unbuilt, which the build itself passes before building.

The deploy workflow runs it before publishing, so that the site never
serves a file its manifest does not describe.
"""

import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PLAYGROUND = ROOT / "playground"
VENDOR = PLAYGROUND / "vendor" / "web"
ROW = re.compile(r"^\| `([^`]+)` \| `([0-9a-f]{64})` \|")
# The web package's own manifest lists each file's size before its SHA-256
# since manyui-web-f82c81c0c28d; earlier packages listed the SHA-256 first.
VENDOR_ROW = re.compile(r"^\| `([^`]+)` \| (?:[0-9]+ \| )?`([0-9a-f]{64})` \|")
NOT_BUILT = "Not built yet"
# The modules the page fetches: the page engine at start, the raster
# module when the Raster tab is first opened.
MODULES = ("wasm/manyui_playground.wasm", "wasm/manyui_playground_raster.wasm")


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def rows(manifest, row=ROW):
    """The (file, SHA-256) rows of a manifest's tables."""
    found = []
    for line in manifest.read_text(encoding="utf-8").splitlines():
        match = row.match(line)
        if match:
            found.append((match.group(1), match.group(2)))
    return found


def check(base, listed, problems):
    for name, expected in listed:
        path = base / name
        if ".." in pathlib.PurePosixPath(name).parts or not path.is_file():
            problems.append("missing: %s" % path.relative_to(ROOT))
        elif sha256(path) != expected:
            problems.append("SHA-256 differs: %s" % path.relative_to(ROOT))


def vendor(problems):
    manifest = VENDOR / "MANIFEST.md"
    if not manifest.is_file():
        problems.append("missing: playground/vendor/web/MANIFEST.md")
        return 0
    listed = rows(manifest, VENDOR_ROW)
    if not listed:
        problems.append("playground/vendor/web/MANIFEST.md lists no file")
    check(VENDOR, listed, problems)
    allowed = {name for name, _ in listed} | {"MANIFEST.md", "README.md"}
    # Subdirectories too: the package's instruments/ (MUI-056).
    for path in sorted(VENDOR.rglob("*")):
        if path.is_dir():
            continue
        name = path.relative_to(VENDOR).as_posix()
        if name in allowed:
            continue
        if name.endswith(".license") and name[: -len(".license")] in allowed:
            continue
        problems.append("not in the package's manifest: %s" % path.relative_to(ROOT))
    return len(listed)


def built(problems, allow_unbuilt):
    manifest = PLAYGROUND / "MANIFEST.md"
    if not manifest.is_file():
        problems.append("missing: playground/MANIFEST.md")
        return 0
    listed = rows(manifest)
    if not listed:
        if NOT_BUILT in manifest.read_text(encoding="utf-8") and allow_unbuilt:
            print("verify-playground.py: the playground is not built yet")
            return 0
        problems.append("playground/MANIFEST.md lists no built file (not built yet?)")
        return 0
    check(PLAYGROUND, listed, problems)
    names = {name for name, _ in listed}
    for module in MODULES:
        if module not in names:
            # Before a build, a module added since the last one is not
            # built yet.
            if allow_unbuilt:
                print("verify-playground.py: %s is not built yet" % module)
            else:
                problems.append("playground/MANIFEST.md does not list %s" % module)
        elif not (PLAYGROUND / (module + ".license")).is_file():
            problems.append("missing: playground/%s.license" % module)
    for directory in ("js", "wasm"):
        for path in sorted((PLAYGROUND / directory).rglob("*")):
            if not path.is_file():
                continue
            name = path.relative_to(PLAYGROUND).as_posix()
            if name in names:
                continue
            if name.endswith(".license") and name[: -len(".license")] in names:
                continue
            problems.append("not in playground/MANIFEST.md: playground/%s" % name)
    return len(listed)


def main():
    allow_unbuilt = "--allow-unbuilt" in sys.argv[1:]
    problems = []
    vendored = vendor(problems)
    own = built(problems, allow_unbuilt)
    if problems:
        print("verify-playground.py:\n  " + "\n  ".join(problems), file=sys.stderr)
        sys.exit(1)
    print("verify-playground.py: %d vendored and %d built files match" % (vendored, own))


if __name__ == "__main__":
    main()
