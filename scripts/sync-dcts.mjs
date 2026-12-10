// Copies each emitted .d.ts to a sibling .d.cts so packages can expose
// condition-specific "types" for their CommonJS entry points (avoids the
// "masquerading as ESM" failure from Are The Types Wrong / publint).
import { readdirSync, copyFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd(); // the package that invoked the script

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full);
    } else if (entry.endsWith(".d.ts") && !entry.endsWith(".d.cts")) {
      copyFileSync(full, full.slice(0, -5) + ".d.cts");
    }
  }
}

const typesDir = join(root, "dist", "types");
if (existsSync(typesDir)) {
  walk(typesDir);
  console.log("synced .d.ts -> .d.cts declarations");
}
