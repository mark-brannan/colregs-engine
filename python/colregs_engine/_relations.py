"""How applied entries bear on each other, the same in every reading."""

from functools import cache

from ._predicates import holds


def stated_modality(entry, facts):
    """The entry's own modality; a conditional one is settled by the facts."""
    modality = entry["modality"]
    if modality == "modality:conditional":
        branches = entry.get("modality_by", ())
        return next((b["modality"] for b in branches if holds(b["when"], facts)), modality)
    return modality


def overridden(applied, modalities, obligations, exempted=frozenset()):
    """The applied entries displaced by another's rel:overrides, each with the
    entry that does it. Only an entry whose modality is in `obligations`
    overrides, and a displaced or exempted one overrides nothing."""
    overrides = {
        id: [t for t in e.get("rel:overrides", ()) if t in applied and t not in exempted]
        for id, e in applied.items()
        if modalities[id] in obligations and id not in exempted
    }

    @cache
    def displaced_by(id):
        return next(
            (by for by, targets in overrides.items() if id in targets and not displaced_by(by)),
            None,
        )

    return [
        {"id": target, "by": by}
        for by, targets in overrides.items()
        for target in targets
        if displaced_by(target) == by
    ]
