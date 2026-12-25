"""The signals reading: one vessel's facts -> the entries that apply -> the
relations between them -> every complete lawful display.

No display is selected: every alternative is returned (REQ-MODEL-8), ordered as
colregs docs/engine-notes.md item 8 has it. That file and ADR 0019 own the
composition choices made here.
"""

from dataclasses import dataclass
from functools import cache, cached_property, cmp_to_key
from itertools import combinations, product

from ._data import APPLICABILITY, VERSION, category, entries_in_force
from ._predicates import bounds, holds, importable

# The modalities that let an entry's rel:overrides fire.
_OBLIGATIONS = ("modality:shall", "modality:shall-if-practicable")


@dataclass(frozen=True, eq=False)
class _Component:
    """An entry taking part in the displays, with the modality it resolves to
    and, when another entry pulled it in, which."""

    entry: dict
    modality: str
    via: str | None = None

    @property
    def id(self):
        return self.entry["id"]

    @property
    def replaces(self):
        return self.entry.get("rel:in_lieu_of", ())

    @property
    def excludes(self):
        return self.entry.get("rel:excludes", ())


@dataclass(frozen=True)
class _Choice:
    """A redirect to one of several entries. Under a `may` carrier the choice
    is optional, and an option taken replaces the carrier's own signals."""

    carrier: str
    optional: bool
    options: tuple[_Component, ...]


@dataclass(frozen=True)
class _Concession:
    id: str
    bases: frozenset
    gates: dict


def read_signals(facts, jurisdiction):
    return _Reading(facts, jurisdiction).result()


