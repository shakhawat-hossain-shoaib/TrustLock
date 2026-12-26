export function metrics({ stats, nodes, blocks }) {
  const lines = [];
  function gauge(name, value, labels = "") {
    if (Number.isFinite(value)) lines.push(`trustlock_${name}${labels} ${value}`);
  }
  for (const [endpoint, data] of Object.entries({stats, nodes, blocks})) {
    gauge("source_up", Number(data != null), `{endpoint="${endpoint}"}`);
  }
  if (stats) {
    gauge("height", stats.height);
    gauge("validators", stats.validators);
    gauge("quorum", stats.quorum);
    if (stats.indexed != null)
      gauge("index_lag_blocks", Math.max(0, stats.height - Number(stats.indexed)));
  }
  for (const node of nodes ?? []) {
    if (!Number.isInteger(node.node)) continue;
    const label = `{node="${node.node}"}`;
    gauge("node_up", Number(Number.isInteger(node.height)), label);
    gauge("node_height", node.height, label);
    gauge("node_peers", node.peers, label);
    if (node.height != null) gauge("node_syncing", Number(node.syncing !== false), label);
  }
  if (blocks?.[0]) {
    gauge("head_timestamp_seconds", blocks[0].timestamp);
    const elapsed = blocks[0].timestamp - blocks.at(-1)?.timestamp;
    if (elapsed > 0 && blocks.every(b => Array.isArray(b?.transactions))) {
      const count = blocks.slice(0, -1).reduce((n,b) => n + b.transactions.length, 0);
      gauge("transactions_per_second", count / elapsed);
    }
  }
  return lines.join("\n") + "\n";
}
