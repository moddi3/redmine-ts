import type { RedmineVersion } from "../generated/versions.ts";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Drives retries. Derived from the method (GET read, DELETE idempotent, others write) unless the overlay overrides it. */
export type Safety = "read" | "idempotent" | "write";

/** From the spec tag descriptions ("Status: Alpha"). */
export type Stability = "stable" | "alpha";

export interface FilterSpec {
  readonly ops: ReadonlyArray<string>;
  readonly words?: Readonly<Record<string, string>>;
  /**
   * Separator for a list under `=` and `!`. Absent means "|", which Redmine's short syntax splits on. A filter
   * that reads only its first value and splits that on commas (issue_id, parent_id, relations) sets ",".
   */
  readonly join?: ",";
  /** Redmine offers the filter only in a query scoped to one project and drops it from any other. */
  readonly scoped?: true;
}

export type QueryStyle = "scalar" | "csv" | "brackets" | "repeat";

export type RequestBody =
  | null
  | {
      readonly kind: "json";
      readonly envelope: string | null;
      readonly siblings: ReadonlyArray<string>;
      /** Fields Redmine ignores as `null` but clears as `""`: a `null` input value goes on the wire as `""`. */
      readonly clear?: ReadonlyArray<string>;
      readonly uploads?: string;
    }
  | { readonly kind: "binary"; readonly key: string }
  | { readonly kind: "value"; readonly key: string };

export type ResponseShape =
  | { readonly kind: "item"; readonly unwrap: string | null }
  | {
      readonly kind: "list";
      readonly items: string;
      readonly paged: boolean;
      readonly keyset?: { readonly param: string };
    }
  | { readonly kind: "empty" }
  | { readonly kind: "binary" };

declare const phantom: unique symbol;

export interface Op<Id extends string = string, In = unknown, Ret = unknown> {
  readonly id: Id;
  readonly method: HttpMethod;
  readonly path: string;
  readonly pathParams: ReadonlyArray<string>;
  readonly query: Readonly<Record<string, QueryStyle>>;
  readonly filters: Readonly<Record<string, FilterSpec>>;
  readonly customFieldFilters: boolean;
  readonly queryIdIgnores?: ReadonlyArray<string>;
  readonly body: RequestBody;
  /**
   * A client-only input key that takes a JournalProof: the update reads the issue's journals first and refuses
   * when they moved on. The client strips it before it plans the request, so it never reaches Redmine.
   */
  readonly journalProof?: string;
  readonly response: ResponseShape;
  readonly includes: ReadonlyArray<string>;
  readonly since: RedmineVersion;
  readonly until: RedmineVersion | null;
  readonly safety: Safety;
  readonly stability: Stability;
  readonly [phantom]?: { readonly in: In; readonly ret: Ret };
}

export type InputOf<O> = O extends Op<string, infer I, unknown> ? I : never;
export type ReturnOf<O> = O extends Op<string, infer _In, infer R> ? R : never;

export function uploadKey(op: { readonly body: RequestBody }): string | undefined {
  return op.body?.kind === "json" ? op.body.uploads : undefined;
}

export type SlotTable = Readonly<Record<string, Readonly<Record<string, Op>>>>;

/** `include` narrowing: the included properties become required on the result. */
export type Included<T, I extends string> = T & Required<Pick<T, Extract<I, keyof T>>>;
