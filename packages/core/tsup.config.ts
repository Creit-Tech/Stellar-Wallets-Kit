import { defineConfig } from "tsup";

export const entries = {
  index: "src/index.ts",
  types: "src/types.ts",
  state: "src/state.ts",
  storage: "src/storage.ts",
};

export default defineConfig({
  entry: entries,
  outDir: "dist",
  format: ["esm", "cjs"],
  target: "es2022",
  splitting: true,
  sourcemap: true,
  clean: true,
  external: [],
});
