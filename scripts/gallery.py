# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT
"""The playground's gallery (MUI-067, PG-20 to PG-22).

The gallery's templates and values are manyui-template's test fixtures,
copied unchanged from the revision engine/Cargo.toml pins (PG-21), so that
no example on the site can stop working without a test failing there.

    python3 -I scripts/gallery.py sync  --source <manyui-rs clone>
    python3 -I scripts/gallery.py check --source <manyui-rs clone>
    python3 -I scripts/gallery.py check-index

sync copies every file of crates/manyui-template/tests/fixtures/gallery at
the pinned revision into playground/gallery/, removes any other, and
writes playground/gallery/index.json from the `# description:` lines.
check fails if a copy differs from the source at that revision, if a file
is missing or extra, or if the index is not the one sync writes.
check-index, which needs no clone, fails if the index is not the one the
copies give (the deploy workflow runs it).

The clone must hold the pinned commit (git fetch first); its working tree
is never read, only its objects, so a checkout of another branch is fine.
"""

import argparse
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CARGO = ROOT / "engine" / "Cargo.toml"
GALLERY = ROOT / "playground" / "gallery"
FIXTURES = "crates/manyui-template/tests/fixtures/gallery"
REPOSITORY = "ManyUI-rs/manyui-rs"
INDEX = "index.json"
# Files of the gallery directory that are the site's own, not copies.
OWN = {INDEX, INDEX + ".license"}
VALUES = ".values.toml"
FORMAT = "manyui-playground-gallery/1"


def fail(message):
    print("gallery.py: " + message, file=sys.stderr)
    sys.exit(1)


def pinned_revision():
    """The manyui-template revision of engine/Cargo.toml."""
    text = CARGO.read_text(encoding="utf-8")
    match = re.search(r'^manyui-template = \{[^}]*rev = "([0-9a-f]{40})"', text, re.M)
    if not match:
        fail("engine/Cargo.toml pins no manyui-template revision")
    return match.group(1)


def git(source, *args):
    result = subprocess.run(
        ["git", "-C", str(source), *args], capture_output=True, check=False
    )
    if result.returncode != 0:
        fail("git %s: %s" % (" ".join(args), result.stderr.decode(errors="replace").strip()))
    return result.stdout


def source_files(source, revision):
    """The fixtures at `revision`, by name: their bytes."""
    if subprocess.run(
        ["git", "-C", str(source), "cat-file", "-e", revision + "^{commit}"],
        capture_output=True,
        check=False,
    ).returncode != 0:
        fail("%s does not hold %s; fetch it first" % (source, revision))
    listing = git(source, "ls-tree", "-r", "--name-only", "-z", revision, "--", FIXTURES)
    files = {}
    for path in listing.decode("utf-8").split("\0"):
        if not path:
            continue
        name = path[len(FIXTURES) + 1 :]
        if "/" in name:
            fail("unexpected subdirectory in the fixtures: " + path)
        files[name] = git(source, "cat-file", "blob", "%s:%s" % (revision, path))
    if not files:
        fail("no fixtures at %s:%s" % (revision, FIXTURES))
    return files


def description(text, name):
    """The `# description:` line among the comments before the first key,
    as manyui-template's tests/gallery.rs reads it."""
    for line in text.splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            break
        if line.startswith("# description:"):
            found = line[len("# description:") :].strip()
            if found:
                return found
    fail(name + " has no `# description:` line")


def label(stem):
    return stem.replace("-", " ").capitalize()


def variant_label(variant):
    return variant.upper() if len(variant) <= 3 else variant.replace("-", " ")


def index(files, revision):
    """The index the page lists: one entry per template with its values,
    then one per variant of its values, each with its description."""
    names = set(files)
    templates = sorted(
        name[: -len(".toml")]
        for name in names
        if name.endswith(".toml") and not name.endswith(VALUES)
    )
    examples = []
    for stem in templates:
        values = stem + VALUES
        if values not in names:
            fail(stem + ".toml has no " + values)
        examples.append(
            {
                "id": stem,
                "label": label(stem),
                "description": description(files[stem + ".toml"].decode("utf-8"), stem + ".toml"),
                "template": stem + ".toml",
                "values": values,
            }
        )
        prefix = stem + "."
        variants = sorted(
            name
            for name in names
            if name.startswith(prefix) and name.endswith(VALUES) and name != values
        )
        for name in variants:
            variant = name[len(prefix) : -len(VALUES)]
            if not variant or "." in variant:
                continue
            examples.append(
                {
                    "id": stem + "." + variant,
                    "label": "%s (%s variant)" % (label(stem), variant_label(variant)),
                    "description": description(files[name].decode("utf-8"), name),
                    "template": stem + ".toml",
                    "values": name,
                }
            )
    listed = {e["template"] for e in examples} | {e["values"] for e in examples}
    unlisted = sorted(n for n in names if n not in listed)
    if unlisted:
        fail("files no example uses: " + ", ".join(unlisted))
    document = {
        "format": FORMAT,
        "source": {"repository": REPOSITORY, "revision": revision, "path": FIXTURES},
        "examples": examples,
    }
    return (json.dumps(document, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def copies():
    """The gallery's copies, by name: their bytes (the site's own files
    left out)."""
    if not GALLERY.is_dir():
        return {}
    return {
        path.name: path.read_bytes()
        for path in sorted(GALLERY.iterdir())
        if path.is_file() and path.name not in OWN
    }


def sync(source):
    revision = pinned_revision()
    files = source_files(source, revision)
    built = index(files, revision)
    GALLERY.mkdir(parents=True, exist_ok=True)
    for name in copies():
        if name not in files:
            (GALLERY / name).unlink()
    for name, data in sorted(files.items()):
        (GALLERY / name).write_bytes(data)
    (GALLERY / INDEX).write_bytes(built)
    print("gallery.py: %d files from %s at %s" % (len(files), REPOSITORY, revision[:12]))


def check(source):
    revision = pinned_revision()
    files = source_files(source, revision)
    have = copies()
    problems = []
    for name in sorted(set(files) | set(have)):
        if name not in have:
            problems.append("missing: " + name)
        elif name not in files:
            problems.append("not in the fixtures: " + name)
        elif have[name] != files[name]:
            problems.append("differs from the fixture: " + name)
    index_path = GALLERY / INDEX
    if not index_path.is_file() or index_path.read_bytes() != index(files, revision):
        problems.append("index.json is not the one sync writes")
    if problems:
        fail("the gallery is not manyui-template's fixtures at %s:\n  %s"
             % (revision[:12], "\n  ".join(problems)))
    print("gallery.py: %d files match %s at %s" % (len(files), REPOSITORY, revision[:12]))


def check_index():
    revision = pinned_revision()
    have = copies()
    if not have:
        fail("playground/gallery holds no example")
    index_path = GALLERY / INDEX
    if not index_path.is_file() or index_path.read_bytes() != index(have, revision):
        fail("index.json is not the one the copies give; run sync")
    print("gallery.py: the index lists the %d files" % len(have))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("command", choices=["sync", "check", "check-index"])
    parser.add_argument("--source", type=pathlib.Path, help="a clone of manyui-rs")
    args = parser.parse_args()
    if args.command == "check-index":
        check_index()
        return
    if args.source is None:
        fail(args.command + " needs --source <manyui-rs clone>")
    if args.command == "sync":
        sync(args.source)
    else:
        check(args.source)


if __name__ == "__main__":
    main()
