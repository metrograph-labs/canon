import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Two workers on each computer: the memory of the tests does not grow with the count of CPUs. The commands gate measures it.
    maxWorkers: 2,
  },
});
