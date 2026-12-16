import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
  test: { include: ["tests/redteam/**/*.rt.ts"], testTimeout: 120000, fileParallelism: false },
});
