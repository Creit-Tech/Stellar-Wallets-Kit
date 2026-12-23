import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { measureEntry, sizeViolations } from "./size-budget.mjs";

test("size report follows static and dynamic relative chunks without external imports", () => {
  const temporary = mkdtempSync(join(tmpdir(), "swk-size-unit-"));
  try {
    const index = join(temporary, "index.js");
    const shared = join(temporary, "chunk-shared.js");
    const lazy = join(temporary, "chunk-lazy.js");
    writeFileSync(shared, "export const shared = 1;\n");
    writeFileSync(lazy, "export const lazy = 2;\n");
    writeFileSync(
      index,
      'import { shared } from "external-package";\nexport { shared } from "./chunk-shared.js";\nvoid import("./chunk-lazy.js");\n',
    );
    const reported = measureEntry(index);
    const expectedRaw = [index, shared, lazy].reduce((total, file) => total + readFileSync(file, "utf8").length, 0);
    assert.equal(reported.rawBytes, expectedRaw);
    assert.equal(reported.fileCount, 3);
    const baseline = { entries: { example: reported }, tarballs: {} };
    assert.deepEqual(sizeViolations({ entries: { example: reported }, tarballs: {} }, baseline), []);
    assert.deepEqual(
      sizeViolations(
        { entries: { example: { ...reported, rawBytes: reported.rawBytes + 3000 } }, tarballs: {} },
        baseline,
      ),
      ["example raw budget exceeded"],
    );
    assert.deepEqual(sizeViolations({ entries: { missing: reported }, tarballs: {} }, baseline), [
      "missing has no baseline",
    ]);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
