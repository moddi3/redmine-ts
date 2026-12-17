import type {
  CreateIssueInput,
  GetIssueInclude,
  // @ts-expect-error hidden operations have no public input type
  GetIssuesByProjectInput,
  GetIssuesInput,
  GetIssuesWhere,
  Issue,
  UpdateIssueInput,
} from "../../src/index.ts";

export const where: GetIssuesWhere = { status_id: "open", cf_12: ["S1", "S2"] };
export const input: GetIssuesInput<"relations"> = { where, include: ["relations"] };
export const include: Array<GetIssueInclude> = ["journals"];
export const create: CreateIssueInput = { project_id: "web", subject: "Crash on save" };
export const update: UpdateIssueInput = { issue_id: 42, notes: "ack" };
export declare const issue: Issue;

type Lacks<T, K extends PropertyKey> = K extends keyof T ? false : true;
const lacks = <T, K extends PropertyKey>(proof: Lacks<T, K>) => proof;

export async function internals() {
  const sdk = await import("../../src/index.ts");
  // operation descriptors stay internal
  lacks<typeof sdk, "ops">(true);
  lacks<typeof sdk, "getIssue">(true);
  // the namespace table stays internal
  lacks<typeof sdk, "SLOTS">(true);
}

export type Hidden = GetIssuesByProjectInput;
