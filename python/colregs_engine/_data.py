"""The colregs release this package resolves, and the entries in force under
a jurisdiction of it."""

import json
from functools import cache

import colregs

VERSION = colregs.__version__


def _load(name):
    return json.loads((colregs.DATA / name).read_text(encoding="utf-8"))


# colregs' schemas require `entries` and `axes` alone; a release may omit the rest.
APPLICABILITY = {
    "suppressions": [],
    "modality_shifts": [],
    "represented_paragraphs": [],
    "known_omissions": [],
    **_load("applicability.json"),
}
FACTS = {"modifiers": {}, "numerics": {}, "booleans": {}, "enums": {}, **_load("facts.json")}

JURISDICTIONS = tuple(
    dict.fromkeys(
        record["jurisdiction"]
        for record in APPLICABILITY["entries"] + APPLICABILITY["suppressions"]
    )
)


def check_jurisdiction(jurisdiction):
    if jurisdiction not in JURISDICTIONS:
        raise ValueError(
            f"unknown jurisdiction {jurisdiction!r}; the data names: {', '.join(JURISDICTIONS)}."
        )


@cache
def entries_in_force(jurisdiction):
    """Entries by id, in data order: the jurisdiction's own, over the `intl`
    entries it does not suppress (colregs ADR 0018)."""
    suppressed = {
        s["suppresses"] for s in APPLICABILITY["suppressions"] if s["jurisdiction"] == jurisdiction
    }
    return {
        e["id"]: e
        for e in APPLICABILITY["entries"]
        if e["jurisdiction"] == jurisdiction
        or (e["jurisdiction"] == "intl" and e["id"] not in suppressed)
    }


def category(entry):
    return entry.get("category", "category:display")
