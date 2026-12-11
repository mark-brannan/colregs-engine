// The conformance runner's flag parsing (research/conformance/flags.ts).

import { describe, expect, it } from 'vitest';
import { parsePositiveIntFlag } from '../research/conformance/flags';

describe('parsePositiveIntFlag', () => {
  it('accepts a positive integer', () => {
    expect(parsePositiveIntFlag('sample', '250')).toBe(250);
    expect(parsePositiveIntFlag('sample', '1')).toBe(1);
  });

  it.each(['abc', '0', '-3', '1.5', '', '  ', undefined, 'Infinity'])(
    'rejects %j before any walk',
    (raw) => {
      expect(() => parsePositiveIntFlag('sample', raw)).toThrow(
        `--sample wants a positive integer, got '${raw}'`,
      );
    },
  );
});
