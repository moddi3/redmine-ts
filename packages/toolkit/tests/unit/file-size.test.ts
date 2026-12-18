import { describe, expect, it } from "vite-plus/test";
import { humanLimit, humanSize, MAX_UPLOAD_BYTES } from "../../src/workflow/file-size.ts";

const KiB = 1024;
const MiB = 1024 * KiB;

describe("humanSize and humanLimit", () => {
  it.each([
    [MAX_UPLOAD_BYTES, "5.0 MB", "5.0 MB"],
    [MAX_UPLOAD_BYTES + 1, "5.1 MB", "5.0 MB"],
    [5_000_000, "4.8 MB", "4.7 MB"],
    [MiB - 1, "1024 KB", "1023 KB"],
    [1500, "2 KB", "1 KB"],
    [KiB, "1 KB", "1 KB"],
    [1000, "1000 bytes", "1000 bytes"],
  ])("formats %i bytes as the size %s and the limit %s", (bytes, size, limit) => {
    expect(humanSize(bytes)).toBe(size);
    expect(humanLimit(bytes)).toBe(limit);
  });

  it("states a limit at or under its bytes, and a size one byte over it above it", () => {
    const sweep = Array.from({ length: 5124 }, (_, index) => 1 + index * 4093);
    for (const limit of [1000, 1500, MiB - 1, MiB, 5_000_000, MAX_UPLOAD_BYTES, ...sweep]) {
      const [value, unit] = humanLimit(limit).split(" ");
      const factor = unit === "MB" ? MiB : unit === "KB" ? KiB : 1;
      expect(Number(value) * factor).toBeLessThanOrEqual(limit);
      expect(humanSize(limit + 1)).not.toBe(humanLimit(limit));
    }
  });
});
