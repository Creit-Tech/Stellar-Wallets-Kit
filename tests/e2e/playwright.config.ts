import chromium from "@sparticuz/chromium";
import { defineConfig } from "@playwright/test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const executablePath = await chromium.executablePath();
const packedRoots: Record<string, string | undefined> = JSON.parse(process.env.SWK_E2E_PACKED_ROOTS ?? "{}");
const staticServer = fileURLToPath(new URL("./static-server.mjs", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    headless: true,
    launchOptions: {
      executablePath,
      args: chromium.args,
    },
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort",
      url: "http://127.0.0.1:4173",
      cwd: packedRoots["vanilla-vite"] ?? join(repoRoot, "examples", "vanilla-vite"),
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm exec vite preview --host 127.0.0.1 --port 4174 --strictPort",
      url: "http://127.0.0.1:4174",
      cwd: packedRoots["vite-react"] ?? join(repoRoot, "examples", "vite-react"),
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm exec vite preview --host 127.0.0.1 --port 4175 --strictPort",
      url: "http://127.0.0.1:4175",
      cwd: packedRoots["vite-preact"] ?? join(repoRoot, "examples", "vite-preact"),
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm exec next start -p 3000",
      url: "http://127.0.0.1:3000",
      cwd: packedRoots.nextjs ?? join(repoRoot, "examples", "nextjs"),
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node ${staticServer} --dir ${packedRoots.angular ? join(packedRoots.angular, "dist/angular-example/browser") : join(repoRoot, "examples/angular/dist/angular-example/browser")} --port 4200`,
      url: "http://127.0.0.1:4200",
      cwd: "../..",
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `node ${staticServer} --dir ${packedRoots.webpack ? join(packedRoots.webpack, "dist") : join(repoRoot, "examples/webpack/dist")} --port 4201`,
      url: "http://127.0.0.1:4201",
      cwd: "../..",
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
