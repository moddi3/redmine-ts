/** Redmine's default attachment size limit. */
export const MAX_UPLOAD_BYTES: number = 5 * 1024 * 1024;

export function humanSize(size: number): string {
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(size / 1024)} KB`;
}
