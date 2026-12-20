// Command-line flag parsing for run.ts, kept apart so a test can call it
// without starting a walk (run.ts runs at import).

/** A positive integer flag's value, or a thrown error naming the flag. */
export function parsePositiveIntFlag(name: string, raw: string | undefined): number {
  const n = raw !== undefined && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 1)
    throw new Error(`--${name} wants a positive integer, got '${raw}'`);
  return n;
}
