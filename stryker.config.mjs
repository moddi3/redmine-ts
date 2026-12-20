// Each floor is the module's mutation score on the run that set it, rounded down.
const modules = {
  "text-range": {
    // Leaves out withTextField (lines 179-205): its instrumented computed-key destructuring throws "rest is not defined".
    mutate: [
      "packages/toolkit/src/text-range.ts:1-178",
      "packages/toolkit/src/text-range.ts:206-236",
    ],
    break: 92,
  },
  "text-units": { mutate: ["packages/toolkit/src/workflows/text-units.ts"], break: 80 },
  "result-budget": { mutate: ["packages/toolkit/src/result-budget.ts"], break: 92 },
  "api-keys": { mutate: ["packages/toolkit/src/api-keys.ts"], break: 78 },
  listing: { mutate: ["packages/sdk/src/core/listing.ts"], break: 85 },
};

const name = process.env.MUTATION_MODULE;
if (name !== undefined && !Object.hasOwn(modules, name)) {
  throw new Error(`MUTATION_MODULE is ${name}, not one of ${Object.keys(modules).join(", ")}`);
}
const selected = name === undefined ? Object.values(modules) : [modules[name]];
const report = `reports/mutation/${name ?? "all"}`;

export default {
  testRunner: "vitest",
  plugins: ["@stryker-mutator/vitest-runner"],
  // The packages' vite configs alias each other's src by relative path, which a sandbox copy breaks.
  inPlace: true,
  // Vitest strips types without checking them, so no file needs a @ts-nocheck.
  disableTypeChecks: false,
  concurrency: 4,
  timeoutFactor: 10,
  timeoutMS: 30_000,
  dryRunTimeoutMinutes: 30,
  mutate: selected.flatMap((module) => module.mutate),
  thresholds: { high: 80, low: 60, break: name === undefined ? null : modules[name].break },
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: `${report}.html` },
  jsonReporter: { fileName: `${report}.json` },
};
