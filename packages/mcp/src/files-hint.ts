export const SERVES_NO_FILES = "Over HTTP the server serves no local files.";

export function withFilesHint(
  tools: ReadonlySet<string>,
  none: string | undefined,
  hint: string,
): string | undefined {
  return none !== undefined && tools.has("attachments_save") ? `${none} ${hint}` : none;
}
