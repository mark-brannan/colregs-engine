// `colregs-engine/schema` — the colregs data shapes, as types.
//
// These are mirrors of colregs' data files, generated from its published
// JSON Schema (src/generated/, `npm run generate`). They move at the speed
// of the data, which is not the speed a package's public API is allowed to
// move at, so they live behind their own entry point: a consumer that only
// evaluates facts imports `colregs-engine` and is unaffected when colregs
// adds a relation; a consumer that reads applicability.json itself opts in
// here and accepts that exposure knowingly.
//
// Nothing here is hand-written. The named aliases below exist so the engine
// and its consumers can say `Entry` rather than
// `ApplicabilityData['entries'][number]`; each one resolves to a generated
// type, so a schema change still lands as a compile error.

import type { ApplicabilityData, LightsData, RulesData } from './generated/index.js';
import type { LightRef, ShapeRef, PredicateValue, When } from './generated/applicability.js';
import type { FactRecord as FixtureFactRecord } from './generated/applicability-fixtures.js';

/** Root type of each colregs data and fixture file. */
export type {
  ApplicabilityData,
  ApplicabilityFixtures,
  FactsData,
  GeometryData,
  ImagesData,
  LightsData,
  RulesData,
  SituationFixtures,
} from './generated/index.js';

/**
 * Per-schema namespaces, for the shapes with no alias below. Several schemas
 * define their own `When` and `PredicateValue`, so these cannot be flattened.
 */
export type {
  applicability,
  applicabilityFixtures,
  facts,
  geometry,
  images,
  lights,
  rules,
  situationFixtures,
} from './generated/index.js';

export type {
  ConditionalInclude,
  Modality,
  ModalityBy,
  RuleId,
  RuleIdList,
} from './generated/applicability.js';

/** colregs' fact vocabulary, as types. */
export type { FactKey, FactRecord, FactValues } from './generated/fact-record.js';

/** A value a fact record may carry — including a derived key outside
 * `data/facts.json`'s own vocabulary, such as `fact:rule18_class`. */
export type FactValue = FixtureFactRecord[string];

/** One entry of data/applicability.json: predicate -> lights, with modality. */
export type Entry = ApplicabilityData['entries'][number];

/**
 * What a norm reads and what it produces (colregs ADR 0005 §2). Absent on an
 * entry means `display`, so read it through the engine's own accessor rather
 * than off the entry.
 */
export type RuleCategory = NonNullable<Entry['category']>;

/**
 * A paragraph colregs records but no verb evaluates: Rule 2(a) `care` and
 * 2(b) `meta`, from `applicability.json`'s `represented_paragraphs`. The
 * `note` is dropped — an evaluation carries the identity, not the prose.
 */
export type RepresentedParagraph = Omit<
  NonNullable<ApplicabilityData['represented_paragraphs']>[number],
  'note'
>;

/**
 * A circumstance class the fact model does not represent in principle, from
 * `applicability.json`'s `known_omissions` registry: the rule it touches
 * (`cite`), what the rule says (`what`) and why the model cannot carry it
 * (`why`). A statement about the model's inputs, not about which Rule
 * applies.
 */
export type KnownOmission = NonNullable<ApplicabilityData['known_omissions']>[number];

/** A predicate: fact key -> constraint. Every key must match (AND). */
export type Predicate = When;

/** One constraint within a predicate. */
export type Constraint = PredicateValue;

/** The numeric-gate arm of a constraint (`{ gte: 50 }`, `{ lt: 7 }`, …). */
export type NumericConstraint = Exclude<PredicateValue, string | boolean | string[]>;

/** One light as an entry's `lights` clause references it. */
export type LightSpec = LightRef;

/** One day shape as an entry's `shapes` clause references it. */
export type ShapeSpec = ShapeRef;

/** One light definition from data/lights.json. */
export type LightDef = LightsData['lights'][string];

/** A light's horizontal arc of visibility. */
export type Arc = NonNullable<LightDef['arc']>;

/** One paragraph from data/rules.json: a convention row (`rule`) or an
 * article row (`chapter`, `article`), by its skeleton's root grammar. */
export type Paragraph = RulesData['skeletons'][string]['paragraphs'][string];

/** The engine interface colregs owns (ADR 0014, data/operations.json).
 * `colregs-engine` itself is checked against this in src/index.ts. */
export type { ColregsEngine } from './generated/colregs-engine.js';
