/** Redmine's default attachment size limit. */
export const MAX_UPLOAD_BYTES: number = 5 * 1024 * 1024;

/** A file's size, rounded up, so a size over a limit never reads as the limit. */
export function humanSize(size: number): string {
  return format(size, Math.ceil);
}

/** A limit, rounded down, so it never promises more than is accepted. */
export function humanLimit(limit: number): string {
  return format(limit, Math.floor);
}

function format(bytes: number, round: (value: number) => number): string {
  if (bytes >= 1024 * 1024) {
    return `${(round((bytes * 10) / 1024 / 1024) / 10).toFixed(1)} MB`;
  }
  return bytes >= 1024 ? `${round(bytes / 1024)} KB` : `${bytes} bytes`;
}
