import { RedmineError } from "@redmine-ts/sdk";
import type { Client } from "../tools.ts";
import { attachedResult } from "./added-journal.ts";
import type { Added } from "./added-journal.ts";
import { filesAttached, withoutFailingTheWrite } from "../workflows/read-back.ts";
import type { WithFiles } from "../workflows/read-back.ts";

type UploadsResult = Omit<Added, "journal">;

export function uploadsResult(
  record: WithFiles | undefined,
  ids: ReadonlyArray<number | undefined>,
  name: string,
): UploadsResult {
  return record === undefined
    ? {
        attachments_unread: `The write was saved, but reading ${name} back failed, so it is not known which uploads were attached.`,
      }
    : attachedResult(filesAttached(record, ids));
}

/**
 * Redmine answers a news create with no id. A token attaches one file once, so only the new news can hold the
 * uploads. The files on every news created since with the same title show which uploads it attached.
 */
export async function createdNewsFiles(
  rm: Client,
  { project_id, title }: { project_id: number | string; title: string },
  ids: ReadonlyArray<number | undefined>,
  write: () => Promise<void>,
): Promise<UploadsResult> {
  const newest = await withoutFailingTheWrite(
    rm.news.listByProject({ project_id }).page({ limit: 1 }),
  );
  await write();
  if (newest === undefined) {
    return uploadsResult(undefined, ids, "the news");
  }
  const before = newest.items[0]?.id ?? 0;
  const page = await withoutFailingTheWrite(
    rm.news.listByProject({ project_id }).page({ limit: 25 }),
  );
  if (page === undefined) {
    return uploadsResult(undefined, ids, "the news");
  }
  const created = page.items.filter((news) => news.id > before && news.title === title);
  if (created.length === 0) {
    return {
      attachments_unread: `The news was saved, but no news titled "${title}" turned up after it, so it is not known which uploads were attached.`,
    };
  }
  const read = await withoutFailingTheWrite(
    Promise.all(created.map(({ id }) => rm.news.get({ news_id: id, include: ["attachments"] }))),
  );
  return uploadsResult(
    read && { attachments: read.flatMap((news) => news.attachments ?? []) },
    ids,
    "the news",
  );
}

/** Redmine writes to the page a redirected title points at, but answers a read of that title with 302. */
export async function pageFiles(
  rm: Client,
  page: { project_id: number | string; wiki_page_title: string },
): Promise<WithFiles> {
  try {
    return await rm.wiki.get({ ...page, include: ["attachments"] });
  } catch (error) {
    if (RedmineError.is(error, "moved") && error.data.page !== undefined) {
      return rm.wiki.get({ ...error.data.page, include: ["attachments"] });
    }
    throw error;
  }
}
