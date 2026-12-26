# SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
# SPDX-License-Identifier: MIT
"""The playground's gallery (MUI-067, PG-20 to PG-22).

The gallery's templates and values are manyui-template's test fixtures,
copied unchanged from a manyui-rs revision (PG-21), so that no example on
the site can stop working without a test failing there.

That revision is GALLERY_REVISION below. It is the one engine/Cargo.toml
pins, or a later one that changes only fixtures and tests: sync and check
then fail unless the pinned revision is its ancestor and no file the page
engine builds from differs between the two (Cargo.toml, Cargo.lock, and
crates/ but for crates/manyui-template/tests/), so that the examples fill
with the engine's code exactly as in their own tests. A gallery change
thus needs no new pin for the engine, the raster module and the web
terminal package, which share one manyui-rs revision.

    python3 -I scripts/gallery.py sync  --source <manyui-rs clone>
    python3 -I scripts/gallery.py check --source <manyui-rs clone>
    python3 -I scripts/gallery.py check-index

sync copies every file of crates/manyui-template/tests/fixtures/gallery at
the gallery's revision into playground/gallery/, removes any other, and
writes playground/gallery/index.json from the `# description:` lines.
check fails if a copy differs from the source at that revision, if a file
is missing or extra, or if the index is not the one sync writes.
check-index, which needs no clone, fails if the index is not the one the
copies give (the deploy workflow runs it).

The clone must hold both commits (git fetch first); its working tree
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
# The manyui-rs revision the gallery is copied from: the engine's pin, or
# a later commit that changes only fixtures and tests (see above). None
# stands for the engine's pin.
GALLERY_REVISION = "53ff57ddbb7566fd45acb663f38cfc25c3101151"
# Paths of manyui-rs whose change between the engine's pin and
# GALLERY_REVISION would make the examples fill with other code than the
# engine's: the workspace's manifest and lock, and the crates, but for
# manyui-template's tests.
ENGINE_PATHS = ("Cargo.toml", "Cargo.lock", "crates/")
TESTS = "crates/manyui-template/tests/"
# The examples whose page acts as a simulated host (MUI-067, simulated
# hosts), by template: the name of the page's simulation
# (playground/ts/simulation.ts), given to the template's values and each
# of their variants.
SIMULATIONS = {"packml": "packml"}
# Labels the page shows instead of the one made from the file's name.
LABELS = {"packml": "PackML"}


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


def gallery_revision():
    """The manyui-rs revision the gallery is copied from."""
    return GALLERY_REVISION or pinned_revision()


def has_commit(source, revision):
    return subprocess.run(
        ["git", "-C", str(source), "cat-file", "-e", revision + "^{commit}"],
        capture_output=True,
        check=False,
    ).returncode == 0


def check_same_engine(source, pinned, revision):
    """Fail unless `revision` is `pinned` or a descendant of it that leaves
    every file the page engine builds from unchanged."""
    if revision == pinned:
        return
    for commit in (pinned, revision):
        if not has_commit(source, commit):
            fail("%s does not hold %s; fetch it first" % (source, commit))
    if subprocess.run(
        ["git", "-C", str(source), "merge-base", "--is-ancestor", pinned, revision],
        capture_output=True,
        check=False,
    ).returncode != 0:
        fail("the gallery's revision %s does not descend from the engine's pin %s"
             % (revision[:12], pinned[:12]))
    changed = git(source, "diff", "--name-only", "-z", pinned, revision).decode("utf-8")
    engine = sorted(
        path
        for path in changed.split("\0")
        if path
        and any(path == p or (p.endswith("/") and path.startswith(p)) for p in ENGINE_PATHS)
        and not path.startswith(TESTS)
    )
    if engine:
        fail("between the engine's pin %s and the gallery's revision %s, files the page "
             "engine builds from changed; move the pin instead:\n  %s"
             % (pinned[:12], revision[:12], "\n  ".join(engine)))


def git(source, *args):
    result = subprocess.run(
        ["git", "-C", str(source), *args], capture_output=True, check=False
    )
    if result.returncode != 0:
        fail("git %s: %s" % (" ".join(args), result.stderr.decode(errors="replace").strip()))
    return result.stdout


def source_files(source, revision):
    """The fixtures at `revision`, by name: their bytes."""
    if not has_commit(source, revision):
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
    return LABELS.get(stem) or stem.replace("-", " ").capitalize()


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
        simulated = {"simulation": SIMULATIONS[stem]} if stem in SIMULATIONS else {}
        examples.append(
            {
                "id": stem,
                "label": label(stem),
                "description": description(files[stem + ".toml"].decode("utf-8"), stem + ".toml"),
                "template": stem + ".toml",
                "values": values,
                **simulated,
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
                    **simulated,
                }
            )
    unknown = sorted(set(SIMULATIONS) - set(templates))
    if unknown:
        fail("simulations for no template: " + ", ".join(unknown))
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
    revision = gallery_revision()
    check_same_engine(source, pinned_revision(), revision)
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
    revision = gallery_revision()
    check_same_engine(source, pinned_revision(), revision)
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
    revision = gallery_revision()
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
