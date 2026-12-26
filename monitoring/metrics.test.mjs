import assert from "node:assert/strict";
import test from "node:test";
import { metrics } from "./metrics.mjs";

test("uses only transactions inside the elapsed window", () => {
  const data = metrics({
    blocks: [
      {timestamp: 12, transactions: ["a","b"]},
      {timestamp: 10, transactions: ["c"]},
      {timestamp: 6, transactions: ["excluded"]},
    ],
    stats: {height: 123, indexed: "120", quorum: 5, validators: 7},
  });
  assert.match(data, /transactions_per_second 0\.5\n/);
  assert.match(data, /index_lag_blocks 3\n/);
  assert.match(data, /quorum 5\n/);
});

test("partial failure preserves node visibility and omits unavailable gauges", () => {
  const data = metrics({nodes: [{node:1, offline:true}, {node:2,height:0,syncing:false}]});
  assert.match(data, /source_up\{endpoint="stats"\} 0/);
  assert.match(data, /node_up\{node="1"\} 0/);
  assert.match(data, /node_up\{node="2"\} 1/);
  assert.doesNotMatch(data, /index_lag|per_second|NaN/);
});
