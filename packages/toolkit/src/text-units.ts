/** Offsets in a text, counted in UTF-16 code units as JavaScript's `length` counts them. */

export function longest(count: number, fits: (count: number) => boolean): number {
  let low = 0;
  let high = count + 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

export function partEnd(text: string, offset: number, end: number): number {
  const whole = isHigh(text, end - 1) && end > offset + 1 ? end - 1 : end;
  if (whole === offset || whole === text.length) {
    return whole;
  }
  const line = text.lastIndexOf("\n", whole - 1) + 1;
  return line > offset + (whole - offset) / 2 ? line : whole;
}

export function partStart(text: string, start: number): number {
  const whole = isLow(text, start) && isHigh(text, start - 1) ? start + 1 : start;
  if (whole === 0 || whole === text.length) {
    return whole;
  }
  const line = text.indexOf("\n", whole - 1) + 1;
  return line > 0 && line < whole + (text.length - whole) / 2 ? line : whole;
}

/** `at`, or one before it when `at` falls inside a surrogate pair. */
export function snap(text: string, at: number): number {
  return at > 0 && at < text.length && isHigh(text, at - 1) ? at - 1 : at;
}

export const isHigh = (text: string, at: number): boolean =>
  /[\uD800-\uDBFF]/.test(text.charAt(at));

export const isLow = (text: string, at: number): boolean => /[\uDC00-\uDFFF]/.test(text.charAt(at));
