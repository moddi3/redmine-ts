import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "oxlint-plugin",
    include: ["tests/**/*.test.ts"],
  },
});
