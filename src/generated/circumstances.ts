/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Source: colregs schema/circumstances.schema.json
 * Version: declared in package.json, resolved in package-lock.json
 * Regenerate with `npm run generate`; `npm run generate:check` fails the
 * build if this file and the pinned schema disagree.
 */

export type Other = (
  | {
      fact: unknown;
    }
  | {
      observed: unknown;
    }
) & {
  detected?: Detected | DetectedById;
  bearing_deg?: number;
  range_nm?: number;
  observed?: Observed;
};

/**
 * The input evaluate reads, the unified form beside the three operations: self, the other vessels, and the conditions of the water, at one instant. Self and every other are one vessel shape; which one is self is only where she sits. Straw man: the shape may change. Structure only -- every fact, kin:, geo:, hist:, act: and env: key is declared in data/facts.json, checked in the tests.
 */
export interface CircumstancesSchema {
  self?: Self;
  others?: Other[];
  conditions?: EnvRecord;
}
export interface Self {
  fact: FactRecord;
  detected?: DetectedById;
}
/**
 * What a consumer asserts about one vessel at one moment: the input evaluateSignals reads (ADR 0011 §2, ADR 0014). Structure only -- which fact keys exist and which values each takes is data/facts.json's, checked in the tests; see docs/adr/0006-json-schema-and-identifier-diff.md.
 */
export interface FactRecord {
  /**
   * This interface was referenced by `FactRecord`'s JSON-Schema definition
   * via the `patternProperty` "^fact:[a-z0-9_]+$".
   */
  [k: string]: string | number | boolean;
}
export interface DetectedById {
  [k: string]: Detected;
}
export interface Detected {
  visual?: boolean;
  sound?: boolean;
  radar?: boolean;
  ais?: boolean;
  vhf?: boolean;
  assumed?: boolean;
}
export interface Observed {
  lights?: string[];
  shapes?: string[];
  sounds?: string[];
}
export interface EnvRecord {
  /**
   * This interface was referenced by `EnvRecord`'s JSON-Schema definition
   * via the `patternProperty` "^env:[a-z0-9_]+$".
   */
  [k: string]:
    | string
    | number
    | boolean
    | null
    | {
        latitude: number;
        longitude: number;
      };
}
