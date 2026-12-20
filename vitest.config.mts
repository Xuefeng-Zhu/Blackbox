import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Adds only the tsconfig "@/" alias, so tests can import UI components.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@\//,
        replacement: fileURLToPath(new URL("./", import.meta.url)),
      },
    ],
  },
});
