/**
 * GENERATED FILE — DO NOT EDIT.
 *
 * Source: colregs schema/rules.schema.json
 * Version: declared in package.json, resolved in package-lock.json
 * Regenerate with `npm run generate`; `npm run generate:check` fails the
 * build if this file and the pinned schema disagree.
 */

export type Jurisdiction = string;
/**
 * @minItems 1
 */
export type Images = string[];

/**
 * The language-neutral skeleton, a forest: one record per jurisdiction, each a root with its own path grammar or a delta over the resolved skeleton of the jurisdiction it inherits. Paragraph paths, rule or article numbers, jurisdictions and figures. No text -- the words live in data/text/ corpora (schema/corpus.schema.json); the edition each jurisdiction consolidates is declared in data/editions.json. Structure only -- see docs/adr/0006-json-schema-and-identifier-diff.md, docs/adr/0003-language-as-a-dimension.md, docs/adr/0013-corpus-files-with-editions.md and docs/adr/0020-skeleton-is-a-delta.md.
 */
export interface RulesData {
  note?: string;
  /**
   * Per-jurisdiction skeletons. A root states its grammar and every row; a delta (ADR 0020) states `inherits`, its own rows by path and its suppressed paths, and inherits everything else from the resolved skeleton it names. The tests resolve each delta and check its keys against its root's grammar, and that the `inherits` graph is acyclic.
   */
  skeletons: {
    /**
     * This interface was referenced by `undefined`'s JSON-Schema definition
     * via the `patternProperty` "^[a-z]+(/[a-z]+)*$".
     */
    [k: string]: ConventionRoot | ArticleRoot | Delta;
  };
}
export interface ConventionRoot {
  root: {
    grammar: 'convention';
  };
  note?: string;
  paragraphs: Paragraphs;
}
export interface Paragraphs {
  /**
   * This interface was referenced by `Paragraphs`'s JSON-Schema definition
   * via the `patternProperty` "^[0-9]+(\([a-z]\))?(\([ivx]+\))?$".
   */
  [k: string]: {
    path: string;
    rule: string;
    jurisdiction: Jurisdiction;
    images?: Images;
  };
}
export interface ArticleRoot {
  root: {
    grammar: 'article';
  };
  note?: string;
  paragraphs: ArticleParagraphs;
}
export interface ArticleParagraphs {
  /**
   * This interface was referenced by `ArticleParagraphs`'s JSON-Schema definition
   * via the `patternProperty` "^[0-9]{1,2}\.[0-9]{2}(bis|ter|quater)?((\([0-9]+\))?(\([a-z]\))?|\([IVX]+\)(\([0-9]+(bis)?\))?)$".
   */
  [k: string]: {
    path: string;
    chapter: string;
    article: string;
    jurisdiction: Jurisdiction;
    images?: Images;
  };
}
export interface Delta {
  inherits: Jurisdiction;
  note?: string;
  paragraphs: Paragraphs | ArticleParagraphs;
  suppressions: {
    path: {
      [k: string]: unknown;
    } & string;
    why: string;
  }[];
}
