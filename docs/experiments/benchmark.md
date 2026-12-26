# TrustLock transfer benchmark

[Results and charts](measurements.md) · [JSON](benchmark.json)

## Reproduction

Use the Python environment from [network setup](../network-setup.md) and the contracts toolchain. Run these commands from the repository root. Reserve the two names and chain IDs exclusively for these experiments. Initialize each network once.

```sh
(cd contracts && npm ci && npm run compile)
.venv/bin/python trustlock.py init --name benchfour --nodes 4 --chain-id 202624 --block-time 2
.venv/bin/python trustlock.py init --name benchseven --nodes 7 --chain-id 202627 --block-time 2
.venv/bin/python scripts/benchmark.py benchfour benchseven
.venv/bin/python scripts/benchmark_report.py
```

The runner manages the dedicated projects sequentially. It replaces their benchmark account lists, writes a Compose override, deploys new token contracts, appends chain history and stops the containers after each mode. Keep the two networks stopped before launching the runner. Rerunning replaces their measurements. Save any previous results first. The report generator reads both completed files under networks/ and replaces the published tables, SVG and JSON in this directory.

## Method

- The 26 December 2026 run shared an Intel Core i5-14500 host with 20 logical CPUs, about 14 GiB usable RAM and an active seven-node devnet. Both benchmark networks used Besu 26.10.2, QBFT, a two-second block period and zero gas price.
- Node permissioning stayed enabled. Each project ran once with account permissioning off and once with it on, in that order. All validators used the same two benchmark addresses. The sender and receiver were ephemeral. No existing wallet or funded key was used.
- Each mode warmed up with five transfers. Each timed transaction sent one simulated TLT to the same recipient. The client prepared signatures before timing, waited for a new block, submitted transactions serially to node 1 and polled receipts in nonce order. The 500-transfer workload used five successive groups of 100, waiting for all receipts before sending the next group.
- Throughput divides the successful transfer count by elapsed time from first submission to last receipt observation. Latency includes local RPC and polling delay from each submission to its observed receipt. The client sleeps 150 ms between incomplete receipt checks. The p95 is the nearest rank. Small batches are especially sensitive to block timing.
- Each batch required successful receipts, the expected cumulative TLT balance and matching hashes across validators at the final transaction block. The JSON includes block numbers by batch. Deployment and warm-up transactions are excluded from timed counts.
- CPU and memory are summed across benchmark validators from one Docker stats sample launched at batch start. CPU can exceed 100% on multiple cores. These snapshots may overlap adjacent idle time and cannot establish peak or sustained resource use.
- After each mode, the last validator stopped gracefully. The remaining validators advanced at least three blocks. Times start immediately before Docker starts the stopped validator. RPC readiness uses the first chain ID response. Sync requires all validators to return the same hash at the fixed target block. This measures short-gap recovery, excluding planned downtime. It does not test full resynchronization or recovery from data loss.

One observation per configuration leaves permissioning effects confounded with run order, host load, cache state and block timing. Use the percentages as observed differences. Repeat with alternating order and multiple independent senders before estimating capacity or making sizing decisions. The optional ten-validator case was omitted.
