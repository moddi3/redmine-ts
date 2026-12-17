import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "evals",
    include: ["tests/**/*.test.ts"],
    // CI tests before it builds, so read the SDK from source.
    alias: [
      {
        find: /^@redmine-ts\/sdk$/,
        replacement: fileURLToPath(new URL("../sdk/src/index.ts", import.meta.url)),
      },
    ],
  },
});
