import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    name: "evals",
    include: ["tests/**/*.test.ts"],
  },
});
