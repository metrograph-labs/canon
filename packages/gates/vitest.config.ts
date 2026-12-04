import { defineConfig } from "vitest/config";
import { TestCpuReporter } from "@mark1russell7/rigor-testkit/test-cpu";

export default defineConfig({
  test: {
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Two workers on each computer: the memory of the tests does not grow with the count of CPUs. The commands gate measures it.
    maxWorkers: 2,
    // The reporter compares the CPU time of each test, times 11, with its timeout: a test stays fast on a slow computer.
    // A test over its timeout fails the run. In 5 CI runs, the largest share of a test was 59%.
    setupFiles: ["@mark1russell7/rigor-testkit/test-cpu/setup"],
    reporters: ["default", new TestCpuReporter({ fail: true })],
  },
});
