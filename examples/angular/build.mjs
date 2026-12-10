import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
if (args.length === 0) args.push("build");

const projectId = process.env.NG_APP_WALLETCONNECT_PROJECT_ID?.trim();
if (projectId) {
  // Angular's define option expects a JavaScript expression, so JSON-encode twice.
  args.push("--define", `NG_APP_WALLETCONNECT_PROJECT_ID=${JSON.stringify(JSON.stringify(projectId))}`);
}

const result = spawnSync(process.execPath, ["node_modules/@angular/cli/bin/ng.js", ...args], {
  stdio: "inherit",
  env: process.env,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
