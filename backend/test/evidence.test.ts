import { test } from "node:test";
import assert from "node:assert/strict";
import { seal, open, valid } from "../src/evidence.js";

test("authenticated evidence rejects byte changes and record substitution", () => {
  const data = Buffer.from("local fixture");
  const encrypted = seal(data, "one");
  assert.deepEqual(open(encrypted, "one"), data);
  assert.notDeepEqual(encrypted, seal(data, "one"));
  assert.throws(() => open(encrypted, "two"));
  encrypted[28] ^= 1;
  assert.throws(() => open(encrypted, "one"));
  assert(valid(data, "text/plain"));
  assert(!valid(data, "application/pdf"));
  assert(!valid(data, "image/png"));
  assert(!valid(Buffer.from([255]), "text/plain"));
  assert(!valid(Buffer.alloc(5242881), "text/plain"));
});
