import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const source = fs.readFileSync(new URL("../app/api/v1/artifacts/[submissionId]/[kind]/route.ts", import.meta.url), "utf8");

test("staging artifact delivery is fail-closed and publication-bound", () => {
  assert.match(source, /NEXUS_ENVIRONMENT\s*!==\s*"staging"/);
  assert.match(source, /s\.state='PUBLISHED'/);
  assert.match(source, /X-Content-Sha256/);
  assert.match(source, /max-age=31536000, immutable/);
});
