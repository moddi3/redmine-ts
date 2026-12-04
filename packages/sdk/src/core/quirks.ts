// Symptom-based response fixes. Never keyed by server version: patch releases regress and fix things
// (hours "8/1" in 6.0.1, fixed in 6.0.2), and the server does not report its version.

import type { JsonObject, JsonValue } from "./json.ts";
import { isRecord } from "./util.ts";

type Fix = (value: JsonValue) => JsonValue;

export const normalizeResponse: Fix = fields({
  time_entry: fields({ hours }),
  time_entries: each(fields({ hours })),
  issue: fields({
    // Notes that a script writes often share a second, and their ids follow Redmine's microsecond order.
    journals: oldestFirst(
      (first, last) =>
        (compare(time(first.created_on), time(last.created_on)) || compare(first.id, last.id)) > 0,
    ),
    // Redmine breaks ties by changeset id, which the API does not send.
    changesets: oldestFirst(
      (first, last) => compare(time(first.committed_on), time(last.committed_on)) > 0,
    ),
  }),
  // Redmine orders comments by created_on, which the API does not send. Id order is the order they were
  // posted in, and differs only for a comment whose date was set or changed in the database.
  news: fields({ comments: byId }),
});

function fields(fixes: Readonly<Record<string, Fix>>): Fix {
  return (value) => {
    if (!isRecord(value)) {
      return value;
    }
    let copy: JsonObject | undefined;
    for (const [key, fix] of Object.entries(fixes)) {
      const field = value[key];
      if (field === undefined || !Object.hasOwn(value, key)) {
        continue;
      }
      const fixed = fix(field);
      if (fixed !== field) {
        (copy ??= { ...value })[key] = fixed;
      }
    }
    return copy ?? value;
  };
}

function each(fix: Fix): Fix {
  return (value) => {
    if (!Array.isArray(value)) {
      return value;
    }
    const fixed = value.map(fix);
    return fixed.some((entry, i) => entry !== value[i]) ? fixed : value;
  };
}

/**
 * Redmine builds these lists oldest first and reverses the whole list for a user whose "Display
 * comments" preference is newest first. The REST API does not send that preference, so the order
 * comes from the list itself.
 */
function oldestFirst(later: (first: JsonObject, last: JsonObject) => boolean): Fix {
  return (value) => {
    if (!Array.isArray(value)) {
      return value;
    }
    const first = value[0];
    const last = value.at(-1);
    return isRecord(first) && isRecord(last) && later(first, last) ? value.toReversed() : value;
  };
}

function byId(value: JsonValue): JsonValue {
  if (!Array.isArray(value)) {
    return value;
  }
  const entries = value.flatMap((entry) =>
    isRecord(entry) && typeof entry.id === "number" ? [{ entry, id: entry.id }] : [],
  );
  if (entries.length !== value.length) {
    return value;
  }
  const sorted = entries.toSorted((a, b) => a.id - b.id).map(({ entry }) => entry);
  return sorted.every((entry, i) => entry === value[i]) ? value : sorted;
}

function compare(a: unknown, b: unknown): number {
  return typeof a === "number" && typeof b === "number" ? Math.sign(a - b) : 0;
}

function time(value: unknown): number | undefined {
  const ms = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(ms) ? undefined : ms;
}

const HOURS = /^\s*(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*$/;

function hours(value: JsonValue): JsonValue {
  if (typeof value !== "string") {
    return value;
  }
  const match = HOURS.exec(value);
  const numerator = Number(match?.[1]);
  const denominator = match?.[2] === undefined ? 1 : Number(match[2]);
  if (!match || denominator === 0) {
    return value;
  }
  return numerator / denominator;
}
