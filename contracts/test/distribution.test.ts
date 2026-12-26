import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reserve, units } from "../scripts/distribution-guards.ts";

test("token amounts preserve precision and enforce the contract decimals", () => {
  assert.equal(units("1000", 18), 1000n * 10n ** 18n);
  assert.equal(units("0.000001", 6), 1n);
  for (const bad of ["", "0", "0.00", "-1", "1e3", "+1", "1,000", "0.0000001", " 1", "9".repeat(100)]) {
    assert.throws(() => units(bad, 6));
  }
});

test("crash before confirmation still blocks an equivalent retry", t => {
  const dir = mkdtempSync(join(tmpdir(), "tlt-test-"));
  t.after(() => rmSync(dir, {recursive:true}));
  reserve(dir, "contract", "sender", "buyer", units("1000",18), "first");
  assert.throws(() => reserve(dir, "contract", "sender", "BUYER", units("1000.0",18), "second"),
    /already reserved/);
});
