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
_NO_SITUATION = {
    "kinematics": {},
    "geometry": {"directional": {}, "symmetric": {}},
    "history": {},
    "environment": {},
    "acts": {},
}
FACTS = {
    "modifiers": {},
    "numerics": {},
    "booleans": {},
    "enums": {},
    "derived": {},
    "situation": _NO_SITUATION,
    **_load("facts.json"),
}
LIGHTS = _load("lights.json")["lights"]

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


def provenance(categories):
    """What a reading of these categories read, and so what it does not cover."""
    return {
        "evaluated_categories": list(categories),
        "jurisdictions": list(
            dict.fromkeys(
                e["jurisdiction"] for e in APPLICABILITY["entries"] if category(e) in categories
            )
        ),
        "represented": [
            {key: p[key] for key in ("id", "jurisdiction", "cite", "category")}
            for p in APPLICABILITY["represented_paragraphs"]
        ],
        "known_omissions": [dict(o) for o in APPLICABILITY["known_omissions"]],
    }
