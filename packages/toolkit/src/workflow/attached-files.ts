import type { Attachment } from "@redmine-ts/sdk";
import { z } from "zod";
import type { Client } from "../tools.ts";
import { DROPPED, filesAttached, withoutFailingTheWrite } from "./added-journal.ts";
import { AttachmentEntry } from "./attachment-entry.ts";

interface Files {
  attachments?: ReadonlyArray<Attachment> | undefined;
}

/**
 * The fields a news or wiki write with `uploads` returns about them, as issues_update does. `on` names the
 * record, and `skipped` adds what else leaves a file off it.
 */
export function attachedFiles(
  on: string,
  skipped = "",
): z.ZodObject<{
  attachments: z.ZodOptional<z.ZodArray<typeof AttachmentEntry>>;
  not_attached: z.ZodOptional<z.ZodArray<z.ZodInt>>;
  attachments_unread: z.ZodOptional<z.ZodString>;
}> {
  return z.object({
    attachments: z
      .array(AttachmentEntry)
      .optional()
      .describe(
        `With uploads: the files on ${on} after the write, one for each entry of uploads that is, in the order of uploads, each as issue_context lists it, with id for attachments_download. Redmine may change a filename, such as a:b.txt to a_b.txt.`,
      ),
    not_attached: z
      .array(z.int())
      .optional()
      .describe(
        `Indexes in uploads whose file is not on ${on} after the write. ${DROPPED} The file keeps its token, so send it again without filename and Redmine attaches it under the name it was uploaded with.${skipped ? ` ${skipped}` : ""} Absent when every file is on ${on}.`,
      ),
    attachments_unread: z
      .string()
      .optional()
      .describe(
        "With uploads, in place of attachments and not_attached: why the result cannot say which files the write attached.",
      ),
  });
}

/** Which of the attachment `ids` `record` holds, or, when it could not be read, why that is not known. */
export function uploadsResult(
  record: Files | undefined,
  ids: ReadonlyArray<number>,
  on: string,
): z.output<ReturnType<typeof attachedFiles>> {
  return record === undefined
    ? {
        attachments_unread: `The write was saved, but reading ${on} back failed, so it is not known which uploads were attached.`,
      }
    : filesAttached(record, ids);
}

/**
 * Sends `write`, which creates a news item titled `title` and answers with nothing, then returns the files on
 * the news items with that title created since. Only the new one can hold its uploads, since a token attaches
 * one file once, so their files together tell which uploads it attached. Undefined when a read fails or none is found.
 */
export async function createdNewsFiles(
  rm: Client,
  { project_id, title }: { project_id: number | string; title: string },
  write: () => Promise<void>,
): Promise<Files | undefined> {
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
