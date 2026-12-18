import { describe, expect, it } from "vite-plus/test";
import { humanLimit, humanSize, MAX_UPLOAD_BYTES } from "../../src/workflow/file-size.ts";

const KiB = 1024;
const MiB = 1024 * KiB;

describe("humanSize and humanLimit", () => {
  it.each([
    ["the 5 MiB upload limit", MAX_UPLOAD_BYTES],
    ["the 1 MiB inline image limit", MiB],
    ["a configured limit of 5,000,000 bytes", 5_000_000],
    ["a configured limit of 1,500 bytes", 1500],
    ["a configured limit of 1,048,575 bytes", MiB - 1],
    ["a configured limit of 1,000 bytes", 1000],
    ["a configured limit of 1 byte", 1],
  ])("reads a size one byte over %s as more than the limit", (_, limit) => {
    expect(humanSize(limit + 1)).not.toBe(humanLimit(limit));
  });

  it.each([
    [MAX_UPLOAD_BYTES, "5.0 MB", "5.0 MB"],
    [MAX_UPLOAD_BYTES + 1, "5.1 MB", "5.0 MB"],
    [MiB, "1.0 MB", "1.0 MB"],
    [MiB + 1, "1.1 MB", "1.0 MB"],
    [5_000_000, "4.8 MB", "4.7 MB"],
    [MiB - 1, "1024 KB", "1023 KB"],
    [1500, "2 KB", "1 KB"],
    [KiB, "1 KB", "1 KB"],
    [1000, "1000 bytes", "1000 bytes"],
  ])("formats %i bytes as the size %s and the limit %s", (bytes, size, limit) => {
    expect(humanSize(bytes)).toBe(size);
    expect(humanLimit(bytes)).toBe(limit);
  });

  it("never states a limit above the bytes the server accepts", () => {
    for (let limit = 1; limit < 20 * MiB; limit += 4093) {
      const [value, unit] = humanLimit(limit).split(" ");
      const factor = unit === "MB" ? MiB : unit === "KB" ? KiB : 1;
      expect(Number(value) * factor).toBeLessThanOrEqual(limit);
      expect(humanSize(limit + 1)).not.toBe(humanLimit(limit));
    }
  });
});
