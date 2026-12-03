// One attached file as the workflow tools list it: issue_context in attachments, and issues_update for
// the files its uploads attached.

import type { Issue } from "@redmine-ts/sdk";
import { z } from "zod";

export const AttachmentEntry: z.ZodObject<{
  id: z.ZodInt;
  filename: z.ZodString;
  filesize: z.ZodInt;
  content_type: z.ZodNullable<z.ZodString>;
  description: z.ZodOptional<z.ZodString>;
}> = z.object({
  id: z.int(),
  filename: z.string(),
  filesize: z.int(),
  content_type: z.string().nullable(),
  description: z.string().optional(),
});

export type AttachmentEntry = z.output<typeof AttachmentEntry>;

export function attachmentEntry(file: NonNullable<Issue["attachments"]>[number]): AttachmentEntry {
  return {
    id: file.id,
    filename: file.filename,
    filesize: file.filesize,
    content_type: file.content_type,
    ...(file.description ? { description: file.description } : {}),
  };
}
