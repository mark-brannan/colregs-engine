// Reads the states of a counterexample from TLC's log: strings, numbers,
// booleans, model values, sets, records and functions, which is every kind
// of value the specs have. A set becomes an array; a record and a function
// become an object, a function's key {a, b} being "ab".

const TOKEN = /\s*("[^"]*"|\|->|:>|@@|[A-Za-z_]\w*|\d+|[[\]{}(),])/y;

function tokens(text: string): string[] {
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.trimEnd().length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) throw new Error(`cannot read TLC value at ${at}: ${text}`);
    out.push(m[1]);
  }
  return out;
}

export function parseValue(text: string): unknown {
  const t = tokens(text);
  let i = 0;
  const take = (want?: string): string => {
    const got = t[i++];
    if (got === undefined || (want !== undefined && got !== want))
      throw new Error(`expected ${want ?? 'a value'}, got ${got ?? 'the end'}: ${text}`);
    return got;
  };
  // Pairs `key <arrow> value`, split by `by`, up to `close`.
  const pairs = (arrow: string, by: string, close: string): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    do {
      const key = t[i] === '{' ? (value() as string[]).join('') : take();
      take(arrow);
      out[key] = value();
    } while (t[i] === by && take());
    take(close);
    return out;
  };
  const value = (): unknown => {
    const head = take();
    if (head === '[') return pairs('|->', ',', ']');
    if (head === '(') return pairs(':>', '@@', ')');
    if (head === '{') {
      const out: unknown[] = [];
      while (t[i] !== '}') {
        out.push(value());
        if (t[i] !== '}') take(',');
      }
      take('}');
      return out;
    }
    if (head === 'TRUE' || head === 'FALSE') return head === 'TRUE';
    if (/^\d/.test(head)) return Number(head);
    if (/^"/.test(head)) return head.slice(1, -1);
    if (/^[A-Za-z_]/.test(head)) return head;
    throw new Error(`unexpected ${head}: ${text}`);
  };
  const out = value();
  if (i !== t.length) throw new Error(`unread ${t.slice(i).join(' ')}: ${text}`);
  return out;
}

/** The states of the one counterexample in `log`, each a map from variable
 * to value. */
export function parseTrace(log: string): Record<string, unknown>[] {
  return [...log.matchAll(/^State \d+: .*\n((?:.+\n)+)/gm)].map(([, body]) =>
    Object.fromEntries(
      body
        .split(/^\/\\ /m)
        .filter((c) => c.trim())
        .map((c) => {
          const [, name, text] = /^(\w+) = ([\s\S]*)$/.exec(c) ?? [];
          if (!name) throw new Error(`cannot read TLC conjunct: ${c}`);
          return [name, parseValue(text)];
        }),
    ),
  );
}
