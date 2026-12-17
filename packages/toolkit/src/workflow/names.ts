export const RANK = { sameWords: 0, wholeWords: 1, wordStarts: 2, partial: 3 } as const;
export type Rank = (typeof RANK)[keyof typeof RANK];

/** Letters that NFKD leaves whole, by the Latin letters they are spelled with. */
const FOLDS = new Map([
  ["ł", "l"],
  ["ø", "o"],
  ["ß", "ss"],
  ["ı", "i"],
  ["đ", "d"],
  ["ð", "d"],
  ["ħ", "h"],
  ["æ", "ae"],
  ["œ", "oe"],
  ["þ", "th"],
]);

export function nameWords(text: string): Array<string> {
  return (
    text
      // NFKD turns ´ into a space and an accent, so it becomes an apostrophe first.
      .replaceAll("´", "'")
      .normalize("NFKD")
      .replaceAll(/\p{M}/gu, "")
      .toLowerCase()
      .replaceAll(/[łøßıđðħæœþ]/gu, (letter) => FOLDS.get(letter) ?? letter)
      .replaceAll(/['‘’ʼ`]/gu, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word !== "")
  );
}

export function nameMatch(
  query: ReadonlyArray<string>,
  name: ReadonlyArray<string>,
): Rank | undefined {
  if (query.length === 0 || name.length === 0) {
    return undefined;
  }
  if (eachTakesADifferent(query, name, same)) {
    return query.length === name.length ? RANK.sameWords : RANK.wholeWords;
  }
  if (eachTakesADifferent(query, name, starts)) {
    return RANK.wordStarts;
  }
  if (!name.some((word) => word.length > 1)) {
    return undefined;
  }
  if (eachTakesADifferent(name, query, initial)) {
    return RANK.partial;
  }
  if (name.length === query.length && eachTakesADifferent(name, query, either)) {
    return RANK.partial;
  }
  return undefined;
}

function same(a: string, b: string): boolean {
  return a === b;
}

function starts(a: string, b: string): boolean {
  return b.startsWith(a);
}

function initial(b: string, a: string): boolean {
  return b === a || (b.length === 1 && a.startsWith(b));
}

function either(b: string, a: string): boolean {
  return initial(b, a) || b.startsWith(a);
}

function eachTakesADifferent(
  from: ReadonlyArray<string>,
  to: ReadonlyArray<string>,
  fits: (a: string, b: string) => boolean,
): boolean {
  if (from.length > to.length) {
    return false;
  }
  const holder: Array<string | undefined> = [];
  const take = (word: string, tried: Set<number>): boolean => {
    for (const [j, target] of to.entries()) {
      if (tried.has(j) || !fits(word, target)) {
        continue;
      }
      tried.add(j);
      const held = holder[j];
      if (held === undefined || take(held, tried)) {
        holder[j] = word;
        return true;
      }
    }
    return false;
  };
  return from.every((word) => take(word, new Set()));
}
