import type { Client } from "../tools.ts";
import { filesAttached, withoutFailingTheWrite } from "./added-journal.ts";
import type { Added, WithFiles } from "./added-journal.ts";

export function uploadsResult(
  record: WithFiles | undefined,
  ids: ReadonlyArray<number>,
  name: string,
): Omit<Added, "journal"> {
  return record === undefined
    ? {
        attachments_unread: `The write was saved, but reading ${name} back failed, so it is not known which uploads were attached.`,
      }
    : filesAttached(record, ids);
}

/**
 * Redmine answers a news create with no id. A token attaches one file once, so only the new news can hold the
 * uploads. The files on every news created since with the same title show which uploads it attached.
 */
export async function createdNewsFiles(
  rm: Client,
  { project_id, title }: { project_id: number | string; title: string },
  write: () => Promise<void>,
): Promise<WithFiles | undefined> {
  const newest = await withoutFailingTheWrite(
    rm.news.listByProject({ project_id }).page({ limit: 1 }),
  );
  await write();
  if (newest === undefined) {
    return undefined;
  }
  const before = newest.items[0]?.id ?? 0;
  const page = await withoutFailingTheWrite(
    rm.news.listByProject({ project_id }).page({ limit: 25 }),
  );
  const created = page?.items.filter((news) => news.id > before && news.title === title) ?? [];
  if (created.length === 0) {
    return undefined;
  }
  const read = await withoutFailingTheWrite(
    Promise.all(created.map(({ id }) => rm.news.get({ news_id: id, include: ["attachments"] }))),
  );
  return read && { attachments: read.flatMap((news) => news.attachments ?? []) };
}
