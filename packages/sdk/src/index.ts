import type { Access, RedmineConfig } from "./core/config.ts";
import { ops } from "./generated/ops.ts";
import { SLOTS } from "./generated/slots.ts";
import type { LatestVersion, RedmineVersion } from "./generated/versions.ts";
import { createClient } from "./redmine.ts";
import type { Redmine } from "./redmine.ts";

export function createRedmine<
  const V extends RedmineVersion = LatestVersion,
  const A extends Access = "full",
>(config: RedmineConfig<V, A>): Redmine<V, A> {
  return createClient(config, { ops, slots: SLOTS });
}

export { ACCESS_MODES, isAtLeastAsStrict } from "./core/config.ts";
export type { ArrayFormat, Core, Extras, RawRequest, Redmine } from "./redmine.ts";
export type {
  Access,
  Auth,
  BearerSource,
  CallOptions,
  RedmineConfig,
  RetryPolicy,
  SdkEvent,
} from "./core/config.ts";
export { RedmineError } from "./core/errors.ts";
export { isApiPath } from "./core/wire.ts";
export type { ErrorKind, RedmineErrorData } from "./core/errors.ts";
export type { Cond, ListInput, Listing, Page } from "./core/listing.ts";
export { checkUploads } from "./core/files.ts";
export type {
  AttachmentFiles,
  BinarySource,
  Download,
  InlineUpload,
  UploadEntry,
  UploadRef,
} from "./core/files.ts";
export { journalsAfter } from "./core/journals.ts";
export type { Journal, JournalProof, JournalRefusal, JournalsAfter } from "./core/journals.ts";
export type { Included } from "./core/op.ts";
export { parseRedmineVersion } from "./core/version.ts";
export { VERSIONS } from "./generated/versions.ts";
export type { LatestVersion, RedmineVersion } from "./generated/versions.ts";
export type * from "./generated/schemas.ts";
export type * from "./generated/inputs.ts";
