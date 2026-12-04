import { defineConfig } from "vitest/config";
import { TestCpuReporter } from "@mark1russell7/rigor-testkit/test-cpu";

export default defineConfig({
  test: {
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Two workers on each computer: the memory of the tests does not grow with the count of CPUs. The commands gate measures it.
    maxWorkers: 2,
    // The reporter compares the CPU time of each test, times 11, with its timeout: a test stays fast on a slow computer.
    // It only reports. After 5 runs in CI, the option fail turns the report into a gate.
    setupFiles: ["@mark1russell7/rigor-testkit/test-cpu/setup"],
    reporters: ["default", new TestCpuReporter()],
  },
});
