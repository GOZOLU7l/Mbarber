import { defineConfig } from "vitest/config";
import path from "node:path";

const raiz = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(raiz, "."),
      "server-only": path.resolve(raiz, "tests/soporte/server-only.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integracion/**/*.test.ts"],
    globalSetup: ["tests/soporte/global-setup.ts"],
    setupFiles: ["tests/soporte/entorno.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