class _Reading:
    def __init__(self, facts, jurisdiction):
        self.facts = facts
        self.entries = entries_in_force(jurisdiction)
        self.shifts = [
            s
            for s in APPLICABILITY["modality_shifts"]
            if s["jurisdiction"] in ("intl", jurisdiction) and holds(s["when"], facts)
        ]
        self.applied = {
            id: e
            for id, e in self.entries.items()
            if category(e) == "category:display" and holds(e["when"], facts)
        }
        self.modalities = {id: self._modality(e) for id, e in self.applied.items()}
        self.exempted, self.overridden = self._relieved()
        self.components, self.choices = self._compose()

    # Modality

    def _modality(self, entry):
        modality = entry["modality"]
        if modality == "modality:conditional":
            modality = next(
                (
                    branch["modality"]
                    for branch in entry.get("modality_by", ())
                    if holds(branch["when"], self.facts)
                ),
                modality,
            )
        return self._shifted(modality, entry)

    def _shifted(self, modality, entry):
        """The modality after the shifts in force (colregs ADR 0021). A shift
        reaches an entry whose signals are all of the kind it applies to."""
        for shift in self.shifts:
            if modality in shift["map"] and self._kinds(entry, set()) == {shift["applies_to"]}:
                modality = shift["map"][modality]
        return modality

    def _kinds(self, entry, visited):
        """The kinds of signal an entry carries, those it pulls in included."""
        if entry["id"] in visited:
            return set()
        visited.add(entry["id"])
        kinds = {kind for kind in ("lights", "shapes") if entry.get(kind)}
        for includes, one_of in self._redirects(entry):
            for id in (*includes, *one_of):
                if importable(self.entries[id], self.facts):
                    kinds |= self._kinds(self.entries[id], visited)
        return kinds

    def _redirects(self, entry):
        """Each redirect in force, as (ids pulled in, ids to choose one of)."""
        yield entry.get("rel:includes", ()), ()
        for redirect in entry.get("rel:conditional_includes", ()):
            if holds(redirect.get("when", {}), self.facts):
                yield redirect.get("rel:includes", ()), redirect.get("one_of", ())

    # Relations between applied entries

    def _relieved(self):
        """The applied entries exempted, and those overridden, each with the
        entry that does it. A displaced entry exempts nothing and an exempted
        one overrides nothing, so displacement is read first with no exemption,
        to find which exemptions fire, then again with those."""
        displaced = {o["id"] for o in self._overridden(frozenset())}
        exempted = [
            {"id": target, "by": id}
            for id, e in self.applied.items()
            if self.modalities[id] == "modality:exempt" and id not in displaced
            for target in e.get("rel:exempts", ())
            if target in self.applied
        ]
        return exempted, self._overridden({x["id"] for x in exempted})

    def _overridden(self, exempted):
        overrides = {
            id: [t for t in e.get("rel:overrides", ()) if t in self.applied and t not in exempted]
            for id, e in self.applied.items()
            if self.modalities[id] in _OBLIGATIONS and id not in exempted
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

    # Components

    def _compose(self):
        relieved = {x["id"] for x in self.exempted + self.overridden}
        active = [
            e
            for id, e in self.applied.items()
            if self.modalities[id] != "modality:exempt" and id not in relieved
        ]
        components = {e["id"]: _Component(e, self.modalities[e["id"]]) for e in active}
        choices = []

        def pull(id, via):
            """The component for `id`, None where the vessel has no use of it."""
            entry = self.entries[id]
            if id not in components and importable(entry, self.facts):
                self.modalities[id] = self._modality(entry)
                components[id] = _Component(entry, self.modalities[id], via)
            return components.get(id)

        for entry in active:
            carrier = entry["id"]
            for includes, one_of in self._redirects(entry):
                for id in includes:
                    pull(id, carrier)
                # An alternative that applies on its own facts settles the choice.
                if any(id in self.applied for id in one_of):
                    continue
                options = tuple(c for c in [pull(id, carrier) for id in one_of] if c)
                if options:
                    optional = self.modalities[carrier] == "modality:may"
                    choices.append(_Choice(carrier, optional, options))
        return components, choices

    @cached_property
    def _classified(self):
        """(required, alternatives, additions). An alternative is taken or left
        and so multiplies the displays; an addition is a lawful extra that
        bears on nothing else and is reported beside them."""
        options = {o.id for choice in self.choices for o in choice.options}
        carriers = {choice.carrier for choice in self.choices}
        excluded = {id for c in self.components.values() for id in c.excludes}
        required, alternatives, additions = [], [], []
        for id, c in self.components.items():
            if id in options:
                continue
            if id in carriers or c.modality == "modality:shall":
                required.append(c)
            elif any(r in self.components for r in c.replaces):
                alternatives.append(c)
            elif c.modality != "modality:may":
                required.append(c)
            elif (
                id in excluded
                or any(x in self.components for x in c.excludes)
                or any(i in self.applied for i in c.entry.get("rel:includes", ()))
            ):
                alternatives.append(c)
            else:
                additions.append(c)
        return required, alternatives, additions

    # Displays

    def _displays(self):
        required, alternatives, _ = self._classified
        picks = [(None, c) for c in alternatives] + [
            (*choice.options, None) if choice.optional else choice.options
            for choice in self.choices
        ]
        displays = {}
        # Reversed, so the first pick varies fastest and nothing taken comes first.
        for combination in product(*reversed(picks)):
            taken = combination[::-1]
            chosen = [c for c in taken[: len(alternatives)] if c]
            options = taken[len(alternatives) :]
            members = self._members(required, chosen, [o for o in options if o])
            if members is None:
                continue
            replaced_carriers = {
                choice.carrier
                for choice, option in zip(self.choices, options)
                if choice.optional and option
            }
            shown = [c for id, c in members.items() if id not in replaced_carriers]
            display = {
                "entries": sorted(members),
                "lights": [x for c in shown for x in self._signals(c, "lights")],
                "shapes": [x for c in shown for x in self._signals(c, "shapes")],
                "chosen": [c.id for c in (*chosen, *options) if c],
            }
            sources = sorted(x["source_entry"] for x in display["lights"] + display["shapes"])
            displays.setdefault((*display["entries"], None, *sources), display)
        return sorted(displays.values(), key=cmp_to_key(self._by_concession))

    def _members(self, required, chosen, options):
        """The components of one combination by id, None when it is not lawful."""
        # Alternatives that replace the same entry are alternatives to each other.
        if any(set(a.replaces) & set(b.replaces) for a, b in combinations(chosen, 2)):
            return None
        members = {c.id: c for c in (*required, *options)}
        for c in required:
            for id in c.replaces:
                members.pop(id, None)
        for c in chosen:
            for id in c.replaces:
                members.pop(id, None)
            members[c.id] = c
        replaced = {id for c in members.values() for id in c.replaces}
        excluded = {id for c in members.values() for id in c.excludes}
        if members.keys() & (replaced | excluded):
            return None
        if any(c.id not in members and c.id not in replaced for c in required):
            return None
        for c in members.values():
            # 25(c) is "in addition to" 25(a): it needs that light present.
            if c.modality == "modality:may" and not c.via:
                includes = c.entry.get("rel:includes", ())
                if any(id in self.applied and id not in members for id in includes):
                    return None
        return members

    def _signals(self, component, kind):
        via = {"via": component.via} if component.via else {}
        return [
            {
                "spec": dict(spec),
                "source_entry": component.id,
                **via,
                "modality": self._shifted(spec["modality"], component.entry)
                if "modality" in spec
                else component.modality,
            }
            for spec in component.entry.get(kind, ())
        ]

    # Order

    def _concessions(self, display):
        """The display's `may` entries offered in lieu of a base in play and
        gated on a number: 30(b) below 50 m, 23(d)(i) below 12 m."""
        found = []
        for id in display["entries"]:
            c = self.components[id]
            bases = frozenset(c.replaces) & self.components.keys()
            gates = {key: b for key, k in c.entry["when"].items() if (b := bounds(k))}
            if c.modality == "modality:may" and bases and gates:
                found.append(_Concession(id, bases, gates))
        return found

    def _by_concession(self, a, b):
        """Negative where `a` rests on the more specific concession."""

        def options_declined(display):
            return sum(
                choice.optional and not any(o.id in display["entries"] for o in choice.options)
                for choice in self.choices
            )

        if order := options_declined(b) - options_declined(a):
            return order
        ours, theirs = self._concessions(a), self._concessions(b)
        if order := len(theirs) - len(ours):
            return order
        for x, y in product(ours, theirs):
            if x.id == y.id or not x.bases & y.bases:
                continue
            if order := len(y.gates) - len(x.gates) or _tightness(y.gates, x.gates):
                return order
        return 0

    def result(self):
        _, _, additions = self._classified
        return {
            "colregs": {"version": VERSION, "source": "resolved"},
            "applied": list(self.applied),
            "exempted": self.exempted,
            "overridden": self.overridden,
            "displays": self._displays(),
            "optional_additions": [
                {
                    "id": c.id,
                    **({"via": c.via} if c.via else {}),
                    "lights": self._signals(c, "lights"),
                    "shapes": self._signals(c, "shapes"),
                    "cite": c.entry["cite"],
                }
                for c in additions
            ],
            "modalities": self.modalities,
            "categories": {id: category(self.entries[id]) for id in self.modalities},
            "provenance": _provenance(),
        }


def _tightness(a, b):
    """1 where `a` sets the tighter bound on some number both gate on and `b`
    on none, -1 for the reverse, 0 otherwise."""
    a_tighter = b_tighter = False
    for key in a.keys() & b.keys():
        # Signed so the greater limit is the tighter one, at either end.
        for sign, names in ((-1, ("lt", "lte")), (1, ("gt", "gte"))):
            limits = [
                next((sign * gate[key][n] for n in names if n in gate[key]), None)
                for gate in (a, b)
            ]
            if None not in limits:
                a_tighter |= limits[0] > limits[1]
                b_tighter |= limits[1] > limits[0]
    return a_tighter - b_tighter


def _provenance():
    """What was read, and so what the answer does not cover."""
    return {
        "evaluated_categories": ["category:display"],
        "jurisdictions": list(
            dict.fromkeys(
                e["jurisdiction"]
                for e in APPLICABILITY["entries"]
                if category(e) == "category:display"
            )
        ),
        "represented": [
            {key: p[key] for key in ("id", "jurisdiction", "cite", "category")}
            for p in APPLICABILITY["represented_paragraphs"]
        ],
        "known_omissions": [dict(o) for o in APPLICABILITY["known_omissions"]],
    }
